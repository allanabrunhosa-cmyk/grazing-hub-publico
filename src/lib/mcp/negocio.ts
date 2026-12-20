import "server-only";

import { prisma } from "@/lib/prisma";
import { getSession, type SessaoAtual } from "@/lib/session";
import { permissaoEfetiva } from "@/lib/permissoes/catalogo";
import * as cadastros from "@/lib/vendas/persistencia";
import * as pedidos from "@/lib/vendas/pedidos";
import { criarLancamentoAction, atualizarLancamentoAction } from "@/app/(protegido)/financeiro/lancamentos/actions";
import { baixarLancamento, estornarBaixaLancamento } from "@/lib/financeiro/baixarLancamento";
import { FUNCOES_NEGOCIO_MCP, type NomeNegocioMcp } from "./registro-negocio";
import { ClienteMcp, ConsultaMcp, ProdutoMcp } from "./contratos-negocio";
import { ErroMcp, registroPermitido } from "./politica";
import type { ContextoMcp } from "./servidor";
import { ADAPTADORES_SUPRIMENTOS } from "./suprimentos";
import { ADAPTADORES_FINANCEIRO_ACOES } from "./financeiro-acoes";
import { ADAPTADORES_PEDIDOS } from "./pedidos-acoes";
import { CondicaoFinanceiraMcp } from "./registro-pedidos";
import { ADAPTADORES_PRODUCAO } from "./producao";
import { AUTOAPROVAVEIS_PEDIDOS_SITE, ehAutoaprovavel, ehAutoaprovavelPedidoSite } from "./autoaprovacao-lista";
import { ESCOPO_DETALHES_FINANCEIROS } from "./detalhes-financeiros";
import { erroEspecificoMcp, MODULOS_COM_RECUSA_DETALHADA, recusaDeRegra } from "./erros-negocio";
import type { Prisma } from "@/generated/prisma/client";
import { ADAPTADORES_CADASTROS } from "./cadastros";
import { ADAPTADORES_CANAIS_FISCAL } from "./canais-fiscal";
import { ADAPTADORES_COMPLEMENTARES } from "./complementar";
import { ADAPTADORES_ATENDIMENTO } from "./atendimento";
import { ADAPTADORES_NOTAS } from "./notas";
import { ADAPTADORES_RH } from "./rh";
import { FUNCOES_FINANCEIRAS_MCP } from "./catalogo";
import { classificacaoComercial } from "@/lib/vendas/classificacao";

