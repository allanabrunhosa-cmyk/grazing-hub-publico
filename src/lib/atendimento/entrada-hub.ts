import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { bancoPrincipal } from "@/lib/prisma";
import { HOST_ATENDIMENTO } from "@/lib/hosts";

/** O passe só precisa sobreviver ao redirecionamento entre os dois endereços. */
export const VALIDADE_PASSE_ATENDIMENTO_MS = 60_000;

/**
 * Prepara a chegada ao Atendimento de quem já está autenticado no HUB. Grava um passe de
 * uso único e vida curta (só o hash) e devolve o endereço que o entrega. O Atendimento
 * confere o passe pela view da integração, relê identidade, permissões e versão da sessão
 * e abre a própria sessão. Os cookies continuam separados por endereço. Chamar somente
 * depois de conferir a sessão e a permissão no servidor.
 */
export async function criarPasseAtendimento(sessao: { userId: string; versao?: number }) {
  const passe = randomBytes(32).toString("base64url");
  const agora = Date.now();
  // Sobras vencidas não valem mais: a view da integração já as ignora.
  await bancoPrincipal.atendimentoEntradaHub.deleteMany({ where: { expiraEm: { lt: new Date(agora) } } }).catch(() => undefined);
  await bancoPrincipal.atendimentoEntradaHub.create({ data: {
    tokenHash: createHash("sha256").update(passe).digest("hex"), usuarioId: sessao.userId,
    sessaoVersao: sessao.versao ?? 0, expiraEm: new Date(agora + VALIDADE_PASSE_ATENDIMENTO_MS),
  } });
  const destino = new URL(`https://${HOST_ATENDIMENTO}/operacao/entrada-hub`);
  destino.searchParams.set("passe", passe);
  return destino;
}
