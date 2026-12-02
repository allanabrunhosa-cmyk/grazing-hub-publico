import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { bancoPrincipal } from "@/lib/prisma";
import { HOST_ATENDIMENTO } from "@/lib/hosts";

/** Rotas de leitura que o Atendimento aceita de uma consulta delegada (lista igual à do outro serviço). */
export const ROTAS_LEITURA_ATENDIMENTO = ["/conversas", "/historico", "/contatos", "/contato", "/pipeline", "/agenda", "/atividades", "/status", "/equipe"] as const;
export type RotaLeituraAtendimento = typeof ROTAS_LEITURA_ATENDIMENTO[number];
export const LIMITES_LEITURA_ATENDIMENTO = { validadeMs: 60_000, prazoMs: 8_000, respostaBytes: 480_000 } as const;

/** Falha da consulta ao Atendimento. `codigo` é o código fixo devolvido pelo serviço, nunca texto livre. */
export class ErroLeituraAtendimento extends Error {
  constructor(public status: number, public codigo: string, public permissao: string | null = null) { super(codigo); }
}
const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");
const codigoSeguro = (v: unknown) => typeof v === "string" && /^[A-Z0-9_]{1,80}$/.test(v) ? v : "ATENDIMENTO_FALHOU";

/**
 * Consulta o Atendimento em nome de um usuário do HUB, somente leitura.
 * Grava um token de vida curta (só o hash) fora da transação da chamada, para que o
 * Atendimento o enxergue pela view da integração, e o apaga ao terminar. O Atendimento
 * relê a identidade e as permissões do usuário no HUB antes de responder.
 */
export async function lerAtendimento(acesso: { usuarioId: string; autorizacaoId: string }, rota: RotaLeituraAtendimento, parametros: Record<string, string | number | undefined> = {}): Promise<unknown> {
  if (!ROTAS_LEITURA_ATENDIMENTO.includes(rota)) throw new ErroLeituraAtendimento(400, "ATENDIMENTO_ROTA_RECUSADA");
  const url = new URL(`https://${HOST_ATENDIMENTO}/api/atendimento/operacao${rota}`);
  for (const [k, v] of Object.entries(parametros)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const token = randomBytes(32).toString("base64url"), tokenHash = hash(token);
  await bancoPrincipal.atendimentoAcessoDelegado.create({ data: { tokenHash, usuarioId: acesso.usuarioId, autorizacaoId: acesso.autorizacaoId, expiraEm: new Date(Date.now() + LIMITES_LEITURA_ATENDIMENTO.validadeMs) } });
  try {
    let resposta: Response;
    try {
      resposta = await fetch(url, { method: "GET", headers: { authorization: `Bearer ${token}`, accept: "application/json" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(LIMITES_LEITURA_ATENDIMENTO.prazoMs) });
    } catch { throw new ErroLeituraAtendimento(503, "ATENDIMENTO_INDISPONIVEL"); }
    const texto = await resposta.text().catch(() => "");
    if (Buffer.byteLength(texto, "utf8") > LIMITES_LEITURA_ATENDIMENTO.respostaBytes) throw new ErroLeituraAtendimento(422, "ATENDIMENTO_RESPOSTA_GRANDE");
    let corpo: unknown = null;
    try { corpo = JSON.parse(texto); } catch { /* Resposta sem JSON é tratada abaixo como falha do serviço. */ }
    if (!resposta.ok) {
      const c = corpo && typeof corpo === "object" ? corpo as { erro?: unknown; permissao?: unknown } : {};
      throw new ErroLeituraAtendimento(resposta.status, codigoSeguro(c.erro), typeof c.permissao === "string" && /^[a-z.]{1,80}$/.test(c.permissao) ? c.permissao : null);
    }
    if (corpo === null || typeof corpo !== "object") throw new ErroLeituraAtendimento(502, "ATENDIMENTO_RESPOSTA_INVALIDA");
    return corpo;
  } finally {
    // Remove o token usado e sobras vencidas; falha de limpeza não altera a resposta,
    // porque a view da integração já ignora o que expirou.
    await bancoPrincipal.atendimentoAcessoDelegado.deleteMany({ where: { OR: [{ tokenHash }, { expiraEm: { lt: new Date() } }] } }).catch(() => undefined);
  }
}
