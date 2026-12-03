import { getSession } from "@/lib/session";
import { acessoPermite } from "@/lib/permissoes/catalogo";
import { selfieDaEntrega } from "@/lib/rh/desligamentos";

const ID = /^[a-z0-9]{10,40}$/;
/** Selfie do recibo: dado pessoal sensível, lido só no detalhe por quem pode editar desligamentos. */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string; entregaId: string }> }) {
  const sessao = await getSession();
  if (!sessao) return new Response(null, { status: 401 });
  if (!acessoPermite(sessao, "rh.desligamentos", "editar")) return new Response(null, { status: 403 });
  const { id, entregaId } = await params;
  if (!ID.test(id) || !ID.test(entregaId)) return new Response(null, { status: 404 });
  const selfie = await selfieDaEntrega(id, entregaId);
  if (!selfie) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(selfie.dados), { headers: { "Content-Type": selfie.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
