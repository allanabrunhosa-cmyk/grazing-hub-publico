export type SituacaoNotaPedido = "EMITIDA" | "CANCELADA";

/** Somente documento de produção tem valor fiscal; nota autorizada prevalece sobre cancelamentos anteriores. */
export function situacaoNotaPedido(documentos: readonly { status: string; ambiente: string }[] | undefined): SituacaoNotaPedido | null {
  const produtivos = (documentos ?? []).filter(d => d.ambiente === "PRODUCAO");
  if (produtivos.some(d => d.status === "AUTORIZADO")) return "EMITIDA";
  return produtivos.some(d => d.status === "CANCELADO") ? "CANCELADA" : null;
}
