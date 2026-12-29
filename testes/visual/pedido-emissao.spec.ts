import { expect, test } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const raiz = resolve(__dirname, "../..");
const evidencia = resolve(raiz, ".tmp/fiscal-site-retentativa-20261021/visual");
const porta = Number(process.env.FISCAL_PEDIDO_VISUAL_PORT ?? "4258");
if (![4258, 4458].includes(porta)) throw new Error("Porta da prévia sintética fora do contrato local.");
const origem = `http://127.0.0.1:${porta}`;

test("emissão direta mantém modelo, alinhamento, teclado e resultado no próprio pedido", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?tema=${info.project.metadata.tema}`);
  const seletor = page.getByRole("combobox", { name: "Modelo da nota", exact: true });
  const botao = page.getByRole("button", { name: "Emitir NFC-e", exact: true });
  await expect(seletor).toContainText("NFC-e (65)"); await seletor.scrollIntoViewIfNeeded();
  const campo = await seletor.boundingBox(), acao = await botao.boundingBox();
  expect(Math.abs(campo!.y - acao!.y)).toBeLessThanOrEqual(1);
  expect(campo!.x + campo!.width).toBeLessThan(acao!.x);
  expect(acao!.x + acao!.width).toBeLessThanOrEqual(Number(info.project.metadata.largura));
  await mkdir(evidencia, { recursive: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-detalhe.png`), fullPage: true });
  await seletor.press("Enter"); await page.getByRole("option", { name: "NF-e (55)", exact: true }).click();
  await expect(seletor).toContainText("NF-e (55)");
  await page.getByRole("button", { name: "Emitir NF-e", exact: true }).click();
  await expect(page.getByText("Nota fiscal emitida com sucesso.", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Emitir nota fiscal", exact: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Emitir NFC?-e$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Abrir PDF", exact: true })).toBeVisible();
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-emitida.png`), fullPage: true });
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  const auditoria = await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte);
  expect(auditoria.problemas).toEqual([]);
  await writeFile(resolve(evidencia, `${info.project.name}.json`), JSON.stringify({ largura: info.project.metadata.largura, tema: info.project.metadata.tema, sintetico: true, auditoria }, null, 2));
});

test("pedido sem valor mostra o motivo do bloqueio no lugar de Emitir", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=cortesia&tema=${info.project.metadata.tema}`);
  const fiscal = page.getByRole("region", { name: "Nota fiscal", exact: true });
  const aviso = fiscal.getByRole("note", { name: "Emissão bloqueada: pedido sem valor", exact: true });
  await expect(aviso).toContainText("Não é possível gerar nota fiscal de venda sem valor");
  await expect(fiscal.getByRole("button", { name: /^Emitir/ })).toHaveCount(0);
  await aviso.scrollIntoViewIfNeeded();
  expect(await aviso.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await mkdir(evidencia, { recursive: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-cortesia.png`) });
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  const auditoria = await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte); expect(auditoria.problemas).toEqual([]);
});

test("CPF de quem recebeu é pedido na própria emissão, alinhado aos campos e conferido antes do envio", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=recebedor&tema=${info.project.metadata.tema}`);
  const fiscal = page.getByRole("region", { name: "Nota fiscal", exact: true }), modelo = fiscal.getByRole("combobox", { name: "Modelo da nota", exact: true });
  const cpf = fiscal.getByRole("textbox", { name: "CPF de quem recebeu em São Paulo", exact: true }), emitir = fiscal.getByRole("button", { name: "Emitir NF-e", exact: true });
  await modelo.press("Enter"); await page.getByRole("option", { name: "NF-e (55)", exact: true }).click();
  await expect(cpf).toHaveCount(0); await emitir.click();
  await expect(cpf).toBeEnabled(); await expect(fiscal.getByRole("link", { name: "Corrigir informação", exact: true })).toHaveCount(0);
  const [a, b, botao] = [await modelo.boundingBox(), await cpf.boundingBox(), await emitir.boundingBox()];
  expect(Math.abs(a!.x - b!.x)).toBeLessThanOrEqual(1); expect(Math.abs(a!.height - b!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(b!.x + b!.width - botao!.x - botao!.width)).toBeLessThanOrEqual(1);
  await mkdir(evidencia, { recursive: true }); await fiscal.scrollIntoViewIfNeeded();
  await fiscal.screenshot({ path: resolve(evidencia, `${info.project.name}-cpf-pedido.png`) });
  await cpf.pressSequentially("52998224726"); await expect(cpf).toHaveValue("529.982.247-26"); await emitir.click();
  await expect(fiscal.getByText("CPF inválido. Confira os 11 números.", { exact: true })).toBeVisible(); await expect(cpf).toBeFocused();
  await fiscal.screenshot({ path: resolve(evidencia, `${info.project.name}-cpf-invalido.png`) });
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  const auditoria = await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte); expect(auditoria.problemas).toEqual([]);
  await cpf.press("Control+A"); await cpf.press("Delete"); await cpf.pressSequentially("52998224725"); await emitir.click();
  await expect(fiscal.getByText("Nota fiscal emitida com sucesso.", { exact: true })).toBeVisible(); await expect(cpf).toHaveCount(0);
});

