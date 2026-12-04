import { z } from "zod";
import { funcao } from "./definicao";

// O Atendimento é outro serviço: cada chamada é repassada a ele em nome do responsável
// pela conexão e ele relê as permissões antes de responder. As escritas (desde
// 04/12/2026) são efeitos enfileirados (efeito-externo.ts): rodam uma vez, depois do
// commit, sem revisão humana no HUB. Mensagem sai com o nome do responsável pela conexão.
// Fora: anexos, rascunhos, modelos, configurações e o controle da agente.
const Uuid = z.uuid();
const pagina = z.number().int().min(1).max(1000).default(1);
const busca = z.string().max(100).default("");
const Versao = z.number().int().min(0).max(2147483646);
const texto = (min: number, max: number) => z.string().min(min).max(max).regex(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/);
const linha = (min: number, max: number) => z.string().min(min).max(max).regex(/^[^\u0000-\u001F\u007F]*$/);
const Etiquetas = z.array(linha(1, 60).refine(v => !!v.trim())).max(30);
const Responsavel = z.string().min(1).max(100).regex(/^[a-zA-Z0-9:_-]+$/);
const Instante = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/);
const efeito = <N extends string>(nome: N, titulo: string, recurso: string, acao: "adicionar" | "editar", dados: z.ZodType) =>
  ({ ...funcao(nome, "Atendimento", `${titulo}. Executa direto, sem revisão no HUB`, recurso, acao, dados), externa: true, previaTransacional: true, posAprovacao: true as const });
