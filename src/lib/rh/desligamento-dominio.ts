// Regras puras do processo de desligamento. O sistema organiza e prova: NÃO calcula o TRCT
// nem decide verbas. Valores, prazos, aviso e documentos vêm do contador e da lei em vigor.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { diaDaSemana, diaValido, diasEntre, falhar, numeroDoDia, somarDias } from "./datas";

export const ETAPAS = ["DADOS_INICIAIS", "AGUARDANDO_CONTABILIDADE", "RETORNO_CONTABILIDADE", "AGUARDANDO_PAGAMENTO", "CONCLUIDO"] as const;
export type Etapa = typeof ETAPAS[number] | "CANCELADO";
export const ROTULO_ETAPA: Record<Etapa, string> = { DADOS_INICIAIS: "Dados iniciais", AGUARDANDO_CONTABILIDADE: "Aguardando contabilidade", RETORNO_CONTABILIDADE: "Retorno da contabilidade", AGUARDANDO_PAGAMENTO: "Aguardando pagamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
export const TIPOS_DESLIGAMENTO = ["PEDIDO_DEMISSAO", "SEM_JUSTA_CAUSA", "COM_JUSTA_CAUSA", "ACORDO", "FIM_CONTRATO_EXPERIENCIA", "FALECIMENTO"] as const;
export type TipoDesligamento = typeof TIPOS_DESLIGAMENTO[number];
export const ROTULO_TIPO: Record<TipoDesligamento, string> = { PEDIDO_DEMISSAO: "Pedido de demissão", SEM_JUSTA_CAUSA: "Sem justa causa", COM_JUSTA_CAUSA: "Justa causa", ACORDO: "Acordo", FIM_CONTRATO_EXPERIENCIA: "Fim de experiência", FALECIMENTO: "Falecimento" };
export const AVISOS = ["TRABALHADO", "INDENIZADO", "DISPENSADO", "NAO_APLICA"] as const;
export const ROTULO_AVISO: Record<typeof AVISOS[number], string> = { TRABALHADO: "Trabalhado", INDENIZADO: "Indenizado", DISPENSADO: "Dispensado", NAO_APLICA: "Não se aplica" };
export const MOTIVOS_AUSENCIA = ["negada", "indisponivel", "demorou", "sem-suporte"] as const;
export const LINK_DIAS = 14;
export const VERSAO_RECIBO = 1;

export type RegraPrazo = { dias: number; contagem?: "CORRIDOS" | "UTEIS"; diaSemExpediente?: "MANTER" | "ANTECIPAR" | "ADIAR"; feriados?: string[] };
export type PoliticaDesligamento = {
  documentoDoTipo: Partial<Record<TipoDesligamento, ChaveAnexo>>; iniciativaEmpresa: TipoDesligamento[]; tiposComMulta: TipoDesligamento[];
  regraPrazo: RegraPrazo; aceitaAusencia: { selfie: boolean; local: boolean };
};
/** Ponto de partida; fica em configuração para o contador ajustar. */
export const POLITICA_PADRAO: PoliticaDesligamento = {
  documentoDoTipo: { PEDIDO_DEMISSAO: "carta_demissao", ACORDO: "termo_acordo", FIM_CONTRATO_EXPERIENCIA: "contrato_experiencia", FALECIMENTO: "certidao_obito", COM_JUSTA_CAUSA: "provas_falta_grave" },
  iniciativaEmpresa: ["SEM_JUSTA_CAUSA", "COM_JUSTA_CAUSA", "ACORDO", "FIM_CONTRATO_EXPERIENCIA"],
  tiposComMulta: ["SEM_JUSTA_CAUSA", "ACORDO"],
  regraPrazo: { dias: 10, contagem: "CORRIDOS", diaSemExpediente: "MANTER", feriados: [] },
  aceitaAusencia: { selfie: true, local: true },
};

/** Cada anexo pertence a uma etapa. Depois que o processo passa dela, o anexo fica travado. */
export const ETAPA_DO_ANEXO = {
  carta_demissao: "DADOS_INICIAIS", termo_acordo: "DADOS_INICIAIS", contrato_experiencia: "DADOS_INICIAIS", certidao_obito: "DADOS_INICIAIS", provas_falta_grave: "DADOS_INICIAIS",
  trct: "RETORNO_CONTABILIDADE", comunicado: "RETORNO_CONTABILIDADE", guia_fgts: "RETORNO_CONTABILIDADE", extrato_fgts: "RETORNO_CONTABILIDADE", termo_quitacao: "RETORNO_CONTABILIDADE",
  comprovante_pagamento: "AGUARDANDO_PAGAMENTO", comprovante_guia_fgts: "AGUARDANDO_PAGAMENTO",
} as const satisfies Record<string, typeof ETAPAS[number]>;
export type ChaveAnexo = keyof typeof ETAPA_DO_ANEXO;
export const ROTULO_ANEXO: Record<ChaveAnexo, string> = {
  carta_demissao: "Carta de pedido de demissão", termo_acordo: "Termo de acordo", contrato_experiencia: "Contrato de experiência", certidao_obito: "Certidão de óbito", provas_falta_grave: "Provas da falta grave",
  trct: "TRCT", comunicado: "Comprovante do comunicado de dispensa", guia_fgts: "Guia do FGTS", extrato_fgts: "Extrato do FGTS", termo_quitacao: "Termo de quitação",
  comprovante_pagamento: "Comprovante da transferência", comprovante_guia_fgts: "Comprovante da guia do FGTS",
};

const SHA = /^[0-9a-f]{64}$/;
const texto = (s: unknown, min: number) => typeof s === "string" && s.trim().length >= min;

/** Último dia do aviso. Os dias vêm do contador (pela lei atual, de 30 até 90): nunca um número fixo na tela. */
export function fimDoAviso(primeiroDia: string, dias: number) {
  if (!Number.isSafeInteger(dias) || dias < 1 || dias > 90) falhar("Informe os dias de aviso que o contador passou.");
  return somarDias(primeiroDia, dias - 1);
}

export type Processo = {
  id?: string; etapa: Etapa; tipo?: string | null; tipoAviso?: string | null; inicioAviso?: string | null; diasAviso?: number | null;
  dataDesligamento?: string | null; justaCausa?: { alinea?: string; dataFato?: string; descricao?: string } | null;
  valorLiquidoCentavos?: number | null; multaFgtsCentavos?: number | null; chavePix?: string | null; pagoEm?: unknown;
  pedidoContadorEm?: unknown; anexos: Partial<Record<ChaveAnexo, { sha256: string; nome?: string; bytes?: number | null }>>;
  entregas?: { enviadoEm?: unknown; revogadoEm?: unknown; assinadoEm?: unknown; documentos?: { sha256: string }[] }[];
};

/** Término do contrato: no aviso trabalhado é o fim do aviso; nos outros casos, a data de desligamento. */
export function terminoDoContrato(p: Pick<Processo, "tipoAviso" | "inicioAviso" | "diasAviso" | "dataDesligamento">) {
  if (p.tipoAviso === "TRABALHADO") return p.inicioAviso && p.diasAviso ? fimDoAviso(p.inicioAviso, p.diasAviso) : null;
  return p.dataDesligamento ?? null;
}

/**
 * A ÚNICA função de prazo: quadro, detalhe, link do colaborador e checklist usam esta.
 * Padrão: 10 dias corridos a partir do dia seguinte ao término. Data informada pelo contador vale no lugar da conta.
 */
export function prazoPagamento(dataTermino: string | null, regra: RegraPrazo = POLITICA_PADRAO.regraPrazo, informado: string | null = null) {
  if (informado) { numeroDoDia(informado); return informado; }
  if (!dataTermino) return null;
  const { dias, contagem = "CORRIDOS", diaSemExpediente = "MANTER", feriados = [] } = regra ?? ({} as RegraPrazo);
  if (!Number.isSafeInteger(dias) || dias < 1) falhar("Os dias do prazo vêm da regra combinada com o contador.");
  const semExpediente = (d: string) => [0, 6].includes(diaDaSemana(d)) || feriados.includes(d);
  let prazo: string;
  if (contagem === "CORRIDOS") prazo = somarDias(dataTermino, dias);
  else if (contagem === "UTEIS") { prazo = dataTermino; for (let n = 0; n < dias;) { prazo = somarDias(prazo, 1); if (!semExpediente(prazo)) n++; } }
  else return falhar("Contagem desconhecida.");
  if (diaSemExpediente === "ANTECIPAR") while (semExpediente(prazo)) prazo = somarDias(prazo, -1);
  else if (diaSemExpediente === "ADIAR") while (semExpediente(prazo)) prazo = somarDias(prazo, 1);
  else if (diaSemExpediente !== "MANTER") falhar("Regra para dia sem expediente desconhecida.");
  return prazo;
}

export type SituacaoPrazo = "VENCIDO" | "HOJE" | "URGENTE" | "NO_PRAZO" | "SEM_DATA";
export function situacaoPrazo(prazo: string | null, hoje: string): { situacao: SituacaoPrazo; diasRestantes: number | null } {
  if (!prazo) return { situacao: "SEM_DATA", diasRestantes: null };
  const d = diasEntre(hoje, prazo);
  return { situacao: d < 0 ? "VENCIDO" : d === 0 ? "HOJE" : d <= 3 ? "URGENTE" : "NO_PRAZO", diasRestantes: d };
}

/** Exceção de acesso: de hoje até 60 dias, com motivo. Sem exceção, o corte é imediato. */
export function corteDeAcesso(hoje: string, excecao: { ate: string; motivo: string } | null) {
  if (!excecao) return { imediato: true as const };
  if (!diaValido(excecao.ate)) falhar("Data limite da exceção inválida.");
  const d = diasEntre(hoje, excecao.ate);
  if (d < 0 || d > 60) falhar("A exceção de acesso vai de hoje até 60 dias.");
  if (!texto(excecao.motivo, 10)) falhar("A exceção de acesso exige motivo com 10 caracteres ou mais.");
  return { imediato: false as const, revogarApos: excecao.ate, motivo: excecao.motivo.trim() };
}

export const STATUS_QUE_ABREM_DESLIGAMENTO = ["ATIVO", "FERIAS", "AFASTADO"];
const temAnexo = (p: Processo, chave: ChaveAnexo) => SHA.test(p.anexos?.[chave]?.sha256 ?? "");
export type Bloqueio = { codigo: string; mensagem: string };

/** Toda troca de etapa passa por aqui, no servidor. Devolve a lista do que falta; vazia quer dizer liberado. */
export function podeAvancar(p: Processo, etapaNova: Etapa, opcoes: { politica?: PoliticaDesligamento; motivo?: string } = {}): { ok: boolean; bloqueios: Bloqueio[] } {
  const politica = opcoes.politica ?? POLITICA_PADRAO, bloqueios: Bloqueio[] = [];
  const falta = (codigo: string, mensagem: string) => { bloqueios.push({ codigo, mensagem }); };
  const fim = () => ({ ok: bloqueios.length === 0, bloqueios });
  const etapas = ETAPAS as readonly string[], iA = etapas.indexOf(p.etapa), iN = etapas.indexOf(etapaNova);

  if (etapaNova === "CANCELADO") {
    if (p.etapa === "CANCELADO") falta("JA_CANCELADO", "O processo já está cancelado.");
    else if (iA >= etapas.indexOf("AGUARDANDO_PAGAMENTO")) falta("VINCULO_ENCERRADO", "O vínculo já foi encerrado. O caminho é reabrir, não cancelar.");
    if (!texto(opcoes.motivo, 10)) falta("MOTIVO", "Escreva o motivo do cancelamento.");
    return fim();
  }
  if (iN < 0) falhar("Etapa desconhecida.");
  if (p.etapa === "CANCELADO") { falta("PROCESSO_CANCELADO", "Processo cancelado não avança."); return fim(); }
  if (iN <= iA) {
    const reabrir = etapaNova === "RETORNO_CONTABILIDADE" && iA >= etapas.indexOf("AGUARDANDO_PAGAMENTO");
    if (!reabrir) falta("VOLTA_NAO_PERMITIDA", "Não se volta etapa. Só é possível reabrir para o Retorno depois de encerrar o vínculo.");
    else if (!texto(opcoes.motivo, 10)) falta("MOTIVO", "Escreva o motivo da reabertura.");
    return fim();
  }
  if (iN > iA + 1) { falta("PULO_DE_ETAPA", "Não se pula etapa."); return fim(); }

  if (etapaNova === "AGUARDANDO_CONTABILIDADE") {
    const tipoOk = (TIPOS_DESLIGAMENTO as readonly string[]).includes(p.tipo ?? "");
    if (!tipoOk) falta("TIPO", "Escolha o tipo de desligamento.");
    if (!(AVISOS as readonly string[]).includes(p.tipoAviso ?? "")) falta("AVISO", "Defina o aviso prévio.");
    if (p.tipoAviso === "TRABALHADO") {
      if (!p.inicioAviso) falta("INICIO_AVISO", "Informe o início do aviso.");
      if (!p.diasAviso) falta("DIAS_AVISO", "Informe os dias de aviso que o contador passou.");
    } else if (!p.dataDesligamento) falta("DATA_DESLIGAMENTO", "Informe a data de desligamento.");
    const doc = tipoOk ? politica.documentoDoTipo[p.tipo as TipoDesligamento] : undefined;
    if (doc && !temAnexo(p, doc)) falta(doc.toUpperCase(), `Anexe o documento exigido para este tipo: ${ROTULO_ANEXO[doc]}.`);
    if (p.tipo === "COM_JUSTA_CAUSA") {
      if (!p.justaCausa?.alinea) falta("JUSTA_CAUSA_ALINEA", "Informe a alínea do art. 482.");
      if (!p.justaCausa?.dataFato) falta("JUSTA_CAUSA_DATA_FATO", "Informe a data do fato.");
      if (!texto(p.justaCausa?.descricao, 20)) falta("JUSTA_CAUSA_DESCRICAO", "Descreva o fato.");
    }
  }
  if (etapaNova === "RETORNO_CONTABILIDADE" && !p.pedidoContadorEm) falta("PEDIDO_CONTADOR", "Registre o pedido ao contador: mudar a etapa não avisa ninguém.");
  if (etapaNova === "AGUARDANDO_PAGAMENTO") {
    if (!temAnexo(p, "trct")) falta("TRCT", "Anexe o TRCT que o contador mandou.");
    if (!(Number(p.valorLiquidoCentavos) > 0)) falta("VALOR_LIQUIDO", "Lance o valor líquido como está no TRCT.");
    const tipo = p.tipo as TipoDesligamento;
    if (politica.iniciativaEmpresa.includes(tipo) && !temAnexo(p, "comunicado")) falta("COMUNICADO", "Anexe o comprovante do comunicado de dispensa.");
    if (politica.tiposComMulta.includes(tipo)) {
      if (!(Number(p.multaFgtsCentavos) > 0)) falta("MULTA_FGTS", "Lance a multa do FGTS.");
      if (!temAnexo(p, "guia_fgts")) falta("GUIA_FGTS", "Anexe a guia do FGTS.");
    }
  }
  if (etapaNova === "CONCLUIDO") {
    if (!temAnexo(p, "comprovante_pagamento")) falta("COMPROVANTE_PAGAMENTO", "Anexe o comprovante da transferência (PIX ou TED).");
    if (temAnexo(p, "guia_fgts") && !temAnexo(p, "comprovante_guia_fgts")) falta("COMPROVANTE_GUIA_FGTS", "Anexe o comprovante de pagamento da guia do FGTS.");
  }
  return fim();
}

/** Anexo só muda enquanto a etapa dele está aberta. Arquivo de recibo assinado nunca é removido. */
export function podeAlterarAnexo(p: Processo, chave: ChaveAnexo, acao: "ENVIAR" | "REMOVER" = "REMOVER") {
  const dona = ETAPA_DO_ANEXO[chave];
  if (!dona) falhar("Anexo desconhecido.");
  const bloqueios: Bloqueio[] = [], etapas = ETAPAS as readonly string[];
  if (["CONCLUIDO", "CANCELADO"].includes(p.etapa)) bloqueios.push({ codigo: "PROCESSO_FECHADO", mensagem: "Processo fechado: anexos só leitura." });
  else if (etapas.indexOf(p.etapa) > etapas.indexOf(dona)) bloqueios.push({ codigo: "ETAPA_PASSOU", mensagem: `Este anexo é da etapa ${ROTULO_ETAPA[dona]}. Para corrigir, reabra o processo.` });
  const sha = p.anexos?.[chave]?.sha256;
  if (acao === "REMOVER" && sha && (p.entregas ?? []).some(e => e.assinadoEm && e.documentos?.some(d => d.sha256 === sha))) {
    bloqueios.push({ codigo: "EM_RECIBO_ASSINADO", mensagem: "Este arquivo está num recibo assinado. A correção entra como versão nova, com link novo." });
  }
  return { ok: bloqueios.length === 0, bloqueios };
}

/** Tipo, datas e aviso não mudam depois que o contador emitiu documentos ou o link foi enviado. */
export function podeAlterarCondicoes(p: Processo) {
  const motivos: string[] = (["trct", "guia_fgts", "termo_quitacao", "comunicado"] as const).filter(c => temAnexo(p, c));
  if (Number(p.valorLiquidoCentavos) > 0) motivos.push("valor_liquido");
  if ((p.entregas ?? []).some(e => e.enviadoEm && !e.revogadoEm)) motivos.push("link_enviado");
  return { ok: motivos.length === 0 && !["CONCLUIDO", "CANCELADO"].includes(p.etapa), motivos };
}

export const sha256Hex = (conteudo: string | Uint8Array) => createHash("sha256").update(conteudo).digest("hex");
export const novoToken = () => randomBytes(32).toString("base64url");
export const validadeDaEntrega = (agora: Date) => new Date(agora.getTime() + LINK_DIAS * 86_400_000);

/** Documentos que vão no link do colaborador: o TRCT sempre vai. */
export function documentosDaEntrega(p: Processo, chaves: ChaveAnexo[]) {
  if (!chaves.includes("trct")) falhar("O TRCT sempre vai no link.");
  if (new Set(chaves).size !== chaves.length) falhar("Documento repetido.");
  return chaves.map(c => temAnexo(p, c) ? { chave: c, nome: p.anexos[c]!.nome ?? ROTULO_ANEXO[c], sha256: p.anexos[c]!.sha256, bytes: p.anexos[c]!.bytes ?? null } : falhar(`Anexo ausente: ${ROTULO_ANEXO[c]}.`));
}

// Código de 6 dígitos, 15 minutos, 5 tentativas. Só o hash é guardado, com sal do link.
const hashCodigo = (entregaId: string, codigo: string) => sha256Hex(`${entregaId}:EMAIL:${codigo}`);
export type RegistroCodigo = { codigoHash: string; codigoExpiraEm: Date | string; tentativas: number };
export function gerarCodigo(entregaId: string, agora: Date) {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { codigo, registro: { codigoHash: hashCodigo(entregaId, codigo), codigoExpiraEm: new Date(agora.getTime() + 15 * 60_000), tentativas: 0 } satisfies RegistroCodigo };
}
export function conferirCodigo(entregaId: string, registro: RegistroCodigo | null | undefined, codigo: unknown, agora: Date) {
  if (!registro?.codigoHash) return { ok: false, motivo: "SEM_CODIGO" as const, tentativas: 0 };
  if (registro.tentativas >= 5) return { ok: false, motivo: "TENTATIVAS" as const, tentativas: registro.tentativas };
  if (!(agora.getTime() < new Date(registro.codigoExpiraEm).getTime())) return { ok: false, motivo: "CODIGO_EXPIRADO" as const, tentativas: registro.tentativas };
  const tentativas = registro.tentativas + 1;
  if (!/^\d{6}$/.test(String(codigo))) return { ok: false, motivo: "CODIGO_INVALIDO" as const, tentativas };
  const a = Buffer.from(hashCodigo(entregaId, String(codigo)), "hex"), b = Buffer.from(registro.codigoHash, "hex");
  const ok = a.length === b.length && timingSafeEqual(a, b);
  return { ok, motivo: ok ? null : "CODIGO_INVALIDO" as const, tentativas };
}

export type EnvioAssinatura = { aceite?: boolean; rolouAteOFim?: boolean; selfieSha256?: string | null; local?: { lat: number; lng: number; precisao: number } | null; ausencias?: { selfie?: string; local?: string } };
/** Confirmação do recebimento: código conferido, termo lido até o fim, aceite, selfie e localização presentes ou ausência registrada. */
export function validarAssinatura(entrega: { expiraEm: Date | string; revogadoEm?: unknown; assinadoEm?: unknown; verificadoEm?: unknown; sessaoExpiraEm?: Date | string | null }, envio: EnvioAssinatura, agora: Date, politica: Pick<PoliticaDesligamento, "aceitaAusencia"> = POLITICA_PADRAO) {
  const bloqueios: Bloqueio[] = [], t = agora.getTime();
  const falta = (codigo: string, mensagem: string) => { bloqueios.push({ codigo, mensagem }); };
  if (entrega.revogadoEm || !(t < new Date(entrega.expiraEm).getTime())) falta("LINK_EXPIRADO", "Este link não abre mais. Peça um novo ao RH.");
  if (entrega.assinadoEm) falta("JA_CONFIRMADO", "Este recebimento já foi confirmado.");
  if (!entrega.verificadoEm || !entrega.sessaoExpiraEm || !(t < new Date(entrega.sessaoExpiraEm).getTime())) falta("CODIGO", "Confirme o CPF e o código de 6 dígitos.");
  if (envio.aceite !== true) falta("ACEITE", "Marque a declaração de recebimento.");
  if (envio.rolouAteOFim !== true) falta("LEITURA", "Role o termo até o fim.");
  const ausente = (campo: "selfie" | "local") => (MOTIVOS_AUSENCIA as readonly string[]).includes(envio.ausencias?.[campo] ?? "") && politica.aceitaAusencia?.[campo] === true;
  if (!SHA.test(envio.selfieSha256 ?? "") && !ausente("selfie")) falta("SELFIE", "Tire a selfie ou registre por que não foi possível.");
  const l = envio.local;
  const localOk = !!l && Number.isFinite(l.lat) && Math.abs(l.lat) <= 90 && Number.isFinite(l.lng) && Math.abs(l.lng) <= 180 && Number.isFinite(l.precisao);
  if (!localOk && !ausente("local")) falta("LOCALIZACAO", "Libere a localização ou registre por que não foi possível.");
  return { ok: bloqueios.length === 0, bloqueios };
}

/** JSON canônico: chaves em ordem alfabética, sem depender da ordem em que o código monta o objeto. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (v && typeof v === "object") { const o = v as Record<string, unknown>; return `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonico(o[k])}`).join(",")}}`; }
  if (typeof v === "number" && !Number.isFinite(v)) falhar("Número inválido no recibo.");
  return JSON.stringify(v ?? null);
}

export type DocumentoRecibo = { chave: string; nome?: string; sha256: string; bytes?: number | null };
/** reciboHash = SHA-256 do JSON canônico com a versão do formato, o sha256 de cada PDF e as evidências. */
export function hashRecibo(documentos: DocumentoRecibo[], evidencias: Record<string, unknown>) {
  if (!Array.isArray(documentos) || documentos.length === 0) falhar("Recibo sem documentos.");
  const docs = documentos.map(d => {
    if (!d.chave || !SHA.test(d.sha256 ?? "")) falhar(`Documento ${d.chave ?? "?"} sem sha256 válido.`);
    return { chave: d.chave, nome: d.nome, sha256: d.sha256, bytes: d.bytes ?? null };
  }).sort((a, b) => (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0));
  if (new Set(docs.map(d => d.chave)).size !== docs.length) falhar("Documento repetido no recibo.");
  if (!docs.some(d => d.chave === "trct")) falhar("O recibo precisa do TRCT.");
  for (const k of ["entregaId", "nome", "cpf", "assinadoEm", "textoAceite", "metodo", "verificadoEm", "termoLidoEm"]) if (!evidencias?.[k]) falhar(`Evidência obrigatória ausente: ${k}.`);
  return sha256Hex(canonico({ versao: VERSAO_RECIBO, documentos: docs, evidencias }));
}
