// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EntradaExterna, mensagemErroExterno } from "@/app/login/entrada-externa";
afterEach(cleanup);

describe("tela de login", () => {
  it("mostra um link por provedor configurado, levando o retorno do consentimento", () => {
    render(<EntradaExterna provedores={["google", "apple"]} retornoOAuth="11111111-2222-3333-4444-555555555555" />);
    expect(screen.getByRole("link", { name: "Entrar com Google" }).getAttribute("href")).toBe("/login/externo/google?retornoOAuth=11111111-2222-3333-4444-555555555555");
    expect(screen.getByRole("link", { name: "Privacidade" }).getAttribute("href")).toBe("/privacidade");
    expect(screen.getByRole("link", { name: "Entrar com Apple" }).getAttribute("href")).toBe("/login/externo/apple?retornoOAuth=11111111-2222-3333-4444-555555555555");
  });
  it("sem provedor configurado a tela fica como antes; erro usa mensagem que não enumera contas", () => {
    const { container } = render(<EntradaExterna provedores={[]} />); expect(container.innerHTML).toBe("");
    expect(mensagemErroExterno("google")).toMatch(/conta Google/); expect(mensagemErroExterno("apple")).toMatch(/conta Apple/);
    expect(mensagemErroExterno("<script>")).toBeNull(); expect(mensagemErroExterno(undefined)).toBeNull();
    render(<EntradaExterna provedores={["google"]} erro={mensagemErroExterno("google")} />);
    expect(screen.getByRole("alert").textContent).toMatch(/mesmo e-mail cadastrado/);
  });
});
