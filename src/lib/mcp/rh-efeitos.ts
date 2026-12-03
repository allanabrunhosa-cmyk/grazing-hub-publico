import "server-only";
import * as rh from "@/app/(protegido)/rh/actions";
import type { ConfiguracaoRh } from "@/lib/rh/configuracoes";
import type { EntradaFreelancer, EntradaQuadro } from "@/lib/rh/plantao";
import type { EntradaCargo, EntradaColaborador } from "@/lib/rh/colaboradores";
import type { EntradaAbertura, EntradaVaga } from "@/lib/rh/admissoes";
import type { EntradaAbertura as EntradaAberturaDesligamento, EntradaCondicoes, EntradaValores } from "@/lib/rh/desligamentos";
import type { EntradaAjuste, EntradaAusencia, EntradaFeriado, EntradaPedidoFolga, EntradaRegra } from "@/lib/rh/escalas";
import type { DesfechoEfeito } from "./notas-efeitos";
import type { NomeEfeitoRhMcp } from "./registro-rh";

// Executores das ações de RH: rodam depois do commit da operação, com a identidade da
// conexão e SEM transação do MCP. São as próprias server actions de /rh, com suas
// permissões, travas, versão e auditoria. Links públicos de admissão e de rescisão são
// credenciais: seguem por e-mail ao destinatário e nunca voltam para a conexão.
type Dados = Record<string, unknown>;
type Contexto = { operacaoId: string };
type Resposta = { erro: string } | object;
const s = (v: unknown) => v as string, n = (v: unknown) => v as number;
// Só identificadores e avisos simples voltam; `link` (token) é sempre descartado.
const PERMITIDOS = ["id", "versao", "emailEnviado", "avisoEmail", "avisos", "gravados", "preservados", "creditos"];
function desfecho(r: Resposta, mensagem: string): DesfechoEfeito {
  if ("erro" in r) return { sucesso: false, mensagem: String(r.erro).slice(0, 500) };
  const detalhes = Object.fromEntries(Object.entries(r).filter(([k, v]) => PERMITIDOS.includes(k) && (v === null || ["string", "number", "boolean"].includes(typeof v) || Array.isArray(v))));
  const semEmail = "emailEnviado" in r && r.emailEnviado === false;
  return { sucesso: true, mensagem: semEmail ? `${mensagem} O link não foi enviado por e-mail: entregue-o pela tela do HUB.` : mensagem, detalhes };
}
const jornada = (d: Dados) => d.jornada as EntradaVaga["jornada"];
const vaga = (d: Dados): EntradaVaga => ({ cargoId: s(d.cargoId), salarioCentavos: n(d.salarioCentavos), tipoContrato: s(d.tipoContrato), dataAdmissao: s(d.dataAdmissao), jornada: jornada(d) });
const sem = <T extends Dados>(d: T, ...chaves: string[]) => Object.fromEntries(Object.entries(d).filter(([k]) => !chaves.includes(k)));

