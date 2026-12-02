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
import { abrirAdmissao, anexarPublico, cancelarAdmissao, concluirAdmissao, conferirAso, consultarAdmissoes, detalheAdmissao, dispensarAso, enviarPublico, lerAdmissaoPublica, pacoteDaContabilidade, reenviarLink, registrarAssinatura, salvarRascunhoPublico } from "@/lib/rh/admissoes";
import { salvarCargo } from "@/lib/rh/colaboradores";
import { MENSAGEM_CPF_INDISPONIVEL, MENSAGEM_LINK_RECUSADO } from "@/lib/rh/admissao-dominio";
import { hojeCivilRh, somarDias } from "@/lib/rh/datas";
import type { SessaoAtual } from "@/lib/session";

// Exemplo do blueprint "Admissão por link" no PostgreSQL isolado. Pessoas, CPF e arquivos são fictícios.
const esquema = "teste_rh_" + randomUUID().replaceAll("-", "");
const admin = { userId: "rh-admin", nome: "Administradora fictícia", admin: true, versao: 0, permissoes: {}, excecoes: {} } as unknown as SessaoAtual;
const gestor = { userId: "rh-gestor", nome: "Gestora fictícia", admin: false, versao: 0, permissoes: { rh: ["visualizar"], "rh.admissoes": ["visualizar", "adicionar", "editar", "excluir"], "rh.colaboradores": ["visualizar", "adicionar", "editar"] }, excecoes: {} } as unknown as SessaoAtual;
const CPF = "52998224725", hoje = hojeCivilRh(), inicio = somarDias(hoje, 14);
const jpeg = (marca: number) => { const b = new Uint8Array(256); b.set([0xff, 0xd8, 0xff, 0xe0, marca]); return { nome: "foto.jpg", bytes: b }; };
const pdf = (texto: string) => ({ nome: "doc.pdf", bytes: new Uint8Array(Buffer.from(`%PDF-1.7 ${texto}`)) });
const jornada = { tipoEscala: "6X1", entrada: "07:00", saida: "15:20", intervaloMin: 60, cargaSemanal: 44, horasMensais: "220:00", folgas: [1], fonteConfirmacao: "Chefe de cozinha" };
const vaga = (extra = {}) => ({ nome: "Maria Exemplo", celular: "11999990000", email: "", cpf: "", cargoId: "", salarioCentavos: 190000, tipoContrato: "EXPERIENCIA_45_45", dataAdmissao: inicio, jornada, gerarLink: true, ...extra });
let banco: Client | undefined, criado = false, cargoId = "";

