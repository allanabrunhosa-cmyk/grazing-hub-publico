import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { SessaoAtual } from "@/lib/session";
import { digitos } from "./admissao-dominio";
import { auditarRh, configuracaoRh, exigirNaTransacao, textoLimpo } from "./comum";
import { colunaDataDeDia, diaDeColunaData, diaValido, falhar, hojeCivilRh } from "./datas";
import { fimDaJanela, podeEditarQuadro, reabrirQuadro, registrarPagamento, validarQuadro, type ItemQuadro, type StatusQuadro } from "./plantao-dominio";

// Plantão: cadastro de freelancers e quadro do dia. Janela, teto e trava de pago vêm de
// `plantao-dominio.ts` e são conferidos aqui, no servidor; o banco também protege quadro pago.
type Tx = Prisma.TransactionClient;
const brasil = (d: string) => d.split("-").reverse().join("/");
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type FreelancerRh = { id: string; nome: string; funcao: string; celular: string; chavePix: string; observacao: string; ativo: boolean };
export async function consultarFreelancers(): Promise<FreelancerRh[]> {
  const lista = await prisma.rhFreelancer.findMany({ orderBy: [{ ativo: "desc" }, { nome: "asc" }] });
  return lista.map(f => ({ id: f.id, nome: f.nome, funcao: f.funcao ?? "", celular: f.celular ?? "", chavePix: f.chavePix ?? "", observacao: f.observacao ?? "", ativo: f.ativo }));
}
export type EntradaFreelancer = { id?: string; nome: string; funcao: string; celular: string; chavePix: string; observacao: string; ativo: boolean };
export async function salvarFreelancer(sessao: SessaoAtual, e: EntradaFreelancer) {
  const nome = textoLimpo(e.nome, 120) ?? falhar("Informe o nome."), celular = digitos(e.celular);
  if (celular && ![10, 11].includes(celular.length)) falhar("Celular com DDD.");
  const dados = { nome, funcao: textoLimpo(e.funcao, 60), celular: celular || null, chavePix: textoLimpo(e.chavePix, 160), observacao: textoLimpo(e.observacao, 240), ativo: e.ativo !== false };
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.plantao", e.id ? "editar" : "adicionar");
    const salvo = e.id ? await tx.rhFreelancer.update({ where: { id: String(e.id) }, data: dados }) : await tx.rhFreelancer.create({ data: dados });
    await auditarRh(tx, sessao, { recurso: "rh.plantao", acao: e.id ? "FREELANCER_ATUALIZADO" : "FREELANCER_CRIADO", entidade: "RhFreelancer", entidadeId: salvo.id, resumo: `Freelancer ${salvo.nome}`, depois: { ativo: salvo.ativo } });
    return { id: salvo.id };
  });
}

export type QuadroDoDia = {
  data: string; hoje: string; id: string | null; versao: number; status: StatusQuadro; totalCentavos: number; pagoCentavos: number; editavel: boolean; motivoTrava: string; fechaEm: string; tetoCentavos: number | null;
  confirmadoEm: string | null; reabertura: { em: string; motivo: string } | null;
  itens: (ItemQuadro & { nome: string; chavePix: string })[]; freelancers: { id: string; nome: string; funcao: string; chavePix: string }[];
};
export async function consultarQuadro(data: string): Promise<QuadroDoDia> {
  if (!diaValido(data)) falhar("Data inválida.");
  const hoje = hojeCivilRh(), q = await prisma.rhQuadroDia.findUnique({ where: { data: colunaDataDeDia(data) }, include: { itens: { orderBy: { nome: "asc" } } } });
  const freelancers = await prisma.rhFreelancer.findMany({ where: { ativo: true }, orderBy: { nome: "asc" } }), config = await configuracaoRh();
  const status = (q?.status ?? "RASCUNHO") as StatusQuadro, trava = podeEditarQuadro({ data, status, janelaExtraAte: q?.janelaExtraAte }, new Date(), hoje);
  return { data, hoje, id: q?.id ?? null, versao: q?.versao ?? 0, status, totalCentavos: q?.totalCentavos ?? 0, pagoCentavos: q?.pagoCentavos ?? 0, editavel: trava.ok, motivoTrava: trava.motivo, tetoCentavos: config.tetoDiariaCentavos,
    fechaEm: (q?.janelaExtraAte && q.janelaExtraAte > fimDaJanela(data) ? q.janelaExtraAte : fimDaJanela(data)).toISOString(), confirmadoEm: q?.confirmadoEm?.toISOString() ?? null,
    reabertura: q?.reabertoEm ? { em: q.reabertoEm.toISOString(), motivo: q.motivoReabertura ?? "" } : null,
    itens: (q?.itens ?? []).map(i => ({ freelancerId: i.freelancerId, nome: i.nome, chavePix: i.chavePix ?? "", funcao: i.funcao ?? "", entrada: i.entrada ?? "", saida: i.saida ?? "", diariaCentavos: i.diariaCentavos, incluido: i.incluido })),
    freelancers: freelancers.map(f => ({ id: f.id, nome: f.nome, funcao: f.funcao ?? "", chavePix: f.chavePix ?? "" })) };
}

