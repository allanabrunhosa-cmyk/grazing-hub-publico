import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { SessaoAtual } from "@/lib/session";
import { nomeArquivoGrazing } from "@/lib/nome-arquivo";
import { cpfValido, digitos, mascararCpf, problemaDoArquivo, tipoDoArquivo } from "./admissao-dominio";
import { auditarRh, configuracaoRh, exigirNaTransacao, limitarPublico, sha256, textoLimpo, TOKEN_PUBLICO } from "./comum";
import { colunaDataDeDia, diaDeColunaData, diaValido, falhar, hojeCivilRh } from "./datas";
import {
  AVISOS, ETAPA_DO_ANEXO, ETAPAS, MOTIVOS_AUSENCIA, POLITICA_PADRAO, ROTULO_ANEXO, ROTULO_ETAPA, ROTULO_TIPO, STATUS_QUE_ABREM_DESLIGAMENTO, TIPOS_DESLIGAMENTO, VERSAO_RECIBO,
  conferirCodigo, corteDeAcesso, documentosDaEntrega, gerarCodigo, hashRecibo, novoToken, podeAlterarAnexo, podeAlterarCondicoes, podeAvancar, prazoPagamento, situacaoPrazo, terminoDoContrato, validadeDaEntrega, validarAssinatura,
  type Bloqueio, type ChaveAnexo, type DocumentoRecibo, type Etapa, type PoliticaDesligamento, type Processo, type RegraPrazo, type SituacaoPrazo, type TipoDesligamento,
} from "./desligamento-dominio";

// Serviço do desligamento. As travas de etapa, prazo, código e hash do recibo ficam em
// `desligamento-dominio.ts`; aqui ficam leitura, autorização, travas de linha, gravação e auditoria.
type Tx = Prisma.TransactionClient;
export const MENSAGEM_RECIBO_RECUSADO = "Este link não abre mais. Peça um novo ao RH.";
export const TEXTO_ACEITE = "Declaro que recebi e li os documentos da minha rescisão listados neste recibo. Esta confirmação registra o recebimento dos documentos e não significa concordância com os valores.";
const CANAIS = ["EMAIL", "WHATSAPP", "TELEFONE", "OUTRO"] as const;
const OPERACAO = /^[a-zA-Z0-9-]{8,80}$/;
const brasil = (d: string | null) => d ? d.split("-").reverse().join("/") : "";

const SELECAO = {
  id: true, colaboradorId: true, nome: true, cpf: true, cargo: true, statusAnterior: true, tipo: true, tipoAviso: true, diasAviso: true, inicioAviso: true, dataDesligamento: true, motivo: true, justaCausa: true,
  valorLiquidoCentavos: true, multaFgtsCentavos: true, prazoInformado: true, chavePix: true, etapa: true, versao: true, pedidoContadorEm: true, pedidoContadorCanal: true, acessoRevogarApos: true, acessoExcecaoMotivo: true,
  acessoRevogadoEm: true, vinculoEncerradoEm: true, pagoEm: true, canceladoEm: true, motivoCancelamento: true, createdAt: true,
  anexos: { where: { removidoEm: null }, orderBy: { createdAt: "asc" as const }, select: { id: true, chave: true, nome: true, mime: true, tamanho: true, sha256: true, createdAt: true } },
  entregas: { orderBy: { createdAt: "desc" as const }, select: { id: true, documentos: true, expiraEm: true, enviadoEm: true, revogadoEm: true, verificadoEm: true, assinadoEm: true, reciboHash: true, evidencia: true, createdAt: true } },
} satisfies Prisma.RhDesligamentoSelect;
type Carregado = Prisma.RhDesligamentoGetPayload<{ select: typeof SELECAO }>;

export async function politicaRh(cliente: Tx | typeof prisma = prisma): Promise<PoliticaDesligamento> {
  const [config, feriados] = [await configuracaoRh(cliente), await cliente.rhFeriado.findMany({ select: { data: true } })];
  const regra = (config.regraPrazoRescisao ?? {}) as Partial<RegraPrazo>;
  return { ...POLITICA_PADRAO, regraPrazo: { dias: Number(regra.dias) || 10, contagem: regra.contagem === "UTEIS" ? "UTEIS" : "CORRIDOS", diaSemExpediente: regra.diaSemExpediente === "ANTECIPAR" || regra.diaSemExpediente === "ADIAR" ? regra.diaSemExpediente : "MANTER", feriados: feriados.map(f => diaDeColunaData(f.data)) },
    aceitaAusencia: { selfie: config.aceitaAusenciaSelfie, local: config.aceitaAusenciaLocal } };
}

const dataOuNulo = (d: Date | null) => d ? diaDeColunaData(d) : null;
function processoDe(d: Carregado): Processo {
  const anexos: Processo["anexos"] = {};
  for (const a of d.anexos) anexos[a.chave as ChaveAnexo] = { sha256: a.sha256, nome: a.nome, bytes: a.tamanho };
  return { id: d.id, etapa: d.etapa as Etapa, tipo: d.tipo, tipoAviso: d.tipoAviso, inicioAviso: dataOuNulo(d.inicioAviso), diasAviso: d.diasAviso, dataDesligamento: dataOuNulo(d.dataDesligamento),
    justaCausa: d.justaCausa as Processo["justaCausa"], valorLiquidoCentavos: d.valorLiquidoCentavos, multaFgtsCentavos: d.multaFgtsCentavos, chavePix: d.chavePix, pagoEm: d.pagoEm, pedidoContadorEm: d.pedidoContadorEm, anexos,
    entregas: d.entregas.map(e => ({ enviadoEm: e.enviadoEm, revogadoEm: e.revogadoEm, assinadoEm: e.assinadoEm, documentos: e.documentos as { sha256: string }[] })) };
}
const proximaEtapa = (etapa: string) => { const i = (ETAPAS as readonly string[]).indexOf(etapa); return i >= 0 && i < ETAPAS.length - 1 ? ETAPAS[i + 1] : null; };
function prazoDe(d: Carregado, politica: PoliticaDesligamento, hoje: string) {
  const prazo = prazoPagamento(terminoDoContrato(processoDe(d)), politica.regraPrazo, dataOuNulo(d.prazoInformado));
  return { prazo, ...(["CONCLUIDO", "CANCELADO"].includes(d.etapa) ? { situacao: "SEM_DATA" as SituacaoPrazo, diasRestantes: null } : situacaoPrazo(prazo, hoje)) };
}

