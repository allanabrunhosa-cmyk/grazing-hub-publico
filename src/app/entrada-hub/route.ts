import { NextResponse, type NextRequest } from "next/server";
import { consumirPasseHost } from "@/lib/entrada-host";
import { CAMINHO_ETIQUETAS, contextoDoHost } from "@/lib/hosts";
import { sessionCookieOptions } from "@/lib/session-token";

export const dynamic = "force-dynamic";

/**
 * Chegada ao Validades de quem veio do HUB. Com passe válido grava o cookie deste endereço.
 * Em qualquer outro caso segue para a tela, que mantém a sessão existente ou leva ao login.
 * Só existe no endereço do Validades; a origem vem da lista de hosts, nunca do cliente.
 */
export async function GET(request: NextRequest) {
  const contexto = contextoDoHost(request.headers);
  if (contexto?.identidade !== "etiquetas") return new NextResponse("Página não encontrada.", { status: 404 });
  const token = await consumirPasseHost(request.nextUrl.searchParams.get("passe"), "etiquetas");
  const resposta = new NextResponse(null, { status: 303, headers: {
    Location: new URL(CAMINHO_ETIQUETAS, contexto.origem).toString(),
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow",
  } });
  if (token) resposta.cookies.set(sessionCookieOptions.name, token, sessionCookieOptions);
  return resposta;
}
