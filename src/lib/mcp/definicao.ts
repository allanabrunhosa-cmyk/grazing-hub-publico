import { z } from "zod";
import type { Acao } from "@/lib/permissoes/catalogo";
import { contratoEscrita } from "./contratos-negocio";
import { ehAutoaprovavel, ehAutoaprovavelPedidoSite } from "./autoaprovacao-lista";

export function funcao<N extends string>(nome: N, modulo: string, titulo: string, recurso: string, acao: Acao, dados: z.ZodType, confirmacao = false) {
  const escrita = acao !== "visualizar";
  return { nome, escopo: `hub:v2:${nome}`, modulo, titulo, recurso, acao, escrita, confirmacao, destrutiva: acao === "editar" || acao === "excluir" || confirmacao, externa: false, previaTransacional: false, detalhada: true, somenteAdministrador: false,
    descricao: `${titulo}. ${escrita ? "Usa as regras e permissões atuais do HUB. Chave de idempotência: data UTC da primeira chamada AAAA-MM-DD seguida de _ e identificador único de 16 a 80 caracteres; reutilize a chave ao repetir a mesma solicitação." : "Consulta delimitada, conforme suas permissões atuais no HUB."}${confirmacao ? " Prepare a proposta e peça ao usuário que revise e aprove na página autenticada do HUB. A IA não pode aprovar; depois execute pelo identificador da proposta." : ""}${ehAutoaprovavel(nome) ? " Se o Administrador ligou a Autoaprovação do financeiro nesta conexão, a etapa PREPARAR já executa a ação até o limite por operação: informe \"motivo\" e confira \"autoaprovacao\" na resposta; consulte conexao_contexto." : ""}${ehAutoaprovavelPedidoSite(nome) ? " Se o Administrador ligou a Autoaprovação de pedidos do Site nesta conexão, a etapa PREPARAR já confirma o orçamento do canal Site que traz o número do pedido no site: confira \"autoaprovacao\" na resposta. Demais canais seguem com revisão humana, e nota fiscal nunca é emitida por esta ação." : ""}`,
    entrada: escrita ? contratoEscrita(dados, confirmacao, ehAutoaprovavel(nome)) : dados };
}