export type DesligamentoQuadro = { id: string; nome: string; cargo: string; tipo: string; etapa: Etapa; prazo: string | null; situacao: SituacaoPrazo; diasRestantes: number | null; faltam: number; reciboAssinado: boolean };
/** `manutencao: false` é para consulta em transação somente leitura (MCP): não aplica cortes de acesso vencidos. */
export async function consultarDesligamentos({ manutencao = true } = {}): Promise<DesligamentoQuadro[]> {
  if (manutencao) await aplicarCortesVencidos();
  const [lista, politica] = [await prisma.rhDesligamento.findMany({ orderBy: { createdAt: "desc" }, take: 300, select: SELECAO }), await politicaRh()];
  const hoje = hojeCivilRh();
  return lista.map(d => { const proxima = proximaEtapa(d.etapa);
    return { id: d.id, nome: d.nome, cargo: d.cargo ?? "", tipo: ROTULO_TIPO[d.tipo as TipoDesligamento] ?? d.tipo, etapa: d.etapa as Etapa, ...prazoDe(d, politica, hoje), faltam: proxima ? podeAvancar(processoDe(d), proxima, { politica }).bloqueios.length : 0, reciboAssinado: d.entregas.some(e => e.assinadoEm) }; });
}

export type DetalheDesligamento = {
  id: string; versao: number; colaboradorId: string; nome: string; cpfMascarado: string; cargo: string; etapa: Etapa; tipo: string; tipoAviso: string; diasAviso: number | null; inicioAviso: string; dataDesligamento: string; motivo: string;
  justaCausa: { alinea: string; dataFato: string; descricao: string }; valorLiquidoCentavos: number | null; multaFgtsCentavos: number | null; prazoInformado: string; chavePix: string; termino: string | null;
  prazo: string | null; situacao: SituacaoPrazo; diasRestantes: number | null; proxima: Etapa | null; bloqueios: Bloqueio[]; condicoesEditaveis: boolean; documentoDoTipo: ChaveAnexo | null;
  pedidoContador: { em: string; canal: string } | null; acesso: { revogadoEm: string | null; revogarApos: string | null; motivo: string }; vinculoEncerradoEm: string | null; pagoEm: string | null; motivoCancelamento: string;
  anexos: { id: string; chave: ChaveAnexo; rotulo: string; nome: string; tamanho: number; enviadoEm: string; travado: string }[];
  entregas: { id: string; documentos: string[]; expiraEm: string; estado: "ASSINADO" | "REVOGADO" | "EXPIRADO" | "ABERTO"; assinadoEm: string | null; reciboHash: string; temSelfie: boolean; ausencias: string[]; local: string }[];
  eventos: { id: string; tipo: string; resumo: string; ator: string; em: string }[]; temEmail: boolean;
};
export async function detalheDesligamento(id: string): Promise<DetalheDesligamento | null> {
  const d = await prisma.rhDesligamento.findUnique({ where: { id }, select: SELECAO });
  if (!d) return null;
  const politica = await politicaRh(), p = processoDe(d), hoje = hojeCivilRh(), proxima = proximaEtapa(d.etapa), agora = Date.now();
  const eventos = await prisma.rhEventoDesligamento.findMany({ where: { desligamentoId: id }, orderBy: { createdAt: "desc" }, take: 80 });
  const colaborador = await prisma.rhColaborador.findUnique({ where: { id: d.colaboradorId }, select: { email: true } });
  const jc = (d.justaCausa ?? {}) as { alinea?: string; dataFato?: string; descricao?: string };
  const tipoValido = (TIPOS_DESLIGAMENTO as readonly string[]).includes(d.tipo);
  return {
    id: d.id, versao: d.versao, colaboradorId: d.colaboradorId, nome: d.nome, cpfMascarado: mascararCpf(d.cpf), cargo: d.cargo ?? "", etapa: d.etapa as Etapa, tipo: d.tipo, tipoAviso: d.tipoAviso ?? "", diasAviso: d.diasAviso,
    inicioAviso: dataOuNulo(d.inicioAviso) ?? "", dataDesligamento: dataOuNulo(d.dataDesligamento) ?? "", motivo: d.motivo ?? "", justaCausa: { alinea: jc.alinea ?? "", dataFato: jc.dataFato ?? "", descricao: jc.descricao ?? "" },
    valorLiquidoCentavos: d.valorLiquidoCentavos, multaFgtsCentavos: d.multaFgtsCentavos, prazoInformado: dataOuNulo(d.prazoInformado) ?? "", chavePix: d.chavePix ?? "", termino: terminoDoContrato(p), ...prazoDe(d, politica, hoje),
    proxima, bloqueios: proxima ? podeAvancar(p, proxima, { politica }).bloqueios : [], condicoesEditaveis: podeAlterarCondicoes(p).ok, documentoDoTipo: tipoValido ? politica.documentoDoTipo[d.tipo as TipoDesligamento] ?? null : null,
    pedidoContador: d.pedidoContadorEm ? { em: d.pedidoContadorEm.toISOString(), canal: d.pedidoContadorCanal ?? "" } : null,
    acesso: { revogadoEm: d.acessoRevogadoEm?.toISOString() ?? null, revogarApos: dataOuNulo(d.acessoRevogarApos), motivo: d.acessoExcecaoMotivo ?? "" },
    vinculoEncerradoEm: d.vinculoEncerradoEm?.toISOString() ?? null, pagoEm: d.pagoEm?.toISOString() ?? null, motivoCancelamento: d.motivoCancelamento ?? "",
    anexos: d.anexos.map(a => ({ id: a.id, chave: a.chave as ChaveAnexo, rotulo: ROTULO_ANEXO[a.chave as ChaveAnexo] ?? a.chave, nome: a.nome, tamanho: a.tamanho, enviadoEm: a.createdAt.toISOString(), travado: podeAlterarAnexo(p, a.chave as ChaveAnexo).bloqueios[0]?.mensagem ?? "" })),
    entregas: d.entregas.map(e => { const ev = (e.evidencia ?? {}) as { selfieSha256?: string; ausencias?: Record<string, string>; local?: { lat: number; lng: number; precisao: number } | null };
      return { id: e.id, documentos: (e.documentos as { chave: ChaveAnexo }[]).map(x => ROTULO_ANEXO[x.chave] ?? x.chave), expiraEm: e.expiraEm.toISOString(), estado: e.assinadoEm ? "ASSINADO" as const : e.revogadoEm ? "REVOGADO" as const : e.expiraEm.getTime() <= agora ? "EXPIRADO" as const : "ABERTO" as const,
        assinadoEm: e.assinadoEm?.toISOString() ?? null, reciboHash: e.reciboHash ?? "", temSelfie: !!ev.selfieSha256, ausencias: Object.entries(ev.ausencias ?? {}).map(([campo, motivo]) => `${campo === "selfie" ? "Selfie" : "Localização"}: ${motivo}`), local: ev.local ? `${ev.local.lat.toFixed(5)}, ${ev.local.lng.toFixed(5)} (±${Math.round(ev.local.precisao)} m)` : "" }; }),
    eventos: eventos.map(e => ({ id: e.id, tipo: e.tipo, resumo: e.resumo, ator: e.atorNome ?? "Colaborador", em: e.createdAt.toISOString() })), temEmail: !!colaborador?.email,
  };
}

