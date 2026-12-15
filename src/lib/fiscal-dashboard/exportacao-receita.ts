import JSZip from "jszip";
import { nomeArquivoGrazing } from "@/lib/nome-arquivo";
import type { AmbienteDashboardFiscal } from "./tipos";

export const LIMITE_NOTAS_RECEITA = 2000;
export const LIMITE_BYTES_RECEITA = 50 * 1024 * 1024;
export class ErroExportacaoReceita extends Error {}
export type XmlReceita = { chave: string; modelo: 55 | 65 | null; xml: string };
export type XmlCancelada = XmlReceita & { xmlCancelamento: string | null };

/** Dentro do ZIP, a chave de acesso é o nome usual nos sistemas contábeis. */
export function nomeXmlReceita(nota: Pick<XmlReceita, "chave" | "modelo">) {
  return `${nota.chave.replace(/\D/g, "")}-${nota.modelo === 65 ? "nfce" : "nfe"}.xml`;
}
export function nomeZipReceita(periodo: { de: string; ate: string }, ambiente: AmbienteDashboardFiscal) {
  const { de, ate } = periodo;
  const intervalo = de && ate ? `${de} a ${ate}` : de ? `desde ${de}` : ate ? `até ${ate}` : "todas";
  return nomeArquivoGrazing("XML receita", "zip", ambiente === "HOMOLOGACAO" ? `${intervalo} homologação` : intervalo);
}
/** Receita na raiz; canceladas em pasta própria, para não serem somadas como receita. */
export async function compactarXmlsReceita(notas: XmlReceita[], canceladas: XmlCancelada[] = []) {
  const zip = new JSZip();
  for (const nota of notas) zip.file(nomeXmlReceita(nota), nota.xml);
  for (const nota of canceladas) {
    const nome = nomeXmlReceita(nota);
    zip.file(`Canceladas/${nome}`, nota.xml);
    if (nota.xmlCancelamento) zip.file(`Canceladas/${nome.replace(/\.xml$/, "-cancelamento.xml")}`, nota.xmlCancelamento);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
