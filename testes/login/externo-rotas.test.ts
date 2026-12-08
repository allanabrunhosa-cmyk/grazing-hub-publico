import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const s = vi.hoisted(() => ({ concluir: vi.fn(), usuario: vi.fn(), auditoria: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: { usuario: { findUnique: s.usuario } } }));
vi.mock("@/lib/atividades/autenticacao", () => ({ registrarAutenticacao: s.auditoria }));
vi.mock("@/lib/login-externo/fluxo", async original => ({ ...(await original<typeof import("@/lib/login-externo/fluxo")>()), concluirLoginExterno: s.concluir }));
import { NextRequest } from "next/server";
import { GET as iniciar } from "@/app/login/externo/[provedor]/route";
import { GET as retornoGoogle, POST as retornoApple } from "@/app/login/externo/[provedor]/retorno/route";
import { verifySessionToken } from "@/lib/session-token";

const HOST = "grazinghub.com.br";
const conta = { id: "u1", email: "pessoa@example.invalid", nome: "Pessoa Fictícia", admin: false, ativo: true, excluidoEm: null, senhaDefinida: true, sessaoVersao: 3 };
const rota = (provedor: string) => ({ params: Promise.resolve({ provedor }) });
const pedido = (caminho: string, extras: ConstructorParameters<typeof NextRequest>[1] = {}) =>
  new NextRequest(`https://${HOST}${caminho}`, { ...extras, headers: { host: HOST, ...(extras.headers as Record<string, string>) } });
const cookies = (r: Response) => r.headers.getSetCookie().join("\n");

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("AUTH_SECRET", "chave-exclusiva-para-testes-sem-conta-real");
  vi.stubEnv("LOGIN_GOOGLE_CLIENT_ID", "cliente-google"); vi.stubEnv("LOGIN_GOOGLE_CLIENT_SECRET", "segredo-ficticio");
  vi.stubEnv("LOGIN_APPLE_CLIENT_ID", "br.com.exemplo.hub"); vi.stubEnv("LOGIN_APPLE_TEAM_ID", "TIME123456");
  vi.stubEnv("LOGIN_APPLE_KEY_ID", "CHAVE12345"); vi.stubEnv("LOGIN_APPLE_CHAVE_PRIVADA", "chave-ficticia");
  vi.spyOn(console, "error").mockImplementation(() => {});
  s.concluir.mockResolvedValue({ ok: true, email: conta.email }); s.usuario.mockResolvedValue(conta); s.auditoria.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks(); });

describe("início", () => {
  it("redireciona ao Google com cookie de estado restrito e sem cache", async () => {
    const r = await iniciar(pedido("/login/externo/google"), rota("google"));
    expect(r.status).toBe(302); expect(r.headers.get("location")).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
    expect(cookies(r)).toMatch(/grazing_hub_login_externo=.+Path=\/login\/externo.+HttpOnly/i); expect(r.headers.get("cache-control")).toBe("no-store");
  });
  it("provedor desconhecido ou não configurado responde 404", async () => {
    expect((await iniciar(pedido("/login/externo/outro"), rota("outro"))).status).toBe(404);
    vi.stubEnv("LOGIN_GOOGLE_CLIENT_SECRET", "");
    expect((await iniciar(pedido("/login/externo/google"), rota("google"))).status).toBe(404);
  });
});

