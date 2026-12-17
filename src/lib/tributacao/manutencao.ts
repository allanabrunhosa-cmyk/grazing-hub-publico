import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { SessaoAtual } from "@/lib/session";
import { analisarImpactoFiscalNaTransacao, ativarVersaoFiscalNaTransacao, conferirAutorFiscal, consultarPainelFiscal, consultarVersoesFiscais, hashFiscal, salvarVersaoFiscalNaTransacao } from "./servico";
import { hojeFiscal, ErroEstruturaFiscal, textoFiscal } from "./validacao";
import { compararCadastroFiscal, valoresClassificacao, valoresRegra } from "./ficha";
import { versoesVigentes } from "./motor";
import { listarImpedimentosFicha, type OpcaoFicha } from "./impedimentos-ficha";
import { lerAjustesOpcoes, opcoesEfetivas } from "@/lib/vendas/dominio";
import type { ContextoEdicaoFiscal } from "./campos-simples";
import type { ClassificacaoFiscal, PainelFiscal, RegraFiscal, SalvarVersaoFiscalEntrada } from "./tipos";

export async function consultarFichaFiscal(produtoId: string, sessao: SessaoAtual) {
  textoFiscal(produtoId, "Produto", 100);
  const painel = await consultarPainelFiscal(sessao, { tabelas: false, evidenciasEntrada: false });
  const interno = produtoId.startsWith("INSUMO:");
  const insumo = interno ? await prisma.insumo.findUniqueOrThrow({ where: { id: produtoId.slice(7) }, select: { nome: true, unidade: true } }) : null;
  const produto = insumo ? { id: produtoId, nome: insumo.nome, unidade: insumo.unidade, fiscal: {}, grupoFiscalId: null } : await prisma.produtoVenda.findUniqueOrThrow({ where: { id: produtoId }, select: { id: true, nome: true, unidade: true, fiscal: true, grupoFiscalId: true } });
  const fichaPainel: PainelFiscal = { ...painel, versoes: painel.versoes.filter(v => v.tipo !== "TABELA"), entradas: [] };
  return { painel: fichaPainel, produto: { ...produto, fiscal: produto.fiscal as Record<string, string> }, dia: hojeFiscal() };
}

/** Prévia de leitura do que ainda impede a nota deste produto. Não grava nem transmite. */
export async function consultarImpedimentosFicha(produtoId: string, contexto: ContextoEdicaoFiscal, sessao: SessaoAtual): Promise<string[]> {
  textoFiscal(produtoId, "Produto", 100);
  if (!contexto || !["55", "65"].includes(contexto.modelo) || !/^[A-Z]{2}$/.test(contexto.ufDestino) || !["CONSUMIDOR_FINAL", "CONTRIBUINTE"].includes(contexto.destinatario)) throw new ErroEstruturaFiscal("Selecione uma operação fiscal válida.");
  if (produtoId.startsWith("INSUMO:")) return [];
  return prisma.$transaction(async tx => {
    await conferirAutorFiscal(tx, sessao);
    const produto = await tx.produtoVenda.findUniqueOrThrow({ where: { id: produtoId }, select: { id: true, nome: true, unidade: true, grupos: { where: { grupo: { ativo: true } }, select: { opcoesExcluidas: true, ajustesOpcoes: true, grupo: { select: { id: true, tipo: true, opcoes: { where: { ativo: true }, select: { id: true, nome: true, preco: true, usarPrecoPadrao: true, ativo: true, produtoId: true, produto: { select: { nome: true, unidade: true, preco: true, ativo: true } } } } } } } } } });
    const opcoes: OpcaoFicha[] = produto.grupos.flatMap(v => opcoesEfetivas(v.grupo.opcoes.map(o => ({ ...o, ativo: o.ativo && o.produto?.ativo !== false, preco: (o.usarPrecoPadrao ? o.produto?.preco ?? o.preco : o.preco).toString() })), { opcoesExcluidas: v.opcoesExcluidas, ajustesOpcoes: lerAjustesOpcoes(v.ajustesOpcoes) })
      .filter(o => o.ativo).map(o => ({ id: o.id, nome: o.produto?.nome ?? o.nome, preco: o.preco, produtoId: o.produtoId, unidade: o.produto?.unidade ?? "UN", grupoId: v.grupo.id, grupoTipo: v.grupo.tipo })));
    const catalogo = await tx.produtoVenda.findMany({ select: { id: true, nome: true, unidade: true } });
    return listarImpedimentosFicha(produto, opcoes, { ...contexto, data: hojeFiscal() }, await consultarVersoesFiscais(tx), catalogo);
  }, { timeout: 30000 });
}

