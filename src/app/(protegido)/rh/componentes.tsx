"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// Consumidor de referência: Vendas > Clientes (cabeçalho, busca, editor em diálogo) e o quadro
// de etapas de Pedidos (grade de colunas). O RH reutiliza os mesmos componentes, sem cores locais.
export { Campo, Texto, Vazio, Check, CabecalhoVendas as CabecalhoRh, EditorVenda as EditorRh } from "../vendas/componentes";

export type VarianteEtiqueta = "secondary" | "success" | "warning" | "destructive" | "outline" | "default";
export type CartaoQuadro = { id: string; href: string; titulo: string; subtitulo: string; linhas?: string[]; etiquetas?: { texto: string; variante: VarianteEtiqueta }[] };

const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toLocaleUpperCase("pt-BR")).join("");

/** Quadro por etapas: cada coluna é uma seção com título e contagem; os cartões levam ao detalhe. */
export function QuadroRh({ nome, colunas }: { nome: string; colunas: { id: string; titulo: string; cartoes: CartaoQuadro[] }[] }) {
  return <div role="group" aria-label={nome} className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-5">
    {colunas.map(coluna => <section key={coluna.id} aria-label={`${coluna.titulo}: ${coluna.cartoes.length}`} className="min-w-0 space-y-3 rounded-[var(--ds-cartao-raio)] border bg-muted/30 p-3">
      <h2 className="flex items-center justify-between gap-2 text-sm font-semibold"><span className="min-w-0 break-words">{coluna.titulo}</span><Badge variant="secondary">{coluna.cartoes.length}</Badge></h2>
      {coluna.cartoes.length === 0 ? <p className="py-6 text-center text-xs text-muted-foreground">Nenhum processo nesta etapa.</p> : <ul className="space-y-3">{coluna.cartoes.map(cartao => <li key={cartao.id}>
        <Link href={cartao.href} className="block rounded-[var(--ds-cartao-raio)] border bg-card p-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
          <div className="flex min-w-0 items-start gap-3">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{iniciais(cartao.titulo)}</span>
            <div className="min-w-0"><p className="break-words text-sm font-semibold">{cartao.titulo}</p><p className="break-words text-xs text-muted-foreground">{cartao.subtitulo}</p>{cartao.linhas?.map(linha => <p key={linha} className="text-xs text-muted-foreground">{linha}</p>)}</div>
          </div>
          {!!cartao.etiquetas?.length && <div className="mt-2 flex flex-wrap gap-1.5">{cartao.etiquetas.map(e => <Badge key={e.texto} variant={e.variante} className="whitespace-normal">{e.texto}</Badge>)}</div>}
        </Link>
      </li>)}</ul>}
    </section>)}
  </div>;
}

/** Bloco de detalhe: título e pares rótulo/valor na mesma grade. */
export function Bloco({ titulo, acoes, children }: { titulo: string; acoes?: ReactNode; children: ReactNode }) {
  return <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2"><CardTitle>{titulo}</CardTitle>{acoes}</CardHeader><CardContent className="min-w-0 space-y-3">{children}</CardContent></Card>;
}
export function Pares({ itens }: { itens: [string, ReactNode][] }) {
  return <dl className="grid min-w-0 grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">{itens.map(([rotulo, valor]) => <div key={rotulo} className="contents"><dt className="text-muted-foreground">{rotulo}</dt><dd className="min-w-0 break-words">{valor || "—"}</dd></div>)}</dl>;
}
export function Aviso({ children, tom = "aviso" }: { children: ReactNode; tom?: "aviso" | "erro" | "sucesso" }) {
  const classe = tom === "erro" ? "border-destructive bg-destructive/10 text-destructive" : tom === "sucesso" ? "border-success/40 bg-success-bg text-success" : "border-warning/40 bg-warning-bg text-warning";
  return <p role={tom === "erro" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${classe}`}>{children}</p>;
}
export const dataBr = (dia: string | null | undefined) => dia ? dia.slice(0, 10).split("-").reverse().join("/") : "";
export const moedaBr = (centavos: number | null | undefined) => centavos == null ? "" : (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
