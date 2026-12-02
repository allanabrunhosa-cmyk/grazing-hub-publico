import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { SessaoAtual } from "@/lib/session";
import { cpfValido, digitos, mascararCpf, sanitizarRascunho, TIPOS_CONTRATO, type DadosCandidato } from "./admissao-dominio";
import { auditarRh, exigirNaTransacao, textoLimpo } from "./comum";
import { colunaDataDeDia, diaDeColunaData, diaValido, falhar } from "./datas";

export const STATUS_COLABORADOR = ["ATIVO", "FERIAS", "AFASTADO", "EM_DESLIGAMENTO", "DESLIGADO"] as const;
export const ROTULO_STATUS_COLABORADOR: Record<string, string> = { ATIVO: "Ativo", FERIAS: "Férias", AFASTADO: "Afastado", EM_DESLIGAMENTO: "Em desligamento", DESLIGADO: "Desligado" };

export type CargoRh = { id: string; nome: string; setor: string; exigeRegulamento: boolean; ativo: boolean; colaboradores: number };
export type ColaboradorLista = { id: string; nome: string; cargoId: string | null; cargo: string | null; setor: string | null; status: string; dataAdmissao: string | null; versao: number; usuarioId: string | null };
/** Só com a permissão de dados pessoais. */
export type ColaboradorDados = { cpf: string; cpfMascarado: string; email: string; celular: string; salarioCentavos: number | null; tipoContrato: string; dataDesligamento: string | null; observacao: string; dados: DadosCandidato };

export async function consultarCargos(): Promise<CargoRh[]> {
  const cargos = await prisma.rhCargo.findMany({ orderBy: [{ setor: "asc" }, { nome: "asc" }], include: { _count: { select: { colaboradores: { where: { status: { not: "DESLIGADO" } } } } } } });
  return cargos.map(c => ({ id: c.id, nome: c.nome, setor: c.setor, exigeRegulamento: c.exigeRegulamento, ativo: c.ativo, colaboradores: c._count.colaboradores }));
}

export async function consultarColaboradores(): Promise<ColaboradorLista[]> {
  const lista = await prisma.rhColaborador.findMany({ orderBy: { nome: "asc" }, select: { id: true, nome: true, cargoId: true, status: true, dataAdmissao: true, versao: true, usuarioId: true, cargo: { select: { nome: true, setor: true } } } });
  return lista.map(c => ({ id: c.id, nome: c.nome, cargoId: c.cargoId, cargo: c.cargo?.nome ?? null, setor: c.cargo?.setor ?? null, status: c.status, dataAdmissao: c.dataAdmissao ? diaDeColunaData(c.dataAdmissao) : null, versao: c.versao, usuarioId: c.usuarioId }));
}

export async function consultarDadosColaborador(id: string): Promise<ColaboradorDados | null> {
  const c = await prisma.rhColaborador.findUnique({ where: { id }, select: { cpf: true, email: true, celular: true, salarioCentavos: true, tipoContrato: true, dataDesligamento: true, observacao: true, dados: true } });
  if (!c) return null;
  return { cpf: c.cpf ?? "", cpfMascarado: mascararCpf(c.cpf), email: c.email ?? "", celular: c.celular ?? "", salarioCentavos: c.salarioCentavos, tipoContrato: c.tipoContrato ?? "", dataDesligamento: c.dataDesligamento ? diaDeColunaData(c.dataDesligamento) : null, observacao: c.observacao ?? "", dados: (c.dados ?? {}) as DadosCandidato };
}

export type EntradaCargo = { id?: string; nome: string; setor: string; exigeRegulamento: boolean; ativo: boolean };
export async function salvarCargo(sessao: SessaoAtual, entrada: EntradaCargo) {
  const nome = textoLimpo(entrada.nome, 80) ?? falhar("Informe o nome do cargo.");
  const setor = textoLimpo(entrada.setor, 60) ?? falhar("Informe o setor.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.colaboradores", entrada.id ? "editar" : "adicionar");
    const repetido = await tx.rhCargo.findFirst({ where: { nome: { equals: nome, mode: "insensitive" }, ...(entrada.id ? { id: { not: entrada.id } } : {}) }, select: { id: true } });
    if (repetido) falhar("Já existe um cargo com este nome.");
    const dados = { nome, setor, exigeRegulamento: entrada.exigeRegulamento === true, ativo: entrada.ativo !== false };
    if (entrada.id && !dados.ativo && await tx.rhAdmissao.count({ where: { cargoId: entrada.id, status: { in: ["PENDENTE", "DOCS_RECEBIDOS"] } } })) falhar("Há admissão em andamento neste cargo. Conclua ou cancele antes de inativar.");
    const cargo = entrada.id ? await tx.rhCargo.update({ where: { id: entrada.id }, data: dados }) : await tx.rhCargo.create({ data: dados });
    await auditarRh(tx, sessao, { recurso: "rh.colaboradores", acao: entrada.id ? "CARGO_ATUALIZADO" : "CARGO_CRIADO", entidade: "RhCargo", entidadeId: cargo.id, resumo: `Cargo ${cargo.nome} (${cargo.setor})`, depois: { ativo: cargo.ativo } });
    return { id: cargo.id };
  });
}

