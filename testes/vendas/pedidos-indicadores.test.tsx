// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { IconePessoaJuridica, SeloNotaFiscal, SeloRecorrencia } from "@/app/(protegido)/vendas/pedidos/indicadores-pedido";
import { situacaoNotaPedido } from "@/lib/vendas/pedidos-indicadores-dominio";

afterEach(cleanup);

describe("Situação da nota no cartão do pedido", () => {
  it("considera somente produção e prioriza a nota autorizada", () => {
    expect(situacaoNotaPedido(undefined)).toBeNull();
    expect(situacaoNotaPedido([{ status: "AUTORIZADO", ambiente: "HOMOLOGACAO" }])).toBeNull();
    expect(situacaoNotaPedido([{ status: "PROCESSANDO", ambiente: "PRODUCAO" }, { status: "REJEITADO", ambiente: "PRODUCAO" }])).toBeNull();
    expect(situacaoNotaPedido([{ status: "CANCELADO", ambiente: "PRODUCAO" }])).toBe("CANCELADA");
    expect(situacaoNotaPedido([{ status: "CANCELADO", ambiente: "PRODUCAO" }, { status: "AUTORIZADO", ambiente: "PRODUCAO" }])).toBe("EMITIDA");
  });
});

describe("Indicadores do cartão do pedido", () => {
  it("distingue cliente novo, recorrente e sem posição", () => {
    const { container, rerender } = render(<SeloRecorrencia ordem={1} />);
    expect(screen.getByRole("img", { name: "Cliente novo: primeiro pedido na loja" }).textContent).toBe("Novo");
    rerender(<SeloRecorrencia ordem={15} />);
    expect(screen.getByRole("img", { name: "15º pedido do cliente na loja" }).textContent).toBe("15º");
    rerender(<SeloRecorrencia ordem={null} />);
    expect(container.childElementCount).toBe(0);
  });
  it("nomeia a nota cancelada mesmo na forma compacta e omite pedido sem nota", () => {
    const { container, rerender } = render(<SeloNotaFiscal situacao="EMITIDA" />);
    expect(screen.getByRole("img", { name: "Nota fiscal emitida" }).textContent).toBe("NF");
    rerender(<SeloNotaFiscal situacao="CANCELADA" compacta />);
    expect(screen.getByRole("img", { name: "Nota fiscal cancelada" }).textContent).toBe("NF");
    rerender(<SeloNotaFiscal situacao={null} />);
    expect(container.childElementCount).toBe(0);
  });
  it("identifica pessoa jurídica por nome acessível", () => {
    render(<IconePessoaJuridica />);
    expect(screen.getByRole("img", { name: "Pessoa jurídica" })).toBeTruthy();
  });
});