export type ReferenciaNegocio = { modelo: "cliente" | "produto" | "pedido" | "lancamento" | "conta"; id: string; hash: string };
type Ambiente = { sessao: SessaoAtual; acesso: ContextoMcp; chave: string; operacaoId: string };
export type AdaptadorMcp = (dados: Record<string, unknown>, ambiente: Ambiente) => Promise<unknown>;
const ver = (s: SessaoAtual, recurso: string) => s.admin || permissaoEfetiva(s.permissoes, s.excecoes, recurso, "visualizar");
const string = (d: Record<string, unknown>, k: string) => d[k] as string;
const numero = (d: Record<string, unknown>, k: string) => d[k] as number;
function formularioLancamento(d: Record<string, unknown>) {
  const f = new FormData();
  for (const campo of ["descricao", "tipo", "valor", "categoriaId", "fornecedorId", "formaPagamentoId", "observacoes", "frequencia"]) if (d[campo] != null) f.set(campo, String(d[campo]));
  if (Array.isArray(d.parcelasVencimento)) for (const vencimento of d.parcelasVencimento) f.append("parcelaVencimento", String(vencimento));
  f.set("dataCompetencia", string(d, "competencia")); f.set("dataVencimento", string(d, "vencimento"));
  return f;
}
/** Valor que financeiro_atualizar_lancamento e financeiro_excluir_lancamento exigem em "revisao". */
async function revisaoDoLancamento(id: string) {
  return (await prisma.lancamentoFinanceiro.findUnique({ where: { id }, select: { updatedAt: true } }))?.updatedAt.toISOString() ?? null;
}
function conferirResultado(r: unknown) {
  if (r && typeof r === "object" && (("erro" in r && r.erro) || ("error" in r && r.error))) throw new ErroMcp("invalid_request", 422, "A operação foi recusada pelas regras do HUB. Confira os dados e vínculos na tela correspondente.");
  return r;
}
async function conferirLancamento(d: Record<string, unknown>, a: ContextoMcp) {
  const id = string(d, "id") || string(d, "tituloId");
  const l = await prisma.lancamentoFinanceiro.findUnique({ where: { id } });
  // Conexão restrita não descobre se um identificador fora do seu alcance existe.
  if (!l && a.restricoes.contas === null && a.restricoes.lancamentos === null) throw new ErroMcp("nao_encontrado", 404, "Lançamento não encontrado. Confira o identificador.");
  if (!l || !registroPermitido(a.restricoes, l.id, l.contaBancariaId)) throw new ErroMcp("insufficient_scope", 403, "Registro não disponível para esta conexão.");
  if (d.contaId && a.restricoes.contas !== null && !a.restricoes.contas.includes(string(d, "contaId"))) throw new ErroMcp("insufficient_scope", 403, "Conta não disponível para esta conexão.");
  return l;
}
export const ADAPTADORES_MCP: Record<NomeNegocioMcp, AdaptadorMcp> = {
  ...ADAPTADORES_SUPRIMENTOS,
  ...ADAPTADORES_FINANCEIRO_ACOES,
  ...ADAPTADORES_PEDIDOS,
  ...ADAPTADORES_PRODUCAO,
  ...ADAPTADORES_CADASTROS,
  ...ADAPTADORES_CANAIS_FISCAL,
  ...ADAPTADORES_COMPLEMENTARES,
  ...ADAPTADORES_ATENDIMENTO,
  ...ADAPTADORES_NOTAS,
  ...ADAPTADORES_RH,
  conexao_contexto: async (_, { sessao, acesso }) => ({ usuario: { id: sessao.userId, nome: sessao.nome, perfil: sessao.perfilNome }, empresaId: acesso.lojaId, conexaoId: acesso.autorizacaoId,
    // `confirmacaoHumanaDispensada`: a etapa PREPARAR executa direto nesta conexão, até o limite e com motivo.
    autoaprovacaoFinanceiro: { ativa: acesso.autoaprovacao.ativa, limitePorOperacao: acesso.autoaprovacao.limite, motivoObrigatorio: true, acimaDoLimite: "Revisão humana no HUB" },
    // Só a confirmação de orçamento do canal Site com o número do site. Nota fiscal não é alcançada.
    autoaprovacaoPedidosSite: { ativa: acesso.autoaprovacao.pedidosSite, acoes: [...AUTOAPROVAVEIS_PEDIDOS_SITE], condicao: "Orçamento do canal Site com o número do pedido no site", foraDaCondicao: "Revisão humana no HUB", notaFiscal: "Emissão de nota fiscal sempre depende de permissão humana no HUB" },
    // Opção da conexão, não escopo consentido: acrescenta campos às consultas financeiras já liberadas.
    detalhesFinanceiros: { ativo: acesso.detalhesFinanceiros, escopo: ESCOPO_DETALHES_FINANCEIROS, consultas: ["financeiro_lancamentos", "financeiro_contas", "extrato_consultar", "faturas_consultar", "nfse_consultar"], omitidos: "CPF, dados bancários e dados de clientes pessoa física" },
    capacidades: [...FUNCOES_FINANCEIRAS_MCP.map(f=>({ ...f, modulo: "Financeiro", escrita: false, confirmacao: false })), ...FUNCOES_NEGOCIO_MCP].filter(f => acesso.escopos.includes(f.escopo)).map(f => ({ nome: f.nome, modulo: f.modulo, escrita: f.escrita, confirmacao: f.confirmacao, confirmacaoHumanaDispensada: f.escrita && (!f.confirmacao || (acesso.autoaprovacao.ativa && ehAutoaprovavel(f.nome)) || (acesso.autoaprovacao.pedidosSite && ehAutoaprovavelPedidoSite(f.nome))) })), escopos: acesso.detalhesFinanceiros ? [...acesso.escopos, ESCOPO_DETALHES_FINANCEIROS] : acesso.escopos }),
  clientes_consultar: async dados => {
    const d = ConsultaMcp.parse(dados);
    const where: Prisma.ClienteVendaWhereInput = { unificadoEmId: null, ...(d.id ? { id: d.id } : {}), ...(d.busca ? { nome: { contains: d.busca, mode: "insensitive" } } : {}), ...(d.ativo === undefined ? {} : { ativo: d.ativo }) };
    const [registros, total] = await Promise.all([prisma.clienteVenda.findMany({ where, take: d.tamanho, skip: (d.pagina - 1) * d.tamanho, orderBy: [{ nome: "asc" }, { id: "asc" }], select: { id: true, nome: true, tipo: true, versao: true, ativo: true } }), prisma.clienteVenda.count({ where })]);
    return { registros, total, pagina: d.pagina, tamanho: d.tamanho, limitacao: "Dados pessoais, documentos e endereços omitidos." };
  },
  clientes_criar: async (d, { sessao }) => ({ id: await cadastros.salvarCliente({ ...ClienteMcp.parse(d), id: "", versao: 0 }, sessao) }),
  clientes_atualizar: async (d, { sessao }) => { const atual = await prisma.clienteVenda.findUniqueOrThrow({ where: { id: string(d,"id") } }); return { id: await cadastros.salvarCliente({ ...atual, dataNascimento: atual.dataNascimento?.toISOString().slice(0,10) ?? null, ...d }, sessao) }; },
  clientes_inativar: async (d, { sessao }) => cadastros.alterarStatusCadastroVenda("CLIENTE", string(d, "id"), numero(d, "versao"), false, sessao),
  produtos_consultar: async dados => {
    const d = ConsultaMcp.parse(dados);
    const where: Prisma.ProdutoVendaWhereInput = { ...(d.id ? { id: d.id } : {}), ...(d.busca ? { nome: { contains: d.busca, mode: "insensitive" } } : {}), ...(d.ativo === undefined ? {} : { ativo: d.ativo }) };
    const [registros, total] = await Promise.all([prisma.produtoVenda.findMany({ where, take: d.tamanho, skip: (d.pagina - 1) * d.tamanho, orderBy: [{ nome: "asc" }, { id: "asc" }], select: { id: true, nome: true, versao: true, ativo: true, tipo: true, unidade: true, preco: true } }), prisma.produtoVenda.count({ where })]);
    return { registros, total, pagina: d.pagina, tamanho: d.tamanho, limitacao: "Custos, margens e dados fiscais omitidos." };
  },
  produtos_criar: async (d, { sessao }) => ({ id: await cadastros.salvarProduto({ ...ProdutoMcp.parse(d), id: "", versao: 0 }, sessao) }),
  produtos_atualizar: async (d, { sessao }) => {
    const atual = await prisma.produtoVenda.findUniqueOrThrow({ where: { id: string(d,"id") }, include: { categorias: true, grupos: true, componentes: { where: { origemProdutoId: null }, orderBy: { ordem: "asc" } }, produtosReceita: { orderBy: { ordem: "asc" } } } });
    // Fotografia interna somente para preservar campos omitidos. A decisão e os
    // cálculos continuam no serviço compartilhado, inclusive concorrência.
    const entrada = { ...Object.fromEntries(Object.entries(atual).filter(([k])=>k in ProdutoMcp.shape)), classificacoes: [classificacaoComercial(atual)], preco: atual.preco.toString(), categorias: atual.categorias.map(c=>c.categoriaId),
      grupos: atual.grupos.map(g=>({ grupoId:g.grupoId, usarPadrao:g.usarPadrao, minimo:g.minimo, maximo:g.maximo, opcoesExcluidas:g.opcoesExcluidas, ajustesOpcoes:g.ajustesOpcoes ?? [] })),
      componentes: atual.componentes.map(c=>({ insumoId:c.insumoId, quantidade:c.quantidade.toString(), unidade:c.unidade, observacaoPorcao:c.observacaoPorcao, porcao:c.porcao, exibirFicha:c.exibirFicha })),
      produtosReceita: atual.produtosReceita.map(r=>({ produtoId:r.componenteId, quantidade:r.quantidade.toFixed(), posicao:r.posicao, exibirFicha:r.exibirFicha })), ...d };
    return { id: await cadastros.salvarProduto(entrada, sessao) };
  },
  produtos_disponibilidade: async (d, { sessao }) => cadastros.alterarSituacaoProduto(string(d, "id"), numero(d, "versao"), d.ativo as boolean, sessao),
  produtos_preco: async (d, { sessao }) => cadastros.alterarPrecoProduto(string(d, "id"), numero(d, "versao"), string(d, "preco"), sessao),
  pedidos_consultar: async (d, { sessao }) => {
    if (d.id) {
      const [itens, historico] = await Promise.all([prisma.itemPedidoVenda.count({ where: { pedidoId: string(d, "id") } }), prisma.historicoPedidoVenda.count({ where: { pedidoId: string(d, "id") } })]);
      if (itens > 5000 || historico > 5000) throw new ErroMcp("volume_excedido", 422, "Pedido excede 5.000 itens ou eventos; consulte pela interface.");
      const p = await pedidos.obterPedido(string(d, "id"));
      // Nunca retornar o objeto integral: contém fotografias financeiras/pessoais.
      const campos = ["id", "numero", "numeroCanal", "versao", "status", "statusOperacional", "atendimento", "prazo", "previsaoData", "previsaoJanela", "fusoHorario", "observacoes", "total", "subtotal", "desconto", "frete", "entregueEm"];
      return { ...Object.fromEntries(campos.map(k => [k, p[k] ?? null])), itens: Array.isArray(p.itens) ? p.itens.map((i: Record<string, unknown>) => ({ id: i.id, produtoId: i.produtoId, quantidade: i.quantidade, unidade: i.unidadeSnapshot, observacoes: i.observacoes })) : [],
        historico: Array.isArray(p.historico) ? p.historico.map((h: Record<string, unknown>) => ({ id: h.id, tipo: h.tipo, createdAt: h.createdAt })) : [], financeiroDisponivel: ver(sessao, "financeiro.movimentacoes"), limitacao: "Consulte ferramentas financeiras consentidas para títulos; custos e dados pessoais omitidos." };
    }
    const r = await pedidos.listarPedidos({ busca: d.busca as string, pagina: d.pagina as number, de: d.de as string | undefined, ate: d.ate as string | undefined });
    return { pagina: r.pagina, paginas: r.paginas, quantidadeTotal: r.quantidadeTotal, pedidos: r.pedidos.map(p => ({ id: p.id, numero: p.numero, numeroCanal: p.numeroCanal, canal: p.canal, versao: p.versao, cliente: p.cliente, status: p.status, operacional: p.operacional, previsaoData: p.previsaoData, previsaoJanela: p.previsaoJanela, fusoHorario: p.fusoHorario, total: p.total })) };
  },
  pedidos_criar_rascunho: async (d, a) => pedidos.criarRascunhoPedido(d, a.chave, a.sessao, "HUB", 1),
  pedidos_salvar_rascunho: async (d, a) => pedidos.salvarRascunhoPedido(d.id, d.versao, d.pedido, a.chave, a.sessao),
  pedidos_confirmar: async (d, a) => pedidos.confirmarPedido(d.id, d.versao, a.chave, a.sessao, d.condicaoFinanceira ? CondicaoFinanceiraMcp.parse(d.condicaoFinanceira) : undefined),
  pedidos_revisar: async (d, a) => pedidos.revisarPedido(d.id, d.versao, d.pedido, a.chave, a.sessao),
  pedidos_cancelar: async (d, a) => pedidos.cancelarPedido(d.id, d.versao, d.motivo, a.chave, a.sessao),
  pedidos_registrar_entrega: async (d, a) => pedidos.registrarEntregaPedido(d.id, d.versao, a.chave, a.sessao),
  pedidos_registrar_recebimento: async (d, a) => { await conferirLancamento(d, a.acesso); return pedidos.registrarRecebimentoPedido(d.pedidoId, d.tituloId, d.valor, d.contaId, d.data, a.chave, a.sessao, d.categoriaTaxaId); },
  pedidos_ajustar_vencimento: async (d, a) => { await conferirLancamento(d, a.acesso); return pedidos.ajustarVencimentoPedido(d.pedidoId, d.tituloId, d.vencimento, a.chave, a.sessao); },
  financeiro_criar_lancamento: async (d, a) => {
    if (a.acesso.restricoes.contas !== null || a.acesso.restricoes.lancamentos !== null) throw new ErroMcp("insufficient_scope", 403, "Esta conexão possui restrições incompatíveis com criar títulos novos.");
    const r = conferirResultado(await criarLancamentoAction(null, formularioLancamento(d))) as { ids?: string[] };
    return { ...r, revisoes: await Promise.all((r.ids ?? []).map(async id => ({ id, revisao: await revisaoDoLancamento(id) }))) };
  },
  financeiro_atualizar_lancamento: async (d, a) => {
    const l = await conferirLancamento(d, a.acesso);
    if (l.updatedAt.toISOString() !== d.revisao) throw new ErroMcp("invalid_request", 409, "O lançamento mudou. Informe a \"revisao\" atual, devolvida por financeiro_lancamentos, financeiro_contas ou pela última escrita neste lançamento.");
    const r = conferirResultado(await atualizarLancamentoAction(l.id, formularioLancamento({descricao:l.descricao,tipo:l.tipo,valor:l.valor.toString(),categoriaId:l.categoriaId,competencia:l.dataCompetencia.toISOString().slice(0,10),vencimento:l.dataVencimento.toISOString().slice(0,10),fornecedorId:l.fornecedorId,formaPagamentoId:l.formaPagamentoId,observacoes:l.observacoes,...d})));
    return { ...(r && typeof r === "object" ? r : {}), id: l.id, revisao: await revisaoDoLancamento(l.id) };
  },
  financeiro_baixar_lancamento: async (d, a) => {
    await conferirLancamento(d, a.acesso);
    await baixarLancamento({ lancamentoId: string(d, "id"), contaBancariaId: string(d, "contaId"), dataPagamento: new Date(`${d.data}T12:00:00`) });
    return { id: d.id, estado: "BAIXADO", revisao: await revisaoDoLancamento(string(d, "id")), transferenciaBancariaExecutada: false };
  },
  financeiro_estornar_baixa: async (d, a) => {
    await conferirLancamento(d, a.acesso);
    await estornarBaixaLancamento({ lancamentoId: string(d, "id"), desconciliacao: { sessao: a.sessao, motivo: string(d, "motivo") } });
    return { id: d.id, estado: "PENDENTE", revisao: await revisaoDoLancamento(string(d, "id")), transferenciaBancariaExecutada: false };
  },
};

export async function identidadeNegocio() {
  const s = await getSession();
  if (!s) throw new ErroMcp("invalid_token", 401, "Identidade não disponível.");
  return s;
}
export async function executarAdaptadorMcp(nome: NomeNegocioMcp, d: Record<string, unknown>, a: Ambiente) {
  try {
    const r = await ADAPTADORES_MCP[nome](d, a);
    // No financeiro, a recusa da ação já é um texto fixo de regra: devolve o motivo real.
    const recusa = r && typeof r === "object" && "erro" in r && typeof r.erro === "string" && r.erro ? r.erro : null;
    if (recusa && MODULOS_COM_RECUSA_DETALHADA.has(FUNCOES_NEGOCIO_MCP.find(f => f.nome === nome)?.modulo ?? "")) throw recusaDeRegra(recusa);
    return conferirResultado(r);
  }
  catch (erro) { throw erroEspecificoMcp(erro) ?? erro; }
}
