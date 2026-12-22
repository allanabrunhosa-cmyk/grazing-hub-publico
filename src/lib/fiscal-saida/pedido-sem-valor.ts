/** Regra única do bloqueio de nota em pedido sem valor, usada no servidor e na tela. */
export const TITULO_BLOQUEIO_PEDIDO_SEM_VALOR = "Emissão bloqueada: pedido sem valor";
export const MOTIVO_BLOQUEIO_PEDIDO_SEM_VALOR = "O total deste pedido é R$ 0,00 (cortesia). Não é possível gerar nota fiscal de venda sem valor, por isso nenhuma nota é preparada nem enviada à SEFAZ. Se houve cobrança, corrija os valores do pedido e salve antes de emitir.";
export const MENSAGEM_BLOQUEIO_PEDIDO_SEM_VALOR = `${TITULO_BLOQUEIO_PEDIDO_SEM_VALOR}. ${MOTIVO_BLOQUEIO_PEDIDO_SEM_VALOR}`;

/** Aceita o texto da tela ou o Decimal do banco. Total ausente não é tratado como zero. */
export function pedidoSemValor(total: string | { toString(): string }) {
  const texto = total.toString().trim();
  return texto !== "" && Number(texto) === 0;
}
