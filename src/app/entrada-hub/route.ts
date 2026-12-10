import { NextResponse, type NextRequest } from "next/server";
import { consumirPasseHost } from "@/lib/entrada-host";
import { CAMINHO_ETIQUETAS, contextoDoHost, destinoPedidosSeguro } from "@/lib/hosts";
import { getSession } from "@/lib/session";
import { sessionCookieOptions } from "@/lib/session-token";

export const dynamic = "force-dynamic";

/**
 * Chegada ao Validades ou ao Gestor de pedidos de quem veio do HUB. Com passe válido grava o
 * cookie deste endereço; se a mesma conta já tem sessão aqui, ela é mantida. Em qualquer
 * outro caso segue para a tela, que mantém a sessão existente ou leva ao login. Só existe
 * nos endereços dedicados; a origem vem da lista de hosts, nunca do cliente.
 */
export async function GET(request: NextRequest) {
  const contexto = contextoDoHost(request.headers);
  if (!contexto || contexto.identidade === "hub") return new NextResponse("Página não encontrada.", { status: 404 });
  const atual = await getSession();
  const token = await consumirPasseHost(request.nextUrl.searchParams.get("passe"), contexto.identidade, atual?.userId);
  const caminho = contexto.identidade === "pedidos" ? destinoPedidosSeguro(request.nextUrl.searchParams.get("destino")) : CAMINHO_ETIQUETAS;
  const resposta = new NextResponse(null, { status: 303, headers: {
    Location: new URL(caminho, contexto.origem).toString(),
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow",
  } });
  if (token) resposta.cookies.set(sessionCookieOptions.name, token, sessionCookieOptions);
  return resposta;
}
