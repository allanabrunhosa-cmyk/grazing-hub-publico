// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CampoNumeroCanal } from "@/components/campo-numero-canal";

afterEach(cleanup);
function Tela({ canal }: { canal: string }) { const [valor, setValor] = useState(""); return <CampoNumeroCanal canal={canal} valor={valor} alterar={setValor} />; }
const campo = () => screen.getByRole("textbox", { name: "Número do pedido" }) as HTMLInputElement;

it.each([["Site", "1a2345678", "12345"], ["iFood", "98765", "9876"], ["Giuliana Flores", "1b2c345", "B234"]])("restringe a digitação em %s", async (canal, digitado, esperado) => {
  render(<Tela canal={canal} />);
  await userEvent.type(campo(), digitado);
  expect(campo().value).toBe(esperado); expect(campo().validity.valid).toBe(true);
});
it("informa o formato e acusa preenchimento incompleto", async () => {
  render(<Tela canal="GFL" />);
  expect(screen.getByText("GFL: 1 letra e 3 dígitos.")).toBeTruthy();
  await userEvent.type(campo(), "a1"); expect(campo().checkValidity()).toBe(false);
});
it("não aparece para canal sem numeração própria", () => {
  render(<Tela canal="Parceiro" />); expect(screen.queryByRole("textbox")).toBeNull();
});
