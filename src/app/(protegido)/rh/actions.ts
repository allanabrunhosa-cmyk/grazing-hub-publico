"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/lib/permissoes/servidor";
import { executarRh } from "@/lib/rh/comum";
import { salvarConfiguracaoRh, type ConfiguracaoRh } from "@/lib/rh/configuracoes";
import { pagarQuadro, reabrirQuadroDoDia, salvarFreelancer, salvarQuadro, type EntradaFreelancer, type EntradaQuadro } from "@/lib/rh/plantao";
import { salvarCargo, salvarColaborador, consultarDadosColaborador, type EntradaCargo, type EntradaColaborador } from "@/lib/rh/colaboradores";
import { abrirAdmissao, atualizarVaga, cancelarAdmissao, concluirAdmissao, dispensarAso, enviarPeloRh, reenviarLink, removerArquivo, salvarDadosPeloRh, type EntradaAbertura, type EntradaVaga } from "@/lib/rh/admissoes";
import { enviarLinkAdmissao, enviarLinkRescisao, origemPublicaRh, urlDaAdmissao, urlDaRescisao } from "@/lib/rh/email";
import { abrirDesligamento, avancarEtapa, cancelarDesligamento, criarEntrega, reabrirDesligamento, registrarPedidoContador, removerAnexoDesligamento, revogarEntrega, salvarCondicoes, salvarValores, type EntradaAbertura as EntradaAberturaDesligamento, type EntradaCondicoes, type EntradaValores } from "@/lib/rh/desligamentos";
import { ajustarDia, cancelarPedidoFolga, conferirCreditoFeriado, decidirPedidoFolga, gerarMes, lancarBancoHoras, previaDoMes, registrarAusencia, registrarPedidoFolga, removerAusencia, removerFeriado, salvarFeriado, salvarRegraEscala, type EntradaAjuste, type EntradaAusencia, type EntradaFeriado, type EntradaPedidoFolga, type EntradaRegra } from "@/lib/rh/escalas";

// Cada ação exige a permissão na entrada e o serviço a relê dentro da transação.

export async function salvarCargoAction(entrada: EntradaCargo) {
  const sessao = await exigirPermissao("rh.colaboradores", entrada.id ? "editar" : "adicionar");
  const r = await executarRh(() => salvarCargo(sessao, entrada));
  revalidatePath("/rh/colaboradores");
  return r;
}

export async function salvarColaboradorAction(entrada: EntradaColaborador) {
  const sessao = await exigirPermissao("rh.colaboradores", entrada.id ? "editar" : "adicionar");
  const r = await executarRh(() => salvarColaborador(sessao, entrada));
  revalidatePath("/rh/colaboradores");
  return r;
}

export async function dadosColaboradorAction(id: string) {
  await exigirPermissao("rh.colaboradores");
  await exigirPermissao("rh.colaboradores.dados");
  return consultarDadosColaborador(String(id).slice(0, 40));
}

/** O link é entregue uma única vez ao RH (para copiar ou mandar pelo WhatsApp) e, havendo e-mail, enviado ao candidato. */
async function entregarLink(link: { token: string; expiraEm: string } | null, email: string | null, nome: string) {
  if (!link) return { link: null, emailEnviado: false, avisoEmail: "" };
  const origem = await origemPublicaRh();
  let emailEnviado = false, avisoEmail = "";
  if (!email) avisoEmail = "Sem e-mail cadastrado: envie o link pelo WhatsApp.";
  else try { await enviarLinkAdmissao(email, nome.split(" ")[0], link.token); emailEnviado = true; }
  catch { avisoEmail = "O e-mail não pôde ser enviado. Envie o link pelo WhatsApp."; }
  return { link: { url: origem ? urlDaAdmissao(origem, link.token) : null, caminho: `/admissao#${link.token}`, expiraEm: link.expiraEm }, emailEnviado, avisoEmail };
}

export async function abrirAdmissaoAction(entrada: EntradaAbertura) {
  const sessao = await exigirPermissao("rh.admissoes", "adicionar");
  const r = await executarRh(() => abrirAdmissao(sessao, entrada));
  if ("erro" in r) return r;
  revalidatePath("/rh/admissoes");
  return { ok: true as const, id: r.id, ...(await entregarLink(r.link, r.email, r.nome)) };
}

export async function reenviarLinkAction(id: string) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  const r = await executarRh(() => reenviarLink(sessao, id));
  if ("erro" in r) return r;
  revalidatePath(`/rh/admissoes/${id}`);
  return { ok: true as const, ...(await entregarLink(r.link, r.email, r.nome)) };
}

/** Executa depois da guarda de cada ação; o serviço relê a permissão dentro da transação. */
async function editarAdmissao<T extends object>(id: string, operacao: () => Promise<T>) {
  const r = await executarRh(operacao);
  revalidatePath("/rh/admissoes"); revalidatePath(`/rh/admissoes/${id}`);
  return r;
}

