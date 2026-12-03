import { z } from "zod";
import { funcao } from "./definicao";
import { DataMcp, IdMcp } from "./contratos-negocio";

// RH: as mesmas consultas e ações das telas de /rh. As escritas chamam as server
// actions da tela como efeito enfileirado (src/lib/mcp/efeito-externo.ts): elas têm
// transações, travas, versão e auditoria próprias e algumas enviam e-mail.
// Pedem revisão humana no HUB as que não têm volta ou alcançam outra pessoa
// (admissão aberta/concluída/cancelada, desligamento, pagamento de plantão,
// geração de escala e configurações). Upload de arquivos fica fora: é feito na tela.
const texto = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/);
const Versao = z.number().int().min(0).max(2147483646);
const Centavos = z.number().int().min(0).max(100_000_000);
const Hora = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/);
const DiaOuVazio = z.union([DataMcp, z.literal("")]);
const Mes = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const DiaSemana = z.number().int().min(0).max(6);
const Jornada = z.object({ tipoEscala: z.string().max(20), entrada: Hora, saida: Hora, intervaloMin: z.number().int().min(0).max(600), cargaSemanal: z.number().min(0).max(80), horasMensais: z.string().max(10), folgas: z.array(DiaSemana).max(2), fonteConfirmacao: texto(0, 120) }).strict();
const Vaga = { cargoId: IdMcp, salarioCentavos: Centavos, tipoContrato: z.string().min(1).max(40), dataAdmissao: DataMcp, jornada: Jornada };
// Campos do candidato: o serviço aceita só os previstos e limpa o restante.
const CamposCandidato = z.record(z.string().max(40), z.json());
const alvo = z.object({ id: IdMcp }).strict();
const alvoVersao = z.object({ id: IdMcp, versao: Versao }).strict();
const comMotivo = z.object({ id: IdMcp, versao: Versao, motivo: texto(3, 500) }).strict();

const leitura = <N extends string>(nome: N, titulo: string, recurso: string, dados: z.ZodType) => funcao(nome, "RH", titulo, recurso, "visualizar", dados);
const efeito = <N extends string>(nome: N, titulo: string, recurso: string, acao: "adicionar" | "editar" | "excluir", dados: z.ZodType, aprovacao = false) =>
  ({ ...funcao(nome, "RH", aprovacao ? titulo : `${titulo}. Executa direto, sem revisão no HUB: confirme os dados com o usuário antes de chamar`, recurso, acao, dados, aprovacao), externa: true, previaTransacional: true, posAprovacao: true as const });

