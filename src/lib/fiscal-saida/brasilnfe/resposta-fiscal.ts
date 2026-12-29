import "server-only";
import { createHash } from "node:crypto";
import type { IdentidadeFiscalSaida, RespostaFiscalSaida } from "../contrato";
import { codigoAmbienteBrasilNfe, conferirChaveBrasilNfe, conferirIdentidadeBrasilNfe, conferirNumeroSerieChaveBrasilNfe, type EvidenciaConsultaBrasilNfe } from "./consulta";
import type { RetornoEnvioBrasilNfe } from "./tipos-http";
import { mensagemCodigoSefaz } from "./mensagens-sefaz";
import { mensagemRejeicaoXmlNfe } from "./texto-xml";

/** Códigos deste endpoint que comprovam rejeição de validação, sem autorização.
 * A lista curta é deliberada: duplicidade, indisponibilidade e código desconhecido
 * exigem conferência; código SEFAZ não é status do envelope de outro endpoint. */
const rejeicoesComprovadas = new Set([209, 215, 225, 229, 230, 231, 232, 233, 234, 237, 383, 386, 462, 463, 464, 521, 591, 600, 611, 717, 725, 777, 778, 787, 788, 789, 796]);
// Exclusivo da recuperação: NT 2026.007 v1.10, RV 12E02-10/cStat 181.
// Não altera a aceitação do envelope nem presume rejeição para código desconhecido.
// 999 (erro não catalogado; no painel do emissor aparece como falha não tratada): decisão de 11/12/2026 aceita
// como rejeição somente na consulta, com as mesmas provas de tentativa única, sem
// protocolo e não emitida. No retorno direto do envio continua em conferência.
// 185 (mesma NT, 12G02-10), 514 e 541 (MOC 7.0, grupo G): CNPJ ou CPF do local de entrega.
const rejeicoesConsultaComprovadas = new Set([181, 185, 514, 541, 999, ...rejeicoesComprovadas]);
const denegacoes = new Set([110, 301, 302, 303]);
export type DadosAutorizacaoBrasilNfe = { chave: string; numero: string; serie: string; protocolo: string; protocoloCancelamento?: string; cancelamentoPendente?: boolean };
type Projecao = Pick<RespostaFiscalSaida, "status" | "referencia" | "chave" | "numero" | "serie" | "protocolo" | "protocoloCancelamento" | "erro">;

export function respostaFiscalBrasilNfe(identidade: IdentidadeFiscalSaida, dados: Projecao, codigoSefaz: number | null = null): RespostaFiscalSaida {
  const i = conferirIdentidadeBrasilNfe(identidade);
  const projecao = { documentoId: i.documentoId, ambiente: codigoAmbienteBrasilNfe(i.ambiente), emitente: i.emitenteCnpj, modelo: i.modeloDocumento, ...dados, codigoSefaz };
  // Ordem será atribuída sob a trava da fila; a resposta externa não publica uma
  // sequência monotônica por documento. Deduplicação usa só projeção permitida.
  const eventoId = `brasilnfe:${createHash("sha256").update(JSON.stringify(projecao)).digest("hex")}`;
  return { documentoId: i.documentoId, eventoId, ordenacao: "LOCAL_OBSERVACAO", ...dados };
}
export function conferirAutorizacaoBrasilNfe(identidade: IdentidadeFiscalSaida, dados: DadosAutorizacaoBrasilNfe): DadosAutorizacaoBrasilNfe {
  const i = conferirIdentidadeBrasilNfe(identidade);
  if (!/^\d{1,9}$/.test(dados.numero) || !/^\d{1,3}$/.test(dados.serie) || !/^\d{1,30}$/.test(dados.protocolo)) throw new Error("Autorização fiscal incompleta para esta operação Brasil NFe.");
  conferirChaveBrasilNfe(dados.chave, i);
  conferirNumeroSerieChaveBrasilNfe(dados.chave, dados.numero, dados.serie);
  if (dados.protocoloCancelamento !== undefined && !/^\d{1,30}$/.test(dados.protocoloCancelamento)) throw new Error("Protocolo de cancelamento fiscal inválido.");
  return { ...dados };
}
export function interpretarEnvioFiscalBrasilNfe(retorno: RetornoEnvioBrasilNfe, identidade: IdentidadeFiscalSaida): RespostaFiscalSaida {
  const i = conferirIdentidadeBrasilNfe(identidade), codigo = retorno.codigoSefaz;
  if (retorno.chave) { conferirChaveBrasilNfe(retorno.chave, i); conferirNumeroSerieChaveBrasilNfe(retorno.chave, retorno.numero, retorno.serie); }
  if (retorno.erroPresente || retorno.ambiente !== codigoAmbienteBrasilNfe(i.ambiente) || retorno.ok === null || codigo === null) return respostaFiscalBrasilNfe(i, { status: "PENDENTE_CONFERENCIA", erro: `${mensagemCodigoSefaz(codigo, "EMISSAO") ?? ""} Resultado da transmissão incompleto ou contraditório; consulte esta nota antes de qualquer nova tentativa.`.trim() }, codigo);
  if (retorno.ok === true && [100, 150].includes(codigo) && retorno.chave && retorno.numero && retorno.serie && retorno.protocolo) {
    const dados = conferirAutorizacaoBrasilNfe(i, { chave: retorno.chave, numero: retorno.numero, serie: retorno.serie, protocolo: retorno.protocolo });
    return respostaFiscalBrasilNfe(i, { status: "AUTORIZADO", referencia: dados.chave, ...dados }, codigo);
  }
  if (retorno.ok === false && denegacoes.has(codigo)) return respostaFiscalBrasilNfe(i, { status: "DENEGADO",
    ...(retorno.chave ? { chave: retorno.chave, referencia: retorno.chave } : {}), ...(retorno.numero ? { numero: retorno.numero } : {}), ...(retorno.serie ? { serie: retorno.serie } : {}), ...(retorno.protocolo ? { protocolo: retorno.protocolo } : {}),
    erro: `Uso fiscal denegado pela SEFAZ (código ${codigo}); manter numeração e encaminhar à conferência fiscal, sem reenvio.` }, codigo);
  if (retorno.ok === false && rejeicoesComprovadas.has(codigo) && !retorno.protocolo) return respostaFiscalBrasilNfe(i, { status: "REJEITADO", erro: `${mensagemCodigoSefaz(codigo, "EMISSAO")} Revise os dados antes de uma nova emissão; reenvio automático bloqueado.` }, codigo);
  return respostaFiscalBrasilNfe(i, { status: "PENDENTE_CONFERENCIA", erro: `${mensagemCodigoSefaz(codigo, "EMISSAO")} Resposta fiscal sem autorização ou rejeição segura. Consulte esta nota; não repita o envio.` }, codigo);
}