describe.skipIf(process.env.RH_BANCO_TESTE !== "1")("admissão por link no PostgreSQL isolado", () => {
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
    const perfilGestor = await estado.banco.perfilAcesso.create({ data: { nome: "Gestão de RH de teste", permissoes: gestor.permissoes } });
    await estado.banco.usuario.create({ data: { id: admin.userId, nome: admin.nome, email: "rh-admin@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilAdmin.id } });
    await estado.banco.usuario.create({ data: { id: gestor.userId, nome: gestor.nome, email: "rh-gestor@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilGestor.id } });
    cargoId = (await salvarCargo(admin, { nome: "Auxiliar de cozinha", setor: "Cozinha", exigeRegulamento: true, ativo: true })).id;
  }, 120_000);
  afterAll(async () => {
    await estado.banco?.$disconnect();
    if (banco) {
      await limparIntegracaoHubIsolada(banco, esquema);
      if (criado && /^teste_rh_[a-f0-9]{32}$/.test(esquema)) await banco.query(`DROP SCHEMA "${esquema}" CASCADE`);
      await banco.end();
    }
  });

  let id = "", token = "";
  const versao = async () => (await estado.banco.rhAdmissao.findUniqueOrThrow({ where: { id } })).versao;
  const dadosCompletos = { cpf: CPF, dataNascimento: "1995-04-10", primeiroEmprego: true, tipoIdentidade: "CNH", identidade: { numero: "123456", categoria: "B" }, tituloEleitor: { numero: "1234", zona: "12", secao: "123" },
    endereco: { cep: "01000-000", rua: "Rua Fictícia", numero: "10" }, banco: { pixTipo: "CPF", pixChave: CPF }, emergencia: { nome: "José Exemplo", telefone: "11988880000" } };

  it("não abre sem jornada confirmada, sem permissão ou com cargo inativo", async () => {
    await expect(abrirAdmissao(gestor, vaga({ cargoId, jornada: { ...jornada, fonteConfirmacao: "" } }))).rejects.toThrow("Confirme a jornada");
    await expect(abrirAdmissao({ ...gestor, permissoes: {} } as SessaoAtual, vaga({ cargoId }))).rejects.toThrow("não permitida");
    await expect(abrirAdmissao(gestor, vaga({ cargoId: "inexistente" }))).rejects.toThrow("cargo ativo");
  });

  it("abre com link que guarda só o hash, e reenviar revoga o anterior mantendo o rascunho", async () => {
    const aberta = await abrirAdmissao(gestor, vaga({ cargoId }));
    id = aberta.id; token = aberta.link!.token;
    expect(await estado.banco.rhLinkAdmissao.count({ where: { tokenHash: token } })).toBe(0);
    expect(await salvarRascunhoPublico(token, { estadoCivil: "Solteiro(a)" })).toEqual({ ok: true });
    const novo = await reenviarLink(gestor, id);
    expect(await lerAdmissaoPublica(token)).toEqual({ erro: MENSAGEM_LINK_RECUSADO });
    token = novo.link.token;
    const lida = await lerAdmissaoPublica(token);
    expect("admissao" in lida && lida.admissao).toMatchObject({ nome: "Maria", cargo: "Auxiliar de cozinha", dados: { estadoCivil: "Solteiro(a)" } });
    expect(JSON.stringify(lida)).not.toMatch(/salario|190000|status/i);
  });

  it("o link ignora salário, cargo e status, confere o arquivo pelos bytes e recusa token malformado", async () => {
    expect(await salvarRascunhoPublico(token, { ...dadosCompletos, salarioCentavos: 9_999_999, status: "CONCLUIDO", cargoId: "outro" })).toEqual({ ok: true });
    const gravada = await estado.banco.rhAdmissao.findUniqueOrThrow({ where: { id } });
    expect(gravada).toMatchObject({ salarioCentavos: 190000, status: "PENDENTE", cargoId, cpf: CPF });
    await expect(anexarPublico(token, "cnh", { nome: "x.svg", bytes: new Uint8Array(Buffer.from("<svg onload=alert(1)>")) })).rejects.toThrow("foto");
    expect(await anexarPublico(token, "aso", jpeg(1))).toEqual({ erro: "Documento inválido." });
    expect(await anexarPublico("token-invalido", "cnh", jpeg(1))).toEqual({ erro: MENSAGEM_LINK_RECUSADO });
    expect(await enviarPublico(token)).toMatchObject({ camposFaltantes: expect.arrayContaining([expect.objectContaining({ chave: "identidade" }), expect.objectContaining({ chave: "ctps" })]) });
  });

  it("envia uma vez só: DOCS_RECEBIDOS e o link para de gravar", async () => {
    for (const [tipo, marca] of [["cnh", 1], ["ctps", 2], ["comprovante", 3], ["tituloEleitor", 4]] as const) expect(await anexarPublico(token, tipo, jpeg(marca))).toMatchObject({ ok: true });
    expect(await enviarPublico(token)).toEqual({ ok: true });
    expect((await estado.banco.rhAdmissao.findUniqueOrThrow({ where: { id } })).status).toBe("DOCS_RECEBIDOS");
    expect(await salvarRascunhoPublico(token, { estadoCivil: "Casado(a)" })).toEqual({ erro: MENSAGEM_LINK_RECUSADO });
    expect(await enviarPublico(token)).toEqual({ erro: MENSAGEM_LINK_RECUSADO });
    expect((await consultarAdmissoes()).find(a => a.id === id)?.coluna).toBe("DOCUMENTOS");
  });

  it("CPF de admissão em andamento recebe só a mensagem genérica no link de outra pessoa", async () => {
    const outra = await abrirAdmissao(gestor, vaga({ cargoId, nome: "Paula Exemplo", celular: "11977770000" }));
    const resposta = await salvarRascunhoPublico(outra.link!.token, { cpf: CPF });
    expect(resposta).toEqual({ erro: MENSAGEM_CPF_INDISPONIVEL });
    expect(JSON.stringify(resposta)).not.toMatch(/Maria|Auxiliar/);
    await cancelarAdmissao(gestor, outra.id, "Vaga cancelada pela operação");
    expect(await lerAdmissaoPublica(outra.link!.token)).toEqual({ erro: MENSAGEM_LINK_RECUSADO });
  });

  it("ASO exige saúde ocupacional; dispensa é só do administrador e só sem exame", async () => {
    await expect(conferirAso(gestor, id, { dataExame: hoje, dataValidade: "", apto: true, arquivo: pdf("aso") })).rejects.toThrow("não permitida");
    await expect(dispensarAso(gestor, id, "Clínica fechada nesta semana")).rejects.toThrow("Só o administrador");
    await dispensarAso(admin, id, "Clínica fechada nesta semana");
    expect((await detalheAdmissao(id, true))!.pendencias.map(p => p.chave)).toEqual(["contrato", "regulamento"]);
    await dispensarAso(admin, id, "", true);
    await conferirAso(admin, id, { dataExame: hoje, dataValidade: "", apto: true, arquivo: pdf("aso") });
    await expect(dispensarAso(admin, id, "Clínica fechada nesta semana")).rejects.toThrow("só cobre a falta");
    expect((await detalheAdmissao(id, false))!.arquivos.some(x => x.tipo === "aso")).toBe(false);
  });

  it("concluir devolve o que falta, só cria o colaborador com tudo assinado, e dois cliques não duplicam", async () => {
    await registrarAssinatura(gestor, id, "CONTRATO", hoje, pdf("contrato assinado"));
    const tentativa = await concluirAdmissao(gestor, id, await versao(), "operacao-teste-1");
    expect(tentativa).toEqual({ pendencias: [{ chave: "regulamento", texto: "Regulamento do setor (Cozinha) assinado" }], colaboradorId: null });
    expect(await estado.banco.rhColaborador.count()).toBe(0);
    await registrarAssinatura(gestor, id, "REGULAMENTO", hoje, pdf("regulamento assinado"));
    expect((await consultarAdmissoes()).find(a => a.id === id)?.coluna).toBe("PRONTA");
    await expect(concluirAdmissao(gestor, id, 1, "operacao-teste-2")).rejects.toThrow("mudou em outra aba");
    const pacote = await pacoteDaContabilidade(id);
    expect(pacote?.nome).toBe("Grazing - Admissão - Pacote da contabilidade Maria Exemplo.zip");
    const v = await versao();
    const [a, b] = await Promise.allSettled([concluirAdmissao(gestor, id, v, "operacao-teste-3"), concluirAdmissao(gestor, id, v, "operacao-teste-3")]);
    expect([a, b].some(r => r.status === "fulfilled")).toBe(true);
    const colaboradores = await estado.banco.rhColaborador.findMany({ include: { regrasEscala: true } });
    expect(colaboradores).toHaveLength(1);
    expect(colaboradores[0]).toMatchObject({ nome: "Maria Exemplo", cpf: CPF, status: "ATIVO", cargoId, salarioCentavos: 190000 });
    expect(colaboradores[0].regrasEscala[0]).toMatchObject({ tipo: "6X1", horaEntrada: "07:00", horaSaida: "15:20", folgaFixa: 1 });
    expect(await concluirAdmissao(gestor, id, v, "operacao-teste-3")).toEqual({ pendencias: [], colaboradorId: colaboradores[0].id });
    await expect(cancelarAdmissao(gestor, id, "Tentativa depois de concluir")).rejects.toThrow("não se cancela");
  });

  it("cancelar apaga os bytes de todos os arquivos e agenda a anonimização", async () => {
    const aberta = await abrirAdmissao(gestor, vaga({ cargoId, nome: "Rafael Teste", celular: "11966660000" }));
    await anexarPublico(aberta.link!.token, "ctps", jpeg(9));
    await expect(cancelarAdmissao({ ...gestor, permissoes: { ...gestor.permissoes, "rh.admissoes": ["visualizar", "editar"] } } as SessaoAtual, aberta.id, "Motivo suficiente aqui")).rejects.toThrow("não permitida");
    await cancelarAdmissao(gestor, aberta.id, "Candidato desistiu da vaga");
    const arquivos = await estado.banco.rhArquivoAdmissao.findMany({ where: { admissaoId: aberta.id } });
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatchObject({ dados: null }); expect(arquivos[0].apagadoEm).not.toBeNull();
    const cancelada = await estado.banco.rhAdmissao.findUniqueOrThrow({ where: { id: aberta.id } });
    expect(cancelada.status).toBe("CANCELADO"); expect(cancelada.anonimizarEm).not.toBeNull();
    expect(await anexarPublico(aberta.link!.token, "ctps", jpeg(8))).toEqual({ erro: MENSAGEM_LINK_RECUSADO });
  });

  it("eventos da admissão são somente inclusão também no banco", async () => {
    await expect(estado.banco.rhEventoAdmissao.updateMany({ where: { admissaoId: id }, data: { resumo: "alterado" } })).rejects.toThrow();
  });
});
