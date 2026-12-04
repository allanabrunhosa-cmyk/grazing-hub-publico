import "server-only";
import { createHash } from "node:crypto";
import { contextoExecucao } from "@/lib/contexto-execucao";
import { ErroLeituraAtendimento, escreverAtendimento } from "@/lib/atendimento/leitura-delegada";
import type { DesfechoEfeito } from "./notas-efeitos";
import type { NomeEfeitoAtendimentoMcp } from "./registro-atendimento";

// Executores das escritas no Atendimento: rodam depois do commit da operação, uma única
// vez, com a identidade do responsável pela conexão. O Atendimento relê as permissões e
// aplica as mesmas regras da tela (versão, conversa assumida, janela de 24 horas).
// A idempotência enviada deriva da operação: repetir a mesma operação não duplica nada.
// Falha de rede ou erro interno propaga e vira INCERTO em efeito-externo.ts.
type Dados = Record<string, unknown>;
type Contexto = { operacaoId: string };
type Pedido = { metodo: "POST" | "PUT"; rota: string; corpo: Dados; mensagem: string };

/** UUID estável derivado da operação, no formato aceito pelo Atendimento. */
export function uuidDaOperacao(operacaoId: string, uso = "idempotencia") {
  const h = createHash("sha256").update(`mcp-atendimento:${uso}:${operacaoId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const definido = (d: Dados) => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));

const PEDIDOS: Record<NomeEfeitoAtendimentoMcp, (d: Dados, idempotencia: string, c: Contexto) => Pedido> = {
  atendimento_conversa_acao: (d, idempotencia) => ({ metodo: "POST", rota: `/conversa/${d.conversaId}/acao`, mensagem: "Ação registrada na conversa.",
    corpo: definido({ acao: d.acao === "devolver_ia" ? "ia" : d.acao, versao: d.versao, idempotencia, responsavelId: d.responsavelId, equipeId: d.equipeId }) }),
  atendimento_conversa_nota: (d, idempotencia) => ({ metodo: "POST", rota: `/conversa/${d.conversaId}/acao`, mensagem: "Nota interna adicionada.", corpo: { acao: "nota", versao: d.versao, idempotencia, texto: d.texto } }),
  atendimento_conversa_etiquetas: (d, idempotencia) => ({ metodo: "POST", rota: `/conversa/${d.conversaId}/acao`, mensagem: "Etiquetas atualizadas.", corpo: { acao: "etiquetas", versao: d.versao, idempotencia, tags: d.etiquetas } }),
  atendimento_mensagem_enviar: (d, idempotencia) => ({ metodo: "POST", rota: "/mensagens/envio", mensagem: "Mensagem aceita na fila de envio. A entrega ao cliente é confirmada depois: consulte atendimento_mensagem_estado.",
    corpo: d.modeloId ? { conversaId: d.conversaId, versao: d.versao, idempotencia, tipo: "template", modeloId: d.modeloId, variaveis: d.variaveis ?? [] }
      : definido({ conversaId: d.conversaId, versao: d.versao, idempotencia, tipo: "text", texto: d.texto, citadaId: d.citadaId }) }),
  atendimento_mensagem_tentar_novamente: (d, idempotencia) => ({ metodo: "POST", rota: "/mensagens/tentar-novamente", mensagem: "Nova tentativa aceita na fila de envio.", corpo: { conversaId: d.conversaId, mensagemId: d.mensagemId, intencaoId: d.intencaoId, versao: d.versao, idempotencia } }),
  atendimento_contato_criar: (d, idempotencia) => ({ metodo: "POST", rota: "/contatos/criar", mensagem: "Contato cadastrado ou localizado.", corpo: definido({ nome: d.nome, telefone: d.telefone, ddi: d.ddi, email: d.email, descricao: d.descricao, classificacao: d.classificacao, idempotencia }) }),
  atendimento_contato_editar: (d, idempotencia) => ({ metodo: "PUT", rota: "/contatos/editar", mensagem: "Contato atualizado.", corpo: { id: d.id, versao: d.versao, nome: d.nome, email: d.email, descricao: d.descricao, classificacao: d.classificacao, tags: d.etiquetas, notas: d.notas, idempotencia } }),
  atendimento_contato_iniciar_conversa: (d, idempotencia) => ({ metodo: "POST", rota: "/contatos/iniciar-conversa", mensagem: "Conversa aberta para o contato.", corpo: { contatoId: d.contatoId, versaoContato: d.versaoContato, idempotencia } }),
  atendimento_negocio_salvar: (d, idempotencia, c) => ({ metodo: "POST", rota: "/pipeline", mensagem: "Negócio salvo.",
    corpo: definido({ id: d.id ?? uuidDaOperacao(c.operacaoId, "negocio"), conversaId: d.conversaId, etapa: d.etapa, versao: d.versao, titulo: d.titulo, atividade: d.atividade, responsavelId: d.responsavelId, idempotencia }) }),
  atendimento_compromisso_salvar: (d, idempotencia, c) => ({ metodo: "PUT", rota: "/agenda", mensagem: "Compromisso salvo.",
    corpo: definido({ id: d.id ?? uuidDaOperacao(c.operacaoId, "compromisso"), conversaId: d.conversaId, versao: d.versao, titulo: d.titulo, inicio: d.inicio, fim: d.fim, responsavelId: d.responsavelId, idempotencia }) }),
  atendimento_lembrete: (d, idempotencia) => ({ metodo: "POST", rota: `/conversa/${d.conversaId}/lembrete`, mensagem: "Alerta de follow-up atualizado.", corpo: definido({ acao: d.acao, versao: d.versao, lembreteId: d.lembreteId, agendadoPara: d.agendadoPara, descricao: d.descricao, idempotencia }) }),
};

// Recusas conhecidas, em texto fixo. O código do serviço nunca é texto livre.
const MOTIVOS: Record<string, string> = {
  OPERACAO_ASSUMIR_OBRIGATORIO: "A conversa não está com o atendimento humano. Assuma a conversa (atendimento_conversa_acao) antes de enviar texto.",
  OPERACAO_JANELA_FECHADA: "O cliente não escreveu nas últimas 24 horas. Fora dessa janela o WhatsApp só aceita modelo aprovado: use modeloId.",
  OPERACAO_CONFLITO: "O registro mudou. Consulte de novo e use a versão atual.",
  OPERACAO_CONTEXTO_ALTERADO: "A conversa mudou de estado ou de versão. Consulte de novo antes de repetir.",
  OPERACAO_IDEMPOTENCIA_CONFLITO: "Esta chave já foi usada com outros dados.",
  OPERACAO_SOMENTE_LEITURA: "O Atendimento está em modo somente leitura para este registro.",
  OPERACAO_RESPONSAVEL_RECUSADO: "O responsável informado não faz parte da equipe do Atendimento. Consulte atendimento_situacao.",
  OPERACAO_MODELO_NAO_APROVADO: "O modelo não está aprovado. Consulte atendimento_modelos.",
  OPERACAO_MODELO_INVALIDO: "As variáveis não correspondem ao modelo. Consulte atendimento_modelos.",
  OPERACAO_CITACAO_RECUSADA: "A mensagem citada não pertence a esta conversa.",
  OPERACAO_CITACAO_INDISPONIVEL: "A mensagem citada ainda não pode ser citada.",
  OPERACAO_ETAPA_RECUSADA: "A etapa informada não existe ou está inativa. Consulte atendimento_negocios.",
  OPERACAO_CONVERSA_ABERTA_CONFLITO: "O contato já tem outra conversa aberta.",
  OPERACAO_LEMBRETE_CONFLITO: "O alerta mudou ou já existe um alerta pendente nesta conversa.",
  OPERACAO_LEMBRETE_PRAZO_INVALIDO: "O alerta deve ficar entre 1 minuto e 365 dias à frente.",
  AGENTE_DESLIGADA: "A agente automática está desligada: a conversa não pode ser devolvida a ela.",
  CHAT_ESCRITA_FORA_ESCOPO_RECUSADA: "O Atendimento está limitado ao chat nesta fase: esta ação está desligada no serviço.",
  CHAT_ENVIO_RECUSADO: "Os envios estão desligados no Atendimento nesta fase.",
  CHAT_DESTINATARIO_TESTE_RECUSADO: "O Atendimento está em fase de teste e só envia aos números de teste.",
  ACESSO_DELEGADO_SOMENTE_LEITURA: "O Atendimento publicado ainda não aceita escrita por esta conexão.",
  SESSAO_NECESSARIA: "O Atendimento não reconheceu o responsável desta conexão. Ele precisa ter acesso ao Atendimento e ter entrado nele ao menos uma vez.",
};
function recusa(e: ErroLeituraAtendimento): DesfechoEfeito {
  const fim = " Nada foi alterado.";
  if (e.permissao) return { sucesso: false, mensagem: `O responsável desta conexão não tem a permissão ${e.permissao} no Atendimento.${fim}` };
  return { sucesso: false, mensagem: (MOTIVOS[e.codigo] ?? `O Atendimento recusou a ação (${e.codigo}).`) + fim };
}
// Só identificadores e estados simples voltam; texto de cliente não passa por aqui.
const SIMPLES = ["id", "mensagemId", "contatoId", "conversaId", "lembreteId", "versao", "estado", "reutilizado", "reutilizada", "reaberta"];
function detalhes(r: Dados) {
  const simples = (o: Dados, chaves: string[]) => Object.fromEntries(Object.entries(o).filter(([k, v]) => chaves.includes(k) && ["string", "number", "boolean"].includes(typeof v)));
  const sub = (v: unknown) => v && typeof v === "object" && !Array.isArray(v) ? simples(v as Dados, ["id", "versao", "estado", "responsavelId", "agendadoPara"]) : null;
  return definido({ ...simples(r, SIMPLES), conversa: sub(r.conversa) ?? undefined, contato: sub(r.contato) ?? undefined, lembrete: sub(r.lembrete) ?? undefined });
}

async function executar(nome: NomeEfeitoAtendimentoMcp, d: Dados, c: Contexto): Promise<DesfechoEfeito> {
  const contexto = contextoExecucao();
  if (!contexto?.autorizacaoId) throw new Error("Efeito do Atendimento sem contexto da conexão.");
  const p = PEDIDOS[nome](d, uuidDaOperacao(c.operacaoId), c);
  try {
    const r = await escreverAtendimento({ usuarioId: contexto.usuarioId, autorizacaoId: contexto.autorizacaoId }, p.metodo, p.rota, p.corpo);
    return { sucesso: true, mensagem: p.mensagem, detalhes: detalhes(r) };
  } catch (e) { if (e instanceof ErroLeituraAtendimento) return recusa(e); throw e; }
}
export const EXECUTORES_ATENDIMENTO = Object.fromEntries((Object.keys(PEDIDOS) as NomeEfeitoAtendimentoMcp[]).map(nome => [nome, (d: Dados, c: Contexto) => executar(nome, d, c)])) as Record<NomeEfeitoAtendimentoMcp, (d: Dados, c: Contexto) => Promise<DesfechoEfeito>>;
