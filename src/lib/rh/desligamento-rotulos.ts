// Nomes, etapas e rótulos do desligamento. Sem dependência de servidor: telas importam daqui.
export const ETAPAS = ["DADOS_INICIAIS", "AGUARDANDO_CONTABILIDADE", "RETORNO_CONTABILIDADE", "AGUARDANDO_PAGAMENTO", "CONCLUIDO"] as const;
export type Etapa = typeof ETAPAS[number] | "CANCELADO";
export const ROTULO_ETAPA: Record<Etapa, string> = { DADOS_INICIAIS: "Dados iniciais", AGUARDANDO_CONTABILIDADE: "Aguardando contabilidade", RETORNO_CONTABILIDADE: "Retorno da contabilidade", AGUARDANDO_PAGAMENTO: "Aguardando pagamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
export const TIPOS_DESLIGAMENTO = ["PEDIDO_DEMISSAO", "SEM_JUSTA_CAUSA", "COM_JUSTA_CAUSA", "ACORDO", "FIM_CONTRATO_EXPERIENCIA", "FALECIMENTO"] as const;
export type TipoDesligamento = typeof TIPOS_DESLIGAMENTO[number];
export const ROTULO_TIPO: Record<TipoDesligamento, string> = { PEDIDO_DEMISSAO: "Pedido de demissão", SEM_JUSTA_CAUSA: "Sem justa causa", COM_JUSTA_CAUSA: "Justa causa", ACORDO: "Acordo", FIM_CONTRATO_EXPERIENCIA: "Fim de experiência", FALECIMENTO: "Falecimento" };
export const AVISOS = ["TRABALHADO", "INDENIZADO", "DISPENSADO", "NAO_APLICA"] as const;
export const ROTULO_AVISO: Record<typeof AVISOS[number], string> = { TRABALHADO: "Trabalhado", INDENIZADO: "Indenizado", DISPENSADO: "Dispensado", NAO_APLICA: "Não se aplica" };
export const MOTIVOS_AUSENCIA = ["negada", "indisponivel", "demorou", "sem-suporte"] as const;

/** Cada anexo pertence a uma etapa. Depois que o processo passa dela, o anexo fica travado. */
export const ETAPA_DO_ANEXO = {
  carta_demissao: "DADOS_INICIAIS", termo_acordo: "DADOS_INICIAIS", contrato_experiencia: "DADOS_INICIAIS", certidao_obito: "DADOS_INICIAIS", provas_falta_grave: "DADOS_INICIAIS",
  trct: "RETORNO_CONTABILIDADE", comunicado: "RETORNO_CONTABILIDADE", guia_fgts: "RETORNO_CONTABILIDADE", extrato_fgts: "RETORNO_CONTABILIDADE", termo_quitacao: "RETORNO_CONTABILIDADE",
  comprovante_pagamento: "AGUARDANDO_PAGAMENTO", comprovante_guia_fgts: "AGUARDANDO_PAGAMENTO",
} as const satisfies Record<string, typeof ETAPAS[number]>;
export type ChaveAnexo = keyof typeof ETAPA_DO_ANEXO;
export const ROTULO_ANEXO: Record<ChaveAnexo, string> = {
  carta_demissao: "Carta de pedido de demissão", termo_acordo: "Termo de acordo", contrato_experiencia: "Contrato de experiência", certidao_obito: "Certidão de óbito", provas_falta_grave: "Provas da falta grave",
  trct: "TRCT", comunicado: "Comprovante do comunicado de dispensa", guia_fgts: "Guia do FGTS", extrato_fgts: "Extrato do FGTS", termo_quitacao: "Termo de quitação",
  comprovante_pagamento: "Comprovante da transferência", comprovante_guia_fgts: "Comprovante da guia do FGTS",
};
export type SituacaoPrazo = "VENCIDO" | "HOJE" | "URGENTE" | "NO_PRAZO" | "SEM_DATA";
