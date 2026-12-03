import "server-only";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { SessaoAtual } from "@/lib/session";
import { nomeArquivoGrazing } from "@/lib/nome-arquivo";
import {
  MENSAGEM_CPF_INDISPONIVEL, MENSAGEM_LINK_RECUSADO, ROTULO_CONTRATO, ROTULO_DOC, TIPOS_DOC_CANDIDATO, TIPOS_DOC_RH,
  camposFaltantesDoEnvio, cpfValido, digitos, mascararCpf, pendenciasParaConcluir, podeIr, problemaDoArquivo, problemasDaAbertura,
  sanitizarRascunho, tipoDoArquivo, validadeDoLink, validarLink,
  type AdmissaoParaConcluir, type DadosCandidato, type Jornada, type Pendencia, type StatusAdmissao, type TipoDocAdmissao,
} from "./admissao-dominio";
import { TOKEN_PUBLICO, auditarRh, configuracaoRh, exigirNaTransacao, novoTokenPublico, sha256, textoLimpo } from "./comum";
import { ErroRh, colunaDataDeDia, diaDeColunaData, diaValido, falhar, hojeCivilRh } from "./datas";

type Tx = Prisma.TransactionClient;
const MAX_ARQUIVOS_POR_TIPO = 4;

// ───────────── leitura ─────────────

const SELECAO_PENDENCIAS = {
  id: true, status: true, versao: true, nome: true, cpf: true, dataAdmissao: true, jornada: true, dados: true, preenchidoEm: true,
  cargo: { select: { nome: true, setor: true, exigeRegulamento: true } },
  arquivos: { where: { apagadoEm: null }, select: { id: true, tipo: true, sha256: true, nome: true, mime: true, tamanho: true, origem: true, createdAt: true } },
  asos: { orderBy: { createdAt: "desc" }, take: 1 }, dispensasAso: { where: { revogadaEm: null }, orderBy: { createdAt: "desc" }, take: 1 },
  assinaturas: true,
} satisfies Prisma.RhAdmissaoSelect;
type AdmissaoCarregada = Prisma.RhAdmissaoGetPayload<{ select: typeof SELECAO_PENDENCIAS }>;

function paraConcluir(a: AdmissaoCarregada, administradores: Set<string>, exigirTitulo: boolean): AdmissaoParaConcluir {
  const documentos: Partial<Record<TipoDocAdmissao, number>> = {};
  for (const arquivo of a.arquivos) documentos[arquivo.tipo as TipoDocAdmissao] = (documentos[arquivo.tipo as TipoDocAdmissao] ?? 0) + 1;
  const aso = a.asos[0], arquivoAso = aso && a.arquivos.find(x => x.id === aso.arquivoId), dispensa = a.dispensasAso[0];
  const assinatura = (documento: string) => { const s = a.assinaturas.find(x => x.documento === documento); return s ? { assinadoEm: s.assinadoEm, hash: s.hashAssinatura, revisaoAssinada: s.revisaoAssinada, revisaoAtual: s.revisaoAtual } : null; };
  return {
    status: a.status as StatusAdmissao, preenchidoEm: a.preenchidoEm, nome: a.nome, cargo: a.cargo.nome, dataAdmissao: diaDeColunaData(a.dataAdmissao),
    jornada: a.jornada as Jornada, dados: { ...(a.dados as DadosCandidato), cpf: a.cpf ?? undefined }, documentos,
    aso: aso ? { arquivoPresente: !!arquivoAso, hashConfere: arquivoAso?.sha256 === aso.sha256, apto: aso.apto, dataExame: diaDeColunaData(aso.dataExame), dataValidade: aso.dataValidade ? diaDeColunaData(aso.dataValidade) : null } : null,
    dispensaAso: dispensa ? { autorAdministrador: administradores.has(dispensa.autorizadoPorId), motivo: dispensa.motivo, revogadaEm: dispensa.revogadaEm } : null,
    contrato: assinatura("CONTRATO"), regulamento: assinatura("REGULAMENTO"), exigeRegulamento: a.cargo.exigeRegulamento, setor: a.cargo.setor, exigirTitulo,
  };
}
async function administradoresAtivos(cliente: Tx | typeof prisma, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const usuarios = await cliente.usuario.findMany({ where: { id: { in: ids }, ativo: true, excluidoEm: null, perfilAcesso: { sistema: "ADMINISTRADOR" } }, select: { id: true } });
  return new Set(usuarios.map(u => u.id));
}
async function pendenciasDe(cliente: Tx | typeof prisma, a: AdmissaoCarregada, exigirTitulo: boolean): Promise<Pendencia[]> {
  const administradores = await administradoresAtivos(cliente, a.dispensasAso.map(d => d.autorizadoPorId));
  return pendenciasParaConcluir(paraConcluir(a, administradores, exigirTitulo), hojeCivilRh());
}

export const COLUNAS_ADMISSAO = ["AGUARDANDO", "DOCUMENTOS", "ASSINATURA", "PRONTA", "CONCLUIDA"] as const;
export type ColunaAdmissao = typeof COLUNAS_ADMISSAO[number];
export type AdmissaoQuadro = { id: string; nome: string; cargo: string; dataAdmissao: string; coluna: ColunaAdmissao; pendencias: number; linkExpiraEm: string | null; preenchidoPeloRh: boolean };

function colunaDe(status: string, pendencias: Pendencia[]): ColunaAdmissao {
  if (status === "CONCLUIDO") return "CONCLUIDA";
  if (status === "PENDENTE") return "AGUARDANDO";
  if (!pendencias.length) return "PRONTA";
  return pendencias.every(p => ["contrato", "regulamento"].includes(p.chave)) ? "ASSINATURA" : "DOCUMENTOS";
}

