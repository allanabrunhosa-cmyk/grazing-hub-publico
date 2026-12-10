import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { bancoPrincipal } from "@/lib/prisma";
import { registrarAutenticacao } from "@/lib/atividades/autenticacao";
import { createSessionToken } from "@/lib/session-token";

/** Endereços dedicados da própria aplicação que aceitam chegada pela sessão do HUB. */
export type DestinoEntradaHost = "etiquetas" | "pedidos";
/** O passe só precisa sobreviver ao redirecionamento entre os dois endereços. */
export const VALIDADE_PASSE_HOST_MS = 60_000;
const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");

/**
 * Prepara a chegada a um endereço dedicado de quem já está autenticado no HUB. Grava só o
 * hash de um passe aleatório, preso ao destino e à versão da sessão. Chamar somente depois
 * de conferir a sessão e a permissão no servidor.
 */
export async function criarPasseHost(sessao: { userId: string; versao?: number }, destino: DestinoEntradaHost) {
  const passe = randomBytes(32).toString("base64url");
  const agora = Date.now();
  await bancoPrincipal.entradaHostPasse.deleteMany({ where: { expiraEm: { lt: new Date(agora) } } }).catch(() => undefined);
  await bancoPrincipal.entradaHostPasse.create({ data: {
    tokenHash: hash(passe), usuarioId: sessao.userId, sessaoVersao: sessao.versao ?? 0, destino,
    expiraEm: new Date(agora + VALIDADE_PASSE_HOST_MS),
  } });
  return passe;
}

/**
 * Troca o passe pelo token de sessão do endereço de destino, uma única vez. A remoção
 * condicional decide a corrida: só quem apaga a linha vigente segue. A conta é relida com
 * as condições do login e a versão da sessão gravada com o passe precisa ser a atual, de
 * modo que uma sessão do HUB revogada no intervalo não abre o destino. Devolve null em
 * qualquer recusa, sem dizer o motivo. Se a mesma conta já tem sessão válida no destino
 * (`usuarioComSessao`), o passe é gasto e a sessão existente fica: nada a emitir nem auditar.
 */
export async function consumirPasseHost(passe: unknown, destino: DestinoEntradaHost, usuarioComSessao?: string): Promise<string | null> {
  if (typeof passe !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(passe)) return null;
  const tokenHash = hash(passe);
  const linha = await bancoPrincipal.entradaHostPasse.findUnique({ where: { tokenHash } });
  if (!linha) return null;
  const apagadas = await bancoPrincipal.entradaHostPasse.deleteMany({ where: { tokenHash, destino, expiraEm: { gt: new Date() } } });
  if (apagadas.count !== 1 || linha.usuarioId === usuarioComSessao) return null;
  const usuario = await bancoPrincipal.usuario.findUnique({ where: { id: linha.usuarioId }, select: {
    id: true, email: true, nome: true, admin: true, ativo: true, excluidoEm: true, senhaDefinida: true, sessaoVersao: true,
  } });
  if (!usuario || !usuario.ativo || usuario.excluidoEm || !usuario.senhaDefinida || usuario.sessaoVersao !== linha.sessaoVersao) return null;
  const token = await createSessionToken({
    userId: usuario.id, email: usuario.email, nome: usuario.nome, admin: usuario.admin, versao: usuario.sessaoVersao,
  });
  // Sem registro de auditoria não há sessão, como no login com senha.
  await registrarAutenticacao({ userId: usuario.id, nome: usuario.nome }, "LOGIN", "configuracoes.usuarios", true);
  return token;
}
