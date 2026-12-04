import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { Prisma as PrismaValores } from "@/generated/prisma/client";
import { lerPorcaoComposicao } from "@/lib/insumos/porcoes";
import { ErroCadastroVenda } from "./dominio";
import { alturaReceita, descendentesReceita, escalarComponente, PROFUNDIDADE_RECEITA, type ProdutoReceita } from "./receita-produtos";

type Banco = Prisma.TransactionClient;
type LinhaDerivada = { insumoId: string; unidade: string; quantidade: string; observacaoPorcao: string | null; porcao: unknown; exibirFicha: boolean; origemProdutoId: string };
export type ReceitaDerivadaAlterada = { produtoId: string; antes: LinhaDerivada[]; depois: LinhaDerivada[] };

/**
 * Pedidos, estoque, custo e fiscal leem `ComponenteProdutoVenda`. Por isso os ingredientes
 * que vêm de um produto da receita são gravados ali como linhas derivadas
 * (`origemProdutoId` preenchido) e regravados sempre que a origem muda.
 * Chamar dentro da transação de cadastros (trava `vendas-cadastros`).
 */
async function derivar(tx: Banco, produtoId: string): Promise<{ antes: LinhaDerivada[]; depois: LinhaDerivada[] } | null> {
  const [receita, atuais, diretos] = await Promise.all([
    tx.produtoReceitaVenda.findMany({ where: { produtoId }, orderBy: [{ ordem: "asc" }, { id: "asc" }], include: { componente: { select: { componentes: { orderBy: [{ ordem: "asc" }, { id: "asc" }] } } } } }),
    tx.componenteProdutoVenda.findMany({ where: { produtoId, origemProdutoId: { not: null } }, orderBy: [{ ordem: "asc" }, { id: "asc" }] }),
    tx.componenteProdutoVenda.count({ where: { produtoId, origemProdutoId: null } }),
  ]);
  const depois: LinhaDerivada[] = receita.flatMap(r => r.componente.componentes.map(c => {
    const quantidade = c.quantidade.toFixed();
    const e = escalarComponente({ insumoId: c.insumoId, unidade: c.unidade, quantidade, observacaoPorcao: c.observacaoPorcao, porcao: lerPorcaoComposicao(c.porcao, quantidade, c.unidade), exibirFicha: c.exibirFicha }, r.quantidade.toFixed());
    return { insumoId: e.insumoId, unidade: e.unidade, quantidade: e.quantidade, observacaoPorcao: e.observacaoPorcao ?? null, porcao: lerPorcaoComposicao(e.porcao, e.quantidade, e.unidade), exibirFicha: e.exibirFicha !== false, origemProdutoId: r.componenteId };
  }));
  const antes: LinhaDerivada[] = atuais.map(c => ({ insumoId: c.insumoId, unidade: c.unidade, quantidade: c.quantidade.toFixed(), observacaoPorcao: c.observacaoPorcao, porcao: lerPorcaoComposicao(c.porcao, c.quantidade.toFixed(), c.unidade), exibirFicha: c.exibirFicha, origemProdutoId: c.origemProdutoId! }));
  if (JSON.stringify(antes) === JSON.stringify(depois)) return null;
  await tx.componenteProdutoVenda.deleteMany({ where: { produtoId, origemProdutoId: { not: null } } });
  if (depois.length) await tx.componenteProdutoVenda.createMany({ data: depois.map((c, i) => ({ produtoId, insumoId: c.insumoId, unidade: c.unidade as Prisma.ComponenteProdutoVendaCreateManyInput["unidade"], quantidade: c.quantidade, observacaoPorcao: c.observacaoPorcao, porcao: c.porcao == null ? PrismaValores.DbNull : c.porcao as Prisma.InputJsonValue, exibirFicha: c.exibirFicha, origemProdutoId: c.origemProdutoId, ordem: diretos + i })) });
  return { antes, depois };
}

/**
 * Grava os produtos da receita de `produtoId`, deriva seus ingredientes e atualiza todo
 * produto que usa este em sua própria receita. Os ingredientes diretos já devem estar gravados.
 * Devolve os outros produtos cuja composição mudou, para auditoria e nova versão.
 */
