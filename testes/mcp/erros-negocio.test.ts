import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { Prisma } from "@/generated/prisma/client";
import { ErroCaixaFechado } from "@/lib/financeiro/fechamento-caixa";
import { ErroRegraFinanceira } from "@/lib/financeiro/erro-regra";
import { ErroFatura } from "@/lib/financeiro/faturas/erros";
import { ErroPermissao } from "@/lib/permissoes/servidor";
import { ErroCadastroVenda } from "@/lib/vendas/dominio";
import { ErroPedidoVenda } from "@/lib/vendas/pedidos-dominio";
import { diagnosticoDeFalha, erroEspecificoMcp, recusaDeRegra } from "@/lib/mcp/erros-negocio";
import { ErroMcp } from "@/lib/mcp/politica";

describe("Erros específicos das ações MCP", () => {
  it("classes de regra viram código e mensagem próprios", () => {
    expect(erroEspecificoMcp(new ErroCaixaFechado("O fluxo de caixa está fechado até 31/10/2026."))).toMatchObject({ codigo: "periodo_fechado", status: 409, message: "O fluxo de caixa está fechado até 31/10/2026." });
    expect(erroEspecificoMcp(new ErroRegraFinanceira("Este lançamento não está baixado."))).toMatchObject({ codigo: "estado_invalido", status: 422, message: "Este lançamento não está baixado." });
    expect(erroEspecificoMcp(new ErroFatura("Fatura não encontrada."))).toMatchObject({ codigo: "nao_encontrado", status: 404 });
    expect(erroEspecificoMcp(new ErroPermissao("Seu acesso não permite esta ação."))).toMatchObject({ codigo: "insufficient_scope", status: 403 });
    expect(erroEspecificoMcp(new Prisma.PrismaClientKnownRequestError("consulta com dados fictícios", { code: "P2025", clientVersion: "teste" }))).toMatchObject({ codigo: "nao_encontrado", status: 404 });
    const proprio = new ErroMcp("invalid_request", 409, "Proposta expirada.");
    expect(erroEspecificoMcp(proprio)).toBe(proprio);
  });
  it("recusa de cadastro e de pedido de Vendas devolve o motivo em vez de erro interno", () => {
    expect(erroEspecificoMcp(new ErroCadastroVenda("Ingrediente indisponível ou unidade alterada. Confira a composição; quantidades usam a unidade de controle do insumo."))).toMatchObject({ codigo: "estado_invalido", status: 422, message: "Ingrediente indisponível ou unidade alterada. Confira a composição; quantidades usam a unidade de controle do insumo." });
    expect(erroEspecificoMcp(new ErroCadastroVenda("Foto não encontrada. Envie a imagem novamente."))).toMatchObject({ codigo: "nao_encontrado", status: 404 });
    expect(erroEspecificoMcp(new ErroPedidoVenda("O pedido foi alterado por outra pessoa."))).toMatchObject({ codigo: "estado_invalido", status: 422, message: "O pedido foi alterado por outra pessoa." });
  });
  it("recusa de ação do HUB é classificada pelo texto fixo da regra", () => {
    expect(recusaDeRegra("O fluxo de caixa está fechado até 30/11/2026. Peça a um administrador para reabrir o mês.").codigo).toBe("periodo_fechado");
    expect(recusaDeRegra("Lançamento não encontrado.").codigo).toBe("nao_encontrado");
    expect(recusaDeRegra("Sua sessão expirou. Entre novamente.").codigo).toBe("insufficient_scope");
    expect(recusaDeRegra("Só é possível excluir uma movimentação pendente.")).toMatchObject({ codigo: "estado_invalido", status: 422 });
  });
  it("mensagem ao cliente fica em uma linha e com tamanho limitado", () => {
    const e = recusaDeRegra(`Linha um\nlinha dois ${"x".repeat(500)}`);
    expect(e.message).not.toMatch(/[\u0000-\u001f]/); expect(e.message.length).toBeLessThanOrEqual(300);
  });
  it("falha inesperada não vira erro específico e o diagnóstico não leva a mensagem", () => {
    const falha = new TypeError("Do not know how to serialize: Fornecedor Fictício 12.345.678/0001-90");
    expect(erroEspecificoMcp(falha)).toBeNull();
    expect(erroEspecificoMcp(new Error("Texto livre com dado fictício"))).toBeNull();
    const d = diagnosticoDeFalha(falha);
    expect(d.tipo).toBe("TypeError"); expect(JSON.stringify(d)).not.toContain("Fornecedor");
    expect(diagnosticoDeFalha("texto")).toEqual({ tipo: "string" });
  });
});
