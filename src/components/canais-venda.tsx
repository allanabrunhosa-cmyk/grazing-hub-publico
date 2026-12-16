"use client";
import { Button } from "@/components/ui/button";
import { apresentacaoCanalVenda } from "@/lib/vendas/canais-apresentacao";

export function SelecaoCanalVenda({ canais, valor, alterar, disabled = false }: { canais: { id: string; nome: string }[]; valor: string | null; alterar: (id: string) => void; disabled?: boolean }) {
  return <div role="group" aria-label="Canal" className="flex flex-wrap gap-2">{canais.map(c => {
    const { conhecido, nome } = apresentacaoCanalVenda(c.nome);
    const token = conhecido ? `--ds-canal-${conhecido}` : null;
    const selecionado = valor === c.id;
    return <Button key={c.id} type="button" size="sm" variant={selecionado ? "default" : "outline"} disabled={disabled} aria-pressed={selecionado} title={c.nome} className={selecionado && conhecido === "gf" ? "dark:border-muted-foreground" : undefined} style={selecionado && token ? { backgroundColor: `var(${token})`, color: "var(--ds-canal-texto)" } : undefined} onClick={() => alterar(c.id)}>{conhecido === "gf" ? nome : c.nome}</Button>;
  })}</div>;
}
