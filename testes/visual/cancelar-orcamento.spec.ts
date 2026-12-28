import { expect, test, type Page } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const raiz = resolve(__dirname, "../..");
const evidencia = resolve(raiz, ".tmp/cancelar-orcamento/visual");
const origem = "http://127.0.0.1:4245";

async function abrir(page: Page, tema: string) {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/gestor.html?orcamento&orcamentos=1&modo=lista${tema === "escuro" ? "&escuro" : ""}`);
  const mais = page.getByRole("button", { name: /^Mais ações do pedido #/ }).first();
  await mais.click();
}
async function auditar(page: Page) {
  const fonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  return page.evaluate(f => (0, eval)(`(${f})(document)`), fonte);
}

test("cancela o orçamento pelo menu com motivo e mostra o resultado", async ({ page }, info) => {
  const { largura, tema } = info.project.metadata as { largura: number; tema: string };
  await mkdir(evidencia, { recursive: true });
  await abrir(page, tema);
  const item = page.getByRole("menuitem", { name: "Cancelar orçamento", exact: true });
  await expect(item).toBeVisible();
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-1-menu.png`) });
  await item.click();

  const dialogo = page.getByRole("dialog", { name: "Cancelar orçamento", exact: true });
  await expect(dialogo).toBeVisible();
  const confirmar = dialogo.getByRole("button", { name: "Confirmar cancelamento", exact: true });
  await expect(confirmar).toBeDisabled();
  const caixa = await dialogo.boundingBox();
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(largura);
  expect(await dialogo.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await dialogo.getByRole("textbox", { name: "Motivo do cancelamento" }).fill("Cliente desistiu do evento");
  await expect(confirmar).toBeEnabled();
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-2-dialogo.png`) });
  const auditoriaDialogo = await auditar(page);

  // Fechar o diálogo devolve ao orçamento, com o mesmo botão no rodapé.
  await dialogo.getByRole("textbox", { name: "Motivo do cancelamento" }).fill("");
  await page.keyboard.press("Escape");
  const descartar = page.getByRole("button", { name: "Sair sem salvar", exact: true });
  if (await descartar.count()) await descartar.first().click();
  await expect(dialogo).toHaveCount(0);
  const botao = page.getByRole("button", { name: "Cancelar orçamento", exact: true });
  await botao.scrollIntoViewIfNeeded();
  const medida = await botao.boundingBox();
  expect(medida!.x).toBeGreaterThanOrEqual(0);
  expect(medida!.x + medida!.width).toBeLessThanOrEqual(largura);
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-3-rodape.png`) });
  const auditoriaEditor = await auditar(page);

  await botao.click();
  await dialogo.getByRole("textbox", { name: "Motivo do cancelamento" }).fill("Cliente desistiu do evento");
  await confirmar.click();
  await expect(page.getByText("Orçamento cancelado. Ele fica em Declinados, com o histórico preservado.")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Cancelar orçamento", exact: true })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Orçamento cancelado." })).toBeFocused();
  await expect(page.getByRole("button", { name: "Salvar orçamento", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirmar pedido", exact: true })).toHaveCount(0);
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-4-cancelado.png`) });
  await writeFile(resolve(evidencia, `${info.project.name}.json`), JSON.stringify({ largura, tema, sintetico: true, auditoriaDialogo, auditoriaEditor }, null, 2));
  expect(auditoriaDialogo.problemas).toEqual([]);
  expect(auditoriaEditor.problemas).toEqual([]);
});
