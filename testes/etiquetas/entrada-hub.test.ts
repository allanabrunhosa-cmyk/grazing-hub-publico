import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
type Linha = { tokenHash: string; usuarioId: string; sessaoVersao: number; destino: string; expiraEm: Date };
const s = vi.hoisted(() => ({ linhas: new Map<string, Linha>(), usuario: null as Record<string, unknown> | null, guarda: vi.fn(), auditoria: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined) }));
vi.mock("@/lib/prisma", () => ({ bancoPrincipal: {
  entradaHostPasse: {
    create: async ({ data }: { data: Linha }) => { s.linhas.set(data.tokenHash, data); return data; },
    findUnique: async ({ where }: { where: { tokenHash: string } }) => s.linhas.get(where.tokenHash) ?? null,
    deleteMany: async ({ where }: { where: { tokenHash?: string; destino?: string; expiraEm: { gt?: Date; lt?: Date } } }) => {
      let count = 0;
      for (const [chave, l] of s.linhas) {
        const casa = where.tokenHash ? l.tokenHash === where.tokenHash && l.destino === where.destino && l.expiraEm > where.expiraEm.gt! : l.expiraEm < where.expiraEm.lt!;
        if (casa) { s.linhas.delete(chave); count++; }
      }
      return { count };
    },
  },
  usuario: { findUnique: async ({ where }: { where: { id: string } }) => s.usuario && s.usuario.id === where.id ? s.usuario : null },
} }));
vi.mock("@/lib/permissoes/servidor", () => ({ exigirPermissao: s.guarda }));
vi.mock("@/lib/atividades/autenticacao", () => ({ registrarAutenticacao: s.auditoria }));

import { consumirPasseHost, criarPasseHost, VALIDADE_PASSE_HOST_MS } from "@/lib/entrada-host";
import { GET as sair } from "@/app/(protegido)/producao/etiquetas/entrar/route";
import { GET as chegar } from "@/app/entrada-hub/route";
import { middleware } from "@/middleware";
import { caminhoDedicadoPermitido, origemEtiquetas } from "@/lib/hosts";
import { verifySessionToken } from "@/lib/session-token";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const sessao = { userId: "usuario-ficticio", versao: 4 };
const pedido = (host: string, caminho: string, extras: { method?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(`https://${host}${caminho}`, { ...extras, headers: { host, ...extras.headers } });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("AUTH_SECRET", "chave-exclusiva-para-testes-sem-conta-real");
  s.linhas.clear(); s.guarda.mockReset(); s.auditoria.mockClear();
  s.usuario = { id: "usuario-ficticio", email: "ficticio@example.invalid", nome: "Pessoa fictícia", admin: false, ativo: true, excluidoEm: null, senhaDefinida: true, sessaoVersao: 4 };
});
afterEach(() => vi.unstubAllEnvs());

describe("passe de entrada no Validades", () => {
  it("grava só o hash, preso ao destino e à versão da sessão, com validade curta", async () => {
    const antes = Date.now();
    const passe = await criarPasseHost(sessao, "etiquetas");
    expect(passe).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    const [linha] = [...s.linhas.values()];
    expect(linha).toMatchObject({ tokenHash: sha(passe), usuarioId: "usuario-ficticio", sessaoVersao: 4, destino: "etiquetas" });
    expect(JSON.stringify(linha)).not.toContain(passe);
    expect(linha.expiraEm.getTime() - antes).toBeLessThanOrEqual(VALIDADE_PASSE_HOST_MS + 1000);
  });

  it("vale uma única vez e abre a sessão da conta atual, com auditoria de login", async () => {
    const passe = await criarPasseHost(sessao, "etiquetas");
    const token = await consumirPasseHost(passe, "etiquetas");
    expect(await verifySessionToken(token!)).toMatchObject({ userId: "usuario-ficticio", versao: 4, admin: false });
    expect(s.auditoria).toHaveBeenCalledWith({ userId: "usuario-ficticio", nome: "Pessoa fictícia" }, "LOGIN", "configuracoes.usuarios", true);
    expect(await consumirPasseHost(passe, "etiquetas")).toBeNull();
    expect(s.auditoria).toHaveBeenCalledTimes(1);
  });

  it("recusa passe malformado, desconhecido, vencido ou de outro destino", async () => {
    for (const p of [null, undefined, "", "curto", "x".repeat(43), ["a"]]) expect(await consumirPasseHost(p, "etiquetas")).toBeNull();
    const vencido = await criarPasseHost(sessao, "etiquetas");
    s.linhas.get(sha(vencido))!.expiraEm = new Date(Date.now() - 1);
    expect(await consumirPasseHost(vencido, "etiquetas")).toBeNull();
    const outro = await criarPasseHost(sessao, "etiquetas");
    s.linhas.get(sha(outro))!.destino = "outro";
    expect(await consumirPasseHost(outro, "etiquetas")).toBeNull();
    expect(s.auditoria).not.toHaveBeenCalled();
  });

  it("recusa conta inativa, excluída, sem senha definida ou com sessão do HUB já revogada", async () => {
    for (const mudar of [{ ativo: false }, { excluidoEm: new Date() }, { senhaDefinida: false }, { sessaoVersao: 5 }]) {
      const passe = await criarPasseHost(sessao, "etiquetas");
      Object.assign(s.usuario!, { ativo: true, excluidoEm: null, senhaDefinida: true, sessaoVersao: 4 }, mudar);
      expect(await consumirPasseHost(passe, "etiquetas")).toBeNull();
    }
    expect(s.auditoria).not.toHaveBeenCalled();
  });

  it("sem registro de auditoria não há sessão", async () => {
    s.auditoria.mockRejectedValueOnce(new Error("Registro de autenticação indisponível."));
    await expect(consumirPasseHost(await criarPasseHost(sessao, "etiquetas"), "etiquetas")).rejects.toThrow();
  });
});

