import { getSession } from "@/lib/session";
import { podeAcessar } from "@/lib/permissoes/servidor";
import { prisma } from "@/lib/prisma";
import { agendaGestor, consultarPedidosGestor, normalizarFiltrosGestor } from "@/app/(protegido)/vendas/pedidos/gestor-consulta";
import { filtrosDoRetornoGestor } from "@/app/(protegido)/vendas/pedidos/pedidos-navegacao";
import { CAMINHO_PEDIDOS } from "@/lib/hosts";

/** Uma atualização relê de uma vez os pacotes já carregados, até este limite. */
const LIMITE_PACOTES = 20;
const pagina = (valor: string | null) => /^[1-9]\d{0,3}$/.test(valor ?? "") ? Number(valor) : null;

/** Próximos pacotes da rolagem do Gestor. Somente leitura, com os filtros da própria tela. */
export async function GET(requisicao: Request) {
  const cabecalhos = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!await getSession()) return Response.json({ erro: "Sua sessão expirou." }, { status: 401, headers: cabecalhos });
  if (!await podeAcessar("vendas.pedidos")) return Response.json({ erro: "Seu perfil não possui acesso ao Gestor de pedidos." }, { status: 403, headers: cabecalhos });
  const parametros = new URL(requisicao.url).searchParams;
  const ate = pagina(parametros.get("pagina")), de = pagina(parametros.get("paginaInicial") ?? parametros.get("pagina"));
  if (!ate || !de || de > ate) return Response.json({ erro: "Pacote de pedidos inválido." }, { status: 400, headers: cabecalhos });
  try {
    const filtros = normalizarFiltrosGestor(filtrosDoRetornoGestor(`${CAMINHO_PEDIDOS}?${parametros}`));
    const loja = await prisma.configuracaoLoja.findUnique({ where: { id: "singleton" }, select: { fusoHorario: true } });
    const agenda = agendaGestor(filtros, loja?.fusoHorario ?? "America/Sao_Paulo");
    const { pedidos, quantidadeTotal, pagina: atual, paginas } = await consultarPedidosGestor(filtros, agenda, { paginaInicial: de, pagina: Math.min(ate, de + LIMITE_PACOTES - 1) });
    return Response.json({ pedidos, quantidadeTotal, pagina: atual, paginas }, { headers: cabecalhos });
  } catch {
    return Response.json({ erro: "Não foi possível carregar mais pedidos. Tente novamente." }, { status: 503, headers: cabecalhos });
  }
}
