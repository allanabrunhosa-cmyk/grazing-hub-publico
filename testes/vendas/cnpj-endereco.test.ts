import { beforeEach, expect, it, vi } from "vitest";
const sim = vi.hoisted(() => ({ cnpj: vi.fn(), cep: vi.fn() }));
vi.mock("@/lib/vendas/cnpj", () => ({ consultarCnpjVenda: sim.cnpj }));
vi.mock("@/lib/vendas/cep", () => ({ consultarCepVenda: sim.cep }));
import { consultarCnpjComCep } from "@/lib/vendas/cnpj-endereco";

const parcial = { pais: "Brasil", cep: "01001000", logradouro: "", numero: "", complemento: "", bairro: "BAIRRO OFICIAL", cidade: "SAO PAULO", uf: "SP", codigoMunicipio: "3550308" };
const postal = { logradouro: "Rua Sintética", bairro: "Bairro Postal", cidade: "São Paulo", uf: "SP", codigoMunicipio: "3550308" };
const resposta = (endereco: object) => ({ aviso: "aviso original", cadastro: { razaoSocial: "Empresa sintética", endereco } });
beforeEach(() => { vi.resetAllMocks(); sim.cep.mockResolvedValue({ endereco: postal }); });

it("completa pelo CEP só o que a Receita não informa e pede o número", async () => {
  sim.cnpj.mockResolvedValue(resposta(parcial));
  const resultado = await consultarCnpjComCep("11222333000181");
  expect(sim.cep).toHaveBeenCalledExactlyOnceWith("01001000");
  expect(resultado.cadastro?.endereco).toEqual({ ...parcial, logradouro: "Rua Sintética" });
  expect(resultado.aviso).toMatch(/Preencha: número\./);
});
it("não consulta o CEP sem necessidade", async () => {
  for (const r of [{ erro: "Indisponível" }, resposta({ ...parcial, logradouro: "Rua Oficial" }), resposta({ ...parcial, cep: "" })]) {
    sim.cnpj.mockResolvedValueOnce(r);
    expect(await consultarCnpjComCep("11222333000181")).toBe(r);
  }
  expect(sim.cep).not.toHaveBeenCalled();
});
it("CEP indisponível ou de outra UF mantém a resposta original", async () => {
  const r = resposta(parcial); sim.cnpj.mockResolvedValue(r);
  sim.cep.mockResolvedValueOnce({ erro: "Indisponível" }).mockResolvedValueOnce({ endereco: { ...postal, uf: "RJ" } });
  expect(await consultarCnpjComCep("11222333000181")).toBe(r);
  expect(await consultarCnpjComCep("11222333000181")).toBe(r);
});