export const FUNCOES_RH_MCP = [
  leitura("rh_colaboradores", "Listar colaboradores e cargos, sem dados pessoais", "rh.colaboradores", z.object({}).strict()),
  leitura("rh_colaborador_dados", "Ler dados pessoais, contrato e salário de um colaborador", "rh.colaboradores.dados", alvo),
  leitura("rh_admissoes", "Listar o quadro de admissões ou detalhar uma admissão com pendências, arquivos e histórico", "rh.admissoes", z.object({ id: IdMcp.optional() }).strict()),
  leitura("rh_escala", "Consultar a escala de um mês: dias, pessoas, regras e avisos", "rh.escalas", z.object({ mes: Mes.optional() }).strict()),
  leitura("rh_escala_previa", "Calcular a prévia da escala do mês e o hash exigido para gerar", "rh.escalas", z.object({ mes: Mes, operacaoCheia: z.array(DataMcp).max(31).default([]) }).strict()),
  leitura("rh_folgas", "Consultar pedidos de folga, ausências, banco de horas, créditos de feriado e feriados", "rh.folgas", z.object({}).strict()),
  leitura("rh_desligamentos", "Listar desligamentos em andamento ou detalhar um desligamento com travas, anexos e entregas", "rh.desligamentos", z.object({ id: IdMcp.optional() }).strict()),
  leitura("rh_plantao", "Consultar o quadro de freelancers de um dia, o cadastro de freelancers e o histórico", "rh.plantao", z.object({ data: DataMcp.optional() }).strict()),
  leitura("rh_configuracao", "Consultar as regras ajustáveis do RH", "rh.configuracoes", z.object({}).strict()),

  efeito("rh_cargo_salvar", "Criar ou editar cargo", "rh.colaboradores", "adicionar", z.object({ id: IdMcp.optional(), nome: texto(1, 80), setor: texto(0, 80), exigeRegulamento: z.boolean(), ativo: z.boolean() }).strict()),
  efeito("rh_colaborador_salvar", "Cadastrar quem já trabalha na empresa ou editar colaborador. `pessoais` substitui todos os dados pessoais: leia rh_colaborador_dados antes e envie o conjunto completo", "rh.colaboradores", "adicionar",
    z.object({ id: IdMcp.optional(), versao: Versao.optional(), nome: texto(3, 120), cargoId: IdMcp, dataAdmissao: DataMcp, status: z.enum(["ATIVO", "FERIAS", "AFASTADO"]).optional(),
      pessoais: z.object({ cpf: z.string().max(14), email: z.string().max(160), celular: z.string().max(20), salarioCentavos: Centavos.nullable(), tipoContrato: z.string().max(40), observacao: z.string().max(500), dados: CamposCandidato }).strict().optional() }).strict()
      .refine(d => !d.id === (d.versao === undefined), "Edição exige id e versao; cadastro novo não leva nenhum dos dois.")),

  efeito("rh_admissao_abrir", "Abrir admissão com a jornada confirmada; com gerarLink, o candidato recebe o link por e-mail (o link não é devolvido à conexão)", "rh.admissoes", "adicionar",
    z.object({ nome: texto(3, 120), celular: z.string().max(20), email: z.string().max(160), cpf: z.string().max(14), ...Vaga, gerarLink: z.boolean() }).strict(), true),
  efeito("rh_admissao_reenviar_link", "Gerar novo link de admissão e enviar ao candidato por e-mail (o link não é devolvido à conexão)", "rh.admissoes", "editar", alvo, true),
  efeito("rh_admissao_salvar_dados", "Preencher pelo RH os dados do candidato na admissão", "rh.admissoes", "editar", z.object({ id: IdMcp, versao: Versao, campos: CamposCandidato }).strict()),
  efeito("rh_admissao_remover_arquivo", "Remover arquivo enviado na admissão", "rh.admissoes", "editar", z.object({ id: IdMcp, arquivoId: IdMcp }).strict(), true),
  efeito("rh_admissao_enviar_cadastro", "Enviar pelo RH o cadastro preenchido da admissão", "rh.admissoes", "editar", alvoVersao),
  efeito("rh_admissao_dispensar_aso", "Dispensar o ASO da admissão com motivo, ou revogar a dispensa", "rh.admissoes", "editar", z.object({ id: IdMcp, motivo: texto(0, 500), revogar: z.boolean() }).strict(), true),
  efeito("rh_admissao_atualizar_vaga", "Atualizar cargo, salário, contrato, data e jornada da admissão", "rh.admissoes", "editar", z.object({ id: IdMcp, versao: Versao, ...Vaga }).strict()),
  efeito("rh_admissao_concluir", "Concluir a admissão: cria o colaborador ativo e a regra de escala", "rh.admissoes", "editar", alvoVersao, true),
  efeito("rh_admissao_cancelar", "Cancelar a admissão com motivo", "rh.admissoes", "excluir", z.object({ id: IdMcp, motivo: texto(3, 500) }).strict(), true),

  efeito("rh_escala_gerar", "Gerar a escala do mês com o hash devolvido por rh_escala_previa", "rh.escalas", "editar", z.object({ mes: Mes, operacaoCheia: z.array(DataMcp).max(31).default([]), hash: z.string().regex(/^[a-f0-9]{64}$/) }).strict(), true),
  efeito("rh_escala_regra_salvar", "Salvar a regra de escala de um colaborador (6x1, 5x2 ou 12x36)", "rh.escalas", "editar",
    z.object({ colaboradorId: IdMcp, tipo: z.string().min(1).max(20), horaEntrada: Hora, horaSaida: Hora, intervaloMin: z.number().int().min(0).max(600).nullable(), folgaFixa: DiaSemana.nullable(), folgaFixa2: DiaSemana.nullable(),
      domingoACada: z.number().int().min(1).max(12).nullable(), ancoraDomingo: DiaOuVazio, inicio12x36: DiaOuVazio, acordo12x36: z.string().max(40), vigenteDesde: DataMcp }).strict()),
  efeito("rh_escala_ajustar_dia", "Ajustar manualmente um dia da escala ou devolvê-lo ao automático", "rh.escalas", "editar",
    z.object({ colaboradorId: IdMcp, data: DataMcp, tipo: z.string().min(1).max(20), horaEntrada: Hora, horaSaida: Hora, nota: texto(0, 240), automatico: z.boolean().optional() }).strict()),

  efeito("rh_feriado_salvar", "Criar ou editar feriado", "rh.folgas", "editar", z.object({ id: IdMcp.optional(), data: DataMcp, nome: texto(1, 120), tipo: z.enum(["NACIONAL", "ESTADUAL", "MUNICIPAL", "EMPRESA"]), empresaFecha: z.boolean() }).strict()),
  efeito("rh_feriado_remover", "Remover feriado", "rh.folgas", "editar", alvo, true),
  efeito("rh_ausencia_registrar", "Registrar férias ou afastamento", "rh.folgas", "adicionar", z.object({ colaboradorId: IdMcp, tipo: z.enum(["FERIAS", "AFASTAMENTO"]), inicio: DataMcp, fim: DataMcp, observacao: texto(0, 500) }).strict()),
  efeito("rh_ausencia_remover", "Remover férias ou afastamento registrado", "rh.folgas", "editar", alvo, true),
  efeito("rh_folga_pedir", "Registrar pedido de folga por banco de horas ou crédito de feriado", "rh.folgas", "adicionar",
    z.object({ colaboradorId: IdMcp, tipo: z.string().min(1).max(30), inicio: DataMcp, fim: DataMcp, minutos: z.number().int().min(1).max(60_000).nullable(), creditoFeriadoId: z.union([IdMcp, z.literal("")]), observacao: texto(0, 500) }).strict()),
  efeito("rh_folga_decidir", "Aprovar ou recusar pedido de folga; a aprovação debita o banco de horas", "rh.folgas", "editar", z.object({ id: IdMcp, versao: Versao, acao: z.enum(["APROVAR", "RECUSAR"]), motivo: texto(0, 500) }).strict()),
  efeito("rh_folga_cancelar", "Cancelar pedido de folga; folga aprovada gera estorno no banco de horas", "rh.folgas", "editar", alvoVersao),
  efeito("rh_banco_horas_lancar", "Lançar crédito ou débito manual no banco de horas, em minutos", "rh.folgas", "editar", z.object({ colaboradorId: IdMcp, minutos: z.number().int().min(-60_000).max(60_000).refine(n => n !== 0), motivo: texto(3, 240) }).strict()),
  efeito("rh_credito_feriado_conferir", "Aceitar ou recusar crédito de feriado pendente de conferência", "rh.folgas", "editar", z.object({ id: IdMcp, aceitar: z.boolean() }).strict()),

  efeito("rh_desligamento_abrir", "Abrir desligamento: corta o acesso do colaborador ao HUB, salvo exceção informada", "rh.desligamentos", "adicionar",
    z.object({ colaboradorId: IdMcp, tipo: z.string().min(1).max(40), motivo: texto(3, 500), excecaoAcesso: z.object({ ate: DataMcp, motivo: texto(3, 240) }).strict().nullable().optional() }).strict(), true),
  efeito("rh_desligamento_condicoes", "Salvar tipo, aviso, datas e motivo do desligamento", "rh.desligamentos", "editar",
    z.object({ id: IdMcp, versao: Versao, tipo: z.string().min(1).max(40), tipoAviso: z.string().max(40), diasAviso: z.number().int().min(0).max(120).nullable(), inicioAviso: DiaOuVazio, dataDesligamento: DiaOuVazio, motivo: texto(0, 500),
      justaCausa: z.object({ alinea: z.string().max(10), dataFato: DiaOuVazio, descricao: texto(0, 1000) }).strict() }).strict()),
  efeito("rh_desligamento_valores", "Salvar valor líquido, multa do FGTS, prazo informado e chave PIX da rescisão", "rh.desligamentos", "editar",
    z.object({ id: IdMcp, versao: Versao, valorLiquidoCentavos: Centavos.nullable(), multaFgtsCentavos: Centavos.nullable(), prazoInformado: DiaOuVazio, chavePix: z.string().max(140) }).strict()),
  efeito("rh_desligamento_pedido_contador", "Registrar que os cálculos foram pedidos ao contador", "rh.desligamentos", "editar", z.object({ id: IdMcp, versao: Versao, canal: texto(1, 40) }).strict()),
  efeito("rh_desligamento_avancar_etapa", "Avançar o desligamento para a próxima etapa; encerrar o vínculo marca o colaborador como desligado", "rh.desligamentos", "editar", z.object({ id: IdMcp, versao: Versao, etapa: z.string().min(1).max(40) }).strict(), true),
  efeito("rh_desligamento_cancelar", "Cancelar desligamento com motivo; não devolve o acesso ao HUB", "rh.desligamentos", "excluir", comMotivo, true),
  efeito("rh_desligamento_reabrir", "Reabrir desligamento depois de encerrado o vínculo", "rh.desligamentos.reabrir", "editar", comMotivo, true),
  efeito("rh_desligamento_remover_anexo", "Remover anexo do desligamento que ainda não entrou em recibo assinado", "rh.desligamentos", "editar", z.object({ id: IdMcp, anexoId: IdMcp }).strict(), true),
  efeito("rh_desligamento_criar_entrega", "Criar a entrega dos documentos da rescisão e enviar o link ao colaborador por e-mail (o link não é devolvido à conexão)", "rh.desligamentos", "editar", z.object({ id: IdMcp, versao: Versao, chaves: z.array(z.string().min(1).max(40)).min(1).max(20) }).strict(), true),
  efeito("rh_desligamento_revogar_entrega", "Revogar entrega de documentos da rescisão ainda não assinada", "rh.desligamentos", "editar", z.object({ id: IdMcp, entregaId: IdMcp }).strict(), true),

  efeito("rh_configuracao_salvar", "Salvar as regras ajustáveis do RH; envie o conjunto completo lido em rh_configuracao", "rh.configuracoes", "editar",
    z.object({ exigirTituloEleitor: z.boolean(), diasAnonimizar: z.number().int().min(1).max(365), diasRetroativosAdmissao: z.number().int().min(0).max(60), clinicaAso: z.string().max(160), emailContador: z.string().max(160),
      prazoDias: z.number().int().min(1).max(60), prazoContagem: z.enum(["CORRIDOS", "UTEIS"]), prazoDiaSemExpediente: z.enum(["MANTER", "ANTECIPAR", "ADIAR"]), aceitaAusenciaSelfie: z.boolean(), aceitaAusenciaLocal: z.boolean(), tetoDiariaCentavos: z.number().int().min(1).max(10_000_000).nullable() }).strict(), true),

  efeito("rh_freelancer_salvar", "Criar ou editar freelancer do plantão", "rh.plantao", "adicionar", z.object({ id: IdMcp.optional(), nome: texto(1, 120), funcao: texto(0, 80), celular: z.string().max(20), chavePix: z.string().max(140), observacao: texto(0, 500), ativo: z.boolean() }).strict()),
  efeito("rh_plantao_salvar", "Salvar o rascunho ou confirmar o quadro de freelancers do dia", "rh.plantao", "editar",
    z.object({ data: DataMcp, versao: Versao, confirmar: z.boolean(), itens: z.array(z.object({ freelancerId: IdMcp, funcao: texto(0, 80), entrada: Hora, saida: Hora, diariaCentavos: Centavos, incluido: z.boolean() }).strict()).max(100) }).strict()),
  efeito("rh_plantao_reabrir", "Reabrir quadro confirmado do plantão com motivo", "rh.plantao", "editar", comMotivo, true),
  efeito("rh_plantao_pagar", "Registrar o pagamento do quadro do plantão; quadro pago não é mais alterado", "rh.plantao", "editar", z.object({ id: IdMcp, versao: Versao, valorCentavos: z.number().int().min(1).max(100_000_000) }).strict(), true),
] as const;
export type NomeRhMcp = typeof FUNCOES_RH_MCP[number]["nome"];
export type NomeEfeitoRhMcp = Extract<typeof FUNCOES_RH_MCP[number], { posAprovacao: true }>["nome"];