// ───────────── escrita interna ─────────────

async function travar(tx: Tx, id: string, versao?: number) {
  const linhas = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "RhDesligamento" WHERE "id" = ${id} FOR UPDATE`;
  if (!linhas.length) falhar("Desligamento não encontrado.");
  const d = (await tx.rhDesligamento.findUnique({ where: { id }, select: SELECAO }))!;
  if (versao !== undefined && d.versao !== versao) falhar("Este processo mudou em outra aba. Recarregue antes de continuar.");
  return d;
}
async function evento(tx: Tx, desligamentoId: string, tipo: string, resumo: string, sessao: SessaoAtual | null, operacaoId?: string) {
  await tx.rhEventoDesligamento.create({ data: { desligamentoId, tipo, resumo: resumo.slice(0, 240), atorId: sessao?.userId, atorNome: sessao?.nome.slice(0, 120), operacaoId } });
}
const tocar = (tx: Tx, id: string, dados: Prisma.RhDesligamentoUncheckedUpdateInput = {}) => tx.rhDesligamento.update({ where: { id }, data: { ...dados, versao: { increment: 1 } } });

/** Corta a conta do HUB vinculada ao colaborador. Conta de administrador nunca é desativada sozinha. */
async function cortarAcesso(tx: Tx, d: { id: string; colaboradorId: string }, sessao: SessaoAtual | null) {
  const colaborador = await tx.rhColaborador.findUnique({ where: { id: d.colaboradorId }, select: { usuarioId: true } });
  const usuario = colaborador?.usuarioId ? await tx.usuario.findUnique({ where: { id: colaborador.usuarioId }, select: { id: true, ativo: true, perfilAcesso: { select: { sistema: true } } } }) : null;
  if (usuario?.perfilAcesso?.sistema === "ADMINISTRADOR") { await evento(tx, d.id, "ACESSO_PENDENTE", "A conta vinculada é de administrador: revogue o acesso em Usuários & Permissões", sessao); return; }
  if (usuario?.ativo) await tx.usuario.update({ where: { id: usuario.id }, data: { ativo: false, sessaoVersao: { increment: 1 } } });
  await tx.rhDesligamento.update({ where: { id: d.id }, data: { acessoRevogadoEm: new Date(), acessoRevogarApos: null } });
  await evento(tx, d.id, "ACESSO_REVOGADO", usuario ? "Acesso ao HUB revogado" : "Colaborador sem conta de acesso no HUB", sessao);
}

/** Exceções de acesso vencidas são cortadas na primeira consulta do dia seguinte ao limite. */
export async function aplicarCortesVencidos() {
  const vencidos = await prisma.rhDesligamento.findMany({ where: { acessoRevogadoEm: null, acessoRevogarApos: { lt: colunaDataDeDia(hojeCivilRh()) }, etapa: { not: "CANCELADO" } }, select: { id: true } });
  for (const { id } of vencidos) await prisma.$transaction(async tx => { const d = await travar(tx, id); if (!d.acessoRevogadoEm && d.acessoRevogarApos && d.etapa !== "CANCELADO") await cortarAcesso(tx, d, null); });
}

// ───────────── operações do RH ─────────────

export type EntradaAbertura = { colaboradorId: string; tipo: string; motivo: string; excecaoAcesso?: { ate: string; motivo: string } | null };
/** Abre o processo, marca o colaborador como "em desligamento" e corta o acesso na hora (ou na data da exceção). */
export async function abrirDesligamento(sessao: SessaoAtual, entrada: EntradaAbertura) {
  if (!(TIPOS_DESLIGAMENTO as readonly string[]).includes(entrada.tipo)) falhar("Escolha o tipo de desligamento.");
  const motivo = textoLimpo(entrada.motivo, 500), corte = corteDeAcesso(hojeCivilRh(), entrada.excecaoAcesso ?? null);
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "adicionar");
    const linhas = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "RhColaborador" WHERE "id" = ${String(entrada.colaboradorId)} FOR UPDATE`;
    const c = linhas.length ? await tx.rhColaborador.findUnique({ where: { id: linhas[0].id }, select: { id: true, nome: true, cpf: true, status: true, usuarioId: true, dados: true, cargo: { select: { nome: true } } } }) : null;
    if (!c) falhar("Colaborador não encontrado.");
    if (c.usuarioId === sessao.userId) falhar("Ninguém abre o próprio desligamento.");
    if (!STATUS_QUE_ABREM_DESLIGAMENTO.includes(c.status)) falhar("Este colaborador já está em desligamento ou desligado.");
    const pix = (c.dados as { banco?: { pixChave?: string } } | null)?.banco?.pixChave;
    const d = await tx.rhDesligamento.create({ data: { colaboradorId: c.id, nome: c.nome, cpf: c.cpf, cargo: c.cargo?.nome ?? null, statusAnterior: c.status, tipo: entrada.tipo, motivo, chavePix: typeof pix === "string" ? pix.slice(0, 160) : null, criadoPorId: sessao.userId,
      acessoRevogarApos: corte.imediato ? null : colunaDataDeDia(corte.revogarApos), acessoExcecaoMotivo: corte.imediato ? null : corte.motivo.slice(0, 240) } });
    await tx.rhColaborador.update({ where: { id: c.id }, data: { status: "EM_DESLIGAMENTO", versao: { increment: 1 } } });
    await evento(tx, d.id, "ABERTO", `Desligamento aberto: ${ROTULO_TIPO[entrada.tipo as TipoDesligamento]}`, sessao);
    if (corte.imediato) await cortarAcesso(tx, d, sessao);
    else await evento(tx, d.id, "ACESSO_EXCECAO", `Acesso mantido até ${brasil(corte.revogarApos)}: ${corte.motivo}`, sessao);
    await auditarRh(tx, sessao, { recurso: "rh.desligamentos", acao: "DESLIGAMENTO_ABERTO", entidade: "RhDesligamento", entidadeId: d.id, resumo: `Desligamento aberto: ${c.nome}`, categoria: "CRITICA", depois: { tipo: entrada.tipo, acessoImediato: corte.imediato } });
    return { id: d.id };
  });
}

