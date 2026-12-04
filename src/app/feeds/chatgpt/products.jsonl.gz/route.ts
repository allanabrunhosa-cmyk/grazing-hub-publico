import "server-only";
import { createHash } from "node:crypto";
import { credencialBasicaConfere, credencialFeedDoAmbiente } from "@/lib/feeds/chatgpt/acesso";
import { lerArquivoFeedChatgpt, lerSituacaoFeedChatgpt } from "@/lib/feeds/chatgpt/armazenamento";
import { gerarFeedChatgpt } from "@/lib/feeds/chatgpt/geracao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROTECAO = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

/**
 * Arquivo do feed de produtos para o ChatGPT, protegido por Basic Auth.
 * Sem sessão de pessoas: a credencial é o par usuário/senha do servidor, conferido a cada chamada.
 * Logo após uma publicação ainda não há arquivo: a primeira leitura gera antes de responder.
 */
async function servir(request: Request, comCorpo: boolean) {
  const credencial = credencialFeedDoAmbiente();
  if (!credencial) return new Response("Não encontrado.", { status: 404, headers: PROTECAO });
  if (!credencialBasicaConfere(request.headers.get("authorization"), credencial)) {
    return new Response("Autenticação obrigatória.", { status: 401, headers: { ...PROTECAO, "WWW-Authenticate": 'Basic realm="Grazing feed ChatGPT", charset="UTF-8"' } });
  }
  let [arquivo, situacao] = await Promise.all([lerArquivoFeedChatgpt(), lerSituacaoFeedChatgpt()]);
  if (!arquivo || !situacao?.ultimaGeracao) {
    const r = await gerarFeedChatgpt("primeira-leitura");
    if (!r.ok) return new Response("Feed temporariamente indisponível.", { status: 503, headers: { ...PROTECAO, "Retry-After": "3600" } });
    [arquivo, situacao] = await Promise.all([lerArquivoFeedChatgpt(), lerSituacaoFeedChatgpt()]);
    if (!arquivo || !situacao?.ultimaGeracao) return new Response("Feed temporariamente indisponível.", { status: 503, headers: { ...PROTECAO, "Retry-After": "3600" } });
  }
  // ETag dos bytes servidos: não depende de a situação ter sido lida no mesmo instante do arquivo.
  const etiqueta = `"${createHash("sha256").update(arquivo).digest("hex")}"`;
  const cabecalhos = { ...PROTECAO, ETag: etiqueta, "Last-Modified": new Date(situacao.ultimaGeracao.geradoEm).toUTCString() };
  if (request.headers.get("if-none-match") === etiqueta) return new Response(null, { status: 304, headers: cabecalhos });
  return new Response(comCorpo ? new Uint8Array(arquivo) : null, {
    status: 200,
    headers: { ...cabecalhos, "Content-Type": "application/gzip", "Content-Length": String(arquivo.length) },
  });
}

export async function GET(request: Request) { return servir(request, true); }
export async function HEAD(request: Request) { return servir(request, false); }
