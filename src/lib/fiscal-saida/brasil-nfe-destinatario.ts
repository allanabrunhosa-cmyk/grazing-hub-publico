import { identidadeFiscalCobranca } from "@/lib/vendas/cliente-cobranca";
import type { DocumentoBrasilNfe } from "./brasil-nfe-contrato";
import { cpfValido } from "@/lib/documento-brasileiro";
import { MUNICIPIOS_NFSE } from "@/lib/nfse/municipios";

type Registro = Record<string, unknown>;
const objeto = (v: unknown): Registro => v && typeof v === "object" && !Array.isArray(v) ? v as Registro : {};
const texto = (v: unknown) => typeof v === "string" ? v.trim() : "";
const UFS_IBGE: Record<string, string> = { RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17", MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53" };
export type EntradaDestinatarioBrasilNfe = {
  modelo: 55 | 65;
  indicadorPresenca: number;
  comprador: unknown;
  cobranca: unknown;
  /** Decisão da operação no servidor, sem inferir que todo CNPJ é contribuinte. */
  consumidorFinal: boolean;
  /** A nota sai sem a IE da cobrança; só para `entregaInternaSpContribuinteOutraUf`. */
  omitirInscricaoEstadual?: boolean;
};
/** RICMS/SP, art. 52, § 3º, e RC 17268/2018: a entrega em São Paulo torna a venda
 * interna mesmo para contribuinte de outra UF. A NF-e leva o endereço do cadastro,
 * porque a SEFAZ busca o CNPJ junto com a UF (rejeição 181), e sai sem a IE e com
 * indicador 9, porque contribuinte de fora em operação interna é recusado (521).
 * Retirada e revenda ficam de fora: a mercadoria pode seguir para a outra UF. */
export function entregaInternaSpContribuinteOutraUf(e: {
  modelo: "55" | "65"; atendimento: string | null; consumidorFinal: boolean; ufEmitente: unknown; comprador: unknown; cobranca: unknown; entrega: unknown;
}): boolean {
  const uf = (v: unknown) => texto(objeto(v).uf).toUpperCase(), ie = texto(objeto(e.comprador).inscricaoEstadual).toUpperCase();
  return e.modelo === "55" && e.atendimento === "ENTREGA" && e.consumidorFinal && e.ufEmitente === "SP" && uf(e.entrega) === "SP"
    && !!UFS_IBGE[uf(e.cobranca)] && uf(e.cobranca) !== "SP" && !!ie && ie !== "ISENTO";
}
/** Informação complementar recomendada pela RC 20809/2019, item 6. Acompanha o grupo G, não o substitui. */
export function observacaoEntregaInternaSp(entrega: unknown): string {
  const e = objeto(entrega), rua = [e.logradouro, e.numero, e.complemento, e.bairro].map(texto).filter(Boolean).join(", ");
  return `Operação interna, nos termos do art. 52, § 3º, do RICMS/SP: mercadoria entregue a consumidor final em ${rua}, ${texto(e.cidade)}/${texto(e.uf).toUpperCase()}, CEP ${texto(e.cep)}.`;
}
/** Endereço fotografado no formato do emissor, com o código IBGE obtido por cidade e UF exatas. */
function traduzirEndereco(valor: unknown, rotulo: string): { endereco: Record<string, unknown>; pendencias: string[] } {
  const endereco = objeto(valor), pendencias: string[] = [];
  const pais = texto(endereco.pais).toLocaleUpperCase("pt-BR");
  if (pais !== "BRASIL" && pais !== "BR") pendencias.push(`${rotulo}: confirmar país Brasil; operação exterior exige contrato fiscal próprio.`);
  const cep = texto(endereco.cep).replace(/[-\s]/g, ""), uf = texto(endereco.uf).toUpperCase();
  const cidade = texto(endereco.cidade);
  const normalizarMunicipio = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLocaleUpperCase("pt-BR");
  const municipios = cidade && UFS_IBGE[uf] ? MUNICIPIOS_NFSE.filter(m => m.uf === uf && normalizarMunicipio(m.nome) === normalizarMunicipio(cidade)) : [];
  const codigosInformados = [endereco.codigoMunicipio, endereco.codigoIbge].filter(v => v != null && !(typeof v === "string" && !v.trim()));
  const codigoAusente = codigosInformados.length === 0;
  const codigoMunicipio = codigoAusente ? municipios.length === 1 ? municipios[0].codigo : "" : texto(codigosInformados[0]);
  const codigosCoerentes = codigosInformados.every(v => typeof v === "string" && texto(v) === codigoMunicipio);
  if (!/^\d{8}$/.test(cep)) pendencias.push(`${rotulo}: CEP deve conter oito dígitos.`);
  if (!UFS_IBGE[uf]) pendencias.push(`${rotulo}: UF brasileira ausente ou inválida.`);
  if (!codigosCoerentes || !/^\d{7}$/.test(codigoMunicipio) || codigoMunicipio.slice(0, 2) !== UFS_IBGE[uf] || municipios.length === 1 && codigoMunicipio !== municipios[0].codigo) pendencias.push(`${rotulo}: código IBGE de sete dígitos deve estar comprovado e corresponder à cidade e à UF; não inferir pelo CEP.`);
  for (const campo of ["logradouro", "numero", "bairro", "cidade"] as const) {
    const s = texto(endereco[campo]);
    if (!s || s.length > 60 || /[\u0000-\u001f]/.test(s)) pendencias.push(`${rotulo}: ${campo} deve conter de 1 a 60 caracteres.`);
  }
  if (texto(endereco.complemento).length > 60) pendencias.push(`${rotulo}: complemento deve conter até 60 caracteres.`);
  return { pendencias, endereco: { Cep: cep, Logradouro: texto(endereco.logradouro), Numero: texto(endereco.numero), Bairro: texto(endereco.bairro), Municipio: cidade, CodMunicipio: codigoMunicipio, Uf: uf, CodPais: 1058, Pais: "BRASIL", ...(texto(endereco.complemento) ? { Complemento: texto(endereco.complemento) } : {}) } };
}
export const PENDENCIA_CPF_RECEBEDOR = "Informe o CPF de quem recebeu o pedido em São Paulo. A NF-e exige um documento no local de entrega, e o CNPJ do cliente é de outro estado.";
export const PENDENCIA_NOME_RECEBEDOR = "Local de entrega: informe no pedido o nome de quem recebe, com 2 a 60 caracteres.";
/** Grupo G (local de entrega), confirmado pela contabilidade em 29/12/2026. Leva o recebedor, com o CPF
 * informado na emissão: o CNPJ de outra UF é recusado pela SEFAZ (185, regra 12G02-10), e o emissor não
 * gera a tag quando o documento vai vazio. */
