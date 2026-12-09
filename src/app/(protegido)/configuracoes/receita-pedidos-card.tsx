"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { StatusAtivo } from "@/components/status-ativo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ConfiguracaoReceitaPedidos } from "@/lib/vendas/pedidos-receita-dominio";
import { salvarReceitaPedidosAction } from "./actions";

const moeda = (valor: string) => Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const receitas = (n: number) => n === 1 ? "1 receita pendente" : `${n} receitas pendentes`;

/** Mesmo contrato de edição explícita de ConfigurarEstoqueGestor: nada muda antes de Salvar. */
export function ReceitaPedidosCard({ configuracao }: { configuracao: ConfiguracaoReceitaPedidos }) {
  const router = useRouter();
  const campoCancelar = useId();
  const [aberto, setAberto] = useState(false);
  const [confirmado, setConfirmado] = useState(configuracao);
  const [edicao, setEdicao] = useState({ valor: configuracao.gerarReceita, cancelar: false });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const trava = useRef(false);
  const tentativa = useRef<string | null>(null);
  if (configuracao.versao > confirmado.versao) setConfirmado(configuracao);
  const { pendentes, preservadas } = confirmado;
  const cancelar = !edicao.valor && edicao.cancelar && pendentes.quantidade > 0;
  const mudou = edicao.valor !== confirmado.gerarReceita || cancelar;

  async function salvar() {
    if (trava.current || !confirmado.podeAlterar || !mudou) return;
    trava.current = true;
    setSalvando(true);
    setErro("");
    try {
      const chave = tentativa.current ??= crypto.randomUUID();
      const resultado = await salvarReceitaPedidosAction(edicao.valor, cancelar, confirmado.versao, chave);
      if ("erro" in resultado) { setErro(resultado.erro ?? "Não foi possível confirmar a configuração. Atualize a página antes de tentar novamente."); return; }
      setConfirmado(atual => ({ ...atual, gerarReceita: resultado.gerarReceita, versao: resultado.versao,
        pendentes: resultado.canceladas ? { quantidade: 0, total: "0.00" } : atual.pendentes }));
      setAberto(false);
      toast.success(resultado.canceladas ? `Configuração salva. ${receitas(resultado.canceladas).replace("pendente", "cancelada")} (${moeda(resultado.totalCancelado)}).` : "Configuração salva.");
      router.refresh();
    } catch {
      setErro("Não foi possível confirmar a configuração. Atualize a página para conferir o valor salvo antes de tentar novamente.");
    } finally {
      trava.current = false;
      setSalvando(false);
    }
  }

  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2"><Wallet className="size-4" aria-hidden="true" />Receita dos pedidos</CardTitle>
      <CardDescription>Define se um pedido confirmado vira receita no financeiro.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <p className="text-sm">{confirmado.gerarReceita
        ? "Ligado: cada pedido confirmado gera a receita a receber em Movimentações, DRE e Fluxo de Caixa."
        : "Desligado: pedidos confirmados não geram receita. Lance a receita manualmente em Movimentações."}</p>
      {!confirmado.podeAlterar && <p className="text-sm text-muted-foreground">Somente o Administrador pode alterar esta opção.</p>}
      {confirmado.podeAlterar && <Dialog open={aberto} alterado={mudou} protegerAlteracoes={!salvando} disablePointerDismissal={salvando} onOpenChange={(proximo, detalhes) => {
        if (trava.current) { detalhes.cancel(); return; }
        if (proximo) { setEdicao({ valor: confirmado.gerarReceita, cancelar: false }); setErro(""); tentativa.current = null; }
        setAberto(proximo);
      }}>
        <DialogTrigger render={<Button type="button" variant="outline" />}>Alterar</DialogTrigger>
        <DialogContent aria-busy={salvando || undefined} showCloseButton={!salvando} onKeyDownCapture={evento => {
          if (trava.current && evento.key === "Escape") { evento.preventDefault(); evento.stopPropagation(); }
        }}>
          <DialogTitle>Receita dos pedidos</DialogTitle>
          <DialogDescription>Escolha se pedidos confirmados geram receita no financeiro. A alteração só é aplicada ao salvar.</DialogDescription>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium">Pedidos geram receita</p>
              <StatusAtivo ativo={edicao.valor} nome="Pedidos geram receita" salvando={salvando}
                onChange={valor => { tentativa.current = null; setEdicao({ valor, cancelar: false }); setErro(""); }} />
            </div>
            <p className="text-sm text-muted-foreground">{edicao.valor
              ? "Ligado: pedidos confirmados a partir de agora geram receita. Os confirmados com a opção desligada continuam sem receita, para não somar em dobro com o que foi lançado manualmente."
              : "Desligado: pedidos confirmados a partir de agora não geram receita, recebimento, boleto, cartão ou crédito do cliente no HUB. Preparo, estoque, entrega, cancelamento e nota fiscal continuam iguais."}</p>
            {!edicao.valor && pendentes.quantidade > 0 && <div className="flex items-start gap-2">
              <Checkbox id={campoCancelar} className="mt-0.5" checked={edicao.cancelar} disabled={salvando}
                onCheckedChange={marcado => { tentativa.current = null; setEdicao(atual => ({ ...atual, cancelar: marcado === true })); setErro(""); }} />
              <label htmlFor={campoCancelar} className="text-sm">Cancelar também {receitas(pendentes.quantidade)} de pedidos já confirmados ({moeda(pendentes.total)}). Receitas já recebidas não mudam. O cancelamento não é desfeito ao religar.</label>
            </div>}
            {!edicao.valor && preservadas > 0 && <p className="text-sm text-muted-foreground">{receitas(preservadas)} com cartão capturado ou boleto emitido {preservadas === 1 ? "continua" : "continuam"} no financeiro; trate no próprio pedido.</p>}
            {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={salvando} />}>Cancelar</DialogClose>
            <Button type="button" className="min-w-24" disabled={salvando || !mudou} onClick={() => void salvar()}>
              {salvando && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}{salvando ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </CardContent>
  </Card>;
}
