import { limparIntegracaoHubIsolada, prepararMigrationHubIsolada } from "../login/migrations-hub-isoladas";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { config } from "dotenv";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PrismaClient } from "@/generated/prisma/client";
vi.mock("server-only", () => ({}));
const estado = vi.hoisted(() => ({ banco: null as unknown as PrismaClient }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return estado.banco; } }));
import { salvarCargo, salvarColaborador } from "@/lib/rh/colaboradores";
import { ajustarDia, cancelarPedidoFolga, conferirCreditoFeriado, consultarEscala, consultarFolgas, decidirPedidoFolga, gerarMes, lancarBancoHoras, limitesDoMes, previaDoMes, registrarAusencia, registrarPedidoFolga, removerFeriado, salvarFeriado, salvarRegraEscala } from "@/lib/rh/escalas";
import { diaDaSemana, hojeCivilRh } from "@/lib/rh/datas";
import type { SessaoAtual } from "@/lib/session";

// Escala, folgas e banco de horas no PostgreSQL isolado. Pessoas e datas são fictícias.
const esquema = "teste_rh_" + randomUUID().replaceAll("-", "");
const admin = { userId: "rh-admin", nome: "Administradora fictícia", admin: true, versao: 0, permissoes: {}, excecoes: {} } as unknown as SessaoAtual;
const gestor = { userId: "rh-gestor", nome: "Gestora fictícia", admin: false, versao: 0, permissoes: { rh: ["visualizar"], "rh.folgas": ["visualizar", "adicionar", "editar"] }, excecoes: {} } as unknown as SessaoAtual;
const hoje = hojeCivilRh(), proximo = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 1)).toISOString().slice(0, 7);
const { de, ate } = limitesDoMes(proximo), diasNoMes = Number(ate.slice(8)), d = (n: number) => `${proximo}-${String(n).padStart(2, "0")}`;
const regra = (colaboradorId: string, extra = {}) => ({ colaboradorId, tipo: "6X1", horaEntrada: "07:00", horaSaida: "15:20", intervaloMin: 60, folgaFixa: diaDaSemana(d(2)), folgaFixa2: null, domingoACada: 0, ancoraDomingo: "", inicio12x36: "", acordo12x36: "", vigenteDesde: de, ...extra });
let banco: Client | undefined, criado = false, ana = "", bia = "";

