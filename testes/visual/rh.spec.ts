import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { auditarInterface } from "../../scripts/auditar-interface.mjs";

// Contratos das telas do RH na prévia isolada: dados fictícios, ações e rede simuladas.
async function abrir(page: Page, info: TestInfo, consulta: string) {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === "http://127.0.0.1:4466" ? rota.continue() : rota.abort());
  await page.goto(`/rh.html?${consulta}&tema=${info.project.metadata.tema}`);
  await page.evaluate(() => document.fonts.ready);
}
async function conferir(page: Page, info: TestInfo, nome: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "sem rolagem horizontal da página").toBe(true);
  await page.screenshot({ path: info.outputPath(`${nome}.png`), fullPage: true });
  const auditoria = await page.evaluate(`(${auditarInterface.toString()})(document)`);
  await info.attach(`auditoria-${nome}`, { body: JSON.stringify(auditoria), contentType: "application/json" });
}

test("quadro de admissões mostra as cinco etapas, filtra e abre a nova admissão", async ({ page }, info) => {
  await abrir(page, info, "tela=quadro");
  const quadro = page.getByRole("group", { name: "Admissões por etapa" });
  await expect(quadro.getByRole("region")).toHaveCount(5);
  await expect(quadro.getByRole("region", { name: "Aguardando cadastro: 2" })).toBeVisible();
  await expect(quadro.getByRole("link", { name: /Sofia Exemplo/ })).toContainText("Sem pendências");
  await conferir(page, info, "quadro");
  await page.getByRole("searchbox", { name: "Buscar admissões" }).or(page.getByRole("textbox", { name: "Buscar admissões" })).fill("maria");
  await expect(quadro.getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Nova admissão" }).click();
  const dialogo = page.getByRole("dialog", { name: "Nova admissão" });
  await expect(dialogo.getByText("Jornada confirmada", { exact: true })).toBeVisible();
  await dialogo.getByRole("button", { name: /Salvar/ }).click();
  await expect(dialogo.getByRole("alert")).toContainText("Preencha os campos destacados");
  expect(await dialogo.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("nova-admissao.png") });
});

test("quadro vazio orienta o próximo passo", async ({ page }, info) => {
  await abrir(page, info, "tela=quadro&estado=vazio");
  await expect(page.getByText("Nenhuma admissão em andamento.")).toBeVisible();
  await conferir(page, info, "quadro-vazio");
});

test("detalhe bloqueia a conclusão com pendência e pede motivo para cancelar", async ({ page }, info) => {
  await abrir(page, info, "tela=detalhe");
  await expect(page.getByRole("heading", { level: 1, name: "Maria Exemplo" })).toBeVisible();
  await expect(page.getByText("Regulamento do setor (Cozinha) assinado")).toBeVisible();
  await expect(page.getByRole("button", { name: "Concluir admissão" })).toBeDisabled();
  await expect(page.getByText("***.***.247-**")).toBeVisible();
  await conferir(page, info, "detalhe");
  await page.getByRole("button", { name: "Cancelar admissão de Maria Exemplo" }).click();
  const dialogo = page.getByRole("dialog", { name: "Cancelar admissão" });
  await expect(dialogo.getByRole("button", { name: "Cancelar admissão" })).toBeDisabled();
  await dialogo.getByRole("textbox").fill("Candidato desistiu");
  await expect(dialogo.getByRole("button", { name: "Cancelar admissão" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("cancelar.png") });
});

test("detalhe sem pendência libera a conclusão; pendente mostra o envio pelo RH", async ({ page }, info) => {
  await abrir(page, info, "tela=detalhe&estado=pronta");
  await expect(page.getByRole("button", { name: "Concluir admissão" })).toBeEnabled();
  await expect(page.getByText("Nada pendente: a admissão pode ser concluída.")).toBeVisible();
  await abrir(page, info, "tela=detalhe&estado=pendente");
  await expect(page.getByRole("button", { name: "Reenviar link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar cadastro pelo RH" })).toBeDisabled();
  await conferir(page, info, "detalhe-pendente");
});

test("colaboradores filtra por situação e edita com dados pessoais", async ({ page }, info) => {
  await abrir(page, info, "tela=colaboradores");
  await expect(page.getByRole("row")).toHaveCount(3);
  await conferir(page, info, "colaboradores");
  await page.getByRole("button", { name: /Em desligamento/ }).click();
  await expect(page.getByRole("cell", { name: "Carla Exemplo", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Na equipe/ }).click();
  await page.getByRole("button", { name: "Editar Ana Exemplo" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar colaborador" });
  await expect(dialogo.getByRole("textbox", { name: "CPF" })).toHaveValue("529.982.247-25");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("tab", { name: "Cargos e setores" }).click();
  await expect(page.getByRole("cell", { name: "Exige assinatura" })).toBeVisible();
  await conferir(page, info, "cargos");
});

test("link do candidato tira o link da URL, valida a etapa e mostra link recusado", async ({ page }, info) => {
  await abrir(page, info, "tela=publico");
  await expect(page.getByText("Olá, Maria! Vamos completar sua admissão.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await conferir(page, info, "candidato-dados");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Tirar foto").first()).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("alert")).toContainText(/Faltam \d campos|Falta 1 campo/);
  await conferir(page, info, "candidato-documentos");
  await abrir(page, info, "tela=publico&estado=recusado");
  await expect(page.getByText("Este link não está mais válido. Peça um novo ao RH.")).toBeVisible();
});
