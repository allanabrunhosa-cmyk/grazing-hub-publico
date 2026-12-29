import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { interpretarConsultaBrasilNfe } from "@/lib/fiscal-saida/brasilnfe/consulta";
import { interpretarRecuperacaoFiscalBrasilNfe, mesmaNumeracaoEmOutraChaveBrasilNfe, tentativaSemRespostaSefazBrasilNfe } from "@/lib/fiscal-saida/brasilnfe/resposta-fiscal";
import { chaveFicticia, identidadeFicticia, notaFicticia, respostaFicticia } from "./brasilnfe-fixtures";
const rejeitada = (codigo = 181) => ({ ...notaFicticia(), Status: 3, Emitida: false, CodStatusResposta: codigo, NumeroProtocolo: null });
function recuperar(nota: unknown, historico: unknown[] = [], status = 1) {
  const e = interpretarConsultaBrasilNfe({ ...respostaFicticia(), status, Nota: nota, Historico: historico }, identidadeFicticia);
  return { evidencia: e, retorno: interpretarRecuperacaoFiscalBrasilNfe(e, identidadeFicticia) };
}
describe("Recuperação de rejeição única com identidade fiscal comprovada", () => {
  it.each([0, 1])("181 é rejeição da tentativa, não status do envelope %s nem autorização", status => {
    const r = recuperar(rejeitada(), [], status);
    expect(r.evidencia).toMatchObject({ statusConsulta: status, autorizacoes: [], permiteReenvio: false });
    expect(r.retorno).toMatchObject({ status: "REJEITADO", ordenacao: "LOCAL_OBSERVACAO", chave: chaveFicticia(), referencia: chaveFicticia(), numero: "123", serie: "1", erro: expect.stringContaining("181") });
    expect(r.retorno).not.toHaveProperty("protocolo"); expect(r.retorno.erro).toContain("reenvio automático permanece bloqueado");
    expect(recuperar(rejeitada(), [], status).retorno.eventoId).toBe(r.retorno.eventoId);
  });
  it.each([209, 215, 225, 229, 230, 231, 232, 233, 234, 237, 383, 386, 462, 463, 464, 521, 591, 600, 611, 717, 725, 777, 778, 787, 788, 789, 796])("aceita rejeição %s da lista restrita em uma única tentativa", codigo => {
    expect(recuperar(rejeitada(codigo)).retorno.status).toBe("REJEITADO");
  });
  it.each([182, 204, 539, 105, 108])("código não incluído %s exige conferência", codigo => {
    expect(recuperar(rejeitada(codigo)).retorno.status).toBe("PENDENTE_CONFERENCIA");
  });
  it.each([204, 539])("consulta explica a duplicidade %s e preserva bloqueio de reenvio", codigo => {
    const r = recuperar(rejeitada(codigo));
    expect(r.retorno).toMatchObject({ status: "PENDENTE_CONFERENCIA", erro: expect.stringContaining("Duplicidade") });
    expect(r.retorno.erro).toContain(String(codigo)); expect(r.evidencia.permiteReenvio).toBe(false);
  });
  it("999 em tentativa única vira rejeição e orienta nova emissão; com outra tentativa ou sem prova do emitente, não", () => {
    const r = recuperar(rejeitada(999)).retorno;
    expect(r).toMatchObject({ status: "REJEITADO", erro: expect.stringContaining("SEFAZ 999") }); expect(r.erro).toContain("Emita novamente"); expect(r).not.toHaveProperty("protocolo");
    expect(recuperar(rejeitada(999), [{ ...rejeitada(999), Chave: chaveFicticia(55, "000000124"), Numero: "124" }]).retorno.status).toBe("PENDENTE_CONFERENCIA");
    expect(recuperar({ ...rejeitada(999), Chave: null }).retorno.status).toBe("PENDENTE_CONFERENCIA");
  });
  it("rejeição recuperada conserva motivo do CFOP da NFC-e", () => {
    expect(recuperar(rejeitada(717)).retorno).toMatchObject({ status: "REJEITADO", erro: expect.stringContaining("NFC-e em operação não presencial") });
    expect(recuperar(rejeitada(725)).retorno).toMatchObject({ status: "REJEITADO", erro: expect.stringContaining("CFOP inválido para NFC-e") });
  });
  it("521 explica a operação interna com contribuinte de outro estado", () => {
    expect(recuperar(rejeitada(521)).retorno).toMatchObject({ status: "REJEITADO", erro: expect.stringContaining("contribuinte de ICMS de outro estado") });
  });
  it.each([[185, "não encontrado na Receita Federal"], [514, "local de entrega inválido"], [541, "CPF do local de entrega inválido"]])("%s, documento do local de entrega, libera nova emissão com o motivo", (codigo, motivo) => {
    const r = recuperar(rejeitada(codigo)).retorno;
    expect(r).toMatchObject({ status: "REJEITADO", erro: expect.stringContaining(motivo) }); expect(r).not.toHaveProperty("protocolo");
  });
  it("sem resposta da SEFAZ só identifica o número a conferir; sozinha continua em conferência", () => {
    const r = recuperar(rejeitada(0));
    expect(r.retorno.status).toBe("PENDENTE_CONFERENCIA");
    expect(tentativaSemRespostaSefazBrasilNfe(r.evidencia)).toEqual({ chave: chaveFicticia(), numero: "123", serie: "1" });
  });
  it.each([
    ["código da SEFAZ", rejeitada(204), []], ["autorizada", notaFicticia(), []], ["em processamento", { ...rejeitada(0), Status: 2 }, []],
    ["sem chave", { ...rejeitada(0), Chave: null }, []], ["sem número", { ...rejeitada(0), Numero: null }, []],
    ["mais de uma tentativa", rejeitada(0), [{ ...rejeitada(0), Chave: chaveFicticia(55, "000000124"), Numero: "124" }]],
  ] as const)("não usa a prova do número quando %s", (_caso, nota, historico) => {
    expect(tentativaSemRespostaSefazBrasilNfe(recuperar(nota, [...historico]).evidencia)).toBeNull();
  });
  it("mesma numeração exige UF, emitente, modelo, série, número e tipo de emissão iguais em outra chave", () => {
    const base = chaveFicticia(), trocar = (inicio: number, v: string) => base.slice(0, inicio) + v + base.slice(inicio + v.length), outra = trocar(35, "00000099");
    expect(mesmaNumeracaoEmOutraChaveBrasilNfe(base, outra)).toBe(true);
    expect(mesmaNumeracaoEmOutraChaveBrasilNfe(base, trocar(2, "2611"))).toBe(true);
    for (const v of [base, null, undefined, "123", trocar(0, "33"), trocar(6, "11"), trocar(20, "65"), trocar(22, "002"), trocar(25, "000000124"), trocar(34, "6")]) expect(mesmaNumeracaoEmOutraChaveBrasilNfe(base, v)).toBe(false);
  });
  it("600 com histórico divergente mantém conferência; código sozinho não basta", () => {
    expect(recuperar(rejeitada(600), [{ ...rejeitada(600), Chave: chaveFicticia(55, "000000124"), Numero: "124" }]).retorno.status).toBe("PENDENTE_CONFERENCIA");
    expect(recuperar({ ...rejeitada(600), Chave: null }).retorno.status).toBe("PENDENTE_CONFERENCIA");
    expect(() => recuperar({ ...rejeitada(600), NumeroProtocolo: "123456789" })).toThrow();
  });
  it("sem prova do emitente não presume rejeição comprovada", () => {
    const r = recuperar({ ...rejeitada(), Chave: null }); expect(r.retorno.status).toBe("PENDENTE_CONFERENCIA"); expect(r.evidencia.permiteReenvio).toBe(false);
  });
  it("histórico de rejeições múltiplas não elege uma tentativa para liberar resultado", () => {
    const r = recuperar(rejeitada(), [{ ...rejeitada(225), Chave: chaveFicticia(55, "000000124"), Numero: "124" }]);
    expect(r.retorno.status).toBe("PENDENTE_CONFERENCIA"); expect(r.evidencia.historico).toHaveLength(1); expect(r.evidencia.permiteReenvio).toBe(false);
  });
  it("autorização anterior com outra chave ou denegação no histórico mantém conferência", () => {
    const a = recuperar(rejeitada(), [{ ...notaFicticia(), Chave: chaveFicticia(55, "000000124"), Numero: "124" }]); expect(a.retorno.status).toBe("PENDENTE_CONFERENCIA");
    const d = recuperar(rejeitada(), [{ ...notaFicticia(), Status: 4, Emitida: false, CodStatusResposta: 301 }]); expect(d.retorno.status).toBe("PENDENTE_CONFERENCIA");
  });
  it.each([{ Emitida: true }, { NumeroProtocolo: "900719925474099312345" }])("contradição de emissão/protocolo falha sem classificar rejeição: %j", alteracao => {
    expect(() => recuperar({ ...rejeitada(), ...alteracao })).toThrow();
  });
  it("não aplica uma evidência a outro identificador", () => {
    const e = recuperar(rejeitada()).evidencia; expect(() => interpretarRecuperacaoFiscalBrasilNfe(e, { ...identidadeFicticia, documentoId: "outro-doc", chaveIdempotencia: "outro-doc" })).toThrow("não corresponde");
  });
  it("mensagens externas não são copiadas para o retorno fiscal", () => {
    const r = recuperar({ ...rejeitada(), DsStatusResposta: "token-sintetico-privado", Token: "token-sintetico-privado" }); expect(JSON.stringify(r)).not.toContain("token-sintetico-privado");
  });
});
