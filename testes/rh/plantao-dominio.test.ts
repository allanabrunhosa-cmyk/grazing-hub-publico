import { describe, expect, it } from "vitest";
import { fimDaJanela, podeEditarQuadro, reabrirQuadro, registrarPagamento, validarQuadro, type ItemQuadro } from "@/lib/rh/plantao-dominio";

// Exemplo do blueprint "Escala e plantão": plantão de 14/11/2026 com Dora, Edu e Ivo (fictícios).
const item = (freelancerId: string, diariaCentavos: number, incluido = true, extra: Partial<ItemQuadro> = {}): ItemQuadro => ({ freelancerId, funcao: "Garçom", entrada: "18:00", saida: "23:30", diariaCentavos, incluido, ...extra });
const quadro = [item("dora", 17_000), item("edu", 16_000), item("ivo", 0, false, { funcao: "", entrada: "", saida: "" })];

describe("plantão: quadro do dia", () => {
  it("soma só quem foi incluído: R$ 330,00", () => {
    expect(validarQuadro(quadro, { confirmar: true, tetoCentavos: 22_000 })).toEqual({ totalCentavos: 33_000, incluidos: 2, problemas: [] });
  });
  it("confirmar exige ao menos uma pessoa e os quatro campos de cada incluída", () => {
    expect(validarQuadro([item("ivo", 0, false)], { confirmar: true }).problemas).toEqual(["Inclua ao menos uma pessoa para confirmar o quadro."]);
    expect(validarQuadro([item("dora", 17_000, true, { saida: "" })], { confirmar: true }).problemas).toHaveLength(1);
    expect(validarQuadro([item("dora", 17_000, true, { saida: "" })], { confirmar: false }).problemas).toEqual([]);
    expect(() => validarQuadro([item("dora", 1), item("dora", 2)], { confirmar: false })).toThrow("repetido");
  });
  it("diária de R$ 250,00 com teto de R$ 220,00 é recusada, também no rascunho", () => {
    expect(validarQuadro([item("dora", 25_000)], { confirmar: false, tetoCentavos: 22_000 }).problemas[0]).toContain("teto");
    expect(validarQuadro([item("dora", 25_000)], { confirmar: false, tetoCentavos: null }).problemas).toEqual([]);
  });
  it("a janela fecha 72 h depois do fim do dia: 17/11 23:59 vale, 18/11 00:01 só reabrindo", () => {
    const q = { data: "2026-11-14", status: "RASCUNHO" };
    expect(fimDaJanela("2026-11-14").toISOString()).toBe("2026-11-18T03:00:00.000Z");
    expect(podeEditarQuadro(q, new Date("2026-11-17T23:59:00-03:00"), "2026-11-17").ok).toBe(true);
    expect(podeEditarQuadro(q, new Date("2026-11-18T00:01:00-03:00"), "2026-11-18").ok).toBe(false);
    expect(podeEditarQuadro({ ...q, janelaExtraAte: new Date("2026-11-19T00:01:00-03:00") }, new Date("2026-11-18T12:00:00-03:00"), "2026-11-18").ok).toBe(true);
    expect(podeEditarQuadro({ data: "2026-11-15", status: "RASCUNHO" }, new Date("2026-11-14T12:00:00-03:00"), "2026-11-14").motivo).toContain("dia futuro");
    expect(podeEditarQuadro({ ...q, status: "CONFIRMADO" }, new Date("2026-11-15T12:00:00-03:00"), "2026-11-15").motivo).toContain("reabrir");
  });
  it("reabrir é do administrador, com motivo, e nunca de quadro pago", () => {
    const agora = new Date("2026-11-20T12:00:00-03:00"), confirmado = { data: "2026-11-14", status: "CONFIRMADO" };
    expect(() => reabrirQuadro(confirmado, false, "Diária da Dora veio errada", agora)).toThrow("administrador");
    expect(() => reabrirQuadro(confirmado, true, "curto", agora)).toThrow("motivo");
    expect(() => reabrirQuadro({ ...confirmado, status: "PAGO" }, true, "Diária da Dora veio errada", agora)).toThrow("não reabre");
    expect(() => reabrirQuadro({ ...confirmado, status: "PAGO_PARCIAL" }, true, "Diária da Dora veio errada", agora)).toThrow("não reabre");
    expect(reabrirQuadro(confirmado, true, "Diária da Dora veio errada", agora)).toMatchObject({ status: "RASCUNHO", janelaExtraAte: new Date("2026-11-21T12:00:00-03:00") });
  });
  it("pagamento parcial vira pago ao completar e nunca passa do total", () => {
    const q = { status: "CONFIRMADO", totalCentavos: 33_000, pagoCentavos: 0 };
    expect(registrarPagamento(q, 17_000)).toEqual({ pagoCentavos: 17_000, status: "PAGO_PARCIAL" });
    expect(registrarPagamento({ ...q, status: "PAGO_PARCIAL", pagoCentavos: 17_000 }, 16_000)).toEqual({ pagoCentavos: 33_000, status: "PAGO" });
    expect(() => registrarPagamento(q, 33_001)).toThrow("passa do total");
    expect(() => registrarPagamento({ ...q, status: "RASCUNHO" }, 100)).toThrow("Confirme");
    expect(() => registrarPagamento({ ...q, status: "PAGO", pagoCentavos: 33_000 }, 100)).toThrow("já está pago");
  });
});
