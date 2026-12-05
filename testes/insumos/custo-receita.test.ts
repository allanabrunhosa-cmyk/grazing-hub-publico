import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { custoReceitaInsumo } from "@/lib/insumos/custo-receita";
import { calcularCustosPreparacoes } from "@/lib/insumos/custo-preparacao";
import { registrarCustoUltimo } from "@/lib/estoque/custo-ultimo";

describe("custo das receitas pelo último preço do insumo", () => {
  it("usa o último preço registrado em vez do custo médio", () => {
    expect(custoReceitaInsumo({ custoUltimo: "32.5000", custoMedio: "27.1234" })).toBe(32.5);
  });

  it("sem último preço, mantém o custo do cadastro", () => {
    expect(custoReceitaInsumo({ custoUltimo: null, custoMedio: "27.1234" })).toBe(27.1234);
    expect(custoReceitaInsumo({ custoUltimo: 0, custoMedio: 12 })).toBe(12);
    expect(custoReceitaInsumo({ custoMedio: 0 })).toBe(0);
  });

  it("propaga o último preço para o custo da preparação", () => {
    const insumo = { custoUltimo: 40, custoMedio: 30 };
    const custos = calcularCustosPreparacoes([
      { id: "queijo", tipo: "INSUMO", unidade: "KG", custoMedio: custoReceitaInsumo(insumo), rendimentoQuantidade: null, rendimentoUnidade: null, conversoes: [], componentes: [] },
      { id: "creme", tipo: "PRODUTO_INTERMEDIARIO", unidade: "KG", custoMedio: 0, rendimentoQuantidade: 2, rendimentoUnidade: "KG", conversoes: [], componentes: [{ componenteId: "queijo", quantidade: 1 }] },
    ]);
    expect(custos.get("creme")).toEqual({ total: 40, unitario: 20 });
  });
});

describe("registrarCustoUltimo", () => {
  const tx = () => ({ insumo: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } });

  it("grava somente sobre preço de data igual ou anterior", async () => {
    const t = tx();
    const em = new Date("2026-12-01T12:00:00Z");
    await registrarCustoUltimo(t as never, "i1", 12.34567, em);
    const chamada = t.insumo.updateMany.mock.calls[0][0];
    expect(chamada.where).toEqual({ id: "i1", tipo: "INSUMO", OR: [{ custoUltimoEm: null }, { custoUltimoEm: { lte: em } }] });
    expect(chamada.data.custoUltimo.toString()).toBe("12.3457");
    expect(chamada.data.custoUltimoEm).toBe(em);
  });

  it("ignora valores não positivos ou fora do limite do cadastro", async () => {
    const t = tx();
    await registrarCustoUltimo(t as never, "i1", 0, new Date());
    await registrarCustoUltimo(t as never, "i1", -1, new Date());
    await registrarCustoUltimo(t as never, "i1", "100000000", new Date());
    expect(t.insumo.updateMany).not.toHaveBeenCalled();
  });
});
