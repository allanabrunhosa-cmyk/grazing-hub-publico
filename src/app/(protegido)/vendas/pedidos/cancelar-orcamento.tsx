"use client";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { aceitaMotivoCancelamento, LIMITE_MOTIVO_CANCELAMENTO } from "@/lib/vendas/cancelamento-pedido-dominio";
import { encerrarPedidoManualAction } from "./actions";

/** Cancela o orçamento antes da venda: não existe cobrança, baixa ou devolução para tratar. */
export function CancelarOrcamento({ id, versao, rotulo, alteracoesPendentes = false, fechar, aoCancelar }: {
  id: string; versao: number; rotulo: string; alteracoesPendentes?: boolean; fechar: () => void; aoCancelar: (versao: number) => void;
}) {
  const [motivo, setMotivo] = useState(""), [erro, setErro] = useState(""), [ocupado, iniciar] = useTransition();
  const trava = useRef(false), chaves = useRef<Record<string, string>>({});
  function confirmar() {
    if (trava.current || !motivo.trim()) return;
    trava.current = true; setErro("");
    // A mesma tentativa repete a chave; outro motivo ou outra versão é uma operação nova.
    const chave = chaves.current[JSON.stringify([versao, motivo])] ??= crypto.randomUUID();
    iniciar(async () => {
      try {
        const r = await encerrarPedidoManualAction(id, versao, "DECLINADO", motivo, "", chave);
        if ("erro" in r) setErro(r.erro); else aoCancelar(r.versao);
      } catch { setErro("Resultado não confirmado. Reabra o orçamento para conferir antes de repetir; o motivo foi mantido."); }
      finally { trava.current = false; }
    });
  }
  return <Dialog open protegerAlteracoes={!ocupado} onOpenChange={(aberto, detalhes) => { if (aberto) return; if (ocupado || trava.current) detalhes.cancel(); else fechar(); }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <DialogHeader><DialogTitle>Cancelar orçamento</DialogTitle><DialogDescription>{rotulo}</DialogDescription></DialogHeader>
      <fieldset disabled={ocupado} className="grid min-w-0 gap-3">
        <p className="text-sm">O orçamento sai da lista de abertos e fica em Declinados, com o histórico preservado. Nenhuma cobrança é gerada. Depois de cancelado, ele não volta a ser editado.</p>
        {alteracoesPendentes && <p className="text-sm">As alterações que você ainda não salvou serão descartadas.</p>}
        <Label className="grid gap-2">Motivo do cancelamento<Textarea required maxLength={LIMITE_MOTIVO_CANCELAMENTO} value={motivo} onChange={e => { if (aceitaMotivoCancelamento(e.target.value)) setMotivo(e.target.value); else e.target.value = motivo; }} onPaste={e => { const el = e.currentTarget, texto = e.clipboardData.getData("text"); if (!aceitaMotivoCancelamento(el.value.slice(0, el.selectionStart) + texto + el.value.slice(el.selectionEnd))) e.preventDefault(); }} /></Label>
        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        <GrupoAcoes nome="Confirmação do cancelamento" alinhamento="fim"><Button type="button" variant="saida" disabled={ocupado || !motivo.trim()} aria-busy={ocupado || undefined} onClick={confirmar}>{ocupado ? "Cancelando…" : "Confirmar cancelamento"}</Button></GrupoAcoes>
      </fieldset>
    </DialogContent>
  </Dialog>;
}
