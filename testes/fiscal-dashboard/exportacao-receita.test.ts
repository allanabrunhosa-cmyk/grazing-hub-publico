import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ sessao: vi.fn(), pode: vi.fn(), loja: vi.fn(), query: vi.fn(), eventos: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ getSession: m.sessao }));
vi.mock("@/lib/permissoes/servidor", () => ({ exigirPermissao: vi.fn(), podeAcessar: m.pode }));
vi.mock("@/lib/prisma", () => ({ prisma: { configuracaoLoja: { findUnique: m.loja }, documentoFiscalSaida: { findMany: m.eventos }, $queryRaw: m.query } }));
import { GET } from "@/app/api/fiscal-saida/exportar-xml/route";
import { cancelamentoDashboard, chaveDashboard, cnpjEmitenteDashboard, saidaDashboard, xmlDashboard } from "./fixtures";

const baixar = (consulta = "ambiente=PRODUCAO&de=2026-10-01&ate=2026-10-31") => GET(new Request(`https://teste/api/fiscal-saida/exportar-xml?${consulta}`));
const nota = (numero: number, modelo: 55 | 65 = 55, data?: string) => saidaDashboard({ id: `n${numero}`, numero: String(numero), chaveFiscal: chaveDashboard(modelo, cnpjEmitenteDashboard, "2610", numero), xml: xmlDashboard({ modelo, numero, ...(data ? { data } : {}) }) });
beforeEach(() => {
  vi.resetAllMocks();
  m.sessao.mockResolvedValue({ userId: "u" }); m.pode.mockResolvedValue(true);
  m.loja.mockResolvedValue({ cnpj: cnpjEmitenteDashboard }); m.query.mockResolvedValue([]);
});
describe("XML de receita do painel fiscal", () => {
  it("exige sessão e cada permissão antes de ler as notas", async () => {
    m.sessao.mockResolvedValue(null);
    expect((await baixar()).status).toBe(401);
    m.sessao.mockResolvedValue({ userId: "u" });
    for (const negado of ["financeiro.fiscal.painel", "financeiro.fiscal.emissao", "vendas.pedidos"]) {
      m.pode.mockImplementation(async recurso => recurso !== negado);
      expect((await baixar()).status).toBe(403);
    }
    expect(m.query).not.toHaveBeenCalled();
  });
  it("entrega no ZIP a receita na raiz e as canceladas em pasta própria, com o XML original", async () => {
    const nfe = nota(1), nfce = nota(2, 65), cancelada = { ...nota(4), status: "CANCELADO" }, evento = cancelamentoDashboard({ chave: cancelada.chaveFiscal! });
    m.eventos.mockResolvedValue([{ id: "n4", xmlCancelamento: evento }, { id: "n8", xmlCancelamento: null }]);
    m.query.mockResolvedValue([nfe, nfce,
      nota(3, 55, "2026-11-01T10:00:00-03:00"),
      cancelada, { ...nota(8), status: "CANCELADO" },
      { ...nota(9, 55, "2026-11-01T10:00:00-03:00"), status: "CANCELADO" }, { ...nota(10), status: "CANCELADO", xml: null },
      { ...nota(5), status: "REJEITADO" },
      { ...nota(6), ambiente: "HOMOLOGACAO" },
      { ...nota(7), xml: null }]);
    const resposta = await baixar();
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("content-type")).toBe("application/zip");
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(resposta.headers.get("content-disposition")).toContain('filename="Grazing - XML receita 2026-10-01 a 2026-10-31.zip"');
    expect(resposta.headers.get("x-notas-incluidas")).toBe("2"); expect(resposta.headers.get("x-notas-ausentes")).toBe("2");
    expect(resposta.headers.get("x-notas-canceladas")).toBe("2"); expect(resposta.headers.get("x-cancelamentos-ausentes")).toBe("1");
    const zip = await JSZip.loadAsync(await resposta.arrayBuffer());
    expect(Object.values(zip.files).filter(f => !f.dir).map(f => f.name).sort()).toEqual([`${nfe.chaveFiscal}-nfe.xml`, `${nfce.chaveFiscal}-nfce.xml`,
      `Canceladas/${cancelada.chaveFiscal}-nfe.xml`, `Canceladas/${cancelada.chaveFiscal}-nfe-cancelamento.xml`, `Canceladas/${nota(8).chaveFiscal}-nfe.xml`].sort());
    expect(await zip.file(`Canceladas/${cancelada.chaveFiscal}-nfe-cancelamento.xml`)!.async("string")).toBe(evento);
    expect(await zip.file(`${nfe.chaveFiscal}-nfe.xml`)!.async("string")).toBe(nfe.xml);
  });
  it("percorre todas as páginas da consulta", async () => {
    const todas = Array.from({ length: 130 }, (_, i) => nota(i + 1));
    m.query.mockResolvedValueOnce(todas.slice(0, 100)).mockResolvedValueOnce(todas.slice(100));
    expect((await baixar("mes=2026-10")).headers.get("x-notas-incluidas")).toBe("130");
    expect(m.query).toHaveBeenCalledTimes(2);
  });
  it("informa período vazio, período inválido e falha sem expor o erro interno", async () => {
    expect((await baixar()).status).toBe(404);
    expect((await baixar("de=2026-10-31&ate=2026-10-01")).status).toBe(400);
    expect((await baixar("de=2026-02-30")).status).toBe(400);
    m.query.mockRejectedValue(new Error("detalhe interno"));
    const falha = await baixar();
    expect(falha.status).toBe(500); expect(await falha.text()).not.toContain("detalhe interno");
  });
});
