import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {}, bancoPrincipal: {} }));
vi.mock("@/lib/session", () => ({}));
import { regraDoProdutoComCampos } from "@/lib/tributacao/edicao-simples";
import { regrasDaOperacao } from "@/lib/tributacao/ficha";
import type { ClassificacaoFiscal, ContextoFiscal, PerfilFiscal, RegraFiscal, VersaoFiscalDto } from "@/lib/tributacao/tipos";

// Cenário sintético: nenhum valor representa regra homologada ou produto real.
const perfil = { estabelecimento: "loja-ficticia", regime: "SIMPLES_NACIONAL", crt: 1, uf: "SP" } as PerfilFiscal;
const classe = { produtoId: "produto", grupo: null, grupoFiscalId: "grupo", natureza: "PREPARADO", ncm: "49090000" } as ClassificacaoFiscal;
const campos = { cfop: "5101", csosn: "102", pis: "49", cofins: "49" };
const tela = { modelo: "65", ufDestino: "SP", destinatario: "CONSUMIDOR_FINAL" } as const;
const versao = (dados: RegraFiscal): VersaoFiscalDto => ({ id: "r1", tipo: "REGRA", chave: "produto-produto-SP-F-65", versao: 1, vigenciaInicio: "2026-01-01", status: "ATIVO", dados, justificativa: "Sintética", fontes: [], criadoPorNome: "Fictício", createdAt: "2026-01-01T00:00:00Z", hash: "h" });
const operacao = (modelo: "55" | "65"): ContextoFiscal => ({ data: "2026-12-01", estabelecimento: perfil.estabelecimento, ufDestino: "SP", destinatario: "CONSUMIDOR_FINAL", modelo, operacao: "VENDA" });

it("primeira regra do produto, salva com a tela em NFC-e, vale também para NF-e", () => {
  const r = regraDoProdutoComCampos(undefined, campos, perfil, tela, "produto");
  expect(r).toMatchObject({ produtoId: "produto", cfop: "5101", csosn: "102", grupo: null, grupoFiscalId: null, ncm: null, natureza: null });
  expect(r.modelo).toBeUndefined();
  for (const modelo of ["55", "65"] as const) expect(regrasDaOperacao([versao(r)], classe, "produto", operacao(modelo), perfil).efetiva?.id).toBe("r1");
});
it("exceção derivada de regra restrita a um modelo conserva esse alcance", () => {
  const base = { ...regraDoProdutoComCampos(undefined, campos, perfil, tela, "outro"), produtoId: null, grupoFiscalId: "grupo", modelo: "55" } as RegraFiscal;
  expect(regraDoProdutoComCampos(base, campos, perfil, tela, "produto").modelo).toBe("55");
});
