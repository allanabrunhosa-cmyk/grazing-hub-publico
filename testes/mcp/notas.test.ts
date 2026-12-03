import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const a = vi.hoisted(() => ({
  manifestar: vi.fn(), resumo: vi.fn(), aceitar: vi.fn(), editar: vi.fn(), tratar: vi.fn(), fornecedor: vi.fn(), chave: vi.fn(),
  nota: { id: "nota-ficticia", chaveAcesso: "1".repeat(44) } as null | { id: string; chaveAcesso: string },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { notaFiscalRecebida: { findUnique: vi.fn(async () => a.nota) } } }));
vi.mock("@/app/(protegido)/notas-fiscais/actions", () => ({ manifestarAction: a.manifestar, obterResumoCancelamentoNotaAction: a.resumo }));
vi.mock("@/app/(protegido)/notas-fiscais/aceitar-nota", () => ({ aceitarNotaAction: a.aceitar }));
vi.mock("@/app/(protegido)/notas-fiscais/editar-nota", () => ({ editarNotaAceitaAction: a.editar }));
vi.mock("@/app/(protegido)/notas-fiscais/tratamento-local-actions", () => ({ tratarOutraOperacaoNotaAction: a.tratar }));
vi.mock("@/app/(protegido)/notas-fiscais/conciliar-fornecedor-actions", () => ({ conciliarFornecedorNotaAction: a.fornecedor }));
vi.mock("@/app/(protegido)/notas-fiscais/importar-chave", () => ({ importarChaveAction: a.chave }));

import { EXECUTORES_NOTAS, conciliacaoDaEntrada } from "@/lib/mcp/notas-efeitos";
import { FUNCOES_NOTAS_MCP } from "@/lib/mcp/registro-notas";
import { FUNCOES_MCP, exigenciasDaFuncaoMcp } from "@/lib/mcp/catalogo";
import { permiteFuncaoMcp } from "@/lib/mcp/politica";

const funcao = (nome: string) => FUNCOES_MCP.find(f => f.nome === nome)!;
const efeitos = FUNCOES_NOTAS_MCP.filter(f => "posAprovacao" in f);
const preparar = (nome: string, dados: unknown) => FUNCOES_NOTAS_MCP.find(f => f.nome === nome)!.entrada.safeParse({ chave: `2026-12-03_${"a".repeat(20)}`, dados });
const conciliacao = { notaFiscalId: "nota-ficticia", localId: "local-ficticio", dataEntradaEstoque: "2026-12-01",
  itens: [{ notaFiscalItemId: "item-1", acao: "CONCILIAR", destino: "ESTOQUE", insumoId: "insumo-1", quantidade: "12.500", fatorConversao: "2.5", valorTotal: "100.10", modoCusto: "MEDIA" },
    { notaFiscalItemId: "item-2", acao: "CONCILIAR", destino: "USO_E_CONSUMO", categoriaFinanceiraId: "categoria-1", valorTotal: "20.00" }, { notaFiscalItemId: "item-3", acao: "IGNORAR" }],
  duplicatas: [{ id: "parcela-1", numero: "001", dataVencimento: "2026-12-30", valor: "120.10", formaPagamento: "CARTAO", cartaoCreditoId: "cartao-1", dataCompra: "2026-12-01", parcelaCartao: 1 }, { numero: "002", dataVencimento: "2027-01-30", valor: "0.00" }],
  distribuicaoDesconto: { modo: "PERSONALIZADO", itens: [{ numeroItem: 1, desconto: "1.50" }] } };
beforeEach(() => { for (const f of [a.manifestar, a.resumo, a.aceitar, a.editar, a.tratar, a.fornecedor, a.chave]) f.mockReset(); a.nota = { id: "nota-ficticia", chaveAcesso: "1".repeat(44) }; });

