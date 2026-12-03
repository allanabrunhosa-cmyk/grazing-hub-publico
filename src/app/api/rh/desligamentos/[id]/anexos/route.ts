import { headers } from "next/headers";
import { contextoDoHost } from "@/lib/hosts";
import { getSession } from "@/lib/session";
import { ErroRh } from "@/lib/rh/datas";
import { anexarDesligamento } from "@/lib/rh/desligamentos";

// Envio de anexos do desligamento. Rota própria porque Server Actions têm limite de corpo menor.
// A permissão é relida dentro da transação do serviço.
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });
const ID = /^[a-z0-9]{10,40}$/;

export async function POST(pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const cabecalhos = await headers(), contexto = contextoDoHost(cabecalhos);
  if (!contexto || contexto.identidade !== "hub" || cabecalhos.get("origin") !== contexto.origem) return resposta({ erro: "Origem não permitida." }, 403);
  const sessao = await getSession();
  if (!sessao) return resposta({ erro: "Sessão encerrada. Entre novamente." }, 401);
  const { id } = await params;
  if (!ID.test(id)) return resposta({ erro: "Desligamento não encontrado." }, 404);
  try {
    const formulario = await pedido.formData(), enviado = formulario.get("arquivo");
    if (!(enviado instanceof File) || enviado.size === 0) return resposta({ erro: "Envie um arquivo." }, 400);
    if (enviado.size > 16 * 1024 * 1024) return resposta({ erro: "Arquivo grande demais." }, 413);
    await anexarDesligamento(sessao, id, String(formulario.get("chave") ?? ""), { nome: enviado.name, bytes: new Uint8Array(await enviado.arrayBuffer()) });
    return resposta({ ok: true });
  } catch (erro) {
    if (erro instanceof ErroRh) return resposta({ erro: erro.message }, 422);
    throw erro;
  }
}
