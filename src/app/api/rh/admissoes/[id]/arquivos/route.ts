import { headers } from "next/headers";
import { contextoDoHost } from "@/lib/hosts";
import { getSession } from "@/lib/session";
import { ErroRh } from "@/lib/rh/datas";
import { anexarPeloRh, conferirAso, registrarAssinatura } from "@/lib/rh/admissoes";

// Envio de arquivos pelo RH. Fica em rota própria porque Server Actions têm limite de corpo menor.
// A permissão é relida dentro da transação de cada serviço.
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });
const ID = /^[a-z0-9]{10,40}$/;

export async function POST(pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const cabecalhos = await headers(), contexto = contextoDoHost(cabecalhos);
  if (!contexto || contexto.identidade !== "hub" || cabecalhos.get("origin") !== contexto.origem) return resposta({ erro: "Origem não permitida." }, 403);
  const sessao = await getSession();
  if (!sessao) return resposta({ erro: "Sessão encerrada. Entre novamente." }, 401);
  const { id } = await params;
  if (!ID.test(id)) return resposta({ erro: "Admissão não encontrada." }, 404);
  try {
    const formulario = await pedido.formData(), acao = String(formulario.get("acao") ?? ""), enviado = formulario.get("arquivo");
    const arquivo = enviado instanceof File && enviado.size > 0 ? { nome: enviado.name, bytes: new Uint8Array(await enviado.arrayBuffer()) } : undefined;
    if (acao === "documento") { if (!arquivo) return resposta({ erro: "Envie um arquivo." }, 400); await anexarPeloRh(sessao, id, String(formulario.get("tipo") ?? ""), arquivo); }
    else if (acao === "aso") await conferirAso(sessao, id, { dataExame: String(formulario.get("dataExame") ?? ""), dataValidade: String(formulario.get("dataValidade") ?? ""), apto: formulario.get("apto") === "sim", arquivo });
    else if (acao === "assinatura") { if (!arquivo) return resposta({ erro: "Envie o documento assinado." }, 400); await registrarAssinatura(sessao, id, String(formulario.get("documento") ?? ""), String(formulario.get("assinadoEm") ?? ""), arquivo); }
    else return resposta({ erro: "Ação inválida." }, 400);
    return resposta({ ok: true });
  } catch (erro) {
    if (erro instanceof ErroRh) return resposta({ erro: erro.message }, 422);
    throw erro;
  }
}