export function localEntregaInternaSp(entrega: unknown, destinatario: unknown, cpfRecebedor?: string): { entrega?: DocumentoBrasilNfe["Entrega"]; pendencias: string[] } {
  const { endereco, pendencias } = traduzirEndereco(entrega, "Endereço de entrega"), nome = texto(objeto(destinatario).nome);
  if (nome.length < 2 || nome.length > 60 || /[\u0000-\u001f]/.test(nome)) pendencias.push(PENDENCIA_NOME_RECEBEDOR);
  if (!cpfRecebedor || !cpfValido(cpfRecebedor)) pendencias.push(PENDENCIA_CPF_RECEBEDOR);
  return pendencias.length || !cpfRecebedor ? { pendencias } : { pendencias, entrega: { CpfCnpj: cpfRecebedor, Nome: nome, Endereco: endereco } };
}
/** CPF já fotografado no grupo G, para refazer a mesma conta sem pedi-lo de novo. */
export function cpfRecebedorFotografado(documento: unknown): string | undefined {
  const cpf = objeto(objeto(documento).Entrega).CpfCnpj;
  return typeof cpf === "string" && /^\d{11}$/.test(cpf) ? cpf : undefined;
}
/** Traduz dados fotografados, nunca consulta/preenche cadastros atuais. Código
 * ausente pode ser resolvido na tabela oficial por cidade/UF exatas e unívocas,
 * sem inferência pelo CEP nem alteração do endereço fotografado. */
export function resolverDestinatarioBrasilNfe(entrada: EntradaDestinatarioBrasilNfe): { cliente?: DocumentoBrasilNfe["Cliente"]; pendencias: string[] } {
  const comprador = identidadeFiscalCobranca(objeto(entrada.comprador), entrada.cobranca);
  const pendencias: string[] = [];
  const documentoBruto = texto(comprador.documento), documento = documentoBruto.replace(/[.\s/-]/g, "");
  const obrigatorio = entrada.modelo === 55 || entrada.indicadorPresenca === 4;
  if (!documentoBruto && !obrigatorio) return { pendencias };
  if (!/^(?:\d{11}|\d{14})$/.test(documento)) pendencias.push("Destinatário: informar CPF/CNPJ fiscal com 11/14 dígitos, sem letras.");
  const nome = texto(comprador.tipo === "PJ" ? comprador.razaoSocial : comprador.nome);
  if (!nome || nome.length > 60 || /[\u0000-\u001f]/.test(nome)) pendencias.push("Destinatário: nome/razão social fiscal deve conter de 1 a 60 caracteres.");
  const ie = entrada.omitirInscricaoEstadual ? "" : texto(comprador.inscricaoEstadual);
  // IE preenchida comprova necessidade de indicador contribuinte; ausência não
  // transforma automaticamente empresa PJ em contribuinte ou isenta.
  const indicador = comprador.indicadorIe === 1 || comprador.indicadorIe === 2 || comprador.indicadorIe === 9 ? comprador.indicadorIe : ie && ie.toUpperCase() !== "ISENTO" ? 1 : entrada.consumidorFinal ? 9 : undefined;
  if (indicador === undefined) pendencias.push("Destinatário: confirmar indicador IE (contribuinte, isento ou não contribuinte) para a operação.");
  if (indicador === 1 && !/^\d{2,14}$/.test(ie.replace(/[.\s/-]/g, ""))) pendencias.push("Destinatário contribuinte: informar inscrição estadual fiscal válida, sem letras.");
  if (indicador === 2 && ie && ie.toUpperCase() !== "ISENTO") pendencias.push("Destinatário isento: não enviar uma inscrição estadual preenchida.");
  if (indicador === 9 && ie && ie.toUpperCase() !== "ISENTO") pendencias.push("Destinatário não contribuinte: inscrição estadual preenchida exige conferência do indicador.");
  let enderecoFiscal: Record<string, unknown> | undefined;
  if (obrigatorio) {
    const traduzido = traduzirEndereco(entrada.cobranca, "Endereço fiscal de cobrança");
    pendencias.push(...traduzido.pendencias); enderecoFiscal = traduzido.endereco;
  }
  if (pendencias.length || indicador === undefined) return { pendencias };
  return { pendencias, cliente: { CpfCnpj: documento, NmCliente: nome, IndicadorIe: indicador, ...(indicador === 1 ? { Ie: ie.replace(/[.\s/-]/g, "") } : {}), ...(enderecoFiscal ? { Endereco: enderecoFiscal } : {}) } };
}
