import { createHash, timingSafeEqual } from "node:crypto";
import { CAMINHO_FEED_CHATGPT } from "@/lib/hosts";

/** Variáveis do servidor (process.env ou fixture de teste). */
type Ambiente = Record<string, string | undefined>;

/**
 * Basic Auth do endereço fixo do feed (cadastrado no ChatGPT em "Usar uma URL hospedada").
 * Usuário e senha só existem nas variáveis do servidor: FEED_CHATGPT_USUARIO e FEED_CHATGPT_SENHA.
 */

export { CAMINHO_FEED_CHATGPT };
export const SENHA_MINIMA_FEED = 24;

export type CredencialFeed = { usuario: string; senha: string };

/** Null quando falta usuário ou a senha é curta: o feed fica fechado (404) em vez de aberto. */
export function credencialFeedDoAmbiente(ambiente: Ambiente = process.env): CredencialFeed | null {
  const usuario = ambiente.FEED_CHATGPT_USUARIO ?? "";
  const senha = ambiente.FEED_CHATGPT_SENHA ?? "";
  if (!usuario.trim() || usuario.includes(":") || senha.length < SENHA_MINIMA_FEED) return null;
  return { usuario, senha };
}

const resumo = (texto: string) => createHash("sha256").update(texto, "utf8").digest();

/** Compara em tempo constante (resumos de tamanho fixo); as duas comparações sempre rodam. */
export function credencialBasicaConfere(cabecalho: string | null, esperado: CredencialFeed) {
  const partes = /^Basic\s+([A-Za-z0-9+/=]{1,1024})\s*$/i.exec(cabecalho ?? "");
  if (!partes) return false;
  const decodificado = Buffer.from(partes[1], "base64").toString("utf8");
  const separador = decodificado.indexOf(":");
  if (separador < 0) return false;
  const usuarioOk = timingSafeEqual(resumo(decodificado.slice(0, separador)), resumo(esperado.usuario));
  const senhaOk = timingSafeEqual(resumo(decodificado.slice(separador + 1)), resumo(esperado.senha));
  return usuarioOk && senhaOk;
}

/** Endereço público do feed, a partir do APP_URL do servidor. */
export function enderecoFeedChatgpt(ambiente: Ambiente = process.env) {
  let origem = "https://grazinghub.com.br";
  try { if (ambiente.APP_URL) origem = new URL(ambiente.APP_URL).origin; } catch { /* mantém o padrão */ }
  return `${origem}${CAMINHO_FEED_CHATGPT}`;
}
