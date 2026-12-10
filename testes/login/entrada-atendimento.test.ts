import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

vi.mock("server-only", () => ({}));
const banco = vi.hoisted(() => ({
  create: vi.fn<(args: { data: { tokenHash: string; usuarioId: string; sessaoVersao: number; expiraEm: Date } }) => Promise<object>>(async () => ({})),
  deleteMany: vi.fn<(args: unknown) => Promise<{ count: number }>>(async () => ({ count: 0 })),
}));
const guarda = vi.hoisted(() => ({ exigirPermissao: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ bancoPrincipal: { atendimentoEntradaHub: banco } }));
vi.mock("@/lib/permissoes/servidor", () => guarda);

import { criarPasseAtendimento, VALIDADE_PASSE_ATENDIMENTO_MS } from "@/lib/atendimento/entrada-hub";
import { GET } from "@/app/(protegido)/vendas/atendimento/entrar/route";
import { caminhoDedicadoPermitido, CAMINHO_ENTRADA_ATENDIMENTO } from "@/lib/hosts";

beforeEach(() => { banco.create.mockClear(); banco.deleteMany.mockClear(); guarda.exigirPermissao.mockReset(); });

describe("entrada no Atendimento a partir da sessão do HUB", () => {
  it("grava só o hash do passe, com a versão da sessão e validade curta, e o entrega ao host fixo", async () => {
    const antes = Date.now();
    const destino = await criarPasseAtendimento({ userId: "usuario-ficticio", versao: 7 });
    const passe = destino.searchParams.get("passe")!;
    const gravado = banco.create.mock.calls[0][0].data;
    expect(passe).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(gravado.tokenHash).toBe(createHash("sha256").update(passe).digest("hex"));
    expect(JSON.stringify(gravado)).not.toContain(passe);
    expect(gravado).toMatchObject({ usuarioId: "usuario-ficticio", sessaoVersao: 7 });
    expect(gravado.expiraEm.getTime() - antes).toBeGreaterThan(0);
    expect(gravado.expiraEm.getTime() - antes).toBeLessThanOrEqual(VALIDADE_PASSE_ATENDIMENTO_MS + 1000);
    expect(destino.origin).toBe("https://atendimento.grazinghub.com.br");
    expect(destino.pathname).toBe("/operacao/entrada-hub");
    expect([...destino.searchParams.keys()]).toEqual(["passe"]);
  });

  it("cada clique gera um passe diferente e a limpeza de vencidos não impede a entrada", async () => {
    banco.deleteMany.mockRejectedValueOnce(new Error("indisponível"));
    const a = await criarPasseAtendimento({ userId: "usuario-ficticio", versao: 1 });
    const b = await criarPasseAtendimento({ userId: "usuario-ficticio", versao: 1 });
    expect(a.searchParams.get("passe")).not.toBe(b.searchParams.get("passe"));
    expect(banco.create).toHaveBeenCalledTimes(2);
  });

  it("a rota exige a permissão do Atendimento no servidor e redireciona sem cache nem Referer", async () => {
    guarda.exigirPermissao.mockResolvedValue({ userId: "usuario-ficticio", versao: 3 });
    const resposta = await GET();
    expect(guarda.exigirPermissao).toHaveBeenCalledWith("crm");
    expect(resposta.status).toBe(303);
    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.origin + destino.pathname).toBe("https://atendimento.grazinghub.com.br/operacao/entrada-hub");
    expect(banco.create.mock.calls[0][0].data.tokenHash).toBe(createHash("sha256").update(destino.searchParams.get("passe")!).digest("hex"));
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(resposta.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("sem sessão ou sem permissão nenhum passe é criado", async () => {
    guarda.exigirPermissao.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(GET()).rejects.toThrow("NEXT_REDIRECT");
    expect(banco.create).not.toHaveBeenCalled();
  });

  it("a rota existe só no HUB: os endereços dedicados não a servem", () => {
    expect(caminhoDedicadoPermitido(CAMINHO_ENTRADA_ATENDIMENTO, "pedidos")).toBe(false);
    expect(caminhoDedicadoPermitido(CAMINHO_ENTRADA_ATENDIMENTO, "etiquetas")).toBe(false);
  });
});