export async function gravarProdutosReceita(tx: Banco, produtoId: string, receita: ProdutoReceita[], anteriores: string[]): Promise<ReceitaDerivadaAlterada[]> {
  const existentes = await tx.produtoReceitaVenda.findMany({ select: { produtoId: true, componenteId: true } });
  if (!receita.length && !existentes.some(a => a.produtoId === produtoId || a.componenteId === produtoId)) return [];
  const arestas = [...existentes.filter(a => a.produtoId !== produtoId), ...receita.map(r => ({ produtoId, componenteId: r.produtoId }))];
  if (receita.length) {
    const filhos = await tx.produtoVenda.findMany({ where: { id: { in: receita.map(r => r.produtoId) } }, select: { id: true, nome: true, ativo: true, tipo: true, grupos: { select: { minimo: true } }, _count: { select: { componentes: true, produtosReceita: true } } } });
    for (const r of receita) {
      if (r.produtoId === produtoId) throw new ErroCadastroVenda("Um produto não pode entrar na própria receita.");
      const filho = filhos.find(f => f.id === r.produtoId);
      if (!filho) throw new ErroCadastroVenda("Produto da receita não encontrado. Reabra o cadastro.");
      if (!filho.ativo && !anteriores.includes(filho.id)) throw new ErroCadastroVenda(`${filho.nome}: produto inativo não pode ser adicionado à receita.`);
      if (filho.tipo === "PERSONALIZADO" || filho.grupos.some(g => g.minimo > 0)) throw new ErroCadastroVenda(`${filho.nome}: produto com escolhas obrigatórias não tem receita fixa e não pode entrar em outra receita.`);
      if (!filho._count.componentes && !filho._count.produtosReceita) throw new ErroCadastroVenda(`${filho.nome}: cadastre a receita deste produto antes de usá-lo em outra.`);
    }
    if (descendentesReceita(receita.map(r => r.produtoId), arestas).has(produtoId)) throw new ErroCadastroVenda("A receita voltaria para o próprio produto: um dos produtos escolhidos já contém este.");
  }
  const memo = new Map<string, number>();
  if ([...new Set(arestas.map(a => a.produtoId))].some(id => alturaReceita(id, arestas, memo) > PROFUNDIDADE_RECEITA)) throw new ErroCadastroVenda(`A receita encadeia mais de ${PROFUNDIDADE_RECEITA} níveis de produto dentro de produto.`);

  await tx.produtoReceitaVenda.deleteMany({ where: { produtoId } });
  if (receita.length) await tx.produtoReceitaVenda.createMany({ data: receita.map((r, ordem) => ({ produtoId, componenteId: r.produtoId, quantidade: r.quantidade, ordem, posicao: r.posicao ?? null, exibirFicha: r.exibirFicha !== false })) });
  await derivar(tx, produtoId);

  // Quem usa este produto recebe a receita nova. Altura crescente garante que um
  // produto só é recalculado depois de todos os que ele contém.
  const ascendentes = new Set<string>(); const fila = [produtoId];
  while (fila.length) { const id = fila.pop()!; for (const a of arestas) if (a.componenteId === id && !ascendentes.has(a.produtoId)) { ascendentes.add(a.produtoId); fila.push(a.produtoId); } }
  const alterados: ReceitaDerivadaAlterada[] = [];
  for (const id of [...ascendentes].sort((a, b) => alturaReceita(a, arestas, memo) - alturaReceita(b, arestas, memo) || a.localeCompare(b))) {
    const mudanca = await derivar(tx, id);
    if (mudanca) alterados.push({ produtoId: id, ...mudanca });
  }
  return alterados;
}

/** Nomes dos produtos que usam `produtoId` em sua receita. */
export async function produtosQueUsamNaReceita(tx: Banco, produtoId: string) {
  return (await tx.produtoReceitaVenda.findMany({ where: { componenteId: produtoId }, select: { produto: { select: { nome: true } } }, orderBy: { produto: { nome: "asc" } } })).map(r => r.produto.nome);
}
