import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session-token";
import { CAMINHO_RETORNO_APPLE } from "@/lib/login-externo/provedores";
import { CAMINHO_CHEGADA_HUB, CAMINHO_ENTRADA_PEDIDOS, CAMINHO_CONECTOR_ETIQUETAS, CAMINHO_ETIQUETAS, CAMINHO_PEDIDOS, HOST_ETIQUETAS, HOST_ETIQUETAS_LEGADO, HOST_PEDIDOS, caminhoDedicadoPermitido, caminhoPublico, contextoDoHost, recursoEstatico } from "@/lib/hosts";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const contexto = contextoDoHost(request.headers);
  if (!contexto) return new NextResponse("Host não permitido.", { status: 421 });
  if (recursoEstatico(pathname)) return NextResponse.next();
  if (contexto.dedicado && !caminhoDedicadoPermitido(pathname, contexto.identidade)) {
    return new NextResponse("Página não encontrada.", { status: 404 });
  }
  // Callback autenticado exclusivamente pelo adaptador fiscal, sobre bytes originais.
  // MCP tem credencial OAuth própria; apenas o consentimento usa a sessão do HUB.
  if (contexto.identidade === "hub" && ["/api/mcp", "/oauth/token", "/oauth/iniciar", "/oauth/autorizar", "/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp"].includes(pathname)) {
    const resposta = NextResponse.next();
    resposta.headers.set("Cache-Control", "no-store");
    resposta.headers.set("Referrer-Policy", "no-referrer");
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
    return resposta;
  }
  // Admissão e recibo de rescisão por link: a credencial é o link pessoal, conferido pela rota a cada
  // chamada. Não abre sessão de pessoas nem dá acesso a outras páginas ou arquivos.
  if (contexto.identidade === "hub" && ["/admissao", "/api/rh/admissao-publica", "/receber-rescisao", "/api/rh/rescisao-publica"].includes(pathname)) {
    const resposta = NextResponse.next();
    resposta.headers.set("Cache-Control", "no-store");
    resposta.headers.set("Referrer-Policy", "no-referrer");
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
    return resposta;
  }
  // Somente no HUB; não abre sessão de pessoas nem acesso aos arquivos.
  if (contexto.identidade === "hub" && pathname === "/api/fiscal-saida/retorno") {
    const resposta = NextResponse.next();
    resposta.headers.set("Cache-Control", "no-store");
    return resposta;
  }
  // Contrato máquina-a-máquina: a rota valida código único ou credencial revogável
  // no servidor. Não compartilha o cookie nem o fluxo de login de pessoas.
  if (contexto.identidade === "etiquetas" && pathname.startsWith(`${CAMINHO_CONECTOR_ETIQUETAS}/`)) {
    const resposta = NextResponse.next();
    resposta.headers.set("Cache-Control", "no-store");
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
    return resposta;
  }
  // Favoritos antigos chegam ao novo portal; POSTs e conectores já instalados
  // conservam seu host/origem para não interromper operações em andamento.
  if (contexto.host === HOST_ETIQUETAS_LEGADO && ["GET", "HEAD"].includes(request.method)) {
    const destino = new URL(pathname, `https://${HOST_ETIQUETAS}`);
    destino.search = request.nextUrl.search;
    const resposta = NextResponse.redirect(destino);
    resposta.headers.set("Cache-Control", "private, no-store");
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
    return resposta;
  }
  // Mantém as proteções nativas de Server Actions e também exige origem nos POSTs
  // do acesso dedicado (inclusive formulários de login sem JavaScript). Exceção única: o
  // retorno da Apple chega por POST do domínio dela; a rota confere estado assinado e nonce.
  if (contexto.dedicado && !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      pathname !== CAMINHO_RETORNO_APPLE && request.headers.get("origin") !== contexto.origem) {
    return new NextResponse("Origem não permitida.", { status: 403 });
  }

  // Chegada de quem veio do HUB: ainda não há cookie neste endereço. A rota troca o passe
  // de uso único pela sessão e recusa tudo o mais; só leitura, só nos endereços dedicados.
  if (contexto.dedicado && pathname === CAMINHO_CHEGADA_HUB && ["GET", "HEAD"].includes(request.method)) {
    const resposta = NextResponse.next();
    resposta.headers.set("Cache-Control", "private, no-store");
    resposta.headers.set("Referrer-Policy", "no-referrer");
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
    return resposta;
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session && !caminhoPublico(pathname)) {
    const loginUrl = new URL("/login", contexto.origem);
    return NextResponse.redirect(loginUrl);
  }

  // A sessão real é relida no servidor. Um token revogado deve poder abrir /login.

  // Favoritos e links de pedidos também abrem a identidade dedicada. POSTs antigos
  // ficam no host original para preservar o transporte e a origem das Server Actions.
  if (contexto.identidade === "hub" && ["GET", "HEAD"].includes(request.method) &&
      (pathname === CAMINHO_PEDIDOS || pathname.startsWith(`${CAMINHO_PEDIDOS}/`))) {
    const legado = pathname === `${CAMINHO_PEDIDOS}/producao` || pathname === `${CAMINHO_PEDIDOS}/calendario`;
    const destinoPedidos = new URL(legado ? CAMINHO_PEDIDOS : pathname, `https://${HOST_PEDIDOS}`);
    destinoPedidos.search = request.nextUrl.search;
    if (legado) destinoPedidos.searchParams.set("modo", pathname.endsWith("/calendario") ? "calendario" : "quadros");
    // Passa pela rota de entrada do HUB, que leva ao endereço de Pedidos sem novo login
    // e preserva este destino. A origem é a do próprio host, da lista permitida.
    const entrada = new URL(CAMINHO_ENTRADA_PEDIDOS, contexto.origem);
    entrada.searchParams.set("destino", destinoPedidos.pathname + destinoPedidos.search);
    const resposta = NextResponse.redirect(entrada);
    resposta.headers.set("Cache-Control", "private, no-store");
    return resposta;
  }

  // A rota canônica evita o encaminhamento interno de Server Actions do rewrite.
  // Origem vem da lista permitida, nunca de URL/protocolo fornecidos pelo cliente.
  const destino = new URL(contexto.identidade === "pedidos" ? CAMINHO_PEDIDOS : CAMINHO_ETIQUETAS, contexto.origem);
  destino.search = request.nextUrl.search;
  const resposta = contexto.dedicado && pathname === "/"
    ? NextResponse.redirect(destino)
    : NextResponse.next();
  if (contexto.dedicado) {
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
    resposta.headers.set("Cache-Control", "private, no-store");
  }
  return resposta;
}

export const config = {
  matcher: ["/:path*"],
};
