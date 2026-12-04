/** Ação simulada da prévia: responde depois de um intervalo, sem rede, arquivo ou banco. */
export async function gerarFeedChatgptAction(): Promise<{ ok: true; incluidos: number; excluidos: number } | { erro: string }> {
  await new Promise(r => setTimeout(r, 600));
  return new URLSearchParams(location.search).get("acao") === "erro"
    ? { erro: "O site recusou a leitura (HTTP 403). Falha exclusivamente simulada." }
    : { ok: true, incluidos: 12, excluidos: 2 };
}
