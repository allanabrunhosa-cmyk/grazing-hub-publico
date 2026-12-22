import { prepararMigrationHubIsolada, limparIntegracaoHubIsolada } from "../login/migrations-hub-isoladas";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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
import { confirmarPedido, criarRascunhoPedido, editarInformacoesPedido, listarPedidos, salvarRascunhoPedido } from "@/lib/vendas/pedidos";
import { consultarHistoricoPedidosCliente } from "@/lib/vendas/clientes-consulta";

const schema = `teste_numero_canal_${randomUUID().replaceAll("-", "")}`;
let banco: Client | undefined, criado = false, sessao: SessaoAtual;
let clienteId: string, canalId: string, produtoId: string, cartaoId: string, categoriaId: string;
const chave = () => randomUUID();
const entrada = (dataCompra?: string): PedidoEntrada => ({ ...(dataCompra ? { dataCompra } : {}), clienteId, canalId, atendimento: "RETIRADA", prazo: "IMEDIATO", previsaoData: null, previsaoJanela: null, destinatario: null, endereco: null, observacoes: "Pedido sintético", desconto: "0", frete: "0", itens: [{ produtoId, quantidade: "1", escolhas: {}, precoManual: null }], pagamentoInformado: { formaId: cartaoId, parcelas: 1, vencimentos: [] } });
const novo = (numeroCanal?: string | null, modo: "HUB" | "EXTERNO" = "HUB") => criarRascunhoPedido({ ...entrada("2026-02-01"), ...(numeroCanal === undefined ? {} : { numeroCanal }) }, chave(), sessao, modo, modo === "HUB" ? 1 : 0);
const pedido = (id: string) => sim.prisma.pedidoVenda.findUniqueOrThrow({ where: { id } });