describe("catálogo MCP de notas fiscais", () => {
  it("ações da tela são efeitos enfileirados e executam direto, sem revisão humana", () => {
    expect(efeitos.map(f => f.nome).sort()).toEqual(["notas_aceitar", "notas_conciliar_fornecedor", "notas_corrigir_aceita", "notas_importar_chave", "notas_manifestar", "notas_tratar_outra_operacao"]);
    for (const f of efeitos) { expect(f, f.nome).toMatchObject({ escrita: true, confirmacao: false, externa: true, previaTransacional: true, destrutiva: f.acao === "editar" }); expect(Object.keys(EXECUTORES_NOTAS)).toContain(f.nome); }
    expect(FUNCOES_NOTAS_MCP.find(f => f.nome === "notas_manifestar")!.entrada.safeParse({ etapa: "PREPARAR", chave: `2026-12-03_${"a".repeat(20)}`, dados: { notaFiscalId: "n1", tipo: "CIENCIA_DA_OPERACAO" } }).success).toBe(false);
    for (const f of efeitos) { expect(funcao(f.nome).descricao, f.nome).toContain("sem revisão no HUB"); expect(f.entrada.safeParse({ etapa: "PREPARAR", chave: `2026-12-03_${"a".repeat(20)}`, dados: {} }).success, f.nome).toBe(false); }
    expect(Object.keys(EXECUTORES_NOTAS).sort()).toEqual(efeitos.map(f => f.nome).sort());
    for (const f of FUNCOES_NOTAS_MCP) expect(FUNCOES_MCP.some(x => x.nome === f.nome && x.escopo === `hub:v2:${f.nome}`), f.nome).toBe(true);
  });
  it("exige as mesmas permissões da tela de Notas fiscais", () => {
    expect(exigenciasDaFuncaoMcp(funcao("notas_manifestar"))).toEqual([{ recurso: "notas.manifestar", acao: "editar" }, { recurso: "notas", acao: "visualizar" }]);
    expect(exigenciasDaFuncaoMcp(funcao("notas_conciliar_fornecedor"))).toEqual([{ recurso: "notas.manifestar", acao: "editar" }, { recurso: "notas", acao: "visualizar" }, { recurso: "fornecedores", acao: "editar" }]);
    expect(exigenciasDaFuncaoMcp(funcao("notas_importar_chave"))).toEqual([{ recurso: "notas", acao: "adicionar" }, { recurso: "notas", acao: "editar" }]);
    const soLeitura = { admin: false, permissoes: { notas: ["visualizar"] }, excecoes: {} } as unknown as Parameters<typeof permiteFuncaoMcp>[0];
    expect(permiteFuncaoMcp(soLeitura, funcao("notas_detalhar"))).toBe(true);
    for (const f of FUNCOES_NOTAS_MCP.filter(f => f.escrita)) expect(permiteFuncaoMcp(soLeitura, funcao(f.nome)), f.nome).toBe(false);
    for (const f of FUNCOES_NOTAS_MCP) expect(permiteFuncaoMcp({ admin: true, permissoes: {}, excecoes: {} } as unknown as Parameters<typeof permiteFuncaoMcp>[0], funcao(f.nome)), f.nome).toBe(true);
  });
  it("contratos fechados: confirmação da operação só pelo aceite, justificativa e limites do domínio", () => {
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "CIENCIA_DA_OPERACAO" }).success).toBe(true);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "CONFIRMACAO_DA_OPERACAO" }).success).toBe(false);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "OPERACAO_NAO_REALIZADA" }).success).toBe(false);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "OPERACAO_NAO_REALIZADA", justificativa: "curta" }).success).toBe(false);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "OPERACAO_NAO_REALIZADA", justificativa: "Mercadoria não foi entregue." }).success).toBe(true);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "DESCONHECIMENTO_DA_OPERACAO", reversao: { motivo: "Compra não reconhecida pela loja." } }).success).toBe(true);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "CIENCIA_DA_OPERACAO", reversao: { motivo: "Compra não reconhecida pela loja." } }).success).toBe(false);
    expect(preparar("notas_manifestar", { notaFiscalId: "n1", tipo: "CIENCIA_DA_OPERACAO", chaveAcesso: "1".repeat(44) }).success).toBe(false);
    expect(preparar("notas_aceitar", conciliacao).success).toBe(true);
    expect(preparar("notas_aceitar", { ...conciliacao, itens: [{ notaFiscalItemId: "item-1", acao: "CONCILIAR", destino: "ESTOQUE", insumoId: "i", quantidade: "abc", valorTotal: "1.00", modoCusto: "MEDIA" }] }).success).toBe(false);
    expect(preparar("notas_aceitar", { ...conciliacao, itens: [{ notaFiscalItemId: "item-1", acao: "IGNORAR", insumoId: "i" }] }).success).toBe(false);
    expect(preparar("notas_corrigir_aceita", { ...conciliacao, versao: "f".repeat(64), motivo: "Quantidade lançada errada." }).success).toBe(true);
    expect(preparar("notas_corrigir_aceita", conciliacao).success).toBe(false);
    expect(preparar("notas_tratar_outra_operacao", { notaFiscalId: "n1", versao: 0, acao: "DEVOLUCAO", motivo: "Mercadoria devolvida ao fornecedor." }).success).toBe(false);
    expect(preparar("notas_tratar_outra_operacao", { notaFiscalId: "n1", versao: 0, acao: "DEVOLUCAO", dataDevolucao: "2026-12-01", motivo: "Mercadoria devolvida ao fornecedor." }).success).toBe(true);
    expect(preparar("notas_importar_chave", { chaveAcesso: "1".repeat(43) }).success).toBe(false);
    expect(preparar("notas_importar_chave", { chaveAcesso: "1".repeat(44) }).success).toBe(true);
    expect(preparar("notas_conciliar_fornecedor", { notaFiscalId: "n1", fornecedorId: "f1", versao: "a".repeat(64), campos: ["nome", "senha"] }).success).toBe(false);
  });
});

