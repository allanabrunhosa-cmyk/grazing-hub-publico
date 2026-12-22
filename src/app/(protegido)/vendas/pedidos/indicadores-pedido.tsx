import { Building2, CircleCheck, CircleX, Gift } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SituacaoNotaPedido } from "@/lib/vendas/pedidos-indicadores-dominio";

/** Comprador com CNPJ. Pessoa física não recebe ícone. */
export function IconePessoaJuridica() {
  return <span role="img" aria-label="Pessoa jurídica" title="Pessoa jurídica" className="gestor-cliente-pj"><Building2 aria-hidden /></span>;
}

/** Primeira compra do cliente ou a posição deste pedido na sequência de compras. */
export function SeloRecorrencia({ ordem }: { ordem: number | null }) {
  if (!ordem) return null;
  const descricao = ordem === 1 ? "Cliente novo: primeiro pedido na loja" : `${ordem}º pedido do cliente na loja`;
  return <Badge variant="muted" role="img" aria-label={descricao} title={descricao} data-novo={ordem === 1 || undefined} className="gestor-recorrencia">{ordem === 1 ? "Novo" : `${ordem}º`}</Badge>;
}

/**
 * Nota de saída com valor fiscal. Sem nota autorizada ou cancelada, nada é exibido, salvo no
 * pedido sem valor: Cortesia ocupa o lugar da nota. Uma nota que já exista continua visível.
 */
export function SeloNotaFiscal({ situacao, cortesia = false, compacta = false }: { situacao: SituacaoNotaPedido | null; cortesia?: boolean; compacta?: boolean }) {
  if (!situacao && cortesia) {
    const descricao = "Cortesia: pedido sem valor, não gera nota fiscal";
    return <Badge variant="muted" role="img" aria-label={descricao} title={descricao} data-icon="inline-start"><Gift aria-hidden />Cortesia</Badge>;
  }
  if (!situacao) return null;
  const emitida = situacao === "EMITIDA", descricao = emitida ? "Nota fiscal emitida" : "Nota fiscal cancelada";
  return <Badge variant={emitida ? "success" : "destructive"} role="img" aria-label={descricao} title={descricao} data-icon="inline-start">{emitida ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}NF{!emitida && !compacta && <span className="gestor-nota-complemento">cancelada</span>}</Badge>;
}
