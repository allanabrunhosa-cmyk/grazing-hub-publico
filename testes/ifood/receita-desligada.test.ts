import { beforeEach, describe, expect, it, vi } from "vitest";
const sim = vi.hoisted(() => ({ gera: true, marcado: false, marcar: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ifood/acompanhamento", () => ({ acompanhamentoDoPedido: async () => false, exigirEfeitoOperacional: async () => undefined }));
vi.mock("@/lib/vendas/pedidos", () => ({ solicitarDevolucaoCancelamentoIfood: vi.fn() }));
vi.mock("@/lib/vendas/pedidos-receita", () => ({ pedidosGeramReceita: async () => sim.gera, pedidoMarcadoSemReceita: async () => sim.marcado, marcarPedidoSemReceita: sim.marcar }));
import { Prisma } from "@/generated/prisma/client";
import { gerarTitulosIfood, projetarFinanceiro } from "@/lib/ifood/financeiro";
import type { PedidoAdaptado } from "@/lib/ifood/adaptador";

const remoto = { pendencias: [], metodos: [], entregaPor: "LOJA", dados: { frete: "0.00", total: "50.00" }, valores: { problemas: [], taxasIfood: "0.00", patrocinioIfood: "0.00" } } as unknown as PedidoAdaptado;
function transacao() {
  const criar = vi.fn(), upsert = vi.fn();
  const tx = {
    pedidoVenda: { findUniqueOrThrow: async () => ({ id: "pedido", confirmadoEm: new Date("2026-10-01T12:00:00Z"), status: "CONFIRMADO", fusoHorario: "America/Sao_Paulo", total: new Prisma.Decimal("50.00"), hashCriacao: "hash", canal: null }) },
    lancamentoFinanceiro: { findMany: async () => [], create: criar, upsert, updateMany: vi.fn() },
    pedidoIfood: { findUnique: async () => ({ loja: { integracao: { criadoPorId: "usuario" } } }) },
    usuario: { findUnique: async () => ({ id: "usuario" }) },
  };
  return { tx: tx as never, criar, upsert };
}
beforeEach(() => { sim.gera = true; sim.marcado = false; sim.marcar.mockReset(); });

describe("iFood com a chave Pedidos geram receita", () => {
  it("desligada: marca o pedido e não projeta título nem pendência", async () => {
    sim.gera = false;
    const { tx, criar, upsert } = transacao();
    expect(await projetarFinanceiro(tx, "pedido", remoto, false)).toBeNull();
    expect(sim.marcar).toHaveBeenCalledWith(tx, "pedido", "hash", { userId: "usuario", nome: "Integração iFood" }, { total: "50.00", origem: "IFOOD" });
    expect(criar).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("religada: pedido marcado continua sem projeção retroativa", async () => {
    sim.marcado = true;
    const { tx, upsert } = transacao();
    expect(await projetarFinanceiro(tx, "pedido", remoto, false)).toBeNull();
    expect(sim.marcar).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    await expect(gerarTitulosIfood(tx, "pedido", remoto, new Date(), { id: "usuario", nome: "Admin" }, {})).rejects.toThrow("Pedidos não geram receita");
  });

  it("ligada e sem marca: segue a projeção original até a próxima exigência", async () => {
    const { tx } = transacao();
    expect(await projetarFinanceiro(tx, "pedido", remoto, false)).toBe("Defina a categoria de receita do canal iFood");
    expect(sim.marcar).not.toHaveBeenCalled();
  });

  it("geração manual é recusada com a chave desligada", async () => {
    sim.gera = false;
    const { tx, upsert } = transacao();
    await expect(gerarTitulosIfood(tx, "pedido", remoto, new Date(), { id: "usuario", nome: "Admin" }, {})).rejects.toThrow("Pedidos não geram receita");
    expect(upsert).not.toHaveBeenCalled();
  });
});
