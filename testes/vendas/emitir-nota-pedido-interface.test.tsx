// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const sim = vi.hoisted(() => ({ emitir: vi.fn(), consultarPedido: vi.fn(), consultar: vi.fn(), documentos: vi.fn(), cancelar: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: sim.refresh }) }));
vi.mock("@/app/(protegido)/vendas/pedidos/emissao-actions", () => ({ emitirNotaPedidoDiretaBrasilNfeAction: sim.emitir, consultarResultadoEmissaoPedidoBrasilNfeAction: sim.consultarPedido, consultarEmissaoPedidoBrasilNfeAction: sim.consultar, obterDocumentosEmissaoPedidoBrasilNfeAction: sim.documentos, cancelarNotaPedidoBrasilNfeAction: sim.cancelar }));
import { EmitirNotaPedido } from "@/app/(protegido)/vendas/pedidos/emitir-nota-pedido";
import { PedidoPopupContext } from "@/app/(protegido)/vendas/pedidos/modal-pedido";
import { ProvedorAcesso } from "@/components/layout/acesso-contexto";
const documento = { id: "documento-sintetico", versaoPedido: 2, modeloDocumento: 65, ambiente: "PRODUCAO", status: "PREPARADO", provedor: "BRASIL_NFE", tentativas: 0, ultimoErro: null as string | null, referenciaProvedor: null, chaveFiscal: null as string | null, numero: null as string | null, serie: null as string | null, protocolo: null as string | null, hashSnapshot: "a".repeat(64), hashPayloadFiscal: "b".repeat(64), eventos: [], formatoImpressao: null as "PDF" | "HTML" | null };
const autorizada = { ...documento, status: "AUTORIZADO", tentativas: 1, chaveFiscal: "1".repeat(44), protocolo: "135260000000001", numero: "10", serie: "1", formatoImpressao: "PDF" as const };
const base = { pedidoId: "pedido-sintetico", numeroPedido: 101, versao: 2, confirmado: true, total: "300.00", fiscal: { editar: true, cancelar: true, documentos: [] } };
beforeEach(() => { vi.resetAllMocks(); sim.emitir.mockResolvedValue({ ok: true, documento: autorizada, conferirAntesDeRepetir: true }); sim.consultar.mockResolvedValue({ ok: true, documento: autorizada }); sim.documentos.mockResolvedValue({ ok: true, documento: autorizada }); sim.consultarPedido.mockResolvedValue({ ok: true, documento: null, conferirAntesDeRepetir: false }); });
afterEach(cleanup);
const clicarEmitir = () => userEvent.click(screen.getByRole("button", { name: /^Emitir NFC?-e$/ }));
it.each(["PDF", "HTML"] as const)("impressão %s conserva os links e a mesma cor do XML", formatoImpressao => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...autorizada, formatoImpressao }] }} />);
  const xml = screen.getByRole("link", { name: "Baixar XML" });
  const impressao = screen.getByRole("link", { name: formatoImpressao === "PDF" ? "Abrir PDF" : "Abrir DANFE" });
  expect(impressao.className).toBe(xml.className);
  expect(impressao.classList.contains("text-success")).toBe(true);
  expect(impressao.getAttribute("href")).toBe(`/api/fiscal-saida/${autorizada.id}/arquivo?tipo=${formatoImpressao === "PDF" ? "pdf" : "html"}&visualizar=1`);
  expect(impressao.getAttribute("target")).toBe("_blank");
  expect(impressao.getAttribute("rel")).toBe("noopener noreferrer");
  expect(sim.emitir).not.toHaveBeenCalled();
});
it("pedido sem valor troca a emissão pelo motivo do bloqueio", () => {
  render(<EmitirNotaPedido {...base} total="0.00" />);
  const aviso = screen.getByRole("note", { name: "Emissão bloqueada: pedido sem valor" });
  expect(aviso.textContent).toContain("O total deste pedido é R$ 0,00 (cortesia)");
  expect(aviso.textContent).toContain("Não é possível gerar nota fiscal de venda sem valor");
  expect(aviso.textContent).toContain("Se houve cobrança, corrija os valores do pedido");
  expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Modelo da nota" })).toBeNull();
});
it("quem só consulta também vê o motivo; pedido com valor não mostra o aviso", () => {
  const { rerender } = render(<EmitirNotaPedido {...base} total="0" fiscal={{ editar: false, cancelar: false, documentos: [] }} />);
  expect(screen.getByRole("note")).toBeTruthy();
  rerender(<EmitirNotaPedido {...base} total="0.01" />);
  expect(screen.queryByRole("note")).toBeNull();
  expect(screen.getByRole("button", { name: "Emitir NFC-e" })).toBeTruthy();
});
it("nota já autorizada continua disponível mesmo com total zero, sem aviso", () => {
  render(<EmitirNotaPedido {...base} total="0.00" fiscal={{ editar: true, cancelar: true, documentos: [autorizada] }} />);
  expect(screen.queryByRole("note")).toBeNull();
  expect(screen.getByRole("link", { name: "Abrir PDF" })).toBeTruthy();
});
it("arquivo pendente mantém sucesso e nova obtenção, sem oferecer emissão duplicada", () => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...autorizada, formatoImpressao: null, xmlDisponivel: false, avisoArquivos: "A nota está autorizada. Os arquivos ainda não estão disponíveis; use Obter documentos." }] }} />);
  expect(screen.getByText("Nota fiscal emitida com sucesso.")).toBeTruthy();
  expect(screen.getByText(/Os arquivos ainda não estão disponíveis/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Obter documentos" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Baixar XML" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull();
  expect(sim.emitir).not.toHaveBeenCalled();
});
it("emite NFC-e no único clique, sem abrir outra tela nem confirmação", async () => {
  render(<EmitirNotaPedido {...base} />);
  expect(screen.getByRole("combobox", { name: "Modelo da nota" }).textContent).toContain("NFC-e (65)");
  expect(sim.emitir).not.toHaveBeenCalled();
  await clicarEmitir();
  expect(sim.emitir).toHaveBeenCalledExactlyOnceWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 65 });
  expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull();
  expect(screen.getByRole("link", { name: "Abrir PDF" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Baixar XML" })).toBeTruthy();
});
it("troca para NF-e por teclado sem emitir e transmite o modelo escolhido no clique", async () => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [documento] }} />);
  const seletor = screen.getByRole("combobox", { name: "Modelo da nota" });
  await userEvent.click(seletor); await userEvent.click(await screen.findByRole("option", { name: "NF-e (55)" }));
  expect(sim.emitir).not.toHaveBeenCalled();
  await clicarEmitir();
  expect(sim.emitir).toHaveBeenCalledExactlyOnceWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 55 });
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("impede clique duplicado e bloqueia os controles durante a transmissão", async () => {
  let concluir!: (r: unknown) => void; sim.emitir.mockImplementation(() => new Promise(resolve => { concluir = resolve; }));
  render(<EmitirNotaPedido {...base} />);
  const botao = screen.getByRole("button", { name: "Emitir NFC-e" });
  await userEvent.dblClick(botao);
  expect(sim.emitir).toHaveBeenCalledTimes(1);
  expect(botao.hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("combobox", { name: "Modelo da nota" }).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
  concluir({ ok: true, documento: autorizada, conferirAntesDeRepetir: true });
  expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy();
});
it.each(["INCERTO", "PENDENTE_CONFERENCIA", "PROCESSANDO", "DENEGADO", "CANCELADO"])("resultado produtivo %s mantém consulta e tentativa segura sem duplicar no navegador", async status => {
  sim.consultar.mockResolvedValue({ ok: true, documento: { ...documento, status, tentativas: 1 } });
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, status, tentativas: 1 }] }} />);
  if (["DENEGADO", "CANCELADO"].includes(status)) expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull();
  else { expect(screen.getByRole("button", { name: /^Emitir/ }).hasAttribute("disabled")).toBe(false); expect(screen.getByRole("combobox", { name: "Modelo da nota" })).toBeTruthy(); }
  await userEvent.click(screen.getByRole("button", { name: "Consultar resultado" }));
  expect(sim.consultar).toHaveBeenCalledExactlyOnceWith(documento.id);
  expect(sim.emitir).not.toHaveBeenCalled(); expect(screen.queryByRole("dialog")).toBeNull();
});
it.each([{ referenciaProvedor: "referencia" }, { chaveFiscal: "1".repeat(44) }, { protocolo: "135260000000001" }])("preserva identidade externa e permite clique para reconciliação no servidor (%j)", identidade => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, ...identidade }] }} />);
  expect(screen.getByRole("combobox", { name: "Modelo da nota" })).toBeTruthy(); expect(screen.getByRole("button", { name: /^Emitir/ }).hasAttribute("disabled")).toBe(false); expect(sim.emitir).not.toHaveBeenCalled();
});
it("autorização produtiva anterior prevalece sobre preparação de revisão nova", () => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, id: "nova" }, { ...autorizada, versaoPedido: 1 }] }} />);
  expect(screen.getByText("Nota fiscal emitida com sucesso.")).toBeTruthy(); expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull();
});
it("documento homologado não troca o clique produtivo por nova homologação", async () => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...autorizada, ambiente: "HOMOLOGACAO" }] }} />);
  await clicarEmitir(); expect(sim.emitir).toHaveBeenCalledExactlyOnceWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 65 });
});
it("mostra campo e produto faltantes no pedido e permite corrigir sem diálogo", async () => {
  sim.emitir.mockResolvedValue({ erro: "Corrija as pendências abaixo.", conferirAntesDeRepetir: false, pendencias: [{ campo: "Produtos[0].NCM", mensagem: "Produto sintético: informe o NCM de oito dígitos.", href: null }] });
  render(<EmitirNotaPedido {...base} />); await clicarEmitir();
  expect((await screen.findByRole("alert")).textContent).toContain("Produto sintético: informe o NCM de oito dígitos.");
  await waitFor(() => expect(screen.getByRole("button", { name: "Emitir NFC-e" }).hasAttribute("disabled")).toBe(false));
  expect(screen.queryByRole("dialog")).toBeNull(); expect(screen.queryByText("Nota fiscal emitida com sucesso.")).toBeNull();
});
it("mantém rejeição SEFAZ clara e nunca a apresenta como sucesso", async () => {
  sim.emitir.mockResolvedValue({ ok: true, conferirAntesDeRepetir: false, documento: { ...documento, status: "REJEITADO", tentativas: 1, ultimoErro: "SEFAZ 204: Nota duplicada. Consulte a chave já existente." } });
  render(<EmitirNotaPedido {...base} />); await clicarEmitir();
  expect((await screen.findByRole("alert")).textContent).toContain("Nota duplicada");
  expect(screen.queryByText("Nota fiscal emitida com sucesso.")).toBeNull(); expect(screen.getByRole("button", { name: "Emitir NFC-e" })).toBeTruthy();
});
it("resposta perdida mantém Emitir habilitado para nova tentativa com consulta no servidor", async () => {
  sim.emitir.mockRejectedValue(new Error("rede")); render(<EmitirNotaPedido {...base} />); await clicarEmitir();
  expect((await screen.findByRole("alert")).textContent).toContain("conexão foi interrompida");
  await waitFor(() => expect(screen.getByRole("button", { name: /^Emitir/ }).hasAttribute("disabled")).toBe(false));
  expect(screen.getByRole("combobox", { name: "Modelo da nota" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Consultar resultado fiscal" }));
  expect(sim.consultarPedido).toHaveBeenCalledExactlyOnceWith(base.pedidoId);
  expect(await screen.findByRole("button", { name: "Emitir NFC-e" })).toBeTruthy(); expect(sim.emitir).toHaveBeenCalledTimes(1);
});
it("consulta recupera autorização depois da resposta perdida sem reenviar", async () => {
  sim.emitir.mockResolvedValue({ erro: "Resultado não confirmado.", conferirAntesDeRepetir: true, documento: null });
  sim.consultarPedido.mockResolvedValue({ ok: true, documento: autorizada, conferirAntesDeRepetir: true });
  render(<EmitirNotaPedido {...base} />); await clicarEmitir();
  await userEvent.click(await screen.findByRole("button", { name: "Consultar resultado fiscal" }));
  expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy(); expect(sim.emitir).toHaveBeenCalledTimes(1);
});
it("presença faltante é escolhida inline sem inferir um canal", async () => {
  sim.emitir.mockResolvedValueOnce({ erro: "Informe como a venda foi realizada.", exigeEscolhaPresenca: true, conferirAntesDeRepetir: false });
  render(<EmitirNotaPedido {...base} modeloSugerido={55} />); await clicarEmitir();
  const campo = await screen.findByRole("combobox", { name: "Como a venda foi realizada?" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Emitir NF-e" }).hasAttribute("disabled")).toBe(false));
  await userEvent.click(campo); expect(screen.queryByRole("option", { name: "NFC-e com entrega a domicílio" })).toBeNull();
  await userEvent.click(await screen.findByRole("option", { name: "Não presencial, internet" })); await clicarEmitir();
  expect(sim.emitir).toHaveBeenLastCalledWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 55, indicadorPresenca: 2 }); expect(screen.queryByRole("dialog")).toBeNull();
});
it("CPF de quem recebeu só aparece quando o servidor pede, é conferido e segue só com números", async () => {
  sim.emitir.mockResolvedValueOnce({ erro: "A nota não foi emitida.", recebedorEntrega: { nome: "Recebedora Sintética" }, conferirAntesDeRepetir: false });
  render(<EmitirNotaPedido {...base} modeloSugerido={55} />);
  expect(screen.queryByRole("textbox", { name: "CPF de quem recebeu em São Paulo" })).toBeNull(); await clicarEmitir();
  const campo = await screen.findByRole<HTMLInputElement>("textbox", { name: "CPF de quem recebeu em São Paulo" });
  expect(screen.getByText(/junto com o nome Recebedora Sintética/)).toBeTruthy();
  await waitFor(() => expect(campo.disabled).toBe(false)); await clicarEmitir();
  expect(screen.getByText("Informe o CPF para emitir.")).toBeTruthy(); expect(document.activeElement).toBe(campo); expect(campo.getAttribute("aria-invalid")).toBe("true");
  await userEvent.type(campo, "abc529982247269"); expect(campo.value).toBe("529.982.247-26"); expect(screen.queryByText("Informe o CPF para emitir.")).toBeNull();
  await clicarEmitir(); expect(screen.getByText("CPF inválido. Confira os 11 números.")).toBeTruthy(); expect(sim.emitir).toHaveBeenCalledTimes(1);
  await userEvent.clear(campo); await userEvent.click(campo); await userEvent.paste("529.982.247-25"); expect(campo.value).toBe("529.982.247-25"); await clicarEmitir();
  expect(sim.emitir).toHaveBeenLastCalledWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 55, cpfRecebedor: "52998224725" });
  expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy(); expect(screen.queryByRole("textbox", { name: "CPF de quem recebeu em São Paulo" })).toBeNull();
});
it("rejeição da SEFAZ mantém o CPF na tela para corrigir; NFC-e não o envia", async () => {
  sim.emitir.mockResolvedValueOnce({ erro: "A nota não foi emitida.", recebedorEntrega: { nome: null }, conferirAntesDeRepetir: false })
    .mockResolvedValueOnce({ ok: true, documento: { ...documento, modeloDocumento: 55, status: "REJEITADO", tentativas: 1, ultimoErro: "CPF do local de entrega inválido." }, conferirAntesDeRepetir: false });
  render(<EmitirNotaPedido {...base} modeloSugerido={55} />); await clicarEmitir();
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>("textbox", { name: "CPF de quem recebeu em São Paulo" }).disabled).toBe(false));
  await userEvent.type(screen.getByRole("textbox", { name: "CPF de quem recebeu em São Paulo" }), "52998224725"); await clicarEmitir();
  expect(await screen.findByText("CPF do local de entrega inválido.")).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "CPF de quem recebeu em São Paulo" }).value).toBe("529.982.247-25");
  await userEvent.click(screen.getByRole("combobox", { name: "Modelo da nota" })); await userEvent.click(await screen.findByRole("option", { name: "NFC-e (65)" }));
  expect(screen.queryByRole("textbox", { name: "CPF de quem recebeu em São Paulo" })).toBeNull(); await clicarEmitir();
  expect(sim.emitir).toHaveBeenLastCalledWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 65 });
});
it("erro local permite corrigir e repetir sem consultar ou reabrir o pedido", async () => {
  sim.emitir.mockResolvedValueOnce({ erro: "Corrija os campos.", conferirAntesDeRepetir: false, pendencias: [{ campo: "ncm", mensagem: "Item 1 — Produto sintético: falta preencher NCM (8 dígitos) e Origem ICMS.", href: null }] });
  render(<EmitirNotaPedido {...base} />); await clicarEmitir();
  expect((await screen.findByRole("alert")).textContent).toContain("Item 1 — Produto sintético: falta preencher NCM (8 dígitos) e Origem ICMS.");
  await clicarEmitir(); expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy();
  expect(sim.emitir).toHaveBeenCalledTimes(2); expect(sim.consultarPedido).not.toHaveBeenCalled();
});
it("nova tentativa após resposta perdida mantém o modelo escolhido e delega reconciliação ao servidor", async () => {
  sim.emitir.mockRejectedValueOnce(new Error("rede"));
  render(<EmitirNotaPedido {...base} />); await clicarEmitir(); await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("combobox", { name: "Modelo da nota" }));
  await userEvent.click(await screen.findByRole("option", { name: "NF-e (55)" }));
  await clicarEmitir(); expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy();
  expect(sim.emitir).toHaveBeenLastCalledWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 55 });
});
it("não solicita quitação ou declaração extra de cartão na emissão", async () => {
  render(<EmitirNotaPedido {...base} />); await clicarEmitir();
  expect(sim.emitir).toHaveBeenCalledExactlyOnceWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 65 });
  expect(screen.queryByRole("combobox", { name: "Integração do pagamento com cartão" })).toBeNull();
  expect(await screen.findByText("Nota fiscal emitida com sucesso.")).toBeTruthy();
});

