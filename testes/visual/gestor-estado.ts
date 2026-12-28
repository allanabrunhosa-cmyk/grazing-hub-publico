import { criarGestorFixture } from "./gestor-fixtures";

/** Estado exclusivamente sintético compartilhado pelos simuladores da prévia. */
const parametros = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
export const fixtureGestorVisual = criarGestorFixture({ referencia: parametros.has("referencia") });
if (parametros.has("muitos")) {
  const base = fixtureGestorVisual.resultado.pedidos;
  fixtureGestorVisual.resultado.pedidos = Array.from({ length: 180 }, (_, n) => { const p = base[n % base.length]; return { ...p, id: `pedido-ficticio-${n + 1}`, numero: 1400 - n, criadoEm: new Date(Date.parse(p.criadoEm) - n * 3600000).toISOString(), total: n % 7 === 0 ? "0" : p.total, situacaoNota: n % 7 === 0 ? null : p.situacaoNota, ...(n % 9 === 4 ? { status: "RASCUNHO", operacional: "PENDENTE", confirmadoEm: null, situacaoNota: null } : {}) }; });
}
if (parametros.has("ifood")) {
  fixtureGestorVisual.resultado.pedidos[0] = { ...fixtureGestorVisual.resultado.pedidos[0], origem: "IFOOD", status: "RECEBIDO_EXTERNO", operacional: "PENDENTE", confirmadoEm: null };
}
if (parametros.has("orcamento")) {
  fixtureGestorVisual.capacidades.cancelar = true;
  fixtureGestorVisual.resultado.pedidos[0] = { ...fixtureGestorVisual.resultado.pedidos[0], status: "RASCUNHO", operacional: "PENDENTE", confirmadoEm: null };
}