export async function salvarDadosAdmissaoAction(id: string, versao: number, campos: unknown) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  return editarAdmissao(id, () => salvarDadosPeloRh(sessao, id, versao, campos));
}
export async function removerArquivoAdmissaoAction(id: string, arquivoId: string) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  return editarAdmissao(id, () => removerArquivo(sessao, id, arquivoId));
}
export async function enviarCadastroPeloRhAction(id: string, versao: number) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  return editarAdmissao(id, () => enviarPeloRh(sessao, id, versao));
}
export async function dispensarAsoAction(id: string, motivo: string, revogar: boolean) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  return editarAdmissao(id, () => dispensarAso(sessao, id, motivo, revogar));
}
export async function atualizarVagaAction(id: string, versao: number, entrada: EntradaVaga) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  return editarAdmissao(id, () => atualizarVaga(sessao, id, versao, entrada));
}
export async function concluirAdmissaoAction(id: string, versao: number, operacaoId: string) {
  const sessao = await exigirPermissao("rh.admissoes", "editar");
  return editarAdmissao(id, () => concluirAdmissao(sessao, id, versao, operacaoId));
}
export async function cancelarAdmissaoAction(id: string, motivo: string) {
  const sessao = await exigirPermissao("rh.admissoes", "excluir");
  return editarAdmissao(id, () => cancelarAdmissao(sessao, id, motivo));
}

// ---------- Escalas, folgas, banco de horas e feriados ----------

export async function previaEscalaAction(mes: string, operacaoCheia: string[]) {
  await exigirPermissao("rh.escalas", "editar");
  return executarRh(() => previaDoMes(mes, operacaoCheia));
}
export async function gerarEscalaAction(mes: string, operacaoCheia: string[], hash: string) {
  const sessao = await exigirPermissao("rh.escalas", "editar");
  const r = await executarRh(() => gerarMes(sessao, { mes, operacaoCheia, hash }));
  revalidatePath("/rh/escalas"); revalidatePath("/rh/folgas");
  return r;
}
export async function salvarRegraEscalaAction(entrada: EntradaRegra) {
  const sessao = await exigirPermissao("rh.escalas", "editar");
  const r = await executarRh(() => salvarRegraEscala(sessao, entrada));
  revalidatePath("/rh/escalas");
  return r;
}
export async function ajustarDiaEscalaAction(entrada: EntradaAjuste) {
  const sessao = await exigirPermissao("rh.escalas", "editar");
  const r = await executarRh(() => ajustarDia(sessao, entrada));
  revalidatePath("/rh/escalas"); revalidatePath("/rh/folgas");
  return r;
}

/** Executa depois da guarda de cada ação; o serviço relê a permissão dentro da transação. */
async function editarFolgas<T extends object>(operacao: () => Promise<T>) {
  const r = await executarRh(operacao);
  revalidatePath("/rh/folgas"); revalidatePath("/rh/escalas"); revalidatePath("/rh");
  return r;
}
export async function salvarFeriadoAction(entrada: EntradaFeriado) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => salvarFeriado(sessao, entrada));
}
export async function removerFeriadoAction(id: string) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => removerFeriado(sessao, id));
}
export async function registrarAusenciaAction(entrada: EntradaAusencia) {
  const sessao = await exigirPermissao("rh.folgas", "adicionar");
  return editarFolgas(() => registrarAusencia(sessao, entrada));
}
export async function removerAusenciaAction(id: string) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => removerAusencia(sessao, id));
}
export async function registrarPedidoFolgaAction(entrada: EntradaPedidoFolga) {
  const sessao = await exigirPermissao("rh.folgas", "adicionar");
  return editarFolgas(() => registrarPedidoFolga(sessao, entrada));
}
export async function decidirPedidoFolgaAction(id: string, versao: number, acao: "APROVAR" | "RECUSAR", motivo: string) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => decidirPedidoFolga(sessao, { id, versao, acao, motivo }));
}
export async function cancelarPedidoFolgaAction(id: string, versao: number) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => cancelarPedidoFolga(sessao, id, versao));
}
export async function lancarBancoHorasAction(colaboradorId: string, minutos: number, motivo: string) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => lancarBancoHoras(sessao, { colaboradorId, minutos, motivo }));
}
export async function conferirCreditoFeriadoAction(id: string, aceitar: boolean) {
  const sessao = await exigirPermissao("rh.folgas", "editar");
  return editarFolgas(() => conferirCreditoFeriado(sessao, id, aceitar));
}

// ---------- Desligamentos ----------

