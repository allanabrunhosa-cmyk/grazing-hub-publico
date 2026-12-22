import { describe, expect, it } from "vitest";
import { classificarRecusaEmissor, motivoRecusaAntesDaSefaz, numerosConsumidosDesdeEnvio } from "@/lib/fiscal-saida/brasilnfe/recusa-emissor";
const evento = (extra: object = {}) => ({ operacao: "ENVIAR", recusaEnvio: { retornoPresente: true, ok: false, ambiente: 0, codigoSefaz: 0, semIdentidade: true, categoria: "OUTRA", error: { estado: "SUPRIMIDO", valor: null }, ...extra } });
describe("Recusa do envio pelo emissor", () => {
  it.each([
    ["Assinatura pausada por falta de pagamento", "ASSINATURA"], ["Empresa com fatura em aberto", "ASSINATURA"], ["Serviço não contratado", "ASSINATURA"],
    ["Assinatura digital inválida", "CERTIFICADO"], ["Certificado expirado", "CERTIFICADO"], ["Token inválido", "ACESSO"],
    ["Tempo limite excedido", "TRANSMISSAO"], ["Serviço da SEFAZ indisponível", "TRANSMISSAO"], ["Duplicidade de NF-e", "TRANSMISSAO"],
    ["Forma de pagamento inválida", "OUTRA"], ["CEP inválido", "OUTRA"], [null, "OUTRA"],
  ])("%s é %s", (texto, categoria) => expect(classificarRecusaEmissor(texto)).toBe(categoria));
  it("explica o motivo só com o envelope completo da recusa", () => {
    expect(motivoRecusaAntesDaSefaz(evento({ categoria: "ASSINATURA" }))).toContain("assinatura ou pagamento do Brasil NFe");
    expect(motivoRecusaAntesDaSefaz(evento({ error: { estado: "EXIBIDO", valor: "CEP inválido" } }))).toContain('Resposta do emissor: "CEP inválido"');
    expect(motivoRecusaAntesDaSefaz(evento({ error: { estado: "EXIBIDO", valor: "x".repeat(300) } }))!.length).toBeLessThan(500);
  });
  it.each([{ ok: true }, { ok: null }, { ambiente: 1 }, { ambiente: null }, { codigoSefaz: 100 }, { semIdentidade: false }, { semIdentidade: undefined }, { categoria: "TRANSMISSAO" }, { categoria: undefined }, { retornoPresente: false }, { error: { estado: "VAZIO", valor: null } }, { error: { estado: "AUSENTE", valor: null } }])("não conclui com %j", extra => {
    expect(motivoRecusaAntesDaSefaz(evento(extra))).toBeNull();
  });
  it("evento de outra operação ou sem recusa não conclui", () => {
    expect(motivoRecusaAntesDaSefaz({ ...evento(), operacao: "CONSULTAR" })).toBeNull(); expect(motivoRecusaAntesDaSefaz({ operacao: "ENVIAR" })).toBeNull(); expect(motivoRecusaAntesDaSefaz(null)).toBeNull();
  });
  it("lista os números usados e recusa contador sem prova", () => {
    expect(numerosConsumidosDesdeEnvio("253", "253")).toEqual([]); expect(numerosConsumidosDesdeEnvio("253", "255")).toEqual(["253", "254"]);
    for (const [a, b] of [["253", "252"], ["1", "900"], [undefined, "1"], ["1", null], ["x", "1"]]) expect(numerosConsumidosDesdeEnvio(a, b)).toBeNull();
  });
});