async function travarQuadro(tx: Tx, id: string, versao: number) {
  const linhas = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "RhQuadroDia" WHERE "id" = ${id} FOR UPDATE`;
  if (!linhas.length) falhar("Quadro não encontrado.");
  const q = (await tx.rhQuadroDia.findUnique({ where: { id } }))!;
  if (q.versao !== versao) falhar("Este quadro mudou em outra aba. Recarregue antes de continuar.");
  return q;
}

export type EntradaQuadro = { data: string; versao: number; itens: ItemQuadro[]; confirmar: boolean };
/** Salva o rascunho ou confirma o quadro do dia. O dia e a versão vêm com a lista: lista de outro dia ou de outra aba é recusada. */
export async function salvarQuadro(sessao: SessaoAtual, e: EntradaQuadro) {
  if (!diaValido(e.data)) falhar("Data inválida.");
  if (!Array.isArray(e.itens)) falhar("Quadro inválido.");
  const itens = e.itens.map(i => ({ freelancerId: String(i.freelancerId), funcao: textoLimpo(i.funcao, 60) ?? "", entrada: i.entrada || "", saida: i.saida || "", diariaCentavos: i.diariaCentavos, incluido: i.incluido === true }));
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.plantao", "editar");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"rh-plantao-" + e.data}))`;
    const coluna = colunaDataDeDia(e.data), existente = await tx.rhQuadroDia.findUnique({ where: { data: coluna } });
    if ((existente?.versao ?? 0) !== e.versao) falhar("Este quadro mudou em outra aba. Recarregue antes de continuar.");
    const trava = podeEditarQuadro({ data: e.data, status: existente?.status ?? "RASCUNHO", janelaExtraAte: existente?.janelaExtraAte }, new Date(), hojeCivilRh());
    if (!trava.ok) falhar(trava.motivo);
    const validacao = validarQuadro(itens, { confirmar: e.confirmar === true, tetoCentavos: (await configuracaoRh(tx)).tetoDiariaCentavos });
    if (validacao.problemas.length) falhar(validacao.problemas.join(" "));
    const cadastro = new Map((await tx.rhFreelancer.findMany({ where: { id: { in: itens.map(i => i.freelancerId) } } })).map(f => [f.id, f]));
    if (cadastro.size !== itens.length) falhar("Freelancer não encontrado. Atualize a página.");
    const agora = new Date(), estado = e.confirmar ? { status: "CONFIRMADO", confirmadoPorId: sessao.userId, confirmadoEm: agora, janelaExtraAte: null } : {};
    const quadro = existente ? await tx.rhQuadroDia.update({ where: { id: existente.id }, data: { ...estado, totalCentavos: validacao.totalCentavos, versao: { increment: 1 } } })
      : await tx.rhQuadroDia.create({ data: { ...estado, data: coluna, totalCentavos: validacao.totalCentavos, criadoPorId: sessao.userId } });
    await tx.rhQuadroItem.deleteMany({ where: { quadroId: quadro.id } });
    if (itens.length) await tx.rhQuadroItem.createMany({ data: itens.map(i => ({ quadroId: quadro.id, freelancerId: i.freelancerId, nome: cadastro.get(i.freelancerId)!.nome, chavePix: cadastro.get(i.freelancerId)!.chavePix, funcao: i.funcao || null, entrada: i.entrada || null, saida: i.saida || null, diariaCentavos: i.diariaCentavos, incluido: i.incluido })) });
    if (e.confirmar) await auditarRh(tx, sessao, { recurso: "rh.plantao", acao: "PLANTAO_CONFIRMADO", entidade: "RhQuadroDia", entidadeId: quadro.id, resumo: `Plantão de ${brasil(e.data)} confirmado: ${validacao.incluidos} pessoa(s), ${reais(validacao.totalCentavos)}`, depois: { totalCentavos: validacao.totalCentavos } });
    return { id: quadro.id, versao: quadro.versao, status: quadro.status, totalCentavos: validacao.totalCentavos };
  });
}

