import JSZip from "jszip";
import { nomeArquivoGrazing } from "@/lib/nome-arquivo";
import type { AmbienteDashboardFiscal } from "./tipos";

export const LIMITE_NOTAS_RECEITA = 2000;
export const LIMITE_BYTES_RECEITA = 50 * 1024 * 1024;
export class ErroExportacaoReceita extends Error {}
export type XmlReceita = { chave: string; modelo: 55 | 65 | null; xml: string };

/** Dentro do ZIP, a chave de acesso é o nome usual nos sistemas contábeis. */
export function nomeXmlReceita(nota: Pick<XmlReceita, "chave" | "modelo">) {
  return `${nota.chave.replace(/\D/g, "")}-${nota.modelo === 65 ? "nfce" : "nfe"}.xml`;
}
export function nomeZipReceita(periodo: { de: string; ate: string }, ambiente: AmbienteDashboardFiscal) {
  const { de, ate } = periodo;
  const intervalo = de && ate ? `${de} a ${ate}` : de ? `desde ${de}` : ate ? `até ${ate}` : "todas";
  return nomeArquivoGrazing("XML receita", "zip", ambiente === "HOMOLOGACAO" ? `${intervalo} homologação` : intervalo);
}
export async function compactarXmlsReceita(notas: XmlReceita[]) {
  const zip = new JSZip();
  for (const nota of notas) zip.file(nomeXmlReceita(nota), nota.xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
