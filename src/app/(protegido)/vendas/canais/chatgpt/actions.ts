"use server";
import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/lib/permissoes/servidor";
import { gerarFeedChatgptManual } from "@/lib/feeds/chatgpt/manual";

/** Gera o feed do ChatGPT agora, sem esperar a agenda diária. Quem pode editar produtos pode gerar. */
export async function gerarFeedChatgptAction() {
  const sessao = await exigirPermissao("vendas.produtos", "editar");
  const resultado = await gerarFeedChatgptManual(sessao);
  revalidatePath("/vendas/canais/chatgpt");
  return resultado.ok
    ? { ok: true as const, incluidos: resultado.geracao.incluidos, excluidos: resultado.geracao.excluidos.length }
    : { erro: resultado.erro };
}