/** Cada lote contém somente as versões que o usuário editou nesta tela. */
export async function salvarManutencaoFiscal(entradas: SalvarVersaoFiscalEntrada[], sessao: SessaoAtual) {
  if (!Array.isArray(entradas) || !entradas.length || entradas.length > 20) throw new ErroEstruturaFiscal("Selecione de uma a vinte alterações fiscais.");
  if (entradas.some(e => typeof e?.justificativa !== "string" || e.justificativa.trim().length < 15)) throw new ErroEstruturaFiscal("Motivo da alteração: informe pelo menos 15 caracteres.");
  return prisma.$transaction(async tx => {
    await conferirAutorFiscal(tx, sessao, true);
    const ids: string[] = [];
    for (const e of entradas) ids.push((await salvarVersaoFiscalNaTransacao(tx, e, sessao)).id);
    return { ids };
  }, { timeout: 30000 });
}
async function revisar(tx: Prisma.TransactionClient, ids: string[], sessao: SessaoAtual) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 20 || new Set(ids).size !== ids.length) throw new ErroEstruturaFiscal("Seleção de versões inválida.");
  await conferirAutorFiscal(tx, sessao, true);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('estrutura-fiscal'))`;
  const versoes = await tx.versaoEstruturaFiscal.findMany({ where: { id: { in: ids } }, orderBy: { id: "asc" } });
  if (versoes.length !== ids.length || versoes.some(v => v.status !== "RASCUNHO")) throw new ErroEstruturaFiscal("O rascunho mudou. Atualize a ficha e revise novamente.");
  if (new Set(versoes.map(v => `${v.tipo}:${v.chave}`)).size !== versoes.length) throw new ErroEstruturaFiscal("Selecione somente uma versão por configuração.");
  const impactos = [];
  for (const v of versoes) {
    const ultima = await tx.versaoEstruturaFiscal.findFirst({ where: { tipo: v.tipo, chave: v.chave }, orderBy: { versao: "desc" }, select: { id: true } });
    if (ultima?.id !== v.id) throw new ErroEstruturaFiscal("Existe rascunho mais recente. Atualize a ficha.");
    impactos.push({ id: v.id, ...(await analisarImpactoFiscalNaTransacao(tx, v.id, sessao)) });
  }
  return { hash: hashFiscal(impactos.map(i => ({ id: i.id, hash: i.hash }))), impactos };
}
export async function revisarManutencaoFiscal(ids: string[], sessao: SessaoAtual) {
  return prisma.$transaction(tx => revisar(tx, ids, sessao), { timeout: 30000 });
}
export async function aplicarManutencaoFiscal(ids: string[], hash: string, sessao: SessaoAtual) {
  return prisma.$transaction(async tx => {
    const revisao = await revisar(tx, ids, sessao);
    if (revisao.hash !== hash) throw new ErroEstruturaFiscal("Configuração ou catálogo mudou. Revise o impacto novamente nesta ficha.");
    for (const id of ids) {
      const impacto = await analisarImpactoFiscalNaTransacao(tx, id, sessao);
      await ativarVersaoFiscalNaTransacao(tx, id, impacto.hash, randomUUID(), sessao);
    }
    return { ids };
  }, { timeout: 30000 });
}

/** Simulação de conciliação. Sem UPDATE, migração automática ou escolha tributária. */
export async function simularConciliacaoFiscal(sessao: SessaoAtual) {
  return prisma.$transaction(async tx => {
    await conferirAutorFiscal(tx, sessao, true);
    const versoes = versoesVigentes(await consultarVersoesFiscais(tx), hojeFiscal());
    const produtos = await tx.produtoVenda.findMany({ select: { id: true, nome: true, grupoFiscalId: true, fiscal: true } });
    const grupos = await tx.grupoFiscalVenda.findMany({ select: { id: true, nome: true, codigo: true, ativo: true } });
    return produtos.map(p => {
      const c = versoes.find(v => v.tipo === "CLASSIFICACAO" && v.chave === p.id)?.dados as ClassificacaoFiscal | undefined;
      const regras = versoes.filter(v => v.tipo === "REGRA" && (v.dados as RegraFiscal).produtoId === p.id);
      return { id: p.id, nome: p.nome, grupoCadastro: grupos.find(g => g.id === p.grupoFiscalId)?.nome ?? null, grupoMotor: grupos.find(g => g.id === c?.grupoFiscalId)?.nome ?? c?.grupo ?? null,
        classificacaoAusente: !c, regras: regras.map(v => ({ id: v.id, chave: v.chave, contexto: `${(v.dados as RegraFiscal).ufDestino} · ${(v.dados as RegraFiscal).destinatario} · ${(v.dados as RegraFiscal).modelo ?? "55/65"}`, diferencas: compararCadastroFiscal(p.fiscal as Record<string, string>, valoresRegra(v.dados as RegraFiscal)) })),
        diferencas: compararCadastroFiscal(p.fiscal as Record<string, string>, valoresClassificacao(c)) };
    });
  }, { timeout: 30000 });
}
