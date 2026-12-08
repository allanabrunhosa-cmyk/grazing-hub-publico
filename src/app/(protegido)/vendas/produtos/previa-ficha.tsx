"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { gerarFichaProduto, gerarFichaConfiguracao } from "@/lib/vendas/ficha";
import type { ProdutoEntrada } from "@/lib/vendas/dominio";
import type { DadosProdutos } from "@/lib/vendas/consultas";
import { ajustarFichaA4, ajustarPreviaFicha } from "@/lib/vendas/ficha-a4";

export function PreviaFichaProduto({ produto, dados, fechar, configuracao }: { produto: ProdutoEntrada; dados: DadosProdutos; fechar: () => void; configuracao?: { escolhas: Record<string, number> } }) {
  const [erro, setErro] = useState("");
  const botaoImprimir = useRef<HTMLButtonElement>(null);
  const quadro = useRef<HTMLIFrameElement>(null);
  const html = configuracao ? gerarFichaConfiguracao(produto, dados, configuracao.escolhas) : gerarFichaProduto(produto, dados);
  const ajustar = useCallback(() => { const documento = quadro.current?.contentDocument; if (documento) { ajustarPreviaFicha(documento); ajustarFichaA4(documento); } }, []);
  useEffect(() => { window.addEventListener("resize", ajustar); return () => window.removeEventListener("resize", ajustar); }, [ajustar]);
  // Imprime a própria prévia: o navegador abre direto o diálogo de impressão, sem janela intermediária.
  function imprimir() {
    const janela = quadro.current?.contentWindow;
    if (!janela) { setErro("Aguarde a ficha carregar para imprimir."); return; }
    setErro(""); ajustar(); janela.print();
  }
  return <Dialog open protegerAlteracoes={false} onOpenChange={aberto => { if (!aberto) fechar(); }}><DialogContent className="sm:max-w-5xl" initialFocus={botaoImprimir}><DialogHeader><DialogTitle>Ficha técnica · {produto.codigo ? `${produto.codigo} · ` : ""}{produto.nome}</DialogTitle><DialogDescription>{configuracao ? "Configuração de exemplo: somente as escolhas selecionadas. Não é ordem de produção." : "Ficha-mestre: ingredientes, porções e informações de montagem. Nenhum estoque é movimentado."}</DialogDescription></DialogHeader><iframe ref={quadro} title={`Ficha técnica de ${produto.nome}`} srcDoc={html} sandbox="allow-same-origin allow-modals" onLoad={ajustar} className="h-[60vh] w-full rounded-xl border bg-white" /><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Uma folha A4 paisagem, com foto e texto em tamanho fixo. Imprimir abre direto a impressão; para PDF, escolha Salvar como PDF no destino.</p><Button ref={botaoImprimir} onClick={imprimir}><Printer className="size-4" />Imprimir</Button></div>{erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}</DialogContent></Dialog>;
}
