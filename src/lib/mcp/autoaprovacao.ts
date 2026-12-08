import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ehAutoaprovavel, MOTIVO_AUTOAPROVACAO } from "./autoaprovacao-lista";
import { ErroMcp } from "./politica";
import type { ContextoMcp } from "./servidor";

type Registro = { modelo: string; id: string };
const dinheiro = (v: unknown) => { try { return typeof v === "string" || typeof v === "number" || v instanceof Prisma.Decimal ? new Prisma.Decimal(v).abs() : null; } catch { return null; } };
const soma = (valores: (Prisma.Decimal | null)[]) => valores.reduce<Prisma.Decimal>((s, v) => v ? s.plus(v) : s, new Prisma.Decimal(0));
const textos = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : [];

/** Motivo da operação: o do próprio contrato da ação ou o informado junto da etapa. */
export function motivoDaOperacao(pedido: Record<string, unknown>, dados: Record<string, unknown>) {
  const texto = [dados.motivo, pedido.motivo].find((m): m is string => typeof m === "string" && m.trim().length > 0)?.replace(/[\u0000-\u001f\u007f]+/g, " ").trim() ?? "";
  return texto.length >= MOTIVO_AUTOAPROVACAO.minimo && texto.length <= MOTIVO_AUTOAPROVACAO.maximo ? texto : null;
}

/**
 * Valor da operação para o limite: o MAIOR entre os montantes que ela alcança (títulos
 * e transações referenciados, itens de fatura, registros que a prévia criaria e valores
 * informados). Sem montante identificável devolve null, e a operação pede revisão humana.
 */
export async function valorDaOperacao(nome: string, dados: Record<string, unknown>, registros: Registro[], criados: Record<string, string[]>) {
  const candidatos: Prisma.Decimal[] = [];
  const acrescentar = (v: Prisma.Decimal | null) => { if (v && v.isFinite() && v.greaterThan(0)) candidatos.push(v); };
  const ids = (modelo: string) => registros.filter(r => r.modelo === modelo).map(r => r.id);
  if (ids("lancamento").length) acrescentar(soma((await prisma.lancamentoFinanceiro.findMany({ where: { id: { in: ids("lancamento") } }, select: { valor: true } })).map(l => dinheiro(l.valor))));
  if (ids("extrato").length) acrescentar(soma((await prisma.transacaoExtrato.findMany({ where: { id: { in: ids("extrato") } }, select: { valor: true } })).map(t => dinheiro(t.valor))));
  const classificacao = dados.classificacao && typeof dados.classificacao === "object" ? dados.classificacao as Record<string, unknown> : {};
  const itens = [...textos(dados.itemId), ...textos(classificacao.ids)];
  if (itens.length) acrescentar(soma((await prisma.itemFaturaCartao.findMany({ where: { id: { in: itens } }, select: { valor: true } })).map(i => dinheiro(i.valor))));
  // Concluir despesas alcança a fatura inteira.
  if (nome === "faturas_concluir_despesas" && ids("fatura").length) acrescentar(soma((await prisma.faturaCartao.findMany({ where: { id: { in: ids("fatura") } }, select: { totalInformado: true } })).map(f => dinheiro(f.totalInformado))));
  for (const valores of Object.values(criados)) acrescentar(soma(valores.map(dinheiro)));
  acrescentar(dinheiro(dados.valor)); acrescentar(dinheiro(dados.total));
  return candidatos.length ? Prisma.Decimal.max(...candidatos) : null;
}

/** Fotografia mínima do estado, para o registro de antes e depois. Sem descrições nem nomes. */
export async function estadoDosRegistros(registros: Registro[], outrosIds: string[] = []) {
  const de = (modelo: string) => registros.filter(r => r.modelo === modelo).map(r => r.id);
  const lancamentoIds = [...new Set([...de("lancamento"), ...outrosIds])];
  const [lancamentos, transacoes, faturas] = await Promise.all([
    lancamentoIds.length ? prisma.lancamentoFinanceiro.findMany({ where: { id: { in: lancamentoIds } }, select: { id: true, tipo: true, status: true, valor: true, dataVencimento: true, dataPagamento: true, contaBancariaId: true, itemFaturaId: true, vinculoExtrato: { select: { transacaoId: true } } }, orderBy: { id: "asc" } }) : [],
    de("extrato").length ? prisma.transacaoExtrato.findMany({ where: { id: { in: de("extrato") } }, select: { id: true, valor: true, data: true, conciliadaEm: true, vinculos: { select: { lancamentoId: true }, orderBy: { lancamentoId: "asc" } } }, orderBy: { id: "asc" } }) : [],
    de("fatura").length ? prisma.faturaCartao.findMany({ where: { id: { in: de("fatura") } }, select: { id: true, estado: true, versao: true, totalInformado: true, canceladaEm: true, _count: { select: { itens: true } } }, orderBy: { id: "asc" } }) : [],
  ]);
  const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
  return {
    lancamentos: lancamentos.map(l => ({ id: l.id, tipo: l.tipo, status: l.status, valor: l.valor.toFixed(2), vencimento: dia(l.dataVencimento), pagamento: dia(l.dataPagamento), contaBancariaId: l.contaBancariaId, itemFaturaId: l.itemFaturaId, transacaoExtratoId: l.vinculoExtrato?.transacaoId ?? null })),
    lancamentosAusentes: de("lancamento").filter(id => !lancamentos.some(l => l.id === id)),
    transacoesExtrato: transacoes.map(t => ({ id: t.id, valor: t.valor.toFixed(2), data: dia(t.data), conciliada: !!t.conciliadaEm, lancamentoIds: t.vinculos.map(v => v.lancamentoId) })),
    faturas: faturas.map(f => ({ id: f.id, estado: f.estado, versao: f.versao, total: f.totalInformado.toFixed(2), cancelada: !!f.canceladaEm, itens: f._count.itens })),
  };
}

export type DecisaoAutoaprovacao = { executar: false; pendencia?: string } | { executar: true; valor: Prisma.Decimal; limite: Prisma.Decimal; motivo: string };
/** Decide se esta chamada executa sem revisão. Fora da lista ou com a opção desligada, nada muda. */
export async function decidirAutoaprovacao(nome: string, pedido: Record<string, unknown>, dados: Record<string, unknown>, acesso: ContextoMcp, registros: Registro[], criados: Record<string, string[]>): Promise<DecisaoAutoaprovacao> {
  if (!ehAutoaprovavel(nome) || !acesso.autoaprovacao.ativa) return { executar: false };
  const motivo = motivoDaOperacao(pedido, dados);
  if (!motivo) throw new ErroMcp("invalid_request", 400, `Motivo obrigatório: informe "motivo" (${MOTIVO_AUTOAPROVACAO.minimo} a ${MOTIVO_AUTOAPROVACAO.maximo} caracteres) junto de etapa e chave. Esta conexão executa esta ação sem revisão humana e registra o motivo.`);
  const limite = new Prisma.Decimal(acesso.autoaprovacao.limite);
  const valor = await valorDaOperacao(nome, dados, registros, criados);
  if (!valor) return { executar: false, pendencia: "O valor desta operação não pôde ser determinado; a revisão humana no HUB continua obrigatória." };
  if (valor.greaterThan(limite)) return { executar: false, pendencia: `Operação de R$ ${valor.toFixed(2)} acima do limite de R$ ${limite.toFixed(2)} por operação desta conexão; a revisão humana no HUB continua obrigatória.` };
  return { executar: true, valor, limite, motivo };
}
