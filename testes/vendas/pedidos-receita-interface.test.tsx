// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const sim = vi.hoisted(() => ({ salvar: vi.fn(), refresh: vi.fn(), sucesso: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: sim.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: sim.sucesso } }));
vi.mock("@/app/(protegido)/configuracoes/actions", () => ({ salvarReceitaPedidosAction: sim.salvar }));
import { ReceitaPedidosCard } from "@/app/(protegido)/configuracoes/receita-pedidos-card";
import { PagamentoOperacionalPedido } from "@/app/(protegido)/vendas/pedidos/pagamento-operacional-pedido";
import { politicaReceitaPedidos, pedidoSemReceita } from "@/lib/vendas/pedidos-receita-dominio";

const ligada = { gerarReceita: true, versao: 0, podeAlterar: true, pendentes: { quantidade: 2, total: "436.00" }, preservadas: 0 };
beforeEach(() => { vi.clearAllMocks(); sim.salvar.mockReset().mockResolvedValue({ ok: true, gerarReceita: false, versao: 1, canceladas: 0, totalCancelado: "0.00" }); });
afterEach(cleanup);
async function abrir(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole("button", { name: "Alterar" }));
  return screen.getByRole("dialog", { name: "Receita dos pedidos" });
}

describe("política da chave Pedidos geram receita", () => {
  it("ausente ou inválida conserva o comportamento original; só false explícito desliga", () => {
    expect(politicaReceitaPedidos(null)).toEqual({ gerarReceita: true, versao: 0 });
    expect(politicaReceitaPedidos({ movimentarEstoque: true })).toEqual({ gerarReceita: true, versao: 0 });
    expect(politicaReceitaPedidos({ gerarReceita: "false", versaoGerarReceita: -1 })).toEqual({ gerarReceita: true, versao: 0 });
    expect(politicaReceitaPedidos({ gerarReceita: false, versaoGerarReceita: 3 })).toEqual({ gerarReceita: false, versao: 3 });
    expect(pedidoSemReceita([{ tipo: "TITULOS_GERADOS" }])).toBe(false);
    expect(pedidoSemReceita([{ tipo: "RECEITA_NAO_GERADA" }])).toBe(true);
    expect(pedidoSemReceita(undefined)).toBe(false);
  });
});

describe("cartão Receita dos pedidos em Configurações", () => {
  it("só aplica ao salvar e desliga sem cancelar receitas por padrão", async () => {
    render(<ReceitaPedidosCard configuracao={ligada} />);
    expect(screen.getByText(/Ligado: cada pedido confirmado gera a receita/)).toBeTruthy();
    const usuario = userEvent.setup(), dialogo = await abrir(usuario);
    const controle = within(dialogo).getByRole("switch", { name: "Status de Pedidos geram receita" });
    expect(controle.getAttribute("aria-checked")).toBe("true");
    expect(within(dialogo).getByRole("button", { name: "Salvar" }).hasAttribute("disabled")).toBe(true);
    expect(within(dialogo).queryByRole("checkbox")).toBeNull();
    await usuario.click(controle);
    expect(dialogo.textContent).toContain("não geram receita, recebimento, boleto, cartão ou crédito do cliente");
    expect(within(dialogo).getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
    expect(dialogo.textContent).toContain("2 receitas pendentes");
    expect(sim.salvar).not.toHaveBeenCalled();
    await usuario.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    expect(sim.salvar).toHaveBeenCalledWith(false, false, 0, expect.any(String));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sim.sucesso).toHaveBeenCalledWith("Configuração salva.");
    expect(sim.refresh).toHaveBeenCalledOnce();
    expect(screen.getByText(/Desligado: pedidos confirmados não geram receita/)).toBeTruthy();
  });

  it("cancela as receitas pendentes somente com a escolha explícita", async () => {
    sim.salvar.mockResolvedValue({ ok: true, gerarReceita: false, versao: 1, canceladas: 2, totalCancelado: "436.00" });
    render(<ReceitaPedidosCard configuracao={ligada} />);
    const usuario = userEvent.setup(), dialogo = await abrir(usuario);
    await usuario.click(within(dialogo).getByRole("switch"));
    await usuario.click(within(dialogo).getByRole("checkbox"));
    await usuario.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    expect(sim.salvar).toHaveBeenCalledWith(false, true, 0, expect.any(String));
    await waitFor(() => expect(sim.sucesso).toHaveBeenCalledWith(expect.stringContaining("2 receitas canceladas")));
  });

  it("mostra o erro do servidor, mantém o diálogo e repete a mesma chave", async () => {
    sim.salvar.mockResolvedValueOnce({ erro: "A configuração foi alterada em outra tela. Reabra antes de salvar." });
    render(<ReceitaPedidosCard configuracao={ligada} />);
    const usuario = userEvent.setup(), dialogo = await abrir(usuario);
    await usuario.click(within(dialogo).getByRole("switch"));
    await usuario.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    expect((await within(dialogo).findByRole("alert")).textContent).toContain("alterada em outra tela");
    await usuario.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    expect(sim.salvar.mock.calls[1][3]).toBe(sim.salvar.mock.calls[0][3]);
  });

  it("quem não é Administrador vê o estado, sem ação de alterar", () => {
    render(<ReceitaPedidosCard configuracao={{ ...ligada, gerarReceita: false, podeAlterar: false }} />);
    expect(screen.getByText(/Desligado/)).toBeTruthy();
    expect(screen.getByText("Somente o Administrador pode alterar esta opção.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Alterar" })).toBeNull();
  });
});

describe("pagamento do pedido confirmado sem receita", () => {
  it("avisa que a receita não foi lançada pelo HUB", () => {
    const pedido = { modoFinanceiro: "HUB", formaPagamentoInformada: "PIX", pagamentoInformadoSnapshot: null, dataCompra: null, historicoFinanceiro: [{ tipo: "RECEITA_NAO_GERADA" }], financeiro: { saldo: "0.00", recebido: "0.00" } };
    render(<PagamentoOperacionalPedido pedido={pedido as never} />);
    expect(screen.getByText(/Receita não lançada pelo HUB/)).toBeTruthy();
    expect(screen.queryByText("Sem pagamento registrado")).toBeNull();
  });
});