/** Tentativa única que o emissor encerrou com erro próprio (Status 3, código 0), sem resposta da SEFAZ.
 * Sozinha não prova nada: a SEFAZ pode ter autorizado sem o emissor saber. Só identifica o número
 * que precisa ser conferido (ver confirmarNumeroDeOutraNota em operacional.ts). */
export function tentativaSemRespostaSefazBrasilNfe(evidencia: EvidenciaConsultaBrasilNfe): { chave: string; numero: string; serie: string } | null {
  const n = evidencia.notaPrincipal;
  if (!evidencia.encontrada || !n || evidencia.historico.length || evidencia.autorizacoes.length || n.situacaoFornecedor !== 3 || n.emitida || n.protocolo
    || n.codigoResposta !== 0 || n.motivoValidacaoXml || !n.emitenteComprovado || !n.chave || !n.numero || !n.serie) return null;
  return { chave: n.chave, numero: n.numero, serie: n.serie };
}
/** UF, CNPJ, modelo, série, número e tipo de emissão iguais em chaves diferentes: a SEFAZ autoriza
 * no máximo uma delas (rejeição 539). Autorizada uma, a outra não foi emitida. */
export function mesmaNumeracaoEmOutraChaveBrasilNfe(tentativa: string, autorizada: string | null | undefined): boolean {
  return !!autorizada && /^\d{44}$/.test(tentativa) && /^\d{44}$/.test(autorizada) && tentativa !== autorizada
    && tentativa.slice(0, 2) === autorizada.slice(0, 2) && tentativa.slice(6, 35) === autorizada.slice(6, 35);
}

