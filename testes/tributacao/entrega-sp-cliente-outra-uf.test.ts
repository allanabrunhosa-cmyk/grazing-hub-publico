import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import type { LinhaFiscalCalculada, PerfilFiscal, VersaoFiscalDto } from "@/lib/tributacao/tipos";
const s = vi.hoisted(() => ({ versoes: [] as VersaoFiscalDto[], calcular: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/tributacao/servico", () => ({ consultarVersoesFiscais: async () => s.versoes, conferirAutorFiscal: vi.fn() }));
vi.mock("@/lib/tributacao/motor", async original => ({ ...await original<typeof import("@/lib/tributacao/motor")>(), calcularTributacao: s.calcular }));
vi.mock("@/lib/tributacao/validacao", async original => ({ ...await original<typeof import("@/lib/tributacao/validacao")>(), hojeFiscal: () => "2026-12-28" }));
import { calcularPreviaPedido } from "@/lib/tributacao/pedidos";
import { prepararPayloadSnapshotBrasilNfeLocal, serializarPayloadLocalBrasilNfe } from "@/lib/fiscal-saida/brasilnfe/payload-local";
import { validarSnapshotBrasilNfe } from "@/lib/fiscal-saida/brasil-nfe";
import { cpfRecebedorFotografado, PENDENCIA_CPF_RECEBEDOR, PENDENCIA_NOME_RECEBEDOR } from "@/lib/fiscal-saida/brasil-nfe-destinatario";

// Massa exclusivamente sintética. Empresa de Goiás com IE compra para consumo e recebe em São Paulo:
// a venda é interna (RICMS/SP, art. 52, § 3º). A SEFAZ recusa a IE de fora (521) e o CNPJ com UF diferente da do cadastro,
// no destinatário (181) e no local de entrega (185). O local de entrega leva o CPF de quem recebeu.
const CNPJ_EMITENTE = "00000000000191", IE_GO = "109876547";
const cobrancaGo = { tipo: "PJ", documento: "12.345.678/0001-95", razaoSocial: "Empresa Sintética de Goiás LTDA", nomeCompleto: "", inscricaoEstadual: IE_GO, inscricaoMunicipal: "", pais: "Brasil", cep: "74000-000", logradouro: "Avenida Sintética", numero: "100", complemento: "Sala 1", bairro: "Setor Fictício", cidade: "Aparecida de Goiânia", uf: "GO" };
const entregaSp = { pais: "Brasil", cep: "01001-000", logradouro: "Rua da Entrega Sintética", numero: "20", complemento: "Apto 5", bairro: "Bairro Fictício", cidade: "São Paulo", uf: "SP" };
const CPF_RECEBEDOR = "52998224725";
function pedido(mudar: { atendimento?: string; cobranca?: Record<string, unknown>; entrega?: Record<string, unknown>; recebedor?: unknown } = {}) {
  const d = (v: string) => new Prisma.Decimal(v);
  return { id: "pedido-sintetico", atendimento: mudar.atendimento ?? "ENTREGA", canalNomeSnapshot: "Site", subtotal: d("139"), total: d("165"), desconto: d("0"), frete: d("26"), outrosCustos: d("0"), formaPagamentoInformada: "PIX", pagamentoInformadoSnapshot: { tipo: "PIX" },
    compradorSnapshot: { nome: "Contato sintético", tipo: "PJ", documento: "12345678000195", razaoSocial: cobrancaGo.razaoSocial, inscricaoEstadual: IE_GO },
    cobrancaSnapshot: { ...cobrancaGo, ...mudar.cobranca }, enderecoSnapshot: { ...entregaSp, ...mudar.entrega }, destinatarioSnapshot: { nome: "recebedor" in mudar ? mudar.recebedor : "Recebedora Sintética", contato: "" },
    itens: [{ id: "item-sintetico", produtoId: "produto-sintetico", produtoSnapshot: { nome: "Produto sintético" }, quantidade: d("1"), unidadeSnapshot: "UN", precoAplicado: d("139"), desconto: d("0"), totalLinha: d("139"), composicaoSnapshot: [], escolhasSnapshot: [], estadoComposicao: "CONHECIDA" }] } as unknown as Parameters<typeof calcularPreviaPedido>[1];
}
function linha(justificativas: string[] = []): LinhaFiscalCalculada {
  const imposto = { cst: "49", base: "139.00", aliquota: null, valor: "0.00" };
  return { id: "item-sintetico", produtoId: "produto-sintetico", nome: "Produto sintético", quantidade: "1.000000", unidade: "UN", valor: "139.00", ncm: "21069090", origem: "0", cest: null, cfop: "5101", csosn: "102", gtin: "SEM GTIN",
    impostos: { icms: { ...imposto, cst: "102" }, pis: imposto, cofins: imposto, ipi: null }, reforma: null, segregacaoReceita: "SINTETICA", versoes: [], justificativas } as LinhaFiscalCalculada;
}
const tx = { produtoVenda: { findMany: async () => [{ id: "produto-sintetico", nome: "Produto sintético", unidade: "UN", codigo: "P0100001" }] }, insumo: { findMany: async () => [] }, historicoPedidoVenda: { count: async () => 0 } } as unknown as Prisma.TransactionClient;
const semCpf = { ambiente: "PRODUCAO", consumidorFinal: true } as const, emitir = { ...semCpf, cpfRecebedor: CPF_RECEBEDOR } as const;
let ufEmitente = "SP";
beforeEach(() => {
  vi.clearAllMocks(); ufEmitente = "SP";
  preparar();
});
function preparar(justificativas: string[] = []) {
  const dados: PerfilFiscal = { estabelecimento: "singleton", cnpj: CNPJ_EMITENTE, inscricaoEstadual: "000000000000", uf: ufEmitente, codigoMunicipio: "3550308", regime: "SIMPLES_NACIONAL", crt: 1, confirmado: true, evidenciaEnquadramento: "Prova sintética", emissor: "BRASIL_NFE", modelos: ["55", "65"], reforma: "DISPENSADO_SIMPLES_2026", beneficioOpcional: null };
  s.versoes = [{ id: "perfil-sintetico", tipo: "PERFIL", chave: "singleton", versao: 1, vigenciaInicio: "2026-01-01", status: "ATIVO", dados, hash: "a".repeat(64), fontes: ["FONTE"], justificativa: "Perfil", criadoPorNome: "Pessoa", createdAt: "2026-01-01T12:00:00Z" }];
  s.calcular.mockImplementation(contexto => ({ apto: true, pendencias: [], contexto, perfilId: "perfil-sintetico", regime: "SIMPLES_NACIONAL", linhas: [linha(justificativas)], totalMercadorias: "139.00", justificativas: [] }));
}

describe("NF-e para contribuinte de outra UF com entrega em São Paulo", () => {
  it("usa CNPJ e endereço do cadastro da empresa, sem IE, como não contribuinte", async () => {
    const p = pedido(), antes = JSON.stringify(p);
    const r = await calcularPreviaPedido(tx, p, "55", emitir);
    expect(r.pendencias).toEqual([]); expect(r.apto).toBe(true);
    expect(r.documento.Cliente).toEqual({ CpfCnpj: "12345678000195", NmCliente: "Empresa Sintética de Goiás LTDA", IndicadorIe: 9,
      Endereco: { Cep: "74000000", Logradouro: "Avenida Sintética", Numero: "100", Complemento: "Sala 1", Bairro: "Setor Fictício", Municipio: "Aparecida de Goiânia", CodMunicipio: "5201405", Uf: "GO", CodPais: 1058, Pais: "BRASIL" } });
    expect(r.documento.ConsumidorFinal).toBe(true); expect(r.documento.Produtos[0].CFOP).toBe(5101);
    expect(s.calcular.mock.calls[0][0]).toMatchObject({ ufDestino: "SP", destinatario: "CONSUMIDOR_FINAL" });
    expect(JSON.stringify(p)).toBe(antes);
  });
  it("informa a entrega em São Paulo no grupo G, com nome e CPF de quem recebeu", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    expect(r.documento.Entrega).toEqual({ CpfCnpj: CPF_RECEBEDOR, Nome: "Recebedora Sintética",
      Endereco: { Cep: "01001000", Logradouro: "Rua da Entrega Sintética", Numero: "20", Complemento: "Apto 5", Bairro: "Bairro Fictício", Municipio: "São Paulo", CodMunicipio: "3550308", Uf: "SP", CodPais: 1058, Pais: "BRASIL" } });
  });
  it("sem o CPF a nota fica bloqueada e o motivo pede só esse dado", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", semCpf);
    expect(r.apto).toBe(false); expect(r.pendencias).toEqual([PENDENCIA_CPF_RECEBEDOR]); expect(r.documento).not.toHaveProperty("Entrega");
  });
  it.each(["", " ", "A", "N".repeat(61), undefined])("nome de quem recebe %j bloqueia, sem trocar pelo nome da empresa", async recebedor => {
    const r = await calcularPreviaPedido(tx, pedido({ recebedor }), "55", emitir);
    expect(r.apto).toBe(false); expect(r.pendencias).toEqual([PENDENCIA_NOME_RECEBEDOR]); expect(r.documento).not.toHaveProperty("Entrega");
  });
  it.each(["52998224726", "11111111111", "529.982.247-25", "5299822472", "12345678000195", "", 52998224725, null])("recusa %j como CPF antes de calcular", async cpfRecebedor => {
    await expect(calcularPreviaPedido(tx, pedido(), "55", { ...semCpf, cpfRecebedor: cpfRecebedor as string })).rejects.toThrow("Contexto fiscal da operação inválido.");
    expect(s.calcular).not.toHaveBeenCalled();
  });
  it("endereço de entrega incompleto bloqueia, sem enviar o grupo G pela metade", async () => {
    const r = await calcularPreviaPedido(tx, pedido({ entrega: { bairro: "", cep: "0100" } }), "55", emitir);
    expect(r.apto).toBe(false); expect(r.documento).not.toHaveProperty("Entrega");
    expect(r.pendencias).toEqual(["Endereço de entrega: CEP deve conter oito dígitos.", "Endereço de entrega: bairro deve conter de 1 a 60 caracteres."]);
  });
  it("declara a operação interna e o local da entrega, preservando a observação de ST", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    expect(r.documento.Observacao).toBe("Operação interna, nos termos do art. 52, § 3º, do RICMS/SP: mercadoria entregue a consumidor final em Rua da Entrega Sintética, 20, Apto 5, Bairro Fictício, São Paulo/SP, CEP 01001-000.");
    preparar(["Imposto Recolhido por Substituição Tributária"]);
    const comSt = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    expect(comSt.documento.Observacao).toMatch(/^Imposto Recolhido por Substituição Tributária; Operação interna/);
  });
  it("a conferência antes do envio refaz a conta com o indicador da nota e chega ao mesmo documento", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    const c = r.documento.Cliente!;
    const refeito = await calcularPreviaPedido(tx, pedido(), "55", { ...semCpf, cpfRecebedor: cpfRecebedorFotografado(r.documento), indicadorIe: c.IndicadorIe, indicadorPresenca: r.documento.IndicadorPresenca });
    expect(refeito).toEqual(r);
    const semEntrega = await calcularPreviaPedido(tx, pedido({ cobranca: { inscricaoEstadual: "" } }), "55", semCpf);
    expect(cpfRecebedorFotografado(semEntrega.documento)).toBeUndefined();
  });
  it("uma preparação anterior à regra, com indicador 1, diverge e exige nova preparação", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", { ...emitir, indicadorIe: 1 });
    expect(r.documento.Cliente?.IndicadorIe).toBe(9); expect(r.documento.Cliente).not.toHaveProperty("Ie");
  });
  it("o documento passa na validação e chega ao emissor sem alteração", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    const payload = JSON.parse(JSON.stringify({ schema: "grazing.fiscal-saida", versao: 2, valores: { total: "165.00" }, tributacao: r }));
    expect(() => validarSnapshotBrasilNfe(payload, { cnpj: CNPJ_EMITENTE, ambiente: "PRODUCAO" })).not.toThrow();
    const enviado = prepararPayloadSnapshotBrasilNfeLocal({ id: "documento-sintetico", hashPayload: "b".repeat(64), versaoPedido: 1, payload } as never, 55, { cnpj: CNPJ_EMITENTE, ambiente: "PRODUCAO" });
    expect(enviado.payload).toMatchObject({ Cliente: { IndicadorIe: 9, Endereco: { Uf: "GO" } }, Observacao: expect.stringContaining("art. 52") });
    expect(JSON.stringify(enviado.payload)).not.toContain(IE_GO);
    expect(JSON.parse(serializarPayloadLocalBrasilNfe(enviado)).Entrega).toEqual(r.documento.Entrega);
  });
  it.each([
    ["documento incompleto", { CpfCnpj: "123" }], ["documento vazio, que o emissor omite", { CpfCnpj: "" }], ["documento ausente", { CpfCnpj: undefined }], ["sem nome", { Nome: "" }], ["sem endereço", { Endereco: undefined }],
  ])("a validação antes do envio recusa grupo G com %s", async (_caso, mudanca) => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    const payload = JSON.parse(JSON.stringify({ schema: "grazing.fiscal-saida", versao: 2, valores: { total: "165.00" }, tributacao: { ...r, documento: { ...r.documento, Entrega: { ...r.documento.Entrega, ...mudanca } } } }));
    expect(() => validarSnapshotBrasilNfe(payload, { cnpj: CNPJ_EMITENTE, ambiente: "PRODUCAO" })).toThrow();
  });
  it("endereço de cobrança incompleto continua bloqueando", async () => {
    const r = await calcularPreviaPedido(tx, pedido({ cobranca: { numero: "" } }), "55", emitir);
    expect(r.apto).toBe(false); expect(r.documento.Cliente).not.toHaveProperty("Endereco");
    expect(r.pendencias).toEqual(["Endereço fiscal de cobrança: numero deve conter de 1 a 60 caracteres."]);
  });
});

