import { jsPDF } from "jspdf";
import { getSession } from "@/lib/session";
import { acessoPermite } from "@/lib/permissoes/catalogo";
import { disposicaoArquivo } from "@/lib/nome-arquivo";
import { reciboAssinado } from "@/lib/rh/desligamentos";

const ID = /^[a-z0-9]{10,40}$/;
const dataHora = (iso: unknown) => typeof iso === "string" ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

/** Recibo de entrega em PDF: lista cada documento com seu SHA-256, as evidências e o hash do recibo. */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string; entregaId: string }> }) {
  const sessao = await getSession();
  if (!sessao) return new Response(null, { status: 401 });
  if (!acessoPermite(sessao, "rh.desligamentos")) return new Response(null, { status: 403 });
  const { id, entregaId } = await params;
  if (!ID.test(id) || !ID.test(entregaId)) return new Response(null, { status: 404 });
  const r = await reciboAssinado(id, entregaId);
  if (!r) return new Response(null, { status: 404 });
  const ev = r.evidencia as { cpf?: string; assinadoEm?: string; verificadoEm?: string; textoAceite?: string; selfieSha256?: string | null; local?: { lat: number; lng: number; precisao: number } | null; ausencias?: Record<string, string>; userAgent?: string };
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  pdf.setProperties({ title: "Recibo de entrega da rescisão", author: "Grazing HUB" });
  let y = 18;
  const linha = (texto: string, tamanho = 10, negrito = false) => { pdf.setFont("helvetica", negrito ? "bold" : "normal").setFontSize(tamanho); for (const parte of pdf.splitTextToSize(texto, 180) as string[]) { if (y > 280) { pdf.addPage(); y = 18; } pdf.text(parte, 15, y); y += tamanho * 0.5; } y += 1.5; };
  linha("Recibo de entrega de documentos da rescisão", 15, true);
  linha("Grazing Table & Co", 10);
  y += 3;
  linha(`Colaborador: ${r.nome}${r.cargo ? ` · ${r.cargo}` : ""}`);
  linha(`CPF: ***.***.${String(ev.cpf ?? "").slice(6, 9)}-**   Tipo de desligamento: ${r.tipo}`);
  linha(`Identidade confirmada (CPF e código por e-mail) em ${dataHora(ev.verificadoEm)}`);
  linha(`Recebimento confirmado em ${dataHora(ev.assinadoEm)}`);
  y += 3; linha("Documentos entregues", 11, true);
  for (const d of r.documentos) { linha(`${d.rotulo}${d.nome ? ` (${d.nome})` : ""}`); linha(`SHA-256: ${d.sha256}`, 8); }
  y += 3; linha("Declaração", 11, true); linha(ev.textoAceite ?? "");
  y += 3; linha("Evidências", 11, true);
  linha(ev.selfieSha256 ? `Selfie registrada. SHA-256: ${ev.selfieSha256}` : `Selfie não registrada${ev.ausencias?.selfie ? ` (${ev.ausencias.selfie})` : ""}.`, 9);
  linha(ev.local ? `Localização: ${ev.local.lat}, ${ev.local.lng} (precisão de ${ev.local.precisao} m)` : `Localização não registrada${ev.ausencias?.local ? ` (${ev.ausencias.local})` : ""}.`, 9);
  if (ev.userAgent) linha(`Aparelho: ${ev.userAgent}`, 8);
  y += 3; linha(`Hash do recibo (versão ${r.versao}): ${r.reciboHash}`, 9, true);
  linha(r.integro ? "Conferência: o hash foi recalculado a partir dos dados guardados e confere." : "ATENÇÃO: o hash recalculado NÃO confere com o registrado. Não use este recibo como prova sem investigar.", 9, !r.integro);
  linha("Este recibo prova a entrega dos documentos listados; não representa concordância com valores.", 8);
  return new Response(pdf.output("arraybuffer"), { headers: { "Content-Type": "application/pdf", "Content-Disposition": disposicaoArquivo(r.arquivo), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
