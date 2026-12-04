import { describe, it, expect } from "vitest";
import { alturaReceita, componentesDerivados, composicaoEfetiva, descendentesReceita, multiplicarDecimal, pendenciaReceita } from "@/lib/vendas/receita-produtos";
import { custoComposicaoProduto } from "@/lib/vendas/cmv";
import { validarProduto, validarProdutosReceita } from "@/lib/vendas/dominio";
import { resolverConfiguracao } from "@/lib/vendas/configuracao";
import { gerarFichaProduto } from "@/lib/vendas/ficha";
import type { DadosProdutos } from "@/lib/vendas/consultas";

const insumos = [
  { id: "pao", tipo: "INSUMO" as const, nome: "Pão italiano", categoriaNome: "Padaria", especificacao: null, unidade: "UN" as const, ativo: true, custo: 4 },
  { id: "queijo", tipo: "INSUMO" as const, nome: "Queijo", categoriaNome: "Laticínios", especificacao: null, unidade: "KG" as const, ativo: true, custo: 50 },
];
const base: DadosProdutos["produtos"][number] = { tipoEmbalagemId: null, slotsEntrega: null, id: "cesta", versao: 1, classificacao: "PRINCIPAL", classificacoes: ["PRINCIPAL"], tempoPreparoMinutos: null, nome: "Cesta de pães", especificacao: null, descricao: null, tipo: "PADRAO", codigo: "PCES001", unidade: "UN", fotoUrl: null, observacoes: null, modoPreparo: null, ativo: true, fiscalRevisado: false, fiscal: {}, grupoFiscalId: null, categorias: [], grupos: [], preco: "219",
  componentes: [{ insumoId: "pao", observacaoPorcao: "3 un", quantidade: "3", unidade: "UN", porcao: { quantidadeMedida: "1", unidadeMedida: "un", quantidadeInsumo: "1", unidadeInsumo: "UN", numeroPorcoes: "3" } }, { insumoId: "queijo", observacaoPorcao: null, quantidade: "0.07", unidade: "KG" }] };
const grazing = { ...base, id: "grazing", nome: "Grazing para 10", codigo: "PGRA010", preco: "909", componentes: [{ insumoId: "queijo", observacaoPorcao: "16 fatias", quantidade: "0.2", unidade: "KG" }], produtosReceita: [{ produtoId: "cesta", quantidade: "1" }] };
const dados: DadosProdutos = { tiposEmbalagem: [], categorias: [], categoriasGrupos: [], gruposFiscais: [], insumos, grupos: [], produtos: [base, grazing] };

