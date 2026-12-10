import "server-only";
import { prisma } from "@/lib/prisma";
import { manifestarAction, obterResumoCancelamentoNotaAction } from "@/app/(protegido)/notas-fiscais/actions";
import { aceitarNotaAction } from "@/app/(protegido)/notas-fiscais/aceitar-nota";
import { editarNotaAceitaAction } from "@/app/(protegido)/notas-fiscais/editar-nota";
import { tratarOutraOperacaoNotaAction } from "@/app/(protegido)/notas-fiscais/tratamento-local-actions";
import { conciliarFornecedorNotaAction } from "@/app/(protegido)/notas-fiscais/conciliar-fornecedor-actions";
import { importarChaveAction } from "@/app/(protegido)/notas-fiscais/importar-chave";
import type { EntradaConciliacao } from "@/lib/notas-fiscais/validar-conciliacao";
import type { CampoFornecedor } from "@/lib/notas-fiscais/dados-fornecedor";
import type { NomeEfeitoNotasMcp } from "./registro-notas";

// Executores dos efeitos já aprovados. Rodam depois do commit da operação, com a
// identidade da conexão e SEM transação do MCP: são exatamente as ações da tela de
// Notas fiscais, com suas permissões, travas, transações e histórico fiscal.
export type DesfechoEfeito = { sucesso: boolean; mensagem: string; detalhes?: Record<string, unknown> };
type Dados = Record<string, unknown>;
const n = (v: unknown) => Number(v);

export function conciliacaoDaEntrada(d: Dados): EntradaConciliacao {
  const itens = (d.itens as Dados[]).map(i => i.acao === "IGNORAR" ? { notaFiscalItemId: i.notaFiscalItemId as string, acao: "IGNORAR" as const }
    : i.destino === "ESTOQUE" ? { notaFiscalItemId: i.notaFiscalItemId as string, acao: "CONCILIAR" as const, destino: "ESTOQUE" as const, insumoId: i.insumoId as string, quantidade: n(i.quantidade), ...(i.fatorConversao !== undefined ? { fatorConversao: n(i.fatorConversao) } : {}), valorTotal: n(i.valorTotal), modoCusto: i.modoCusto as "MEDIA" | "NOVO", ...(i.semCobranca === true ? { semCobranca: true } : {}) }
    : { notaFiscalItemId: i.notaFiscalItemId as string, acao: "CONCILIAR" as const, destino: "USO_E_CONSUMO" as const, categoriaFinanceiraId: i.categoriaFinanceiraId as string, valorTotal: n(i.valorTotal) });
  const duplicatas = (d.duplicatas as Dados[]).map(p => ({ ...(p.id ? { id: p.id as string } : {}), numero: p.numero as string, dataVencimento: p.dataVencimento as string, valor: n(p.valor),
    ...(p.formaPagamento ? { formaPagamento: p.formaPagamento as "BOLETO" | "PIX" | "CARTAO" } : {}), ...(p.cartaoCreditoId !== undefined ? { cartaoCreditoId: p.cartaoCreditoId as string | null } : {}),
    ...(p.dataCompra !== undefined ? { dataCompra: p.dataCompra as string | null } : {}), ...(p.parcelaCartao !== undefined ? { parcelaCartao: p.parcelaCartao as number } : {}) }));
  const desconto = d.distribuicaoDesconto as { modo: "NOTA" | "PROPORCIONAL" | "PERSONALIZADO"; itens: Dados[] } | undefined;
  return { notaFiscalId: d.notaFiscalId as string, localId: d.localId as string, ...(d.dataEntradaEstoque ? { dataEntradaEstoque: d.dataEntradaEstoque as string } : {}), itens, duplicatas,
    ...(desconto ? { distribuicaoDesconto: { modo: desconto.modo, itens: desconto.itens.map(i => ({ numeroItem: i.numeroItem as number, desconto: n(i.desconto) })) } } : {}) };
}
const ok = (r: { erro: string } | object, mensagem: string): DesfechoEfeito => "erro" in r ? { sucesso: false, mensagem: r.erro } : { sucesso: true, mensagem };

export const EXECUTORES_NOTAS: Record<NomeEfeitoNotasMcp, (d: Dados) => Promise<DesfechoEfeito>> = {
  notas_manifestar: async d => {
    const nota = await prisma.notaFiscalRecebida.findUnique({ where: { id: d.notaFiscalId as string }, select: { id: true, chaveAcesso: true } });
    if (!nota) return { sucesso: false, mensagem: "Nota fiscal não encontrada." };
    const reversao = d.reversao as { motivo: string } | undefined;
    let confirmacao: { token: string; motivo: string } | undefined;
    if (reversao) {
      const r = await obterResumoCancelamentoNotaAction(nota.id);
      if ("erro" in r) return { sucesso: false, mensagem: r.erro };
      if (r.resumo) confirmacao = { token: r.resumo.token, motivo: reversao.motivo };
    }
    const r = await manifestarAction(nota.chaveAcesso, d.tipo as "CIENCIA_DA_OPERACAO" | "DESCONHECIMENTO_DA_OPERACAO" | "OPERACAO_NAO_REALIZADA", d.justificativa as string | undefined, confirmacao);
    return { sucesso: r.sucesso, mensagem: r.mensagem, detalhes: { protocolo: r.protocolo ?? null, notaFiscalId: nota.id } };
  },
  notas_aceitar: async d => ok(await aceitarNotaAction(conciliacaoDaEntrada(d)), "Nota aceita: confirmação da operação registrada e conciliação concluída."),
  notas_corrigir_aceita: async d => ok(await editarNotaAceitaAction({ ...conciliacaoDaEntrada(d), versao: d.versao as string, motivo: d.motivo as string }), "Correção local da nota aplicada."),
  notas_tratar_outra_operacao: async d => {
    const r = await tratarOutraOperacaoNotaAction({ notaFiscalId: d.notaFiscalId as string, versao: d.versao as number, acao: d.acao as "DEVOLUCAO" | "IGNORAR" | "REABRIR", ...(d.dataDevolucao ? { dataDevolucao: d.dataDevolucao as string } : {}), motivo: d.motivo as string });
    return "erro" in r ? { sucesso: false, mensagem: r.erro } : { sucesso: true, mensagem: "Tratamento local da nota registrado.", detalhes: { versao: r.versao } };
  },
  notas_conciliar_fornecedor: async d => {
    const r = await conciliarFornecedorNotaAction({ notaId: d.notaFiscalId as string, fornecedorId: d.fornecedorId as string, versao: d.versao as string, campos: d.campos as CampoFornecedor[] });
    return "erro" in r ? { sucesso: false, mensagem: r.erro } : { sucesso: true, mensagem: "Emitente vinculado ao fornecedor.", detalhes: { fornecedorId: r.fornecedor.id } };
  },
  notas_importar_chave: async d => { const r = await importarChaveAction(d.chaveAcesso as string); return "erro" in r ? { sucesso: false, mensagem: r.erro } : { sucesso: true, mensagem: r.mensagem }; },
};
