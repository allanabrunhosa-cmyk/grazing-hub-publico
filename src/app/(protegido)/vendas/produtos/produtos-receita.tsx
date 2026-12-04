"use client";
import { MultiselecaoCombobox } from "@/components/multiselecao-combobox";
import { InputComSufixo } from "@/components/ui/input-com-sufixo";
import { BotaoRemoverItem } from "@/components/remover-item";
import type { ProdutoEntrada } from "@/lib/vendas/dominio";
import type { DadosProdutos } from "@/lib/vendas/consultas";
import { custoComposicaoProduto } from "@/lib/vendas/cmv";
import { descendentesReceita, LIMITE_PRODUTOS_RECEITA } from "@/lib/vendas/receita-produtos";

type Receita = NonNullable<ProdutoEntrada["produtosReceita"]>;
const moeda = (valor: number | null) => valor == null ? "Pendente" : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Produtos prontos que fazem parte da receita (ex.: a Cesta de pães dentro da Grazing para 10).
 * Segue as linhas de `ComposicaoPicker`: nome, Qtd., Custo e remover; nada é gravado até Salvar.
 */
export function ProdutosReceita({ produtoId, receita, componentes, produtos, insumos, mudar }: {
  produtoId: string; receita: Receita; componentes: ProdutoEntrada["componentes"]; produtos: DadosProdutos["produtos"]; insumos: DadosProdutos["insumos"]; mudar: (receita: Receita) => void;
}) {
  const arestas = produtos.flatMap(p => (p.produtosReceita ?? []).map(r => ({ produtoId: p.id, componenteId: r.produtoId })));
  const selecionados = receita.map(r => r.produtoId);
  const candidatos = produtos.filter(p => selecionados.includes(p.id) || p.ativo && p.id !== produtoId && p.tipo !== "PERSONALIZADO" && !p.grupos.some(g => g.minimo > 0)
    && (p.componentes.length > 0 || (p.produtosReceita?.length ?? 0) > 0) && !(produtoId && descendentesReceita([p.id], arestas).has(produtoId)));
  const cheio = receita.length >= LIMITE_PRODUTOS_RECEITA;
  const custoDe = (r: Receita[number]) => { const p = produtos.find(p => p.id === r.produtoId); const unitario = p ? custoComposicaoProduto(p, insumos, produtos) : null; const quantidade = Number(r.quantidade); return unitario == null || !Number.isFinite(quantidade) || quantidade <= 0 ? null : unitario * quantidade; };
  return <div className="@container space-y-2">
    <h3 className="text-sm font-semibold">Produtos na receita</h3>
    <p className="text-xs text-muted-foreground">Use quando um produto pronto faz parte deste, como a cesta de pães que acompanha uma Grazing. Os ingredientes dele entram no custo e no consumo de estoque e acompanham o cadastro dele: ao mudar a receita de lá, esta se atualiza.</p>
    <MultiselecaoCombobox mostrarChips={false}
      opcoes={candidatos.filter(p => !cheio || selecionados.includes(p.id)).map(p => ({ id: p.id, nome: p.nome, descricao: p.ativo ? p.codigo ? `Código ${p.codigo}` : null : "Inativo" }))}
      selecionadosIds={selecionados}
      aoMudar={ids => mudar(ids.slice(0, LIMITE_PRODUTOS_RECEITA).map(id => receita.find(r => r.produtoId === id) ?? { produtoId: id, quantidade: "1" }))}
      placeholder="Adicionar produto pronto..." ariaLabel="Produtos na receita" vazio="Nenhum produto com receita fixa encontrado." />
    {receita.length > 0 && <div className="space-y-2">
      <div className="hidden gap-2 px-2 text-[10px] uppercase text-muted-foreground @xl:grid @xl:grid-cols-[minmax(8rem,1fr)_6rem_5rem_var(--ds-controle-altura)]"><span>Produto</span><span>Qtd.</span><span>Custo</span><span /></div>
      <div role="list" aria-label="Produtos na receita" className="space-y-1.5">{receita.map(r => {
        const p = produtos.find(p => p.id === r.produtoId); const nome = p?.nome ?? "Produto indisponível";
        return <div role="listitem" key={r.produtoId} className="grid items-start gap-2 rounded-md border bg-background px-2 py-2 text-sm @xl:grid-cols-[minmax(8rem,1fr)_6rem_5rem_var(--ds-controle-altura)]">
          <div className="flex min-h-[var(--ds-controle-altura)] min-w-0 flex-col justify-center" title={nome}><span className="line-clamp-2 font-medium">{nome}</span>{p && !p.ativo && <span className="text-xs text-muted-foreground">Inativo</span>}</div>
          <div className="min-w-0 space-y-1">
            <span className="block text-[10px] uppercase text-muted-foreground @xl:hidden">Qtd.</span>
            <InputComSufixo sufixo="un" min="0.001" max="999999.999" inputMode="decimal" restricao="decimal" casasDecimais={3} maxLength={10} required className="pl-2 pr-10 tabular-nums" value={r.quantidade.replace(".", ",")} aria-label={`Quantidade de ${nome}`}
              onChange={e => mudar(receita.map(i => i.produtoId === r.produtoId ? { ...i, quantidade: e.target.value.replace(",", ".") } : i))} />
          </div>
          <div className="min-w-0 space-y-1"><span className="block text-[10px] uppercase text-muted-foreground @xl:hidden">Custo</span><p className="flex min-h-[var(--ds-controle-altura)] items-center text-xs font-medium tabular-nums" aria-label={`Custo de ${nome}`}><span className="truncate" title={moeda(custoDe(r))}>{moeda(custoDe(r))}</span></p></div>
          <div className="flex min-h-[var(--ds-controle-altura)] items-center"><BotaoRemoverItem data-dialogo-altera nome={`Remover ${nome} da receita`} onClick={() => mudar(receita.filter(i => i.produtoId !== r.produtoId))} /></div>
        </div>;
      })}</div>
      <p className="text-right text-xs text-muted-foreground">Custo total da receita, com os ingredientes acima: <span className="font-medium text-foreground">{moeda(custoComposicaoProduto({ id: produtoId, componentes, produtosReceita: receita }, insumos, produtos))}</span></p>
    </div>}
    {cheio && <p role="status" className="text-xs text-muted-foreground">Limite de {LIMITE_PRODUTOS_RECEITA} produtos na receita atingido.</p>}
  </div>;
}
