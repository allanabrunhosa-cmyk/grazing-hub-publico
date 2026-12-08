import { NextResponse, type NextRequest } from "next/server";
import { contextoDoHost } from "@/lib/hosts";
import { sessionCookieOptions } from "@/lib/session-token";
import { configuracaoProvedor, provedorExterno, type ProvedorExterno } from "@/lib/login-externo/provedores";
import { COOKIE_ESTADO_EXTERNO, concluirLoginExterno, opcoesCookieEstado } from "@/lib/login-externo/fluxo";
import { abrirSessaoPorEmailVerificado } from "@/lib/login-externo/entrada";
import { registrarAutenticacao } from "@/lib/atividades/autenticacao";

type Contexto = { params: Promise<{ provedor: string }> };
type Retorno = { code?: string | null; state?: string | null; erro?: string | null };

const texto = (valor: unknown) => (typeof valor === "string" ? valor : null);

// O retorno da Apple é um POST vindo de outro site. Uma página intermediária faz a
// navegação final partir do próprio HUB, para o cookie de sessão (SameSite=Lax) seguir junto.
function responder(provedor: ProvedorExterno, origem: string, caminho: string) {
  const destino = new URL(caminho, origem).toString();
  const resposta = provedor === "apple"
    ? new NextResponse(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${destino.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"><title>Grazing HUB</title></head><body></body></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } })
    : NextResponse.redirect(destino, 303);
  resposta.cookies.set(COOKIE_ESTADO_EXTERNO, "", { ...opcoesCookieEstado(provedor), maxAge: 0 });
  resposta.headers.set("Cache-Control", "no-store");
  resposta.headers.set("Referrer-Policy", "no-referrer");
  resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
  return resposta;
}

async function concluir(request: NextRequest, provedor: ProvedorExterno, retorno: Retorno) {
  const config = configuracaoProvedor(provedor);
  const contexto = contextoDoHost(request.headers);
  if (!config || !contexto) return new NextResponse("Página não encontrada.", { status: 404 });
  const falha = `/login?erroExterno=${provedor}`;

  const resultado = await concluirLoginExterno(config, {
    ...retorno, origem: contexto.origem, cookieEstado: request.cookies.get(COOKIE_ESTADO_EXTERNO)?.value,
  });
  if (!resultado.ok) {
    // Somente o código do motivo: nenhum e-mail, token ou resposta do provedor entra no log.
    console.error("login_externo_recusado", provedor, resultado.motivo);
    if (resultado.motivo !== "provedor_recusou") await registrarAutenticacao(null, "LOGIN_RECUSADO");
    return responder(provedor, contexto.origem, falha);
  }

  const sufixoRetorno = resultado.retornoOAuth ? `&retornoOAuth=${resultado.retornoOAuth}` : "";
  let token: string | null;
  try { token = await abrirSessaoPorEmailVerificado(resultado.email); }
  catch { return responder(provedor, contexto.origem, `/login?erroExterno=indisponivel${sufixoRetorno}`); }
  if (!token) return responder(provedor, contexto.origem, `${falha}${sufixoRetorno}`);

  const resposta = responder(provedor, contexto.origem, resultado.retornoOAuth ? `/oauth/autorizar?solicitacao=${resultado.retornoOAuth}` : "/");
  resposta.cookies.set(sessionCookieOptions.name, token, sessionCookieOptions);
  return resposta;
}

export async function GET(request: NextRequest, { params }: Contexto) {
  const provedor = provedorExterno((await params).provedor);
  if (provedor !== "google") return new NextResponse("Página não encontrada.", { status: 404 });
  const q = request.nextUrl.searchParams;
  return concluir(request, provedor, { code: q.get("code"), state: q.get("state"), erro: q.get("error") });
}

export async function POST(request: NextRequest, { params }: Contexto) {
  const provedor = provedorExterno((await params).provedor);
  if (provedor !== "apple") return new NextResponse("Página não encontrada.", { status: 404 });
  let dados: FormData;
  try { dados = await request.formData(); }
  catch { return new NextResponse("Requisição inválida.", { status: 400 }); }
  return concluir(request, provedor, { code: texto(dados.get("code")), state: texto(dados.get("state")), erro: texto(dados.get("error")) });
}
