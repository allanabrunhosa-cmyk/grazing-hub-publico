import { prepararDependenciaAtendimento } from "./dependencia-atendimento";
import { prepararSqlMigrationFiscal } from "../../scripts/lib/reconciliacao-migrations-fiscais.mjs";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { config } from "dotenv";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
const sim = vi.hoisted(() => ({ prisma: null as unknown as PrismaClient }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return sim.prisma; } }));
vi.mock("server-only", () => ({}));
import { salvarGrupo, salvarProduto, excluirCadastroVenda } from "@/lib/vendas/persistencia";
import { consultarProdutos } from "@/lib/vendas/consultas";
import { custoComposicaoProduto } from "@/lib/vendas/cmv";

const esquema = `teste_vendas_${randomUUID().replaceAll("-", "")}`;
const autor = { userId: "autor-teste", nome: "Pessoa de teste" };
const produto = { id: "", versao: 0, nome: "Produto teste", especificacao: null, descricao: null, tipo: "PADRAO", codigo: null, unidade: "UN", fotoUrl: null, observacoes: null, modoPreparo: null, ativo: true, categorias: [], grupos: [], preco: "149", componentes: [] };
let banco: Client | undefined; let criado = false;
let pao = "", queijo = "", cesta = "", grazing = "", festa = "";
const linhas = async (produtoId: string) => (await sim.prisma.componenteProdutoVenda.findMany({ where: { produtoId }, orderBy: [{ ordem: "asc" }, { id: "asc" }] })).map(c => [c.insumoId, c.quantidade.toFixed(), c.unidade, c.origemProdutoId]);
const consultado = async (id: string) => (await consultarProdutos()).produtos.find(p => p.id === id)!;
const versao = async (id: string) => (await sim.prisma.produtoVenda.findUniqueOrThrow({ where: { id } })).versao;