export type EntradaCondicoes = { tipo: string; tipoAviso: string; diasAviso: number | null; inicioAviso: string; dataDesligamento: string; motivo: string; justaCausa: { alinea: string; dataFato: string; descricao: string } };
/** Tipo, aviso e datas. Travam depois que o contador emitiu documentos ou o link foi enviado. */
export async function salvarCondicoes(sessao: SessaoAtual, id: string, versao: number, e: EntradaCondicoes) {
  if (!(TIPOS_DESLIGAMENTO as readonly string[]).includes(e.tipo)) falhar("Escolha o tipo de desligamento.");
  if (e.tipoAviso && !(AVISOS as readonly string[]).includes(e.tipoAviso)) falhar("Aviso prévio inválido.");
  const trabalhado = e.tipoAviso === "TRABALHADO";
  if (e.diasAviso != null && (!Number.isSafeInteger(e.diasAviso) || e.diasAviso < 1 || e.diasAviso > 90)) falhar("Dias de aviso entre 1 e 90, conforme o contador.");
  for (const [nome, valor] of [["Início do aviso", e.inicioAviso], ["Data de desligamento", e.dataDesligamento], ["Data do fato", e.justaCausa?.dataFato]] as const) if (valor && !diaValido(valor)) falhar(`${nome}: data inválida.`);
  const justa = e.tipo === "COM_JUSTA_CAUSA" ? { alinea: textoLimpo(e.justaCausa?.alinea, 40) ?? "", dataFato: e.justaCausa?.dataFato ?? "", descricao: textoLimpo(e.justaCausa?.descricao, 1000) ?? "" } : null;
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const d = await travar(tx, id, versao), travas = podeAlterarCondicoes(processoDe(d));
    if (!travas.ok) falhar("As condições não mudam mais: o contador já emitiu documentos, há valor lançado ou o link foi enviado. Para corrigir, reabra o processo.");
    await tocar(tx, id, { tipo: e.tipo, tipoAviso: e.tipoAviso || null, diasAviso: trabalhado ? e.diasAviso : null, inicioAviso: trabalhado && e.inicioAviso ? colunaDataDeDia(e.inicioAviso) : null,
      dataDesligamento: !trabalhado && e.dataDesligamento ? colunaDataDeDia(e.dataDesligamento) : null, motivo: textoLimpo(e.motivo, 500), justaCausa: justa ?? Prisma.DbNull });
    await evento(tx, id, "CONDICOES", "Tipo, aviso e datas atualizados", sessao);
    return {};
  });
}

export type EntradaValores = { valorLiquidoCentavos: number | null; multaFgtsCentavos: number | null; prazoInformado: string; chavePix: string };
/** Valores como vieram do contador. O sistema não calcula verbas. */
export async function salvarValores(sessao: SessaoAtual, id: string, versao: number, e: EntradaValores) {
  for (const v of [e.valorLiquidoCentavos, e.multaFgtsCentavos]) if (v != null && (!Number.isSafeInteger(v) || v < 0 || v > 1_000_000_000)) falhar("Valor inválido.");
  if (e.prazoInformado && !diaValido(e.prazoInformado)) falhar("Prazo informado: data inválida.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const d = await travar(tx, id, versao);
    if (d.etapa !== "RETORNO_CONTABILIDADE") falhar(`Os valores são lançados na etapa ${ROTULO_ETAPA.RETORNO_CONTABILIDADE}.`);
    await tocar(tx, id, { valorLiquidoCentavos: e.valorLiquidoCentavos, multaFgtsCentavos: e.multaFgtsCentavos, prazoInformado: e.prazoInformado ? colunaDataDeDia(e.prazoInformado) : null, chavePix: textoLimpo(e.chavePix, 160) });
    await evento(tx, id, "VALORES", "Valores e prazo do contador lançados", sessao);
    await auditarRh(tx, sessao, { recurso: "rh.desligamentos", acao: "DESLIGAMENTO_VALORES", entidade: "RhDesligamento", entidadeId: id, resumo: `Valores da rescisão lançados: ${d.nome}`, antes: { valorLiquidoCentavos: d.valorLiquidoCentavos, multaFgtsCentavos: d.multaFgtsCentavos }, depois: { valorLiquidoCentavos: e.valorLiquidoCentavos, multaFgtsCentavos: e.multaFgtsCentavos } });
    return {};
  });
}

/** Mudar a etapa não avisa ninguém: o pedido ao contador é registrado à parte. */
export async function registrarPedidoContador(sessao: SessaoAtual, id: string, versao: number, canal: string) {
  if (!(CANAIS as readonly string[]).includes(canal)) falhar("Informe por onde o pedido foi feito.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const d = await travar(tx, id, versao);
    if (d.etapa !== "AGUARDANDO_CONTABILIDADE") falhar(`O pedido ao contador é registrado na etapa ${ROTULO_ETAPA.AGUARDANDO_CONTABILIDADE}.`);
    await tocar(tx, id, { pedidoContadorEm: new Date(), pedidoContadorCanal: canal, pedidoContadorPorId: sessao.userId });
    await evento(tx, id, "PEDIDO_CONTADOR", `Pedido ao contador registrado (${canal.toLowerCase()})`, sessao);
    return {};
  });
}

