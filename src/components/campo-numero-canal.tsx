"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apresentacaoCanalVenda } from "@/lib/vendas/canais-apresentacao";
import { edicaoNumeroCanal, formatoNumeroCanal } from "@/lib/vendas/numero-canal";

/** Número do pedido no canal escolhido. Canais sem numeração própria não mostram o campo. */
export function CampoNumeroCanal({ canal, valor, alterar, disabled = false }: { canal: string | null | undefined; valor: string; alterar: (valor: string) => void; disabled?: boolean }) {
  const id = useId(), formato = formatoNumeroCanal(canal);
  if (!formato) return null;
  return <div className="max-w-60 space-y-2">
    <Label htmlFor={id}>Número do pedido</Label>
    <Input id={id} aria-label="Número do pedido" aria-describedby={`${id}-ajuda`} value={valor} disabled={disabled} autoComplete="off" autoCapitalize="characters" spellCheck={false}
      placeholder={formato.exemplo} maxLength={formato.tamanho} pattern={formato.padrao.source} title={formato.descricao}
      {...(formato.letraInicial ? {} : { inputMode: "numeric" as const, restricao: "digitos" as const })}
      onChange={e => { const novo = edicaoNumeroCanal(e.target.value, formato); if (novo !== null) alterar(novo); }} />
    <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">{apresentacaoCanalVenda(canal).nome}: {formato.descricao}.</p>
  </div>;
}
