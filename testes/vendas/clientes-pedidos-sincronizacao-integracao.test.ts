import { prepararMigrationHubIsolada, limparIntegracaoHubIsolada } from "../login/migrations-hub-isoladas";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { SessaoAtual } from "@/lib/session";
import type { PedidoEntrada } from "@/lib/vendas/pedidos-dominio";

const sim = vi.hoisted(() => ({ prisma: null as unknown as PrismaClient }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ get prisma() { return sim.prisma; } }));
import { confirmarPedido, criarRascunhoPedido, editarInformacoesPedido } from "@/lib/vendas/pedidos";
import { salvarCliente } from "@/lib/vendas/persistencia";

const schema = `teste_cliente_sincronia_${randomUUID().replaceAll("-", "")}`;
let banco: Client | undefined, criado = false, sessao: SessaoAtual;
let clienteId: string, canalId: string, produtoId: string, cartaoId: string, categoriaId: string;
const chave = () => randomUUID();
const entrada = (dataCompra?: string): PedidoEntrada => ({ ...(dataCompra ? { dataCompra } : {}), clienteId, canalId, atendimento: "RETIRADA", prazo: "IMEDIATO", previsaoData: null, previsaoJanela: null, destinatario: null, endereco: null, observacoes: "Pedido sintético", desconto: "0", frete: "0", itens: [{ produtoId, quantidade: "1", escolhas: {}, precoManual: null }], pagamentoInformado: { formaId: cartaoId, parcelas: 1, vencimentos: [] } });
const pedido = (id: string) => sim.prisma.pedidoVenda.findUniqueOrThrow({ where: { id } });
const cliente = () => sim.prisma.clienteVenda.findUniqueOrThrow({ where: { id: clienteId } });
const postal = (numero: string) => ({ pais: "Brasil", cep: "01001000", logradouro: "Rua fictícia", numero, complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP" });
const CERTO = "+5519987654321", CORTADO = "+5555199876543";
let sequencia = 10000;
async function novo(confirmar = true) {
  const r = await criarRascunhoPedido({ ...entrada("2026-02-01"), numeroCanal: String(++sequencia) }, chave(), sessao, "HUB", 1);
  if (confirmar) await confirmarPedido(r.id, 1, chave(), sessao);
  return pedido(r.id);
}
async function cadastrar(dados: object) {
  const { dataNascimento, ...c } = await cliente();
  await salvarCliente({ ...c, dataNascimento: dataNascimento?.toISOString().slice(0, 10) ?? null, ...dados }, { userId: sessao.userId, nome: sessao.nome });
}
const cobrancaEditada = (p: Awaited<ReturnType<typeof pedido>>, extra: object) => {
  const { enderecos, selecionado, ...c } = p.cobrancaSnapshot as Record<string, unknown>; void enderecos; void selecionado;
  return { ...c, ...extra };
};

describe.skipIf(process.env.PEDIDOS_BANCO_TESTE !== "1")("Cadastro único do cliente nos pedidos em PostgreSQL isolado", () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "http://invalido");
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || !/^\/teste_[a-z0-9_]+$/.test(url.pathname) || process.env.PEDIDOS_AMBIENTE_ISOLADO !== "1") throw new Error("Exige banco sintético local explícito.");
    banco = new Client({ connectionString: url.toString() }); await banco.connect();
    await banco.query(`CREATE SCHEMA "${schema}"`); criado = true; await banco.query(`SET search_path TO "${schema}"`);
    const pastas = (await readdir("prisma/migrations", { withFileTypes: true })).filter(p => p.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    for (const pasta of pastas) {
      await banco.query(await prepararMigrationHubIsolada(banco, schema, pasta.name, await readFile(`prisma/migrations/${pasta.name}/migration.sql`, "utf8")));
    }
    sim.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString(), options: `-c search_path=${schema}` }, { schema }) });
    expect(await sim.prisma.$queryRaw`SELECT current_schema() AS schema`).toEqual([{ schema }]);
    const perfil = await sim.prisma.perfilAcesso.findUniqueOrThrow({ where: { sistema: "ADMINISTRADOR" } });
    const usuario = await sim.prisma.usuario.create({ data: { nome: "Operador sintético", email: "cliente-sincronia@example.invalid", senhaHash: "inutil", perfilAcessoId: perfil.id } });
    sessao = { userId: usuario.id, nome: usuario.nome, versao: 0, admin: true, permissoes: {}, excecoes: {} } as SessaoAtual;
    clienteId = (await sim.prisma.clienteVenda.create({ data: { nome: "Pessoa Sintética", primeiroNome: "Pessoa", sobrenome: "Sintética", tipo: "PF", email: "pessoa@example.invalid", limiteCreditoAberto: null } })).id;
    categoriaId = (await sim.prisma.categoriaFinanceira.create({ data: { nome: "Receita sintética", grupo: "RECEITA_BRUTA" } })).id;
    canalId = (await sim.prisma.canalVenda.create({ data: { nome: "SITE", categoriaReceitaId: categoriaId } })).id;
    produtoId = (await sim.prisma.produtoVenda.create({ data: { nome: "Produto sintético", unidade: "UN", preco: "100.00" } })).id;
    cartaoId = (await sim.prisma.formaPagamentoVenda.create({ data: { nome: "Cartão sintético", tipo: "CARTAO_CREDITO", prazoDias: 10, inicioPrazo: "VENDA", contagemPrazo: "CORRIDOS" } })).id;
  }, 120000);
  afterAll(async () => {
    vi.useRealTimers(); await sim.prisma?.$disconnect(); if (!banco) return;
    await limparIntegracaoHubIsolada(banco, schema);
    if (criado && /^teste_cliente_sincronia_[a-f0-9]{32}$/.test(schema)) await banco.query(`DROP SCHEMA "${schema}" CASCADE`);
    await banco.end();
  });

  beforeEach(async () => {
    await sim.prisma.clienteVenda.update({ where: { id: clienteId }, data: { telefone: CORTADO, documento: null, enderecos: [{ ...postal("10"), nome: "Endereço 1", destinatario: "" }], versao: { increment: 1 } } });
  });

  it("corrigir o cadastro corrige os pedidos já criados, com histórico e nova versão", async () => {
    const p = await novo(), outro = await novo();
    expect(p.compradorSnapshot).toMatchObject({ telefone: CORTADO }); expect(p.cobrancaSnapshot).toMatchObject({ selecionado: 0, telefone: CORTADO });
    await cadastrar({ telefone: CERTO, enderecos: [{ ...postal("42"), nome: "Endereço 1", destinatario: "" }] });
    for (const id of [p.id, outro.id]) {
      const depois = await pedido(id);
      expect(depois).toMatchObject({ versao: p.versao + 1, status: "CONFIRMADO", compradorSnapshot: { telefone: CERTO }, cobrancaSnapshot: { telefone: CERTO, numero: "42", selecionado: 0 } });
      expect(depois.total.toString()).toBe(p.total.toString());
      const eventos = await sim.prisma.historicoPedidoVenda.findMany({ where: { pedidoId: id, tipo: "CADASTRO_SINCRONIZADO" } });
      expect(eventos).toHaveLength(1); expect(eventos[0]).toMatchObject({ usuarioId: sessao.userId, versaoAnterior: p.versao, versaoNova: p.versao + 1 });
    }
    await cadastrar({ observacoes: "Sem efeito nos pedidos" });
    expect((await pedido(p.id)).versao).toBe(p.versao + 1);
  });

  it("nota emitida preserva endereço e titular, mas o telefone acompanha; pedido histórico não muda", async () => {
    const p = await novo(), historico = await novo();
    await sim.prisma.documentoFiscalSaida.create({ data: { pedidoId: p.id, versaoPedido: p.versao, payload: { prova: "intacta" }, hashPayload: "f".repeat(64), criadoPorId: sessao.userId, criadoPorNome: sessao.nome, status: "AUTORIZADO", ambiente: "PRODUCAO" } });
    await sim.prisma.$executeRaw`UPDATE "PedidoVenda" SET origem='HISTORICO' WHERE id=${historico.id}`.catch(() => 0);
    const origem = (await pedido(historico.id)).origem;
    await cadastrar({ telefone: CERTO, documento: "12345678909", enderecos: [{ ...postal("42"), nome: "Endereço 1", destinatario: "" }] });
    expect(await pedido(p.id)).toMatchObject({ compradorSnapshot: { telefone: CERTO, documento: null }, cobrancaSnapshot: { telefone: CERTO, numero: "10" } });
    if (origem === "HISTORICO") expect((await pedido(historico.id)).versao).toBe(historico.versao);
    expect((await sim.prisma.documentoFiscalSaida.findFirstOrThrow({ where: { pedidoId: p.id } })).payload).toEqual({ prova: "intacta" });
  });

  it("editar a cobrança no pedido corrige o cadastro e os outros pedidos, uma única vez", async () => {
    const p = await novo(), outro = await novo(), antes = await cliente(), operacao = chave();
    const edicao = { cobranca: cobrancaEditada(p, { telefone: CERTO, numero: "77", documento: "12345678909" }), motivo: "Correção pelo pedido" };
    const r = await editarInformacoesPedido(p.id, p.versao, edicao, operacao, sessao);
    expect(await cliente()).toMatchObject({ telefone: CERTO, documento: "12345678909", versao: antes.versao + 1, nome: antes.nome, email: antes.email, enderecos: [{ numero: "77" }] });
    const esperado = { compradorSnapshot: { telefone: CERTO, documento: "12345678909" }, cobrancaSnapshot: { telefone: CERTO, numero: "77", documento: "12345678909", selecionado: 0 } };
    expect(await pedido(p.id)).toMatchObject({ ...esperado, versao: p.versao + 1 }); expect(await pedido(outro.id)).toMatchObject(esperado);
    expect(await editarInformacoesPedido(p.id, p.versao, edicao, operacao, sessao)).toMatchObject({ versao: r.versao });
    expect((await cliente()).versao).toBe(antes.versao + 1);
    await expect(editarInformacoesPedido(p.id, p.versao, edicao, chave(), sessao)).rejects.toThrow("mudou em outra tela");
  });

  it("sem permissão em Clientes nada é gravado, nem no pedido nem no cadastro", async () => {
    const p = await novo(), antes = await cliente();
    const perfil = await sim.prisma.perfilAcesso.create({ data: { nome: "Pedidos sintético", permissoes: { "vendas.pedidos": ["visualizar", "editar"], "vendas.pedidos.revisar": ["visualizar", "editar"] } } });
    const usuario = await sim.prisma.usuario.create({ data: { nome: "Só pedidos", email: "so-pedidos@example.invalid", senhaHash: "inutil", perfilAcessoId: perfil.id } });
    const restrito = { userId: usuario.id, nome: usuario.nome, versao: 0, admin: false, permissoes: perfil.permissoes, excecoes: {} } as unknown as SessaoAtual;
    await expect(editarInformacoesPedido(p.id, p.versao, { cobranca: cobrancaEditada(p, { telefone: CERTO }), motivo: "Sem acesso" }, chave(), restrito)).rejects.toThrow("não permite editar Clientes");
    expect(await cliente()).toMatchObject({ versao: antes.versao, telefone: CORTADO }); expect((await pedido(p.id)).versao).toBe(p.versao);
    await editarInformacoesPedido(p.id, p.versao, { previsaoData: null, previsaoJanela: null, motivo: "Agenda continua permitida" }, chave(), restrito);
  });

  it("recusa telefone novo com o DDI no lugar do DDD e não trava a edição do legado", async () => {
    await cadastrar({ observacoes: "Legado editável" });
    await expect(cadastrar({ telefone: "+5555199870000" })).rejects.toThrow("código do país");
    expect((await cliente()).telefone).toBe(CORTADO);
  });

  it("gravações simultâneas do cadastro e do pedido não se bloqueiam", async () => {
    const p = await novo();
    const r = await Promise.allSettled([cadastrar({ telefone: CERTO }), editarInformacoesPedido(p.id, p.versao, { cobranca: cobrancaEditada(p, { numero: "88" }), motivo: "Concorrência" }, chave(), sessao)]);
    expect(r.filter(x => x.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
    for (const x of r) if (x.status === "rejected") expect(String(x.reason)).toMatch(/outra tela/);
    const c = await cliente(), final = await pedido(p.id);
    expect((final.compradorSnapshot as { telefone: string }).telefone).toBe(c.telefone);
    expect((final.cobrancaSnapshot as { numero: string }).numero).toBe((c.enderecos as { numero: string }[])[0].numero);
  });
});