test("pendência fiscal é clara e cartão não exige conferência de quitação", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=erro&tema=${info.project.metadata.tema}`);
  await page.getByRole("button", { name: "Emitir NFC-e", exact: true }).click();
  const fiscal = page.getByRole("region", { name: "Nota fiscal", exact: true });
  await expect(fiscal.getByRole("alert")).toContainText("Item 1 — Caixa Grazing média: falta preencher NCM (8 dígitos) e Origem ICMS");
  await expect(fiscal.getByRole("button", { name: "Emitir NFC-e", exact: true })).toBeEnabled();
  await fiscal.getByRole("button", { name: "Emitir NFC-e", exact: true }).click();
  await expect(fiscal.getByRole("alert")).toContainText("Item 1 — Caixa Grazing média: falta preencher NCM (8 dígitos) e Origem ICMS");
  await expect(fiscal.getByRole("button", { name: "Emitir NFC-e", exact: true })).toBeEnabled();
  await expect(fiscal.getByRole("link", { name: "Corrigir informação", exact: true })).toHaveAttribute("href", "/financeiro/fiscal/cobertura");
  await expect(page.getByRole("dialog", { name: "Emitir nota fiscal", exact: true })).toHaveCount(0);
  await fiscal.scrollIntoViewIfNeeded(); await page.screenshot({ path: resolve(evidencia, `${info.project.name}-erro.png`) });
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  const auditoria = await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte); expect(auditoria.problemas).toEqual([]);
  await page.goto(`/pedido-detalhe.html?fiscal=cartao&tema=${info.project.metadata.tema}`);
  await page.getByRole("button", { name: "Emitir NFC-e", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Integração do pagamento com cartão", exact: true })).toHaveCount(0);
  await expect(page.getByText("Nota fiscal emitida com sucesso.", { exact: true })).toBeVisible();
});

test("nota autorizada apresenta ações e erro de cancelamento sem oferecer nova emissão", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=autorizada&tema=${info.project.metadata.tema}`);

  await expect(page.getByText("Nota fiscal emitida com sucesso.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Emitir NFC?-e$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Abrir PDF", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Baixar XML", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pagamento", exact: true }).getByRole("button")).toHaveCount(0);
  const acoes = page.getByRole("group", { name: "Ações da nota fiscal", exact: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-autorizada-topo.png`) });
  await acoes.scrollIntoViewIfNeeded();
  for (const nome of ["Baixar XML", "Abrir PDF", "Cancelar NF", "Consultar resultado"]) {
    await expect(acoes.getByRole(nome === "Baixar XML" || nome === "Abrir PDF" ? "link" : "button", { name: nome, exact: true }).locator('svg[aria-hidden="true"]')).toHaveCount(1);
  }
  const cores = await acoes.locator('a, button').evaluateAll(elementos => elementos.map(e => getComputedStyle(e).backgroundColor));
  expect(new Set(cores).size).toBe(4);
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  const auditoria = await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte);
  expect(auditoria.problemas).toEqual([]);
  await expect(page.getByText("Histórico fiscal", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Documentos de revisões anteriores", { exact: true })).toHaveCount(0);
  await mkdir(evidencia, { recursive: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-autorizada.png`), fullPage: true });
  await page.getByRole("button", { name: "Cancelar NF", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Cancelar nota fiscal", exact: true });
  await dialogo.getByRole("textbox", { name: "Justificativa do cancelamento" }).fill("Pedido sintético duplicado pelo cliente.");
  await dialogo.getByRole("button", { name: "Confirmar cancelamento da NF" }).click();
  await expect(dialogo.getByRole("alert")).toContainText("prazo legal encerrado");
  await expect(dialogo.getByRole("button", { name: "Confirmar cancelamento da NF" })).toBeDisabled();
  const caixa = await dialogo.boundingBox();
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(Number(info.project.metadata.largura) + 1);
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-cancelamento.png`) });
});


test("nota com cancelamento pendente mantém alerta e documentos sem repetir a solicitação", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=pendente&tema=${info.project.metadata.tema}`);
  const fiscal = page.getByRole("region", { name: "Nota fiscal", exact: true });
  await fiscal.scrollIntoViewIfNeeded();
  await expect(fiscal.getByRole("alert")).toContainText("código 155");
  await expect(fiscal.getByRole("button", { name: "Cancelar NF", exact: true })).toHaveCount(0);
  await expect(fiscal.getByRole("link", { name: "Baixar XML", exact: true })).toBeVisible();
  await expect(fiscal.getByRole("link", { name: "Abrir PDF", exact: true })).toBeVisible();
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  const auditoria = await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte);
  expect(auditoria.problemas).toEqual([]);
  await mkdir(evidencia, { recursive: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-pendente.png`) });
});

test("incerteza preserva modelo/botão e rejeição consultada permite nova tentativa", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=incerta&tema=${info.project.metadata.tema}`);
  const fiscal = page.getByRole("region", { name: "Nota fiscal", exact: true });
  const seletor = fiscal.getByRole("combobox", { name: "Modelo da nota", exact: true });
  await seletor.scrollIntoViewIfNeeded();
  await expect(fiscal.getByRole("button", { name: "Emitir NFC-e", exact: true })).toBeEnabled();
  await seletor.press("Enter"); await page.getByRole("option", { name: "NF-e (55)", exact: true }).click();
  await expect(fiscal.getByRole("button", { name: "Emitir NF-e", exact: true })).toBeEnabled();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await mkdir(evidencia, { recursive: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-incerta.png`), fullPage: true });
  await fiscal.getByRole("button", { name: "Consultar resultado", exact: true }).click();
  await expect(fiscal.getByRole("alert")).toContainText("xProd");
  await expect(fiscal.getByRole("button", { name: "Emitir NF-e", exact: true })).toBeEnabled();
  const auditorFonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  expect((await page.evaluate(fonte => (0, eval)(`(${fonte})(document)`), auditorFonte)).problemas).toEqual([]);
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-rejeitada.png`), fullPage: true });
  await fiscal.getByRole("button", { name: "Emitir NF-e", exact: true }).click();
  await expect(page.getByText("Nota fiscal emitida com sucesso.", { exact: true })).toBeVisible();
});

