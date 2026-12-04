import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { bancoPrincipal } from "@/lib/prisma";
import { HOST_ATENDIMENTO } from "@/lib/hosts";

/** Rotas de leitura que o Atendimento aceita de uma consulta delegada (lista igual à do outro serviço). */
export const ROTAS_LEITURA_ATENDIMENTO = ["/conversas", "/historico", "/contatos", "/contato", "/pipeline", "/agenda", "/atividades", "/status", "/equipe", "/modelos", "/mensagens/estado"] as const;
export type RotaLeituraAtendimento = typeof ROTAS_LEITURA_ATENDIMENTO[number];
/** Escritas que o Atendimento aceita de um pedido delegado (lista igual à do outro serviço). */
const ROTAS_ESCRITA_ATENDIMENTO: Record<string, "POST" | "PUT"> = { "/mensagens/envio": "POST", "/mensagens/tentar-novamente": "POST", "/contatos/criar": "POST", "/contatos/editar": "PUT", "/contatos/iniciar-conversa": "POST", "/pipeline": "POST", "/agenda": "PUT" };
const CONVERSA_ESCRITA_ATENDIMENTO = /^\/conversa\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/(acao|lembrete)$/;
export const LIMITES_LEITURA_ATENDIMENTO = { validadeMs: 60_000, prazoMs: 8_000, respostaBytes: 480_000 } as const;

/** Falha da consulta ao Atendimento. `codigo` é o código fixo devolvido pelo serviço, nunca texto livre. */
export class ErroLeituraAtendimento extends Error {
  constructor(public status: number, public codigo: string, public permissao: string | null = null) { super(codigo); }
}
/** O pedido de escrita saiu e a resposta não chegou ou não é confiável: o resultado é desconhecido. */
export class ErroEscritaAtendimentoIncerta extends Error {}
const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
const codigoSeguro = (v: unknown) => typeof v === "string" && /^[A-Z0-9_]{1,80}$/.test(v) ? v : "ATENDIMENTO_FALHOU";
type Acesso = { usuarioId: string; autorizacaoId: string };

/**
 * Chama o Atendimento em nome de um usuário do HUB. Grava um token de vida curta (só o
 * hash) fora da transação da chamada, para que o Atendimento o enxergue pela view da
 * integração, e o apaga ao terminar. O Atendimento relê a identidade e as permissões do
 * usuário no HUB antes de responder. Com `pedidoHash`, o token vale só para aquele pedido.
 */
async function chamar(acesso: Acesso, url: URL, metodo: "GET" | "POST" | "PUT", corpo: string | null, pedidoHash: string | null): Promise<{ status: number; ok: boolean; corpo: unknown }> {
  const token = randomBytes(32).toString("base64url"), tokenHash = hash(token);
  await bancoPrincipal.atendimentoAcessoDelegado.create({ data: { tokenHash, usuarioId: acesso.usuarioId, autorizacaoId: acesso.autorizacaoId, pedidoHash, expiraEm: new Date(Date.now() + LIMITES_LEITURA_ATENDIMENTO.validadeMs) } });
  try {
    let resposta: Response;
    try {
      resposta = await fetch(url, { method: metodo, headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(corpo === null ? {} : { "content-type": "application/json" }) }, ...(corpo === null ? {} : { body: corpo }), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(LIMITES_LEITURA_ATENDIMENTO.prazoMs) });
    } catch { if (corpo !== null) throw new ErroEscritaAtendimentoIncerta(); throw new ErroLeituraAtendimento(503, "ATENDIMENTO_INDISPONIVEL"); }
    const texto = await resposta.text().catch(() => "");
    if (Buffer.byteLength(texto, "utf8") > LIMITES_LEITURA_ATENDIMENTO.respostaBytes) { if (corpo !== null && resposta.ok) return { status: resposta.status, ok: true, corpo: {} }; throw new ErroLeituraAtendimento(422, "ATENDIMENTO_RESPOSTA_GRANDE"); }
    let lido: unknown = null;
    try { lido = JSON.parse(texto); } catch { /* Resposta sem JSON é tratada por quem chamou. */ }
    return { status: resposta.status, ok: resposta.ok, corpo: lido };
  } finally {
    // Remove o token usado e sobras vencidas; falha de limpeza não altera a resposta,
    // porque a view da integração já ignora o que expirou.
    await bancoPrincipal.atendimentoAcessoDelegado.deleteMany({ where: { OR: [{ tokenHash }, { expiraEm: { lt: new Date() } }] } }).catch(() => undefined);
  }
}
function recusa(status: number, corpo: unknown) {
  const c = corpo && typeof corpo === "object" ? corpo as { erro?: unknown; permissao?: unknown } : {};
  return new ErroLeituraAtendimento(status, codigoSeguro(c.erro), typeof c.permissao === "string" && /^[a-z.]{1,80}$/.test(c.permissao) ? c.permissao : null);
}

/** Consulta o Atendimento em nome de um usuário do HUB, somente leitura. */
export async function lerAtendimento(acesso: Acesso, rota: RotaLeituraAtendimento, parametros: Record<string, string | number | undefined> = {}): Promise<unknown> {
  if (!ROTAS_LEITURA_ATENDIMENTO.includes(rota)) throw new ErroLeituraAtendimento(400, "ATENDIMENTO_ROTA_RECUSADA");
  const url = new URL(`https://${HOST_ATENDIMENTO}/api/atendimento/operacao${rota}`);
  for (const [k, v] of Object.entries(parametros)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const r = await chamar(acesso, url, "GET", null, null);
  if (!r.ok) throw recusa(r.status, r.corpo);
  if (r.corpo === null || typeof r.corpo !== "object") throw new ErroLeituraAtendimento(502, "ATENDIMENTO_RESPOSTA_INVALIDA");
  return r.corpo;
}

/**
 * Executa UMA escrita no Atendimento em nome de um usuário do HUB. O token só vale para
 * este método, rota e corpo. Recusa do serviço (4xx ou ocupado) vira ErroLeituraAtendimento:
 * nada foi feito. Falha de rede, prazo ou erro interno vira ErroEscritaAtendimentoIncerta.
 */
export async function escreverAtendimento(acesso: Acesso, metodo: "POST" | "PUT", rota: string, dados: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (ROTAS_ESCRITA_ATENDIMENTO[rota] !== metodo && !(metodo === "POST" && CONVERSA_ESCRITA_ATENDIMENTO.test(rota))) throw new ErroLeituraAtendimento(400, "ATENDIMENTO_ROTA_RECUSADA");
  const corpo = JSON.stringify(dados);
  const pedidoHash = createHash("sha256").update(`${metodo}\n${rota}\n`).update(Buffer.from(corpo, "utf8")).digest("hex");
  const r = await chamar(acesso, new URL(`https://${HOST_ATENDIMENTO}/api/atendimento/operacao${rota}`), metodo, corpo, pedidoHash);
  if (r.ok) return r.corpo && typeof r.corpo === "object" && !Array.isArray(r.corpo) ? r.corpo as Record<string, unknown> : {};
  if (r.status >= 500 && r.status !== 503) throw new ErroEscritaAtendimentoIncerta();
  throw recusa(r.status, r.corpo);
}
