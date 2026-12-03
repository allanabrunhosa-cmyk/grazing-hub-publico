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
import { abrirDesligamento, anexarDesligamento, avancarEtapa, cancelarDesligamento, confirmarReciboPublico, consultarDesligamentos, criarEntrega, detalheDesligamento, documentoPublico, lerReciboPublico, pedirCodigoPublico, reabrirDesligamento, reciboAssinado, registrarPedidoContador, removerAnexoDesligamento, salvarCondicoes, salvarValores, verificarCodigoPublico, MENSAGEM_RECIBO_RECUSADO } from "@/lib/rh/desligamentos";
import { hojeCivilRh, somarDias } from "@/lib/rh/datas";
import type { SessaoAtual } from "@/lib/session";

// Exemplo do blueprint "Rescisão" no PostgreSQL isolado. Pessoas, CPF, valores e arquivos são fictícios.
const esquema = "teste_rh_" + randomUUID().replaceAll("-", "");
const admin = { userId: "rh-admin", nome: "Administradora fictícia", admin: true, versao: 0, permissoes: {}, excecoes: {} } as unknown as SessaoAtual;
const gestor = { userId: "rh-gestor", nome: "Gestora fictícia", admin: false, versao: 0, permissoes: { rh: ["visualizar"], "rh.desligamentos": ["visualizar", "adicionar", "editar", "excluir"] }, excecoes: {} } as unknown as SessaoAtual;
const CPF = "52998224725", hoje = hojeCivilRh();
const pdf = (texto: string) => ({ nome: "doc.pdf", bytes: new Uint8Array(Buffer.from(`%PDF-1.7 ${texto}`)) });
const jpeg = () => { const b = new Uint8Array(256); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const condicoes = { tipo: "SEM_JUSTA_CAUSA", tipoAviso: "INDENIZADO", diasAviso: null, inicioAviso: "", dataDesligamento: hoje, motivo: "", justaCausa: { alinea: "", dataFato: "", descricao: "" } };
let banco: Client | undefined, criado = false, ana = "", bia = "", id = "";
const versao = async () => (await estado.banco.rhDesligamento.findUniqueOrThrow({ where: { id } })).versao;
const avancar = async (etapa: string) => avancarEtapa(gestor, id, await versao(), etapa, `op-${randomUUID()}`);

describe.skipIf(process.env.RH_BANCO_TESTE !== "1")("desligamento e recibo no PostgreSQL isolado", () => {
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
    const perfilGestor = await estado.banco.perfilAcesso.create({ data: { nome: "Desligamentos de teste", permissoes: gestor.permissoes } });
    await estado.banco.usuario.create({ data: { id: admin.userId, nome: admin.nome, email: "rh-admin@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilAdmin.id } });
    await estado.banco.usuario.create({ data: { id: gestor.userId, nome: gestor.nome, email: "rh-gestor@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilGestor.id } });
    const cargoId = (await salvarCargo(admin, { nome: "Auxiliar de cozinha", setor: "Cozinha", exigeRegulamento: false, ativo: true })).id;
    ana = (await salvarColaborador(admin, { nome: "Ana Exemplo", cargoId, dataAdmissao: "2025-01-06", pessoais: { cpf: CPF, email: "ana@example.invalid", celular: "", salarioCentavos: null, tipoContrato: "", observacao: "", dados: {} } })).id;
    await estado.banco.usuario.create({ data: { id: "rh-ana", nome: "Ana Exemplo", email: "ana-login@example.invalid", senhaHash: "sem-login", perfilAcessoId: perfilGestor.id } });
    await estado.banco.rhColaborador.update({ where: { id: ana }, data: { usuarioId: "rh-ana" } });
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

  it("abrir marca o colaborador, corta o acesso e impede processo duplicado ou próprio", async () => {
    await expect(abrirDesligamento(gestor, { colaboradorId: ana, tipo: "OUTRO", motivo: "" })).rejects.toThrow("tipo");
    await expect(abrirDesligamento(gestor, { colaboradorId: bia, tipo: "ACORDO", motivo: "", excecaoAcesso: { ate: somarDias(hoje, 90), motivo: "Passagem de função" } })).rejects.toThrow("60 dias");
    await estado.banco.rhColaborador.update({ where: { id: bia }, data: { usuarioId: gestor.userId } });
    await expect(abrirDesligamento(gestor, { colaboradorId: bia, tipo: "ACORDO", motivo: "" })).rejects.toThrow("próprio desligamento");
    id = (await abrirDesligamento(gestor, { colaboradorId: ana, tipo: "PEDIDO_DEMISSAO", motivo: "Pediu para sair" })).id;
    expect((await estado.banco.rhColaborador.findUniqueOrThrow({ where: { id: ana } })).status).toBe("EM_DESLIGAMENTO");
    expect(await estado.banco.usuario.findUniqueOrThrow({ where: { id: "rh-ana" } })).toMatchObject({ ativo: false, sessaoVersao: 1 });
    expect((await detalheDesligamento(id))!.acesso.revogadoEm).not.toBeNull();
    await expect(abrirDesligamento(gestor, { colaboradorId: ana, tipo: "ACORDO", motivo: "" })).rejects.toThrow("já está em desligamento");
  });

  it("não pula etapa e exige condições, documento do tipo e pedido ao contador", async () => {
    expect((await avancar("RETORNO_CONTABILIDADE")).bloqueios[0].codigo).toBe("PULO_DE_ETAPA");
    expect((await avancar("AGUARDANDO_CONTABILIDADE")).bloqueios.map(b => b.codigo)).toEqual(expect.arrayContaining(["AVISO", "DATA_DESLIGAMENTO", "CARTA_DEMISSAO"]));
    await expect(anexarDesligamento(gestor, id, "trct", pdf("cedo"))).resolves.toBeDefined(); // anexo de etapa futura pode chegar antes
    await salvarCondicoes(gestor, id, await versao(), condicoes).then(() => { throw new Error("deveria travar"); }).catch(e => expect(String(e)).toContain("não mudam mais"));
    await removerAnexoDesligamento(gestor, id, (await detalheDesligamento(id))!.anexos[0].id);
    await expect(salvarCondicoes(gestor, id, 999, condicoes)).rejects.toThrow("outra aba");
    await salvarCondicoes(gestor, id, await versao(), condicoes);
    expect((await avancar("AGUARDANDO_CONTABILIDADE")).bloqueios).toEqual([]);
    expect((await avancar("RETORNO_CONTABILIDADE")).bloqueios[0].codigo).toBe("PEDIDO_CONTADOR");
    await registrarPedidoContador(gestor, id, await versao(), "EMAIL");
    expect((await avancar("RETORNO_CONTABILIDADE")).bloqueios).toEqual([]);
  });

  it("retorno do contador: anexos, valores e prazo de 10 dias corridos", async () => {
    await expect(anexarDesligamento(gestor, id, "trct", { nome: "x.txt", bytes: new Uint8Array([1, 2, 3]) })).rejects.toThrow("foto");
    expect((await avancar("AGUARDANDO_PAGAMENTO")).bloqueios.map(b => b.codigo)).toEqual(["TRCT", "VALOR_LIQUIDO", "COMUNICADO", "MULTA_FGTS", "GUIA_FGTS"]);
    for (const chave of ["trct", "comunicado", "guia_fgts"]) await anexarDesligamento(gestor, id, chave, pdf(chave));
    await salvarValores(gestor, id, await versao(), { valorLiquidoCentavos: 412_350, multaFgtsCentavos: 98_000, prazoInformado: "", chavePix: "ana@example.invalid" });
    const detalhe = (await detalheDesligamento(id))!;
    expect(detalhe).toMatchObject({ termino: hoje, prazo: somarDias(hoje, 10), situacao: "NO_PRAZO", condicoesEditaveis: false, bloqueios: [] });
    expect((await consultarDesligamentos())[0]).toMatchObject({ id, faltam: 0, reciboAssinado: false });
  });

  let token = "";
  it("link de recebimento: CPF e código abrem os documentos; confirmar grava recibo íntegro", async () => {
    await expect(criarEntrega(gestor, id, await versao(), ["guia_fgts"])).rejects.toThrow("TRCT sempre vai");
    const primeiro = await criarEntrega(gestor, id, await versao(), ["trct", "guia_fgts"]);
    token = (await criarEntrega(gestor, id, await versao(), ["trct", "guia_fgts"])).token;
    expect(await lerReciboPublico(primeiro.token)).toEqual({ erro: MENSAGEM_RECIBO_RECUSADO }); // link anterior revogado
    expect(await lerReciboPublico("x".repeat(43))).toEqual({ erro: MENSAGEM_RECIBO_RECUSADO });
    const antes = await lerReciboPublico(token);
    expect("recibo" in antes && antes.recibo).toMatchObject({ primeiroNome: "Ana", verificado: false, documentos: [] });
    expect(await documentoPublico(token, "sem-sessao", "trct")).toBeNull();
    expect(await pedirCodigoPublico(token, "11144477735")).toEqual({ erro: expect.stringContaining("Confira o CPF") });
    const pedido = await pedirCodigoPublico(token, CPF);
    if (!("ok" in pedido)) throw new Error("código não gerado");
    expect(pedido.emailMascarado).toBe("a•••@example.invalid");
    const errado = pedido.envio.codigo === "000000" ? "000001" : "000000";
    expect(await verificarCodigoPublico(token, errado)).toEqual({ erro: "Código incorreto." });
    const sessao = await verificarCodigoPublico(token, pedido.envio.codigo);
    if (!("ok" in sessao)) throw new Error("sessão não aberta");
    const lido = await lerReciboPublico(token, sessao.sessao);
    expect("recibo" in lido && lido.recibo.documentos.map(d => d.chave)).toEqual(["trct", "guia_fgts"]);
    expect((await documentoPublico(token, sessao.sessao, "trct"))!.mime).toBe("application/pdf");
    expect(await documentoPublico(token, sessao.sessao, "comunicado")).toBeNull(); // fora do link
    const incompleto = await confirmarReciboPublico(token, sessao.sessao, { aceite: true, rolouAteOFim: true });
    expect("bloqueios" in incompleto && incompleto.bloqueios.map(b => b.codigo)).toEqual(["SELFIE", "LOCALIZACAO"]);
    expect(await confirmarReciboPublico(token, "outra-sessao", { aceite: true, rolouAteOFim: true, selfie: jpeg(), ausencias: { local: "negada" } })).toMatchObject({ bloqueios: [{ codigo: "CODIGO" }] });
    const ok = await confirmarReciboPublico(token, sessao.sessao, { aceite: true, rolouAteOFim: true, selfie: jpeg(), ausencias: { local: "negada" }, userAgent: "teste" });
    if (!("ok" in ok)) throw new Error("recibo não confirmado");
    expect(ok.reciboHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await confirmarReciboPublico(token, sessao.sessao, { aceite: true, rolouAteOFim: true, selfie: jpeg(), ausencias: { local: "negada" } })).toMatchObject({ bloqueios: expect.arrayContaining([expect.objectContaining({ codigo: "JA_CONFIRMADO" })]) });
    const entrega = (await detalheDesligamento(id))!.entregas[0];
    expect(entrega).toMatchObject({ estado: "ASSINADO", reciboHash: ok.reciboHash, temSelfie: true, ausencias: ["Localização: negada"] });
    expect(await reciboAssinado(id, entrega.id)).toMatchObject({ integro: true, reciboHash: ok.reciboHash });
    await estado.banco.rhEntregaDesligamento.update({ where: { id: entrega.id }, data: { evidencia: { ...(await estado.banco.rhEntregaDesligamento.findUniqueOrThrow({ where: { id: entrega.id } })).evidencia as object, nome: "Outra Pessoa" } } });
    expect((await reciboAssinado(id, entrega.id))!.integro).toBe(false); // adulteração aparece
  });

  it("encerrar vínculo desliga o colaborador; cancelar deixa de valer e reabrir exige permissão própria", async () => {
    await expect(removerAnexoDesligamento(gestor, id, (await detalheDesligamento(id))!.anexos.find(a => a.chave === "trct")!.id)).rejects.toThrow("recibo assinado");
    const operacao = "op-encerrar-vinculo-1", v = await versao();
    expect((await avancarEtapa(gestor, id, v, "AGUARDANDO_PAGAMENTO", operacao)).bloqueios).toEqual([]);
    expect((await avancarEtapa(gestor, id, v, "AGUARDANDO_PAGAMENTO", operacao)).bloqueios).toEqual([]); // repetição da mesma operação não refaz nada
    expect(await estado.banco.rhColaborador.findUniqueOrThrow({ where: { id: ana } })).toMatchObject({ status: "DESLIGADO" });
    await expect(cancelarDesligamento(gestor, id, await versao(), "Mudou de ideia depois")).rejects.toThrow("reabrir, não cancelar");
    expect((await avancar("CONCLUIDO")).bloqueios.map(b => b.codigo)).toEqual(["COMPROVANTE_PAGAMENTO", "COMPROVANTE_GUIA_FGTS"]);
    await expect(anexarDesligamento(gestor, id, "termo_quitacao", pdf("tarde"))).rejects.toThrow("reabra o processo");
    for (const chave of ["comprovante_pagamento", "comprovante_guia_fgts"]) await anexarDesligamento(gestor, id, chave, pdf(chave));
    expect((await avancar("CONCLUIDO")).bloqueios).toEqual([]);
    expect((await detalheDesligamento(id))!.pagoEm).not.toBeNull();
    await expect(reabrirDesligamento(gestor, id, await versao(), "Guia do FGTS veio errada")).rejects.toThrow("não permitida");
    await reabrirDesligamento(admin, id, await versao(), "Guia do FGTS veio errada");
    expect((await detalheDesligamento(id))!).toMatchObject({ etapa: "RETORNO_CONTABILIDADE", pagoEm: null });
    const tipos = (await estado.banco.rhEventoDesligamento.findMany({ where: { desligamentoId: id } })).map(e => e.tipo);
    expect(tipos).toEqual(expect.arrayContaining(["ABERTO", "ACESSO_REVOGADO", "PEDIDO_CONTADOR", "LINK_ENVIADO", "LINK_VERIFICADO", "RECIBO_ASSINADO", "ETAPA", "REABERTO"]));
    await expect(estado.banco.rhEventoDesligamento.deleteMany({ where: { desligamentoId: id } })).rejects.toThrow(); // histórico é somente inclusão
  });

  it("cancelar antes do vínculo devolve a situação anterior, sem devolver o acesso", async () => {
    await estado.banco.rhColaborador.update({ where: { id: bia }, data: { usuarioId: null, status: "FERIAS" } });
    const outro = (await abrirDesligamento(gestor, { colaboradorId: bia, tipo: "ACORDO", motivo: "", excecaoAcesso: { ate: somarDias(hoje, 5), motivo: "Passagem de função para a equipe" } })).id;
    const v = (await estado.banco.rhDesligamento.findUniqueOrThrow({ where: { id: outro } })).versao;
    await expect(cancelarDesligamento(gestor, outro, v, "curto")).rejects.toThrow("motivo");
    await cancelarDesligamento(gestor, outro, v, "Colaboradora desistiu do acordo");
    expect((await estado.banco.rhColaborador.findUniqueOrThrow({ where: { id: bia } })).status).toBe("FERIAS");
    expect((await abrirDesligamento(gestor, { colaboradorId: bia, tipo: "PEDIDO_DEMISSAO", motivo: "" })).id).not.toBe(outro); // processo cancelado não bloqueia um novo
  });
});