describe("casos vizinhos conservam o destinatário da cobrança", () => {
  it.each([
    ["contribuinte de São Paulo", { cobranca: { inscricaoEstadual: "123456789012", cep: "01002-000", cidade: "São Paulo", uf: "SP" } }, emitir],
    ["empresa de fora sem IE", { cobranca: { inscricaoEstadual: "" } }, emitir], ["retirada", { atendimento: "RETIRADA" }, emitir],
    ["entrega fora de São Paulo", { entrega: { cidade: "Goiânia", uf: "GO", cep: "74000-000" } }, emitir], ["revenda", {}, { ...emitir, consumidorFinal: false }],
  ])("%s não recebe o grupo G nem pede CPF", async (_caso, mudar, opcoes) => {
    const r = await calcularPreviaPedido(tx, pedido(mudar), "55", opcoes), semInformar = await calcularPreviaPedido(tx, pedido(mudar), "55", { ...opcoes, cpfRecebedor: undefined });
    expect(r.documento).not.toHaveProperty("Entrega"); expect(semInformar).toEqual(r); expect(r.pendencias).not.toContain(PENDENCIA_CPF_RECEBEDOR);
  });
  it("contribuinte de São Paulo mantém IE, indicador 1 e endereço da cobrança", async () => {
    const r = await calcularPreviaPedido(tx, pedido({ cobranca: { inscricaoEstadual: "123456789012", cep: "01002-000", logradouro: "Rua da Sede", cidade: "São Paulo", uf: "SP" } }), "55", emitir);
    expect(r.documento.Cliente).toMatchObject({ IndicadorIe: 1, Ie: "123456789012", Endereco: { Logradouro: "Rua da Sede", Uf: "SP" } }); expect(r.documento.Observacao).toBeUndefined();
  });
  it.each(["", "ISENTO"])("empresa de fora com IE %j continua com o endereço dela e indicador 9", async inscricaoEstadual => {
    const r = await calcularPreviaPedido(tx, pedido({ cobranca: { inscricaoEstadual } }), "55", { ...emitir, ...(inscricaoEstadual ? { indicadorIe: 2 as const } : {}) });
    expect(r.documento.Cliente).toMatchObject({ IndicadorIe: inscricaoEstadual ? 2 : 9, Endereco: { Uf: "GO" } }); expect(r.documento.Observacao).toBeUndefined();
  });
  it("retirada não entra na regra: levar a mercadoria para fora pode ser operação interestadual", async () => {
    const r = await calcularPreviaPedido(tx, pedido({ atendimento: "RETIRADA" }), "55", emitir);
    expect(r.documento.Cliente).toMatchObject({ IndicadorIe: 1, Ie: IE_GO, Endereco: { Uf: "GO" } }); expect(r.documento.Observacao).toBeUndefined();
  });
  it("entrega fora de São Paulo não entra na regra e segue para as regras da UF de destino", async () => {
    const r = await calcularPreviaPedido(tx, pedido({ entrega: { cidade: "Goiânia", uf: "GO", cep: "74000-000" } }), "55", emitir);
    expect(r.documento.Cliente).toMatchObject({ IndicadorIe: 1, Ie: IE_GO, Endereco: { Uf: "GO" } }); expect(s.calcular.mock.calls[0][0]).toMatchObject({ ufDestino: "GO", destinatario: "CONTRIBUINTE" });
  });
  it("compra para revenda não entra na regra", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "55", { ...emitir, consumidorFinal: false });
    expect(r.documento.Cliente).toMatchObject({ IndicadorIe: 1, Ie: IE_GO, Endereco: { Uf: "GO" } });
  });
  it("emitente de outra UF não usa a norma paulista", async () => {
    ufEmitente = "RJ"; preparar();
    const r = await calcularPreviaPedido(tx, pedido(), "55", emitir);
    expect(r.documento.Cliente).toMatchObject({ IndicadorIe: 1, Endereco: { Uf: "GO" } });
  });
  it("NFC-e continua bloqueada para contribuinte", async () => {
    const r = await calcularPreviaPedido(tx, pedido(), "65", emitir);
    expect(r.apto).toBe(false); expect(r.pendencias.join(" ")).toContain("NFC-e exige destinatário não contribuinte");
  });
});
