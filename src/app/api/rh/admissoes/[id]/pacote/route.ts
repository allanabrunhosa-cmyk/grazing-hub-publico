import { getSession } from "@/lib/session";
import { acessoPermite } from "@/lib/permissoes/catalogo";
import { disposicaoArquivo } from "@/lib/nome-arquivo";
import { ErroRh } from "@/lib/rh/datas";
import { pacoteDaContabilidade } from "@/lib/rh/admissoes";

const ID = /^[a-z0-9]{10,40}$/;
/** Pacote da contabilidade (ZIP): contém ASO e dados pessoais, então exige também saúde ocupacional e dados pessoais. */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getSession();
  if (!sessao) return new Response(null, { status: 401 });
  if (!["rh.admissoes", "rh.admissoes.saude", "rh.colaboradores.dados"].every(recurso => acessoPermite(sessao, recurso))) return new Response(null, { status: 403 });
  const { id } = await params;
  if (!ID.test(id)) return new Response(null, { status: 404 });
  try {
    const pacote = await pacoteDaContabilidade(id);
    if (!pacote) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(pacote.dados), { headers: { "Content-Type": "application/zip", "Content-Disposition": disposicaoArquivo(pacote.nome), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (erro) {
    if (erro instanceof ErroRh) return new Response(erro.message, { status: 409 });
    throw erro;
  }
}