it("mantém seletor na incerteza e libera emissão após consultar rejeição com chave sem protocolo", async () => {
  sim.consultar.mockResolvedValue({ ok: true, documento: { ...documento, status: "REJEITADO", tentativas: 1, chaveFiscal: "1".repeat(44), ultimoErro: "Descrição fiscal inválida (xProd)." } });
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, status: "PENDENTE_CONFERENCIA", tentativas: 1 }] }} />);
  expect(screen.getByRole("button", { name: "Emitir NFC-e" }).hasAttribute("disabled")).toBe(false);
  await userEvent.click(screen.getByRole("combobox", { name: "Modelo da nota" }));
  await userEvent.click(await screen.findByRole("option", { name: "NF-e (55)" }));
  expect(sim.emitir).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Consultar resultado" }));
  expect((await screen.findByRole("alert")).textContent).toContain("xProd");
  await waitFor(() => expect(screen.getByRole("button", { name: "Emitir NF-e" }).hasAttribute("disabled")).toBe(false));
  await clicarEmitir(); expect(sim.emitir).toHaveBeenCalledExactlyOnceWith({ pedidoId: base.pedidoId, versaoPedido: 2, modelo: 55 });
});

it.each([{ confirmado: false }, { fiscal: { editar: false, cancelar: false, documentos: [] } }])("não oferece emitir sem confirmação ou permissão (%j)", restricao => {
  render(<EmitirNotaPedido {...base} {...restricao} />); expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull(); expect(sim.emitir).not.toHaveBeenCalled();
});
it("alteração comercial não salva bloqueia emissão antes da action", async () => {
  render(<PedidoPopupContext.Provider value={{ temAlteracoes: () => true } as never}><EmitirNotaPedido {...base} /></PedidoPopupContext.Provider>); await clicarEmitir();
  expect((await screen.findByRole("alert")).textContent).toContain("Salve ou descarte"); expect(sim.emitir).not.toHaveBeenCalled();
});
it("atalhos respeitam permissões e recusam destinos externos", async () => {
  sim.emitir.mockResolvedValue({ erro: "Pendências fiscais.", conferirAntesDeRepetir: false, pendencias: [{ campo: "token", mensagem: "Configure a integração.", href: "/configuracoes/integracoes/brasilnfe" }, { campo: "csc", mensagem: "Conferir CSC.", href: "https://externo.invalid" }] });
  render(<ProvedorAcesso acesso={{ admin: false, permissoes: {}, excecoes: {} }}><EmitirNotaPedido {...base} /></ProvedorAcesso>); await clicarEmitir();
  expect(await screen.findByRole("alert")).toBeTruthy(); expect(screen.queryByRole("link", { name: "Corrigir informação" })).toBeNull();
});
it("exige justificativa e confirmação para cancelar, preserva erro e impede clique duplicado", async () => {
  let concluir!: (r: { erro: string }) => void;
  sim.cancelar.mockImplementation(() => new Promise(resolve => { concluir = resolve; }));
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [autorizada] }} />);
  await userEvent.click(screen.getByRole("button", { name: "Cancelar NF" }));
  const painel = await screen.findByRole("dialog", { name: "Cancelar nota fiscal" });
  const botao = within(painel).getByRole("button", { name: "Confirmar cancelamento da NF" });
  expect(botao.hasAttribute("disabled")).toBe(true);
  await userEvent.type(within(painel).getByRole("textbox", { name: "Justificativa do cancelamento" }), "Pedido duplicado pelo cliente.");
  await userEvent.dblClick(botao);
  expect(sim.cancelar).toHaveBeenCalledExactlyOnceWith({ documentoId: autorizada.id, modelo: 65, ambiente: "PRODUCAO", chaveFiscal: autorizada.chaveFiscal, protocolo: autorizada.protocolo, justificativa: "Pedido duplicado pelo cliente.", confirmarCancelamento: true });
  await userEvent.keyboard("{Escape}");
  expect(screen.getByRole("dialog", { name: "Cancelar nota fiscal" })).toBeTruthy();
  concluir({ erro: "Cancelamento rejeitado: prazo legal encerrado. Código 501." });
  expect(await within(painel).findByRole("alert")).toHaveProperty("textContent", "Cancelamento rejeitado: prazo legal encerrado. Código 501.");
  expect(within(painel).getByRole("textbox")).toHaveProperty("value", "Pedido duplicado pelo cliente.");
  expect(sim.emitir).not.toHaveBeenCalled();
});
it("exibe cancelamento confirmado e retira a ação de cancelar", async () => {
  sim.cancelar.mockResolvedValue({ ok: true, documento: { ...autorizada, status: "CANCELADO", protocoloCancelamento: "135260000000002" } });
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [autorizada] }} />);
  await userEvent.click(screen.getByRole("button", { name: "Cancelar NF" }));
  const painel = await screen.findByRole("dialog", { name: "Cancelar nota fiscal" });
  await userEvent.type(within(painel).getByRole("textbox"), "Pedido duplicado pelo cliente.");
  await userEvent.click(within(painel).getByRole("button", { name: "Confirmar cancelamento da NF" }));
  expect(await screen.findByText("Cancelamento da nota fiscal confirmado.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cancelar NF" })).toBeNull();
  expect(screen.getByRole("link", { name: "Baixar XML" })).toBeTruthy();
});
it("destaca a nota cancelada com o protocolo e o momento do cancelamento", () => {
  const cancelada = { ...autorizada, status: "CANCELADO", protocoloCancelamento: "135260000000002", eventos: [{ id: "e2", tipo: "RETORNO", createdAt: "2026-11-24T20:28:48.000Z" }, { id: "e1", tipo: "CANCELAR", createdAt: "2026-11-24T20:28:47.000Z" }] };
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [cancelada] }} />);
  const destaque = screen.getByText("Nota fiscal cancelada").closest("[role=status]")!;
  expect(destaque.className).toContain("pedido-detalhe-fiscal-alerta");
  expect(within(destaque as HTMLElement).getByText("135260000000002")).toBeTruthy();
  expect(destaque.textContent).toContain("Protocolo de cancelamento: 135260000000002");
  expect(destaque.textContent).toContain("Cancelamento solicitado em 24/11/2026, 17:28.");
  expect(screen.getByText(`Protocolo de autorização: ${autorizada.protocolo}`)).toBeTruthy();
  expect(screen.getByRole("region", { name: "Nota fiscal" }).getAttribute("data-fiscal-status")).toBe("CANCELADO");
  expect(screen.queryByRole("button", { name: "Cancelar NF" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Emitir/ })).toBeNull();
});
it("nota cancelada sem protocolo ou evento registrado mostra somente o que está comprovado", () => {
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...autorizada, status: "CANCELADO" }] }} />);
  const destaque = screen.getByText("Nota fiscal cancelada").closest("[role=status]")!;
  expect(destaque.textContent).not.toContain("Protocolo de cancelamento");
  expect(destaque.textContent).not.toContain("solicitado em");
});
it.each([false, true])("preserva arquivos e exibe recusa ou pendência de cancelamento (%s) no resultado autorizado", async pendente => {
  const erro = pendente ? "Cancelamento não confirmado. Consulte o resultado." : "SEFAZ 501: Prazo de cancelamento superior ao permitido.";
  sim.cancelar.mockResolvedValue({ ok: true, documento: { ...autorizada, cancelamentoSolicitado: true, cancelamentoPendente: pendente, ultimoErro: erro } });
  render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [autorizada] }} />);
  await userEvent.click(screen.getByRole("button", { name: "Cancelar NF" }));
  const painel = await screen.findByRole("dialog", { name: "Cancelar nota fiscal" });
  await userEvent.type(within(painel).getByRole("textbox"), "Pedido duplicado pelo cliente.");
  await userEvent.click(within(painel).getByRole("button", { name: "Confirmar cancelamento da NF" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", erro);
  expect(screen.getByRole("link", { name: "Abrir PDF" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Baixar XML" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cancelar NF" })).toBeNull();
  expect(screen.queryByText("Cancelamento da nota fiscal confirmado.")).toBeNull();
});

it("rejeição com chave permite outra revisão; protocolo impede nova transmissão", async () => {
  const { rerender } = render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, status: "REJEITADO", tentativas: 1, referenciaProvedor: "referencia-rejeitada" }] }} />);
  expect(screen.getByRole("button", { name: "Emitir NFC-e" })).toBeTruthy();
  rerender(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, status: "REJEITADO", tentativas: 1, chaveFiscal: "1".repeat(44) }] }} />);
  expect(screen.getByRole("button", { name: /^Emitir/ }).hasAttribute("disabled")).toBe(false);
  rerender(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [{ ...documento, status: "REJEITADO", tentativas: 1, chaveFiscal: "1".repeat(44), protocolo: "123456" }] }} />);
  expect(screen.getByRole("button", { name: /^Emitir/ }).hasAttribute("disabled")).toBe(false); expect(sim.emitir).not.toHaveBeenCalled();
});
it("cancelada sem o XML do evento permite obtê-lo e depois baixá-lo", async () => {
  const cancelada = { ...autorizada, status: "CANCELADO", protocoloCancelamento: "135260000000002", xmlDisponivel: true, xmlCancelamentoDisponivel: false };
  sim.documentos.mockResolvedValue({ ok: true, documento: { ...cancelada, xmlCancelamentoDisponivel: true } });
  const { unmount } = render(<EmitirNotaPedido {...base} fiscal={{ editar: true, cancelar: true, documentos: [cancelada] }} />);
  expect(screen.getByText(/O XML do cancelamento ainda não está disponível no HUB/)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Obter XML do cancelamento" }));
  expect(sim.documentos).toHaveBeenCalledExactlyOnceWith(cancelada.id);
  expect((await screen.findByRole("link", { name: "XML do cancelamento" })).getAttribute("href")).toBe(`/api/fiscal-saida/${cancelada.id}/arquivo?tipo=cancelamento`);
  expect(screen.queryByRole("button", { name: "Obter XML do cancelamento" })).toBeNull();
  expect(sim.cancelar).not.toHaveBeenCalled(); unmount();
  render(<EmitirNotaPedido {...base} fiscal={{ editar: false, cancelar: false, documentos: [cancelada] }} />);
  expect(screen.queryByRole("button", { name: "Obter XML do cancelamento" })).toBeNull();
});
