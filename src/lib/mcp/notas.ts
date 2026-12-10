import "server-only";
import { prisma } from "@/lib/prisma";
import { consultarCorrecaoNota } from "@/lib/notas-fiscais/correcao-nota";
import { chaveCompra } from "@/lib/financeiro/cancelamento-compra";
import { obterItensNotaFiscalAction, sincronizarAction } from "@/app/(protegido)/notas-fiscais/actions";
import { prepararConciliacaoFornecedorAction } from "@/app/(protegido)/notas-fiscais/conciliar-fornecedor-actions";
import { sugerirEfeitoItem } from "@/lib/notas-fiscais/efeito-item";
import { ErroMcp } from "./politica";
import { enfileirarEfeitoExterno } from "./efeito-externo";
import type { AdaptadorMcp } from "./negocio";
import type { NomeEfeitoNotasMcp, NomeNotasMcp } from "./registro-notas";

type Ambiente = Parameters<AdaptadorMcp>[1];
const dia = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
function semRestricao(a: Ambiente) {
  if (a.acesso.restricoes.contas !== null || a.acesso.restricoes.lancamentos !== null) throw new ErroMcp("insufficient_scope", 403, "Notas fiscais não são compatíveis com restrições financeiras de registros.");
}
const recusar = (mensagem: string): never => { throw new ErroMcp("invalid_request", 422, mensagem); };
async function notaResumo(id: string) {
  const nota = await prisma.notaFiscalRecebida.findUnique({ where: { id }, select: { id: true, chaveAcesso: true, tipo: true, fornecedorNome: true, valorTotal: true, dataEmissao: true, ultimaManifestacao: true, tratamentoLocal: true, tratamentoLocalVersao: true } });
  if (!nota) throw new ErroMcp("invalid_request", 404, "Nota fiscal não encontrada.");
  return { ...nota, valorTotal: nota.valorTotal?.toFixed(2) ?? null, dataEmissao: dia(nota.dataEmissao) };
}
const temEfeitos = async (id: string) => await prisma.notaFiscalItem.count({ where: { notaFiscalId: id, OR: [{ movimentacaoEstoqueId: { not: null } }, { lancamentos: { some: {} } }] } }) > 0;

// Valida o que já é conhecido e enfileira. O envio real só ocorre após a aprovação.
const efeito = (nome: NomeEfeitoNotasMcp, conferir?: (d: Record<string, unknown>, nota: Awaited<ReturnType<typeof notaResumo>>) => Promise<void>): AdaptadorMcp => async (d, a) => {
  semRestricao(a);
  const nota = typeof d.notaFiscalId === "string" ? await notaResumo(d.notaFiscalId) : null;
  if (nota && conferir) await conferir(d, nota);
  return { efeito: await enfileirarEfeitoExterno(nome, d, a), ...(nota ? { nota } : {}) };
};