test("CSOSN aponta item e campo, mantém tentativa e permite selecionar NFC-e", async ({ page }, info) => {
  await page.route("**/*", rota => new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort());
  await page.goto(`/pedido-detalhe.html?fiscal=csosn&tema=${info.project.metadata.tema}`);
  const fiscal = page.getByRole("region", { name: "Nota fiscal", exact: true });
  const seletor = fiscal.getByRole("combobox", { name: "Modelo da nota", exact: true });
  await seletor.press("Enter"); await page.getByRole("option", { name: "NF-e (55)", exact: true }).click();
  await fiscal.getByRole("button", { name: "Emitir NF-e", exact: true }).click();
  await expect(fiscal.getByRole("alert")).toContainText("Item fiscal 3 — Caixa Grazing média / produto de exemplo: CSOSN 900");
  await expect(fiscal.getByRole("alert")).toContainText("SEFAZ 600");
  await expect(fiscal.getByRole("button", { name: "Emitir NF-e", exact: true })).toBeEnabled();
  await fiscal.scrollIntoViewIfNeeded(); await mkdir(evidencia, { recursive: true });
  await page.screenshot({ path: resolve(evidencia, `${info.project.name}-csosn.png`), fullPage: true });
  const fonte = (await readFile(resolve(raiz, "scripts/auditar-interface.mjs"), "utf8")).replace(/^[\s\S]*?(export function auditarInterface)/, "function auditarInterface");
  expect((await page.evaluate(f => (0, eval)(`(${f})(document)`), fonte)).problemas).toEqual([]);
  await seletor.press("Enter"); await page.getByRole("option", { name: "NFC-e (65)", exact: true }).click();
  await fiscal.getByRole("button", { name: "Emitir NFC-e", exact: true }).click();
  await expect(page.getByText("Nota fiscal emitida com sucesso.", { exact: true })).toBeVisible();
});
