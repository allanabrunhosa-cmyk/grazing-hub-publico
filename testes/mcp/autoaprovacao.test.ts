import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { AUTOAPROVAVEIS_FINANCEIRO, AUTOAPROVAVEIS_PEDIDOS_SITE, ehAutoaprovavel, ehAutoaprovavelPedidoSite } from "@/lib/mcp/autoaprovacao-lista";
import { motivoDaOperacao } from "@/lib/mcp/autoaprovacao";
import { FUNCOES_NEGOCIO_MCP } from "@/lib/mcp/registro-negocio";

const funcao = (nome: string) => FUNCOES_NEGOCIO_MCP.find(f => f.nome === nome)!;
const chave = `2026-12-08_${"a".repeat(20)}`;

describe("Autoaprovação do financeiro — lista e contrato", () => {
  it("a lista é fechada: exatamente as 14 ações, todas do catálogo e com revisão humana por padrão", () => {
    expect([...AUTOAPROVAVEIS_FINANCEIRO].sort()).toEqual(["extrato_conciliar", "extrato_criar_e_conciliar", "extrato_desconciliar", "extrato_importar", "faturas_ajustar_valor", "faturas_classificar", "faturas_concluir_despesas", "faturas_criar_despesa",
      "faturas_desvincular_item", "faturas_importar_csv", "faturas_vincular", "financeiro_baixar_lancamento", "financeiro_estornar_baixa", "financeiro_excluir_lancamento"]);
    for (const nome of AUTOAPROVAVEIS_FINANCEIRO) expect(funcao(nome), nome).toMatchObject({ escrita: true, confirmacao: true, externa: false });
  });
  it("o que sempre exige aprovação humana fica fora, assim como os demais módulos", () => {
    for (const nome of ["financeiro_saldo_inicial", "faturas_pagar", "faturas_reverter_pagamento", "faturas_cancelar", "financeiro_categoria_excluir", "faturas_ignorar_item", "faturas_estornar_item", "pedidos_cancelar", "produtos_excluir"]) expect(ehAutoaprovavel(nome), nome).toBe(false);
    expect(FUNCOES_NEGOCIO_MCP.filter(f => ehAutoaprovavel(f.nome)).every(f => ["Financeiro", "Conciliação", "Cartões e faturas", "Faturas"].includes(f.modulo))).toBe(true);
  });
  it("o motivo na etapa existe só nas ações da lista, de 5 a 500 caracteres, e apenas no PREPARAR", () => {
    const baixa = { id: "titulo", contaId: "conta", data: "2026-10-15" };
    const entrada = funcao("financeiro_baixar_lancamento").entrada;
    expect(entrada.safeParse({ etapa: "PREPARAR", chave, dados: baixa }).success).toBe(true);
    expect(entrada.safeParse({ etapa: "PREPARAR", chave, dados: baixa, motivo: "Pagamento confirmado" }).success).toBe(true);
    expect(entrada.safeParse({ etapa: "PREPARAR", chave, dados: baixa, motivo: "abc" }).success).toBe(false);
    expect(entrada.safeParse({ etapa: "PREPARAR", chave, dados: baixa, motivo: "x".repeat(501) }).success).toBe(false);
    expect(entrada.safeParse({ etapa: "EXECUTAR", chave, propostaId: "10000000-0000-4000-8000-000000000001", motivo: "Pagamento confirmado" }).success).toBe(false);
    expect(funcao("faturas_pagar").entrada.safeParse({ etapa: "PREPARAR", chave, dados: { id: "fatura", versao: 1, transacaoId: "t", tipo: "INTEGRAL" }, motivo: "Pagamento confirmado" }).success).toBe(false);
    for (const f of FUNCOES_NEGOCIO_MCP) expect(f.descricao.includes("Autoaprovação do financeiro"), f.nome).toBe(ehAutoaprovavel(f.nome));
  });
  it("pedidos do Site: lista fechada só com a confirmação, sem motivo no contrato e separada do financeiro", () => {
    expect([...AUTOAPROVAVEIS_PEDIDOS_SITE]).toEqual(["pedidos_confirmar"]);
    expect(funcao("pedidos_confirmar")).toMatchObject({ escrita: true, confirmacao: true, externa: false, modulo: "Pedidos" });
    expect(ehAutoaprovavel("pedidos_confirmar")).toBe(false);
    for (const nome of ["pedidos_cancelar", "pedidos_solicitar_devolucao", "pedidos_registrar_recebimento", "pedidos_marcar_pronto", "notas_aceitar", "notas_manifestar", "financeiro_baixar_lancamento"]) expect(ehAutoaprovavelPedidoSite(nome), nome).toBe(false);
    // Ação que só roda depois da aprovação (SEFAZ, e-mail) nunca entra em lista de autoaprovação.
    for (const f of FUNCOES_NEGOCIO_MCP.filter(f => "posAprovacao" in f || f.externa)) expect(ehAutoaprovavelPedidoSite(f.nome) || ehAutoaprovavel(f.nome), f.nome).toBe(false);
    const entrada = funcao("pedidos_confirmar").entrada;
    expect(entrada.safeParse({ etapa: "PREPARAR", chave, dados: { id: "pedido", versao: 1 } }).success).toBe(true);
    expect(entrada.safeParse({ etapa: "PREPARAR", chave, dados: { id: "pedido", versao: 1 }, motivo: "Pedido do site" }).success).toBe(false);
    for (const f of FUNCOES_NEGOCIO_MCP) expect(f.descricao.includes("Autoaprovação de pedidos do Site"), f.nome).toBe(ehAutoaprovavelPedidoSite(f.nome));
    expect(funcao("pedidos_confirmar").descricao).toContain("nota fiscal nunca é emitida por esta ação");
  });
  it("motivo vem do contrato da ação ou da etapa, em uma linha, e é recusado fora do tamanho", () => {
    expect(motivoDaOperacao({ motivo: "Motivo da etapa" }, { motivo: "Motivo do contrato" })).toBe("Motivo do contrato");
    expect(motivoDaOperacao({ motivo: "  Linha um\nlinha dois  " }, {})).toBe("Linha um linha dois");
    expect(motivoDaOperacao({}, {})).toBeNull();
    expect(motivoDaOperacao({ motivo: "abc" }, { motivo: "   " })).toBeNull();
    expect(motivoDaOperacao({ motivo: "x".repeat(501) }, {})).toBeNull();
  });
});