describe("retorno", () => {
  it("Google: abre a sessão da conta existente, audita e limpa o estado", async () => {
    const r = await retornoGoogle(pedido("/login/externo/google/retorno?code=c&state=e", { headers: { cookie: "grazing_hub_login_externo=estado" } }), rota("google"));
    expect(r.status).toBe(303); expect(r.headers.get("location")).toBe(`https://${HOST}/`);
    expect(s.concluir).toHaveBeenCalledWith(expect.anything(), { code: "c", state: "e", erro: null, origem: `https://${HOST}`, cookieEstado: "estado" });
    const sessao = /grazing_hub_session=([^;]+)/.exec(cookies(r))![1];
    expect(await verifySessionToken(sessao)).toMatchObject({ userId: "u1", versao: 3 });
    expect(cookies(r)).toMatch(/grazing_hub_login_externo=;.*Max-Age=0/i);
    expect(s.auditoria).toHaveBeenCalledWith({ userId: "u1", nome: conta.nome }, "LOGIN", "configuracoes.usuarios", true);
  });
  it("conserva o retorno do consentimento MCP", async () => {
    s.concluir.mockResolvedValue({ ok: true, email: conta.email, retornoOAuth: "11111111-2222-3333-4444-555555555555" });
    const r = await retornoGoogle(pedido("/login/externo/google/retorno?code=c&state=e"), rota("google"));
    expect(r.headers.get("location")).toBe(`https://${HOST}/oauth/autorizar?solicitacao=11111111-2222-3333-4444-555555555555`);
  });
  it.each([
    ["sem conta no HUB", null],
    ["inativa", { ...conta, ativo: false }],
    ["excluída", { ...conta, excluidoEm: new Date(0) }],
    ["com convite pendente", { ...conta, senhaDefinida: false }],
  ])("e-mail verificado de conta %s não abre sessão nem cria usuário", async (_nome, encontrado) => {
    s.usuario.mockResolvedValue(encontrado);
    const r = await retornoGoogle(pedido("/login/externo/google/retorno?code=c&state=e"), rota("google"));
    expect(r.headers.get("location")).toBe(`https://${HOST}/login?erroExterno=google`); expect(cookies(r)).not.toContain("grazing_hub_session");
    expect(s.auditoria).toHaveBeenCalledWith(null, "LOGIN_RECUSADO");
  });
  it("retorno recusado pelo fluxo não consulta contas; cancelamento não vira tentativa recusada", async () => {
    s.concluir.mockResolvedValue({ ok: false, motivo: "id_token_invalido" });
    const r = await retornoGoogle(pedido("/login/externo/google/retorno?code=c&state=e"), rota("google"));
    expect(r.headers.get("location")).toBe(`https://${HOST}/login?erroExterno=google`); expect(s.usuario).not.toHaveBeenCalled();
    expect(s.auditoria).toHaveBeenCalledWith(null, "LOGIN_RECUSADO");
    s.auditoria.mockClear(); s.concluir.mockResolvedValue({ ok: false, motivo: "provedor_recusou" });
    await retornoGoogle(pedido("/login/externo/google/retorno?error=access_denied"), rota("google"));
    expect(s.auditoria).not.toHaveBeenCalled();
  });
  it("sem registro de auditoria não há sessão", async () => {
    s.auditoria.mockRejectedValue(new Error("indisponível"));
    const r = await retornoGoogle(pedido("/login/externo/google/retorno?code=c&state=e"), rota("google"));
    expect(r.headers.get("location")).toBe(`https://${HOST}/login?erroExterno=indisponivel`); expect(cookies(r)).not.toContain("grazing_hub_session");
  });
  it("Apple: lê o form_post e conclui por página intermediária do próprio HUB", async () => {
    const corpo = new URLSearchParams({ code: "c", state: "e" });
    const r = await retornoApple(pedido("/login/externo/apple/retorno", { method: "POST", body: corpo, headers: { "content-type": "application/x-www-form-urlencoded", cookie: "grazing_hub_login_externo=estado" } }), rota("apple"));
    expect(r.status).toBe(200); expect(await r.text()).toContain(`http-equiv="refresh" content="0;url=https://${HOST}/"`);
    expect(s.concluir).toHaveBeenCalledWith(expect.objectContaining({ provedor: "apple" }), expect.objectContaining({ code: "c", state: "e", cookieEstado: "estado" }));
    expect(cookies(r)).toContain("grazing_hub_session=");
  });
  it("cada provedor só responde no próprio método", async () => {
    expect((await retornoGoogle(pedido("/login/externo/apple/retorno"), rota("apple"))).status).toBe(404);
    expect((await retornoApple(pedido("/login/externo/google/retorno", { method: "POST" }), rota("google"))).status).toBe(404);
  });
});
