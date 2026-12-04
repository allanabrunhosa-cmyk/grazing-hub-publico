"use client";
import { useState } from "react";
import type { ComponenteRow, InsumoOption } from "../../insumos/types";
import { ComposicaoPicker } from "../../insumos/composicao-picker";
import type { ProdutoEntrada } from "@/lib/vendas/dominio";
import type { DadosProdutos } from "@/lib/vendas/consultas";
import type { UnidadeMedida } from "@/generated/prisma/client";
import { CASAS_DECIMAIS_PORCAO } from "@/lib/insumos/porcoes";
import { custoComposicaoProduto } from "@/lib/vendas/cmv";
import { descendentesReceita, LIMITE_PRODUTOS_RECEITA } from "@/lib/vendas/receita-produtos";

type Receita = NonNullable<ProdutoEntrada["produtosReceita"]>;
const PREFIXO_PRODUTO = "produto:";
const textoDecimal = (n: number) => n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 3 });

/**
 * Receita do produto em uma lista só. Com `receita`, produtos prontos (ex.: a Cesta de pães
 * dentro da Grazing para 10) entram como linhas da mesma lista, sob o subtítulo Produtos na
 * busca; a posição de cada um é gravada em `posicao`. Nada é salvo até Salvar.
 */
export function ComposicaoProduto({ componentes, insumos, mudar, podeCadastrarInsumo, configurarFicha = true, receita }: {
  componentes: ProdutoEntrada["componentes"]; insumos: DadosProdutos["insumos"];
  mudar: (componentes: ProdutoEntrada["componentes"]) => void; podeCadastrarInsumo: boolean; configurarFicha?: boolean;
  receita?: { produtoId: string; itens: Receita; produtos: DadosProdutos["produtos"]; mudar: (componentes: ProdutoEntrada["componentes"], receita: Receita) => void };
}) {
  const [recentes, setRecentes] = useState<ComponenteRow[]>([]);
  const candidatosInsumos: InsumoOption[] = insumos.filter(i => i.ativo).map(i => ({ ...i, tipo: i.tipo ?? "INSUMO", custoMedio: i.custo ?? undefined, custoUnitario: i.custo, grupo: receita ? i.tipo === "PRODUTO_INTERMEDIARIO" ? "Preparações" : "Insumos" : undefined }));
  const custoProduto = (id: string) => { const p = receita?.produtos.find(p => p.id === id); return p ? custoComposicaoProduto(p, insumos, receita!.produtos) : null; };
  const opcaoProduto = (p: DadosProdutos["produtos"][number]): InsumoOption => { const custo = custoProduto(p.id); return { id: PREFIXO_PRODUTO + p.id, nome: p.nome, tipo: "PRODUTO_INTERMEDIARIO", unidade: "UN", custoMedio: custo ?? undefined, custoUnitario: custo, grupo: "Produtos", produto: true, descricao: p.ativo ? p.codigo ? `Código ${p.codigo}` : null : "Inativo" }; };
  const candidatosProdutos = !receita ? [] : (() => {
    const arestas = receita.produtos.flatMap(p => (p.produtosReceita ?? []).map(r => ({ produtoId: p.id, componenteId: r.produtoId })));
    const escolhidos = receita.itens.map(r => r.produtoId), cheio = escolhidos.length >= LIMITE_PRODUTOS_RECEITA;
    return receita.produtos.filter(p => escolhidos.includes(p.id) || !cheio && p.ativo && p.id !== receita.produtoId && p.tipo !== "PERSONALIZADO" && !p.grupos.some(g => g.minimo > 0)
      && (p.componentes.length > 0 || (p.produtosReceita?.length ?? 0) > 0) && !(receita.produtoId && descendentesReceita([p.id], arestas).has(receita.produtoId))).map(opcaoProduto);
  })();
  const grupos = ["Insumos", "Preparações"];
  const candidatos = receita ? [...grupos.flatMap(g => candidatosInsumos.filter(i => i.grupo === g)), ...candidatosProdutos] : candidatosInsumos;

  const linhas: ComponenteRow[] = componentes.map(c => { const i = insumos.find(i => i.id === c.insumoId); const recente = recentes.find(i => i.componenteId === c.insumoId); return { componenteId: c.insumoId, nome: i?.nome ?? recente?.nome ?? "Ingrediente indisponível", especificacao: i?.especificacao ?? recente?.especificacao, tipo: i?.tipo ?? recente?.tipo ?? "INSUMO", unidade: c.unidade as UnidadeMedida, quantidade: Number(c.quantidade), custoUnitario: i?.custo ?? recente?.custoUnitario, observacaoPorcao: c.observacaoPorcao ?? null, porcao: c.porcao, exibirFicha: c.exibirFicha !== false }; });
  // Cada produto entra na posição gravada; sem posição (cadastros anteriores), ao final.
  for (const r of [...(receita?.itens ?? [])].sort((a, b) => (a.posicao ?? Infinity) - (b.posicao ?? Infinity))) {
    const p = receita!.produtos.find(p => p.id === r.produtoId);
    linhas.splice(Math.min(r.posicao ?? linhas.length, linhas.length), 0, { componenteId: PREFIXO_PRODUTO + r.produtoId, nome: p?.nome ?? "Produto indisponível", tipo: "PRODUTO_INTERMEDIARIO", unidade: "UN", quantidade: Number(r.quantidade), quantidadePorcao: r.quantidade, custoUnitario: custoProduto(r.produtoId), observacaoPorcao: null, exibirFicha: r.exibirFicha !== false, produto: true });
  }
  return <div className="@container"><ComposicaoPicker ordenar configurarFicha={configurarFicha} podeCadastrarInsumo={podeCadastrarInsumo} candidatos={candidatos} itens={linhas}
    onChange={itens => {
      setRecentes(itens.filter(i => !i.produto));
      const novos = itens.filter(i => !i.produto).map(i => {
        const anterior = componentes.find(c => c.insumoId === i.componenteId);
        return { insumoId: i.componenteId, unidade: i.unidade, quantidade: i.quantidadePorcao ?? (anterior && Number(anterior.quantidade) === i.quantidade ? anterior.quantidade : i.quantidade.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: CASAS_DECIMAIS_PORCAO })), observacaoPorcao: i.observacaoPorcao, porcao: i.porcao, exibirFicha: i.exibirFicha !== false };
      });
      if (!receita) return mudar(novos);
      receita.mudar(novos, itens.flatMap((i, posicao) => i.produto ? [{ produtoId: i.componenteId.slice(PREFIXO_PRODUTO.length), quantidade: i.quantidadePorcao ?? textoDecimal(i.quantidade), posicao, exibirFicha: i.exibirFicha !== false }] : []));
    }}
  /></div>;
}