/** Única porta para avançar etapa. Devolve os bloqueios quando falta algo. */
export async function avancarEtapa(sessao: SessaoAtual, id: string, versao: number, etapaNova: string, operacaoId: string) {
  if (!OPERACAO.test(operacaoId)) falhar("Operação inválida.");
  if (!(ETAPAS as readonly string[]).includes(etapaNova)) falhar("Etapa desconhecida.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const repetida = await tx.rhEventoDesligamento.findUnique({ where: { operacaoId }, select: { desligamentoId: true } });
    if (repetida) return repetida.desligamentoId === id ? { bloqueios: [] as Bloqueio[] } : falhar("Operação inválida.");
    const d = await travar(tx, id, versao), p = processoDe(d), politica = await politicaRh(tx);
    const r = podeAvancar(p, etapaNova as Etapa, { politica });
    if (!r.ok) return { bloqueios: r.bloqueios };
    const agora = new Date(), extra: Prisma.RhDesligamentoUncheckedUpdateInput = {};
    if (etapaNova === "AGUARDANDO_PAGAMENTO") {
      const termino = terminoDoContrato(p);
      extra.vinculoEncerradoEm = agora;
      await tx.rhColaborador.update({ where: { id: d.colaboradorId }, data: { status: "DESLIGADO", dataDesligamento: termino ? colunaDataDeDia(termino) : null, versao: { increment: 1 } } });
      if (!d.acessoRevogadoEm) await cortarAcesso(tx, d, sessao);
    }
    if (etapaNova === "CONCLUIDO") extra.pagoEm = agora;
    await tocar(tx, id, { ...extra, etapa: etapaNova });
    await evento(tx, id, "ETAPA", `Etapa: ${ROTULO_ETAPA[etapaNova as Etapa]}${etapaNova === "AGUARDANDO_PAGAMENTO" ? " (vínculo encerrado)" : ""}`, sessao, operacaoId);
    await auditarRh(tx, sessao, { recurso: "rh.desligamentos", acao: "DESLIGAMENTO_ETAPA", entidade: "RhDesligamento", entidadeId: id, resumo: `Desligamento de ${d.nome}: ${ROTULO_ETAPA[etapaNova as Etapa]}`, categoria: etapaNova === "AGUARDANDO_PAGAMENTO" ? "CRITICA" : "OPERACIONAL", antes: { etapa: d.etapa }, depois: { etapa: etapaNova } });
    return { bloqueios: [] as Bloqueio[] };
  });
}

/** Cancela antes de encerrar o vínculo: o colaborador volta à situação anterior e os links param. O acesso não é devolvido sozinho. */
export async function cancelarDesligamento(sessao: SessaoAtual, id: string, versao: number, motivoBruto: string) {
  const motivo = textoLimpo(motivoBruto, 500) ?? "";
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "excluir");
    const d = await travar(tx, id, versao), r = podeAvancar(processoDe(d), "CANCELADO", { motivo });
    if (!r.ok) falhar(r.bloqueios[0].mensagem);
    const agora = new Date();
    await tocar(tx, id, { etapa: "CANCELADO", canceladoEm: agora, motivoCancelamento: motivo, acessoRevogarApos: null });
    await tx.rhEntregaDesligamento.updateMany({ where: { desligamentoId: id, assinadoEm: null, revogadoEm: null }, data: { revogadoEm: agora } });
    await tx.rhColaborador.update({ where: { id: d.colaboradorId }, data: { status: d.statusAnterior, versao: { increment: 1 } } });
    await evento(tx, id, "CANCELADO", `Desligamento cancelado: ${motivo}${d.acessoRevogadoEm ? ". O acesso ao HUB continua revogado; reative em Usuários & Permissões se for o caso" : ""}`, sessao);
    await auditarRh(tx, sessao, { recurso: "rh.desligamentos", acao: "DESLIGAMENTO_CANCELADO", entidade: "RhDesligamento", entidadeId: id, resumo: `Desligamento cancelado: ${d.nome}`, categoria: "CRITICA", antes: { etapa: d.etapa } });
    return {};
  });
}

/** Reabre para o Retorno da contabilidade depois de encerrar o vínculo. Exige permissão própria e motivo. */
export async function reabrirDesligamento(sessao: SessaoAtual, id: string, versao: number, motivoBruto: string) {
  const motivo = textoLimpo(motivoBruto, 500) ?? "";
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    await exigirNaTransacao(tx, sessao, "rh.desligamentos.reabrir", "editar");
    const d = await travar(tx, id, versao), r = podeAvancar(processoDe(d), "RETORNO_CONTABILIDADE", { motivo });
    if (!r.ok) falhar(r.bloqueios[0].mensagem);
    const agora = new Date();
    await tocar(tx, id, { etapa: "RETORNO_CONTABILIDADE", pagoEm: null });
    await tx.rhEntregaDesligamento.updateMany({ where: { desligamentoId: id, assinadoEm: null, revogadoEm: null }, data: { revogadoEm: agora } });
    await evento(tx, id, "REABERTO", `Reaberto para correção: ${motivo}`, sessao);
    await auditarRh(tx, sessao, { recurso: "rh.desligamentos.reabrir", acao: "DESLIGAMENTO_REABERTO", entidade: "RhDesligamento", entidadeId: id, resumo: `Desligamento reaberto: ${d.nome}`, categoria: "CRITICA", antes: { etapa: d.etapa } });
    return {};
  });
}

