import { z } from "zod";
import { funcao } from "./definicao";
import { DataMcp, DinheiroMcp, IdMcp, QuantidadeMcp } from "./contratos-negocio";

// Notas fiscais recebidas: as mesmas ações da tela de Notas fiscais.
// Tudo o que fala com a SEFAZ ou usa as transações próprias da tela é um
// efeito enfileirado: a operação só enfileira; o envio acontece uma única vez,
// depois do commit (src/lib/mcp/efeito-externo.ts). Por decisão do responsável em
// 03/12/2026 nenhuma delas passa pela revisão humana do HUB: executam direto, pela
// chave de idempotência, com as mesmas permissões e travas da tela. Para voltar a
// exigir revisão em uma função, passe `true` no último argumento de posAprovacao.
const texto = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/);
const pagamento = { formaPagamento: z.enum(["BOLETO", "PIX", "CARTAO"]).optional(), cartaoCreditoId: IdMcp.nullable().optional(), dataCompra: DataMcp.nullable().optional(), parcelaCartao: z.number().int().min(1).max(99).optional() };
const item = z.union([
  z.object({ notaFiscalItemId: IdMcp, acao: z.literal("IGNORAR") }).strict(),
  z.object({ notaFiscalItemId: IdMcp, acao: z.literal("CONCILIAR"), destino: z.literal("ESTOQUE"), insumoId: IdMcp, quantidade: QuantidadeMcp, fatorConversao: z.string().regex(/^\d{1,9}(\.\d{1,9})?$/).optional(), valorTotal: DinheiroMcp, modoCusto: z.enum(["MEDIA", "NOVO"]),
    // Bonificação, brinde ou amostra: entra no estoque a custo zero e não gera despesa. valorTotal continua o do XML.
    semCobranca: z.boolean().optional() }).strict().refine(i => !i.semCobranca || i.modoCusto === "MEDIA", "Item sem cobrança entra pelo custo médio (modoCusto MEDIA)."),
  z.object({ notaFiscalItemId: IdMcp, acao: z.literal("CONCILIAR"), destino: z.literal("USO_E_CONSUMO"), categoriaFinanceiraId: IdMcp, valorTotal: DinheiroMcp }).strict(),
]);
const duplicata = z.object({ id: IdMcp.optional(), numero: z.string().min(1).max(60), dataVencimento: DataMcp, valor: DinheiroMcp, ...pagamento }).strict();
const conciliacao = z.object({
  notaFiscalId: IdMcp, localId: IdMcp, dataEntradaEstoque: DataMcp.optional(),
  itens: z.array(item).max(200), duplicatas: z.array(duplicata).max(60),
  distribuicaoDesconto: z.object({ modo: z.enum(["NOTA", "PROPORCIONAL", "PERSONALIZADO"]), itens: z.array(z.object({ numeroItem: z.number().int().min(1).max(990), desconto: DinheiroMcp }).strict()).max(200) }).strict().optional(),
}).strict();
const manifestacao = z.object({
  notaFiscalId: IdMcp,
  tipo: z.enum(["CIENCIA_DA_OPERACAO", "DESCONHECIMENTO_DA_OPERACAO", "OPERACAO_NAO_REALIZADA"]),
  justificativa: texto(15, 255).optional(),
  // Recusa de nota já aceita: autoriza reverter integralmente estoque e financeiro.
  reversao: z.object({ motivo: texto(15, 255) }).strict().optional(),
}).strict().refine(d => d.tipo !== "OPERACAO_NAO_REALIZADA" || !!d.justificativa, "Operação não realizada exige justificativa de 15 a 255 caracteres.")
  .refine(d => d.tipo !== "CIENCIA_DA_OPERACAO" || !d.reversao, "Ciência da operação não reverte efeitos.");

