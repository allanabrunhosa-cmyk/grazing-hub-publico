// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
import { BaixarXmlReceita } from "@/app/(protegido)/financeiro/fiscal/baixar-xml-receita";
const filtros = { mes: "2026-11", ambiente: "PRODUCAO" as const, de: "2026-11-01", ate: "2026-11-30" };
const buscar = vi.fn(), clicar = vi.fn();
const retorno = (ausentes: string, semEvento = "0") => new Response("zip", { headers: { "X-Notas-Incluidas": "93", "X-Notas-Ausentes": ausentes, "X-Notas-Canceladas": "3", "X-Cancelamentos-Ausentes": semEvento, "Content-Disposition": "attachment; filename*=UTF-8''Grazing%20-%20XML%20receita.zip" } });
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("fetch", buscar);
  URL.createObjectURL = vi.fn(() => "blob:teste"); URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(clicar);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
it("baixa com o filtro aplicado e avisa quando alguma nota fica de fora", async () => {
  render(<BaixarXmlReceita filtros={filtros} permitido desabilitado={false} />);
  const botao = screen.getByRole("button", { name: "Baixar XML de receita" });
  buscar.mockResolvedValueOnce(retorno("0")); fireEvent.click(botao);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("93 notas de receita e 3 canceladas no arquivo."));
  expect(buscar).toHaveBeenCalledWith("/api/fiscal-saida/exportar-xml?ambiente=PRODUCAO&mes=2026-11&de=2026-11-01&ate=2026-11-30");
  expect(clicar).toHaveBeenCalledTimes(1);
  buscar.mockResolvedValueOnce(retorno("2", "1")); fireEvent.click(botao);
  await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("93 notas de receita e 3 canceladas no arquivo. 2 notas ficaram de fora por falta de XML conferido. 1 cancelada está sem o XML do cancelamento."));
});
it("mostra o erro do servidor, libera nova tentativa e bloqueia sem permissão", async () => {
  const { rerender } = render(<BaixarXmlReceita filtros={filtros} permitido desabilitado={false} />);
  buscar.mockResolvedValueOnce(Response.json({ erro: "Nenhum XML de receita disponível neste período." }, { status: 404 }));
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nenhum XML de receita disponível neste período."));
  expect(clicar).not.toHaveBeenCalled(); expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
  rerender(<BaixarXmlReceita filtros={filtros} permitido={false} desabilitado={false} />);
  expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
});
