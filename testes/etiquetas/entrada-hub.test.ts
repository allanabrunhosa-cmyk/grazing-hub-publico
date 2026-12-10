import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
type Linha = { tokenHash: string; usuarioId: string; sessaoVersao: number; destino: string; expiraEm: Date };
const s = vi.hoisted(() => ({ linhas: new Map<string, Linha>(), usuario: null as Record<string, unknown> | null, guarda: vi.fn(), exigirSessao: vi.fn(), sessaoAtual: vi.fn<() => Promise<{ userId: string } | null>>(async () => null), auditoria: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined) }));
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
vi.mock("@/lib/permissoes/servidor", () => ({ exigirPermissao: s.guarda, exigirSessao: s.exigirSessao }));
vi.mock("@/lib/session", () => ({ getSession: s.sessaoAtual }));
vi.mock("@/lib/atividades/autenticacao", () => ({ registrarAutenticacao: s.auditoria }));

import { consumirPasseHost, criarPasseHost, VALIDADE_PASSE_HOST_MS } from "@/lib/entrada-host";
import { GET as sair } from "@/app/(protegido)/producao/etiquetas/entrar/route";
import { GET as sairPedidos } from "@/app/(protegido)/vendas/entrar-pedidos/route";
import { GET as chegar } from "@/app/entrada-hub/route";
import { middleware } from "@/middleware";
import { caminhoDedicadoPermitido, destinoPedidosSeguro, origemDedicada, origemEtiquetas } from "@/lib/hosts";
import { verifySessionToken } from "@/lib/session-token";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const sessao = { userId: "usuario-ficticio", versao: 4 };
const pedido = (host: string, caminho: string, extras: { method?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(`https://${host}${caminho}`, { ...extras, headers: { host, ...extras.headers } });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("AUTH_SECRET", "chave-exclusiva-para-testes-sem-conta-real");
  s.linhas.clear(); s.guarda.mockReset(); s.exigirSessao.mockReset(); s.sessaoAtual.mockReset(); s.sessaoAtual.mockResolvedValue(null); s.auditoria.mockClear();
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

  it("quem já tem sessão da mesma conta no destino gasta o passe sem nova sessão nem auditoria", async () => {
    const passe = await criarPasseHost(sessao, "pedidos");
    expect(await consumirPasseHost(passe, "pedidos", "usuario-ficticio")).toBeNull();
    expect(s.linhas.size).toBe(0); expect(s.auditoria).not.toHaveBeenCalled();
    expect(await consumirPasseHost(await criarPasseHost(sessao, "pedidos"), "pedidos", "outra-conta")).not.toBeNull();
  });

  it("passe de um destino não serve no outro", async () => {
    expect(await consumirPasseHost(await criarPasseHost(sessao, "etiquetas"), "pedidos")).toBeNull();
    expect(await consumirPasseHost(await criarPasseHost(sessao, "pedidos"), "etiquetas")).toBeNull();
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

  it("passe inválido não grava cookie, a chegada não existe no HUB e o passe do Validades não abre Pedidos", async () => {
    const invalida = await chegar(pedido("validades.grazinghub.com.br", "/entrada-hub?passe=" + "x".repeat(43)));
    expect(invalida.status).toBe(303); expect(invalida.headers.get("set-cookie")).toBeNull();
    const passe = await criarPasseHost(sessao, "etiquetas");
    const hub = await chegar(pedido("grazinghub.com.br", `/entrada-hub?passe=${passe}`));
    expect(hub.status).toBe(404); expect(hub.headers.get("set-cookie")).toBeNull();
    const outro = await chegar(pedido("pedidos.grazinghub.com.br", `/entrada-hub?passe=${passe}`));
    expect(outro.status).toBe(303); expect(outro.headers.get("set-cookie")).toBeNull();
    expect(s.linhas.size).toBe(1);
  });

  it("o middleware deixa a chegada passar sem sessão só nos endereços dedicados e só em leitura", async () => {
    for (const host of ["validades.grazinghub.com.br", "pedidos.grazinghub.com.br"]) {
      const livre = await middleware(pedido(host, "/entrada-hub?passe=abc"));
      expect(livre.headers.get("x-middleware-next")).toBe("1");
      expect(livre.headers.get("cache-control")).toBe("private, no-store");
      expect((await middleware(pedido(host, "/entrada-hub", { method: "POST" }))).status).toBe(403);
    }
    expect((await middleware(pedido("grazinghub.com.br", "/entrada-hub"))).headers.get("location")).toBe("https://grazinghub.com.br/login");
    expect((await middleware(pedido("validades.grazinghub.com.br", "/producao/etiquetas"))).headers.get("location")).toBe("https://validades.grazinghub.com.br/login");
    expect((await middleware(pedido("pedidos.grazinghub.com.br", "/vendas/pedidos"))).headers.get("location")).toBe("https://pedidos.grazinghub.com.br/login");
  });

  it("fora de produção o destino é o alias local na mesma porta", () => {
    expect(origemEtiquetas({ host: "localhost:3000", origem: "http://localhost:3000" })).toBe("http://validades.localhost:3000");
    expect(origemEtiquetas({ host: "grazinghub.com.br", origem: "https://grazinghub.com.br" })).toBe("https://validades.grazinghub.com.br");
    expect(origemDedicada({ host: "localhost:3000", origem: "http://localhost:3000" }, "pedidos")).toBe("http://pedidos.localhost:3000");
    expect(origemDedicada({ host: "www.grazinghub.com.br", origem: "https://www.grazinghub.com.br" }, "pedidos")).toBe("https://pedidos.grazinghub.com.br");
  });
});

describe("entrada no Gestor de pedidos a partir do HUB", () => {
  it("o destino só aceita páginas que o endereço de Pedidos serve; o resto vira a entrada do gestor", () => {
    for (const ok of ["/vendas/pedidos", "/vendas/pedidos?modo=quadros&busca=Teste", "/vendas/pedidos/novo", "/vendas/pedidos/pedido-ficticio", "/vendas/pedidos/pedido-ficticio/comanda?x=1"]) expect(destinoPedidosSeguro(ok)).toBe(ok);
    for (const ruim of [null, undefined, 7, "", "/", "/financeiro", "/vendas/pedidosx", "/vendas/pedidos/producao", "/vendas/pedidos/a/b/c", "//invasor.example/vendas/pedidos", "https://invasor.example/vendas/pedidos", "/vendas/pedidos\\@invasor.example", "/vendas/pedidos/../../financeiro", "/vendas/pedidos/" + "a".repeat(2000)]) expect(destinoPedidosSeguro(ruim)).toBe("/vendas/pedidos");
    expect(destinoPedidosSeguro("/vendas/pedidos/pedido-ficticio#trecho")).toBe("/vendas/pedidos/pedido-ficticio");
  });

  it("o HUB exige sessão e redireciona a Pedidos com passe e destino, sem cache nem Referer", async () => {
    s.exigirSessao.mockResolvedValue(sessao);
    const resposta = await sairPedidos(pedido("grazinghub.com.br", "/vendas/entrar-pedidos?destino=" + encodeURIComponent("/vendas/pedidos/pedido-ficticio?aba=itens")));
    expect(resposta.status).toBe(303);
    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.origin + destino.pathname).toBe("https://pedidos.grazinghub.com.br/entrada-hub");
    expect(destino.searchParams.get("destino")).toBe("/vendas/pedidos/pedido-ficticio?aba=itens");
    expect(s.linhas.get(sha(destino.searchParams.get("passe")!))).toMatchObject({ destino: "pedidos", usuarioId: "usuario-ficticio", sessaoVersao: 4 });
    expect(resposta.headers.get("cache-control")).toBe("private, no-store");
    expect(resposta.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("sem sessão nenhum passe é criado, destino estranho é descartado e a saída só existe no HUB", async () => {
    s.exigirSessao.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(sairPedidos(pedido("grazinghub.com.br", "/vendas/entrar-pedidos"))).rejects.toThrow("NEXT_REDIRECT");
    expect(s.linhas.size).toBe(0);
    s.exigirSessao.mockResolvedValue(sessao);
    for (const host of ["validades.grazinghub.com.br", "pedidos.grazinghub.com.br"]) expect((await sairPedidos(pedido(host, "/vendas/entrar-pedidos"))).status).toBe(404);
    expect(s.linhas.size).toBe(0);
    const estranho = await sairPedidos(pedido("grazinghub.com.br", "/vendas/entrar-pedidos?destino=" + encodeURIComponent("https://invasor.example/")));
    expect(new URL(estranho.headers.get("location")!).searchParams.get("destino")).toBe("/vendas/pedidos");
    expect(caminhoDedicadoPermitido("/vendas/entrar-pedidos", "pedidos")).toBe(false);
    expect(caminhoDedicadoPermitido("/vendas/entrar-pedidos", "etiquetas")).toBe(false);
  });

  it("a chegada em Pedidos grava o cookie e abre o link pedido; destino estranho cai no gestor", async () => {
    const passe = await criarPasseHost(sessao, "pedidos");
    const resposta = await chegar(pedido("pedidos.grazinghub.com.br", `/entrada-hub?passe=${passe}&destino=${encodeURIComponent("/vendas/pedidos/pedido-ficticio?aba=itens")}`));
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("location")).toBe("https://pedidos.grazinghub.com.br/vendas/pedidos/pedido-ficticio?aba=itens");
    expect(resposta.headers.get("set-cookie")).toMatch(/^grazing_hub_session=/);
    expect(resposta.headers.get("set-cookie")).not.toMatch(/Domain=/i);
    const estranho = await chegar(pedido("pedidos.grazinghub.com.br", `/entrada-hub?passe=${await criarPasseHost(sessao, "pedidos")}&destino=${encodeURIComponent("//invasor.example")}`));
    expect(estranho.headers.get("location")).toBe("https://pedidos.grazinghub.com.br/vendas/pedidos");
  });

  it("com sessão da mesma conta já aberta em Pedidos, a chegada mantém o cookie e só encaminha", async () => {
    s.sessaoAtual.mockResolvedValue({ userId: "usuario-ficticio" });
    const resposta = await chegar(pedido("pedidos.grazinghub.com.br", `/entrada-hub?passe=${await criarPasseHost(sessao, "pedidos")}&destino=/vendas/pedidos/novo`));
    expect(resposta.headers.get("location")).toBe("https://pedidos.grazinghub.com.br/vendas/pedidos/novo");
    expect(resposta.headers.get("set-cookie")).toBeNull();
    expect(s.auditoria).not.toHaveBeenCalled(); expect(s.linhas.size).toBe(0);
  });
});