describe("executores: as ações da tela de Notas fiscais, com os dados aprovados", () => {
  it("converte a conciliação aprovada para o contrato da tela sem perder precisão", () => {
    expect(conciliacaoDaEntrada(conciliacao)).toEqual({ notaFiscalId: "nota-ficticia", localId: "local-ficticio", dataEntradaEstoque: "2026-12-01",
      itens: [{ notaFiscalItemId: "item-1", acao: "CONCILIAR", destino: "ESTOQUE", insumoId: "insumo-1", quantidade: 12.5, fatorConversao: 2.5, valorTotal: 100.1, modoCusto: "MEDIA" },
        { notaFiscalItemId: "item-2", acao: "CONCILIAR", destino: "USO_E_CONSUMO", categoriaFinanceiraId: "categoria-1", valorTotal: 20 }, { notaFiscalItemId: "item-3", acao: "IGNORAR" }],
      duplicatas: [{ id: "parcela-1", numero: "001", dataVencimento: "2026-12-30", valor: 120.1, formaPagamento: "CARTAO", cartaoCreditoId: "cartao-1", dataCompra: "2026-12-01", parcelaCartao: 1 }, { numero: "002", dataVencimento: "2027-01-30", valor: 0 }],
      distribuicaoDesconto: { modo: "PERSONALIZADO", itens: [{ numeroItem: 1, desconto: 1.5 }] } });
  });
  it("manifesta pela chave da nota guardada no HUB e devolve o protocolo", async () => {
    a.manifestar.mockResolvedValue({ sucesso: true, mensagem: "Evento registrado (fictício).", protocolo: "135000000000000" });
    expect(await EXECUTORES_NOTAS.notas_manifestar({ notaFiscalId: "nota-ficticia", tipo: "CIENCIA_DA_OPERACAO" })).toEqual({ sucesso: true, mensagem: "Evento registrado (fictício).", detalhes: { protocolo: "135000000000000", notaFiscalId: "nota-ficticia" } });
    expect(a.manifestar).toHaveBeenCalledExactlyOnceWith("1".repeat(44), "CIENCIA_DA_OPERACAO", undefined, undefined);
    expect(a.resumo).not.toHaveBeenCalled();
    a.nota = null;
    expect(await EXECUTORES_NOTAS.notas_manifestar({ notaFiscalId: "outra", tipo: "CIENCIA_DA_OPERACAO" })).toMatchObject({ sucesso: false });
    expect(a.manifestar).toHaveBeenCalledTimes(1);
  });
  it("recusa com reversão usa o token atual dos efeitos; sem efeitos não inventa confirmação", async () => {
    a.manifestar.mockResolvedValue({ sucesso: false, mensagem: "Rejeição fictícia.", protocolo: null });
    a.resumo.mockResolvedValueOnce({ resumo: { token: "token-atual" } });
    const dados = { notaFiscalId: "nota-ficticia", tipo: "OPERACAO_NAO_REALIZADA", justificativa: "Mercadoria não foi entregue.", reversao: { motivo: "Compra desfeita com o fornecedor." } };
    expect(await EXECUTORES_NOTAS.notas_manifestar(dados)).toMatchObject({ sucesso: false, mensagem: "Rejeição fictícia." });
    expect(a.manifestar).toHaveBeenLastCalledWith("1".repeat(44), "OPERACAO_NAO_REALIZADA", "Mercadoria não foi entregue.", { token: "token-atual", motivo: "Compra desfeita com o fornecedor." });
    a.resumo.mockResolvedValueOnce({ resumo: null });
    await EXECUTORES_NOTAS.notas_manifestar(dados);
    expect(a.manifestar).toHaveBeenLastCalledWith("1".repeat(44), "OPERACAO_NAO_REALIZADA", "Mercadoria não foi entregue.", undefined);
    a.resumo.mockResolvedValueOnce({ erro: "Sem permissão." });
    expect(await EXECUTORES_NOTAS.notas_manifestar(dados)).toEqual({ sucesso: false, mensagem: "Sem permissão." });
    expect(a.manifestar).toHaveBeenCalledTimes(2);
  });
  it("as demais ações repassam o desfecho real da tela, inclusive a recusa", async () => {
    a.aceitar.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ erro: "Preencha todos os itens antes de aceitar a nota." });
    expect((await EXECUTORES_NOTAS.notas_aceitar(conciliacao)).sucesso).toBe(true);
    expect(await EXECUTORES_NOTAS.notas_aceitar(conciliacao)).toEqual({ sucesso: false, mensagem: "Preencha todos os itens antes de aceitar a nota." });
    a.editar.mockResolvedValue({ ok: true });
    await EXECUTORES_NOTAS.notas_corrigir_aceita({ ...conciliacao, versao: "f".repeat(64), motivo: "Quantidade lançada errada." });
    expect(a.editar.mock.calls[0][0]).toMatchObject({ notaFiscalId: "nota-ficticia", versao: "f".repeat(64), motivo: "Quantidade lançada errada." });
    a.tratar.mockResolvedValue({ ok: true, versao: 3 });
    expect(await EXECUTORES_NOTAS.notas_tratar_outra_operacao({ notaFiscalId: "n1", versao: 2, acao: "IGNORAR", motivo: "Nota de simples remessa." })).toMatchObject({ sucesso: true, detalhes: { versao: 3 } });
    expect(a.tratar).toHaveBeenCalledExactlyOnceWith({ notaFiscalId: "n1", versao: 2, acao: "IGNORAR", motivo: "Nota de simples remessa." });
    a.fornecedor.mockResolvedValue({ fornecedor: { id: "f1", nome: "Fornecedor fictício", memorizado: true } });
    expect(await EXECUTORES_NOTAS.notas_conciliar_fornecedor({ notaFiscalId: "n1", fornecedorId: "f1", versao: "a".repeat(64), campos: ["nome"] })).toMatchObject({ sucesso: true, detalhes: { fornecedorId: "f1" } });
    expect(a.fornecedor).toHaveBeenCalledExactlyOnceWith({ notaId: "n1", fornecedorId: "f1", versao: "a".repeat(64), campos: ["nome"] });
    a.chave.mockResolvedValue({ erro: "Não foi possível consultar a nota." });
    expect(await EXECUTORES_NOTAS.notas_importar_chave({ chaveAcesso: "1".repeat(44) })).toEqual({ sucesso: false, mensagem: "Não foi possível consultar a nota." });
  });
});
