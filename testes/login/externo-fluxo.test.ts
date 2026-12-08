import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT, createLocalJWKSet, decodeJwt, decodeProtectedHeader, exportJWK, exportPKCS8, generateKeyPair, type JWTVerifyGetKey } from "jose";
vi.mock("server-only", () => ({}));
import { NextRequest } from "next/server";
import { configuracaoProvedor, provedoresConfigurados, type ConfiguracaoProvedor } from "@/lib/login-externo/provedores";
import { concluirLoginExterno, iniciarLoginExterno, opcoesCookieEstado } from "@/lib/login-externo/fluxo";
import { caminhoPublico } from "@/lib/hosts";
import { middleware } from "@/middleware";

const ORIGEM = "https://grazinghub.com.br";
const EMAIL = "pessoa@example.invalid";
let chavePrivada: CryptoKey, chaves: JWTVerifyGetKey, google: ConfiguracaoProvedor, apple: ConfiguracaoProvedor;

beforeAll(async () => {
  const par = await generateKeyPair("RS256");
  chavePrivada = par.privateKey;
  chaves = createLocalJWKSet({ keys: [{ ...(await exportJWK(par.publicKey)), kid: "k1", alg: "RS256" }] });
  const ec = await generateKeyPair("ES256", { extractable: true });
  google = configuracaoProvedor("google", { LOGIN_GOOGLE_CLIENT_ID: "cliente-google", LOGIN_GOOGLE_CLIENT_SECRET: "segredo-ficticio" })!;
  apple = configuracaoProvedor("apple", {
    LOGIN_APPLE_CLIENT_ID: "br.com.exemplo.hub", LOGIN_APPLE_TEAM_ID: "TIME123456", LOGIN_APPLE_KEY_ID: "CHAVE12345",
    LOGIN_APPLE_CHAVE_PRIVADA: (await exportPKCS8(ec.privateKey)).replace(/\n/g, "\\n"),
  })!;
});
beforeEach(() => { vi.stubEnv("AUTH_SECRET", "chave-exclusiva-para-testes-sem-conta-real"); });
afterEach(() => vi.unstubAllEnvs());

function idToken(config: ConfiguracaoProvedor, dados: Record<string, unknown>, { audience = config.clientId, issuer = config.emissores[0] } = {}) {
  return new SignJWT(dados).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime("5m").sign(chavePrivada);
}

/** Percorre a ida e devolve o que o navegador traria de volta do provedor. */
async function ida(config: ConfiguracaoProvedor, retornoOAuth?: string) {
  const { url, cookie } = await iniciarLoginExterno(config, ORIGEM, retornoOAuth);
  const q = new URL(url).searchParams;
  return { q, cookie, state: q.get("state")!, nonce: q.get("nonce")! };
}
const troca = (id_token: string) => vi.fn(async () => Response.json({ id_token })) as unknown as typeof fetch;

describe("configuração dos provedores", () => {
  it("provedor sem todas as credenciais fica desligado", () => {
    expect(provedoresConfigurados({})).toEqual([]);
    expect(provedoresConfigurados({ LOGIN_GOOGLE_CLIENT_ID: "x" })).toEqual([]);
    expect(provedoresConfigurados({ LOGIN_GOOGLE_CLIENT_ID: "x", LOGIN_GOOGLE_CLIENT_SECRET: "y" })).toEqual(["google"]);
    expect(configuracaoProvedor("apple", { LOGIN_APPLE_CLIENT_ID: "x", LOGIN_APPLE_TEAM_ID: "t", LOGIN_APPLE_KEY_ID: "k" })).toBeNull();
  });
});

