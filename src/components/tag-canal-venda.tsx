"use client";

import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";
import { apresentacaoCanalVenda, type CanalConhecido } from "@/lib/vendas/canais-apresentacao";

const CORES: Record<CanalConhecido, string> = {
  site: "bg-[var(--ds-canal-site)] text-[var(--ds-canal-texto)]",
  ifood: "bg-[var(--ds-canal-ifood)] text-[var(--ds-canal-texto)]",
  gf: "bg-[var(--ds-canal-gf)] text-[var(--ds-canal-texto)] dark:border-muted-foreground",
};

export type TagCanalVendaProps = Omit<ComponentProps<typeof Badge>, "children" | "variant"> & { canal: string | null | undefined };

/** Origem comercial em texto, com as mesmas cores da seleção de canal; a paleta não implica estado ou ação do pedido. */
export function TagCanalVenda({ canal, className, ...props }: TagCanalVendaProps) {
  const { nomeOriginal, conhecido, nome } = apresentacaoCanalVenda(canal);
  return <Badge variant="muted" data-canal={conhecido ?? "outro"} title={nomeOriginal} className={cn("max-w-[min(7rem,100%)] uppercase leading-none", conhecido && CORES[conhecido], className)} {...props}><span className="min-w-0 truncate leading-4">{nome}</span></Badge>;
}
