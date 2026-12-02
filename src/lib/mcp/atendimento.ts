import "server-only";
import { ErroLeituraAtendimento, lerAtendimento, type RotaLeituraAtendimento } from "@/lib/atendimento/leitura-delegada";
import type { NomeAtendimentoMcp } from "./registro-atendimento";
import type { AdaptadorMcp } from "./negocio";
import { ErroMcp } from "./politica";

const LIMITACAO = "Somente leitura. Dados do serviço de Atendimento, filtrados pelas permissões atuais do responsável; esta conexão não envia mensagens nem altera conversas.";
type Parametros = Record<string, string | number | undefined>;
/** Traduz a recusa do Atendimento sem repassar texto livre do outro serviço. */
function erroMcp(e: ErroLeituraAtendimento) {
  if (e.status === 401) return new ErroMcp("insufficient_scope", 403, "O Atendimento não reconheceu o responsável desta conexão. Ele precisa ter acesso ao Atendimento e ter entrado nele ao menos uma vez.");
  if (e.status === 403) return new ErroMcp("insufficient_scope", 403, e.permissao ? `O responsável desta conexão não tem a permissão ${e.permissao} no Atendimento.` : "Consulta não permitida no Atendimento para o responsável desta conexão.");
  if (e.status === 404) return new ErroMcp("invalid_request", 404, "Registro não encontrado no Atendimento.");
  if (e.status === 400 || e.status === 409) return new ErroMcp("invalid_request", 400, "O Atendimento recusou os filtros informados. Confira identificadores, cursor e página.");
  if (e.status === 422) return new ErroMcp("volume_excedido", 422, "A resposta do Atendimento excede o limite desta conexão. Refine a consulta.");
  if (e.status === 429) return new ErroMcp("rate_limit", 429, "O Atendimento limitou as consultas. Aguarde antes de repetir.");
  return new ErroMcp("temporarily_unavailable", 503, "O Atendimento não respondeu. Tente novamente em instantes.");
}
const ler = (rota: RotaLeituraAtendimento, parametros: (d: Record<string, unknown>) => Parametros = () => ({})): AdaptadorMcp => async (d, a) => {
  try { return { ...(await lerAtendimento({ usuarioId: a.acesso.usuarioId, autorizacaoId: a.acesso.autorizacaoId }, rota, parametros(d)) as Record<string, unknown>), limitacao: LIMITACAO }; }
  catch (e) { if (e instanceof ErroLeituraAtendimento) throw erroMcp(e); throw e; }
};
const texto = (v: unknown) => typeof v === "string" && v ? v : undefined;
// O Atendimento numera páginas a partir de zero; o MCP, como nas demais funções, a partir de um.
const paginaZero = (d: Record<string, unknown>) => Number(d.pagina ?? 1) - 1;
export const ADAPTADORES_ATENDIMENTO: Record<NomeAtendimentoMcp, AdaptadorMcp> = {
  atendimento_conversas: ler("/conversas", d => ({ busca: texto(d.busca), estado: texto(d.estado), fila: texto(d.fila), canal: texto(d.canal), pagina: paginaZero(d) })),
  atendimento_mensagens: ler("/historico", d => ({ conversaId: texto(d.conversaId), antes: texto(d.antes), id: texto(d.id) })),
  atendimento_contatos: (d, a) => d.id ? ler("/contato", x => ({ id: texto(x.id) }))(d, a) : ler("/contatos", x => ({ busca: texto(x.busca), pagina: paginaZero(x) }))(d, a),
  atendimento_negocios: ler("/pipeline"),
  atendimento_agenda: ler("/agenda"),
  atendimento_atividades: ler("/atividades", d => ({ usuario: texto(d.usuario), categoria: texto(d.categoria), pagina: paginaZero(d) })),
  atendimento_situacao: async (d, a) => {
    const [situacao, equipe] = await Promise.all([ler("/status")(d, a), ler("/equipe")(d, a).catch(() => null)]);
    return { ...(situacao as Record<string, unknown>), equipe: equipe ? (equipe as { usuarios?: unknown }).usuarios ?? [] : null };
  },
};