export type EntradaColaborador = {
  id?: string; versao?: number; nome: string; cargoId: string; dataAdmissao: string; status?: string;
  /** Presente só quando quem edita tem a permissão de dados pessoais. */
  pessoais?: { cpf: string; email: string; celular: string; salarioCentavos: number | null; tipoContrato: string; observacao: string; dados: unknown };
};
/** Cadastro direto de quem já trabalha na empresa. Contratação nova entra pela Admissão. */
export async function salvarColaborador(sessao: SessaoAtual, entrada: EntradaColaborador) {
  const nome = textoLimpo(entrada.nome, 120);
  if (!nome || nome.split(" ").length < 2) falhar("Informe o nome completo.");
  if (!diaValido(entrada.dataAdmissao)) falhar("Data de admissão inválida.");
  if (entrada.status && !["ATIVO", "FERIAS", "AFASTADO"].includes(entrada.status)) falhar("Situação inválida. Desligamento tem processo próprio.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.colaboradores", entrada.id ? "editar" : "adicionar");
    if (!await tx.rhCargo.findFirst({ where: { id: entrada.cargoId, ativo: true }, select: { id: true } })) falhar("Escolha um cargo ativo.");
    const base: Prisma.RhColaboradorUncheckedUpdateInput = { nome: nome!, cargoId: entrada.cargoId, dataAdmissao: colunaDataDeDia(entrada.dataAdmissao) };
    let pessoais: Prisma.RhColaboradorUncheckedUpdateInput = {};
    if (entrada.pessoais) {
      await exigirNaTransacao(tx, sessao, "rh.colaboradores.dados", "editar");
      const p = entrada.pessoais, cpf = digitos(p.cpf), celular = digitos(p.celular), email = textoLimpo(p.email, 160)?.toLowerCase() ?? null;
      if (cpf && !cpfValido(cpf)) falhar("CPF inválido.");
      if (celular && ![10, 11].includes(celular.length)) falhar("Celular com DDD.");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) falhar("E-mail inválido.");
      if (p.salarioCentavos != null && (!Number.isSafeInteger(p.salarioCentavos) || p.salarioCentavos < 0 || p.salarioCentavos > 100_000_000)) falhar("Salário inválido.");
      if (p.tipoContrato && !(TIPOS_CONTRATO as readonly string[]).includes(p.tipoContrato)) falhar("Tipo de contrato inválido.");
      if (cpf && await tx.rhColaborador.findFirst({ where: { cpf, status: { not: "DESLIGADO" }, ...(entrada.id ? { id: { not: entrada.id } } : {}) }, select: { id: true } })) falhar("Já existe colaborador com este CPF.");
      const { aceitos } = sanitizarRascunho(p.dados);
      delete aceitos.cpf; delete aceitos.email;
      pessoais = { cpf: cpf || null, celular: celular || null, email, salarioCentavos: p.salarioCentavos, tipoContrato: p.tipoContrato || null, observacao: textoLimpo(p.observacao, 500), dados: aceitos as Prisma.InputJsonValue };
    }
    if (!entrada.id) {
      const criado = await tx.rhColaborador.create({ data: { ...(base as Prisma.RhColaboradorUncheckedCreateInput), ...(pessoais as object), status: entrada.status ?? "ATIVO" } });
      await auditarRh(tx, sessao, { recurso: "rh.colaboradores", acao: "COLABORADOR_CRIADO", entidade: "RhColaborador", entidadeId: criado.id, resumo: `Colaborador cadastrado: ${criado.nome}`, depois: { status: criado.status } });
      return { id: criado.id };
    }
    const atual = await tx.rhColaborador.findUnique({ where: { id: entrada.id }, select: { status: true, versao: true } });
    if (!atual) falhar("Colaborador não encontrado.");
    if (atual.versao !== entrada.versao) falhar("Este cadastro mudou em outra aba. Recarregue antes de salvar.");
    const emProcesso = ["EM_DESLIGAMENTO", "DESLIGADO"].includes(atual.status);
    if (emProcesso && entrada.status && entrada.status !== atual.status) falhar("A situação deste colaborador é controlada pelo desligamento.");
    const salvo = await tx.rhColaborador.update({ where: { id: entrada.id }, data: { ...base, ...pessoais, ...(entrada.status && !emProcesso ? { status: entrada.status } : {}), versao: { increment: 1 } } });
    await auditarRh(tx, sessao, { recurso: "rh.colaboradores", acao: "COLABORADOR_ATUALIZADO", entidade: "RhColaborador", entidadeId: salvo.id, resumo: `Cadastro atualizado: ${salvo.nome}`, antes: { status: atual.status }, depois: { status: salvo.status } });
    return { id: salvo.id };
  });
}

/** Indicadores e pendências da visão geral: só contagens e nomes, sem dados pessoais. */
export async function resumoColaboradores() {
  const grupos = await prisma.rhColaborador.groupBy({ by: ["status"], _count: true });
  const de = (s: string) => grupos.find(g => g.status === s)?._count ?? 0;
  return { ativos: de("ATIVO") + de("FERIAS") + de("AFASTADO"), emDesligamento: de("EM_DESLIGAMENTO") };
}