export const ADAPTADORES_NOTAS: Record<NomeNotasMcp, AdaptadorMcp> = {
  notas_detalhar: async (d, a) => {
    semRestricao(a);
    const id = d.id as string;
    const [estado, manifestacoes, cancelamento] = await Promise.all([
      consultarCorrecaoNota(prisma, id),
      prisma.manifestacaoNFe.findMany({ where: { notaFiscalId: id }, orderBy: { createdAt: "asc" }, take: 100 }),
      prisma.cancelamentoCompra.findUnique({ where: { chaveOrigem: chaveCompra({ tipo: "NOTA", id }) }, select: { id: true } }),
    ]);
    const nota = estado.nota;
    if (!nota) throw new ErroMcp("invalid_request", 404, "Nota fiscal não encontrada.");
    return {
      id: nota.id, chaveAcesso: nota.chaveAcesso, tipo: nota.tipo, xmlCompleto: !!nota.xml, fornecedorCnpj: nota.fornecedorCnpj, fornecedorNome: nota.fornecedorNome,
      valorTotal: nota.valorTotal?.toFixed(2) ?? null, dataEmissao: dia(nota.dataEmissao), naturezaOperacao: nota.naturezaOperacao, ultimaManifestacao: nota.ultimaManifestacao,
      manifestacoes: manifestacoes.map(m => ({ tipo: m.tipo, sucesso: m.sucesso, protocolo: m.protocolo, cStat: m.cStat, motivo: m.xMotivo, justificativa: m.justificativa, em: m.createdAt.toISOString() })),
      tratamentoLocal: nota.tratamentoLocal, dataDevolucao: dia(nota.dataDevolucao), motivoTratamentoLocal: nota.motivoTratamentoLocal, tratamentoLocalVersao: nota.tratamentoLocalVersao,
      compraCancelada: !!cancelamento, versaoCorrecao: estado.versao,
      itensPreparados: nota.itens.length > 0,
      itens: nota.itens.map(i => ({ id: i.id, numeroItem: i.numeroItem, codigoProdutoFornecedor: i.codigoProdutoFornecedor, descricao: i.descricaoProduto, ncm: i.ncm, cfop: i.cfop, unidade: i.unidadeComercial,
        quantidade: String(i.quantidadeComercial), valorTotal: i.valorTotalItem.toFixed(2), status: i.status, destino: i.destino, semCobranca: i.semCobranca,
        // Só sugestão pelo CFOP: COMPRA, SEM_COBRANCA (estoque a custo zero, sem despesa) ou SEM_EFEITO (acao IGNORAR).
        efeitoSugerido: sugerirEfeitoItem(i.cfop), insumoId: i.insumoId, insumoNome: i.insumo?.nome ?? null,
        categoriaFinanceiraId: i.categoriaFinanceiraId, quantidadeConciliada: i.quantidadeConciliada != null ? String(i.quantidadeConciliada) : null, valorTotalConciliado: i.valorTotalConciliado?.toFixed(2) ?? null,
        localId: i.movimentacaoEstoque?.localId ?? null, entrouNoEstoque: !!i.movimentacaoEstoqueId, lancamentos: i.lancamentos.length })),
      duplicatas: nota.duplicatas.map(p => ({ id: p.id, numero: p.numero, dataVencimento: dia(p.dataVencimento), valor: p.valor.toFixed(2), formaPagamento: p.formaPagamento, cartaoCreditoId: p.cartaoCreditoId, dataCompra: dia(p.dataCompra), parcelaCartao: p.parcelaCartao })),
      orientacao: !nota.xml ? "Sem XML completo: registre a ciência (notas_manifestar) e aguarde a SEFAZ liberar o XML, ou importe pela chave."
        : nota.itens.length === 0 ? "Use notas_preparar_itens para ler itens e parcelas do XML antes de aceitar." : "Itens e parcelas prontos para notas_aceitar ou notas_corrigir_aceita.",
    };
  },
  notas_fornecedor_previa: async (d, a) => { semRestricao(a); return prepararConciliacaoFornecedorAction(d.notaFiscalId as string, d.fornecedorId as string | null | undefined); },
  notas_preparar_itens: async (d, a) => { semRestricao(a); return obterItensNotaFiscalAction(d.notaFiscalId as string); },
  notas_buscar_sefaz: async (_, a) => { semRestricao(a); return sincronizarAction(); },
  notas_manifestar: efeito("notas_manifestar", async (d, nota) => {
    if (nota.tratamentoLocal) recusar("Reabra o tratamento local da nota antes de alterar sua manifestação.");
    if (d.tipo !== "CIENCIA_DA_OPERACAO" && !d.reversao && await temEfeitos(nota.id)) recusar("Esta nota já gerou estoque ou financeiro. Para recusá-la informe reversao.motivo (15 a 255 caracteres): a recusa reverte integralmente esses efeitos.");
  }),
  notas_aceitar: efeito("notas_aceitar", async (_, nota) => {
    if (nota.tratamentoLocal) recusar("Esta nota já possui um tratamento local concluído. Reabra o tratamento antes de aceitar como compra.");
    if (nota.ultimaManifestacao === "DESCONHECIMENTO_DA_OPERACAO" || nota.ultimaManifestacao === "OPERACAO_NAO_REALIZADA") recusar("Esta nota foi recusada. Não é possível reativar a compra pelo aceite.");
    if (nota.tipo !== "PROC_NFE") recusar("Aguarde o XML completo e prepare os itens antes de aceitar a nota.");
  }),
  notas_corrigir_aceita: efeito("notas_corrigir_aceita"),
  notas_tratar_outra_operacao: efeito("notas_tratar_outra_operacao", async (d, nota) => { if (d.versao !== nota.tratamentoLocalVersao) recusar("A nota mudou. Consulte notas_detalhar e use a revisão atual do tratamento local."); }),
  notas_conciliar_fornecedor: efeito("notas_conciliar_fornecedor"),
  notas_importar_chave: efeito("notas_importar_chave"),
};
