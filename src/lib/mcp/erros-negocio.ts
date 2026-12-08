import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { ErroCaixaFechado } from "@/lib/financeiro/fechamento-caixa";
import { ErroRegraFinanceira } from "@/lib/financeiro/erro-regra";
import { ErroExtrato } from "@/lib/financeiro/conciliacao/arquivo";
import { ErroFatura } from "@/lib/financeiro/faturas/erros";
import { ErroPermissao } from "@/lib/permissoes/servidor";
import { ErroCadastroVenda } from "@/lib/vendas/dominio";
import { ErroPedidoVenda } from "@/lib/vendas/pedidos-dominio";
import { ErroMcp } from "./politica";

// Módulos cujas ações devolvem recusas com texto fixo de regra, já exibido na tela do HUB.
export const MODULOS_COM_RECUSA_DETALHADA = new Set(["Financeiro", "Conciliação", "Cartões e faturas", "Faturas"]);

/** Texto de regra para o cliente MCP: uma linha, sem caracteres de controle, tamanho limitado. */
function mensagemDeRegra(texto: string) {
  return texto.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 300) || "A operação foi recusada pelas regras do HUB.";
}

/** Recusa devolvida por uma ação do HUB (`{ erro }`), classificada pelo texto fixo da regra. */
export function recusaDeRegra(texto: string): ErroMcp {
  const mensagem = mensagemDeRegra(texto);
  if (/fechado até/i.test(mensagem)) return new ErroMcp("periodo_fechado", 409, mensagem);
  if (/n[ãa]o (foi )?encontrad[oa]|inexistente/i.test(mensagem)) return new ErroMcp("nao_encontrado", 404, mensagem);
  if (/sess[ãa]o (expirou|foi encerrada)|seu acesso n[ãa]o permite|sem permiss[ãa]o/i.test(mensagem)) return new ErroMcp("insufficient_scope", 403, mensagem);
  return new ErroMcp("estado_invalido", 422, mensagem);
}

/**
 * Converte falhas conhecidas dos serviços em erros específicos. Só classes de regra,
 * cujas mensagens são fixas; qualquer outra falha segue como erro interno, sem texto.
 */
export function erroEspecificoMcp(erro: unknown): ErroMcp | null {
  if (erro instanceof ErroMcp) return erro;
  if (erro instanceof ErroPermissao) return new ErroMcp("insufficient_scope", 403, mensagemDeRegra(erro.message));
  if (erro instanceof ErroCaixaFechado) return new ErroMcp("periodo_fechado", 409, mensagemDeRegra(erro.message));
  if (erro instanceof ErroRegraFinanceira || erro instanceof ErroExtrato || erro instanceof ErroFatura) return recusaDeRegra(erro.message);
  // Vendas: as mesmas recusas de regra que a tela mostra ao salvar cadastro ou pedido.
  if (erro instanceof ErroCadastroVenda || erro instanceof ErroPedidoVenda) return recusaDeRegra(erro.message);
  if (erro instanceof z.ZodError) return new ErroMcp("invalid_request", 400, "Confira os campos e limites desta função.");
  if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") return new ErroMcp("invalid_request", 409, "Já existe um cadastro que impede esta operação. Consulte os registros e as regras do módulo antes de repetir.");
  if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2025") return new ErroMcp("nao_encontrado", 404, "Identificador não encontrado ou registro indisponível para a operação.");
  return null;
}

/** Diagnóstico de falha inesperada para o log do servidor: tipo e origem no código, nunca mensagem ou argumentos. */
export function diagnosticoDeFalha(erro: unknown) {
  if (!(erro instanceof Error)) return { tipo: typeof erro };
  const origem = (erro.stack ?? "").split("\n").slice(1).map(l => l.trim()).filter(l => !l.includes("node_modules") && !l.includes("node:")).slice(0, 4)
    .map(l => l.replace(/^at\s+/, "").replace(/\(?(?:file:\/\/)?[^()\s]*?[\\/](src|\.next)[\\/]/, "($1/").slice(0, 160));
  return { tipo: erro.name, ...(erro instanceof Prisma.PrismaClientKnownRequestError ? { codigo: erro.code } : {}), origem };
}
