import { beforeEach, expect, it, vi } from "vitest";
const sim = vi.hoisted(() => ({ sessao: vi.fn(), permissao: vi.fn(), listar: vi.fn(), loja: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ getSession: sim.sessao }));
vi.mock("@/lib/permissoes/servidor", () => ({ podeAcessar: sim.permissao }));
vi.mock("@/lib/prisma", () => ({ prisma: { configuracaoLoja: { findUnique: sim.loja } } }));
vi.mock("@/lib/vendas/pedidos", () => ({ listarPedidos: sim.listar }));
import { GET } from "@/app/api/vendas/pedidos/lista/route";
import { caminhoDedicadoPermitido } from "@/lib/hosts";

const consultar = (busca: string) => GET(new Request(`https://pedidos.grazinghub.com.br/api/vendas/pedidos/lista?${busca}`));
beforeEach(() => { vi.resetAllMocks(); sim.sessao.mockResolvedValue({ userId: "sintetico" }); sim.permissao.mockResolvedValue(true); sim.loja.mockResolvedValue(null); sim.listar.mockResolvedValue({ pedidos: [], quantidadeTotal: 0, pagina: 2, paginas: 2, carteira: { valor: "1" } }); });

it("recusa sessão e permissão ausentes antes de consultar pedidos", async () => {
  sim.permissao.mockResolvedValue(false); expect((await consultar("pagina=2")).status).toBe(403);
  sim.sessao.mockResolvedValue(null); expect((await consultar("pagina=2")).status).toBe(401);
  expect(sim.listar).not.toHaveBeenCalled();
});
it("usa os filtros da tela e devolve somente o pacote, sem cache", async () => {
  const r = await consultar("modo=lista&status=todos&orcamentos=1&busca=Kit&pagina=2&estranho=1");
  expect(sim.permissao).toHaveBeenCalledExactlyOnceWith("vendas.pedidos");
  expect(sim.listar).toHaveBeenCalledExactlyOnceWith({ modo: "lista", busca: "Kit", status: "operacionais", incluirOrcamentos: true, paginaInicial: 2, pagina: 2 });
  expect(await r.json()).toEqual({ pedidos: [], quantidadeTotal: 0, pagina: 2, paginas: 2 }); expect(r.headers.get("cache-control")).toBe("private, no-store");
});
it("limita o intervalo relido e recusa páginas inválidas", async () => {
  await consultar("pagina=900&paginaInicial=2"); expect(sim.listar.mock.lastCall![0]).toMatchObject({ paginaInicial: 2, pagina: 21 });
  for (const busca of ["", "pagina=0", "pagina=abc", "pagina=2&paginaInicial=3", "pagina=-1"]) expect((await consultar(busca)).status).toBe(400);
  expect(sim.listar).toHaveBeenCalledTimes(1);
});
it("abre somente no endereço de Pedidos entre os dedicados", () => {
  expect(caminhoDedicadoPermitido("/api/vendas/pedidos/lista", "pedidos")).toBe(true);
  expect(caminhoDedicadoPermitido("/api/vendas/pedidos/lista", "etiquetas")).toBe(false);
  expect(caminhoDedicadoPermitido("/api/vendas/pedidos/outra", "pedidos")).toBe(false);
});