describe.skipIf(process.env.RH_BANCO_TESTE !== "1")("escalas e folgas no PostgreSQL isolado", () => {
  beforeAll(async () => {
    config({ quiet: true });
    const endereco = new URL(process.env.DATABASE_URL!);
    if (!["localhost", "127.0.0.1"].includes(endereco.hostname)) throw new Error("Somente PostgreSQL local.");
    banco = new Client({ connectionString: endereco.toString() });
    await banco.connect();
    await banco.query(`CREATE SCHEMA "${esquema}"`); criado = true;
    await banco.query(`SET search_path TO "${esquema}"`);
    for (const pasta of (await readdir("prisma/migrations", { withFileTypes: true })).filter(p => p.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      await banco.query(await prepararMigrationHubIsolada(banco, esquema, pasta.name, await readFile(`prisma/migrations/${pasta.name}/migration.sql`, "utf8")));
    }
    estado.banco = new PrismaClient({ adapter: new PrismaPg({ connectionString: endereco.toString(), options: `-c search_path=${esquema}` }, { schema: esquema }) });
    expect(await estado.banco.$queryRaw`SELECT current_schema() AS esquema`).toEqual([{ esquema }]);
    const perfilAdmin = await estado.banco.perfilAcesso.findFirst({ where: { sistema: "ADMINISTRADOR" } }) ?? await estado.banco.perfilAcesso.create({ data: { nome: "Administrador de teste", sistema: "ADMINISTRADOR", permissoes: {} } });
    const perfilGestor = await estado.banco.perfilAcesso.create({ data: { nome: "Folgas de teste", permissoes: gestor.permissoes } });
    await estado.banco.usuario.create({ data: { id: admin.userId, nome: admin.nome, email: "rh-admin@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilAdmin.id } });
    await estado.banco.usuario.create({ data: { id: gestor.userId, nome: gestor.nome, email: "rh-gestor@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilGestor.id } });
    const cargoId = (await salvarCargo(admin, { nome: "Auxiliar de cozinha", setor: "Cozinha", exigeRegulamento: false, ativo: true })).id;
    ana = (await salvarColaborador(admin, { nome: "Ana Exemplo", cargoId, dataAdmissao: "2025-01-06" })).id;
    bia = (await salvarColaborador(admin, { nome: "Bia Teste", cargoId, dataAdmissao: "2025-01-06" })).id;
  }, 120_000);
  afterAll(async () => {
    await estado.banco?.$disconnect();
    if (banco) {
      await limparIntegracaoHubIsolada(banco, esquema);
      if (criado && /^teste_rh_[a-f0-9]{32}$/.test(esquema)) await banco.query(`DROP SCHEMA "${esquema}" CASCADE`);
      await banco.end();
    }
  });

  it("regra exige a permissão de escalas e valida o tipo", async () => {
    await expect(salvarRegraEscala(gestor, regra(ana))).rejects.toThrow("não permitida");
    await expect(salvarRegraEscala(admin, regra(ana, { tipo: "12X36" }))).rejects.toThrow("acordo");
    await expect(salvarRegraEscala(admin, regra(ana, { tipo: "5X2", folgaFixa2: diaDaSemana(d(2)) }))).rejects.toThrow("duas folgas");
    await salvarRegraEscala(admin, regra(ana));
    await salvarRegraEscala(admin, regra(ana, { horaSaida: "15:30" })); // mesma vigência: atualiza, não duplica
    expect(await estado.banco.rhRegraEscala.count({ where: { colaboradorId: ana } })).toBe(1);
  });

  it("prévia não grava; a geração exige o hash da prévia e é idempotente", async () => {
    await salvarFeriado(admin, { data: d(15), nome: "Feriado fictício", tipo: "MUNICIPAL", empresaFecha: false });
    const previa = await previaDoMes(proximo);
    expect(previa).toMatchObject({ pessoas: 1, gravar: diasNoMes, preservados: 0, bloqueados: 0, semRegra: ["Bia Teste"], creditos: 1 });
    expect(await estado.banco.rhDiaEscala.count()).toBe(0);
    await expect(gerarMes(admin, { mes: proximo, operacaoCheia: [], hash: "outro" })).rejects.toThrow("mudou desde a prévia");
    await expect(gerarMes(gestor, { mes: proximo, operacaoCheia: [], hash: previa.hash })).rejects.toThrow("não permitida");
    expect(await gerarMes(admin, { mes: proximo, operacaoCheia: [], hash: previa.hash })).toEqual({ gravados: diasNoMes, creditos: 1 });
    const repetida = await previaDoMes(proximo);
    expect(repetida.hash).toBe(previa.hash);
    await gerarMes(admin, { mes: proximo, operacaoCheia: [], hash: repetida.hash });
    expect(await estado.banco.rhDiaEscala.count()).toBe(diasNoMes);
    expect(await estado.banco.rhCreditoFeriado.count()).toBe(1);
    const grade = await consultarEscala(proximo), linha = grade.pessoas.find(p => p.id === ana)!;
    expect(linha.celulas.find(c => c.data === d(2))!.tipo).toBe("FOLGA");
    expect(linha.celulas.find(c => c.data === d(15))).toMatchObject({ tipo: "TRABALHO", horaSaida: "15:30" });
    expect(grade.pessoas.find(p => p.id === bia)!.celulas.every(c => c.tipo === "SEM_ESCALA")).toBe(true);
  });

  it("ajuste manual pede motivo, vence a geração e acompanha o crédito de feriado", async () => {
    await expect(ajustarDia(admin, { colaboradorId: ana, data: d(15), tipo: "FOLGA", horaEntrada: "", horaSaida: "", nota: "" })).rejects.toThrow("motivo");
    await ajustarDia(admin, { colaboradorId: ana, data: d(15), tipo: "FOLGA", horaEntrada: "", horaSaida: "", nota: "Folga combinada no feriado" });
    expect((await estado.banco.rhCreditoFeriado.findFirstOrThrow()).status).toBe("CANCELADO");
    const previa = await previaDoMes(proximo);
    expect(previa).toMatchObject({ gravar: diasNoMes - 1, preservados: 1, creditos: 0 });
    await gerarMes(admin, { mes: proximo, operacaoCheia: [], hash: previa.hash });
    expect((await estado.banco.rhDiaEscala.findFirstOrThrow({ where: { colaboradorId: ana, data: new Date(`${d(15)}T00:00:00Z`) } })).origem).toBe("MANUAL");
    await ajustarDia(admin, { colaboradorId: ana, data: d(15), tipo: "", horaEntrada: "", horaSaida: "", nota: "", automatico: true });
    expect(await estado.banco.rhDiaEscala.findFirstOrThrow({ where: { colaboradorId: ana, data: new Date(`${d(15)}T00:00:00Z`) } })).toMatchObject({ origem: "AUTO", tipo: "TRABALHO", feriado: "Feriado fictício" });
    expect((await estado.banco.rhCreditoFeriado.findFirstOrThrow()).status).toBe("PENDENTE_CONFERENCIA");
  });

  it("férias recusam turno e ficam fora da geração", async () => {
    await registrarAusencia(gestor, { colaboradorId: ana, tipo: "FERIAS", inicio: d(5), fim: d(7), observacao: "" });
    await expect(registrarAusencia(gestor, { colaboradorId: ana, tipo: "AFASTAMENTO", inicio: d(7), fim: d(9), observacao: "" })).rejects.toThrow("Já existe");
    await expect(ajustarDia(admin, { colaboradorId: ana, data: d(6), tipo: "TRABALHO", horaEntrada: "", horaSaida: "", nota: "Cobrir evento" })).rejects.toThrow("férias ou afastamento");
    expect((await previaDoMes(proximo)).bloqueados).toBe(3);
    expect((await consultarEscala(proximo)).pessoas.find(p => p.id === ana)!.celulas.find(c => c.data === d(6))!.tipo).toBe("FERIAS");
    await expect(registrarPedidoFolga(gestor, { colaboradorId: ana, tipo: "BANCO_HORAS", inicio: d(6), fim: d(6), minutos: 60, creditoFeriadoId: "", observacao: "" })).rejects.toThrow("férias ou afastamento");
  });

  it("folga do banco de horas debita na aprovação, respeita o saldo e estorna no cancelamento", async () => {
    await expect(lancarBancoHoras(gestor, { colaboradorId: ana, minutos: 480, motivo: "curto" })).rejects.toThrow("Explique");
    expect(await lancarBancoHoras(gestor, { colaboradorId: ana, minutos: 480, motivo: "Horas extras do evento" })).toEqual({ saldo: 480 });
    const pedido = await registrarPedidoFolga(gestor, { colaboradorId: ana, tipo: "BANCO_HORAS", inicio: d(20), fim: d(20), minutos: 300, creditoFeriadoId: "", observacao: "Consulta" });
    await expect(registrarPedidoFolga(gestor, { colaboradorId: ana, tipo: "BANCO_HORAS", inicio: d(20), fim: d(21), minutos: 300, creditoFeriadoId: "", observacao: "" })).rejects.toThrow("Já existe folga");
    await estado.banco.rhColaborador.update({ where: { id: ana }, data: { usuarioId: gestor.userId } });
    await expect(decidirPedidoFolga(gestor, { id: pedido.id, versao: 1, acao: "APROVAR" })).rejects.toThrow("própria folga");
    await expect(decidirPedidoFolga(admin, { id: pedido.id, versao: 9, acao: "APROVAR" })).rejects.toThrow("outra aba");
    await expect(decidirPedidoFolga(admin, { id: pedido.id, versao: 1, acao: "RECUSAR", motivo: "não" })).rejects.toThrow("motivo");
    expect(await decidirPedidoFolga(admin, { id: pedido.id, versao: 1, acao: "APROVAR" })).toEqual({ status: "APROVADA", saldoDepois: 180 });
    await expect(decidirPedidoFolga(admin, { id: pedido.id, versao: 2, acao: "APROVAR" })).rejects.toThrow("já decidido");
    const segundo = await registrarPedidoFolga(admin, { colaboradorId: ana, tipo: "BANCO_HORAS", inicio: d(22), fim: d(22), minutos: 300, creditoFeriadoId: "", observacao: "" });
    await expect(decidirPedidoFolga(admin, { id: segundo.id, versao: 1, acao: "APROVAR" })).rejects.toThrow("insuficiente");
    expect((await consultarEscala(proximo)).pessoas.find(p => p.id === ana)!.celulas.find(c => c.data === d(20))).toMatchObject({ tipo: "FOLGA", camada: "pedido" });
    await cancelarPedidoFolga(admin, pedido.id, 2);
    const painel = await consultarFolgas();
    expect(painel.colaboradores.find(c => c.id === ana)!.saldoMin).toBe(480);
    expect(painel.pedidos.find(p => p.id === pedido.id)!.status).toBe("CANCELADA");
    await expect(cancelarPedidoFolga(admin, pedido.id, 3)).rejects.toThrow("já encerrado");
  });

  it("crédito de feriado só vale depois de conferido e volta quando a folga é recusada", async () => {
    const credito = await estado.banco.rhCreditoFeriado.findFirstOrThrow();
    const entrada = { colaboradorId: ana, tipo: "FOLGA_FERIADO", inicio: d(27), fim: d(27), minutos: null, creditoFeriadoId: credito.id, observacao: "" };
    await expect(registrarPedidoFolga(gestor, entrada)).rejects.toThrow("crédito de feriado disponível");
    await conferirCreditoFeriado(gestor, credito.id, true);
    await expect(conferirCreditoFeriado(gestor, credito.id, false)).rejects.toThrow("já foi conferido");
    await expect(registrarPedidoFolga(gestor, { ...entrada, colaboradorId: bia })).rejects.toThrow("crédito de feriado disponível");
    const pedido = await registrarPedidoFolga(gestor, entrada);
    expect((await estado.banco.rhCreditoFeriado.findUniqueOrThrow({ where: { id: credito.id } })).status).toBe("RESERVADO");
    await decidirPedidoFolga(admin, { id: pedido.id, versao: 1, acao: "RECUSAR", motivo: "Equipe completa no evento" });
    expect((await estado.banco.rhCreditoFeriado.findUniqueOrThrow({ where: { id: credito.id } })).status).toBe("DISPONIVEL");
    const feriado = await estado.banco.rhFeriado.findFirstOrThrow();
    await expect(removerFeriado(gestor, feriado.id)).rejects.toThrow("crédito conferido");
    const acoes = (await estado.banco.atividadeUsuario.findMany({ where: { modulo: "rh" }, select: { acao: true } })).map(a => a.acao);
    expect(acoes).toEqual(expect.arrayContaining(["REGRA_ESCALA_SALVA", "ESCALA_GERADA", "DIA_ESCALA_AJUSTADO", "AUSENCIA_REGISTRADA", "BANCO_HORAS_LANCADO", "FOLGA_APROVADA", "FOLGA_CANCELADA", "CREDITO_FERIADO_CONFIRMADO"]));
  });
});
