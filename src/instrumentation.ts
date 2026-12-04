/**
 * Chamado uma vez quando o servidor do Next inicia. Só agenda; não pode atrasar a partida.
 * O import fica dentro do `if` (padrão do guia de instrumentation do Next 16) para o pacote
 * edge descartar o código que usa módulos do Node.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { iniciarAgendaFeedChatgpt } = await import("./lib/feeds/chatgpt/geracao");
    iniciarAgendaFeedChatgpt();
  }
}
