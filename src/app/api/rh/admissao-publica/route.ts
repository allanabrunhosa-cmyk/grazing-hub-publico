import { headers } from "next/headers";
import { contextoDoHost } from "@/lib/hosts";
import { ErroRh } from "@/lib/rh/datas";
import { anexarPublico, enviarPublico, lerAdmissaoPublica, removerArquivoPublico, salvarRascunhoPublico } from "@/lib/rh/admissoes";

// Rota pública do candidato: a credencial é o link pessoal, enviado em cabeçalho (nunca na URL).
// Não usa nem abre sessão do HUB. Toda chamada confere o link de novo no servidor.
const CABECALHOS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: CABECALHOS });
const LIMITE_CORPO = 16 * 1024 * 1024;

export async function POST(pedido: Request) {
  const cabecalhos = await headers(), contexto = contextoDoHost(cabecalhos);
  if (!contexto || contexto.identidade !== "hub" || cabecalhos.get("origin") !== contexto.origem) return resposta({ erro: "Origem não permitida." }, 403);
  if (Number(cabecalhos.get("content-length") ?? 0) > LIMITE_CORPO) return resposta({ erro: "Arquivo grande demais." }, 413);
  const token = cabecalhos.get("x-rh-link") ?? "";
  try {
    const formulario = await pedido.formData(), acao = String(formulario.get("acao") ?? "");
    if (acao === "ler") { const r = await lerAdmissaoPublica(token); return resposta(r, "erro" in r ? 410 : 200); }
    if (acao === "rascunho") {
      const texto = String(formulario.get("campos") ?? "");
      if (texto.length > 40_000) return resposta({ erro: "Preenchimento grande demais." }, 400);
      const r = await salvarRascunhoPublico(token, JSON.parse(texto));
      return resposta(r, "erro" in r ? 410 : 200);
    }
    if (acao === "arquivo") {
      const arquivo = formulario.get("arquivo");
      if (!(arquivo instanceof File)) return resposta({ erro: "Envie um arquivo." }, 400);
      if (arquivo.size > LIMITE_CORPO) return resposta({ erro: "Arquivo grande demais." }, 413);
      const r = await anexarPublico(token, String(formulario.get("tipo") ?? ""), { nome: arquivo.name, bytes: new Uint8Array(await arquivo.arrayBuffer()) });
      return resposta(r, "erro" in r ? 410 : 200);
    }
    if (acao === "remover") { const r = await removerArquivoPublico(token, String(formulario.get("arquivoId") ?? "")); return resposta(r, "erro" in r ? 410 : 200); }
    if (acao === "enviar") { const r = await enviarPublico(token); return resposta(r, "erro" in r ? 410 : "camposFaltantes" in r ? 422 : 200); }
    return resposta({ erro: "Ação inválida." }, 400);
  } catch (erro) {
    if (erro instanceof ErroRh) return resposta({ erro: erro.message }, /Muitas tentativas/.test(erro.message) ? 429 : 400);
    if (erro instanceof SyntaxError) return resposta({ erro: "Preenchimento inválido." }, 400);
    console.error("[rh] falha na admissão pública:", erro instanceof Error ? erro.name : "erro");
    return resposta({ erro: "Não foi possível salvar agora. Tente de novo em instantes." }, 500);
  }
}