/** `manutencao: false` é para consulta em transação somente leitura (MCP): não anonimiza as vencidas. */
export async function consultarAdmissoes({ manutencao = true } = {}): Promise<AdmissaoQuadro[]> {
  if (manutencao) await anonimizarVencidas();
  const { exigirTituloEleitor } = await configuracaoRh();
  const limite = new Date(Date.now() - 60 * 86_400_000);
  const lista = await prisma.rhAdmissao.findMany({
    where: { OR: [{ status: { in: ["PENDENTE", "DOCS_RECEBIDOS"] } }, { status: "CONCLUIDO", concluidoEm: { gte: limite } }] }, orderBy: { dataAdmissao: "asc" },
    select: { ...SELECAO_PENDENCIAS, preenchidoPor: true, links: { where: { usadoEm: null, revogadoEm: null, finalidade: "PREENCHER_ADMISSAO" }, select: { expiraEm: true }, take: 1 } },
  });
  const administradores = await administradoresAtivos(prisma, lista.flatMap(a => a.dispensasAso.map(d => d.autorizadoPorId)));
  const hoje = hojeCivilRh();
  return lista.map(a => {
    const pendencias = pendenciasParaConcluir(paraConcluir(a, administradores, exigirTituloEleitor), hoje);
    return { id: a.id, nome: a.nome, cargo: a.cargo.nome, dataAdmissao: diaDeColunaData(a.dataAdmissao), coluna: colunaDe(a.status, pendencias), pendencias: a.status === "CONCLUIDO" ? 0 : pendencias.length, linkExpiraEm: a.links[0]?.expiraEm.toISOString() ?? null, preenchidoPeloRh: a.preenchidoPor === "RH" };
  });
}

export type ArquivoDetalhe = { id: string; tipo: TipoDocAdmissao; rotulo: string; nome: string; mime: string; tamanho: number; origem: string; enviadoEm: string };
export type DetalheAdmissao = {
  id: string; status: StatusAdmissao; versao: number; nome: string; celular: string; email: string; cpfMascarado: string; cargoId: string; cargo: string; setor: string; exigeRegulamento: boolean;
  salarioCentavos: number; tipoContrato: string; rotuloContrato: string; dataAdmissao: string; jornada: Jornada; dados: DadosCandidato; preenchidoEm: string | null; preenchidoPor: string | null;
  pendencias: Pendencia[]; faltaParaEnviar: Pendencia[]; arquivos: ArquivoDetalhe[]; link: { expiraEm: string } | null;
  aso: { dataExame: string; dataValidade: string | null; apto: boolean; arquivoId: string } | null; dispensaAso: { motivo: string; em: string } | null;
  assinaturas: { documento: string; revisaoAtual: number; revisaoAssinada: number | null; assinadoEm: string | null }[];
  eventos: { id: string; tipo: string; resumo: string; ator: string; em: string }[]; colaboradorId: string | null; motivoCancelamento: string | null;
};

/** Detalhe para o RH: nunca leva token nem CPF completo. Sem a permissão de saúde, o arquivo do ASO não aparece. */
export async function detalheAdmissao(id: string, verSaude: boolean): Promise<DetalheAdmissao | null> {
  const a = await prisma.rhAdmissao.findUnique({ where: { id }, select: { ...SELECAO_PENDENCIAS, celular: true, email: true, cargoId: true, salarioCentavos: true, tipoContrato: true, preenchidoPor: true, colaboradorId: true, motivoCancelamento: true,
    links: { where: { usadoEm: null, revogadoEm: null, finalidade: "PREENCHER_ADMISSAO" }, select: { expiraEm: true }, take: 1 }, eventos: { orderBy: { createdAt: "desc" }, take: 40 } } });
  if (!a) return null;
  const { exigirTituloEleitor } = await configuracaoRh();
  const pendencias = await pendenciasDe(prisma, a, exigirTituloEleitor);
  const base = paraConcluir(a, new Set(), exigirTituloEleitor), aso = a.asos[0], dispensa = a.dispensasAso[0];
  return {
    id: a.id, status: a.status as StatusAdmissao, versao: a.versao, nome: a.nome, celular: a.celular, email: a.email ?? "", cpfMascarado: mascararCpf(a.cpf), cargoId: a.cargoId, cargo: a.cargo.nome, setor: a.cargo.setor, exigeRegulamento: a.cargo.exigeRegulamento,
    salarioCentavos: a.salarioCentavos, tipoContrato: a.tipoContrato, rotuloContrato: ROTULO_CONTRATO[a.tipoContrato as keyof typeof ROTULO_CONTRATO] ?? a.tipoContrato, dataAdmissao: base.dataAdmissao, jornada: base.jornada ?? {},
    dados: a.dados as DadosCandidato, preenchidoEm: a.preenchidoEm?.toISOString() ?? null, preenchidoPor: a.preenchidoPor,
    pendencias, faltaParaEnviar: a.status === "PENDENTE" ? camposFaltantesDoEnvio(base.dados, base.documentos, exigirTituloEleitor) : [],
    arquivos: a.arquivos.filter(x => verSaude || x.tipo !== "aso").map(x => ({ id: x.id, tipo: x.tipo as TipoDocAdmissao, rotulo: ROTULO_DOC[x.tipo as TipoDocAdmissao] ?? x.tipo, nome: x.nome, mime: x.mime, tamanho: x.tamanho, origem: x.origem, enviadoEm: x.createdAt.toISOString() })),
    link: a.links[0] ? { expiraEm: a.links[0].expiraEm.toISOString() } : null,
    aso: aso ? { dataExame: diaDeColunaData(aso.dataExame), dataValidade: aso.dataValidade ? diaDeColunaData(aso.dataValidade) : null, apto: aso.apto, arquivoId: aso.arquivoId } : null,
    dispensaAso: dispensa ? { motivo: dispensa.motivo, em: dispensa.createdAt.toISOString() } : null,
    assinaturas: a.assinaturas.map(s => ({ documento: s.documento, revisaoAtual: s.revisaoAtual, revisaoAssinada: s.revisaoAssinada, assinadoEm: s.assinadoEm ? diaDeColunaData(s.assinadoEm) : null })),
    eventos: a.eventos.map(e => ({ id: e.id, tipo: e.tipo, resumo: e.resumo, ator: e.atorNome ?? "Candidato", em: e.createdAt.toISOString() })),
    colaboradorId: a.colaboradorId, motivoCancelamento: a.motivoCancelamento,
  };
}

// ───────────── escrita interna ─────────────

