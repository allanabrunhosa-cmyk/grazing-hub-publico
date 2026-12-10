import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { auditarInterface } from "../../scripts/auditar-interface.mjs";

const origem = "http://127.0.0.1:4278";
const diagnosticos = new WeakMap<Page, { erros: string[]; redesExternas: string[] }>();
const motivo = "Equipamento devolvido e conferido com o fornecedor de exemplo.";

test.beforeEach(async ({ page }) => {
  const estado = { erros: [] as string[], redesExternas: [] as string[] };
  diagnosticos.set(page, estado);
  page.on("pageerror", erro => estado.erros.push(erro.message));
  await page.clock.install({ time: new Date("2026-11-04T15:00:00.000Z") });
  await page.route("**/*", rota => {
    const url = new URL(rota.request().url());
    if (url.origin === origem) return rota.continue();
    estado.redesExternas.push(url.origin);
    return rota.abort();
  });
});

test.afterEach(async ({ page }, info) => {
  const diagnostico = diagnosticos.get(page)!;
  await info.attach("isolamento-e-erros", { body: JSON.stringify(diagnostico), contentType: "application/json" });
  expect(diagnostico.erros).toEqual([]);
  expect(diagnostico.redesExternas).toEqual([]);
});

async function abrir(page: Page, info: TestInfo, consulta = "") {
  const parametros = new URLSearchParams(consulta);
  if (info.project.metadata.tema === "escuro") parametros.set("escuro", "1");
  await page.goto(`/manifestacao-nf.html?${parametros}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(info.project.metadata.toque);
}

async function capturar(page: Page, info: TestInfo, nome: string) {
  const auditoria = await page.evaluate(`(${auditarInterface.toString()})(document)`);
  await info.attach(`auditoria-${nome}`, { body: JSON.stringify(auditoria), contentType: "application/json" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const dialogo of await page.getByRole("dialog").all()) {
    const geometria = await dialogo.evaluate(elemento => ({ largura: elemento.clientWidth, conteudo: elemento.scrollWidth, caixa: elemento.getBoundingClientRect().toJSON() }));
    const transbordamentos = await dialogo.evaluate(elemento => [...elemento.querySelectorAll<HTMLElement>("*")]
      .filter(filho => filho.clientWidth > 0 && filho.scrollWidth > filho.clientWidth + 2)
      .map(filho => ({ tag: filho.tagName, classes: filho.className, largura: filho.clientWidth, conteudo: filho.scrollWidth }))
      .slice(0, 15));
    await info.attach(`geometria-${nome}`, { body: JSON.stringify({ geometria, transbordamentos }), contentType: "application/json" });
    expect(geometria.conteudo).toBeLessThanOrEqual(geometria.largura);
    expect(geometria.caixa.x).toBeGreaterThanOrEqual(0);
    expect(geometria.caixa.right).toBeLessThanOrEqual(Number(info.project.metadata.largura));
  }
  for (const painel of await page.locator('section[aria-label="Outras operações da nota"]').all()) {
    const limites = await painel.evaluate(elemento => {
      const caixa = elemento.getBoundingClientRect();
      return {
        esquerda: caixa.left, direita: caixa.right,
        botoes: [...elemento.querySelectorAll("button")].filter(botao => botao.getClientRects().length > 0).map(botao => {
          const posicao = botao.getBoundingClientRect();
          return { nome: botao.textContent?.trim(), esquerda: posicao.left, direita: posicao.right };
        }),
      };
    });
    await info.attach(`limites-acoes-${nome}`, { body: JSON.stringify(limites), contentType: "application/json" });
    for (const botao of limites.botoes) {
      expect(botao.esquerda, `${botao.nome} saiu pela esquerda do painel`).toBeGreaterThanOrEqual(limites.esquerda - 1);
      expect(botao.direita, `${botao.nome} saiu pela direita do painel`).toBeLessThanOrEqual(limites.direita + 1);
    }
  }
  await page.screenshot({ path: info.outputPath(`${nome}.png`), fullPage: true, animations: "disabled" });
}

async function abrirNfe(page: Page, fornecedor: string) {
  await page.getByRole("row").filter({ hasText: fornecedor }).getByRole("button", { name: "Ver nota", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Nota fiscal", exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Tratamento da nota", exact: true }).waitFor();
}

async function escolherOutrasOperacoes(page: Page) {
  const tratamento = page.getByRole("combobox", { name: "Tratamento da nota", exact: true });
  await tratamento.click();
  await page.getByRole("option", { name: "Outras operações", exact: true }).click();
  await expect(page.getByText("Parcelas (duplicatas)", { exact: true })).toHaveCount(0);
}

test("desconto começa sem seleção e exige escolha para aceitar, inclusive após reabrir", async ({ page }, info) => {
  await abrir(page, info, "desconto=1");
  await abrirNfe(page, "Fornecedor fictício com desconto");
  const grupo = page.getByRole("group", { name: "Distribuição do desconto", exact: true });
  for (const botao of await grupo.getByRole("button").all()) await expect(botao).toHaveAttribute("aria-pressed", "false");
  await grupo.getByRole("button", { name: "Proporcional", exact: true }).click();
  await page.getByRole("button", { name: "Fechar nota", exact: true }).click();
  await page.getByRole("button", { name: "Sair sem salvar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await abrirNfe(page, "Fornecedor fictício com desconto");
  for (const botao of await grupo.getByRole("button").all()) await expect(botao).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("Data de recebimento dos produtos", { exact: true }).fill("2026-11-03");
  await page.getByRole("button", { name: "Aceitar nota", exact: true }).click();
  const confirmar = page.getByRole("button", { name: "Confirmar aceite", exact: true });
  await expect(confirmar).toBeDisabled();
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await grupo.scrollIntoViewIfNeeded();
  await capturar(page, info, "desconto-sem-escolha");
  const conforme = grupo.getByRole("button", { name: "Conforme a nota", exact: true });
  await conforme.focus(); await conforme.press("Enter");
  await expect(conforme).toHaveAttribute("aria-pressed", "true");
  await expect(confirmar).toBeEnabled();
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await capturar(page, info, "desconto-escolhido");
  await confirmar.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => JSON.parse(await page.getByTestId("chamadas-simuladas").textContent() ?? "[]")).toEqual([
    { acao: "ACEITAR_NFE", entrada: expect.objectContaining({ distribuicaoDesconto: { modo: "NOTA", itens: [{ numeroItem: 1, desconto: 10 }] }, itens: [expect.objectContaining({ valorTotal: 90 })] }) },
  ]);
});

test("devolução realizada e nota ignorada saem das pendências sem perder histórico", async ({ page }, info) => {
  await abrir(page, info, "vazio=1");
  await capturar(page, info, "nfe-vazio");
  await abrir(page, info);
  await expect(page.getByRole("button", { name: "Pendentes (2)", exact: true })).toBeVisible();
  await abrirNfe(page, "Fornecedor fictício de equipamento");
  await escolherOutrasOperacoes(page);
  await page.getByRole("button", { name: "Registrar devolução/retorno", exact: true }).click();
  const data = page.getByLabel("Data da devolução", { exact: true });
  const confirmar = page.getByRole("button", { name: "Confirmar devolução/retorno", exact: true });
  await confirmar.click();
  await expect(page.getByRole("alert")).toHaveText(/motivo de 15 a 500 caracteres/);
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await data.fill("2026-11-05");
  await page.getByLabel("Motivo do tratamento (15 a 500 caracteres)", { exact: true }).fill(motivo);
  await confirmar.click();
  await expect(page.getByRole("alert")).toHaveText(/data de devolução não pode ser futura/);
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await capturar(page, info, "devolucao-data-invalida");
  await data.fill("2026-11-03");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await data.press("Tab");
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await expect(confirmar).toBeEnabled();
  await capturar(page, info, "devolucao-realizada");
  await confirmar.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pendentes (1)", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Devoluções/retornos (2)", exact: true })).toBeVisible();

  await abrirNfe(page, "Fornecedor fictício de material de consumo");
  await escolherOutrasOperacoes(page);
  await page.getByRole("button", { name: "Ignorar nota", exact: true }).click();
  await page.getByLabel("Motivo do tratamento (15 a 500 caracteres)", { exact: true }).fill("Documento fora do controle de compras desta loja de exemplo.");
  await capturar(page, info, "ignorar-nota");
  await page.getByRole("button", { name: "Confirmar nota ignorada", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pendentes (0)", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ignoradas (2)", exact: true }).click();
  await capturar(page, info, "historico-notas-ignoradas");
  await page.getByRole("row").filter({ hasText: "Documento ignorado de exemplo" }).getByRole("button", { name: "Ver nota", exact: true }).click();
  await page.getByRole("button", { name: "Reabrir controle da nota", exact: true }).click();
  await page.getByLabel("Motivo do tratamento (15 a 500 caracteres)", { exact: true }).fill("Reabrir para conferir novamente o documento de exemplo.");
  await page.getByRole("button", { name: "Confirmar reabertura", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pendentes (1)", exact: true })).toBeVisible();
});

test("uso e consumo exige recebimento e preserva a data quando o aceite falha", async ({ page }, info) => {
  await abrir(page, info, "erro=1");
  await abrirNfe(page, "Fornecedor fictício de material de consumo");
  const data = page.getByLabel("Data de recebimento dos produtos", { exact: true });
  await expect(data).toHaveValue("");
  await expect(page.getByRole("combobox", { name: "Local de estoque", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Aceitar nota", exact: true }).click();
  const confirmar = page.getByRole("button", { name: "Confirmar aceite", exact: true });
  await expect(confirmar).toBeDisabled();
  await data.fill("2026-11-05");
  await expect(confirmar).toBeDisabled();
  await data.fill("2026-11-03");
  await data.press("Tab");
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await expect(confirmar).toBeEnabled();
  await data.scrollIntoViewIfNeeded();
  await capturar(page, info, "uso-consumo-recebimento");
  await confirmar.click();
  await expect(page.getByText("Falha simulada. Os dados permanecem no formulário.", { exact: true })).toBeVisible();
  await expect(data).toHaveValue("2026-11-03");
  await capturar(page, info, "uso-consumo-erro");
});

test("nota mista sugere o efeito pelo CFOP e aceita compra, bonificação e remessa no mesmo documento", async ({ page }, info) => {
  await abrir(page, info, "mista=1");
  await expect(page.getByRole("columnheader", { name: "Natureza", exact: true })).toBeVisible({ visible: Number(info.project.metadata.largura) >= 1024 });
  await capturar(page, info, "lista-natureza");
  await abrirNfe(page, "Fornecedor fictício com bonificação");
  const efeito = (produto: string) => page.getByRole("group", { name: `Efeito de ${produto}`, exact: true });
  const pressionado = (produto: string, botao: string) => efeito(produto).getByRole("button", { name: botao, exact: true });
  await expect(pressionado("Queijo comprado de exemplo", "Estoque")).toHaveAttribute("aria-pressed", "true");
  await expect(pressionado("Queijo bonificado de exemplo", "Sem cobrança")).toHaveAttribute("aria-pressed", "true");
  await expect(pressionado("Peça em garantia de exemplo", "Sem efeito")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Sugestão pelo CFOP 5910: sem cobrança. Confira antes de aceitar.", { exact: true })).toBeVisible();
  await expect(page.getByText("Sugestão pelo CFOP 5949: sem efeito. Confira antes de aceitar.", { exact: true })).toBeVisible();
  // A escolha é de quem aceita: a peça em garantia pode virar entrada e voltar a ficar sem efeito.
  const semEfeito = pressionado("Peça em garantia de exemplo", "Sem efeito");
  await pressionado("Peça em garantia de exemplo", "Estoque").click();
  await expect(semEfeito).toHaveAttribute("aria-pressed", "false");
  await semEfeito.focus(); await semEfeito.press("Enter");
  await expect(semEfeito).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Data de entrada no estoque", { exact: true }).fill("2026-11-03");
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await page.getByRole("button", { name: "Aceitar nota", exact: true }).click();
  const confirmar = page.getByRole("button", { name: "Confirmar aceite", exact: true });
  await expect(confirmar).toBeEnabled();
  await efeito("Queijo bonificado de exemplo").scrollIntoViewIfNeeded();
  await capturar(page, info, "efeito-por-item");
  await efeito("Peça em garantia de exemplo").scrollIntoViewIfNeeded();
  await capturar(page, info, "efeito-sem-efeito");
  await confirmar.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => JSON.parse(await page.getByTestId("chamadas-simuladas").textContent() ?? "[]")).toEqual([
    { acao: "ACEITAR_NFE", entrada: expect.objectContaining({ itens: [
      expect.objectContaining({ notaFiscalItemId: "item-mista-1", acao: "CONCILIAR", destino: "ESTOQUE", valorTotal: 100 }),
      expect.objectContaining({ notaFiscalItemId: "item-mista-2", acao: "CONCILIAR", destino: "ESTOQUE", semCobranca: true }),
      { notaFiscalItemId: "item-mista-3", acao: "IGNORAR" },
    ], duplicatas: [expect.objectContaining({ valor: 100 })] }) },
  ]);
});

async function escolherDestinoNfse(page: Page, destino: "Gerar despesa" | "Somente registro fiscal") {
  const seletor = page.getByRole("combobox", { name: "Destino financeiro", exact: true });
  await seletor.click();
  await page.getByRole("option", { name: destino, exact: true }).click();
  await expect(seletor.locator('[data-slot="select-value"]')).toHaveText(destino);
}

test("NFS-e informa vencimento no aceite e bloqueia envio duplicado durante a gravação", async ({ page }, info) => {
  await abrir(page, info, "tipo=nfse&erro=1");
  await page.getByRole("button", { name: "Ver nota", exact: true }).click();
  const aceitar = page.getByRole("button", { name: "Aceitar", exact: true });
  await aceitar.click();
  const confirmacao = page.getByRole("dialog", { name: "Aceitar NFS-e?", exact: true });
  await expect(confirmacao).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmacao).toBeHidden();
  await expect(aceitar).toBeFocused();
  await aceitar.click();
  await escolherDestinoNfse(page, "Gerar despesa");
  const vencimento = page.getByLabel("Vencimento do pagamento (opcional)", { exact: true });
  await vencimento.fill("2026-11-20");
  await vencimento.press("Tab");
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await capturar(page, info, "nfse-vencimento");
  await page.getByRole("button", { name: "Confirmar aceite", exact: true }).click();
  await expect(page.getByText("Falha simulada. Os dados permanecem no formulário.", { exact: true })).toBeVisible();
  await expect(vencimento).toHaveValue("2026-11-20");
  await capturar(page, info, "nfse-erro");

  await abrir(page, info, "tipo=nfse&pendente=1");
  await page.getByRole("button", { name: "Ver nota", exact: true }).click();
  await page.getByRole("button", { name: "Aceitar", exact: true }).click();
  await escolherDestinoNfse(page, "Gerar despesa");
  await page.getByLabel("Vencimento do pagamento (opcional)", { exact: true }).fill("2026-11-20");
  const confirmar = page.getByRole("button", { name: "Confirmar aceite", exact: true });
  await confirmar.click();
  await expect(confirmar).toBeDisabled();
  await expect(page.getByLabel("Vencimento do pagamento (opcional)", { exact: true })).toBeDisabled();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const chamadas = JSON.parse(await page.getByTestId("chamadas-simuladas").textContent() ?? "[]");
  expect(chamadas).toHaveLength(1);
  expect(chamadas[0].entrada).toMatchObject({ destinoFinanceiro: "FINANCEIRO", dataVencimento: "2026-11-20" });
  await capturar(page, info, "nfse-pendente");
});


test("NFS-e permite registro só fiscal e muda o destino sem lançar despesa", async ({ page }, info) => {
  await abrir(page, info, "tipo=nfse");
  await page.getByRole("button", { name: "Ver nota", exact: true }).click();
  await page.getByRole("button", { name: "Aceitar", exact: true }).click();
  const aceite = page.getByRole("dialog", { name: "Aceitar NFS-e?", exact: true });
  const confirmar = aceite.getByRole("button", { name: "Confirmar aceite", exact: true });
  await expect(confirmar).toBeDisabled();
  await escolherDestinoNfse(page, "Somente registro fiscal");
  await expect(aceite.getByLabel("Vencimento do pagamento (opcional)", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("chamadas-simuladas")).toHaveText("[]");
  await capturar(page, info, "nfse-aceite-somente-fiscal");
  await confirmar.click();
  await expect(aceite).toBeHidden();

  const detalhe = page.getByRole("dialog", { name: "Ver nota", exact: true });
  await expect(detalhe.getByText("Somente registro fiscal", { exact: true })).toBeVisible();
  await expect(detalhe.getByRole("button", { name: "Lançar despesa", exact: true })).toHaveCount(0);
  const trocarDestino = detalhe.getByRole("button", { name: "Alterar destino financeiro", exact: true });
  await expect(page.getByText("NFS-e registrada para fins fiscais.", { exact: true })).toBeVisible();
  await page.clock.fastForward(6_000);
  await trocarDestino.scrollIntoViewIfNeeded();
  await capturar(page, info, "nfse-somente-fiscal-aceita");
  await trocarDestino.click();
  const alteracao = page.getByRole("dialog", { name: "Alterar destino financeiro?", exact: true });
  await expect(alteracao).toBeVisible();
  await escolherDestinoNfse(page, "Gerar despesa");
  await capturar(page, info, "nfse-alterar-destino-financeiro");
  await alteracao.getByRole("button", { name: "Confirmar alteração", exact: true }).click();
  await expect(alteracao).toBeHidden();
  await expect(detalhe.getByRole("button", { name: "Lançar despesa", exact: true })).toBeVisible();
  expect(JSON.parse(await page.getByTestId("chamadas-simuladas").textContent() ?? "[]")).toEqual([
    { acao: "SITUACAO_NFSE", entrada: { nfseId: "nfse-pendente", decisao: "ACEITAR", destinoFinanceiro: "SOMENTE_FISCAL" } },
    { acao: "SITUACAO_NFSE", entrada: { nfseId: "nfse-pendente", decisao: "ALTERAR_DESTINO_FINANCEIRO", destinoFinanceiroAnterior: "SOMENTE_FISCAL", destinoFinanceiro: "FINANCEIRO" } },
  ]);
});