const chaveValida = (chave: string): ChaveAnexo => chave in ETAPA_DO_ANEXO ? chave as ChaveAnexo : falhar("Anexo desconhecido.");
/** Anexa (ou troca) um documento. A versão anterior fica guardada, fora da lista. */
export async function anexarDesligamento(sessao: SessaoAtual, id: string, chaveBruta: string, arquivo: { nome: string; bytes: Uint8Array }) {
  const chave = chaveValida(chaveBruta), problema = problemaDoArquivo(arquivo.bytes);
  if (problema) falhar(problema);
  const tipo = tipoDoArquivo(arquivo.bytes)!, nome = (textoLimpo(arquivo.nome, 150) ?? "documento").replace(/[\\/:*?"<>|]/g, "-");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const d = await travar(tx, id), r = podeAlterarAnexo(processoDe(d), chave, "ENVIAR");
    if (!r.ok) falhar(r.bloqueios[0].mensagem);
    await tx.rhAnexoDesligamento.updateMany({ where: { desligamentoId: id, chave, removidoEm: null }, data: { removidoEm: new Date() } });
    const anexo = await tx.rhAnexoDesligamento.create({ data: { desligamentoId: id, chave, nome, mime: tipo.mime, tamanho: arquivo.bytes.length, sha256: sha256(arquivo.bytes), dados: Buffer.from(arquivo.bytes), enviadoPorId: sessao.userId } });
    await tocar(tx, id);
    await evento(tx, id, "ANEXO", `Anexado: ${ROTULO_ANEXO[chave]}`, sessao);
    return { id: anexo.id };
  }, { timeout: 30_000 });
}
export async function removerAnexoDesligamento(sessao: SessaoAtual, id: string, anexoId: string) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const d = await travar(tx, id), anexo = d.anexos.find(a => a.id === anexoId);
    if (!anexo) falhar("Anexo não encontrado.");
    const r = podeAlterarAnexo(processoDe(d), anexo.chave as ChaveAnexo, "REMOVER");
    if (!r.ok) falhar(r.bloqueios[0].mensagem);
    await tx.rhAnexoDesligamento.update({ where: { id: anexoId }, data: { removidoEm: new Date() } });
    await tocar(tx, id);
    await evento(tx, id, "ANEXO_REMOVIDO", `Removido: ${ROTULO_ANEXO[anexo.chave as ChaveAnexo]}`, sessao);
    return {};
  });
}
export async function arquivoDoDesligamento(id: string, anexoId: string) {
  const a = await prisma.rhAnexoDesligamento.findFirst({ where: { id: anexoId, desligamentoId: id }, select: { chave: true, nome: true, mime: true, dados: true, desligamento: { select: { nome: true } } } });
  return a ? { mime: a.mime, dados: a.dados, nome: nomeArquivoGrazing(`Rescisão - ${ROTULO_ANEXO[a.chave as ChaveAnexo] ?? "Documento"}`, a.nome.split(".").pop() ?? "", a.desligamento.nome) } : null;
}
export async function selfieDaEntrega(id: string, entregaId: string) {
  const e = await prisma.rhEntregaDesligamento.findFirst({ where: { id: entregaId, desligamentoId: id, assinadoEm: { not: null } }, select: { selfie: true, selfieMime: true } });
  return e?.selfie ? { dados: e.selfie, mime: e.selfieMime ?? "image/jpeg" } : null;
}

/** Cria o link de recebimento com os documentos escolhidos (o TRCT sempre vai). Links anteriores sem assinatura param de abrir. */
export async function criarEntrega(sessao: SessaoAtual, id: string, versao: number, chaves: string[]) {
  if (!Array.isArray(chaves) || chaves.length > 12) falhar("Documentos inválidos.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    const d = await travar(tx, id, versao);
    if (!["RETORNO_CONTABILIDADE", "AGUARDANDO_PAGAMENTO"].includes(d.etapa)) falhar("O link de recebimento é criado depois do retorno do contador e antes de concluir.");
    if (!d.cpf) falhar("Cadastre o CPF do colaborador: ele confirma a identidade no link.");
    const colaborador = await tx.rhColaborador.findUnique({ where: { id: d.colaboradorId }, select: { email: true } });
    if (!colaborador?.email) falhar("Cadastre o e-mail do colaborador: o código de confirmação vai por e-mail.");
    const documentos = documentosDaEntrega(processoDe(d), chaves.map(chaveValida)), agora = new Date(), token = novoToken();
    await tx.rhEntregaDesligamento.updateMany({ where: { desligamentoId: id, assinadoEm: null, revogadoEm: null }, data: { revogadoEm: agora } });
    const entrega = await tx.rhEntregaDesligamento.create({ data: { desligamentoId: id, documentos, tokenHash: sha256(token), expiraEm: validadeDaEntrega(agora), enviadoEm: agora, criadoPorId: sessao.userId } });
    await tocar(tx, id);
    await evento(tx, id, "LINK_ENVIADO", `Link de recebimento criado com ${documentos.length} documento(s)`, sessao);
    await auditarRh(tx, sessao, { recurso: "rh.desligamentos", acao: "DESLIGAMENTO_LINK", entidade: "RhEntregaDesligamento", entidadeId: entrega.id, resumo: `Link de recebimento da rescisão: ${d.nome}` });
    return { token, expiraEm: entrega.expiraEm.toISOString(), email: colaborador.email, nome: d.nome };
  });
}
export async function revogarEntrega(sessao: SessaoAtual, id: string, entregaId: string) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.desligamentos", "editar");
    await travar(tx, id);
    const mudou = await tx.rhEntregaDesligamento.updateMany({ where: { id: entregaId, desligamentoId: id, assinadoEm: null, revogadoEm: null }, data: { revogadoEm: new Date() } });
    if (mudou.count !== 1) falhar("Este link já foi assinado ou revogado.");
    await tocar(tx, id);
    await evento(tx, id, "LINK_REVOGADO", "Link de recebimento revogado", sessao);
    return {};
  });
}

// ───────────── link público do colaborador ─────────────

