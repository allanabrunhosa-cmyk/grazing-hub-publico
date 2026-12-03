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
import { consultarQuadro, historicoPlantao, pagarQuadro, reabrirQuadroDoDia, salvarFreelancer, salvarQuadro } from "@/lib/rh/plantao";
import { salvarConfiguracaoRh, consultarConfiguracaoRh } from "@/lib/rh/configuracoes";
import { hojeCivilRh, somarDias } from "@/lib/rh/datas";
import type { SessaoAtual } from "@/lib/session";

// Plantão no PostgreSQL isolado: exemplo do blueprint com Dora, Edu e Ivo (fictícios).
const esquema = "teste_rh_" + randomUUID().replaceAll("-", "");
const admin = { userId: "rh-admin", nome: "Administradora fictícia", admin: true, versao: 0, permissoes: {}, excecoes: {} } as unknown as SessaoAtual;
const gestor = { userId: "rh-gestor", nome: "Gestora fictícia", admin: false, versao: 0, permissoes: { rh: ["visualizar"], "rh.plantao": ["visualizar", "adicionar", "editar"] }, excecoes: {} } as unknown as SessaoAtual;
const hoje = hojeCivilRh(), ontem = somarDias(hoje, -1);
const item = (freelancerId: string, diariaCentavos: number, incluido = true) => ({ freelancerId, funcao: incluido ? "Garçom" : "", entrada: incluido ? "18:00" : "", saida: incluido ? "23:30" : "", diariaCentavos, incluido });
let banco: Client | undefined, criado = false, dora = "", edu = "", ivo = "", id = "";

