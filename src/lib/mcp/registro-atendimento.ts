import { z } from "zod";
import { funcao } from "./definicao";

// Somente leitura. O Atendimento é outro serviço: cada consulta é repassada a ele em
// nome do responsável pela conexão e ele relê as permissões antes de responder.
const Uuid = z.uuid();
const pagina = z.number().int().min(1).max(1000).default(1);
const busca = z.string().max(100).default("");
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
  { ...funcao("atendimento_situacao", "Atendimento", "Consultar a situação do serviço de atendimento: fila de envio, bloqueios e equipe disponível", "crm", "visualizar", z.object({}).strict()), externa: true },
] as const;
export type NomeAtendimentoMcp = typeof FUNCOES_ATENDIMENTO_MCP[number]["nome"];
