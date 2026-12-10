import { NextResponse, type NextRequest } from "next/server";
import { exigirSessao } from "@/lib/permissoes/servidor";
import { criarPasseHost } from "@/lib/entrada-host";
import { CAMINHO_CHEGADA_HUB, contextoDoHost, destinoPedidosSeguro, origemDedicada } from "@/lib/hosts";

export const dynamic = "force-dynamic";

/**
 * Atalho do HUB para o Gestor de pedidos. A pessoa já autenticada segue com um passe de uso
 * único e não digita a senha de novo. O passe só abre, no outro endereço, a sessão da mesma
 * conta: cada página de Pedidos continua conferindo a própria permissão. `destino` preserva
 * o link ou favorito pedido e só aceita páginas que o endereço de Pedidos já serve.
 */
export async function GET(request: NextRequest) {
  const contexto = contextoDoHost(request.headers);
  if (contexto?.identidade !== "hub") return new NextResponse("Página não encontrada.", { status: 404 });
  const sessao = await exigirSessao();
  const destino = new URL(CAMINHO_CHEGADA_HUB, origemDedicada(contexto, "pedidos"));
  destino.searchParams.set("passe", await criarPasseHost(sessao, "pedidos"));
  destino.searchParams.set("destino", destinoPedidosSeguro(request.nextUrl.searchParams.get("destino")));
  return new NextResponse(null, { status: 303, headers: {
    Location: destino.toString(), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