describe.skipIf(process.env.PEDIDOS_BANCO_TESTE !== "1")("Número do canal em PostgreSQL isolado", () => {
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
    const usuario = await sim.prisma.usuario.create({ data: { nome: "Operador sintético", email: "numero-canal@example.invalid", senhaHash: "inutil", perfilAcessoId: perfil.id } });
    sessao = { userId: usuario.id, nome: usuario.nome, versao: 0, admin: true, permissoes: {}, excecoes: {} } as SessaoAtual;
    clienteId = (await sim.prisma.clienteVenda.create({ data: { nome: "Pessoa compradora sintética", tipo: "PF", limiteCreditoAberto: null } })).id;
    categoriaId = (await sim.prisma.categoriaFinanceira.create({ data: { nome: "Receita sintética", grupo: "RECEITA_BRUTA" } })).id;
    canalId = (await sim.prisma.canalVenda.create({ data: { nome: "SITE", categoriaReceitaId: categoriaId } })).id;
    produtoId = (await sim.prisma.produtoVenda.create({ data: { nome: "Produto sintético", unidade: "UN", preco: "100.00" } })).id;
    cartaoId = (await sim.prisma.formaPagamentoVenda.create({ data: { nome: "Cartão sintético", tipo: "CARTAO_CREDITO", prazoDias: 10, inicioPrazo: "VENDA", contagemPrazo: "CORRIDOS" } })).id;
  }, 120000);
  afterAll(async () => {
    vi.useRealTimers(); await sim.prisma?.$disconnect(); if (!banco) return;
    await limparIntegracaoHubIsolada(banco, schema);
    if (criado && /^teste_numero_canal_[a-f0-9]{32}$/.test(schema)) await banco.query(`DROP SCHEMA "${schema}" CASCADE`);
    await banco.end();
  });

  it("grava o número, usa-o no título e o encontra na busca", async () => {
    const r = await novo("12345"); await confirmarPedido(r.id, 1, chave(), sessao);
    expect((await pedido(r.id)).numeroCanal).toBe("12345");
    expect((await sim.prisma.lancamentoFinanceiro.findFirstOrThrow({ where: { pedidoVendaId: r.id } })).descricao).toMatch(/^Pedido #12345 ·/);
    const lista = await listarPedidos({ busca: "12345" }); expect(lista.pedidos.map(p => [p.id, p.numeroCanal])).toEqual([[r.id, "12345"]]);
    expect(JSON.stringify(await consultarHistoricoPedidosCliente(clienteId, 1))).toContain("12345");
  });
  it("salva o orçamento sem número, mas recusa confirmar ou gravar formato de outro canal", async () => {
    const r = await novo(); await expect(confirmarPedido(r.id, 1, chave(), sessao)).rejects.toThrow("Informe o número do pedido no canal Site: 5 dígitos.");
    expect((await pedido(r.id)).status).toBe("RASCUNHO");
    await expect(novo("1234")).rejects.toThrow("deve ter 5 dígitos"); await expect(novo("A123")).rejects.toThrow("deve ter 5 dígitos");
    const salvo = await salvarRascunhoPedido(r.id, 1, { ...entrada("2026-02-01"), numeroCanal: "00042" }, chave(), sessao);
    await confirmarPedido(r.id, salvo.versao, chave(), sessao); expect((await pedido(r.id)).numeroCanal).toBe("00042");
  });
  it("corrige o número de pedido confirmado com histórico e o banco recusa formato inválido", async () => {
    const r = await novo("11111"); await confirmarPedido(r.id, 1, chave(), sessao);
    await expect(editarInformacoesPedido(r.id, 2, { numeroCanal: "1111", motivo: "Formato errado" }, chave(), sessao)).rejects.toThrow("5 dígitos");
    await editarInformacoesPedido(r.id, 2, { numeroCanal: "22222", motivo: "Número corrigido" }, chave(), sessao);
    expect((await pedido(r.id)).numeroCanal).toBe("22222");
    const evento = await sim.prisma.historicoPedidoVenda.findFirstOrThrow({ where: { pedidoId: r.id, tipo: "INFORMACOES_ATUALIZADAS" } });
    expect(evento.antes).toMatchObject({ numeroCanal: "11111" }); expect(evento.depois).toMatchObject({ numeroCanal: "22222" });
    await expect(sim.prisma.pedidoVenda.update({ where: { id: r.id }, data: { numeroCanal: "abc" } })).rejects.toThrow();
  });
  it("soma orçamentos à fila sem entrar em Todos e lê os pacotes da rolagem sem repetir", async () => {
    const confirmado = await novo("33333"); await confirmarPedido(confirmado.id, 1, chave(), sessao);
    const orcamento = await novo("44444");
    const ids = async (filtro: Parameters<typeof listarPedidos>[0]) => (await listarPedidos(filtro)).pedidos.map(p => p.id);
    const todos = await listarPedidos({ status: "operacionais" }), juntos = await listarPedidos({ status: "operacionais", incluirOrcamentos: true });
    expect(todos.pedidos.map(p => p.id)).toContain(confirmado.id); expect(todos.pedidos.map(p => p.id)).not.toContain(orcamento.id);
    expect(juntos.pedidos.map(p => p.id)).toEqual(expect.arrayContaining([confirmado.id, orcamento.id]));
    expect(juntos.quantidadeTotal).toBe(todos.quantidadeTotal + todos.contagensStatus.orcamento);
    expect(juntos.contagensStatus).toEqual(todos.contagensStatus); expect(juntos.carteira).toEqual(todos.carteira);
    expect(await ids({ status: "operacionais", etapaGestor: "rota", incluirOrcamentos: true })).toEqual(await ids({ status: "RASCUNHO" }));
    expect(await ids({ status: "operacionais", incluirOrcamentos: true, busca: "33333" })).toEqual([confirmado.id]);
    const base = await pedido(orcamento.id);
    await sim.prisma.pedidoVenda.createMany({ data: Array.from({ length: 120 }, (_, n) => ({ status: "RASCUNHO" as const, clienteId, chaveCriacao: chave(), hashCriacao: "0".repeat(64), criadoPorId: sessao.userId, fusoHorario: base.fusoHorario, modoFinanceiro: base.modoFinanceiro, createdAt: new Date(Date.UTC(2026, 0, 1, 0, n)) })) });
    const inteiro = await ids({ status: "RASCUNHO", paginaInicial: 1, pagina: 3 }), partes = [...await ids({ status: "RASCUNHO", pagina: 1 }), ...await ids({ status: "RASCUNHO", paginaInicial: 2, pagina: 3 })];
    expect(inteiro.length).toBeGreaterThanOrEqual(121); expect(new Set(inteiro).size).toBe(inteiro.length); expect(partes).toEqual(inteiro);
  });
});
