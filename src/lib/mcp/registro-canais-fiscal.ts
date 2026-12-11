import { z } from "zod";
import { funcao } from "./definicao";
import { ConsultaMcp, DataMcp, DinheiroMcp, IdMcp, ReferenciaMcp } from "./contratos-negocio";
const alvo = ReferenciaMcp;
const negociar = alvo.extend({ motivo: z.string().min(1).max(1000) });
const externa = <N extends string>(nome: N, titulo: string, recurso: string, dados: z.ZodType) => ({ ...funcao(nome, "iFood", titulo, recurso, "editar", dados, true), externa: true, previaTransacional: true });
export const FUNCOES_CANAIS_FISCAL_MCP = [
  funcao("ifood_pedido_consultar", "iFood", "Consultar estado e ações válidas de pedido iFood sem dados pessoais", "vendas.pedidos", "visualizar", z.object({ id: IdMcp }).strict()),
  { ...funcao("ifood_motivos_cancelamento", "iFood", "Consultar motivos oficiais disponíveis; pode renovar a credencial técnica vigente, sem solicitar cancelamento", "vendas.pedidos.cancelar", "editar", z.object({ id: IdMcp }).strict()), externa: true, destrutiva: false },
  funcao("ifood_registrar_conferencia", "iFood", "Registrar conferência humana de resultado externo incerto sem reenviar nem confirmar resultado fictício", "vendas.pedidos.revisar", "editar", z.object({ id: IdMcp, acaoId: IdMcp, situacao: z.enum(["SEM_EVIDENCIA", "SUPORTE_ACIONADO", "DIVERGENCIA"]), referencia: z.string().min(1).max(80).regex(/^[A-Za-z0-9/_#.-]+$/) }).strict(), true),
  externa("ifood_confirmar", "Solicitar confirmação real no iFood pela fila vigente", "vendas.pedidos.confirmar", alvo),
  externa("ifood_iniciar_preparo", "Solicitar início de preparo ao iFood", "vendas.pedidos.producao", alvo),
  externa("ifood_marcar_pronto", "Solicitar estado pronto para retirada ao iFood", "vendas.pedidos.producao", alvo),
  externa("ifood_despachar", "Solicitar expedição ao iFood sem registrar pagamento", "vendas.pedidos.revisar", alvo),
  externa("ifood_cancelar", "Solicitar cancelamento ao iFood com código oficial e justificativa", "vendas.pedidos.cancelar", negociar.extend({ codigo: z.string().regex(/^\d{1,10}$/) })),
  externa("ifood_conferir_entrega", "Enviar código de entrega ao iFood pela fila vigente", "vendas.pedidos.revisar", alvo.extend({ codigo: z.string().regex(/^\d{4}$/) })),
  externa("ifood_aceitar_negociacao", "Solicitar aceite de negociação vigente no iFood", "vendas.pedidos.cancelar", negociar.extend({ codigo: z.string().max(100).optional() })),
  externa("ifood_rejeitar_negociacao", "Solicitar rejeição de negociação vigente no iFood", "vendas.pedidos.cancelar", negociar.extend({ codigo: z.string().max(100).optional() })),
  externa("ifood_alternativa_negociacao", "Solicitar alternativa financeira ou de prazo disponível na negociação iFood", "vendas.pedidos.cancelar", negociar.extend({ alternativaId: z.string().uuid(), codigo: z.string().regex(/^[A-Z_]{1,100}$/).optional(), valor: DinheiroMcp.optional(), minutos: z.string().regex(/^\d{1,4}$/).optional() })),
  funcao("notas_recebidas_consultar", "Manifesto NF-e", "Consultar notas já existentes no HUB sem SEFAZ ou emissão", "notas", "visualizar", ConsultaMcp.omit({ busca: true, ativo: true }).extend({ de: DataMcp.optional(), ate: DataMcp.optional() }).refine(d => !d.de || !d.ate || d.de <= d.ate)),
  funcao("nfse_consultar", "Manifesto NFS-e", "Consultar notas de serviço já existentes sem emissão ou consulta externa; status filtra a situação", "financeiro.nfse", "visualizar", ConsultaMcp.omit({ busca: true, ativo: true }).extend({ de: DataMcp.optional(), ate: DataMcp.optional(), status: z.enum(["PENDENTE", "ACEITA", "RECUSADA", "LANCADA", "CANCELADA"]).optional() }).refine(d => !d.de || !d.ate || d.de <= d.ate)),
  // Mesma decisão local da tela Manifesto de NFS-e (não há envio a órgão externo). Executa direto,
  // como as demais funções de notas (decisão do responsável em 03/12/2026 e pedido de 10/12/2026).
  funcao("nfse_decidir", "Manifesto NFS-e", "Aceitar ou recusar nota de serviço pendente, ou alterar o destino financeiro de nota aceita ainda não lançada. Aceitar exige destinoFinanceiro: FINANCEIRO (a despesa é lançada depois, na tela) ou SOMENTE_FISCAL; dataVencimento só com FINANCEIRO. Alterar destino exige o destino atual em destinoFinanceiroAnterior. Executa direto, sem revisão no HUB: confirme a nota e a decisão com o usuário antes de chamar", "financeiro.nfse", "editar",
    z.object({ nfseId: IdMcp, decisao: z.enum(["ACEITAR", "RECUSAR", "ALTERAR_DESTINO_FINANCEIRO"]), destinoFinanceiro: z.enum(["FINANCEIRO", "SOMENTE_FISCAL"]).optional(), destinoFinanceiroAnterior: z.enum(["FINANCEIRO", "SOMENTE_FISCAL"]).nullable().optional(), dataVencimento: DataMcp.optional() }).strict()
      .refine(d => d.decisao !== "ACEITAR" || !!d.destinoFinanceiro, "Aceitar exige destinoFinanceiro.")
      .refine(d => d.decisao !== "ALTERAR_DESTINO_FINANCEIRO" || (!!d.destinoFinanceiro && d.destinoFinanceiroAnterior !== undefined), "Alterar destino exige destinoFinanceiro e destinoFinanceiroAnterior.")),
  // Mesmo lançamento do botão "Lançar despesa" da tela (lancarNfse). Também exige financeiro.movimentacoes/adicionar (catalogo.ts).
  funcao("nfse_lancar_despesa", "Manifesto NFS-e", "Lançar no financeiro a despesa de nota de serviço aceita com destino FINANCEIRO. Sem parcelas, cria um título pelo valor da nota em dataVencimento; com parcelas (número de 3 dígitos, soma igual ao valor da nota), uma por título. Despesa recorrente pendente do mesmo mês e valor é vinculada em vez de duplicada. Use categoria de financeiro_plano_contas. Executa direto, sem revisão no HUB: confirme nota, categoria, vencimento e forma de pagamento com o usuário antes de chamar", "financeiro.nfse", "editar",
    z.object({ nfseId: IdMcp, categoriaId: IdMcp, descricao: z.string().trim().min(1).max(160).regex(/^[^\u0000-\u001F\u007F]*$/), dataVencimento: DataMcp,
      parcelas: z.array(z.object({ numero: z.string().regex(/^\d{3}$/), valor: DinheiroMcp, dataVencimento: DataMcp, formaPagamento: z.enum(["BOLETO", "PIX", "CARTAO"]), cartaoCreditoId: IdMcp.nullable().optional(), dataCompra: DataMcp.nullable().optional(), parcelaCartao: z.number().int().min(1).max(99).optional() }).strict()).min(1).max(36).optional() }).strict()),
] as const;
export type NomeCanaisFiscalMcp = typeof FUNCOES_CANAIS_FISCAL_MCP[number]["nome"];