describe("ida ao provedor", () => {
  it("Google recebe estado, nonce, PKCE e o retorno do próprio host", async () => {
    const { q } = await ida(google);
    expect(q.get("redirect_uri")).toBe(`${ORIGEM}/login/externo/google/retorno`);
    expect(q.get("scope")).toBe("openid email"); expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("state")).toHaveLength(43); expect(q.get("nonce")).not.toBe(q.get("state"));
    expect(opcoesCookieEstado("google")).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/login/externo" });
  });
  it("Apple usa form_post e cookie de estado que sobrevive ao POST entre sites", async () => {
    const { q } = await ida(apple);
    expect(q.get("response_mode")).toBe("form_post"); expect(q.get("code_challenge")).toBeNull();
    expect(opcoesCookieEstado("apple")).toMatchObject({ httpOnly: true, sameSite: "none", secure: true });
  });
});

describe("retorno do provedor", () => {
  it("aceita e-mail verificado, normaliza e envia o verificador PKCE na troca", async () => {
    const { cookie, state, nonce } = await ida(google, "11111111-2222-3333-4444-555555555555");
    const buscar = troca(await idToken(google, { nonce, email: " Pessoa@Example.invalid ", email_verified: true }));
    const r = await concluirLoginExterno(google, { code: "codigo", state, cookieEstado: cookie, origem: ORIGEM }, { buscar, chaves });
    expect(r).toEqual({ ok: true, email: EMAIL, retornoOAuth: "11111111-2222-3333-4444-555555555555" });
    const corpo = (vi.mocked(buscar).mock.calls[0][1]!.body as URLSearchParams);
    expect(corpo.get("code_verifier")).toHaveLength(43); expect(corpo.get("client_secret")).toBe("segredo-ficticio");
  });

  it("Apple assina o segredo do cliente com a chave .p8 e aceita o indicador em texto", async () => {
    const { cookie, state, nonce } = await ida(apple);
    const buscar = troca(await idToken(apple, { nonce, email: EMAIL, email_verified: "true" }));
    expect(await concluirLoginExterno(apple, { code: "codigo", state, cookieEstado: cookie, origem: ORIGEM }, { buscar, chaves })).toEqual({ ok: true, email: EMAIL, retornoOAuth: undefined });
    const segredo = (vi.mocked(buscar).mock.calls[0][1]!.body as URLSearchParams).get("client_secret")!;
    expect(decodeProtectedHeader(segredo)).toMatchObject({ alg: "ES256", kid: "CHAVE12345" });
    expect(decodeJwt(segredo)).toMatchObject({ iss: "TIME123456", sub: "br.com.exemplo.hub", aud: "https://appleid.apple.com" });
  });

  it.each([
    ["estado diferente do cookie", "estado_divergente", async () => ({ state: "x".repeat(43) })],
    ["cookie de outro host", "estado_divergente", async () => ({ origem: "https://pedidos.grazinghub.com.br" })],
    ["cookie adulterado", "estado_invalido", async () => ({ cookieEstado: "a.b.c" })],
    ["cancelamento no provedor", "provedor_recusou", async () => ({ erro: "access_denied" })],
    ["retorno sem código", "retorno_incompleto", async () => ({ code: null })],
  ])("recusa %s sem consultar o provedor", async (_nome, motivo, alterar) => {
    const { cookie, state, nonce } = await ida(google);
    const buscar = troca(await idToken(google, { nonce, email: EMAIL, email_verified: true }));
    const r = await concluirLoginExterno(google, { code: "codigo", state, cookieEstado: cookie, origem: ORIGEM, ...(await alterar()) }, { buscar, chaves });
    expect(r).toEqual({ ok: false, motivo }); expect(buscar).not.toHaveBeenCalled();
  });

  it("cookie de estado de um provedor não vale no retorno do outro", async () => {
    const { cookie, state } = await ida(google);
    expect(await concluirLoginExterno(apple, { code: "c", state, cookieEstado: cookie, origem: ORIGEM }, { buscar: troca("x"), chaves })).toEqual({ ok: false, motivo: "estado_divergente" });
  });

  it.each([
    ["e-mail não verificado", "email_nao_verificado", { email_verified: false }, {}],
    ["nonce de outra tentativa", "nonce_divergente", { nonce: "outro" }, {}],
    ["token emitido para outro aplicativo", "id_token_invalido", {}, { audience: "outro-cliente" }],
    ["token de outro emissor", "id_token_invalido", {}, { issuer: "https://emissor.example.invalid" }],
    ["token sem e-mail", "sem_email", { email: undefined }, {}],
  ])("recusa %s", async (_nome, motivo, dados, opcoes) => {
    const { cookie, state, nonce } = await ida(google);
    const buscar = troca(await idToken(google, { nonce, email: EMAIL, email_verified: true, ...dados }, opcoes));
    expect(await concluirLoginExterno(google, { code: "codigo", state, cookieEstado: cookie, origem: ORIGEM }, { buscar, chaves })).toEqual({ ok: false, motivo });
  });

  it("recusa token assinado por chave desconhecida e falha de rede na troca", async () => {
    const { cookie, state, nonce } = await ida(google);
    const outra = (await generateKeyPair("RS256")).privateKey;
    const falso = await new SignJWT({ nonce, email: EMAIL, email_verified: true }).setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(google.emissores[0]).setAudience(google.clientId).setExpirationTime("5m").sign(outra);
    const entrada = { code: "codigo", state, cookieEstado: cookie, origem: ORIGEM };
    expect(await concluirLoginExterno(google, entrada, { buscar: troca(falso), chaves })).toEqual({ ok: false, motivo: "id_token_invalido" });
    const semRede = vi.fn(async () => { throw new Error("sem rede"); }) as unknown as typeof fetch;
    expect(await concluirLoginExterno(google, entrada, { buscar: semRede, chaves })).toEqual({ ok: false, motivo: "troca_indisponivel" });
    const recusada = vi.fn(async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;
    expect(await concluirLoginExterno(google, entrada, { buscar: recusada, chaves })).toEqual({ ok: false, motivo: "troca_recusada" });
  });
});

describe("middleware e caminhos públicos", () => {
  const pedido = (host: string, caminho: string, extras: { method?: string; headers?: Record<string, string> } = {}) =>
    new NextRequest(`https://${host}${caminho}`, { ...extras, headers: { host, ...extras.headers } });
  beforeEach(() => vi.stubEnv("NODE_ENV", "production"));

  it("libera somente início e retorno dos provedores conhecidos", () => {
    for (const c of ["/login/externo/google", "/login/externo/google/retorno", "/login/externo/apple", "/login/externo/apple/retorno"]) expect(caminhoPublico(c)).toBe(true);
    for (const c of ["/login/externo", "/login/externo/outro", "/login/externo/google/retorno/x", "/login/externo/google/"]) expect(caminhoPublico(c)).toBe(false);
  });
  it("a pagina de privacidade exigida pelos provedores abre sem sessao em todos os hosts", async () => {
    expect(caminhoPublico("/privacidade")).toBe(true);
    for (const host of ["grazinghub.com.br", "pedidos.grazinghub.com.br", "validades.grazinghub.com.br"]) {
      const r = await middleware(pedido(host, "/privacidade"));
      expect(r.status).toBe(200); expect(r.headers.get("location")).toBeNull();
    }
  });
  it("sem sessão, o início passa e caminho desconhecido volta ao login", async () => {
    expect((await middleware(pedido("grazinghub.com.br", "/login/externo/google"))).headers.get("location")).toBeNull();
    expect((await middleware(pedido("grazinghub.com.br", "/login/externo/outro"))).headers.get("location")).toBe("https://grazinghub.com.br/login");
  });
  it("host dedicado aceita o POST da Apple e continua recusando outras origens", async () => {
    const deApple = { method: "POST", headers: { origin: "https://appleid.apple.com" } };
    expect((await middleware(pedido("pedidos.grazinghub.com.br", "/login/externo/apple/retorno", deApple))).status).toBe(200);
    expect((await middleware(pedido("pedidos.grazinghub.com.br", "/login/externo/google/retorno", deApple))).status).toBe(403);
    expect((await middleware(pedido("pedidos.grazinghub.com.br", "/login", deApple))).status).toBe(403);
  });
});
