import { NextResponse, type NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes/servidor";
import { criarPasseHost } from "@/lib/entrada-host";
import { CAMINHO_CHEGADA_HUB, contextoDoHost, origemEtiquetas } from "@/lib/hosts";

export const dynamic = "force-dynamic";

/**
 * Atalho do HUB para o Validades. A pessoa já autenticada e com acesso segue com um passe
 * de uso único e não digita a senha de novo. Sem sessão vai ao login; sem permissão, à
 * página de acesso negado. O endereço de destino confere tudo outra vez.
 */
export async function GET(request: NextRequest) {
  const contexto = contextoDoHost(request.headers);
  if (contexto?.identidade !== "hub") return new NextResponse("Página não encontrada.", { status: 404 });
  const sessao = await exigirPermissao("producao");
  const destino = new URL(CAMINHO_CHEGADA_HUB, origemEtiquetas(contexto));
  destino.searchParams.set("passe", await criarPasseHost(sessao, "etiquetas"));
  return new NextResponse(null, { status: 303, headers: {
    Location: destino.toString(), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
