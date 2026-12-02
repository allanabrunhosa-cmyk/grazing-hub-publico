import { getSession } from "@/lib/session";
import { acessoPermite } from "@/lib/permissoes/catalogo";
import { disposicaoArquivo } from "@/lib/nome-arquivo";
import { arquivoDaAdmissao } from "@/lib/rh/admissoes";

const ID = /^[a-z0-9]{10,40}$/;
/** Documento da admissão: sem URL permanente pública. Confere sessão e permissão a cada leitura; o ASO exige saúde ocupacional. */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string; arquivoId: string }> }) {
  const sessao = await getSession();
  if (!sessao) return new Response(null, { status: 401 });
  if (!acessoPermite(sessao, "rh.admissoes")) return new Response(null, { status: 403 });
  const { id, arquivoId } = await params;
  if (!ID.test(id) || !ID.test(arquivoId)) return new Response(null, { status: 404 });
  const arquivo = await arquivoDaAdmissao(id, arquivoId);
  if (!arquivo) return new Response(null, { status: 404 });
  if (arquivo.tipo === "aso" && !acessoPermite(sessao, "rh.admissoes.saude")) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(arquivo.dados), { headers: { "Content-Type": arquivo.mime, "Content-Disposition": disposicaoArquivo(arquivo.nome, "inline"), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
