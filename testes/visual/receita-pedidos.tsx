import React from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "@/components/ui/sonner";
import { ReceitaPedidosCard } from "@/app/(protegido)/configuracoes/receita-pedidos-card";
import { PagamentoOperacionalPedido } from "@/app/(protegido)/vendas/pedidos/pagamento-operacional-pedido";
import "@/app/globals.css";

const parametros = new URLSearchParams(location.search);
const tema = parametros.get("tema") === "escuro" ? "dark" : "light";
document.documentElement.className = tema;
const base = { gerarReceita: parametros.get("estado") !== "desligado", versao: 0, podeAlterar: parametros.get("perfil") !== "restrito", pendentes: { quantidade: 2, total: "436.00" }, preservadas: parametros.get("preservadas") ? 1 : 0 };
const pedido = { modoFinanceiro: "HUB", formaPagamentoInformada: "PIX", pagamentoInformadoSnapshot: null, dataCompra: "2026-10-12", historicoFinanceiro: [{ tipo: "RECEITA_NAO_GERADA" }], financeiro: { saldo: "0.00", recebido: "0.00" } };
createRoot(document.getElementById("root")!).render(<main className="mx-auto max-w-4xl space-y-6 p-6">
  <h1 className="text-title">Receita dos pedidos · {tema === "dark" ? "escuro" : "claro"}</h1>
  <p className="text-sm text-muted-foreground">Dados sintéticos · Referência Em revisão · Sem gravação</p>
  <ReceitaPedidosCard configuracao={base} />
  <section className="space-y-2 rounded-2xl border bg-card p-4"><h2 className="font-semibold">Pagamento no pedido confirmado sem receita</h2><PagamentoOperacionalPedido pedido={pedido as never} /></section>
  <Toaster />
</main>);
