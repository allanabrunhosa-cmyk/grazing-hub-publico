type Valor = number | string | { toString(): string } | null | undefined;

/**
 * Custo unitário do insumo usado nas receitas e no CMV dos produtos: o último preço
 * registrado (entrada com valor ou alteração do custo no cadastro). Sem último preço,
 * vale o custo do cadastro. O custo médio contábil do estoque não é alterado por isto.
 */
export function custoReceitaInsumo(insumo: { custoUltimo?: Valor; custoMedio: Valor }): number {
  const ultimo = Number(insumo.custoUltimo ?? 0);
  if (Number.isFinite(ultimo) && ultimo > 0) return ultimo;
  const medio = Number(insumo.custoMedio ?? 0);
  return Number.isFinite(medio) ? medio : 0;
}
