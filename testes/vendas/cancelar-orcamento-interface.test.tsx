// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const sim = vi.hoisted(() => ({ encerrar: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/vendas/cliente-identidade-http", () => ({ consultarIdentidadeClienteCadastro: vi.fn().mockResolvedValue({ email: false, documento: false }), consultarIdentidadeClientePedido: vi.fn().mockResolvedValue({ email: false, documento: false }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: sim.replace, push: vi.fn(), refresh: sim.refresh }) }));
vi.mock("next/link", () => ({ default: ({ children, href, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/app/(protegido)/vendas/pedidos/actions", () => ({ encerrarPedidoManualAction: sim.encerrar, criarRascunhoPedidoAction: vi.fn(), salvarRascunhoPedidoAction: vi.fn(), confirmarPedidoVendaAction: vi.fn(), revisarPedidoVendaAction: vi.fn(), cancelarPedidoVendaAction: vi.fn() }));
vi.mock("@/app/(protegido)/vendas/pedidos/entregas-actions", () => ({ calcularFretePedidoAction: vi.fn() }));
vi.mock("@/app/(protegido)/vendas/pedidos/custos-entrega-actions", () => ({ salvarCustoEntregaAction: vi.fn() }));
vi.mock("@/app/(protegido)/vendas/pedidos/cadastro-cliente-actions", () => ({ buscarCnpjPedidoAction: vi.fn(), criarClienteDoPedidoAction: vi.fn(), buscarCepPedidoAction: vi.fn() }));
vi.mock("@/app/(protegido)/vendas/produtos/embalagens-actions", () => ({ salvarTipoEmbalagemAction: vi.fn() }));
import { EditorPedido } from "@/app/(protegido)/vendas/pedidos/editor-pedido";
import { ModalPedido } from "@/app/(protegido)/vendas/pedidos/modal-pedido";

type Props = React.ComponentProps<typeof EditorPedido>;
const dados = { horarios: null, catalogo: { produtos: [], grupos: [], categorias: [] }, clientes: [], canais: [], formas: [], categorias: [], contas: [], categoriasTaxa: [], categoriasDevolucao: [], creditos: {} } as unknown as Props["dados"];
const orcamento = { id: "orcamento-ficticio", numero: 101, versao: 3, status: "RASCUNHO", modoFinanceiro: "HUB", versaoFinanceiro: 1, clienteId: null, canalId: null, atendimento: "RETIRADA", prazo: "IMEDIATO", previsaoData: null, previsaoJanela: null, observacoes: "", subtotal: "0", desconto: "0", frete: "0", outrosCustos: "0", total: "0", itens: [], historico: [], historicoFinanceiro: [], rascunho: { atendimento: "RETIRADA", itens: [] } };
const capacidades = { rascunho: true, confirmar: true, revisar: true, desconto: false, preco: false, cancelar: true, receber: false, condicao: false };
const editor = (extra: Partial<Props> = {}) => <EditorPedido emDialogo pedido={orcamento} dados={dados} capacidades={capacidades} {...extra} />;
const abrir = async () => { await userEvent.click(screen.getByRole("button", { name: "Cancelar orçamento" })); return screen.findByRole("dialog", { name: "Cancelar orçamento" }); };
beforeEach(() => { vi.clearAllMocks(); HTMLElement.prototype.scrollIntoView = vi.fn(); sim.encerrar.mockResolvedValue({ ok: true, id: orcamento.id, numero: 101, versao: 4, status: "DECLINADO" }); });
afterEach(cleanup);

describe("cancelar orçamento", () => {
  it.each(["HUB", "EXTERNO"])("exige motivo, cancela o orçamento %s e encerra a edição", async modoFinanceiro => {
    render(editor({ pedido: { ...orcamento, modoFinanceiro, versaoFinanceiro: modoFinanceiro === "HUB" ? 1 : 0 } }));
    const dialogo = within(await abrir());
    const confirmar = dialogo.getByRole("button", { name: "Confirmar cancelamento" });
    expect(confirmar.className.split(" ")).toContain("bg-destructive");
    expect(confirmar).toHaveProperty("disabled", true);
    expect(dialogo.getByText(/fica em Declinados, com o histórico preservado/)).toBeTruthy();
    expect(dialogo.queryByText(/ainda não salvou/)).toBeNull();
    fireEvent.change(dialogo.getByLabelText("Motivo do cancelamento"), { target: { value: "   " } });
    expect(confirmar).toHaveProperty("disabled", true);
    fireEvent.change(dialogo.getByLabelText("Motivo do cancelamento"), { target: { value: "Cliente desistiu" } });
    await userEvent.click(confirmar);
    expect(sim.encerrar).toHaveBeenCalledExactlyOnceWith("orcamento-ficticio", 3, "DECLINADO", "Cliente desistiu", "", expect.any(String));
    expect(await screen.findByText(/^Orçamento cancelado\./)).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Cancelar orçamento" })).toBeNull();
    for (const nome of ["Cancelar orçamento", "Salvar orçamento", "Confirmar pedido"]) expect(screen.queryByRole("button", { name: nome })).toBeNull();
    expect(sim.refresh).toHaveBeenCalledOnce();
  });
  it("limita tamanho e caracteres do motivo na digitação e na colagem", async () => {
    render(editor()); await abrir();
    const motivo = screen.getByLabelText("Motivo do cancelamento") as HTMLTextAreaElement;
    expect(motivo.maxLength).toBe(1000);
    fireEvent.change(motivo, { target: { value: "Texto válido" } });
    fireEvent.change(motivo, { target: { value: "Texto\u0007" } }); expect(motivo.value).toBe("Texto válido");
    expect(fireEvent.paste(motivo, { clipboardData: { getData: () => "a".repeat(1001) } })).toBe(false);
  });
  it("mantém motivo e chave após recusa e troca a chave quando o motivo muda", async () => {
    sim.encerrar.mockResolvedValue({ erro: "Este orçamento mudou." });
    render(editor()); await abrir();
    const enviar = async (vezes: number) => { await userEvent.click(screen.getByRole("button", { name: "Confirmar cancelamento" })); await waitFor(() => { expect(sim.encerrar).toHaveBeenCalledTimes(vezes); expect(screen.getByRole("alert").textContent).toBe("Este orçamento mudou."); expect(screen.getByRole("button", { name: "Confirmar cancelamento" })).toHaveProperty("disabled", false); }); };
    fireEvent.change(screen.getByLabelText("Motivo do cancelamento"), { target: { value: "Cliente desistiu" } });
    await enviar(1); await enviar(2);
    expect(sim.encerrar.mock.calls[1][5]).toBe(sim.encerrar.mock.calls[0][5]);
    expect(screen.getByLabelText("Motivo do cancelamento")).toHaveProperty("value", "Cliente desistiu");
    fireEvent.change(screen.getByLabelText("Motivo do cancelamento"), { target: { value: "Orçamento duplicado" } });
    await enviar(3);
    expect(sim.encerrar.mock.calls[2][5]).not.toBe(sim.encerrar.mock.calls[0][5]);
    expect(sim.refresh).not.toHaveBeenCalled();
  });
  it("não envia duas vezes nem fecha enquanto cancela", async () => {
    let concluir!: (r: unknown) => void;
    sim.encerrar.mockReturnValue(new Promise(r => { concluir = r; }));
    render(editor()); await abrir();
    fireEvent.change(screen.getByLabelText("Motivo do cancelamento"), { target: { value: "Cliente desistiu" } });
    const confirmar = screen.getByRole("button", { name: "Confirmar cancelamento" });
    fireEvent.click(confirmar); fireEvent.click(confirmar);
    expect(await screen.findByRole("button", { name: "Cancelando…" })).toHaveProperty("disabled", true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Cancelar orçamento" })).toBeTruthy();
    expect(sim.encerrar).toHaveBeenCalledOnce();
    await act(async () => { concluir({ ok: true, id: orcamento.id, numero: 101, versao: 4, status: "DECLINADO" }); });
    expect(await screen.findByText(/^Orçamento cancelado\./)).toBeTruthy();
  });
  it("avisa sobre alterações não salvas e libera a saída depois de cancelar", async () => {
    render(<ModalPedido titulo="Pedido #101" descricao="Teste" retorno="/vendas/pedidos?modo=lista" protegerAlteracoes>{editor()}</ModalPedido>);
    fireEvent.change(screen.getByLabelText("Observações"), { target: { value: "Edição não salva" } });
    const dialogo = within(await abrir());
    expect(dialogo.getByText("As alterações que você ainda não salvou serão descartadas.")).toBeTruthy();
    fireEvent.change(dialogo.getByLabelText("Motivo do cancelamento"), { target: { value: "Cliente desistiu" } });
    await userEvent.click(dialogo.getByRole("button", { name: "Confirmar cancelamento" }));
    await screen.findByText(/^Orçamento cancelado\./);
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByText("Sair sem salvar?")).toBeNull();
    expect(sim.replace).toHaveBeenCalledWith("/vendas/pedidos?modo=lista", { scroll: false });
  });
  it("abre direto pelo Gestor somente quando o orçamento pode ser cancelado", () => {
    const tela = render(editor({ abrirCancelamentoInicial: true }));
    expect(screen.getByRole("dialog", { name: "Cancelar orçamento" })).toBeTruthy();
    tela.unmount();
    render(editor({ abrirCancelamentoInicial: true, capacidades: { ...capacidades, cancelar: false } }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancelar orçamento" })).toBeNull();
  });
  it("não aparece em pedido novo nem em orçamento já cancelado", () => {
    const tela = render(editor({ pedido: undefined }));
    expect(screen.queryByRole("button", { name: "Cancelar orçamento" })).toBeNull();
    tela.unmount();
    render(editor({ pedido: { ...orcamento, status: "DECLINADO" }, abrirCancelamentoInicial: true }));
    expect(screen.queryByRole("button", { name: "Cancelar orçamento" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
