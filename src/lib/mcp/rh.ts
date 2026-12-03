import "server-only";
import { permissaoEfetiva } from "@/lib/permissoes/catalogo";
import type { SessaoAtual } from "@/lib/session";
import { consultarCargos, consultarColaboradores, consultarDadosColaborador } from "@/lib/rh/colaboradores";
import { consultarAdmissoes, detalheAdmissao } from "@/lib/rh/admissoes";
import { consultarEscala, consultarFolgas, previaDoMes } from "@/lib/rh/escalas";
import { consultarDesligamentos, detalheDesligamento } from "@/lib/rh/desligamentos";
import { consultarFreelancers, consultarQuadro, historicoPlantao } from "@/lib/rh/plantao";
import { consultarConfiguracaoRh } from "@/lib/rh/configuracoes";
import { ErroRh, hojeCivilRh } from "@/lib/rh/datas";
import { ErroMcp } from "./politica";
import { enfileirarEfeitoExterno } from "./efeito-externo";
import type { AdaptadorMcp } from "./negocio";
import { FUNCOES_RH_MCP, type NomeEfeitoRhMcp, type NomeRhMcp } from "./registro-rh";

type Ambiente = Parameters<AdaptadorMcp>[1];
// Conexão com restrição financeira de registros é um recorte de leitura do financeiro:
// não combina com dados de pessoal.
function semRestricao(a: Ambiente) {
  if (a.acesso.restricoes.contas !== null || a.acesso.restricoes.lancamentos !== null) throw new ErroMcp("insufficient_scope", 403, "O RH não é compatível com restrições financeiras de registros.");
}
const pode = (s: SessaoAtual, recurso: string, acao: "visualizar" | "editar" = "visualizar") => s.admin || permissaoEfetiva(s.permissoes, s.excecoes, recurso, acao);
const exigir = (s: SessaoAtual, recurso: string, acao: "visualizar" | "editar" = "visualizar") => { if (!pode(s, recurso, acao)) throw new ErroMcp("insufficient_scope", 403, "Ação não permitida."); };
const achado = <T>(v: T | null): T => { if (!v) throw new ErroMcp("invalid_request", 404, "Registro não encontrado."); return v; };
// Regra de negócio recusada pelo serviço (data inválida, mês fora do limite) vira 422 com o motivo.
async function regra<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof ErroRh) throw new ErroMcp("invalid_request", 422, e.message.slice(0, 300)); throw e; }
}

const LEITURAS = {
  rh_colaboradores: async () => { const cargos = await consultarCargos(), colaboradores = await consultarColaboradores(); return { colaboradores, cargos }; },
  rh_colaborador_dados: async (d, a) => { exigir(a.sessao, "rh.colaboradores"); return achado(await consultarDadosColaborador(d.id as string)); },
  rh_admissoes: async (d, a) => {
    if (!d.id) return { admissoes: await consultarAdmissoes({ manutencao: false }), cargos: pode(a.sessao, "rh.colaboradores") ? await consultarCargos() : [] };
    const detalhe = achado(await detalheAdmissao(d.id as string, pode(a.sessao, "rh.admissoes.saude")));
    // Dados pessoais do candidato só com a permissão própria, como no pacote da tela.
    return pode(a.sessao, "rh.colaboradores.dados") ? detalhe : { ...detalhe, dados: {}, celular: "", email: "" };
  },
  rh_escala: async d => regra(() => consultarEscala((d.mes as string | undefined) ?? hojeCivilRh().slice(0, 7))),
  rh_escala_previa: async (d, a) => { exigir(a.sessao, "rh.escalas", "editar"); return regra(() => previaDoMes(d.mes as string, d.operacaoCheia)); },
  rh_folgas: async () => consultarFolgas(),
  rh_desligamentos: async d => d.id ? achado(await detalheDesligamento(d.id as string)) : { desligamentos: await consultarDesligamentos({ manutencao: false }) },
  rh_plantao: async d => regra(async () => {
    const quadro = await consultarQuadro((d.data as string | undefined) ?? hojeCivilRh()), historico = await historicoPlantao(), freelancers = await consultarFreelancers();
    return { quadro, historico, freelancers };
  }),
  rh_configuracao: async () => consultarConfiguracaoRh(),
} satisfies Record<string, AdaptadorMcp>;

const efeito = (nome: NomeEfeitoRhMcp): AdaptadorMcp => async (d, a) => { semRestricao(a); return { efeito: await enfileirarEfeitoExterno(nome, d, a) }; };
const leitura = (f: AdaptadorMcp): AdaptadorMcp => async (d, a) => { semRestricao(a); return f(d, a); };

export const ADAPTADORES_RH = Object.fromEntries(FUNCOES_RH_MCP.map(f =>
  [f.nome, "posAprovacao" in f ? efeito(f.nome as NomeEfeitoRhMcp) : leitura(LEITURAS[f.nome as keyof typeof LEITURAS])])) as Record<NomeRhMcp, AdaptadorMcp>;
