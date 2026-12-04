import type { ProdutoEntrada } from "./dominio";

/**
 * Produto pronto dentro da receita de outro produto (ex.: a Cesta de pães que
 * acompanha a Grazing para 10). A receita guarda só a referência e a quantidade;
 * os ingredientes vêm sempre do cadastro do produto referenciado.
 */
export type ProdutoReceita = { produtoId: string; quantidade: string; /** Índice na lista unificada de ingredientes; ausente = ao final. */ posicao?: number | null; exibirFicha?: boolean };
type Componente = ProdutoEntrada["componentes"][number];
export type ComponenteDerivado = Componente & { origemProdutoId: string };
export type FonteReceita = { id: string; componentes: Componente[]; produtosReceita?: ProdutoReceita[] };

export const LIMITE_PRODUTOS_RECEITA = 20;
/** Níveis de produto dentro de produto. Evita cadeias que ninguém consegue conferir. */
export const PROFUNDIDADE_RECEITA = 5;
export const QUANTIDADE_PRODUTO_RECEITA = /^\d{1,6}(\.\d{1,3})?$/;

function partes(s: string) { const [inteira, fracao = ""] = s.split("."); return { valor: BigInt(inteira + fracao), escala: fracao.length }; }
/** Multiplicação decimal exata, sem passar por ponto flutuante. */
export function multiplicarDecimal(a: string, b: string) {
  const x = partes(a), y = partes(b), escala = x.escala + y.escala;
  if (!escala) return String(x.valor * y.valor);
  const s = String(x.valor * y.valor).padStart(escala + 1, "0");
  return `${s.slice(0, -escala)}.${s.slice(-escala)}`.replace(/\.?0+$/, "") || "0";
}
const ehUm = (fator: string) => /^1(\.0+)?$/.test(fator);

export function escalarComponente(c: Componente, fator: string): Componente {
  if (ehUm(fator)) return c;
  return { ...c, quantidade: multiplicarDecimal(c.quantidade, fator),
    porcao: c.porcao ? { ...c.porcao, numeroPorcoes: multiplicarDecimal(c.porcao.numeroPorcoes, fator) } : c.porcao,
    observacaoPorcao: c.observacaoPorcao ? `${fator.replace(".", ",")} × (${c.observacaoPorcao})` : c.observacaoPorcao };
}

/** Ingredientes trazidos pelos produtos da receita, já multiplicados pela quantidade de cada um. */
export function componentesDerivados(produto: Pick<FonteReceita, "id" | "produtosReceita">, produtos: FonteReceita[], caminho: string[] = []): ComponenteDerivado[] {
  const saida: ComponenteDerivado[] = [];
  const percorrido = [...caminho, produto.id];
  for (const r of produto.produtosReceita ?? []) {
    const filho = produtos.find(p => p.id === r.produtoId);
    if (!filho || percorrido.includes(filho.id) || percorrido.length > PROFUNDIDADE_RECEITA) continue;
    for (const c of [...filho.componentes, ...componentesDerivados(filho, produtos, percorrido)]) saida.push({ ...escalarComponente(c, r.quantidade), origemProdutoId: filho.id });
  }
  return saida;
}

/** Ingredientes diretos seguidos dos derivados. O mesmo insumo pode aparecer mais de uma vez. */
export function composicaoEfetiva(produto: FonteReceita, produtos: FonteReceita[]): Componente[] {
  if (!produto.produtosReceita?.length) return produto.componentes;
  return [...produto.componentes, ...componentesDerivados(produto, produtos).map(c => { const { origemProdutoId, ...componente } = c; void origemProdutoId; return componente; })];
}

/** Motivo que impede calcular a receita completa, ou null quando todos os produtos resolvem. */
export function pendenciaReceita(produto: Pick<FonteReceita, "id" | "produtosReceita">, produtos: (FonteReceita & { nome?: string })[], caminho: string[] = []): string | null {
  const percorrido = [...caminho, produto.id];
  for (const r of produto.produtosReceita ?? []) {
    const filho = produtos.find(p => p.id === r.produtoId);
    if (!filho) return "Produto da receita não encontrado.";
    if (percorrido.includes(filho.id)) return `${filho.nome ?? "Produto"}: a receita volta para o próprio produto.`;
    if (percorrido.length > PROFUNDIDADE_RECEITA) return "Receita com produtos demais encadeados.";
    if (!filho.componentes.length && !filho.produtosReceita?.length) return `${filho.nome ?? "Produto"}: receita não cadastrada.`;
    const interna = pendenciaReceita(filho, produtos, percorrido);
    if (interna) return interna;
  }
  return null;
}

/** Todos os produtos alcançados a partir de `inicio` descendo pelas receitas. */
export function descendentesReceita(inicio: string[], arestas: { produtoId: string; componenteId: string }[]): Set<string> {
  const vistos = new Set<string>(); const fila = [...inicio];
  while (fila.length) { const id = fila.pop()!; if (vistos.has(id)) continue; vistos.add(id); for (const a of arestas) if (a.produtoId === id) fila.push(a.componenteId); }
  return vistos;
}

/** Maior cadeia de produtos abaixo de `id` (0 = só ingredientes). Pressupõe grafo sem ciclo. */
export function alturaReceita(id: string, arestas: { produtoId: string; componenteId: string }[], memo = new Map<string, number>(), guarda = new Set<string>()): number {
  const pronto = memo.get(id); if (pronto !== undefined) return pronto;
  if (guarda.has(id)) return Number.POSITIVE_INFINITY;
  guarda.add(id);
  const altura = Math.max(0, ...arestas.filter(a => a.produtoId === id).map(a => 1 + alturaReceita(a.componenteId, arestas, memo, guarda)));
  guarda.delete(id); memo.set(id, altura);
  return altura;
}
