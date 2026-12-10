import { describe, expect, it } from "vitest";
import { geraDespesa, itemSemCobranca, sugerirEfeitoItem, valorCobradoItem } from "@/lib/notas-fiscais/efeito-item";
import { validarConciliacao, type EntradaConciliacao } from "@/lib/notas-fiscais/validar-conciliacao";
import { validarCustosConciliacao } from "@/lib/notas-fiscais/validar-custos";
import { extrairNaturezaOperacao } from "@/lib/sefaz/parseNFe";

const compra = { notaFiscalItemId: "a", acao: "CONCILIAR" as const, destino: "ESTOQUE" as const, insumoId: "insumo", quantidade: 2, valorTotal: 10, modoCusto: "MEDIA" as const };
const bonificacao = { ...compra, notaFiscalItemId: "b", valorTotal: 5, semCobranca: true };
const remessa = { notaFiscalItemId: "c", acao: "IGNORAR" as const };
const parcela = { numero: "001", dataVencimento: "2027-01-10", valor: 10 };
const entrada = (dados: Partial<EntradaConciliacao>): EntradaConciliacao => ({ notaFiscalId: "nota", localId: "local", dataEntradaEstoque: "2026-12-02", itens: [], duplicatas: [], ...dados });

describe("efeito sugerido pelo CFOP do item", () => {
  it.each([
    ["5102", "COMPRA"], ["6101", "COMPRA"], ["5405", "COMPRA"], ["5922", "COMPRA"], ["5117", "COMPRA"],
    ["5910", "SEM_COBRANCA"], ["6910", "SEM_COBRANCA"], ["5911", "SEM_COBRANCA"],
    ["5949", "SEM_EFEITO"], ["6949", "SEM_EFEITO"], ["5916", "SEM_EFEITO"], ["5908", "SEM_EFEITO"], ["5912", "SEM_EFEITO"],
    ["1202", "SEM_EFEITO"], ["2202", "SEM_EFEITO"], ["5411", "SEM_EFEITO"], ["1949", "SEM_EFEITO"],
  ] as const)("CFOP %s sugere %s", (cfop, efeito) => expect(sugerirEfeitoItem(cfop)).toBe(efeito));

  it.each([null, undefined, "", "59", "abcd", "59100"])("sem CFOP válido (%s) sugere compra", cfop => expect(sugerirEfeitoItem(cfop)).toBe("COMPRA"));

  it("aceita CFOP com pontuação", () => expect(sugerirEfeitoItem("5.910")).toBe("SEM_COBRANCA"));
});

describe("valor que o item leva ao estoque e às parcelas", () => {
  it("compra cobra o valor informado; bonificação e remessa não cobram", () => {
    expect([compra, bonificacao, remessa].map(valorCobradoItem)).toEqual([10, 0, 0]);
    expect([compra, bonificacao, remessa].map(geraDespesa)).toEqual([true, false, false]);
    expect([compra, bonificacao, remessa].map(itemSemCobranca)).toEqual([false, true, false]);
  });
  it("sem cobrança só existe para estoque", () => {
    const consumo = { acao: "CONCILIAR", destino: "USO_E_CONSUMO", semCobranca: true, valorTotal: 7 };
    expect(itemSemCobranca(consumo)).toBe(false);
    expect(valorCobradoItem(consumo)).toBe(7);
  });
});

describe("validação do aceite por efeito", () => {
  it("aceita nota mista com parcela só da parte cobrada", () => {
    expect(validarConciliacao(entrada({ itens: [compra, bonificacao, remessa], duplicatas: [parcela] }))).toBeNull();
  });
  it("aceita nota sem nenhum item com despesa, desde que sem parcelas", () => {
    expect(validarConciliacao(entrada({ itens: [bonificacao, remessa] }))).toBeNull();
    expect(validarConciliacao(entrada({ itens: [remessa], dataEntradaEstoque: undefined, localId: "" }))).toBeNull();
    expect(validarConciliacao(entrada({ itens: [bonificacao, remessa], duplicatas: [parcela] }))).toContain("Nenhum item desta nota gera despesa");
  });
  it("continua exigindo parcela quando há item com despesa", () => {
    expect(validarConciliacao(entrada({ itens: [compra, bonificacao] }))).toContain("parcela");
  });
  it("bonificação exige insumo, quantidade e custo médio", () => {
    expect(validarConciliacao(entrada({ itens: [{ ...bonificacao, insumoId: "" }] }))).toContain("insumo");
    expect(validarConciliacao(entrada({ itens: [{ ...bonificacao, quantidade: 0 }] }))).toContain("quantidade");
    expect(validarConciliacao(entrada({ itens: [{ ...bonificacao, modoCusto: "NOVO" }] }))).toContain("custo médio");
    expect(validarConciliacao(entrada({ itens: [{ ...bonificacao, semCobranca: "sim" as unknown as boolean }] }))).toContain("cobrança");
  });
});

describe("conferência de custos com item sem efeito", () => {
  const xml = '<nfeProc><NFe><infNFe><det nItem="1"><prod><vProd>10.00</vProd><vDesc>1.00</vDesc></prod></det><det nItem="2"><prod><vProd>3.00</vProd></prod></det><total><ICMSTot><vProd>13.00</vProd><vDesc>1.00</vDesc><vNF>12.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>';
  const registros = [{ id: "a", numeroItem: 1, status: "PENDENTE" }, { id: "c", numeroItem: 2, status: "PENDENTE" }];
  const distribuicao = { modo: "NOTA" as const, itens: [{ numeroItem: 1, desconto: 1 }, { numeroItem: 2, desconto: 0 }] };
  it("ignora o item sem efeito e confere os demais contra o XML", () => {
    const resultado = validarCustosConciliacao(xml, registros, [{ ...compra, valorTotal: 9 }, remessa], distribuicao);
    expect("composicoes" in resultado && [...resultado.composicoes.keys()]).toEqual(["a"]);
  });
  it("continua recusando valor diferente do XML e item sem decisão", () => {
    expect(validarCustosConciliacao(xml, registros, [{ ...compra, valorTotal: 10 }, remessa], distribuicao)).toHaveProperty("erro");
    expect(validarCustosConciliacao(xml, registros, [{ ...compra, valorTotal: 9 }], distribuicao)).toHaveProperty("erro");
  });
});

describe("natureza da operação lida do XML", () => {
  it("lê, limpa espaços e limita a 60 caracteres", () => {
    expect(extrairNaturezaOperacao("<nfeProc><NFe><infNFe><ide><natOp>  REMESSA   EM GARANTIA </natOp></ide></infNFe></NFe></nfeProc>")).toBe("REMESSA EM GARANTIA");
    expect(extrairNaturezaOperacao(`<nfeProc><NFe><infNFe><ide><natOp>${"A".repeat(80)}</natOp></ide></infNFe></NFe></nfeProc>`)).toHaveLength(60);
    expect(extrairNaturezaOperacao("<nfeProc><NFe><infNFe><ide><natOp>VENDA &amp; BONIFICACAO</natOp></ide></infNFe></NFe></nfeProc>")).toBe("VENDA & BONIFICACAO");
  });
  it.each([null, undefined, "", "<resNFe></resNFe>", "<nfeProc><NFe><infNFe><ide></ide></infNFe></NFe></nfeProc>"])("devolve nulo sem natureza (%s)", xml => expect(extrairNaturezaOperacao(xml)).toBeNull());
});
