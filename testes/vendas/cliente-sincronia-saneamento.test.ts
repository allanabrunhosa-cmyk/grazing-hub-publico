import { describe, expect, it } from "vitest";
import { alteracoesIndevidas, cobrancasDivergentes, documentoSomenteNoPedido, telefoneRecuperado, type PedidoAlinhamento } from "@/lib/vendas/cliente-sincronia-saneamento";

const postal = (numero: string) => ({ pais: "Brasil", cep: "01001000", logradouro: "Rua fictícia", numero, complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP" });
const cliente = (extra = {}) => ({ tipo: "PF", nome: "Pessoa Exemplo", documento: null, razaoSocial: null, inscricaoEstadual: null, email: null, telefone: "+5555199876543", contato: null, enderecos: [{ ...postal("10"), nome: "Endereço 1", destinatario: "" }], ...extra });
const pedido = (cobranca = {}, comprador = {}): PedidoAlinhamento => ({ numero: 1, numeroCanal: null, status: "CONFIRMADO", compradorSnapshot: comprador, destinatarioSnapshot: null, cobrancaSnapshot: { ...postal("10"), tipo: "PF", nomeCompleto: "Pessoa Exemplo", documento: "12345678901", selecionado: 0, ...cobranca } });

describe("alinhamento dos dados já gravados", () => {
  it("recupera o telefone só com prova única", () => {
    const certo = { antes: { telefone: "+5519987654321" }, depois: { telefone: "+5555199876543" } };
    expect(telefoneRecuperado("+5555199876543", [certo], [])).toBe("+5519987654321");
    expect(telefoneRecuperado("+5555199876543", [], [pedido({}, { telefone: "19987654321" })])).toBe("+5519987654321");
    expect(telefoneRecuperado("+5555199876543", [certo, { antes: { telefone: "+5519987654399" }, depois: null }], [])).toBeNull();
    expect(telefoneRecuperado("+551998765432", [], [pedido({ telefone: "+5519987654321" })])).toBe("+5519987654321");
    expect(telefoneRecuperado("+551998765432", [], [])).toBeNull();
    expect(telefoneRecuperado("+5555199876543", [{ antes: { telefone: "+5511933334444" }, depois: null }], [])).toBeNull();
  });
  it("completa o documento só do próprio titular e sem ambiguidade", () => {
    expect(documentoSomenteNoPedido(cliente(), [pedido()])).toBe("12345678901");
    expect(documentoSomenteNoPedido(cliente(), [pedido(), pedido({ documento: "98765432100" })])).toBeNull();
    expect(documentoSomenteNoPedido(cliente(), [pedido({ nomeCompleto: "Outra Pessoa" })])).toBeNull();
    expect(documentoSomenteNoPedido(cliente({ documento: "11111111111" }), [pedido()])).toBeNull();
  });
  it("acusa qualquer mudança além da correção", () => {
    const a = cliente();
    expect(alteracoesIndevidas(a, { ...a, telefone: "+5519987654321", versao: 2 }, { telefone: true, documento: false })).toEqual([]);
    expect(alteracoesIndevidas({ ...a, telefone: "19987654321" }, { ...a, telefone: "+5519987654321" }, { telefone: false, documento: true })).toEqual([]);
    expect(alteracoesIndevidas(a, { ...a, telefone: null }, { telefone: false, documento: true })).toEqual(["telefone"]);
    expect(alteracoesIndevidas(a, { ...a, nome: "Outro", enderecos: [postal("11")] }, { telefone: true, documento: false })).toEqual(["nome", "enderecos"]);
  });
  it("lista divergência de documento e endereço sem decidir", () => {
    expect(cobrancasDivergentes(cliente({ documento: "12345678901" }), [pedido()])).toEqual([]);
    expect(cobrancasDivergentes(cliente({ documento: "11111111111" }), [pedido({ numero: "99" })])[0].motivos).toEqual(["CPF/CNPJ", "endereço"]);
  });
});