export const FUNCOES_ATENDIMENTO_MCP = [
  { ...funcao("atendimento_conversas", "Atendimento", "Listar conversas do atendimento com contato, estado, fila, pendências e última mensagem, em páginas de 30", "crm", "visualizar",
    z.object({ busca, estado: z.enum(["ia", "humano", "pausado", "encerrada"]).optional(), fila: z.string().min(1).max(60).regex(/^[a-zA-Z0-9:_-]+$/).optional(), canal: z.enum(["whatsapp", "instagram", "facebook", "nao_identificado"]).optional(), pagina }).strict()), externa: true },
  { ...funcao("atendimento_mensagens", "Atendimento", "Ler as mensagens e os eventos de uma conversa, das mais recentes para as antigas; para continuar, informe o cursor devolvido", "crm.atendimento.mensagens", "visualizar",
    z.object({ conversaId: Uuid, antes: z.iso.datetime().optional(), id: Uuid.optional() }).strict().refine(d => !!d.antes === !!d.id, "Informe antes e id juntos, como devolvidos no cursor.")), externa: true },
  { ...funcao("atendimento_contatos", "Atendimento", "Localizar contatos do atendimento ou detalhar um contato pelo identificador", "crm.atendimento.contatos", "visualizar",
    z.object({ busca, id: Uuid.optional(), pagina }).strict()), externa: true },
  { ...funcao("atendimento_negocios", "Atendimento", "Consultar negócios e etapas do pipeline do atendimento", "crm.atendimento.pipeline", "visualizar", z.object({}).strict()), externa: true },
  { ...funcao("atendimento_agenda", "Atendimento", "Consultar compromissos da agenda do atendimento", "crm.atendimento.agenda", "visualizar", z.object({}).strict()), externa: true },
  { ...funcao("atendimento_atividades", "Atendimento", "Consultar o extrato de atividades dos atendentes, com filtro por usuário e categoria", "crm.atendimento.atividades", "visualizar",
    z.object({ usuario: z.string().min(1).max(100).regex(/^[a-zA-Z0-9:_-]+$/).optional(), categoria: z.string().min(1).max(40).regex(/^[a-z_-]+$/).optional(), pagina }).strict()), externa: true },
  { ...funcao("atendimento_modelos", "Atendimento", "Listar os modelos de mensagem do WhatsApp com estado de aprovação e variáveis; só os aprovados podem ser enviados", "crm.atendimento.modelos", "visualizar", z.object({}).strict()), externa: true },
  { ...funcao("atendimento_mensagem_estado", "Atendimento", "Consultar o estado de entrega de uma mensagem enviada: pendente, aceita, recusada ou incerta", "crm.atendimento.mensagens", "visualizar",
    z.object({ conversaId: Uuid, mensagemId: Uuid }).strict()), externa: true },
  efeito("atendimento_conversa_acao", "Assumir, transferir, pausar, encerrar ou reabrir uma conversa, ou devolvê-la à agente automática. Informe a versão atual da conversa. Assumir coloca a conversa no nome do responsável por esta conexão e interrompe a agente", "crm", "editar",
    z.object({ conversaId: Uuid, versao: Versao, acao: z.enum(["assumir", "transferir", "pausar", "encerrar", "reabrir", "devolver_ia"]), responsavelId: Responsavel.optional(), equipeId: Responsavel.optional() }).strict()
      .refine(d => d.acao === "transferir" ? !!d.responsavelId : !d.responsavelId && !d.equipeId, "responsavelId é obrigatório em transferir e não é aceito nas outras ações.")),
  efeito("atendimento_conversa_nota", "Adicionar nota interna a uma conversa; o cliente não vê", "crm.atendimento.notas", "adicionar",
    z.object({ conversaId: Uuid, versao: Versao, texto: texto(1, 8000).refine(v => !!v.trim()) }).strict()),
  efeito("atendimento_conversa_etiquetas", "Substituir as etiquetas de uma conversa pela lista informada", "crm.atendimento.etiquetas", "editar",
    z.object({ conversaId: Uuid, versao: Versao, etiquetas: Etiquetas }).strict()),
  efeito("atendimento_mensagem_enviar", "Enviar mensagem ao cliente pelo WhatsApp: texto livre ou modelo aprovado. A mensagem chega ao cliente assinada com o nome do responsável por esta conexão e não pode ser apagada. Texto livre exige conversa assumida pelo atendimento humano e cliente que escreveu nas últimas 24 horas; fora disso use um modelo", "crm.atendimento.mensagens", "adicionar",
    z.object({ conversaId: Uuid, versao: Versao, texto: texto(1, 3800).refine(v => !!v.trim()).optional(), citadaId: Uuid.optional(), modeloId: linha(1, 180).optional(), variaveis: z.array(texto(1, 1000)).max(20).optional() }).strict()
      .refine(d => !!d.texto !== !!d.modeloId, "Informe texto ou modeloId, nunca os dois.").refine(d => d.modeloId ? !d.citadaId : d.variaveis === undefined, "variaveis só acompanha modeloId; citadaId só acompanha texto.")),
  efeito("atendimento_mensagem_tentar_novamente", "Reenviar uma mensagem cujo envio falhou, com os identificadores devolvidos por atendimento_mensagem_estado", "crm.atendimento.mensagens", "adicionar",
    z.object({ conversaId: Uuid, mensagemId: Uuid, intencaoId: Uuid, versao: Versao }).strict()),
  efeito("atendimento_contato_criar", "Cadastrar contato de WhatsApp. Se o telefone já existir, devolve o contato existente sem alterá-lo", "crm.atendimento.contatos", "adicionar",
    z.object({ nome: linha(1, 200).refine(v => !!v.trim()), telefone: z.string().min(8).max(25).regex(/^[0-9 ()+.-]+$/), ddi: z.string().regex(/^\d{1,4}$/).optional(), email: z.union([z.email().max(254), z.literal("")]).optional(), descricao: linha(0, 200).optional(), classificacao: z.enum(["cliente", "lead"]).optional() }).strict()),
  efeito("atendimento_contato_editar", "Editar um contato. Envie todos os campos como lidos em atendimento_contatos, alterando só o necessário: o que faltar é gravado vazio. O telefone não muda", "crm.atendimento.contatos", "editar",
    z.object({ id: Uuid, versao: Versao, nome: linha(1, 200).refine(v => !!v.trim()), email: z.union([z.email().max(254), z.literal("")]), descricao: linha(0, 200), classificacao: z.enum(["cliente", "lead"]), etiquetas: Etiquetas, notas: texto(0, 8000) }).strict()),
  efeito("atendimento_contato_iniciar_conversa", "Abrir ou reabrir a conversa de um contato salvo, sem enviar mensagem. Devolve a conversa para uso em atendimento_mensagem_enviar", "crm.atendimento.conversas", "adicionar",
    z.object({ contatoId: Uuid, versaoContato: Versao }).strict()),
  efeito("atendimento_negocio_salvar", "Criar ou atualizar um negócio do pipeline ligado a uma conversa, inclusive a etapa. Para criar, omita id e use versao 0", "crm.atendimento.pipeline", "editar",
    z.object({ id: Uuid.optional(), conversaId: Uuid, etapa: Uuid, versao: Versao, titulo: texto(1, 200).refine(v => !!v.trim()), atividade: texto(0, 8000).optional(), responsavelId: Responsavel.optional() }).strict()
      .refine(d => !!d.id || d.versao === 0, "Sem id o negócio é novo: use versao 0.")),
  efeito("atendimento_compromisso_salvar", "Criar ou atualizar um compromisso da agenda ligado a uma conversa. Para criar, omita id e use versao 0. Duração de 1 minuto a 24 horas", "crm.atendimento.agenda", "editar",
    z.object({ id: Uuid.optional(), conversaId: Uuid, versao: Versao, titulo: texto(1, 200).refine(v => !!v.trim()), inicio: Instante, fim: Instante, responsavelId: Responsavel.optional() }).strict()
      .refine(d => !!d.id || d.versao === 0, "Sem id o compromisso é novo: use versao 0.")),
  efeito("atendimento_lembrete", "Agendar, reagendar, descrever, concluir ou cancelar o alerta de follow-up de uma conversa. Agendar usa versao 0 e não leva lembreteId; as outras ações levam o lembreteId e a versão atual", "crm.atendimento.lembretes", "editar",
    z.object({ conversaId: Uuid, acao: z.enum(["agendar", "reagendar", "atualizar", "concluir", "cancelar"]), versao: Versao, lembreteId: Uuid.optional(), agendadoPara: Instante.optional(), descricao: texto(0, 1000).optional() }).strict()),
  { ...funcao("atendimento_situacao", "Atendimento", "Consultar a situação do serviço de atendimento: fila de envio, bloqueios e equipe disponível", "crm", "visualizar", z.object({}).strict()), externa: true },
] as const;
export type NomeAtendimentoMcp = typeof FUNCOES_ATENDIMENTO_MCP[number]["nome"];
type FuncaoEfeitoAtendimento = Extract<typeof FUNCOES_ATENDIMENTO_MCP[number], { posAprovacao: true }>;
export type NomeEfeitoAtendimentoMcp = FuncaoEfeitoAtendimento["nome"];