/** Executa depois da guarda de cada ação; o serviço relê a permissão dentro da transação. */
async function editarDesligamento<T extends object>(id: string, operacao: () => Promise<T>) {
  const r = await executarRh(operacao);
  revalidatePath("/rh/desligamentos"); revalidatePath(`/rh/desligamentos/${id}`); revalidatePath("/rh/colaboradores"); revalidatePath("/rh");
  return r;
}
export async function abrirDesligamentoAction(entrada: EntradaAberturaDesligamento) {
  const sessao = await exigirPermissao("rh.desligamentos", "adicionar");
  return editarDesligamento("", () => abrirDesligamento(sessao, entrada));
}
export async function salvarCondicoesDesligamentoAction(id: string, versao: number, entrada: EntradaCondicoes) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  return editarDesligamento(id, () => salvarCondicoes(sessao, id, versao, entrada));
}
export async function salvarValoresDesligamentoAction(id: string, versao: number, entrada: EntradaValores) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  return editarDesligamento(id, () => salvarValores(sessao, id, versao, entrada));
}
export async function registrarPedidoContadorAction(id: string, versao: number, canal: string) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  return editarDesligamento(id, () => registrarPedidoContador(sessao, id, versao, canal));
}
export async function avancarEtapaDesligamentoAction(id: string, versao: number, etapa: string, operacaoId: string) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  return editarDesligamento(id, () => avancarEtapa(sessao, id, versao, etapa, operacaoId));
}
export async function cancelarDesligamentoAction(id: string, versao: number, motivo: string) {
  const sessao = await exigirPermissao("rh.desligamentos", "excluir");
  return editarDesligamento(id, () => cancelarDesligamento(sessao, id, versao, motivo));
}
export async function reabrirDesligamentoAction(id: string, versao: number, motivo: string) {
  const sessao = await exigirPermissao("rh.desligamentos.reabrir", "editar");
  return editarDesligamento(id, () => reabrirDesligamento(sessao, id, versao, motivo));
}
export async function removerAnexoDesligamentoAction(id: string, anexoId: string) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  return editarDesligamento(id, () => removerAnexoDesligamento(sessao, id, anexoId));
}
export async function revogarEntregaDesligamentoAction(id: string, entregaId: string) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  return editarDesligamento(id, () => revogarEntrega(sessao, id, entregaId));
}
/** O link aparece uma única vez para o RH e segue por e-mail ao colaborador. */
export async function criarEntregaDesligamentoAction(id: string, versao: number, chaves: string[]) {
  const sessao = await exigirPermissao("rh.desligamentos", "editar");
  const r = await editarDesligamento(id, () => criarEntrega(sessao, id, versao, chaves));
  if ("erro" in r) return r;
  const origem = await origemPublicaRh();
  let emailEnviado = false, avisoEmail = "";
  try { await enviarLinkRescisao(r.email, r.nome.split(" ")[0], r.token); emailEnviado = true; }
  catch { avisoEmail = "O e-mail não pôde ser enviado. Envie o link pelo WhatsApp; o código de confirmação também depende do e-mail."; }
  return { ok: true as const, link: { url: origem ? urlDaRescisao(origem, r.token) : null, caminho: `/receber-rescisao#${r.token}`, expiraEm: r.expiraEm }, emailEnviado, avisoEmail };
}

// ---------- Configurações ----------

export async function salvarConfiguracaoRhAction(entrada: ConfiguracaoRh) {
  const sessao = await exigirPermissao("rh.configuracoes", "editar");
  const r = await executarRh(() => salvarConfiguracaoRh(sessao, entrada));
  revalidatePath("/rh/configuracoes"); revalidatePath("/rh/desligamentos");
  return r;
}

// ---------- Plantão de freelancers ----------

export async function salvarFreelancerAction(entrada: EntradaFreelancer) {
  const sessao = await exigirPermissao("rh.plantao", entrada.id ? "editar" : "adicionar");
  const r = await executarRh(() => salvarFreelancer(sessao, entrada));
  revalidatePath("/rh/plantao");
  return r;
}
export async function salvarQuadroPlantaoAction(entrada: EntradaQuadro) {
  const sessao = await exigirPermissao("rh.plantao", "editar");
  const r = await executarRh(() => salvarQuadro(sessao, entrada));
  revalidatePath("/rh/plantao");
  return r;
}
export async function reabrirQuadroPlantaoAction(id: string, versao: number, motivo: string) {
  const sessao = await exigirPermissao("rh.plantao", "editar");
  const r = await executarRh(() => reabrirQuadroDoDia(sessao, id, versao, motivo));
  revalidatePath("/rh/plantao");
  return r;
}
export async function pagarQuadroPlantaoAction(id: string, versao: number, valorCentavos: number) {
  const sessao = await exigirPermissao("rh.plantao", "editar");
  const r = await executarRh(() => pagarQuadro(sessao, id, versao, valorCentavos));
  revalidatePath("/rh/plantao");
  return r;
}
