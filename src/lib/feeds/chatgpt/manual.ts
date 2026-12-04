import "server-only";
import { prisma } from "@/lib/prisma";
import { registrarAtividade } from "@/lib/atividades/registro";
import { gerarFeedChatgpt, type ResultadoGeracaoFeed } from "./geracao";

/**
 * Geração pedida por uma pessoa no HUB. O arquivo do feed não fica no banco; a atividade registra
 * quem pediu e o resultado comprovado (itens incluídos ou o motivo da falha).
 */
export async function gerarFeedChatgptManual(sessao: { userId: string; nome: string }): Promise<ResultadoGeracaoFeed> {
  const resultado = await gerarFeedChatgpt("manual", sessao.nome);
  const resumo = resultado.ok
    ? `Feed do ChatGPT gerado: ${resultado.geracao.incluidos} itens, ${resultado.geracao.excluidos.length} fora`
    : `Feed do ChatGPT não gerado: ${resultado.erro}`.slice(0, 300);
  try {
    await prisma.$transaction(tx => registrarAtividade(tx, { userId: sessao.userId, nome: sessao.nome }, {
      modulo: "integracoes", recurso: "vendas.produtos", acao: "gerar_feed_chatgpt", entidade: "FEED_CHATGPT",
      resumo, resultado: resultado.ok ? "SUCESSO" : "FALHA", origem: "INTERFACE",
      ...(resultado.ok ? { correlacaoId: `feed-chatgpt:${resultado.geracao.sha256}` } : {}),
    }));
  } catch {
    // O arquivo já foi trocado (ou mantido); a falha do registro não desfaz isso nem esconde o resultado.
    console.warn("Feed ChatGPT: não foi possível registrar a atividade da geração manual.");
  }
  return resultado;
}