const posAprovacao = <N extends string>(nome: N, titulo: string, recurso: string, acao: "adicionar" | "editar", dados: z.ZodType, aprovacao = false) =>
  ({ ...funcao(nome, "Notas fiscais", aprovacao ? titulo : `${titulo}. Executa direto, sem revisão no HUB: confirme a nota e os dados com o usuário antes de chamar`, recurso, acao, dados, aprovacao), externa: true, previaTransacional: true, posAprovacao: true as const });

export const FUNCOES_NOTAS_MCP = [
  funcao("notas_detalhar", "Notas fiscais", "Detalhar nota recebida: manifestações, itens, parcelas, tratamento local e revisões necessárias às ações", "notas", "visualizar", z.object({ id: IdMcp }).strict()),
  funcao("notas_fornecedor_previa", "Notas fiscais", "Conferir os dados do emitente da nota contra o cadastro de fornecedores antes de conciliar", "notas", "visualizar", z.object({ notaFiscalId: IdMcp, fornecedorId: IdMcp.nullable().optional() }).strict()),
  funcao("notas_preparar_itens", "Notas fiscais", "Abrir a nota para conciliação: lê itens e parcelas do XML completo já armazenado, sem consultar a SEFAZ", "notas", "editar", z.object({ notaFiscalId: IdMcp }).strict()),
  funcao("notas_buscar_sefaz", "Notas fiscais", "Agendar a busca de novas notas na SEFAZ pela fila do servidor, respeitando a espera exigida pela SEFAZ", "notas", "adicionar", z.object({}).strict()),
  posAprovacao("notas_manifestar", "Manifestar nota na SEFAZ: ciência, desconhecimento ou operação não realizada; o envio não pode ser desfeito", "notas.manifestar", "editar", manifestacao),
  posAprovacao("notas_aceitar", "Aceitar nota: confirmação da operação na SEFAZ e conciliação por item. Cada item é compra (estoque ou uso e consumo, com despesa), sem cobrança (semCobranca: estoque a custo zero, sem despesa; bonificação, brinde, amostra) ou sem efeito (acao IGNORAR: remessa, garantia, conserto). Use efeitoSugerido de notas_detalhar e confirme com o usuário. Sem item com despesa, envie duplicatas vazias", "notas.manifestar", "editar", conciliacao),
  posAprovacao("notas_corrigir_aceita", "Corrigir a conciliação local de nota já aceita, sem novo envio à SEFAZ", "notas.manifestar", "editar", conciliacao.extend({ versao: z.string().regex(/^[a-f0-9]{64}$/), motivo: texto(15, 255) })),
  posAprovacao("notas_tratar_outra_operacao", "Registrar devolução, ignorar ou reabrir o tratamento local da nota", "notas.manifestar", "editar", z.object({ notaFiscalId: IdMcp, versao: z.number().int().min(0).max(2147483646), acao: z.enum(["DEVOLUCAO", "IGNORAR", "REABRIR"]), dataDevolucao: DataMcp.optional(), motivo: texto(15, 500) }).strict().refine(d => d.acao !== "DEVOLUCAO" || !!d.dataDevolucao, "Devolução exige a data em que ocorreu.")),
  posAprovacao("notas_conciliar_fornecedor", "Vincular o emitente da nota a um fornecedor e atualizar os campos escolhidos do cadastro", "notas.manifestar", "editar", z.object({ notaFiscalId: IdMcp, fornecedorId: IdMcp, versao: z.string().regex(/^[a-f0-9]{64}$/), campos: z.array(z.enum(["nome", "razaoSocial", "cnpj", "telefone"])).max(4) }).strict()),
  posAprovacao("notas_importar_chave", "Importar nota pela chave de acesso de 44 dígitos, consultando a SEFAZ", "notas", "adicionar", z.object({ chaveAcesso: z.string().regex(/^\d{44}$/) }).strict()),
] as const;
export type NomeNotasMcp = typeof FUNCOES_NOTAS_MCP[number]["nome"];
export type NomeEfeitoNotasMcp = Extract<typeof FUNCOES_NOTAS_MCP[number], { posAprovacao: true }>["nome"];