export function interpretarRecuperacaoFiscalBrasilNfe(evidencia: EvidenciaConsultaBrasilNfe, identidade: IdentidadeFiscalSaida): RespostaFiscalSaida {
  const i = conferirIdentidadeBrasilNfe(identidade), todas = [...(evidencia.notaPrincipal ? [evidencia.notaPrincipal] : []), ...evidencia.historico];
  if (evidencia.documentoId !== i.documentoId) throw new Error("Consulta fiscal não corresponde ao documento solicitado.");
  const autorizacoes = evidencia.autorizacoes;
  const chaves = new Set(autorizacoes.map(a => a.chave));
  const protocolos = new Set(autorizacoes.map(a => `${a.chave}:${a.protocolo}`));
  if (chaves.size === 1 && protocolos.size === 1 && autorizacoes.length) {
    const a = autorizacoes[0];
    // Uma tentativa com outro número/chave, inclusive denegada, nunca é ignorada.
    if (!todas.some(n => (n.chave && n.chave !== a.chave) || (n.codigoResposta !== null && denegacoes.has(n.codigoResposta)))) {
      const dados = conferirAutorizacaoBrasilNfe(i, { chave: a.chave!, numero: a.numero!, serie: a.serie!, protocolo: a.protocolo! });
      return respostaFiscalBrasilNfe(i, { status: "AUTORIZADO", referencia: dados.chave, ...dados }, a.codigoResposta);
    }
  }
  if (!autorizacoes.length && todas.length === 1 && todas[0].emitenteComprovado && todas[0].codigoResposta !== null && denegacoes.has(todas[0].codigoResposta!)) {
    const d = todas[0];
    return respostaFiscalBrasilNfe(i, { status: "DENEGADO", ...(d.chave ? { chave: d.chave, referencia: d.chave } : {}), ...(d.numero ? { numero: d.numero } : {}), ...(d.serie ? { serie: d.serie } : {}), ...(d.protocolo ? { protocolo: d.protocolo } : {}),
      erro: `Consulta identifica denegação (código ${d.codigoResposta}); documento exige conferência fiscal sem reenvio.` }, d.codigoResposta);
  }
  if (evidencia.encontrada && !autorizacoes.length && todas.length === 1 && evidencia.notaPrincipal
    && todas[0].situacaoFornecedor === 3 && todas[0].emitida === false && !todas[0].protocolo
    && todas[0].emitenteComprovado && todas[0].codigoResposta !== null
    && (todas[0].codigoResposta === 0 && !!todas[0].motivoValidacaoXml || rejeicoesConsultaComprovadas.has(todas[0].codigoResposta))) {
    const r = todas[0];
    if (r.chave) { conferirChaveBrasilNfe(r.chave, i); conferirNumeroSerieChaveBrasilNfe(r.chave, r.numero, r.serie); }
    return respostaFiscalBrasilNfe(i, { status: "REJEITADO", ...(r.chave ? { chave: r.chave, referencia: r.chave } : {}), ...(r.numero ? { numero: r.numero } : {}), ...(r.serie ? { serie: r.serie } : {}),
      erro: r.codigoResposta === 0 ? mensagemRejeicaoXmlNfe(r.motivoValidacaoXml) : r.codigoResposta === 181
        ? "SEFAZ rejeitou a nota: CNPJ do destinatário não cadastrado na Receita Federal (código 181). Corrigir o cenário e revisar nova transmissão; reenvio automático permanece bloqueado."
        : r.codigoResposta === 999 ? `${mensagemCodigoSefaz(999, "EMISSAO")} A consulta confirma uma única tentativa, sem autorização. Emita novamente; se o erro se repetir, aguarde alguns minutos.`
        : `${mensagemCodigoSefaz(r.codigoResposta, "EMISSAO")} Consulta identifica uma rejeição fiscal única. Revise os parâmetros aprovados; não reenviar automaticamente.` }, r.codigoResposta);
  }
  // Encontrada:false/Status2/rejeição no histórico não são provas de inexistência
  // atômica nem de idempotência. Este adaptador jamais retorna NAO_ENCONTRADO.
  const codigos = [...new Set(todas.map(n => n.codigoResposta).filter((codigo): codigo is number => codigo !== null && codigo >= 200))].slice(0, 5);
  const motivos = codigos.map(codigo => mensagemCodigoSefaz(codigo, "EMISSAO")).join(" ");
  // O texto diz o que o emissor respondeu, para a pessoa saber se basta aguardar
  // ou se precisa conferir no painel do emissor. Nenhum dos casos libera reenvio.
  const situacao = !evidencia.encontrada
    ? "O emissor ainda não localizou esta nota: a transmissão pode estar em processamento ou não ter chegado. Aguarde alguns minutos e use Consultar resultado. Nenhuma nota é reenviada enquanto o resultado estiver incerto."
    : todas.length > 1 || autorizacoes.length > 1
      ? "O emissor registra mais de uma tentativa para esta nota e elas não apontam um único resultado. Confira todas as tentativas no painel do emissor, sem reenviar."
      : "O emissor recebeu esta nota, mas ainda não informou autorização nem rejeição definitiva. Aguarde alguns minutos e use Consultar resultado, sem reenviar.";
  return respostaFiscalBrasilNfe(i, { status: "PENDENTE_CONFERENCIA", erro: `${motivos ? `${motivos} ` : ""}${situacao}` });
}
