import React from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/theme-provider";
import { ModalPedido } from "@/app/(protegido)/vendas/pedidos/modal-pedido";
import { ProvedorAcesso } from "@/components/layout/acesso-contexto";
import { DetalhePedido } from "@/app/(protegido)/vendas/pedidos/detalhe-pedido";
import { criarDetalheFixture, dadosDetalhe, capacidadesDetalhe } from "./pedido-detalhe-fixture";
import "@/app/globals.css";
// A identidade fica no body, como no RootLayout real, abaixo do tema no html.
document.body.dataset.identidade = "pedidos";
const parametros = new URLSearchParams(location.search);
const documentos = ["autorizada", "sem-xml", "pendente", "incerta", "cancelada"].includes(parametros.get("fiscal") ?? "") ? [{
  id: "documento-exclusivamente-sintetico", versaoPedido: 1, modeloDocumento: 65, status: parametros.get("fiscal") === "incerta" ? "PENDENTE_CONFERENCIA" : parametros.get("fiscal") === "cancelada" ? "CANCELADO" : "AUTORIZADO",
  ambiente: "PRODUCAO", provedor: "BRASIL_NFE", tentativas: 1, ultimoErro: parametros.get("fiscal") === "incerta" ? "Consulta não comprova um único resultado fiscal seguro; consulte a tentativa antes de reenviar." : parametros.get("fiscal") === "pendente" ? "SEFAZ retornou o código 155. Cancelamento não confirmado. Consulte o evento sem repetir a solicitação." : null,
  cancelamentoPendente: parametros.get("fiscal") === "pendente", cancelamentoSolicitado: parametros.get("fiscal") === "pendente",
  ...(parametros.get("fiscal") === "cancelada" ? { protocoloCancelamento: "000000000000001", eventos: [{ id: "evento-sintetico", tipo: "CANCELAR", createdAt: "2026-11-24T20:28:47.000Z" }] } : {}),
  referenciaProvedor: null, chaveFiscal: "0".repeat(44), numero: "101", serie: "1",
  protocolo: parametros.get("fiscal") === "incerta" ? null : "000000000000000", formatoImpressao: ["incerta", "sem-xml"].includes(parametros.get("fiscal") ?? "") ? null : "PDF" as const, xmlCancelamentoDisponivel: false, xmlDisponivel: !["incerta", "sem-xml"].includes(parametros.get("fiscal") ?? ""),
}] : [];
const pedido = criarDetalheFixture();
if (parametros.get("cobranca") === "completa") {
  const cobranca = { ...pedido.enderecoSnapshot!, tipo: "PF" as const, nomeCompleto: "Cliente Exemplo", documento: "00000000000", telefone: "+5519987654321" };
  Object.assign(pedido, { compradorSnapshot: { nome: "Cliente Exemplo", telefone: "+5519987654321" }, cobrancaSnapshot: { ...cobranca, enderecos: [cobranca], selecionado: 0 } });
}
if (parametros.get("fiscal") === "cortesia") Object.assign(pedido, { desconto: "300.00", total: "0.00" });
createRoot(document.getElementById("root")!).render(<ThemeProvider attribute="class" defaultTheme={parametros.get("tema") === "escuro" ? "dark" : "light"} enableSystem={false}><ProvedorAcesso acesso={{ admin: true, permissoes: {}, excecoes: {} }}><main className="painel-sistema"><h1 className="text-title">Prévia sintética de Pedidos</h1><p>Dados e ações fictícios para inspeção visual.</p></main><ModalPedido detalhe protegerAlteracoes titulo="Pedido #101" descricao="Prévia sintética. Confira os dados do pedido."><DetalhePedido pedido={pedido} dados={dadosDetalhe} capacidades={capacidadesDetalhe} preparar fiscal={{ editar: true, cancelar: true, documentos }} responsavel="Operador Exemplo" /></ModalPedido></ProvedorAcesso></ThemeProvider>);
