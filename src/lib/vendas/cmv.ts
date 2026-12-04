import type { ProdutoEntrada } from "./dominio";
import { composicaoEfetiva, pendenciaReceita, type FonteReceita } from "./receita-produtos";

/**
 * Custo da composição fixa por unidade vendida. Escolhas variáveis são calculadas no simulador.
 * Informe `produtos` para somar os produtos prontos da receita; sem a lista, um produto que
 * dependa deles fica sem custo (nunca com custo parcial).
 */
export function custoComposicaoProduto(produto: Pick<ProdutoEntrada, "componentes"> & Partial<Pick<ProdutoEntrada, "id" | "produtosReceita">>, insumos: { id: string; unidade: string; custo: number | null; ativo: boolean }[], produtos?: (FonteReceita & { nome?: string })[]) {
  let componentes = produto.componentes;
  if (produto.produtosReceita?.length) {
    const fonte = { id: produto.id ?? "", componentes: produto.componentes, produtosReceita: produto.produtosReceita };
    if (!produtos || pendenciaReceita(fonte, produtos)) return null;
    componentes = composicaoEfetiva(fonte, produtos);
  }
  if (!componentes.length) return null;
  let total = 0;
  for (const componente of componentes) {
    const insumo = insumos.find(i => i.id === componente.insumoId);
    const quantidade = Number(componente.quantidade);
    if (!insumo?.ativo || insumo.unidade !== componente.unidade || insumo.custo == null || !Number.isFinite(quantidade) || quantidade <= 0) return null;
    total += insumo.custo * quantidade;
  }
  return Number.isFinite(total) ? total : null;
}

export function percentualCmv(custo: number | null, preco: string | number) {
  const venda = Number(preco);
  return custo == null || !Number.isFinite(venda) || venda <= 0 ? null : custo / venda * 100;
}