describe("rotas de saída do HUB e de chegada no Validades", () => {
  it("o HUB exige a permissão no servidor e redireciona ao Validades com o passe, sem cache nem Referer", async () => {
    s.guarda.mockResolvedValue(sessao);
    const resposta = await sair(pedido("grazinghub.com.br", "/producao/etiquetas/entrar"));
    expect(s.guarda).toHaveBeenCalledWith("producao");
    expect(resposta.status).toBe(303);
    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.origin + destino.pathname).toBe("https://validades.grazinghub.com.br/entrada-hub");
    expect(s.linhas.has(sha(destino.searchParams.get("passe")!))).toBe(true);
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(resposta.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("sem sessão ou sem permissão nenhum passe é criado, e a saída só existe no HUB", async () => {
    s.guarda.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(sair(pedido("grazinghub.com.br", "/producao/etiquetas/entrar"))).rejects.toThrow("NEXT_REDIRECT");
    s.guarda.mockResolvedValue(sessao);
    for (const host of ["validades.grazinghub.com.br", "pedidos.grazinghub.com.br"]) expect((await sair(pedido(host, "/producao/etiquetas/entrar"))).status).toBe(404);
    expect(s.linhas.size).toBe(0);
    expect(caminhoDedicadoPermitido("/producao/etiquetas/entrar", "etiquetas")).toBe(false);
    expect(caminhoDedicadoPermitido("/producao/etiquetas/entrar", "pedidos")).toBe(false);
  });

  it("a chegada grava o cookie deste endereço e segue para a tela; o mesmo passe não serve de novo", async () => {
    const passe = await criarPasseHost(sessao, "etiquetas");
    const resposta = await chegar(pedido("validades.grazinghub.com.br", `/entrada-hub?passe=${passe}`));
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("location")).toBe("https://validades.grazinghub.com.br/producao/etiquetas");
    const cookie = resposta.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^grazing_hub_session=/);
    expect(cookie).toMatch(/HttpOnly/i); expect(cookie).toMatch(/SameSite=lax/i); expect(cookie).not.toMatch(/Domain=/i);
    const repetida = await chegar(pedido("validades.grazinghub.com.br", `/entrada-hub?passe=${passe}`));
    expect(repetida.status).toBe(303); expect(repetida.headers.get("set-cookie")).toBeNull();
  });

  it("passe inválido não grava cookie, e a chegada não existe no HUB nem em Pedidos", async () => {
    const invalida = await chegar(pedido("validades.grazinghub.com.br", "/entrada-hub?passe=" + "x".repeat(43)));
    expect(invalida.status).toBe(303); expect(invalida.headers.get("set-cookie")).toBeNull();
    const passe = await criarPasseHost(sessao, "etiquetas");
    for (const host of ["grazinghub.com.br", "pedidos.grazinghub.com.br"]) {
      const r = await chegar(pedido(host, `/entrada-hub?passe=${passe}`));
      expect(r.status).toBe(404); expect(r.headers.get("set-cookie")).toBeNull();
    }
    expect(s.linhas.size).toBe(1);
  });

  it("o middleware deixa a chegada passar sem sessão só no Validades e só em leitura", async () => {
    const livre = await middleware(pedido("validades.grazinghub.com.br", "/entrada-hub?passe=abc"));
    expect(livre.headers.get("x-middleware-next")).toBe("1");
    expect(livre.headers.get("cache-control")).toBe("private, no-store");
    expect((await middleware(pedido("pedidos.grazinghub.com.br", "/entrada-hub"))).status).toBe(404);
    expect((await middleware(pedido("grazinghub.com.br", "/entrada-hub"))).headers.get("location")).toBe("https://grazinghub.com.br/login");
    expect((await middleware(pedido("validades.grazinghub.com.br", "/entrada-hub", { method: "POST" }))).status).toBe(403);
    expect((await middleware(pedido("validades.grazinghub.com.br", "/producao/etiquetas"))).headers.get("location")).toBe("https://validades.grazinghub.com.br/login");
  });

  it("fora de produção o destino é o alias local na mesma porta", () => {
    expect(origemEtiquetas({ host: "localhost:3000", origem: "http://localhost:3000" })).toBe("http://validades.localhost:3000");
    expect(origemEtiquetas({ host: "grazinghub.com.br", origem: "https://grazinghub.com.br" })).toBe("https://validades.grazinghub.com.br");
  });
});
