import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { prepararPayloadLocalBrasilNfe, prepararPayloadSnapshotBrasilNfeLocal } from "@/lib/fiscal-saida/brasilnfe/payload-local";
import { validarSnapshotBrasilNfe } from "@/lib/fiscal-saida/brasil-nfe";
import { massaPayloadLocal } from "./brasilnfe-payload-local-fixtures";

// Massa exclusivamente sintética. Decisão de 22/12/2026: retirada em NF-e informa frete 4;
// NFC-e fora da entrega a domicílio só aceita 9 (rejeição 753 da SEFAZ).
function snapshot(modelo: 55 | 65, presenca: number, frete?: number) {
  const m = massaPayloadLocal(), documento = structuredClone(prepararPayloadLocalBrasilNfe(m.documento, modelo, m.cadastro, m.parametros).payload!) as unknown as Record<string, unknown>;
  documento.IndicadorPresenca = presenca;
  if (frete === undefined) delete documento.Transporte; else documento.Transporte = { ModalidadeFrete: frete };
  return { m, payload: { schema: "grazing.fiscal-saida", versao: 2, valores: m.documento.payload.valores, tributacao: { apto: true, pendencias: [], emitenteCnpj: m.cadastro.cnpj, crt: 1, documento } } };
}
const validar = (modelo: 55 | 65, presenca: number, frete?: number) => { const { m, payload } = snapshot(modelo, presenca, frete); return () => validarSnapshotBrasilNfe(payload as never, { cnpj: m.cadastro.cnpj, ambiente: "HOMOLOGACAO" }); };

describe("Modalidade de frete na retirada", () => {
  it("NF-e aceita frete 4 e o envia ao emissor sem alteração", () => {
    expect(validar(55, 2, 4)).not.toThrow();
    const { m, payload } = snapshot(55, 2, 4);
    const r = prepararPayloadSnapshotBrasilNfeLocal({ id: m.documento.id, hashPayload: m.documento.hashPayload, versaoPedido: m.documento.versaoPedido, payload } as never, 55, { cnpj: m.cadastro.cnpj, ambiente: "HOMOLOGACAO" });
    expect(r.payload).toMatchObject({ ModeloDocumento: 55, IndicadorPresenca: 2, Transporte: { ModalidadeFrete: 4 } });
  });
  it("documento sem o grupo de transporte continua válido nos dois modelos", () => {
    expect(validar(55, 2)).not.toThrow(); expect(validar(65, 1)).not.toThrow();
  });
  it("NFC-e presencial recusa frete diferente de 9; entrega a domicílio conserva o grupo", () => {
    expect(validar(65, 1, 4)).toThrow(/NFC-e fora da entrega a domicílio só aceita 9/);
    expect(validar(65, 1, 9)).not.toThrow(); expect(validar(65, 4, 0)).not.toThrow();
  });
  it.each([5, 8, "4", null])("recusa modalidade fora da tabela: %j", frete => {
    expect(validar(55, 2, frete as number)).toThrow(/Modalidade de frete inválida/);
  });
});
