"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { listarPedidos } from "@/lib/vendas/pedidos";
import { rotaGestor, type GestorFiltros } from "./gestor-dominio";

type Resultado = Awaited<ReturnType<typeof listarPedidos>>;
type Pedido = Resultado["pedidos"][number];
type Pacote = Pick<Resultado, "pedidos" | "quantidadeTotal" | "pagina" | "paginas">;
/** "" é a lista inteira; os demais são as colunas do quadro, cada uma com a própria rolagem. */
type Faixa = { filtros: GestorFiltros; pedidos: Pedido[]; pagina: number; paginas: number | null; carregando: boolean; erro: boolean };

const faixaVazia = (filtros: GestorFiltros, pagina: number): Faixa => ({ filtros, pedidos: [], pagina, paginas: null, carregando: false, erro: false });

/**
 * Pacotes carregados pela rolagem, somados à primeira página que vem do servidor. Mudar os
 * filtros recomeça do início; atualizar a tela relê também os pacotes já abertos.
 */
export function usePedidosContinuos(resultado: Resultado, filtros: GestorFiltros, aoDivergir: () => void) {
  const chave = rotaGestor(filtros, { pagina: undefined });
  const [estado, setEstado] = useState<{ chave: string; faixas: Record<string, Faixa> }>({ chave, faixas: {} });
  if (estado.chave !== chave) setEstado({ chave, faixas: {} });
  const faixas = estado.chave === chave ? estado.faixas : {};
  const emCurso = useRef(new Map<string, AbortController>());
  const faixasAtuais = useRef(faixas);
  useEffect(() => { faixasAtuais.current = faixas; });
  useEffect(() => {
    const consultas = emCurso.current;
    return () => { consultas.forEach(c => c.abort()); consultas.clear(); };
  }, [chave]);

  const buscar = useCallback(async (id: string, faixa: GestorFiltros, de: number, ate: number, acrescentar: boolean): Promise<Pacote | null> => {
    emCurso.current.get(id)?.abort();
    const controle = new AbortController();
    emCurso.current.set(id, controle);
    const gravar = (mudar: (atual?: Faixa) => Faixa) => setEstado(v => v.chave === chave ? { ...v, faixas: { ...v.faixas, [id]: mudar(v.faixas[id]) } } : v);
    try {
      const consulta = new URLSearchParams(rotaGestor(faixa, { pagina: String(ate) }).split("?")[1]);
      consulta.set("paginaInicial", String(de));
      const resposta = await fetch(`/api/vendas/pedidos/lista?${consulta}`, { cache: "no-store", signal: controle.signal });
      if (!resposta.ok) throw new Error("consulta recusada");
      const pacote = await resposta.json() as Pacote;
      if (controle.signal.aborted) return null;
      gravar(atual => ({ filtros: faixa, pedidos: acrescentar ? [...atual?.pedidos ?? [], ...pacote.pedidos] : pacote.pedidos, pagina: pacote.pagina, paginas: pacote.paginas, carregando: false, erro: false }));
      return pacote;
    } catch {
      if (!controle.signal.aborted) gravar(atual => ({ ...(atual ?? faixaVazia(faixa, 0)), carregando: false, erro: true }));
      return null;
    } finally {
      if (emCurso.current.get(id) === controle) emCurso.current.delete(id);
    }
  }, [chave]);

  // Atualizar a tela traz só a primeira página: os pacotes seguintes são relidos em seguida.
  const base = useRef(resultado);
  useEffect(() => {
    if (base.current === resultado) return;
    base.current = resultado;
    for (const [id, faixa] of Object.entries(faixasAtuais.current)) {
      const inicio = id ? 1 : 2;
      if (faixa.pagina >= inicio) void buscar(id, faixa.filtros, inicio, faixa.pagina, false);
    }
  }, [resultado, buscar]);

  /** `esperado` é o total já exibido; se mudou, a tela inteira é atualizada para não pular pedidos. */
  function carregar(id: string, faixa: GestorFiltros, esperado: number) {
    if (emCurso.current.has(id)) return;
    const proxima = Math.max(faixas[id]?.pagina ?? 0, id ? 0 : resultado.pagina) + 1;
    setEstado(v => v.chave === chave ? { ...v, faixas: { ...v.faixas, [id]: { ...(v.faixas[id] ?? faixaVazia(faixa, id ? 0 : resultado.pagina)), filtros: faixa, carregando: true, erro: false } } } : v);
    void buscar(id, faixa, proxima, proxima, true).then(pacote => { if (pacote && pacote.quantidadeTotal !== esperado) aoDivergir(); });
  }
  function atualizarPedido(id: string, mudancas: Partial<Pedido>) {
    setEstado(v => ({ ...v, faixas: Object.fromEntries(Object.entries(v.faixas).map(([canal, f]) => [canal, { ...f, pedidos: f.pedidos.map(p => p.id === id ? { ...p, ...mudancas } : p) }])) }));
  }
  return { faixas, carregar, atualizarPedido };
}

/** A primeira página é sempre a mais recente e prevalece sobre os pacotes já carregados. */
export function unirPedidos(base: Pedido[], faixas: Record<string, { pedidos: Pedido[] }>) {
  const vistos = new Map(base.map(p => [p.id, p]));
  for (const faixa of Object.values(faixas)) for (const p of faixa.pedidos) if (!vistos.has(p.id)) vistos.set(p.id, p);
  return [...vistos.values()];
}
