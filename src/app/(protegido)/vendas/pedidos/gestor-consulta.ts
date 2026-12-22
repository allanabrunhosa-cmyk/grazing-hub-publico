import "server-only";
import { listarPedidos } from "@/lib/vendas/pedidos";
import { diaNoFuso, diaValido, periodoCalendario } from "@/lib/vendas/pedidos-agenda-dominio";
import { modoGestor, type GestorFiltros } from "./gestor-dominio";

/** A lista cresce por rolagem; a página deixou de ser um filtro da URL. */
export function normalizarFiltrosGestor(entrada: GestorFiltros): GestorFiltros {
  const parametros = { ...entrada };
  delete parametros.pagina;
  return { ...parametros, modo: parametros.modo ?? (parametros.visao === "lista" ? "lista" : undefined), status: parametros.status ?? "todos", ...(parametros.status === "HISTORICO" ? { modo: "lista", baseData: "criacao", etapaGestor: undefined, operacional: undefined, orcamentos: undefined } : {}) };
}

export function agendaGestor(filtros: GestorFiltros, fuso: string) {
  const dia = diaValido(filtros.data) ? filtros.data : diaNoFuso(new Date(), fuso);
  const visao = filtros.visao === "dia" || filtros.visao === "semana" ? filtros.visao : "mes";
  return { ...periodoCalendario(dia, visao), dia, visao, fuso };
}

/** Mesma consulta na abertura e nos pacotes seguintes, para que a rolagem não mude a seleção. */
export function consultarPedidosGestor({ orcamentos, ...filtros }: GestorFiltros, agenda: { inicio: string; fim: string }, faixa: { pagina: number; paginaInicial?: number } = { pagina: 1 }) {
  const de = diaValido(filtros.de) ? filtros.de : undefined;
  const ate = diaValido(filtros.ate) ? filtros.ate : undefined;
  return listarPedidos({ ...filtros, status: filtros.status === "todos" ? "operacionais" : filtros.status, ...(orcamentos === "1" ? { incluirOrcamentos: true } : {}), ...faixa,
    ...(modoGestor(filtros.modo) === "calendario" ? { baseData: "entrega", de: de && de > agenda.inicio ? de : agenda.inicio, ate: ate && ate < agenda.fim ? ate : agenda.fim, incluirSemData: true } : {}),
  });
}
