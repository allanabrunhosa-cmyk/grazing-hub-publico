import { getSession } from "@/lib/session";
import { podeAcessar } from "@/lib/permissoes/servidor";
import { ErroPeriodoDashboard } from "@/lib/fiscal-dashboard/dominio";
import { compactarXmlsReceita, ErroExportacaoReceita, nomeZipReceita } from "@/lib/fiscal-dashboard/exportacao-receita";
import { lerXmlsReceitaDashboard } from "@/lib/fiscal-dashboard/servidor";
import { disposicaoArquivo } from "@/lib/nome-arquivo";

/** Mesmas permissões exigidas para abrir uma nota de saída no painel. */
const RECURSOS = ["financeiro.fiscal.painel", "financeiro.fiscal.emissao", "vendas.pedidos"] as const;

export async function GET(requisicao: Request) {
  if (!(await getSession())) return Response.json({ erro: "Sua sessão expirou." }, { status: 401 });
  for (const recurso of RECURSOS) if (!(await podeAcessar(recurso))) return Response.json({ erro: "Seu acesso não permite baixar os XML das notas de saída." }, { status: 403 });
  const consulta = new URL(requisicao.url).searchParams;
  const parametros = Object.fromEntries(["ambiente", "mes", "de", "ate"].map(nome => [nome, consulta.get(nome) ?? undefined]));
  try {
    const { notas, canceladas, ausentes, periodo, ambiente } = await lerXmlsReceitaDashboard(parametros);
    if (!notas.length && !canceladas.length) return Response.json({ erro: "Nenhum XML de receita disponível neste período." }, { status: 404 });
    const conteudo = await compactarXmlsReceita(notas, canceladas);
    return new Response(conteudo as BodyInit, { headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": disposicaoArquivo(nomeZipReceita(periodo, ambiente)),
      "X-Notas-Incluidas": String(notas.length), "X-Notas-Ausentes": String(ausentes),
      "X-Notas-Canceladas": String(canceladas.length), "X-Cancelamentos-Ausentes": String(canceladas.filter(nota => !nota.xmlCancelamento).length),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch (erro) {
    if (erro instanceof ErroPeriodoDashboard || erro instanceof ErroExportacaoReceita) return Response.json({ erro: erro.message }, { status: 400 });
    return Response.json({ erro: "Não foi possível gerar o arquivo. Tente novamente." }, { status: 500 });
  }
}
