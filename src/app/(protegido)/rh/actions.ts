"use server";

import { revalidatePath } from "next/cache";
import { exigirPermissao } from "@/lib/permissoes/servidor";
import { executarRh } from "@/lib/rh/comum";
import { salvarCargo, salvarColaborador, consultarDadosColaborador, type EntradaCargo, type EntradaColaborador } from "@/lib/rh/colaboradores";
import { abrirAdmissao, atualizarVaga, cancelarAdmissao, concluirAdmissao, dispensarAso, enviarPeloRh, reenviarLink, removerArquivo, salvarDadosPeloRh, type EntradaAbertura, type EntradaVaga } from "@/lib/rh/admissoes";
import { enviarLinkAdmissao, origemPublicaRh, urlDaAdmissao } from "@/lib/rh/email";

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
