import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarAtividade } from "@/lib/atividades/registro";
import { acessoPermite, type Acao } from "@/lib/permissoes/catalogo";
import type { SessaoAtual } from "@/lib/session";
import { ErroRh } from "./datas";

export type ResultadoRh<T = object> = ({ ok: true } & T) | { erro: string };
export const sha256 = (conteudo: string | Uint8Array) => createHash("sha256").update(conteudo).digest("hex");
export const novoTokenPublico = () => randomBytes(32).toString("base64url");
export const TOKEN_PUBLICO = /^[A-Za-z0-9_-]{43}$/;

/** Limpa texto livre: sem caracteres de controle, aparado e limitado. Vazio vira null. */
export function textoLimpo(valor: unknown, limite: number): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (limpo.length > limite) throw new ErroRh(`Texto acima de ${limite} caracteres.`);
  return limpo || null;
}

/** Operações críticas releem a autorização dentro da transação. */
export async function exigirNaTransacao(tx: Prisma.TransactionClient, sessao: SessaoAtual, recurso: string, acao: Acao = "editar") {
  const usuario = await tx.usuario.findUnique({ where: { id: sessao.userId }, select: { ativo: true, excluidoEm: true, sessaoVersao: true, permissoesPersonalizadas: true, perfilAcesso: { select: { sistema: true, permissoes: true } } } });
  const admin = usuario?.perfilAcesso?.sistema === "ADMINISTRADOR";
  if (!usuario?.ativo || usuario.excluidoEm || usuario.sessaoVersao !== (sessao.versao ?? 0)) throw new ErroRh("Sessão encerrada. Entre novamente.");
  // Conexões delegadas (MCP) já chegam com o acesso intersectado na sessão; nunca ampliar aqui.
  const permitido = acessoPermite(sessao, recurso, acao) && acessoPermite({ admin, permissoes: (usuario.perfilAcesso?.permissoes ?? {}) as never, excecoes: usuario.permissoesPersonalizadas as never }, recurso, acao);
  if (!permitido) throw new ErroRh("Ação não permitida pelas permissões atuais do HUB.");
  return { admin: admin && sessao.admin };
}

type EventoRh = { recurso: string; acao: string; entidade: string; entidadeId?: string; resumo: string; categoria?: "OPERACIONAL" | "CRITICA"; antes?: unknown; depois?: unknown };
export function auditarRh(tx: Prisma.TransactionClient, sessao: SessaoAtual, evento: EventoRh) {
  return registrarAtividade(tx, { userId: sessao.userId, nome: sessao.nome }, { modulo: "rh", ...evento, resumo: evento.resumo.slice(0, 240) });
}

/** Converte falhas de domínio em mensagem para a tela; o resto segue como erro de servidor. */
export async function executarRh<T extends object>(operacao: () => Promise<T>): Promise<ResultadoRh<T>> {
  try { return { ok: true, ...(await operacao()) }; }
  catch (erro) {
    if (erro instanceof ErroRh) return { erro: erro.message };
    if (typeof erro === "object" && erro && "code" in erro && (erro as { code?: string }).code === "P2002") return { erro: "Registro duplicado. Recarregue e confira antes de tentar de novo." };
    throw erro;
  }
}

export async function configuracaoRh(cliente: Prisma.TransactionClient | typeof prisma = prisma) {
  return await cliente.rhConfiguracao.findUnique({ where: { id: "singleton" } })
    ?? { id: "singleton", exigirTituloEleitor: true, diasAnonimizar: 30, diasRetroativosAdmissao: 10, regraPrazoRescisao: { dias: 10, contagem: "CORRIDOS", diaSemExpediente: "MANTER" } as Prisma.JsonValue, aceitaAusenciaSelfie: true, aceitaAusenciaLocal: true, clinicaAso: null as string | null, emailContador: null as string | null, tetoDiariaCentavos: null as number | null, updatedAt: new Date(0) };
}

/** Limite persistente de requisições de um link público (janela de 10 minutos). */
export async function limitarPublico(tx: Prisma.TransactionClient, prefixo: string, token: string, maximo: number) {
  const chave = `${prefixo}:${sha256(token).slice(0, 32)}`, agora = new Date(), inicio = new Date(agora.getTime() - 600_000);
  const atual = await tx.limiteAutenticacao.findUnique({ where: { chave } });
  if (!atual || atual.inicioEm < inicio) { await tx.limiteAutenticacao.upsert({ where: { chave }, create: { chave, inicioEm: agora, ultimaEm: agora }, update: { tentativas: 1, inicioEm: agora, ultimaEm: agora } }); return; }
  if (atual.tentativas >= maximo) throw new ErroRh("Muitas tentativas em pouco tempo. Aguarde alguns minutos.");
  await tx.limiteAutenticacao.update({ where: { chave }, data: { tentativas: { increment: 1 }, ultimaEm: agora } });
}
