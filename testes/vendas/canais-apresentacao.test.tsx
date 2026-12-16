// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { apresentacaoCanalVenda } from "@/lib/vendas/canais-apresentacao";
import { TagCanalVenda } from "@/components/tag-canal-venda";
afterEach(cleanup);
describe("apresentação oficial dos canais", () => {
  it.each([["SITE", "Site", "site"], ["IFOOD", "iFood", "ifood"], ["GIULIANA FLORES", "GFL", "gf"], [" GF ", "GFL", "gf"], ["GFL", "GFL", "gf"], ["i-food", "iFood", "ifood"]])("normaliza %s sem alterar o selo oficial", (origem, nome, conhecido) => {
    expect(apresentacaoCanalVenda(origem)).toMatchObject({ nome, conhecido });
    render(<TagCanalVenda canal={origem} />);
    expect(screen.getByText(nome).closest('[data-canal]')?.getAttribute("data-canal")).toBe(conhecido);
    expect(screen.getByText(nome).closest("[data-canal]")?.className).toContain(`bg-[var(--ds-canal-${conhecido})] text-[var(--ds-canal-texto)]`);
  });
  it("mostra em caixa alta e conserva a centralização do selo, inclusive no cartão do quadro", () => {
    render(<TagCanalVenda canal="iFood" className="min-w-0" />);
    const classes = screen.getByText("iFood").closest("[data-canal]")!.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["uppercase", "inline-flex", "items-center", "justify-center"]));
    // Trocar o display do selo pela folha da tela desfaz a centralização.
    expect(readFileSync("src/app/(protegido)/vendas/pedidos/gestor.css", "utf8")).not.toMatch(/\.gestor-cartao-topo > [^{]*(?:badge|data-canal)[^{]*\{[^}]*display/);
  });
  it("preserva nomes desconhecidos e não classifica por semelhança", () => {
    expect(apresentacaoCanalVenda("Site parceiro")).toMatchObject({ nome: "Site parceiro", conhecido: undefined });
    expect(apresentacaoCanalVenda(null).nome).toBe("Sem canal");
  });
});
