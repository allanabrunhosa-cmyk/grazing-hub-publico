import { prepararMigrationHubIsolada, limparIntegracaoHubIsolada } from "../login/migrations-hub-isoladas";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { config } from "dotenv";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { SessaoAtual } from "@/lib/session";

const sim = vi.hoisted(() => ({ prisma: null as unknown as PrismaClient, sessao: null as SessaoAtual | null }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return sim.prisma; } }));
vi.mock("@/lib/session", () => ({ getSession: async () => sim.sessao }));
vi.mock("server-only", () => ({}));
import { cancelarPedido, confirmarPedido, criarRascunhoPedido, mudarStatusGestorPedido, obterPedido, registrarRecebimentoPedido, salvarMovimentacaoEstoqueGestorPedidos } from "@/lib/vendas/pedidos";
import { consultarReceitaPedidos, salvarReceitaPedidos } from "@/lib/vendas/pedidos-receita";
import { pedidoSemReceita } from "@/lib/vendas/pedidos-receita-dominio";
import { carregarFonteDre, carregarFonteFluxo } from "@/lib/financeiro/fontes-relatorios";
import { calcularDre } from "@/lib/financeiro/calcularDre";
import { calcularPlanilhaFluxoCaixa } from "@/lib/financeiro/fluxoCaixa";

const esquema = `teste_pedidos_receita_${randomUUID().replaceAll("-", "")}`;
const chave = () => randomUUID();
let banco: Client | undefined;
let criado = false;
let admin: SessaoAtual, gerente: SessaoAtual;
let clienteId: string, canalId: string, produto300: string, produto100: string, categoriaId: string, formaId: string, contaId: string;
const entrada = (produtoId: string) => ({ dataCompra: "2026-09-20", clienteId, canalId, atendimento: "ENTREGA", prazo: "IMEDIATO", previsaoData: null, previsaoJanela: null,
  destinatario: { nome: "Destinatário sintético", contato: "" }, endereco: { cep: "00000000", logradouro: "Rua sintética", numero: "1", complemento: "", bairro: "", cidade: "Cidade sintética", uf: "SP" }, observacoes: "Teste receita", desconto: "0.00", frete: "0.00",
  itens: [{ produtoId, quantidade: "1", escolhas: {}, precoManual: null }], pagamentoInformado: { formaId, parcelas: 1, vencimentos: [] } });
async function confirmado(produtoId: string) {
  const rascunho = await criarRascunhoPedido(entrada(produtoId), chave(), admin, "HUB", 1);
  return confirmarPedido(rascunho.id, 1, chave(), admin);
}
const titulos = (pedidoId: string) => sim.prisma.lancamentoFinanceiro.findMany({ where: { pedidoVendaId: pedidoId }, orderBy: { id: "asc" } });
const periodo = { de: new Date("2026-09-01T00:00:00Z"), ate: new Date("2026-10-31T23:59:59Z") };
async function relatorios() {
  const dre = await carregarFonteDre(sim.prisma);
  if (dre.excedido) throw new Error("Fonte da DRE truncada.");
  const fluxo = await carregarFonteFluxo(sim.prisma);
  return {
    competencia: calcularDre(dre.linhas, periodo, "COMPETENCIA").faturamentoBruto,
    caixa: calcularDre(dre.linhas, periodo, "CAIXA").faturamentoBruto,
    fluxo: calcularPlanilhaFluxoCaixa(0, fluxo, { de: "2026-09-01", ate: "2026-10-31" }, undefined, [], "2026-09-01").totalReceitasGeral,
    aReceber: fluxo.filter(l => l.tipo === "RECEITA" && l.status === "PENDENTE").map(l => l.pedidoVendaId),
  };
}
async function trocar(gerarReceita: boolean, cancelarPendentes = false, sessao = admin, operacao = chave()) {
  const atual = await consultarReceitaPedidos(admin);
  return salvarReceitaPedidos(gerarReceita, cancelarPendentes, atual.versao, operacao, sessao);
}

