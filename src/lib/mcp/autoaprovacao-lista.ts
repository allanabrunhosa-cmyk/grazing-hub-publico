// Lista FECHADA das ações que a "Autoaprovação do financeiro" de uma conexão pode
// executar sem revisão humana. Tudo o que não está aqui sempre exige aprovação no HUB,
// qualquer que seja a configuração: saldo inicial, pagamento, reversão de pagamento e
// cancelamento de fatura, exclusão de categoria e todos os demais módulos.
// Cada ação tem reversão pelo fluxo normal do HUB (estorno, desconciliação,
// desvinculação, restauração ou cancelamento do lançamento criado).
export const AUTOAPROVAVEIS_FINANCEIRO = [
  "financeiro_baixar_lancamento", "financeiro_estornar_baixa", "financeiro_excluir_lancamento",
  "extrato_importar", "extrato_conciliar", "extrato_criar_e_conciliar", "extrato_desconciliar",
  "faturas_importar_csv", "faturas_classificar", "faturas_vincular", "faturas_criar_despesa",
  "faturas_concluir_despesas", "faturas_desvincular_item", "faturas_ajustar_valor",
] as const;
export type NomeAutoaprovavel = typeof AUTOAPROVAVEIS_FINANCEIRO[number];
export const ehAutoaprovavel = (nome: string): nome is NomeAutoaprovavel => (AUTOAPROVAVEIS_FINANCEIRO as readonly string[]).includes(nome);
// Lista FECHADA da "Autoaprovação de pedidos do Site": só a confirmação do orçamento, e só
// quando o pedido é do canal Site e traz o número do pedido no site. Criar e salvar orçamento
// já executam direto. Cancelar, devolver, financeiro do pedido e nota fiscal ficam fora:
// emissão de nota fiscal nunca é dispensada de permissão humana.
export const AUTOAPROVAVEIS_PEDIDOS_SITE = ["pedidos_confirmar"] as const;
export const ehAutoaprovavelPedidoSite = (nome: string) => (AUTOAPROVAVEIS_PEDIDOS_SITE as readonly string[]).includes(nome);
export const LIMITE_AUTOAPROVACAO_PADRAO = "5000.00";
export const LIMITE_AUTOAPROVACAO_MAXIMO = "1000000.00";
export const MOTIVO_AUTOAPROVACAO = { minimo: 5, maximo: 500 } as const;
