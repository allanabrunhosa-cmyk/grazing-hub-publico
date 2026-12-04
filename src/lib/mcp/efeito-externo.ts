import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { bancoPrincipal, prisma } from "@/lib/prisma";
import { comContextoExecucao } from "@/lib/contexto-execucao";
import { ErroPermissao } from "@/lib/permissoes/servidor";
import { permitirEfeitoPendenteMcp } from "./efeito-pendente";
import { EXECUTORES_NOTAS, type DesfechoEfeito } from "./notas-efeitos";
import { EXECUTORES_RH } from "./rh-efeitos";
import { EXECUTORES_ATENDIMENTO } from "./atendimento-efeitos";

// Efeito externo de operação confirmada (SEFAZ e ações com transações próprias).
// 1) O adaptador, dentro da transação da operação, só valida e enfileira: prévia e
//    reconferência rodam em savepoint revertido e nunca enviam nada.
// 2) Depois do commit do EXECUTAR, a linha é reivindicada de forma atômica e o
//    efeito roda UMA vez. Nunca há reenvio automático: resultado desconhecido vira
//    INCERTO e pede conferência da nota antes de nova proposta.
export type SituacaoEfeito = { id: string; estado: "PENDENTE" | "EM_ANDAMENTO" | "CONCLUIDO" | "FALHOU" | "INCERTO"; mensagem: string } & Record<string, unknown>;
const EXECUTORES: Record<string, (d: Record<string, unknown>, c: { operacaoId: string }) => Promise<DesfechoEfeito>> = { ...EXECUTORES_NOTAS, ...EXECUTORES_RH, ...EXECUTORES_ATENDIMENTO };
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const INCERTO = "O resultado não pôde ser confirmado. Consulte o registro (por exemplo notas_detalhar ou a consulta do módulo) antes de tentar de novo; nada é reenviado automaticamente.";

/** Chamado pelo adaptador, dentro da transação da operação. */
export async function enfileirarEfeitoExterno(ferramenta: string, dados: Record<string, unknown>, a: { operacaoId: string; sessao: { userId: string }; acesso: { autorizacaoId: string } }): Promise<SituacaoEfeito> {
  if (!a.operacaoId || !EXECUTORES[ferramenta]) throw new Error("Efeito externo sem operação ou executor.");
  await prisma.mcpEfeitoExterno.create({ data: { operacaoId: a.operacaoId, ferramenta, usuarioId: a.sessao.userId, autorizacaoId: a.acesso.autorizacaoId, entrada: json(dados) } });
  return { id: a.operacaoId, estado: "PENDENTE", mensagem: "Enfileirado. O envio ocorre logo após a confirmação desta operação." };
}

function situacao(e: { operacaoId: string; estado: string; resultado: unknown; iniciadoEm: Date | null } | null, id: string): SituacaoEfeito {
  if (!e) return { id, estado: "INCERTO", mensagem: INCERTO };
  if (e.estado === "EXECUTANDO") return e.iniciadoEm && Date.now() - e.iniciadoEm.getTime() > 5 * 60_000 ? { id, estado: "INCERTO", mensagem: INCERTO }
    : { id, estado: "EM_ANDAMENTO", mensagem: "O envio está em andamento. Repita esta mesma chamada em instantes para ler o resultado." };
  const r = e.resultado && typeof e.resultado === "object" && !Array.isArray(e.resultado) ? e.resultado as Record<string, unknown> : {};
  return { ...r, id, estado: e.estado as SituacaoEfeito["estado"], mensagem: typeof r.mensagem === "string" ? r.mensagem : INCERTO };
}

/** Depois do commit. Devolve a situação e se esta chamada foi a que executou. */
export async function concluirEfeitoExterno(operacaoId: string): Promise<{ situacao: SituacaoEfeito; executou: boolean }> {
  const reivindicado = await bancoPrincipal.mcpEfeitoExterno.updateMany({ where: { operacaoId, estado: "PENDENTE" }, data: { estado: "EXECUTANDO", iniciadoEm: new Date() } });
  const efeito = await bancoPrincipal.mcpEfeitoExterno.findUnique({ where: { operacaoId } });
  if (reivindicado.count !== 1 || !efeito) return { situacao: situacao(efeito, operacaoId), executou: false };
  const gravar = async (estado: "CONCLUIDO" | "FALHOU" | "INCERTO", resultado: Record<string, unknown>) => {
    const final = await bancoPrincipal.mcpEfeitoExterno.update({ where: { operacaoId }, data: { estado, resultado: json(resultado), entrada: {} } });
    return { situacao: situacao(final, operacaoId), executou: true };
  };
  // A fila não conserva privilégios: conexão, sessão e consentimento são relidos.
  const [permitido, usuario] = await Promise.all([
    bancoPrincipal.$transaction(tx => permitirEfeitoPendenteMcp(tx, operacaoId, efeito.usuarioId)),
    bancoPrincipal.usuario.findUnique({ where: { id: efeito.usuarioId }, select: { sessaoVersao: true } }),
  ]);
  if (!permitido || !usuario) return gravar("FALHOU", { mensagem: "A conexão, a sessão ou o consentimento mudou antes do envio. Nada foi enviado." });
  try {
    const r = await comContextoExecucao({ usuarioId: efeito.usuarioId, sessaoVersao: usuario.sessaoVersao, autorizacaoId: efeito.autorizacaoId },
      () => EXECUTORES[efeito.ferramenta](efeito.entrada as Record<string, unknown>, { operacaoId }));
    return gravar(r.sucesso ? "CONCLUIDO" : "FALHOU", { ...(r.detalhes ?? {}), mensagem: r.mensagem });
  } catch (erro) {
    if (erro instanceof ErroPermissao) return gravar("FALHOU", { mensagem: "Ação não permitida pelas permissões atuais do HUB. Nada foi enviado." });
    return gravar("INCERTO", { mensagem: INCERTO });
  }
}
