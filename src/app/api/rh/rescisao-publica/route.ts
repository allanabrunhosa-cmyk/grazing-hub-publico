import { headers } from "next/headers";
import { contextoDoHost } from "@/lib/hosts";
import { disposicaoArquivo } from "@/lib/nome-arquivo";
import { ErroRh } from "@/lib/rh/datas";
import { enviarCodigoRescisao } from "@/lib/rh/email";
import { confirmarReciboPublico, documentoPublico, lerReciboPublico, pedirCodigoPublico, verificarCodigoPublico } from "@/lib/rh/desligamentos";

// Rota pública do colaborador desligado. A credencial é o link pessoal (cabeçalho x-rh-link), mais
// a sessão curta aberta pelo CPF e pelo código (x-rh-sessao). Não usa nem abre sessão do HUB.
const CABECALHOS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: CABECALHOS });
const LIMITE_CORPO = 8 * 1024 * 1024;

export async function POST(pedido: Request) {
  const cabecalhos = await headers(), contexto = contextoDoHost(cabecalhos);
  if (!contexto || contexto.identidade !== "hub" || cabecalhos.get("origin") !== contexto.origem) return resposta({ erro: "Origem não permitida." }, 403);
  if (Number(cabecalhos.get("content-length") ?? 0) > LIMITE_CORPO) return resposta({ erro: "Arquivo grande demais." }, 413);
  const token = cabecalhos.get("x-rh-link") ?? "", sessao = cabecalhos.get("x-rh-sessao") ?? "";
  try {
    const formulario = await pedido.formData(), acao = String(formulario.get("acao") ?? "");
    if (acao === "ler") { const r = await lerReciboPublico(token, sessao); return resposta(r, "erro" in r ? 410 : 200); }
    if (acao === "codigo") {
      const r = await pedirCodigoPublico(token, String(formulario.get("cpf") ?? ""));
      if ("erro" in r) return resposta(r, 400);
      try { await enviarCodigoRescisao(r.envio.email, r.envio.primeiroNome, r.envio.codigo); }
      catch { return resposta({ erro: "Não foi possível enviar o código agora. Tente de novo em instantes ou fale com o RH." }, 503); }
      return resposta({ ok: true, emailMascarado: r.emailMascarado });
    }
    if (acao === "verificar") { const r = await verificarCodigoPublico(token, String(formulario.get("codigo") ?? "")); return resposta(r, "erro" in r ? 400 : 200); }
    if (acao === "documento") {
      const doc = await documentoPublico(token, sessao, String(formulario.get("chave") ?? ""));
      if (!doc) return resposta({ erro: "Confirme o CPF e o código para abrir o documento." }, 401);
      return new Response(new Uint8Array(doc.dados), { headers: { ...CABECALHOS, "Content-Type": doc.mime, "Content-Disposition": disposicaoArquivo(doc.nome, "inline"), "X-Content-Type-Options": "nosniff" } });
    }
    if (acao === "confirmar") {
      const selfie = formulario.get("selfie"), lat = formulario.get("lat"), lng = formulario.get("lng"), precisao = formulario.get("precisao");
      const local = lat != null && lng != null && precisao != null ? { lat: Number(lat), lng: Number(lng), precisao: Number(precisao) } : null;
      const r = await confirmarReciboPublico(token, sessao, { aceite: formulario.get("aceite") === "sim", rolouAteOFim: formulario.get("leu") === "sim", selfie: selfie instanceof File && selfie.size > 0 ? new Uint8Array(await selfie.arrayBuffer()) : null,
        local, ausencias: { selfie: String(formulario.get("ausenciaSelfie") ?? ""), local: String(formulario.get("ausenciaLocal") ?? "") }, userAgent: cabecalhos.get("user-agent") ?? "" });
      return resposta(r, "erro" in r ? 400 : "bloqueios" in r ? 422 : 200);
    }
    return resposta({ erro: "Ação inválida." }, 400);
  } catch (erro) {
    if (erro instanceof ErroRh) return resposta({ erro: erro.message }, /Muitas tentativas/.test(erro.message) ? 429 : 400);
    console.error("[rh] falha no recibo público:", erro instanceof Error ? erro.name : "erro");
    return resposta({ erro: "Não foi possível concluir agora. Tente de novo em instantes." }, 500);
  }
}