type EntregaLida = Prisma.RhEntregaDesligamentoGetPayload<{ include: { desligamento: { select: { id: true; nome: true; cpf: true; etapa: true; colaboradorId: true } } } }>;
/** Confere o link a cada chamada. O motivo real da recusa fica só no log, sem o token. */
async function lerEntrega(tx: Tx, token: string): Promise<EntregaLida | null> {
  if (typeof token !== "string" || !TOKEN_PUBLICO.test(token)) return null;
  const achada = await tx.rhEntregaDesligamento.findUnique({ where: { tokenHash: sha256(token) }, select: { id: true, desligamentoId: true } });
  if (!achada) return null;
  await tx.$queryRaw`SELECT "id" FROM "RhDesligamento" WHERE "id" = ${achada.desligamentoId} FOR UPDATE`;
  const e = await tx.rhEntregaDesligamento.findUnique({ where: { id: achada.id }, include: { desligamento: { select: { id: true, nome: true, cpf: true, etapa: true, colaboradorId: true } } } });
  if (!e || e.revogadoEm || e.desligamento.etapa === "CANCELADO" || (!e.assinadoEm && e.expiraEm.getTime() <= Date.now())) { console.info("[rh] link de rescisão recusado"); return null; }
  return e;
}
const sessaoValida = (e: EntregaLida, sessaoToken: string) => !!e.verificadoEm && !!e.sessaoHash && !!e.sessaoExpiraEm && e.sessaoExpiraEm.getTime() > Date.now() && typeof sessaoToken === "string" && TOKEN_PUBLICO.test(sessaoToken) && sha256(sessaoToken) === e.sessaoHash;
const mascararEmail = (email: string) => email.replace(/^(.).*(@.*)$/, "$1•••$2");
const recusa = { erro: MENSAGEM_RECIBO_RECUSADO };

export type ReciboPublico = { primeiroNome: string; assinadoEm: string | null; reciboHash: string; verificado: boolean; documentos: { chave: string; nome: string }[]; textoAceite: string; aceitaAusencia: { selfie: boolean; local: boolean } };
/** Antes do código, a página só sabe o primeiro nome. A lista de documentos aparece depois da verificação. */
export async function lerReciboPublico(token: string, sessaoToken = ""): Promise<{ recibo: ReciboPublico } | { erro: string }> {
  return prisma.$transaction(async tx => {
    await limitarPublico(tx, "rh-rescisao", token, 120);
    const e = await lerEntrega(tx, token);
    if (!e) return recusa;
    const verificado = sessaoValida(e, sessaoToken), politica = await politicaRh(tx);
    return { recibo: { primeiroNome: e.desligamento.nome.split(" ")[0], assinadoEm: e.assinadoEm?.toISOString() ?? null, reciboHash: e.assinadoEm ? e.reciboHash ?? "" : "", verificado,
      documentos: verificado ? (e.documentos as { chave: ChaveAnexo; nome: string }[]).map(d => ({ chave: d.chave, nome: ROTULO_ANEXO[d.chave] ?? d.nome })) : [], textoAceite: TEXTO_ACEITE, aceitaAusencia: politica.aceitaAusencia } };
  });
}

/** Confere o CPF e gera o código de 6 dígitos (15 minutos). Quem envia o e-mail é a rota, fora da transação. */
export async function pedirCodigoPublico(token: string, cpfBruto: string): Promise<{ ok: true; emailMascarado: string; envio: { email: string; codigo: string; primeiroNome: string } } | { erro: string }> {
  return prisma.$transaction(async tx => {
    await limitarPublico(tx, "rh-rescisao-codigo", token, 8);
    const e = await lerEntrega(tx, token);
    if (!e || e.assinadoEm) return recusa;
    const cpf = digitos(cpfBruto);
    // Resposta única para CPF errado e link inválido: a página não confirma de quem é o link.
    if (!cpfValido(cpf) || cpf !== e.desligamento.cpf) return { erro: "Não foi possível confirmar seus dados. Confira o CPF e tente de novo." };
    if (e.codigosEnviados >= 5) return { erro: "Limite de códigos atingido. Peça um novo link ao RH." };
    const colaborador = await tx.rhColaborador.findUnique({ where: { id: e.desligamento.colaboradorId }, select: { email: true } });
    if (!colaborador?.email) return { erro: "Não há e-mail cadastrado para enviar o código. Fale com o RH." };
    const { codigo, registro } = gerarCodigo(e.id, new Date());
    await tx.rhEntregaDesligamento.update({ where: { id: e.id }, data: { ...registro, codigosEnviados: { increment: 1 }, verificadoEm: null, sessaoHash: null, sessaoExpiraEm: null } });
    return { ok: true as const, emailMascarado: mascararEmail(colaborador.email), envio: { email: colaborador.email, codigo, primeiroNome: e.desligamento.nome.split(" ")[0] } };
  });
}

/** Código certo abre uma sessão de 30 minutos, guardada só na memória da página. */
export async function verificarCodigoPublico(token: string, codigo: string): Promise<{ ok: true; sessao: string } | { erro: string }> {
  return prisma.$transaction(async tx => {
    await limitarPublico(tx, "rh-rescisao-codigo", token, 8);
    const e = await lerEntrega(tx, token);
    if (!e || e.assinadoEm) return recusa;
    const agora = new Date(), r = conferirCodigo(e.id, e.codigoHash && e.codigoExpiraEm ? { codigoHash: e.codigoHash, codigoExpiraEm: e.codigoExpiraEm, tentativas: e.tentativas } : null, codigo, agora);
    if (!r.ok) {
      if (r.motivo === "CODIGO_INVALIDO") await tx.rhEntregaDesligamento.update({ where: { id: e.id }, data: { tentativas: r.tentativas } });
      return { erro: r.motivo === "TENTATIVAS" ? "Muitas tentativas. Peça um novo código." : r.motivo === "CODIGO_EXPIRADO" || r.motivo === "SEM_CODIGO" ? "Código vencido. Peça um novo código." : "Código incorreto." };
    }
    const sessao = novoToken();
    await tx.rhEntregaDesligamento.update({ where: { id: e.id }, data: { verificadoEm: agora, sessaoHash: sha256(sessao), sessaoExpiraEm: new Date(agora.getTime() + 30 * 60_000), codigoHash: null, codigoExpiraEm: null, tentativas: 0 } });
    await evento(tx, e.desligamentoId, "LINK_VERIFICADO", "Colaborador confirmou CPF e código no link", null);
    return { ok: true as const, sessao };
  });
}