describe.skipIf(process.env.PEDIDOS_BANCO_TESTE !== "1")("Chave Pedidos geram receita no PostgreSQL isolado", () => {
  beforeAll(async () => {
    config({ quiet: true });
    const url = new URL(process.env.DATABASE_URL!);
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Somente PostgreSQL local.");
    banco = new Client({ connectionString: url.toString() });
    await banco.connect();
    await banco.query(`CREATE SCHEMA "${esquema}"`); criado = true;
    await banco.query(`SET search_path TO "${esquema}"`);
    const pastas = (await readdir("prisma/migrations", { withFileTypes: true })).filter(p => p.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    for (const pasta of pastas) await banco.query(await prepararMigrationHubIsolada(banco, esquema, pasta.name, await readFile(`prisma/migrations/${pasta.name}/migration.sql`, "utf8")));
    sim.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString(), options: `-c search_path=${esquema}` }, { schema: esquema }) });
    expect(await sim.prisma.$queryRaw`SELECT current_schema() AS esquema`).toEqual([{ esquema }]);
    const perfil = await sim.prisma.perfilAcesso.findUniqueOrThrow({ where: { sistema: "ADMINISTRADOR" } });
    const usuario = await sim.prisma.usuario.create({ data: { nome: "Admin receita sintético", email: "pedidos-receita-admin@example.invalid", senhaHash: "inutil", perfilAcessoId: perfil.id } });
    // Perfil amplo, porém não Administrador: a chave é exclusiva do perfil de sistema.
    const perfilGerente = await sim.prisma.perfilAcesso.create({ data: { nome: "Gerente receita sintético", permissoes: { "configuracoes.loja": ["visualizar", "editar"], "vendas.pedidos": ["visualizar", "adicionar", "editar"] } } });
    const outro = await sim.prisma.usuario.create({ data: { nome: "Gerente receita sintético", email: "pedidos-receita-gerente@example.invalid", senhaHash: "inutil", perfilAcessoId: perfilGerente.id } });
    const base = { email: "", admin: true, versao: 0, permissoes: {}, excecoes: {}, perfilNome: "" } as SessaoAtual;
    admin = { ...base, userId: usuario.id, nome: usuario.nome };
    sim.sessao = admin;
    gerente = { ...base, admin: false, userId: outro.id, nome: outro.nome };
    clienteId = (await sim.prisma.clienteVenda.create({ data: { nome: "Comprador receita sintético", tipo: "PF" } })).id;
    categoriaId = (await sim.prisma.categoriaFinanceira.create({ data: { nome: "Receita sintética de Pedidos", grupo: "RECEITA_BRUTA" } })).id;
    canalId = (await sim.prisma.canalVenda.create({ data: { nome: "INTERNO", categoriaReceitaId: categoriaId } })).id;
    produto300 = (await sim.prisma.produtoVenda.create({ data: { nome: "Caixa R$ 300 sintética", unidade: "UN", preco: "300.00" } })).id;
    produto100 = (await sim.prisma.produtoVenda.create({ data: { nome: "Caixa R$ 100 sintética", unidade: "UN", preco: "100.00" } })).id;
    formaId = (await sim.prisma.formaPagamentoVenda.create({ data: { nome: "Pix sintético sem taxa", tipo: "PIX" } })).id;
    contaId = (await sim.prisma.contaBancaria.create({ data: { nome: "Conta sintética de Pedidos" } })).id;
  }, 120000);
  afterAll(async () => {
    await sim.prisma?.$disconnect(); if (!banco) return;
    await limparIntegracaoHubIsolada(banco, esquema);
    if (criado && /^teste_pedidos_receita_[a-f0-9]{32}$/.test(esquema)) await banco.query(`DROP SCHEMA "${esquema}" CASCADE`);
    await banco.end();
  });

  it("nasce ligada: confirmar gera a receita em DRE, fluxo e contas a receber", async () => {
    expect(await consultarReceitaPedidos(admin)).toMatchObject({ gerarReceita: true, versao: 0, podeAlterar: true, pendentes: { quantidade: 0, total: "0.00" }, preservadas: 0 });
    const pedido = await confirmado(produto300);
    expect((await titulos(pedido.id)).map(t => [t.tipo, t.status, t.valor.toString()])).toEqual([["RECEITA", "PENDENTE", "300"]]);
    const r = await relatorios();
    expect(r).toMatchObject({ competencia: 300, fluxo: 300 });
    expect(r.aReceber).toEqual([pedido.id]);
    expect(await consultarReceitaPedidos(admin)).toMatchObject({ pendentes: { quantidade: 1, total: "300.00" } });
  });

  it("só o Administrador altera, com versão, idempotência e auditoria", async () => {
    expect((await consultarReceitaPedidos(gerente)).podeAlterar).toBe(false);
    await expect(trocar(false, false, gerente)).rejects.toThrow("Somente o Administrador");
    await expect(salvarReceitaPedidos(false, false, 0, chave(), { ...admin, versao: 99 })).rejects.toThrow("sessão");
    await expect(salvarReceitaPedidos("nao" as unknown as boolean, false, 0, chave(), admin)).rejects.toThrow("inválida");
    await expect(salvarReceitaPedidos(true, true, 0, chave(), admin)).rejects.toThrow("só acompanha o desligamento");
    await expect(salvarReceitaPedidos(true, false, 0, chave(), admin)).rejects.toThrow("Nenhuma alteração");
    await expect(salvarReceitaPedidos(false, false, 7, chave(), admin)).rejects.toThrow("alterada em outra tela");
    expect((await consultarReceitaPedidos(admin)).gerarReceita).toBe(true);

    const operacao = chave();
    const salvo = await salvarReceitaPedidos(false, false, 0, operacao, admin);
    expect(salvo).toEqual({ gerarReceita: false, versao: 1, canceladas: 0, totalCancelado: "0.00" });
    expect(await salvarReceitaPedidos(false, false, 0, operacao, admin)).toEqual(salvo);
    await expect(salvarReceitaPedidos(true, false, 0, operacao, admin)).rejects.toThrow("outros dados");
    const auditoria = await sim.prisma.historicoCadastroVenda.findMany({ where: { entidade: "PEDIDOS_RECEITA" } });
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ usuarioId: admin.userId, antes: { gerarReceita: true, versao: 0 }, depois: { gerarReceita: false, versao: 1, canceladas: 0 } });
    // Desligar sem marcar o cancelamento preserva os títulos existentes.
    expect((await relatorios()).competencia).toBe(300);
  });

  it("desligada: confirma sem receita e mantém a operação, o cancelamento e o histórico", async () => {
    const antes = await relatorios();
    const quantidade = await sim.prisma.lancamentoFinanceiro.count();
    const pedido = await confirmado(produto100);
    expect(pedido.status).toBe("CONFIRMADO");
    expect(await titulos(pedido.id)).toEqual([]);
    expect(await sim.prisma.lancamentoFinanceiro.count()).toBe(quantidade);
    expect(await relatorios()).toEqual(antes);
    const detalhe = await obterPedido(pedido.id) as { historicoFinanceiro: { tipo: string }[]; financeiro: { saldo: string; titulos: unknown[] } };
    expect(pedidoSemReceita(detalhe.historicoFinanceiro)).toBe(true);
    expect(detalhe.financeiro).toMatchObject({ saldo: "0.00", titulos: [] });
    await expect(registrarRecebimentoPedido(pedido.id, "titulo-inexistente", "100.00", contaId, "2026-09-21", chave(), admin)).rejects.toThrow();

    // Etapas do Gestor seguem até a entrega sem título.
    let versao = pedido.versao;
    for (const etapa of ["EM_PREPARO", "PRONTO", "EM_ENTREGA", "ENTREGUE"]) {
      await mudarStatusGestorPedido(pedido.id, versao, "avancar", chave(), admin);
      const atual = await sim.prisma.pedidoVenda.findUniqueOrThrow({ where: { id: pedido.id } });
      expect(atual.statusOperacional).toBe(etapa);
      versao = atual.versao;
    }
    const outro = await confirmado(produto100);
    const cancelado = await cancelarPedido(outro.id, outro.versao, "Cliente desistiu da compra", chave(), admin);
    expect(cancelado.status).toBe("CANCELADO");
    expect(await sim.prisma.lancamentoFinanceiro.count()).toBe(quantidade);
    expect(await relatorios()).toEqual(antes);
  });

  it("desligada: recusa crédito do cliente e dispensa a categoria do canal", async () => {
    const semCategoria = await sim.prisma.canalVenda.create({ data: { nome: "Canal sem categoria sintético" } });
    const rascunho = await criarRascunhoPedido({ ...entrada(produto100), canalId: semCategoria.id }, chave(), admin, "HUB", 1);
    await expect(confirmarPedido(rascunho.id, 1, chave(), admin, { categoriaId: "", dataCompetencia: "", creditoUtilizado: "10.00", parcelas: [] })).rejects.toThrow("Crédito do cliente não pode ser usado");
    expect((await confirmarPedido(rascunho.id, 1, chave(), admin)).status).toBe("CONFIRMADO");
    expect(await titulos(rascunho.id)).toEqual([]);
  });

  it("sem forma de pagamento no orçamento, a confirmação é recusada mesmo com condição financeira", async () => {
    const condicao = { categoriaId, dataCompetencia: "2026-09-20", creditoUtilizado: "0.00", parcelas: [{ valor: "100.00", vencimento: "2026-09-20", formaPagamentoVendaId: formaId }] };
    const semPagamento = { ...entrada(produto100), pagamentoInformado: null };
    const legado = await criarRascunhoPedido(semPagamento, chave(), admin, "HUB", 0), atual = await criarRascunhoPedido(semPagamento, chave(), admin, "HUB", 1);
    for (const r of [legado, atual]) {
      await expect(confirmarPedido(r.id, r.versao, chave(), admin)).rejects.toThrow("forma de pagamento");
      await expect(confirmarPedido(r.id, r.versao, chave(), admin, condicao)).rejects.toThrow("forma de pagamento");
      expect(await sim.prisma.pedidoVenda.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "RASCUNHO", versao: r.versao });
      expect(await sim.prisma.historicoFinanceiroPedido.count({ where: { pedidoId: r.id } })).toBe(0);
    }
  });

  it("religar vale para novas confirmações e não cria receita retroativa", async () => {
    const semReceita = await confirmado(produto100);
    // Orçamento feito com a chave desligada e confirmado depois de religar gera receita.
    const orcamento = await criarRascunhoPedido(entrada(produto100), chave(), admin, "HUB", 1);
    expect(await trocar(true)).toMatchObject({ gerarReceita: true, canceladas: 0 });
    await confirmarPedido(orcamento.id, 1, chave(), admin);
    expect((await titulos(orcamento.id)).map(t => t.valor.toString())).toEqual(["100"]);
    expect(await titulos(semReceita.id)).toEqual([]);
    expect(pedidoSemReceita((await obterPedido(semReceita.id) as { historicoFinanceiro: { tipo: string }[] }).historicoFinanceiro)).toBe(true);
    expect(pedidoSemReceita((await obterPedido(orcamento.id) as { historicoFinanceiro: { tipo: string }[] }).historicoFinanceiro)).toBe(false);
    expect((await relatorios()).competencia).toBe(400);
  });

  it("a chave convive com a configuração de estoque do Gestor no mesmo JSON", async () => {
    const local = await sim.prisma.localEstoque.create({ data: { nome: "Local sintético da receita" } });
    await salvarMovimentacaoEstoqueGestorPedidos(true, 0, chave(), admin, local.id);
    expect(await consultarReceitaPedidos(admin)).toMatchObject({ gerarReceita: true });
    await trocar(false);
    const json = (await sim.prisma.configuracaoLoja.findUniqueOrThrow({ where: { id: "singleton" } })).pedidosLiberacao;
    expect(json).toMatchObject({ movimentarEstoque: true, localMovimentarEstoqueId: local.id, gerarReceita: false });
    await salvarMovimentacaoEstoqueGestorPedidos(false, 1, chave(), admin);
    expect(await consultarReceitaPedidos(admin)).toMatchObject({ gerarReceita: false });
    await trocar(true);
  });

  it("ao desligar, cancela só as receitas pendentes não cobradas e preserva as recebidas", async () => {
    const recebido = await confirmado(produto300);
    const [tituloRecebido] = await titulos(recebido.id);
    await registrarRecebimentoPedido(recebido.id, tituloRecebido.id, "300.00", contaId, "2026-09-21", chave(), admin);
    const capturado = await confirmado(produto100);
    const [tituloCapturado] = await titulos(capturado.id);
    await sim.prisma.pagamentoExternoPedido.create({ data: { pedidoId: capturado.id, tituloId: tituloCapturado.id, tipo: "CARTAO", status: "CAPTURADO", valorBruto: "100.00", referenciaExterna: "captura-sintetica", evidencia: "Captura sintética", criadoPorId: admin.userId, chaveOperacao: chave(), hashOperacao: "sintetico" } });
    const antes = await consultarReceitaPedidos(admin);
    // Pendentes canceláveis: R$ 300 do primeiro teste e R$ 100 do orçamento religado.
    expect(antes).toMatchObject({ pendentes: { quantidade: 2, total: "400.00" }, preservadas: 1 });

    const operacao = chave();
    const salvo = await salvarReceitaPedidos(false, true, antes.versao, operacao, admin);
    expect(salvo).toMatchObject({ gerarReceita: false, canceladas: 2, totalCancelado: "400.00" });
    expect(await salvarReceitaPedidos(false, true, antes.versao, operacao, admin)).toEqual(salvo);
    expect((await sim.prisma.lancamentoFinanceiro.findUniqueOrThrow({ where: { id: tituloRecebido.id } })).status).toBe("BAIXADO");
    expect((await sim.prisma.lancamentoFinanceiro.findUniqueOrThrow({ where: { id: tituloCapturado.id } })).status).toBe("PENDENTE");
    expect(await sim.prisma.movimentacaoBancaria.count({ where: { lancamentoId: tituloRecebido.id } })).toBe(1);
    expect(await sim.prisma.historicoFinanceiroPedido.count({ where: { tipo: "RECEITA_CANCELADA_CONFIGURACAO" } })).toBe(2);
    const auditoria = await sim.prisma.historicoCadastroVenda.findUniqueOrThrow({ where: { id: `pedidos-receita:${operacao}` } });
    expect((auditoria.depois as { titulosCancelados: unknown[] }).titulosCancelados).toHaveLength(2);
    const r = await relatorios();
    // Restam a receita recebida (300) e a pendente com cartão capturado (100).
    expect(r).toMatchObject({ competencia: 400, caixa: 300 });
    expect(r.aReceber).toEqual([capturado.id]);
    expect(await consultarReceitaPedidos(admin)).toMatchObject({ gerarReceita: false, pendentes: { quantidade: 0, total: "0.00" }, preservadas: 1 });
  });
});
