// Ação fictícia da prévia: nenhuma gravação, credencial ou banco.
export async function salvarReceitaPedidosAction(gerarReceita: boolean, cancelarPendentes: boolean, versao: number) {
  await new Promise(resolver => setTimeout(resolver, 600));
  if (new URLSearchParams(location.search).get("erro")) return { erro: "A configuração foi alterada em outra tela. Reabra antes de salvar." };
  return { ok: true as const, gerarReceita, versao: versao + 1, canceladas: cancelarPendentes ? 2 : 0, totalCancelado: cancelarPendentes ? "436.00" : "0.00" };
}