/** Documento do link: só com a sessão verificada, e só os que o RH incluiu (conferidos pelo sha256). */
export async function documentoPublico(token: string, sessaoToken: string, chave: string) {
  return prisma.$transaction(async tx => {
    await limitarPublico(tx, "rh-rescisao", token, 120);
    const e = await lerEntrega(tx, token);
    if (!e || !sessaoValida(e, sessaoToken)) return null;
    const doc = (e.documentos as { chave: string; sha256: string }[]).find(d => d.chave === chave);
    const anexo = doc ? await tx.rhAnexoDesligamento.findFirst({ where: { desligamentoId: e.desligamentoId, chave, sha256: doc.sha256 }, select: { mime: true, dados: true, nome: true } }) : null;
    return anexo ? { mime: anexo.mime, dados: anexo.dados, nome: nomeArquivoGrazing(`Rescisão - ${ROTULO_ANEXO[chave as ChaveAnexo] ?? "Documento"}`, anexo.nome.split(".").pop() ?? "") } : null;
  });
}

export type EnvioRecibo = { aceite: boolean; rolouAteOFim: boolean; selfie?: Uint8Array | null; local?: { lat: number; lng: number; precisao: number } | null; ausencias?: { selfie?: string; local?: string }; userAgent?: string };
/** Confirma o recebimento: grava as evidências, a selfie e o hash do recibo. Não pode ser repetido. */
export async function confirmarReciboPublico(token: string, sessaoToken: string, envio: EnvioRecibo): Promise<{ ok: true; reciboHash: string; assinadoEm: string } | { erro: string } | { bloqueios: Bloqueio[] }> {
  const selfie = envio.selfie?.length ? envio.selfie : null;
  if (selfie) { const tipo = tipoDoArquivo(selfie); if (!tipo || tipo.mime === "application/pdf" || selfie.length > 6 * 1024 * 1024) return { erro: "A selfie precisa ser uma foto de até 6 MB." }; }
  return prisma.$transaction(async tx => {
    await limitarPublico(tx, "rh-rescisao", token, 120);
    const e = await lerEntrega(tx, token);
    if (!e) return recusa;
    const agora = new Date(), politica = await politicaRh(tx), selfieSha256 = selfie ? sha256(selfie) : null;
    const ausencias: { selfie?: string; local?: string } = {};
    for (const campo of ["selfie", "local"] as const) { const m = envio.ausencias?.[campo]; if (m && (MOTIVOS_AUSENCIA as readonly string[]).includes(m) && !(campo === "selfie" ? selfie : envio.local)) ausencias[campo] = m; }
    const validacao = validarAssinatura({ ...e, sessaoExpiraEm: sessaoValida(e, sessaoToken) ? e.sessaoExpiraEm : null }, { aceite: envio.aceite, rolouAteOFim: envio.rolouAteOFim, selfieSha256, local: envio.local ?? null, ausencias }, agora, politica);
    if (!validacao.ok) return { bloqueios: validacao.bloqueios };
    const local = envio.local ? { lat: Number(envio.local.lat.toFixed(6)), lng: Number(envio.local.lng.toFixed(6)), precisao: Math.round(envio.local.precisao) } : null;
    const evidencia = { entregaId: e.id, nome: e.desligamento.nome, cpf: e.desligamento.cpf!, assinadoEm: agora.toISOString(), textoAceite: TEXTO_ACEITE, metodo: "CPF_E_CODIGO_EMAIL", verificadoEm: e.verificadoEm!.toISOString(), termoLidoEm: agora.toISOString(),
      selfieSha256, local, ausencias, userAgent: (envio.userAgent ?? "").slice(0, 200) };
    const reciboHash = hashRecibo(e.documentos as DocumentoRecibo[], evidencia);
    const gravou = await tx.rhEntregaDesligamento.updateMany({ where: { id: e.id, assinadoEm: null }, data: { assinadoEm: agora, evidencia, reciboHash, versaoRecibo: VERSAO_RECIBO, selfie: selfie ? Buffer.from(selfie) : null, selfieMime: selfie ? tipoDoArquivo(selfie)!.mime : null, sessaoHash: null, sessaoExpiraEm: null } });
    if (gravou.count !== 1) return { erro: "Este recebimento já foi confirmado." };
    await tx.rhDesligamento.update({ where: { id: e.desligamentoId }, data: { versao: { increment: 1 } } });
    await evento(tx, e.desligamentoId, "RECIBO_ASSINADO", `Recebimento confirmado pelo colaborador (recibo ${reciboHash.slice(0, 12)}…)`, null);
    return { ok: true as const, reciboHash, assinadoEm: agora.toISOString() };
  }, { timeout: 30_000 });
}

/** Dados do recibo assinado para o PDF: o hash é recalculado a partir do que foi guardado. */
export async function reciboAssinado(id: string, entregaId: string) {
  const e = await prisma.rhEntregaDesligamento.findFirst({ where: { id: entregaId, desligamentoId: id, assinadoEm: { not: null } }, select: { documentos: true, evidencia: true, reciboHash: true, versaoRecibo: true, assinadoEm: true, desligamento: { select: { nome: true, cargo: true, tipo: true } } } });
  if (!e?.evidencia || !e.reciboHash) return null;
  const documentos = e.documentos as DocumentoRecibo[], evidencia = e.evidencia as Record<string, unknown>;
  return { nome: e.desligamento.nome, cargo: e.desligamento.cargo ?? "", tipo: ROTULO_TIPO[e.desligamento.tipo as TipoDesligamento] ?? e.desligamento.tipo, documentos: documentos.map(d => ({ ...d, rotulo: ROTULO_ANEXO[d.chave as ChaveAnexo] ?? d.chave })), evidencia, reciboHash: e.reciboHash, versao: e.versaoRecibo ?? VERSAO_RECIBO,
    integro: hashRecibo(documentos, evidencia) === e.reciboHash, arquivo: nomeArquivoGrazing("Rescisão - Recibo de entrega", "pdf", e.desligamento.nome) };
}

/** Contagem para a visão geral. */
export async function resumoDesligamentos() {
  const [abertos, politica] = [await prisma.rhDesligamento.findMany({ where: { etapa: { notIn: ["CONCLUIDO", "CANCELADO"] } }, select: SELECAO }), await politicaRh()];
  const hoje = hojeCivilRh();
  return { abertos: abertos.length, prazoCritico: abertos.filter(d => ["VENCIDO", "HOJE", "URGENTE"].includes(prazoDe(d, politica, hoje).situacao)).length };
}