export const EXECUTORES_RH: Record<NomeEfeitoRhMcp, (d: Dados, c: Contexto) => Promise<DesfechoEfeito>> = {
  rh_cargo_salvar: async d => desfecho(await rh.salvarCargoAction(d as EntradaCargo), "Cargo salvo."),
  rh_colaborador_salvar: async d => desfecho(await rh.salvarColaboradorAction(d as EntradaColaborador), "Colaborador salvo."),
  rh_admissao_abrir: async d => desfecho(await rh.abrirAdmissaoAction({ ...(d as EntradaAbertura), ...vaga(d) }), "Admissão aberta."),
  rh_admissao_reenviar_link: async d => desfecho(await rh.reenviarLinkAction(s(d.id)), "Novo link de admissão gerado."),
  rh_admissao_salvar_dados: async d => desfecho(await rh.salvarDadosAdmissaoAction(s(d.id), n(d.versao), d.campos), "Dados do candidato salvos."),
  rh_admissao_remover_arquivo: async d => desfecho(await rh.removerArquivoAdmissaoAction(s(d.id), s(d.arquivoId)), "Arquivo removido."),
  rh_admissao_enviar_cadastro: async d => desfecho(await rh.enviarCadastroPeloRhAction(s(d.id), n(d.versao)), "Cadastro enviado pelo RH."),
  rh_admissao_dispensar_aso: async d => desfecho(await rh.dispensarAsoAction(s(d.id), s(d.motivo), d.revogar === true), d.revogar === true ? "Dispensa do ASO revogada." : "ASO dispensado."),
  rh_admissao_atualizar_vaga: async d => desfecho(await rh.atualizarVagaAction(s(d.id), n(d.versao), vaga(d)), "Vaga atualizada."),
  rh_admissao_concluir: async (d, c) => desfecho(await rh.concluirAdmissaoAction(s(d.id), n(d.versao), c.operacaoId), "Admissão concluída: colaborador ativo."),
  rh_admissao_cancelar: async d => desfecho(await rh.cancelarAdmissaoAction(s(d.id), s(d.motivo)), "Admissão cancelada."),
  rh_escala_gerar: async d => desfecho(await rh.gerarEscalaAction(s(d.mes), d.operacaoCheia as string[], s(d.hash)), "Escala do mês gerada."),
  rh_escala_regra_salvar: async d => desfecho(await rh.salvarRegraEscalaAction(d as EntradaRegra), "Regra de escala salva."),
  rh_escala_ajustar_dia: async d => desfecho(await rh.ajustarDiaEscalaAction(d as EntradaAjuste), "Dia da escala ajustado."),
  rh_feriado_salvar: async d => desfecho(await rh.salvarFeriadoAction(d as EntradaFeriado), "Feriado salvo."),
  rh_feriado_remover: async d => desfecho(await rh.removerFeriadoAction(s(d.id)), "Feriado removido."),
  rh_ausencia_registrar: async d => desfecho(await rh.registrarAusenciaAction(d as EntradaAusencia), "Ausência registrada."),
  rh_ausencia_remover: async d => desfecho(await rh.removerAusenciaAction(s(d.id)), "Ausência removida."),
  rh_folga_pedir: async d => desfecho(await rh.registrarPedidoFolgaAction(d as EntradaPedidoFolga), "Pedido de folga registrado."),
  rh_folga_decidir: async d => desfecho(await rh.decidirPedidoFolgaAction(s(d.id), n(d.versao), d.acao as "APROVAR" | "RECUSAR", s(d.motivo)), "Pedido de folga decidido."),
  rh_folga_cancelar: async d => desfecho(await rh.cancelarPedidoFolgaAction(s(d.id), n(d.versao)), "Pedido de folga cancelado."),
  rh_banco_horas_lancar: async d => desfecho(await rh.lancarBancoHorasAction(s(d.colaboradorId), n(d.minutos), s(d.motivo)), "Lançamento no banco de horas registrado."),
  rh_credito_feriado_conferir: async d => desfecho(await rh.conferirCreditoFeriadoAction(s(d.id), d.aceitar === true), "Crédito de feriado conferido."),
  rh_desligamento_abrir: async d => desfecho(await rh.abrirDesligamentoAction(d as EntradaAberturaDesligamento), "Desligamento aberto."),
  rh_desligamento_condicoes: async d => desfecho(await rh.salvarCondicoesDesligamentoAction(s(d.id), n(d.versao), sem(d, "id", "versao") as EntradaCondicoes), "Condições do desligamento salvas."),
  rh_desligamento_valores: async d => desfecho(await rh.salvarValoresDesligamentoAction(s(d.id), n(d.versao), sem(d, "id", "versao") as EntradaValores), "Valores da rescisão salvos."),
  rh_desligamento_pedido_contador: async d => desfecho(await rh.registrarPedidoContadorAction(s(d.id), n(d.versao), s(d.canal)), "Pedido ao contador registrado."),
  rh_desligamento_avancar_etapa: async (d, c) => desfecho(await rh.avancarEtapaDesligamentoAction(s(d.id), n(d.versao), s(d.etapa), c.operacaoId), "Etapa do desligamento avançada."),
  rh_desligamento_cancelar: async d => desfecho(await rh.cancelarDesligamentoAction(s(d.id), n(d.versao), s(d.motivo)), "Desligamento cancelado."),
  rh_desligamento_reabrir: async d => desfecho(await rh.reabrirDesligamentoAction(s(d.id), n(d.versao), s(d.motivo)), "Desligamento reaberto."),
  rh_desligamento_remover_anexo: async d => desfecho(await rh.removerAnexoDesligamentoAction(s(d.id), s(d.anexoId)), "Anexo removido."),
  rh_desligamento_criar_entrega: async d => desfecho(await rh.criarEntregaDesligamentoAction(s(d.id), n(d.versao), d.chaves as string[]), "Entrega de documentos criada."),
  rh_desligamento_revogar_entrega: async d => desfecho(await rh.revogarEntregaDesligamentoAction(s(d.id), s(d.entregaId)), "Entrega revogada."),
  rh_configuracao_salvar: async d => desfecho(await rh.salvarConfiguracaoRhAction(d as ConfiguracaoRh), "Configurações do RH salvas."),
  rh_freelancer_salvar: async d => desfecho(await rh.salvarFreelancerAction(d as EntradaFreelancer), "Freelancer salvo."),
  rh_plantao_salvar: async d => desfecho(await rh.salvarQuadroPlantaoAction(d as EntradaQuadro), d.confirmar === true ? "Quadro do plantão confirmado." : "Rascunho do quadro salvo."),
  rh_plantao_reabrir: async d => desfecho(await rh.reabrirQuadroPlantaoAction(s(d.id), n(d.versao), s(d.motivo)), "Quadro do plantão reaberto."),
  rh_plantao_pagar: async d => desfecho(await rh.pagarQuadroPlantaoAction(s(d.id), n(d.versao), n(d.valorCentavos)), "Pagamento do plantão registrado."),
};