async function travar(tx: Tx, id: string) {
  const linhas = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "RhAdmissao" WHERE "id" = ${id} FOR UPDATE`;
  if (!linhas.length) falhar("Admissão não encontrada.");
  return (await tx.rhAdmissao.findUnique({ where: { id }, select: SELECAO_PENDENCIAS }))!;
}
function conferirVersao(a: { versao: number }, versao: number | undefined) { if (a.versao !== versao) falhar("Esta admissão mudou em outra aba. Recarregue antes de continuar."); }
async function evento(tx: Tx, admissaoId: string, tipo: string, resumo: string, sessao: SessaoAtual | null, operacaoId?: string) {
  await tx.rhEventoAdmissao.create({ data: { admissaoId, tipo, resumo: resumo.slice(0, 240), atorId: sessao?.userId, atorNome: sessao?.nome.slice(0, 120), operacaoId } });
}
async function emitirLink(tx: Tx, admissaoId: string, agora: Date) {
  await tx.rhLinkAdmissao.updateMany({ where: { admissaoId, finalidade: "PREENCHER_ADMISSAO", usadoEm: null, revogadoEm: null }, data: { revogadoEm: agora } });
  const token = novoTokenPublico(), expiraEm = validadeDoLink(agora);
  await tx.rhLinkAdmissao.create({ data: { admissaoId, finalidade: "PREENCHER_ADMISSAO", tokenHash: sha256(token), expiraEm } });
  return { token, expiraEm: expiraEm.toISOString() };
}
async function cpfEmUso(tx: Tx, cpf: string, admissaoId?: string) {
  if (await tx.rhColaborador.findFirst({ where: { cpf, status: { not: "DESLIGADO" } }, select: { id: true } })) return true;
  return !!await tx.rhAdmissao.findFirst({ where: { cpf, status: { in: ["PENDENTE", "DOCS_RECEBIDOS"] }, ...(admissaoId ? { id: { not: admissaoId } } : {}) }, select: { id: true } });
}

export type EntradaAbertura = { nome: string; celular: string; email: string; cpf: string; cargoId: string; salarioCentavos: number; tipoContrato: string; dataAdmissao: string; jornada: Jornada; gerarLink: boolean };
function jornadaConfirmada(j: Jornada, dataAdmissao: string): Jornada {
  return { tipoEscala: String(j.tipoEscala ?? ""), entrada: String(j.entrada ?? ""), saida: String(j.saida ?? ""), intervaloMin: Number(j.intervaloMin), cargaSemanal: Number(j.cargaSemanal), horasMensais: String(j.horasMensais ?? ""),
    folgas: Array.isArray(j.folgas) ? j.folgas.slice(0, 2).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : [], fonteConfirmacao: textoLimpo(j.fonteConfirmacao, 120) ?? "", confirmadaEm: hojeCivilRh(), confirmadaParaData: dataAdmissao };
}

/** Abre a admissão com a jornada confirmada. O link é devolvido uma única vez; só o hash fica guardado. */
export async function abrirAdmissao(sessao: SessaoAtual, entrada: EntradaAbertura) {
  return prisma.$transaction(async tx => {
    const { admin } = await exigirNaTransacao(tx, sessao, "rh.admissoes", "adicionar");
    const config = await configuracaoRh(tx), jornada = jornadaConfirmada(entrada.jornada ?? {}, entrada.dataAdmissao);
    const nome = textoLimpo(entrada.nome, 120) ?? "", email = textoLimpo(entrada.email, 160)?.toLowerCase() ?? "", cpf = digitos(entrada.cpf), celular = digitos(entrada.celular);
    const problemas = problemasDaAbertura({ nome, celular, email: email || undefined, cpf: cpf || undefined, salarioCentavos: entrada.salarioCentavos, tipoContrato: entrada.tipoContrato, dataAdmissao: entrada.dataAdmissao, jornada }, hojeCivilRh(), admin, config.diasRetroativosAdmissao);
    if (problemas.length) falhar(problemas.join(" "));
    if (!await tx.rhCargo.findFirst({ where: { id: entrada.cargoId, ativo: true }, select: { id: true } })) falhar("Escolha um cargo ativo.");
    // O conflito de CPF aparece só para o RH; a página pública recebe a mensagem genérica.
    if (cpf && await cpfEmUso(tx, cpf)) falhar("Já existe colaborador ativo ou admissão em andamento com este CPF.");
    const agora = new Date();
    const criada = await tx.rhAdmissao.create({ data: { nome, celular, email: email || null, cpf: cpf || null, cargoId: entrada.cargoId, salarioCentavos: entrada.salarioCentavos, tipoContrato: entrada.tipoContrato, dataAdmissao: colunaDataDeDia(entrada.dataAdmissao), jornada: jornada as Prisma.InputJsonValue, criadoPorId: sessao.userId,
      assinaturas: { create: [{ documento: "CONTRATO" }, { documento: "REGULAMENTO" }] } } });
    const link = entrada.gerarLink ? await emitirLink(tx, criada.id, agora) : null;
    await evento(tx, criada.id, "ABERTA", link ? "Admissão aberta com link para o candidato" : "Admissão aberta para preenchimento pelo RH", sessao);
    await auditarRh(tx, sessao, { recurso: "rh.admissoes", acao: "ADMISSAO_ABERTA", entidade: "RhAdmissao", entidadeId: criada.id, resumo: `Admissão aberta: ${nome}`, depois: { status: "PENDENTE" } });
    return { id: criada.id, link, email: email || null, nome };
  });
}

/** Reenviar sempre cria link novo de 7 dias; o antigo para na hora e o rascunho continua. */
export async function reenviarLink(sessao: SessaoAtual, id: string) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id);
    if (a.status !== "PENDENTE") falhar("O link só existe enquanto o cadastro não foi enviado.");
    const link = await emitirLink(tx, id, new Date());
    await evento(tx, id, "LINK_NOVO", "Link novo gerado; o anterior parou de funcionar", sessao);
    const contato = await tx.rhAdmissao.findUnique({ where: { id }, select: { email: true, nome: true } });
    return { link, email: contato?.email ?? null, nome: contato?.nome ?? "" };
  });
}

type ArquivoEntrada = { nome: string; bytes: Uint8Array };
async function gravarArquivo(tx: Tx, admissaoId: string, tipo: TipoDocAdmissao, arquivo: ArquivoEntrada, origem: "CANDIDATO" | "RH", enviadoPorId?: string) {
  const problema = problemaDoArquivo(arquivo.bytes);
  if (problema) falhar(problema);
  const formato = tipoDoArquivo(arquivo.bytes)!;
  if (await tx.rhArquivoAdmissao.count({ where: { admissaoId, tipo, apagadoEm: null } }) >= MAX_ARQUIVOS_POR_TIPO) falhar(`No máximo ${MAX_ARQUIVOS_POR_TIPO} arquivos por documento. Remova um antes de enviar outro.`);
  const nome = `${ROTULO_DOC[tipo]}.${formato.extensao}`;
  return tx.rhArquivoAdmissao.create({ data: { admissaoId, tipo, nome, mime: formato.mime, tamanho: arquivo.bytes.length, sha256: sha256(arquivo.bytes), dados: Buffer.from(arquivo.bytes), origem, enviadoPorId }, select: { id: true, sha256: true } });
}
const apagarArquivo = (tx: Tx, where: Prisma.RhArquivoAdmissaoWhereInput) => tx.rhArquivoAdmissao.updateMany({ where: { ...where, apagadoEm: null }, data: { dados: null, apagadoEm: new Date() } });

/** "Eu mesmo preencho" e correções do RH: mesma lista fechada de campos do candidato. */
export async function salvarDadosPeloRh(sessao: SessaoAtual, id: string, versao: number, campos: unknown) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id); conferirVersao(a, versao);
    if (!["PENDENTE", "DOCS_RECEBIDOS"].includes(a.status)) falhar("Admissão encerrada não aceita alterações.");
    const { aceitos } = sanitizarRascunho(campos), cpf = digitos(aceitos.cpf);
    if (cpf && !cpfValido(cpf)) falhar("CPF inválido.");
    if (cpf && await cpfEmUso(tx, cpf, id)) falhar("Já existe colaborador ativo ou admissão em andamento com este CPF.");
    delete aceitos.cpf;
    await tx.rhAdmissao.update({ where: { id }, data: { dados: { ...(a.dados as object), ...aceitos } as Prisma.InputJsonValue, ...(cpf ? { cpf } : {}), versao: { increment: 1 } } });
    await evento(tx, id, "DADOS_CORRIGIDOS", "Dados do candidato atualizados pelo RH", sessao);
    return {};
  });
}

export async function anexarPeloRh(sessao: SessaoAtual, id: string, tipo: string, arquivo: ArquivoEntrada) {
  if (![...TIPOS_DOC_CANDIDATO, ...TIPOS_DOC_RH].includes(tipo as never) || ["aso", "contrato", "regulamento"].includes(tipo)) falhar("Use a ação própria para ASO, contrato e regulamento.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id);
    if (!["PENDENTE", "DOCS_RECEBIDOS"].includes(a.status)) falhar("Admissão encerrada não aceita arquivos.");
    await gravarArquivo(tx, id, tipo as TipoDocAdmissao, arquivo, "RH", sessao.userId);
    await tx.rhAdmissao.update({ where: { id }, data: { versao: { increment: 1 } } });
    await evento(tx, id, "ARQUIVO_ENVIADO", `${ROTULO_DOC[tipo as TipoDocAdmissao]} enviado pelo RH`, sessao);
    return {};
  }, { timeout: 30_000 });
}

export async function removerArquivo(sessao: SessaoAtual, id: string, arquivoId: string) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id);
    if (!["PENDENTE", "DOCS_RECEBIDOS"].includes(a.status)) falhar("Admissão encerrada: os arquivos ficam como estão.");
    const arquivo = a.arquivos.find(x => x.id === arquivoId) ?? falhar("Arquivo não encontrado.");
    if (arquivo.tipo === "aso") await exigirNaTransacao(tx, sessao, "rh.admissoes.saude", "editar");
    await apagarArquivo(tx, { id: arquivoId, admissaoId: id });
    await tx.rhAdmissao.update({ where: { id }, data: { versao: { increment: 1 } } });
    await evento(tx, id, "ARQUIVO_REMOVIDO", `${ROTULO_DOC[arquivo.tipo as TipoDocAdmissao] ?? "Arquivo"} removido e apagado`, sessao);
    return {};
  });
}

/** Envio do cadastro (pelo RH ou pelo candidato): valida de novo, grava uma vez e o link para de aceitar gravação. */
async function registrarEnvio(tx: Tx, a: AdmissaoCarregada, quem: "RH" | "CANDIDATO", sessao: SessaoAtual | null, exigirTitulo: boolean) {
  const base = paraConcluir(a, new Set(), exigirTitulo), faltam = camposFaltantesDoEnvio(base.dados, base.documentos, exigirTitulo);
  if (faltam.length) return { camposFaltantes: faltam };
  if (!podeIr(a.status as StatusAdmissao, "DOCS_RECEBIDOS")) falhar("Cadastro já enviado.");
  const agora = new Date();
  await tx.rhAdmissao.update({ where: { id: a.id }, data: { status: "DOCS_RECEBIDOS", preenchidoEm: agora, preenchidoPor: quem, versao: { increment: 1 } } });
  await tx.rhLinkAdmissao.updateMany({ where: { admissaoId: a.id, finalidade: "PREENCHER_ADMISSAO", usadoEm: null, revogadoEm: null }, data: quem === "CANDIDATO" ? { usadoEm: agora } : { revogadoEm: agora } });
  await evento(tx, a.id, "CADASTRO_ENVIADO", quem === "RH" ? "Cadastro enviado pelo RH" : "Cadastro enviado pelo candidato", sessao);
  return { camposFaltantes: [] as Pendencia[] };
}
export async function enviarPeloRh(sessao: SessaoAtual, id: string, versao: number) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id); conferirVersao(a, versao);
    const r = await registrarEnvio(tx, a, "RH", sessao, (await configuracaoRh(tx)).exigirTituloEleitor);
    if (r.camposFaltantes.length) falhar(`Ainda falta: ${r.camposFaltantes.map(p => p.texto).join("; ")}.`);
    return {};
  });
}

export type EntradaAso = { dataExame: string; dataValidade: string; apto: boolean; arquivo?: ArquivoEntrada };
/** Cada conferência do ASO é uma versão nova. Exige a permissão de saúde ocupacional. */
export async function conferirAso(sessao: SessaoAtual, id: string, entrada: EntradaAso) {
  if (!diaValido(entrada.dataExame)) falhar("Informe a data do exame.");
  if (entrada.dataValidade && !diaValido(entrada.dataValidade)) falhar("Validade inválida.");
  if (entrada.dataExame > hojeCivilRh()) falhar("A data do exame não pode ser no futuro.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    await exigirNaTransacao(tx, sessao, "rh.admissoes.saude", "editar");
    const a = await travar(tx, id);
    if (!["PENDENTE", "DOCS_RECEBIDOS"].includes(a.status)) falhar("Admissão encerrada.");
    let arquivo = a.arquivos.find(x => x.id === a.asos[0]?.arquivoId) as { id: string; sha256: string } | undefined;
    if (entrada.arquivo) { await apagarArquivo(tx, { admissaoId: id, tipo: "aso" }); arquivo = await gravarArquivo(tx, id, "aso", entrada.arquivo, "RH", sessao.userId); }
    if (!arquivo) falhar("Anexe o arquivo do ASO.");
    await tx.rhAsoAdmissao.create({ data: { admissaoId: id, arquivoId: arquivo.id, sha256: arquivo.sha256, dataExame: colunaDataDeDia(entrada.dataExame), dataValidade: entrada.dataValidade ? colunaDataDeDia(entrada.dataValidade) : null, apto: entrada.apto === true, conferidoPorId: sessao.userId } });
    await tx.rhAdmissao.update({ where: { id }, data: { versao: { increment: 1 } } });
    await evento(tx, id, "ASO_CONFERIDO", `ASO conferido: ${entrada.apto ? "apto" : "inapto"}`, sessao);
    return {};
  }, { timeout: 30_000 });
}

/** A dispensa cobre só a falta do exame, só por administrador, com motivo; é revogável. */
export async function dispensarAso(sessao: SessaoAtual, id: string, motivo: string, revogar = false) {
  const texto = textoLimpo(motivo, 500) ?? "";
  if (!revogar && texto.length < 10) falhar("Escreva o motivo com pelo menos 10 caracteres.");
  return prisma.$transaction(async tx => {
    const { admin } = await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    if (!admin) falhar("Só o administrador dispensa o ASO.");
    const a = await travar(tx, id);
    if (!["PENDENTE", "DOCS_RECEBIDOS"].includes(a.status)) falhar("Admissão encerrada.");
    if (revogar) await tx.rhDispensaAso.updateMany({ where: { admissaoId: id, revogadaEm: null }, data: { revogadaEm: new Date(), revogadaPorId: sessao.userId } });
    else {
      if (a.asos.length) falhar("A dispensa só cobre a falta do ASO. Já existe exame registrado.");
      await tx.rhDispensaAso.create({ data: { admissaoId: id, autorizadoPorId: sessao.userId, motivo: texto } });
    }
    await tx.rhAdmissao.update({ where: { id }, data: { versao: { increment: 1 } } });
    await evento(tx, id, revogar ? "DISPENSA_ASO_REVOGADA" : "ASO_DISPENSADO", revogar ? "Dispensa do ASO revogada" : "ASO dispensado pelo administrador, com motivo registrado", sessao);
    await auditarRh(tx, sessao, { recurso: "rh.admissoes", acao: revogar ? "DISPENSA_ASO_REVOGADA" : "ASO_DISPENSADO", entidade: "RhAdmissao", entidadeId: id, resumo: `${revogar ? "Dispensa do ASO revogada" : "ASO dispensado"}: ${a.nome}`, categoria: "CRITICA" });
    return {};
  });
}

/**
 * Registra o documento assinado (contrato ou regulamento): o arquivo assinado é guardado e seu SHA-256
 * vira a prova da revisão. Assinatura eletrônica dentro do HUB é integração pendente (ver SPEC).
 */
export async function registrarAssinatura(sessao: SessaoAtual, id: string, documento: string, assinadoEm: string, arquivo: ArquivoEntrada) {
  if (!["CONTRATO", "REGULAMENTO"].includes(documento)) falhar("Documento inválido.");
  if (!diaValido(assinadoEm) || assinadoEm > hojeCivilRh()) falhar("Informe a data da assinatura, sem data futura.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id);
    if (a.status !== "DOCS_RECEBIDOS") falhar("Registre a assinatura depois que o cadastro for enviado.");
    if (documento === "REGULAMENTO" && !a.cargo.exigeRegulamento) falhar("Este cargo não tem regulamento de setor.");
    const tipo = documento === "CONTRATO" ? "contrato" : "regulamento";
    await apagarArquivo(tx, { admissaoId: id, tipo });
    const salvo = await gravarArquivo(tx, id, tipo, arquivo, "RH", sessao.userId);
    const atual = a.assinaturas.find(s => s.documento === documento);
    await tx.rhAssinaturaAdmissao.upsert({ where: { admissaoId_documento: { admissaoId: id, documento } }, create: { admissaoId: id, documento, revisaoAssinada: 1, arquivoId: salvo.id, assinadoEm: colunaDataDeDia(assinadoEm), hashAssinatura: salvo.sha256, registradoPorId: sessao.userId },
      update: { revisaoAssinada: atual?.revisaoAtual ?? 1, arquivoId: salvo.id, assinadoEm: colunaDataDeDia(assinadoEm), hashAssinatura: salvo.sha256, registradoPorId: sessao.userId } });
    await tx.rhAdmissao.update({ where: { id }, data: { versao: { increment: 1 } } });
    await evento(tx, id, "ASSINATURA_REGISTRADA", `${documento === "CONTRATO" ? "Contrato" : "Regulamento"} assinado registrado`, sessao);
    return {};
  }, { timeout: 30_000 });
}

export type EntradaVaga = { cargoId: string; salarioCentavos: number; tipoContrato: string; dataAdmissao: string; jornada: Jornada };
/** Mudar a vaga abre revisão nova do contrato; mudar a data obriga a confirmar a jornada de novo (ela vem na mesma gravação). */
export async function atualizarVaga(sessao: SessaoAtual, id: string, versao: number, entrada: EntradaVaga) {
  return prisma.$transaction(async tx => {
    const { admin } = await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id); conferirVersao(a, versao);
    if (!["PENDENTE", "DOCS_RECEBIDOS"].includes(a.status)) falhar("Admissão encerrada.");
    const atual = await tx.rhAdmissao.findUnique({ where: { id }, select: { celular: true, email: true, cargoId: true, salarioCentavos: true, tipoContrato: true } });
    const config = await configuracaoRh(tx), jornada = jornadaConfirmada(entrada.jornada ?? {}, entrada.dataAdmissao);
    const problemas = problemasDaAbertura({ nome: a.nome, celular: atual!.celular, salarioCentavos: entrada.salarioCentavos, tipoContrato: entrada.tipoContrato, dataAdmissao: entrada.dataAdmissao, jornada }, hojeCivilRh(), admin, config.diasRetroativosAdmissao);
    if (problemas.length) falhar(problemas.join(" "));
    if (!await tx.rhCargo.findFirst({ where: { id: entrada.cargoId, ativo: true }, select: { id: true } })) falhar("Escolha um cargo ativo.");
    const mudouContrato = atual!.cargoId !== entrada.cargoId || atual!.salarioCentavos !== entrada.salarioCentavos || atual!.tipoContrato !== entrada.tipoContrato
      || diaDeColunaData(a.dataAdmissao) !== entrada.dataAdmissao || JSON.stringify({ ...(a.jornada as object), confirmadaEm: 0 }) !== JSON.stringify({ ...jornada, confirmadaEm: 0 });
    await tx.rhAdmissao.update({ where: { id }, data: { cargoId: entrada.cargoId, salarioCentavos: entrada.salarioCentavos, tipoContrato: entrada.tipoContrato, dataAdmissao: colunaDataDeDia(entrada.dataAdmissao), jornada: jornada as Prisma.InputJsonValue, versao: { increment: 1 } } });
    if (mudouContrato) await tx.rhAssinaturaAdmissao.updateMany({ where: { admissaoId: id }, data: { revisaoAtual: { increment: 1 } } });
    await evento(tx, id, "VAGA_ATUALIZADA", mudouContrato ? "Vaga alterada: contrato e regulamento precisam de assinatura na revisão nova" : "Jornada confirmada novamente", sessao);
    return {};
  });
}

/**
 * Concluir: pendências vazias, originais completos e, numa transação com lock e versão,
 * nascem o colaborador ATIVO e a regra de escala. Dois cliques não criam dois colaboradores.
 */
export async function concluirAdmissao(sessao: SessaoAtual, id: string, versao: number, operacaoId: string) {
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(operacaoId)) falhar("Operação inválida.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "editar");
    const a = await travar(tx, id);
    const repetida = await tx.rhEventoAdmissao.findUnique({ where: { operacaoId }, select: { admissaoId: true } });
    if (repetida) { if (repetida.admissaoId !== id) falhar("Operação inválida."); return { pendencias: [] as Pendencia[], colaboradorId: (await tx.rhAdmissao.findUnique({ where: { id }, select: { colaboradorId: true } }))?.colaboradorId ?? null }; }
    conferirVersao(a, versao);
    const config = await configuracaoRh(tx), pendencias = await pendenciasDe(tx, a, config.exigirTituloEleitor);
    if (pendencias.length) return { pendencias, colaboradorId: null };
    if (!podeIr(a.status as StatusAdmissao, "CONCLUIDO")) falhar("Transição inválida.");
    // Pacote da contabilidade: se faltar um original, para aqui e nada é criado.
    if (await tx.rhArquivoAdmissao.count({ where: { admissaoId: id, apagadoEm: null, dados: null } })) falhar("Pacote incompleto: falta um arquivo original. Reenvie o documento antes de concluir.");
    const vaga = await tx.rhAdmissao.findUnique({ where: { id }, select: { celular: true, email: true, cargoId: true, salarioCentavos: true, tipoContrato: true } });
    if (!a.cpf || await tx.rhColaborador.findFirst({ where: { cpf: a.cpf, status: { not: "DESLIGADO" } }, select: { id: true } })) falhar("Já existe colaborador ativo com este CPF.");
    const jornada = a.jornada as Jornada, dataAdmissao = diaDeColunaData(a.dataAdmissao);
    const colaborador = await tx.rhColaborador.create({ data: { nome: a.nome, cpf: a.cpf, email: vaga!.email, celular: vaga!.celular, cargoId: vaga!.cargoId, salarioCentavos: vaga!.salarioCentavos, tipoContrato: vaga!.tipoContrato, dataAdmissao: a.dataAdmissao, status: "ATIVO", dados: a.dados as Prisma.InputJsonValue } });
    await tx.rhRegraEscala.create({ data: { colaboradorId: colaborador.id, tipo: jornada.tipoEscala!, horaEntrada: jornada.entrada, horaSaida: jornada.saida, intervaloMin: jornada.intervaloMin, folgaFixa: jornada.folgas?.[0] ?? null, folgaFixa2: jornada.folgas?.[1] ?? null,
      // 12x36 começa em trabalho na data de admissão; o acordo escrito é registrado na tela de Escalas.
      inicio12x36: jornada.tipoEscala === "12X36" ? "TRABALHO" : null, semanasDomingo: [], vigenteDesde: colunaDataDeDia(dataAdmissao), criadoPorId: sessao.userId } });
    await tx.rhAdmissao.update({ where: { id }, data: { status: "CONCLUIDO", concluidoEm: new Date(), colaboradorId: colaborador.id, versao: { increment: 1 } } });
    await evento(tx, id, "CONCLUIDA", "Admissão concluída: colaborador ativo e regra de escala criados", sessao, operacaoId);
    await auditarRh(tx, sessao, { recurso: "rh.admissoes", acao: "ADMISSAO_CONCLUIDA", entidade: "RhAdmissao", entidadeId: id, resumo: `Admissão concluída: ${a.nome}`, categoria: "CRITICA", antes: { status: a.status }, depois: { status: "CONCLUIDO" } });
    return { pendencias: [] as Pendencia[], colaboradorId: colaborador.id };
  });
}

/** Cancelar: motivo, links revogados na hora, todos os arquivos apagados e data para anonimizar o resto. */
export async function cancelarAdmissao(sessao: SessaoAtual, id: string, motivo: string) {
  const texto = textoLimpo(motivo, 500) ?? "";
  if (texto.length < 10) falhar("Escreva o motivo com pelo menos 10 caracteres.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.admissoes", "excluir");
    const a = await travar(tx, id);
    if (!podeIr(a.status as StatusAdmissao, "CANCELADO")) falhar("Admissão concluída ou já cancelada não se cancela.");
    const agora = new Date(), config = await configuracaoRh(tx);
    await tx.rhLinkAdmissao.updateMany({ where: { admissaoId: id, revogadoEm: null }, data: { revogadoEm: agora } });
    await apagarArquivo(tx, { admissaoId: id });
    await tx.rhAdmissao.update({ where: { id }, data: { status: "CANCELADO", canceladoEm: agora, motivoCancelamento: texto, anonimizarEm: new Date(agora.getTime() + config.diasAnonimizar * 86_400_000), versao: { increment: 1 } } });
    await evento(tx, id, "CANCELADA", "Admissão cancelada: link revogado e arquivos apagados", sessao);
    await auditarRh(tx, sessao, { recurso: "rh.admissoes", acao: "ADMISSAO_CANCELADA", entidade: "RhAdmissao", entidadeId: id, resumo: `Admissão cancelada: ${a.nome}`, categoria: "CRITICA", antes: { status: a.status }, depois: { status: "CANCELADO" } });
    return {};
  });
}

/** No prazo da política, os dados pessoais da admissão cancelada são anonimizados; fica o mínimo para auditoria. */
export async function anonimizarVencidas(agora = new Date()) {
  const vencidas = await prisma.rhAdmissao.findMany({ where: { status: "CANCELADO", anonimizadoEm: null, anonimizarEm: { lte: agora } }, select: { id: true }, take: 50 });
  for (const { id } of vencidas) await prisma.$transaction([
    prisma.rhArquivoAdmissao.updateMany({ where: { admissaoId: id, apagadoEm: null }, data: { dados: null, apagadoEm: agora } }),
    prisma.rhAdmissao.update({ where: { id }, data: { nome: "Anonimizado", celular: "", email: null, cpf: null, dados: {}, jornada: {}, salarioCentavos: 0, anonimizadoEm: agora } }),
  ]);
  return vencidas.length;
}

/** Arquivo para o painel: só depois de conferir sessão e permissão na rota. O ASO exige a permissão de saúde. */
export async function arquivoDaAdmissao(id: string, arquivoId: string) {
  const arquivo = await prisma.rhArquivoAdmissao.findFirst({ where: { id: arquivoId, admissaoId: id, apagadoEm: null }, select: { tipo: true, nome: true, mime: true, dados: true, admissao: { select: { nome: true, status: true } } } });
  if (!arquivo?.dados || arquivo.admissao.status === "CANCELADO") return null;
  return { tipo: arquivo.tipo, mime: arquivo.mime, dados: arquivo.dados, nome: nomeArquivoGrazing(`Admissão - ${ROTULO_DOC[arquivo.tipo as TipoDocAdmissao] ?? "Documento"}`, arquivo.nome.split(".").pop() ?? "", arquivo.admissao.nome) };
}

/** Pacote da contabilidade: ZIP com resumo e todos os originais. Sem um original, não sai. */
export async function pacoteDaContabilidade(id: string) {
  const a = await prisma.rhAdmissao.findUnique({ where: { id }, select: { nome: true, cpf: true, status: true, salarioCentavos: true, tipoContrato: true, dataAdmissao: true, jornada: true, dados: true, celular: true, email: true, cargo: { select: { nome: true, setor: true } },
    arquivos: { where: { apagadoEm: null }, select: { tipo: true, nome: true, dados: true, sha256: true } } } });
  if (!a || a.status === "CANCELADO") return null;
  if (a.arquivos.some(x => !x.dados)) throw new ErroRh("Pacote incompleto: falta um arquivo original.");
  const zip = new JSZip(), j = a.jornada as Jornada, d = a.dados as DadosCandidato, moeda = (a.salarioCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const linhas = [`Admissão — ${a.nome}`, "", `CPF: ${a.cpf ?? ""}`, `Cargo: ${a.cargo.nome} (${a.cargo.setor})`, `Salário: ${moeda}`, `Contrato: ${ROTULO_CONTRATO[a.tipoContrato as keyof typeof ROTULO_CONTRATO] ?? a.tipoContrato}`, `Data de admissão: ${diaDeColunaData(a.dataAdmissao).split("-").reverse().join("/")}`,
    `Jornada: ${j.tipoEscala ?? ""}, ${j.entrada ?? ""} às ${j.saida ?? ""}, intervalo de ${j.intervaloMin ?? ""} min, ${j.cargaSemanal ?? ""} h semanais, ${j.horasMensais ?? ""} mensais`, `Jornada confirmada com: ${j.fonteConfirmacao ?? ""}`,
    `Celular: ${a.celular}`, `E-mail: ${a.email ?? ""}`, `Nascimento: ${d.dataNascimento ?? ""}`, `PIS: ${d.primeiroEmprego ? "primeiro emprego" : d.pis ?? ""}`,
    `Endereço: ${[d.endereco?.rua, d.endereco?.numero, d.endereco?.complemento, d.endereco?.bairro, d.endereco?.cidade, d.endereco?.uf, d.endereco?.cep].filter(Boolean).join(", ")}`,
    `Banco/PIX: ${d.banco?.pixChave ? `PIX ${d.banco.pixTipo ?? ""} ${d.banco.pixChave}` : [d.banco?.banco, d.banco?.agencia, d.banco?.conta].filter(Boolean).join(" / ")}`,
    `Título de eleitor: ${[d.tituloEleitor?.numero, d.tituloEleitor?.zona, d.tituloEleitor?.secao].filter(Boolean).join(" / ")}`,
    `Dependentes: ${(d.dependentes ?? []).map(x => `${x.nome ?? ""} (${x.parentesco ?? ""}, ${x.nascimento ?? ""})`).join("; ") || "nenhum"}`, "", "Arquivos (SHA-256):", ...a.arquivos.map(x => `${x.tipo} — ${x.sha256}`)];
  zip.file("Resumo.txt", linhas.join("\r\n"));
  const usados = new Map<string, number>();
  for (const arquivo of a.arquivos) { const n = (usados.get(arquivo.nome) ?? 0) + 1; usados.set(arquivo.nome, n); zip.file(n === 1 ? arquivo.nome : arquivo.nome.replace(/(\.\w+)$/, ` ${n}$1`), arquivo.dados!); }
  return { dados: await zip.generateAsync({ type: "uint8array" }), nome: nomeArquivoGrazing("Admissão - Pacote da contabilidade", "zip", a.nome) };
}

// ───────────── link público do candidato ─────────────

export type AdmissaoPublica = { nome: string; cargo: string; dataAdmissao: string; expiraEm: string; dados: DadosCandidato; arquivos: { id: string; tipo: string }[]; exigirTitulo: boolean };
type LeituraLink = { ok: true; admissao: AdmissaoCarregada; linkId: string; expiraEm: Date } | { ok: false; mensagem: string };

/** Toda leitura e escrita pública confere na hora: link existe, não venceu, não foi revogado nem usado, e a admissão está pendente. */
async function lerLink(tx: Tx, token: string, travarLinha = true): Promise<LeituraLink> {
  const recusa = { ok: false as const, mensagem: MENSAGEM_LINK_RECUSADO };
  if (typeof token !== "string" || !TOKEN_PUBLICO.test(token)) return recusa;
  const link = await tx.rhLinkAdmissao.findUnique({ where: { tokenHash: sha256(token) } });
  if (!link) return recusa;
  if (travarLinha) await tx.$queryRaw`SELECT "id" FROM "RhAdmissao" WHERE "id" = ${link.admissaoId} FOR UPDATE`;
  const admissao = await tx.rhAdmissao.findUnique({ where: { id: link.admissaoId }, select: SELECAO_PENDENCIAS });
  const validade = validarLink(link, admissao as { status: StatusAdmissao; preenchidoEm?: unknown } | null, new Date());
  // O motivo real fica só no log do servidor, sem o token.
  if (!validade.ok) { console.info("[rh] link de admissão recusado:", validade.motivo); return recusa; }
  return { ok: true, admissao: admissao!, linkId: link.id, expiraEm: link.expiraEm };
}

/** Limite de requisições por link, persistente (janela de 10 minutos). */
async function limitar(tx: Tx, token: string, maximo: number) {
  const chave = `rh-admissao:${sha256(token).slice(0, 32)}`, agora = new Date(), inicio = new Date(agora.getTime() - 600_000);
  const atual = await tx.limiteAutenticacao.findUnique({ where: { chave } });
  if (!atual || atual.inicioEm < inicio) { await tx.limiteAutenticacao.upsert({ where: { chave }, create: { chave, inicioEm: agora, ultimaEm: agora }, update: { tentativas: 1, inicioEm: agora, ultimaEm: agora } }); return; }
  if (atual.tentativas >= maximo) falhar("Muitas tentativas em pouco tempo. Aguarde alguns minutos.");
  await tx.limiteAutenticacao.update({ where: { chave }, data: { tentativas: { increment: 1 }, ultimaEm: agora } });
}

export async function lerAdmissaoPublica(token: string): Promise<{ admissao: AdmissaoPublica } | { erro: string }> {
  return prisma.$transaction(async tx => {
    const leitura = await lerLink(tx, token, false);
    if (!leitura.ok) return { erro: leitura.mensagem };
    const a = leitura.admissao, { exigirTituloEleitor } = await configuracaoRh(tx);
    // O próprio rascunho volta para quem tem o link; salário, status e dados do RH nunca saem por aqui.
    return { admissao: { nome: a.nome.split(" ")[0], cargo: a.cargo.nome, dataAdmissao: diaDeColunaData(a.dataAdmissao), expiraEm: leitura.expiraEm.toISOString(), dados: { ...(a.dados as DadosCandidato), cpf: a.cpf ?? "" },
      arquivos: a.arquivos.filter(x => (TIPOS_DOC_CANDIDATO as readonly string[]).includes(x.tipo)).map(x => ({ id: x.id, tipo: x.tipo })), exigirTitulo: exigirTituloEleitor } };
  });
}

export async function salvarRascunhoPublico(token: string, campos: unknown) {
  return prisma.$transaction(async tx => {
    await limitar(tx, token, 400);
    const leitura = await lerLink(tx, token);
    if (!leitura.ok) return { erro: leitura.mensagem };
    const { aceitos } = sanitizarRascunho(campos), cpf = digitos(aceitos.cpf);
    delete aceitos.cpf;
    // CPF em uso recebe a mensagem genérica: nunca nome, cargo ou situação de outra pessoa.
    if (cpf.length === 11 && (!cpfValido(cpf) || await cpfEmUso(tx, cpf, leitura.admissao.id))) return { erro: MENSAGEM_CPF_INDISPONIVEL };
    await tx.rhAdmissao.update({ where: { id: leitura.admissao.id }, data: { dados: { ...(leitura.admissao.dados as object), ...aceitos } as Prisma.InputJsonValue, ...(cpf.length === 11 ? { cpf } : {}) } });
    return { ok: true as const };
  });
}

export async function anexarPublico(token: string, tipo: string, arquivo: ArquivoEntrada) {
  if (!(TIPOS_DOC_CANDIDATO as readonly string[]).includes(tipo)) return { erro: "Documento inválido." };
  return prisma.$transaction(async tx => {
    await limitar(tx, token, 60);
    const leitura = await lerLink(tx, token);
    if (!leitura.ok) return { erro: leitura.mensagem };
    const salvo = await gravarArquivo(tx, leitura.admissao.id, tipo as TipoDocAdmissao, arquivo, "CANDIDATO");
    return { ok: true as const, id: salvo.id };
  }, { timeout: 30_000 });
}

export async function removerArquivoPublico(token: string, arquivoId: string) {
  return prisma.$transaction(async tx => {
    await limitar(tx, token, 60);
    const leitura = await lerLink(tx, token);
    if (!leitura.ok) return { erro: leitura.mensagem };
    // Só o que o próprio candidato enviou por este processo.
    await apagarArquivo(tx, { id: String(arquivoId).slice(0, 40), admissaoId: leitura.admissao.id, origem: "CANDIDATO" });
    return { ok: true as const };
  });
}

export async function enviarPublico(token: string) {
  return prisma.$transaction(async tx => {
    await limitar(tx, token, 30);
    const leitura = await lerLink(tx, token);
    if (!leitura.ok) return { erro: leitura.mensagem };
    const { exigirTituloEleitor } = await configuracaoRh(tx);
    if (!leitura.admissao.cpf || await cpfEmUso(tx, leitura.admissao.cpf, leitura.admissao.id)) return leitura.admissao.cpf ? { erro: MENSAGEM_CPF_INDISPONIVEL } : { camposFaltantes: [{ chave: "cpf", texto: "CPF válido" }] };
    const r = await registrarEnvio(tx, leitura.admissao, "CANDIDATO", null, exigirTituloEleitor);
    return r.camposFaltantes.length ? { camposFaltantes: r.camposFaltantes } : { ok: true as const };
  });
}
