import { NextResponse, type NextRequest } from "next/server";
import { contextoDoHost } from "@/lib/hosts";
import { retornoOAuthLogin } from "@/lib/mcp/retorno-login";
import { configuracaoProvedor, provedorExterno } from "@/lib/login-externo/provedores";
import { iniciarLoginExterno, opcoesCookieEstado } from "@/lib/login-externo/fluxo";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provedor: string }> }) {
  const provedor = provedorExterno((await params).provedor);
  const config = provedor && configuracaoProvedor(provedor);
  const contexto = contextoDoHost(request.headers);
  if (!provedor || !config || !contexto) return new NextResponse("Página não encontrada.", { status: 404 });

  const retornoOAuth = retornoOAuthLogin(request.nextUrl.searchParams.get("retornoOAuth"));
  const { url, cookie } = await iniciarLoginExterno(config, contexto.origem, retornoOAuth);
  const resposta = NextResponse.redirect(url, 302);
  resposta.cookies.set(opcoesCookieEstado(provedor).name, cookie, opcoesCookieEstado(provedor));
  resposta.headers.set("Cache-Control", "no-store");
  resposta.headers.set("Referrer-Policy", "no-referrer");
  return resposta;
}
