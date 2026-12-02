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

test("escala mostra a grade por setor, ajusta um dia com motivo e confere a prévia antes de gerar", async ({ page }, info) => {
  await abrir(page, info, "tela=escalas");
  const grade = page.getByRole("table", { name: "Escala de dezembro de 2026" });
  await expect(grade.getByRole("row")).toHaveCount(8);
  await expect(grade.getByRole("button", { name: /Ana Exemplo, 10\/12\/2026: Folga, ajuste manual/ })).toBeVisible();
  await expect(page.getByText("Sem regra de escala: Davi Exemplo.", { exact: false })).toBeVisible();
  await conferir(page, info, "escalas");
  await grade.getByRole("button", { name: /Ana Exemplo, 03\/12\/2026: Trabalho/ }).click();
  const ajuste = page.getByRole("dialog", { name: "Ajustar dia" });
  await ajuste.getByRole("button", { name: /Salvar/ }).click();
  await expect(ajuste.getByRole("alert")).toContainText("Preencha os campos destacados");
  expect(await ajuste.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Regra de escala de Carla Exemplo" }).click();
  await expect(page.getByRole("dialog", { name: "Regra de escala" }).getByRole("textbox", { name: "Acordo ou convenção que autoriza" })).toHaveValue("Acordo coletivo fictício 2026");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Gerar mês" }).click();
  const geracao = page.getByRole("dialog", { name: "Gerar escala de dezembro de 2026" });
  await expect(geracao.getByText("Sem regra, ficam de fora: Davi Exemplo.")).toBeVisible();
  await expect(geracao.getByRole("button", { name: "Gerar escala" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("gerar-escala.png") });
});

test("escala sem geração avisa e, sem permissão de editar, não oferece ações", async ({ page }, info) => {
  await abrir(page, info, "tela=escalas&estado=vazio");
  await expect(page.getByText(/ainda não foi gerada/)).toBeVisible();
  await conferir(page, info, "escalas-vazia");
  await abrir(page, info, "tela=escalas&estado=leitura");
  await expect(page.getByRole("button", { name: "Gerar mês" })).toHaveCount(0);
  await expect(page.getByRole("table").getByRole("button")).toHaveCount(0);
});

test("folgas decide pedido com confirmação, exige motivo na recusa e mostra as abas", async ({ page }, info) => {
  await abrir(page, info, "tela=folgas");
  await expect(page.getByRole("tab", { name: "Pedidos (1)" })).toBeVisible();
  await conferir(page, info, "folgas-pedidos");
  await page.getByRole("button", { name: "Recusar" }).click();
  const recusa = page.getByRole("dialog", { name: "Recusar folga" });
  await expect(recusa.getByRole("button", { name: "Recusar folga" })).toBeDisabled();
  await recusa.getByRole("textbox").fill("Equipe completa no evento");
  await expect(recusa.getByRole("button", { name: "Recusar folga" })).toBeEnabled();
  await recusa.getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Aprovar" }).click();
  await expect(page.getByRole("dialog", { name: "Aprovar folga" })).toContainText("7 h 20 min");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Novo pedido" }).click();
  const novo = page.getByRole("dialog", { name: "Novo pedido de folga" });
  await expect(novo.getByText("Saldo atual do banco de horas: 8 h 30 min.", { exact: false })).toBeVisible();
  expect(await novo.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  for (const [aba, texto, nome] of [["Férias e afastamentos", "Primeiro período", "folgas-ausencias"], ["Banco de horas", "Horas extras do evento de novembro", "folgas-banco"], ["Créditos de feriado (1)", "A conferir", "folgas-creditos"], ["Feriados", "Confraternização Universal", "folgas-feriados"]]) {
    await page.getByRole("tab", { name: aba }).click();
    await expect(page.getByText(texto).first()).toBeVisible();
    await conferir(page, info, nome);
  }
});

test("folgas sem dados orienta cada aba", async ({ page }, info) => {
  await abrir(page, info, "tela=folgas&estado=vazio");
  await expect(page.getByText("Nenhum pedido de folga nos últimos 90 dias.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo pedido" })).toBeDisabled();
  await conferir(page, info, "folgas-vazio");
});

test("quadro de desligamentos mostra etapas e prazo, e a abertura explica o corte de acesso", async ({ page }, info) => {
  await abrir(page, info, "tela=desligamentos");
  const quadro = page.getByRole("group", { name: "Desligamentos por etapa" });
  await expect(quadro.getByRole("region")).toHaveCount(5);
  await expect(quadro.getByRole("link", { name: /Bruno Teste/ })).toContainText("Prazo vencido em 01/12/2026");
  await expect(quadro.getByRole("link", { name: /Carla Exemplo/ })).toContainText("faltam 2 dias");
  await expect(page.getByText("1 processo cancelado não aparece no quadro.")).toBeVisible();
  await conferir(page, info, "desligamentos");
  await page.getByRole("button", { name: "Novo desligamento" }).click();
  const dialogo = page.getByRole("dialog", { name: "Novo desligamento" });
  await expect(dialogo.getByText(/ela é desativada ao salvar/)).toBeVisible();
  await dialogo.getByRole("checkbox").check();
  await expect(dialogo.getByRole("textbox", { name: "Motivo da exceção" })).toBeVisible();
  expect(await dialogo.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("novo-desligamento.png") });
  await abrir(page, info, "tela=desligamentos&estado=vazio");
  await expect(page.getByText("Nenhum desligamento registrado.")).toBeVisible();
});

test("detalhe do desligamento trava o avanço com pendências e pede motivo para cancelar", async ({ page }, info) => {
  await abrir(page, info, "tela=desligamento");
  await expect(page.getByRole("heading", { level: 1, name: "Carla Exemplo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Encerrar vínculo" })).toBeDisabled();
  await expect(page.getByText("Anexe a guia do FGTS.")).toBeVisible();
  await expect(page.getByText(/As condições travaram/)).toBeVisible();
  await conferir(page, info, "desligamento");
  await page.getByRole("button", { name: "Enviar documentos ao colaborador" }).click();
  const envio = page.getByRole("dialog", { name: "Enviar documentos ao colaborador" });
  await expect(envio.getByRole("checkbox", { name: "TRCT" })).toBeDisabled();
  await envio.getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Cancelar desligamento de Carla Exemplo" }).click();
  const cancelar = page.getByRole("dialog", { name: "Cancelar desligamento" });
  await expect(cancelar.getByRole("button", { name: "Cancelar desligamento" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("cancelar-desligamento.png") });
});

test("desligamento concluído mostra o recibo assinado e só oferece reabrir", async ({ page }, info) => {
  await abrir(page, info, "tela=desligamento&estado=concluido");
  await expect(page.getByText("Recebimento confirmado")).toBeVisible();
  await expect(page.getByRole("link", { name: "Recibo em PDF" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reabrir para correção" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Cancelar desligamento/ })).toHaveCount(0);
  await conferir(page, info, "desligamento-concluido");
});

test("recibo do colaborador confere CPF e código, exige leitura e registra a ausência da selfie", async ({ page }, info) => {
  await abrir(page, info, "tela=recibo");
  await expect(page.getByText("Olá, Carla.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await conferir(page, info, "recibo-identificar");
  await page.getByRole("textbox", { name: "Seu CPF" }).fill("11144477735");
  await page.getByRole("button", { name: "Enviar código por e-mail" }).click();
  await expect(page.getByRole("alert")).toContainText("Não foi possível confirmar seus dados");
  await page.getByRole("textbox", { name: "Seu CPF" }).fill("52998224725");
  await page.getByRole("button", { name: "Enviar código por e-mail" }).click();
  await page.getByRole("textbox", { name: "Código" }).fill("123456");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByText("Guia do FGTS").first()).toBeVisible();
  const confirmar = page.getByRole("button", { name: "Confirmar recebimento" });
  await expect(confirmar).toBeDisabled();
  await page.getByRole("group", { name: /Texto da declaração/ }).evaluate(e => { e.scrollTop = e.scrollHeight; e.dispatchEvent(new Event("scroll")); });
  await page.getByRole("checkbox").check();
  await conferir(page, info, "recibo-documentos");
  await confirmar.click();
  await expect(page.getByRole("alert")).toContainText("Tire a selfie ou registre por que não foi possível.");
  await page.getByRole("combobox", { name: /Não consegue tirar a selfie/ }).click();
  await page.getByRole("option", { name: "Meu aparelho não tem" }).click();
  await confirmar.click();
  await expect(page.getByText("Recebimento confirmado")).toBeVisible();
  await conferir(page, info, "recibo-confirmado");
  await abrir(page, info, "tela=recibo&estado=recusado");
  await expect(page.getByText("Este link não abre mais. Peça um novo ao RH.")).toBeVisible();
});

test("configurações do RH mostram as regras e editam em diálogo", async ({ page }, info) => {
  await abrir(page, info, "tela=configuracoes");
  await expect(page.getByText("10 dias corridos depois do término do contrato")).toBeVisible();
  await conferir(page, info, "configuracoes");
  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Configurações do RH" });
  await dialogo.getByRole("textbox", { name: "Dias do prazo de pagamento" }).fill("");
  await dialogo.getByRole("button", { name: /Salvar/ }).click();
  await expect(dialogo.getByRole("alert")).toContainText("Preencha os campos destacados");
  expect(await dialogo.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("configuracoes-editar.png") });
  await abrir(page, info, "tela=configuracoes&estado=leitura");
  await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
});

test("plantão soma só quem foi incluído, confirma, paga e reabre conforme a situação", async ({ page }, info) => {
  await abrir(page, info, "tela=plantao");
  const quadro = page.getByRole("table", { name: "Quadro de 14/11/2026" });
  await expect(quadro.getByRole("row")).toHaveCount(4);
  await expect(page.getByText("R$ 330,00")).toBeVisible();
  await expect(page.getByText("Teto da diária: R$ 220,00", { exact: false })).toBeVisible();
  await conferir(page, info, "plantao");
  await quadro.getByRole("checkbox", { name: "Incluir Dora Demonstração no pagamento" }).uncheck();
  await expect(page.getByText("R$ 160,00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar rascunho" })).toBeEnabled();
  await expect(page.getByRole("textbox", { name: "Dia do plantão" })).toBeDisabled();
  await abrir(page, info, "tela=plantao&estado=confirmado");
  await expect(page.getByRole("button", { name: "Confirmar quadro" })).toHaveCount(0);
  await page.getByRole("button", { name: "Registrar pagamento" }).click();
  await expect(page.getByRole("dialog", { name: "Registrar pagamento" })).toContainText("falta R$ 330,00");
  await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Reabrir quadro" }).click();
  await expect(page.getByRole("dialog", { name: "Reabrir quadro" }).getByRole("button", { name: "Reabrir quadro" })).toBeDisabled();
  await conferir(page, info, "plantao-confirmado");
  await abrir(page, info, "tela=plantao&estado=pago");
  await expect(page.getByRole("button", { name: /Reabrir|Registrar pagamento|Confirmar/ })).toHaveCount(0);
  await abrir(page, info, "tela=plantao&estado=vazio");
  await expect(page.getByText("Ninguém no quadro deste dia. Adicione quem trabalhou.")).toBeVisible();
  await page.getByRole("tab", { name: "Histórico" }).click();
  await expect(page.getByText("Pago em parte")).toBeVisible();
  await page.getByRole("tab", { name: "Freelancers" }).click();
  await expect(page.getByRole("cell", { name: "Inativo" })).toBeVisible();
  await conferir(page, info, "plantao-freelancers");
});
