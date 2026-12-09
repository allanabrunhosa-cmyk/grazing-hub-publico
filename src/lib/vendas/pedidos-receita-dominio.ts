// Chave "Pedidos geram receita": vive no JSON `ConfiguracaoLoja.pedidosLiberacao`,
// ao lado da política de estoque do Gestor. Ausente = ligada (comportamento original).
export const TIPO_RECEITA_NAO_GERADA = "RECEITA_NAO_GERADA";
export const TIPO_RECEITA_CANCELADA_CONFIGURACAO = "RECEITA_CANCELADA_CONFIGURACAO";
export const MENSAGEM_RECEITA_NAO_GERADA = "Receita não lançada pelo HUB: a opção Pedidos geram receita estava desligada na confirmação.";

export type ConfiguracaoReceitaPedidos = {
  gerarReceita: boolean; versao: number; podeAlterar: boolean;
  /** Receitas pendentes de pedidos que podem ser canceladas ao desligar. */
  pendentes: { quantidade: number; total: string };
  /** Pendentes com cartão capturado ou boleto emitido: nunca canceladas por esta chave. */
  preservadas: number;
};

export function politicaReceitaPedidos(valor: unknown) {
  const c = valor && typeof valor === "object" && !Array.isArray(valor) ? valor as { gerarReceita?: unknown; versaoGerarReceita?: unknown } : null;
  return {
    gerarReceita: c?.gerarReceita !== false,
    versao: typeof c?.versaoGerarReceita === "number" && Number.isSafeInteger(c.versaoGerarReceita) && c.versaoGerarReceita >= 0 ? c.versaoGerarReceita : 0,
  };
}

/** Pedido confirmado (ou projetado, no iFood) enquanto a chave estava desligada. */
export function pedidoSemReceita(historicoFinanceiro: { tipo?: unknown }[] | null | undefined) {
  return Array.isArray(historicoFinanceiro) && historicoFinanceiro.some(h => h?.tipo === TIPO_RECEITA_NAO_GERADA);
}
