import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AdaptadorBrasilNfeM1 } from "@/lib/fiscal-saida/brasilnfe/adaptador";
import { ClienteBrasilNfe } from "@/lib/fiscal-saida/brasilnfe/cliente";
import { obterAdaptadorFiscalSaida } from "@/lib/fiscal-saida/provedor";
import { chaveFicticia, identidadeFicticia, notaFicticia, respostaFicticia } from "./brasilnfe-fixtures";
describe("Adaptador técnico Brasil NFe M1", () => {
  it("registro operacional permanece ausente independentemente de credenciais", () => { expect(obterAdaptadorFiscalSaida()).toBeNull(); });
  it("todos os métodos operacionais falham; callback não autentica e nenhuma consulta é enviada", async () => {
    const cliente = { consultarNotaFiscal: vi.fn() }, a = new AdaptadorBrasilNfeM1(cliente, identidadeFicticia.emitenteCnpj);
    await expect(a.enviar(identidadeFicticia, {})).rejects.toThrow("Emissão ainda não liberada");
    await expect(a.cancelar(identidadeFicticia, "motivo fictício")).rejects.toThrow("Emissão ainda não liberada");
    await expect(a.consultar(identidadeFicticia)).rejects.toThrow("bloqueados");
    await expect(a.obterDocumentos(identidadeFicticia)).rejects.toThrow("bloqueados");
    expect(await a.autenticarRetorno(Buffer.from("retorno fictício"), new Headers())).toBeNull();
    expect(cliente.consultarNotaFiscal).not.toHaveBeenCalled();
  });
  it("consulta explícita somente produz evidências, com emitente e modelo vinculados", async () => {
    const cliente = { consultarNotaFiscal: vi.fn().mockResolvedValue(respostaFicticia()) }, a = new AdaptadorBrasilNfeM1(cliente, identidadeFicticia.emitenteCnpj);
    expect(await a.consultarEvidencias(identidadeFicticia)).toMatchObject({ documentoId: identidadeFicticia.documentoId, permiteReenvio: false });
    expect(cliente.consultarNotaFiscal).toHaveBeenCalledExactlyOnceWith({ IdentificadorInterno: identidadeFicticia.documentoId, TipoAmbiente: 2, ModeloDocumento: 55, RetornarArquivos: false });
    await expect(a.consultarEvidencias({ ...identidadeFicticia, emitenteCnpj: "11111111111111" })).rejects.toThrow("bloqueados");
    await expect(a.consultarEvidencias({ ...identidadeFicticia, ambiente: "PRODUCAO" })).rejects.toThrow("bloqueados");
    expect(cliente.consultarNotaFiscal).toHaveBeenCalledTimes(1);
  });
  describe("tentativa sem resposta da SEFAZ", () => {
    const semResposta = { ...respostaFicticia(), Nota: { ...notaFicticia(), Status: 3, Emitida: false, CodStatusResposta: 0, NumeroProtocolo: null } };
    const consultar = async (resposta: unknown, motivo: string | null, autorizacao: { chave: string; numero: string; serie: string; protocolo: string } | null = null) => {
      const confirmarNumeroDeOutraNota = vi.fn().mockResolvedValue(motivo), confirmarRecusaEnvio = vi.fn().mockResolvedValue(null);
      const a = new AdaptadorBrasilNfeM1({ consultarNotaFiscal: vi.fn().mockResolvedValue(resposta) }, identidadeFicticia.emitenteCnpj, { autorizar: async () => {}, preparar: vi.fn(), obterAutorizacao: async () => autorizacao, confirmarRecusaEnvio, confirmarNumeroDeOutraNota });
      return { retorno: await a.consultar(identidadeFicticia), confirmarNumeroDeOutraNota, confirmarRecusaEnvio };
    };
    it("com o número autorizado em outra nota vira falha e conserva a chave da tentativa", async () => {
      const r = await consultar(semResposta, "Esta nota não foi emitida.");
      expect(r.retorno).toMatchObject({ status: "REJEITADO", chave: chaveFicticia(), referencia: chaveFicticia(), numero: "123", serie: "1", erro: "Esta nota não foi emitida." });
      expect(r.retorno).not.toHaveProperty("protocolo"); expect(r.confirmarRecusaEnvio).not.toHaveBeenCalled();
      expect(r.confirmarNumeroDeOutraNota).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ documentoId: identidadeFicticia.documentoId }), { chave: chaveFicticia(), numero: "123", serie: "1" });
    });
    it("sem essa prova continua em conferência", async () => { expect((await consultar(semResposta, null)).retorno.status).toBe("PENDENTE_CONFERENCIA"); });
    it("nota autorizada ou já com protocolo no HUB nunca usa a prova do número", async () => {
      const autorizada = await consultar(respostaFicticia(), "indevido"); expect(autorizada.retorno.status).toBe("AUTORIZADO"); expect(autorizada.confirmarNumeroDeOutraNota).not.toHaveBeenCalled();
      const comProtocolo = await consultar(semResposta, "indevido", { chave: chaveFicticia(), numero: "123", serie: "1", protocolo: "1" }); expect(comProtocolo.retorno.status).toBe("PENDENTE_CONFERENCIA"); expect(comProtocolo.confirmarNumeroDeOutraNota).not.toHaveBeenCalled();
    });
  });
  it("timeout/credencial inválida não vira documento ausente ou sucesso", async () => {
    const cliente = { consultarNotaFiscal: vi.fn().mockRejectedValue(new Error("token-ficticio-nao-pode-vazar")) }, a = new AdaptadorBrasilNfeM1(cliente, identidadeFicticia.emitenteCnpj);
    await expect(a.consultarEvidencias(identidadeFicticia)).rejects.toThrow("comprovar");
    await expect(a.consultarEvidencias(identidadeFicticia)).rejects.not.toThrow("token-ficticio");
  });
  it("cliente real e adaptador compartilham o contrato de consulta e preservam int64", async () => {
    const wire = JSON.stringify(respostaFicticia()).replace('"90071992547409930001"', "90071992547409930001");
    const transporte = vi.fn<typeof fetch>().mockResolvedValue(new Response(wire, { headers: { "content-type": "application/json" } }));
    const a = new AdaptadorBrasilNfeM1(new ClienteBrasilNfe({ token: "token-sintetico-exclusivo-suite" }, { fetch: transporte }), identidadeFicticia.emitenteCnpj);
    const r = await a.consultarEvidencias(identidadeFicticia);
    expect(r.autorizacoes[0].protocolo).toBe("90071992547409930001");
    expect(r.permiteReenvio).toBe(false);
    expect(transporte.mock.calls[0][0]).toBe("https://api.brasilnfe.com.br/services/fiscal/ConsultarNotaFiscal");
    expect(JSON.parse(String(transporte.mock.calls[0][1]?.body))).toEqual({ IdentificadorInterno: identidadeFicticia.documentoId, ModeloDocumento: 55, TipoAmbiente: 2, RetornarArquivos: false });
  });
  it.each([401, 403, 404, 429, 500])("preserva HTTP %s na consulta, sem conservar corpo, credencial ou causa", async http => {
    const transporte = vi.fn<typeof fetch>().mockResolvedValue(new Response('token-sintetico-exclusivo-suite causa externa', { status: http }));
    const a = new AdaptadorBrasilNfeM1(new ClienteBrasilNfe({ token: "token-sintetico-exclusivo-suite" }, { fetch: transporte }), identidadeFicticia.emitenteCnpj);
    const erro = await a.consultarEvidencias(identidadeFicticia).catch(e => e);
    expect(erro.diagnosticoSeguro).toMatchObject({ categoria: "HTTP", httpStatus: http });
    expect(erro.message).toContain(`HTTP ${http}`);
    if (http === 403) expect(erro.message).toContain("emissor recusou o acesso");
    expect(erro.message).not.toMatch(/token-sintetico|causa externa/);
    expect(JSON.stringify(erro)).not.toMatch(/token-sintetico|causa externa|cause/);
  });
  it.each([0, 1, false])("observa status %s sem alterar o contrato da consulta ou conservar textos", async status => {
    const transporte = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ status, Encontrada: "incompativel", Historico: [], erros: [], Error: "", avisos: [] }), { headers: { "content-type": "application/json" } }));
    const a = new AdaptadorBrasilNfeM1(new ClienteBrasilNfe({ token: "token-sintetico" }, { fetch: transporte }), identidadeFicticia.emitenteCnpj);
    const erro = await a.consultarEvidencias(identidadeFicticia).catch(e => e);
    expect(erro.diagnosticoSeguro).toMatchObject({ httpStatus: 200, statusFornecedor: status, tipoStatusFornecedor: typeof status === "number" ? "NUMERO" : "BOOLEANO" });
    expect(JSON.stringify(erro)).not.toMatch(/Encontrada|incompativel|token-sintetico/);
  });
  it("suprime status que reflete credencial; indicadores não conservam Error ou itens de erros", async () => {
    const transporte = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ status: 1, erros: [{ descricao: "user-fixture-segredo" }], Error: "user-fixture-segredo" }), { headers: { "content-type": "application/json" } }));
    const a = new AdaptadorBrasilNfeM1(new ClienteBrasilNfe({ token: "1", userToken: "user-fixture-segredo" }, { fetch: transporte }), identidadeFicticia.emitenteCnpj);
    const erro = await a.consultarEvidencias(identidadeFicticia).catch(e => e);
    expect(erro.diagnosticoSeguro).toMatchObject({ httpStatus: 200, statusFornecedor: null, estadoStatusFornecedor: "SUPRIMIDO_SEGREDO", indicadores: ["STATUS_NUMERICO_NAO_ZERO", "ERROR_PREENCHIDO", "ERROS_PREENCHIDOS"] });
    expect(JSON.stringify(erro)).not.toMatch(/user-fixture|descricao/);
  });
});
