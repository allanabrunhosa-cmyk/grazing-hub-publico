import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { edicaoNumeroCanal, formatoNumeroCanal, numeroPedido, pendenciaNumeroCanal } from "@/lib/vendas/numero-canal";
import { validarEntradaPedido } from "@/lib/vendas/pedidos-dominio";

const entrada = (extra: object) => ({ clienteId: null, canalId: "site", atendimento: "RETIRADA", prazo: "IMEDIATO", previsaoData: null, previsaoJanela: null, destinatario: null, endereco: null, observacoes: "", desconto: "0", frete: "0", itens: [], ...extra });

describe("número do pedido por canal de venda", () => {
  it.each([["Site", "12345", true], ["SITE", "1234", false], ["iFood", "1234", true], ["IFOOD", "12345", false], ["Giuliana Flores", "A123", true], ["GFL", "B001", true], ["GF", "1234", false], ["GF", "AB12", false]])("%s com %s: %s", (canal, numero, valido) => {
    expect(pendenciaNumeroCanal(canal, numero, true) === null).toBe(valido);
  });
  it("exige o número só na confirmação e não cria numeração para outros canais", () => {
    expect(pendenciaNumeroCanal("Site", null, false)).toBeNull();
    expect(pendenciaNumeroCanal("Giuliana Flores", null, true)).toBe("Informe o número do pedido no canal GFL: 1 letra e 3 dígitos.");
    expect(formatoNumeroCanal("Parceiro iFood independente")).toBeNull();
    expect(pendenciaNumeroCanal("Parceiro", null, true)).toBeNull();
    expect(pendenciaNumeroCanal("Parceiro", "1234", true)).toContain("não usa número próprio");
  });
  it("limita digitação e colagem por tamanho e caracteres", () => {
    const site = formatoNumeroCanal("Site")!, gfl = formatoNumeroCanal("GFL")!;
    expect(edicaoNumeroCanal("123", site)).toBe("123"); expect(edicaoNumeroCanal("", site)).toBe("");
    expect(edicaoNumeroCanal("123456", site)).toBeNull(); expect(edicaoNumeroCanal("12a", site)).toBeNull();
    expect(edicaoNumeroCanal("a12", gfl)).toBe("A12"); expect(edicaoNumeroCanal("1", gfl)).toBeNull();
    expect(edicaoNumeroCanal("AB", gfl)).toBeNull(); expect(edicaoNumeroCanal("A1234", gfl)).toBeNull();
  });
  it("mostra o número do canal e conserva o interno nos pedidos anteriores", () => {
    expect(numeroPedido({ numero: 87, numeroCanal: "01234" })).toBe("01234");
    expect(numeroPedido({ numero: 87, numeroCanal: null })).toBe(87);
  });
  it("valida no servidor sem acrescentar o campo a entradas que não o informaram", () => {
    expect(Object.hasOwn(validarEntradaPedido(entrada({})), "numeroCanal")).toBe(false);
    expect(validarEntradaPedido(entrada({ numeroCanal: " a123 " })).numeroCanal).toBe("A123");
    expect(validarEntradaPedido(entrada({ numeroCanal: null })).numeroCanal).toBeNull();
    for (const numeroCanal of ["123", "123456", "AB12", "12-34"]) expect(() => validarEntradaPedido(entrada({ numeroCanal }))).toThrow("Número do pedido no canal inválido");
  });
  it("mantém a migration aditiva, sem preencher pedidos anteriores", () => {
    const sql = readFileSync("prisma/migrations/20261215190000_pedido_numero_canal/migration.sql", "utf8");
    expect(sql).toContain('ADD COLUMN "numeroCanal" TEXT;'); expect(sql).not.toMatch(/\b(?:UPDATE|DROP|DELETE|NOT NULL)\b/);
  });
});
