import { CircleDot, CirclePlus, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ROTULO_TIPO_COMPLEMENTO, type TipoComplemento } from "@/lib/vendas/tipos-complemento";

const ICONES = { COMPOSICAO: Layers, OPCAO: CircleDot, ADICIONAL: CirclePlus } as const;

export function IconeTipoComplemento({ tipo, className = "size-4" }: { tipo: TipoComplemento; className?: string }) {
  const Icone = ICONES[tipo];
  return <Icone aria-hidden="true" className={`shrink-0 ${className}`} />;
}

/** Mesmo selo da coluna Tipo de Insumos, com o ícone do tipo de complemento. */
export function TipoComplementoBadge({ tipo }: { tipo: TipoComplemento }) {
  return <Badge variant="secondary"><IconeTipoComplemento tipo={tipo} className="size-3.5" />{ROTULO_TIPO_COMPLEMENTO[tipo]}</Badge>;
}