describe("produto pronto dentro da receita de outro produto", () => {
  it("multiplica decimais sem ponto flutuante", () => {
    expect(multiplicarDecimal("0.07", "3")).toBe("0.21");
    expect(multiplicarDecimal("0.1", "0.2")).toBe("0.02");
    expect(multiplicarDecimal("3", "2")).toBe("6");
    expect(multiplicarDecimal("0.000000001", "1.5")).toBe("0.0000000015");
  });
  it("traz os ingredientes do produto da receita multiplicados, mantendo os diretos", () => {
    expect(composicaoEfetiva(grazing, dados.produtos)).toEqual([grazing.componentes[0], ...base.componentes]);
    const dobro = componentesDerivados({ id: "grazing", produtosReceita: [{ produtoId: "cesta", quantidade: "2" }] }, dados.produtos);
    expect(dobro.map(c => [c.insumoId, c.quantidade, c.observacaoPorcao, c.origemProdutoId])).toEqual([["pao", "6", "2 × (3 un)", "cesta"], ["queijo", "0.14", null, "cesta"]]);
    expect(dobro[0].porcao?.numeroPorcoes).toBe("6");
    expect(componentesDerivados({ id: "grazing", produtosReceita: [{ produtoId: "cesta", quantidade: "0.5" }] }, dados.produtos)[0].quantidade).toBe("1.5");
  });
  it("resolve produto dentro de produto dentro de produto e nunca entra em laço", () => {
    const festa = { ...base, id: "festa", nome: "Festa", componentes: [], produtosReceita: [{ produtoId: "grazing", quantidade: "2" }] };
    expect(composicaoEfetiva(festa, [...dados.produtos, festa]).map(c => [c.insumoId, c.quantidade])).toEqual([["queijo", "0.4"], ["pao", "6"], ["queijo", "0.14"]]);
    const a = { ...base, id: "a", componentes: [base.componentes[1]], produtosReceita: [{ produtoId: "b", quantidade: "1" }] }, b = { ...base, id: "b", componentes: [base.componentes[0]], produtosReceita: [{ produtoId: "a", quantidade: "1" }] };
    expect(composicaoEfetiva(a, [a, b]).map(c => c.insumoId)).toEqual(["queijo", "pao"]);
    expect(pendenciaReceita(a, [a, b])).toContain("volta para o próprio produto");
  });
  it("identifica o que impede calcular a receita", () => {
    expect(pendenciaReceita(grazing, dados.produtos)).toBeNull();
    expect(pendenciaReceita(grazing, [grazing])).toBe("Produto da receita não encontrado.");
    expect(pendenciaReceita(grazing, [grazing, { ...base, componentes: [] }])).toBe("Cesta de pães: receita não cadastrada.");
  });
  it("soma o custo do produto da receita e não devolve custo parcial", () => {
    expect(custoComposicaoProduto(base, insumos, dados.produtos)).toBeCloseTo(15.5);
    expect(custoComposicaoProduto(grazing, insumos, dados.produtos)).toBeCloseTo(25.5);
    expect(custoComposicaoProduto({ ...grazing, produtosReceita: [{ produtoId: "cesta", quantidade: "2" }] }, insumos, dados.produtos)).toBeCloseTo(41);
    expect(custoComposicaoProduto(grazing, insumos)).toBeNull();
    expect(custoComposicaoProduto(grazing, insumos, [grazing])).toBeNull();
    expect(custoComposicaoProduto({ ...grazing, componentes: [] }, insumos, dados.produtos)).toBeCloseTo(15.5);
  });
  it("leva os ingredientes ao simulador, com custo e sem pendência", () => {
    const r = resolverConfiguracao(grazing, dados, {});
    expect(r.pendencias).toEqual([]);
    expect(r.custo).toBeCloseTo(25.5);
    expect(r.componentes.map(c => [c.insumoId, c.quantidade])).toEqual([["queijo", "0.27"], ["pao", "3"]]);
    expect(resolverConfiguracao(grazing, { ...dados, produtos: [grazing] }, {}).custo).toBeNull();
  });
  it("mostra o produto pronto como uma linha na ficha-mestre", () => {
    const ficha = gerarFichaProduto(grazing, dados);
    expect(ficha).toContain("Cesta de pães");
    expect(ficha).toContain("Produto pronto");
    expect(ficha).toContain("Código PCES001");
    expect(ficha).not.toContain("Pão italiano");
    expect(gerarFichaProduto({ ...grazing, produtosReceita: [{ produtoId: "<x>", quantidade: "1" }] }, dados)).toContain("Produto indisponível");
  });
  it("respeita na ficha a posição do produto na lista e a opção de ocultar", () => {
    const fim = gerarFichaProduto(grazing, dados), inicio = gerarFichaProduto({ ...grazing, produtosReceita: [{ produtoId: "cesta", quantidade: "1", posicao: 0 }] }, dados);
    expect(fim.indexOf("Cesta de pães")).toBeGreaterThan(fim.indexOf("16 fatias"));
    expect(inicio.indexOf("Cesta de pães")).toBeLessThan(inicio.indexOf("16 fatias"));
    expect(gerarFichaProduto({ ...grazing, produtosReceita: [{ produtoId: "cesta", quantidade: "1", exibirFicha: false }] }, dados)).not.toContain("Produto pronto");
  });
  it("valida quantidade, limite e repetição no servidor", () => {
    expect(validarProdutosReceita([{ produtoId: "cesta", quantidade: "1,5" }])).toEqual([{ produtoId: "cesta", quantidade: "1.5", posicao: null, exibirFicha: true }]);
    expect(validarProdutosReceita([{ produtoId: "cesta", quantidade: "1", posicao: 2, exibirFicha: false }])).toEqual([{ produtoId: "cesta", quantidade: "1", posicao: 2, exibirFicha: false }]);
    expect(() => validarProdutosReceita([{ produtoId: "cesta", quantidade: "1", posicao: -1 }])).toThrow(/Posição/);
    expect(validarProdutosReceita([{ produtoId: "cesta", quantidade: 2 }])).toEqual([{ produtoId: "cesta", quantidade: "2", posicao: null, exibirFicha: true }]);
    for (const quantidade of ["0", "-1", "1.2345", "abc", "", "1e3", "1234567"]) expect(() => validarProdutosReceita([{ produtoId: "cesta", quantidade }])).toThrow();
    expect(() => validarProdutosReceita([{ produtoId: "cesta", quantidade: "1" }, { produtoId: "cesta", quantidade: "2" }])).toThrow("repetidos");
    expect(() => validarProdutosReceita(Array.from({ length: 21 }, (_, i) => ({ produtoId: `p${i}`, quantidade: "1" })))).toThrow("lista inválida");
    expect(() => validarProdutosReceita([{ produtoId: "", quantidade: "1" }])).toThrow();
    const entrada = { id: "", versao: 0, nome: "Grazing", especificacao: null, descricao: null, tipo: "PADRAO", codigo: null, unidade: "UN", fotoUrl: null, observacoes: null, modoPreparo: null, ativo: true, categorias: [], grupos: [], preco: "909", componentes: [] };
    expect(validarProduto(entrada).produtosReceita).toEqual([]);
    expect(validarProduto({ ...entrada, produtosReceita: [{ produtoId: "cesta", quantidade: "1" }] }).produtosReceita).toMatchObject([{ produtoId: "cesta", quantidade: "1" }]);
  });
  it("percorre o grafo de receitas para ciclo e profundidade", () => {
    const arestas = [{ produtoId: "festa", componenteId: "grazing" }, { produtoId: "grazing", componenteId: "cesta" }];
    expect([...descendentesReceita(["grazing"], arestas)].sort()).toEqual(["cesta", "grazing"]);
    expect(descendentesReceita(["cesta"], arestas).has("grazing")).toBe(false);
    expect(alturaReceita("festa", arestas)).toBe(2);
    expect(alturaReceita("cesta", arestas)).toBe(0);
    expect(alturaReceita("a", [{ produtoId: "a", componenteId: "b" }, { produtoId: "b", componenteId: "a" }])).toBe(Number.POSITIVE_INFINITY);
  });
});