describe.skipIf(process.env.RH_BANCO_TESTE !== "1")("plantão de freelancers no PostgreSQL isolado", () => {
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
    const perfilGestor = await estado.banco.perfilAcesso.create({ data: { nome: "Plantão de teste", permissoes: gestor.permissoes } });
    await estado.banco.usuario.create({ data: { id: admin.userId, nome: admin.nome, email: "rh-admin@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilAdmin.id } });
    await estado.banco.usuario.create({ data: { id: gestor.userId, nome: gestor.nome, email: "rh-gestor@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilGestor.id } });
    for (const nome of ["Dora Demonstração", "Edu Teste", "Ivo Exemplo"]) await salvarFreelancer(gestor, { nome, funcao: "Garçom", celular: "11999990000", chavePix: "pix@example.invalid", observacao: "", ativo: true });
    [dora, edu, ivo] = (await estado.banco.rhFreelancer.findMany({ orderBy: { nome: "asc" } })).map(f => f.id);
  }, 120_000);
  afterAll(async () => {
    await estado.banco?.$disconnect();
    if (banco) {
      await limparIntegracaoHubIsolada(banco, esquema);
      if (criado && /^teste_rh_[a-f0-9]{32}$/.test(esquema)) await banco.query(`DROP SCHEMA "${esquema}" CASCADE`);
      await banco.end();
    }
  });

  it("teto da diária vem da configuração e vale também no rascunho", async () => {
    await expect(salvarConfiguracaoRh(gestor, { ...(await consultarConfiguracaoRh()), tetoDiariaCentavos: 22_000 })).rejects.toThrow("não permitida");
    await salvarConfiguracaoRh(admin, { ...(await consultarConfiguracaoRh()), tetoDiariaCentavos: 22_000, prazoDias: 12 });
    expect(await consultarConfiguracaoRh()).toMatchObject({ tetoDiariaCentavos: 22_000, prazoDias: 12, prazoContagem: "CORRIDOS" });
    await expect(salvarQuadro(gestor, { data: ontem, versao: 0, confirmar: false, itens: [item(dora, 25_000)] })).rejects.toThrow("teto");
    await expect(salvarQuadro(gestor, { data: somarDias(hoje, 1), versao: 0, confirmar: false, itens: [item(dora, 17_000)] })).rejects.toThrow("dia futuro");
    await expect(salvarQuadro(gestor, { data: somarDias(hoje, -5), versao: 0, confirmar: false, itens: [item(dora, 17_000)] })).rejects.toThrow("72 h");
  });

  it("rascunho, versão e confirmação: total de R$ 330,00 com Ivo fora", async () => {
    const rascunho = await salvarQuadro(gestor, { data: ontem, versao: 0, confirmar: false, itens: [item(dora, 17_000), item(edu, 16_000), item(ivo, 0, false)] });
    id = rascunho.id;
    expect(rascunho).toMatchObject({ status: "RASCUNHO", totalCentavos: 33_000, versao: 1 });
    await expect(salvarQuadro(gestor, { data: ontem, versao: 0, confirmar: false, itens: [] })).rejects.toThrow("outra aba");
    await expect(salvarQuadro(gestor, { data: ontem, versao: 1, confirmar: true, itens: [item(ivo, 0, false)] })).rejects.toThrow("ao menos uma pessoa");
    await expect(salvarQuadro(gestor, { data: ontem, versao: 1, confirmar: true, itens: [{ ...item(dora, 17_000), saida: "" }] })).rejects.toThrow("função, entrada, saída");
    expect(await salvarQuadro(gestor, { data: ontem, versao: 1, confirmar: true, itens: [item(dora, 17_000), item(edu, 16_000), item(ivo, 0, false)] })).toMatchObject({ status: "CONFIRMADO", totalCentavos: 33_000 });
    const lido = await consultarQuadro(ontem);
    expect(lido).toMatchObject({ status: "CONFIRMADO", editavel: false, totalCentavos: 33_000 });
    expect(lido.itens.map(i => i.nome)).toEqual(["Dora Demonstração", "Edu Teste", "Ivo Exemplo"]);
    await expect(salvarQuadro(gestor, { data: ontem, versao: lido.versao, confirmar: false, itens: [] })).rejects.toThrow("administrador precisa reabrir");
  });

  it("reabrir é do administrador; pagamento parcial e total travam o quadro, também no banco", async () => {
    const v = async () => (await estado.banco.rhQuadroDia.findUniqueOrThrow({ where: { id } })).versao;
    await expect(reabrirQuadroDoDia(gestor, id, await v(), "Diária da Dora veio errada")).rejects.toThrow("administrador");
    await reabrirQuadroDoDia(admin, id, await v(), "Diária da Dora veio errada");
    expect(await consultarQuadro(ontem)).toMatchObject({ status: "RASCUNHO", editavel: true });
    await expect(pagarQuadro(gestor, id, await v(), 1000)).rejects.toThrow("Confirme o quadro");
    await salvarQuadro(gestor, { data: ontem, versao: await v(), confirmar: true, itens: [item(dora, 17_000), item(edu, 16_000)] });
    expect(await pagarQuadro(gestor, id, await v(), 17_000)).toEqual({ status: "PAGO_PARCIAL" });
    await expect(reabrirQuadroDoDia(admin, id, await v(), "Diária da Dora veio errada")).rejects.toThrow("não reabre");
    await expect(pagarQuadro(gestor, id, await v(), 20_000)).rejects.toThrow("passa do total");
    await expect(estado.banco.rhQuadroItem.deleteMany({ where: { quadroId: id } })).rejects.toThrow();
    await expect(estado.banco.rhQuadroDia.update({ where: { id }, data: { totalCentavos: 1 } })).rejects.toThrow();
    expect(await pagarQuadro(gestor, id, await v(), 16_000)).toEqual({ status: "PAGO" });
    await expect(estado.banco.rhQuadroDia.update({ where: { id }, data: { status: "RASCUNHO" } })).rejects.toThrow();
    await expect(pagarQuadro(gestor, id, await v(), 100)).rejects.toThrow("já está pago");
    expect(await historicoPlantao()).toEqual([expect.objectContaining({ data: ontem, status: "PAGO", pessoas: 2, totalCentavos: 33_000, pagoCentavos: 33_000 })]);
  });
});
