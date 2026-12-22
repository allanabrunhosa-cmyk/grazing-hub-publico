"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Fim da lista: aparecer na tela carrega o próximo pacote. O botão atende teclado e nova tentativa. */
export function CarregarMaisPedidos({ nome, carregando, erro, pausado, imediato = false, posicao, aoCarregar }: {
  nome: string; carregando: boolean; erro: boolean; pausado: boolean; imediato?: boolean; posicao: number; aoCarregar: () => void;
}) {
  const fim = useRef<HTMLDivElement>(null), carregar = useRef(aoCarregar);
  useEffect(() => { carregar.current = aoCarregar; });
  useEffect(() => {
    if (carregando || erro || pausado) return;
    if (imediato) { const espera = setTimeout(() => carregar.current(), 0); return () => clearTimeout(espera); }
    if (!fim.current || typeof IntersectionObserver === "undefined") return;
    // Recriado a cada pacote: se o fim continuar visível, o seguinte também é pedido.
    const observador = new IntersectionObserver(entradas => { if (entradas.some(e => e.isIntersecting)) carregar.current(); }, { rootMargin: "240px 0px" });
    observador.observe(fim.current);
    return () => observador.disconnect();
  }, [carregando, erro, pausado, imediato, posicao]);
  return <div ref={fim} className="gestor-carregar-mais">
    {carregando ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 aria-hidden className="size-4 animate-spin" />Carregando mais pedidos…</p> : <>
      {erro && <p role="alert" className="text-xs text-destructive">Não foi possível carregar mais pedidos.</p>}
      <Button type="button" variant="outline" size="sm" aria-label={`${erro ? "Tentar carregar novamente" : "Carregar mais pedidos"}: ${nome}`} onClick={aoCarregar}>{erro ? "Tentar novamente" : "Carregar mais"}</Button>
    </>}
  </div>;
}
