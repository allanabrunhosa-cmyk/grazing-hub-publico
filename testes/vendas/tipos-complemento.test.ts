import { describe, expect, it } from "vitest";
import { limitesEfetivos, validarGrupo, validarProduto } from "@/lib/vendas/dominio";
import { alterarEscolha, ordemDasEscolhas, restaurarOrdemEscolhas } from "@/lib/vendas/escolhas-grupo";
import { validarEntradaPedido } from "@/lib/vendas/pedidos-dominio";
import { ehEscolhaInterna, limitarPorTipo, tipoComplemento } from "@/lib/vendas/tipos-complemento";
import { produtoTeste } from "./dominio.test";

const grupo = { id: "", versao: 0, nome: "Sabores das tortas", tipo: "OPCAO", minimo: 3, maximo: 99, repetir: true, ativo: true, opcoes: [{ id: "opcao", nome: "Palmito", preco: "0", quantidade: "1", produtoId: null, ativo: true }] };

describe("tipos de complemento", () => {
  it("Opção aceita os limites cadastrados e, sem máximo informado, vale uma escolha", () => {
    expect(validarGrupo(grupo)).toMatchObject({ tipo: "OPCAO", minimo: 3, maximo: 99, repetir: true });
    expect(validarGrupo({ ...grupo, minimo: 0, maximo: null })).toMatchObject({ minimo: 0, maximo: 1 });
  });
  it("o vínculo do produto define quantas opções podem ser escolhidas", () => {
    const vinculo = { grupoId: "g", usarPadrao: false, minimo: 2, maximo: 5, opcoesExcluidas: [] };
    expect(limitesEfetivos({ tipo: "OPCAO", minimo: 0, maximo: 1 }, vinculo)).toEqual({ minimo: 2, maximo: 5 });
    expect(limitesEfetivos({ tipo: "OPCAO", minimo: 0, maximo: 1 }, { ...vinculo, minimo: 0, maximo: null })).toEqual({ minimo: 0, maximo: 1 });
    expect(limitesEfetivos({ tipo: "COMPOSICAO", minimo: 0, maximo: 1 }, vinculo)).toEqual({ minimo: 2, maximo: 5 });
    expect(limitesEfetivos({ tipo: "EXTRAS", minimo: 4, maximo: 4 }, vinculo)).toEqual({ minimo: 0, maximo: null });
  });
  it("preserva a ordem em que as opções foram escolhidas, inclusive no rascunho gravado", () => {
    let escolhas = alterarEscolha(alterarEscolha({}, "a", 1), "b", 1);
    expect(ordemDasEscolhas(escolhas)).toEqual(["a", "b"]);
    escolhas = alterarEscolha(alterarEscolha(escolhas, "a", 0), "a", 1);
    expect(ordemDasEscolhas(escolhas)).toEqual(["b", "a"]);
    const item = { produtoId: "p", quantidade: "1", precoManual: null, escolhas };
    const gravado = validarEntradaPedido({ itens: [item] }).itens[0];
    expect(gravado.ordemEscolhas).toEqual(["b", "a"]);
    // O banco reordena as chaves do objeto; a lista mantém a ordem do cliente.
    const relido = { ...gravado, escolhas: { a: 1, b: 1 } };
    expect(validarEntradaPedido({ itens: [relido] }).itens[0].ordemEscolhas).toEqual(["b", "a"]);
    const tela = restaurarOrdemEscolhas(relido);
    expect(Object.keys(tela.escolhas)).toEqual(["b", "a"]); expect(tela).not.toHaveProperty("ordemEscolhas");
    expect(ordemDasEscolhas({ c: 1, a: 1 }, ["b", "a"])).toEqual(["a", "c"]);
    expect(() => validarEntradaPedido({ itens: [{ ...item, ordemEscolhas: "a" }] })).toThrow("Ordem das escolhas inválida.");
  });
  it("Composição mantém os limites livres e recusa tipo desconhecido", () => {
    expect(validarGrupo({ ...grupo, tipo: "COMPOSICAO" })).toMatchObject({ minimo: 3, maximo: 99, repetir: true });
    expect(() => validarGrupo({ ...grupo, tipo: "VARIAVEL" })).toThrow("Tipo de complemento inválido.");
  });
  it("agrupa os valores gravados nos três tipos do responsável", () => {
    expect(["COMPOSICAO", "OPCAO", "COMPLEMENTAR", "EXTRAS"].map(tipoComplemento)).toEqual(["COMPOSICAO", "OPCAO", "ADICIONAL", "ADICIONAL"]);
    expect(["COMPOSICAO", "OPCAO", "COMPLEMENTAR", "EXTRAS"].map(ehEscolhaInterna)).toEqual([true, true, false, false]);
    expect(limitarPorTipo("COMPLEMENTAR", { minimo: 0, maximo: 99 })).toEqual({ minimo: 0, maximo: 99 });
  });
  it("produto é sempre vendido por unidade", () => {
    expect(validarProduto({ ...produtoTeste, unidade: "KG" }).unidade).toBe("UN");
    expect(validarProduto({ ...produtoTeste, unidade: undefined }).unidade).toBe("UN");
  });
});