/** Reabre um quadro confirmado ou fora da janela: só administrador, com motivo. Abre 24 h extras. */
export async function reabrirQuadroDoDia(sessao: SessaoAtual, id: string, versao: number, motivo: string) {
  return prisma.$transaction(async tx => {
    const { admin } = await exigirNaTransacao(tx, sessao, "rh.plantao", "editar");
    const q = await travarQuadro(tx, id, versao), agora = new Date();
    const r = reabrirQuadro({ data: diaDeColunaData(q.data), status: q.status, janelaExtraAte: q.janelaExtraAte }, admin, motivo, agora);
    await tx.rhQuadroDia.update({ where: { id }, data: { status: r.status, janelaExtraAte: r.janelaExtraAte, reabertoPorId: sessao.userId, reabertoEm: agora, motivoReabertura: textoLimpo(r.motivo, 240), versao: { increment: 1 } } });
    await auditarRh(tx, sessao, { recurso: "rh.plantao", acao: "PLANTAO_REABERTO", entidade: "RhQuadroDia", entidadeId: id, resumo: `Plantão de ${brasil(diaDeColunaData(q.data))} reaberto`, categoria: "CRITICA", antes: { status: q.status }, depois: { motivo: r.motivo } });
    return {};
  });
}

/** Registra pagamento do quadro confirmado. O que foi pago não volta: o banco também trava. */
export async function pagarQuadro(sessao: SessaoAtual, id: string, versao: number, valorCentavos: number) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.plantao", "editar");
    const q = await travarQuadro(tx, id, versao), r = registrarPagamento(q, valorCentavos);
    await tx.rhQuadroDia.update({ where: { id }, data: { status: r.status, pagoCentavos: r.pagoCentavos, pagoEm: new Date(), versao: { increment: 1 } } });
    await auditarRh(tx, sessao, { recurso: "rh.plantao", acao: "PLANTAO_PAGO", entidade: "RhQuadroDia", entidadeId: id, resumo: `Plantão de ${brasil(diaDeColunaData(q.data))}: pagamento de ${reais(valorCentavos)}${r.status === "PAGO" ? " (quitado)" : " (parcial)"}`, categoria: "CRITICA", antes: { pagoCentavos: q.pagoCentavos }, depois: { pagoCentavos: r.pagoCentavos, status: r.status } });
    return { status: r.status };
  });
}

export type PlantaoHistorico = { id: string; data: string; status: StatusQuadro; pessoas: number; totalCentavos: number; pagoCentavos: number };
export async function historicoPlantao(): Promise<PlantaoHistorico[]> {
  const lista = await prisma.rhQuadroDia.findMany({ orderBy: { data: "desc" }, take: 90, include: { _count: { select: { itens: { where: { incluido: true } } } } } });
  return lista.map(q => ({ id: q.id, data: diaDeColunaData(q.data), status: q.status as StatusQuadro, pessoas: q._count.itens, totalCentavos: q.totalCentavos, pagoCentavos: q.pagoCentavos }));
}
