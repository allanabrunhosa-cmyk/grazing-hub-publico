import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { SignJWT, createRemoteJWKSet, importPKCS8, jwtVerify, type JWTVerifyGetKey } from "jose";
import { caminhoRetornoExterno, type ConfiguracaoProvedor, type ProvedorExterno } from "./provedores";

// Estado da ida ao provedor: cookie assinado, curto e restrito às rotas de entrada externa.
export const COOKIE_ESTADO_EXTERNO = "grazing_hub_login_externo";
const VALIDADE_ESTADO_SEGUNDOS = 600;
const PUBLICO_ESTADO = "login-externo";
const TEMPO_LIMITE_MS = 10_000;

function segredo() {
  const valor = process.env.AUTH_SECRET;
  if (!valor) throw new Error("AUTH_SECRET não configurado no .env");
  return new TextEncoder().encode(valor);
}

const aleatorio = () => randomBytes(32).toString("base64url");
const iguais = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** A Apple retorna por POST entre sites: só nesse caso o cookie de estado precisa de SameSite=None. */
export function opcoesCookieEstado(provedor: ProvedorExterno) {
  const apple = provedor === "apple";
  return {
    name: COOKIE_ESTADO_EXTERNO,
    httpOnly: true,
    secure: apple || process.env.NODE_ENV === "production",
    sameSite: apple ? ("none" as const) : ("lax" as const),
    path: "/login/externo",
    maxAge: VALIDADE_ESTADO_SEGUNDOS,
  };
}

export function uriRetorno(origem: string, provedor: ProvedorExterno) {
  return `${origem}${caminhoRetornoExterno(provedor)}`;
}

export async function iniciarLoginExterno(config: ConfiguracaoProvedor, origem: string, retornoOAuth?: string) {
  const estado = aleatorio(), nonce = aleatorio(), verificador = aleatorio();
  const cookie = await new SignJWT({ p: config.provedor, s: estado, n: nonce, v: verificador, o: origem, ...(retornoOAuth ? { r: retornoOAuth } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(PUBLICO_ESTADO)
    .setIssuedAt()
    .setExpirationTime(`${VALIDADE_ESTADO_SEGUNDOS}s`)
    .sign(segredo());

  const url = new URL(config.autorizacao);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", uriRetorno(origem, config.provedor));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", estado);
  url.searchParams.set("nonce", nonce);
  if (config.provedor === "google") {
    url.searchParams.set("scope", "openid email");
    url.searchParams.set("code_challenge", createHash("sha256").update(verificador).digest("base64url"));
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("prompt", "select_account");
  } else {
    // Pedir o e-mail obriga a Apple a responder por form_post.
    url.searchParams.set("scope", "email");
    url.searchParams.set("response_mode", "form_post");
  }
  return { url: url.toString(), cookie };
}

const conjuntosDeChaves = new Map<string, JWTVerifyGetKey>();
function chavesDoProvedor(endereco: string) {
  let chaves = conjuntosDeChaves.get(endereco);
  if (!chaves) conjuntosDeChaves.set(endereco, chaves = createRemoteJWKSet(new URL(endereco), { timeoutDuration: TEMPO_LIMITE_MS }));
  return chaves;
}

async function segredoDoCliente(config: ConfiguracaoProvedor) {
  if (config.provedor === "google") return config.clientSecret;
  // A Apple usa um JWT ES256 assinado com a chave .p8 no lugar de um segredo fixo.
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.keyId })
    .setIssuer(config.teamId)
    .setSubject(config.clientId)
    .setAudience("https://appleid.apple.com")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(await importPKCS8(config.chavePrivada, "ES256"));
}

export type ResultadoLoginExterno = { ok: true; email: string; retornoOAuth?: string } | { ok: false; motivo: string };
type Dependencias = { buscar?: typeof fetch; chaves?: JWTVerifyGetKey };

/**
 * Confere estado, troca o código e valida o ID token. Devolve somente um e-mail que o
 * provedor declara verificado; quem decide se existe conta no HUB é a rota.
 * `motivo` é diagnóstico interno e nunca vai para a tela.
 */
export async function concluirLoginExterno(
  config: ConfiguracaoProvedor,
  entrada: { code?: string | null; state?: string | null; erro?: string | null; cookieEstado?: string | null; origem: string },
  { buscar = fetch, chaves = chavesDoProvedor(config.chaves) }: Dependencias = {},
): Promise<ResultadoLoginExterno> {
  if (entrada.erro) return { ok: false, motivo: "provedor_recusou" };
  const { code, state, cookieEstado, origem } = entrada;
  if (!code || !state || !cookieEstado || code.length > 2048 || state.length > 128) return { ok: false, motivo: "retorno_incompleto" };

  let guardado: Record<string, unknown>;
  try { guardado = (await jwtVerify(cookieEstado, segredo(), { audience: PUBLICO_ESTADO, algorithms: ["HS256"] })).payload; }
  catch { return { ok: false, motivo: "estado_invalido" }; }
  if (guardado.p !== config.provedor || guardado.o !== origem || typeof guardado.s !== "string" || typeof guardado.n !== "string" ||
      typeof guardado.v !== "string" || !iguais(guardado.s, state)) return { ok: false, motivo: "estado_divergente" };

  let idToken: unknown;
  try {
    const corpo = new URLSearchParams({
      grant_type: "authorization_code", code, redirect_uri: uriRetorno(origem, config.provedor),
      client_id: config.clientId, client_secret: await segredoDoCliente(config),
      ...(config.provedor === "google" ? { code_verifier: guardado.v } : {}),
    });
    const resposta = await buscar(config.token, {
      method: "POST", body: corpo, cache: "no-store", signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    });
    if (!resposta.ok) return { ok: false, motivo: "troca_recusada" };
    idToken = (await resposta.json() as { id_token?: unknown }).id_token;
  } catch { return { ok: false, motivo: "troca_indisponivel" }; }
  if (typeof idToken !== "string") return { ok: false, motivo: "sem_id_token" };

  let dados: Record<string, unknown>;
  try {
    dados = (await jwtVerify(idToken, chaves, { issuer: config.emissores, audience: config.clientId, algorithms: ["RS256", "ES256"] })).payload;
  } catch { return { ok: false, motivo: "id_token_invalido" }; }
  if (typeof dados.nonce !== "string" || !iguais(dados.nonce, guardado.n)) return { ok: false, motivo: "nonce_divergente" };
  // A Apple envia o indicador como texto; sem verificação explícita o e-mail não identifica ninguém.
  if (dados.email_verified !== true && dados.email_verified !== "true") return { ok: false, motivo: "email_nao_verificado" };
  const email = typeof dados.email === "string" ? dados.email.trim().toLowerCase() : "";
  if (!email || email.length > 254) return { ok: false, motivo: "sem_email" };
  return { ok: true, email, retornoOAuth: typeof guardado.r === "string" ? guardado.r : undefined };
}