describe.skipIf(process.env.VENDAS_BANCO_TESTE !== "1")("Produto dentro da receita no PostgreSQL isolado", () => {
  beforeAll(async () => {
    config({ quiet: true }); const url = new URL(process.env.DATABASE_URL!);
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Somente PostgreSQL local.");
    banco = new Client({ connectionString: url.toString() }); await banco.connect(); await banco.query(`CREATE SCHEMA "${esquema}"`); criado = true; await banco.query(`SET search_path TO "${esquema}"`);
    const pastas = (await readdir("prisma/migrations", { withFileTypes: true })).filter(p => p.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    for (const p of pastas) { const sql = await prepararDependenciaAtendimento(banco, p.name, await readFile(`prisma/migrations/${p.name}/migration.sql`, "utf8")); await banco.query(prepararSqlMigrationFiscal(p.name, sql)); }
    sim.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString(), options: `-c search_path=${esquema}` }, { schema: esquema }) });
    expect(await sim.prisma.$queryRaw`SELECT current_schema() AS esquema`).toEqual([{ esquema }]);
    pao = (await sim.prisma.insumo.create({ data: { nome: "Pão sintético", unidade: "UN", custoMedio: "4" } })).id;
    queijo = (await sim.prisma.insumo.create({ data: { nome: "Queijo sintético", unidade: "KG", custoMedio: "50" } })).id;
  }, 90000);
  afterAll(async () => {
    await sim.prisma?.$disconnect(); if (!banco) return;
    await banco.query("ROLLBACK");
    if (criado && /^teste_vendas_[a-f0-9]{32}$/.test(esquema)) await banco.query(`DROP SCHEMA "${esquema}" CASCADE`);
    await banco.end();
  });

  it("grava a cesta dentro da grazing e deriva os ingredientes para estoque, custo e fiscal", async () => {
    cesta = await salvarProduto({ ...produto, nome: "Cesta de pães sintética", componentes: [{ insumoId: pao, unidade: "UN", quantidade: "3", observacaoPorcao: "3 un" }, { insumoId: queijo, unidade: "KG", quantidade: "0.07" }] }, autor);
    grazing = await salvarProduto({ ...produto, nome: "Grazing sintética para 10", componentes: [{ insumoId: queijo, unidade: "KG", quantidade: "0.2" }], produtosReceita: [{ produtoId: cesta, quantidade: "1" }] }, autor);
    // O mesmo insumo aparece como ingrediente direto e também vindo da cesta.
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null], [pao, "3", "UN", cesta], [queijo, "0.07", "KG", cesta]]);
    const salvo = await consultado(grazing);
    expect(salvo.componentes.map(c => [c.insumoId, c.quantidade])).toEqual([[queijo, "0.2"]]);
    expect(salvo.produtosReceita).toEqual([{ produtoId: cesta, quantidade: "1", posicao: null, exibirFicha: true }]);
    const base = await consultarProdutos();
    expect(custoComposicaoProduto(salvo, base.insumos, base.produtos)).toBeCloseTo(0.2 * 50 + 3 * 4 + 0.07 * 50);
    expect(await sim.prisma.movimentacaoEstoque.count()).toBe(0);
  });
  it("reabre e salva sem alterar nem duplicar as linhas derivadas", async () => {
    await salvarProduto(await consultado(grazing), autor);
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null], [pao, "3", "UN", cesta], [queijo, "0.07", "KG", cesta]]);
    expect(await sim.prisma.produtoReceitaVenda.count({ where: { produtoId: grazing } })).toBe(1);
  });
  it("multiplica pela quantidade, inclusive fracionada", async () => {
    await salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: cesta, quantidade: "2" }] }, autor);
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null], [pao, "6", "UN", cesta], [queijo, "0.14", "KG", cesta]]);
    expect((await sim.prisma.componenteProdutoVenda.findFirstOrThrow({ where: { produtoId: grazing, insumoId: pao } })).observacaoPorcao).toBe("2 × (3 un)");
    await salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: cesta, quantidade: "0,5" }] }, autor);
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null], [pao, "1.5", "UN", cesta], [queijo, "0.035", "KG", cesta]]);
    await salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: cesta, quantidade: "1" }] }, autor);
  });
  it("atualiza quem usa a cesta quando a receita dela muda, com nova versão e auditoria", async () => {
    festa = await salvarProduto({ ...produto, nome: "Festa sintética", produtosReceita: [{ produtoId: grazing, quantidade: "2" }] }, autor);
    expect(await linhas(festa)).toEqual([[queijo, "0.4", "KG", grazing], [pao, "6", "UN", grazing], [queijo, "0.14", "KG", grazing]]);
    const antes = [await versao(grazing), await versao(festa)];
    const c = await consultado(cesta);
    await salvarProduto({ ...c, componentes: [{ ...c.componentes[0], quantidade: "4", observacaoPorcao: "4 un" }, c.componentes[1]] }, autor);
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null], [pao, "4", "UN", cesta], [queijo, "0.07", "KG", cesta]]);
    expect(await linhas(festa)).toEqual([[queijo, "0.4", "KG", grazing], [pao, "8", "UN", grazing], [queijo, "0.14", "KG", grazing]]);
    expect([await versao(grazing), await versao(festa)]).toEqual([antes[0] + 1, antes[1] + 1]);
    expect(await sim.prisma.historicoCadastroVenda.count({ where: { entidade: "RECEITA_DERIVADA", registroId: { in: [grazing, festa] } } })).toBe(2);
    // Mudança que não toca a receita não gera nova versão nos outros produtos.
    await salvarProduto({ ...await consultado(cesta), nome: "Cesta de pães sintética renomeada" }, autor);
    expect([await versao(grazing), await versao(festa)]).toEqual([antes[0] + 1, antes[1] + 1]);
    expect(await sim.prisma.historicoCadastroVenda.count({ where: { entidade: "RECEITA_DERIVADA" } })).toBe(2);
  });
  it("recusa ciclo, autorreferência, repetição e produto sem receita fixa", async () => {
    await expect(salvarProduto({ ...await consultado(cesta), produtosReceita: [{ produtoId: festa, quantidade: "1" }] }, autor)).rejects.toThrow("voltaria para o próprio produto");
    await expect(salvarProduto({ ...await consultado(cesta), produtosReceita: [{ produtoId: cesta, quantidade: "1" }] }, autor)).rejects.toThrow("própria receita");
    await expect(salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: cesta, quantidade: "1" }, { produtoId: cesta, quantidade: "2" }] }, autor)).rejects.toThrow("repetidos");
    await expect(salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: "inexistente", quantidade: "1" }] }, autor)).rejects.toThrow("não encontrado");
    const vazio = await salvarProduto({ ...produto, nome: "Sem receita sintético" }, autor);
    await expect(salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: vazio, quantidade: "1" }] }, autor)).rejects.toThrow("cadastre a receita");
    const grupo = await salvarGrupo({ id: "", versao: 0, nome: "Escolha obrigatória sintética", tipo: "COMPOSICAO", minimo: 1, maximo: 1, repetir: false, ativo: true, opcoes: [{ id: "", nome: "Opção", preco: "0", produtoId: null, quantidade: "1", ativo: true, composicao: [{ insumoId: pao, unidade: "UN", quantidade: "1" }] }] }, autor);
    const comEscolha = await salvarProduto({ ...produto, nome: "Com escolha sintético", componentes: [{ insumoId: pao, unidade: "UN", quantidade: "1" }], grupos: [{ grupoId: grupo, usarPadrao: true, minimo: 1, maximo: 1 }] }, autor);
    await expect(salvarProduto({ ...await consultado(grazing), produtosReceita: [{ produtoId: comEscolha, quantidade: "1" }] }, autor)).rejects.toThrow("escolhas obrigatórias");
    // Nada foi gravado pelas tentativas recusadas.
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null], [pao, "4", "UN", cesta], [queijo, "0.07", "KG", cesta]]);
    expect(await sim.prisma.produtoReceitaVenda.count({ where: { produtoId: cesta } })).toBe(0);
    // Ingrediente direto repetido continua recusado.
    await expect(salvarProduto({ ...await consultado(grazing), componentes: [{ insumoId: queijo, unidade: "KG", quantidade: "0.2" }, { insumoId: queijo, unidade: "KG", quantidade: "0.1" }] }, autor)).rejects.toThrow("repetidos");
  });
  it("impede excluir produto usado em receita e limpa as derivadas ao retirá-lo", async () => {
    await expect(excluirCadastroVenda("PRODUTO", cesta, await versao(cesta), autor)).rejects.toThrow("faz parte da receita de Grazing sintética para 10");
    await salvarProduto({ ...await consultado(grazing), produtosReceita: [] }, autor);
    expect(await linhas(grazing)).toEqual([[queijo, "0.2", "KG", null]]);
    expect(await linhas(festa)).toEqual([[queijo, "0.4", "KG", grazing]]);
    await excluirCadastroVenda("PRODUTO", cesta, await versao(cesta), autor);
    expect(await sim.prisma.produtoVenda.count({ where: { id: cesta } })).toBe(0);
    await expect(excluirCadastroVenda("PRODUTO", grazing, await versao(grazing), autor)).rejects.toThrow("faz parte da receita de Festa sintética");
    await excluirCadastroVenda("PRODUTO", festa, await versao(festa), autor);
    expect(await sim.prisma.produtoReceitaVenda.count()).toBe(0);
  });
});
