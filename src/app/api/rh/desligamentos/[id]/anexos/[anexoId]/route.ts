import { getSession } from "@/lib/session";
import { acessoPermite } from "@/lib/permissoes/catalogo";
import { disposicaoArquivo } from "@/lib/nome-arquivo";
import { arquivoDoDesligamento } from "@/lib/rh/desligamentos";

const ID = /^[a-z0-9]{10,40}$/;
/** Anexo do desligamento: sem URL pública permanente. Confere sessão e permissão a cada leitura. */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string; anexoId: string }> }) {
  const sessao = await getSession();
  if (!sessao) return new Response(null, { status: 401 });
  if (!acessoPermite(sessao, "rh.desligamentos")) return new Response(null, { status: 403 });
  const { id, anexoId } = await params;
  if (!ID.test(id) || !ID.test(anexoId)) return new Response(null, { status: 404 });
  const arquivo = await arquivoDoDesligamento(id, anexoId);
  if (!arquivo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(arquivo.dados), { headers: { "Content-Type": arquivo.mime, "Content-Disposition": disposicaoArquivo(arquivo.nome, "inline"), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
