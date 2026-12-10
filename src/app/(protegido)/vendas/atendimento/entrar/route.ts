import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes/servidor";
import { criarPasseAtendimento } from "@/lib/atendimento/entrada-hub";

export const dynamic = "force-dynamic";

/**
 * Atalho do HUB para o Atendimento. A pessoa já autenticada e com acesso ao Atendimento
 * segue com um passe de uso único e não digita a senha de novo. Sem sessão vai ao login;
 * sem permissão, à página de acesso negado. O Atendimento confere tudo outra vez.
 */
export async function GET() {
  const sessao = await exigirPermissao("crm");
  const destino = await criarPasseAtendimento(sessao);
  return new NextResponse(null, { status: 303, headers: {
    Location: destino.toString(), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
