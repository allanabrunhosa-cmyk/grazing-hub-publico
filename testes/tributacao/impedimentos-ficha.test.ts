import { expect, it } from "vitest";
import { listarImpedimentosFicha, type OpcaoFicha } from "@/lib/tributacao/impedimentos-ficha";
import type { ClassificacaoFiscal, DadosVersaoFiscal, RegraFiscal, VersaoFiscalDto } from "@/lib/tributacao/tipos";
// Cenário sintético de revenda com ICMS-ST; não representa produto ou enquadramento real.
const ctx = { data: "2026-12-17", modelo: "65", ufDestino: "SP", destinatario: "CONSUMIDOR_FINAL" } as const;
const produto = { id: "bebida", nome: "Bebida fictícia", unidade: "UN" };
const v = (tipo: VersaoFiscalDto["tipo"], chave: string, dados: unknown): VersaoFiscalDto => ({ id: `${tipo}-${chave}`, tipo, chave, versao: 1, vigenciaInicio: "2026-01-01", status: "ATIVO", dados: dados as DadosVersaoFiscal, justificativa: "Teste sintético", fontes: ["teste"], criadoPorNome: "Fictício", createdAt: "2026-01-01T00:00:00Z", hash: "h" });
const t = (cst: string) => ({ cst, aliquota: null, reducaoBase: "0", modalidade: "SEM_DESTAQUE", justificativa: "Teste sintético" });
const classe: ClassificacaoFiscal = { produtoId: "bebida", grupo: null, grupoFiscalId: "g", natureza: "REVENDA", tratamento: "NORMAL", ncm: "22021000", origem: "0", cest: "0301001", unidade: "UN", gtin: "SEM GTIN", estado: "CONFIRMADO", evidencias: ["Teste sintético"], pendencias: [] };
const regra = { estabelecimento: "singleton", regime: "SIMPLES_NACIONAL", operacao: "VENDA", ufDestino: "SP", destinatario: "CONSUMIDOR_FINAL", grupo: null, produtoId: "bebida", natureza: null, ncm: null, cfop: "5405", csosn: "500", icms: t("60"), pis: t("06"), cofins: t("06"), ipi: null, st: "RETIDO_ANTERIORMENTE", evidenciaSt: "Comprovação sintética", cest: "0301001", segregacaoReceita: "VENDA", reforma: null, seletivo: "NAO_APLICAVEL" } as RegraFiscal;
const tab = (tabela: string, codigos: string[], extra = {}) => v("TABELA", tabela, { tabela, referencia: "Sintética", completa: false, linhas: codigos.map(codigo => ({ codigo, descricao: "Sintética", ...extra })) });
const versoes = (cest = ["0301001"], c = classe) => [v("PERFIL", "singleton", { estabelecimento: "singleton", cnpj: "12345678000195", uf: "SP", codigoMunicipio: "3550308", inscricaoEstadual: "123456789012", regime: "SIMPLES_NACIONAL", crt: 1, confirmado: true, evidenciaEnquadramento: "Sintética", modelos: ["55", "65"], emissor: "BRASIL_NFE", reforma: "DISPENSADO_SIMPLES_2026", beneficioOpcional: null }), v("CLASSIFICACAO", "bebida", c), v("REGRA", "r", regra), tab("NCM", ["22021000"]), tab("CFOP", ["5405"]), tab("CSOSN", ["500"]), tab("CST_ICMS", ["60"]), tab("CST_PIS_COFINS", ["06"]), tab("CEST", cest, { ncm: ["22021000"] })];
const opcao = (extra: Partial<OpcaoFicha> = {}): OpcaoFicha => ({ id: "sabor", nome: "Sabor fictício", preco: "0", produtoId: "garrafa", unidade: "UN", grupoId: "sabores", grupoTipo: "OPCAO", ...extra });

it("ficha completa com sabores sem acréscimo não tem impedimento", () => { expect(listarImpedimentosFicha(produto, [opcao(), opcao({ id: "outro", nome: "Outro" })], ctx, versoes())).toEqual([]); });
it("CEST fora da tabela da emissão vira um único aviso compreensível", () => {
  const r = listarImpedimentosFicha(produto, [opcao()], ctx, versoes(["0302101"]));
  expect(r).toHaveLength(1); expect(r[0]).toContain("O CEST 0301001 ainda não está na tabela fiscal");
});
it("adicional sem tratamento é apontado pelo nome, sem atribuir o problema ao sabor", () => {
  const r = listarImpedimentosFicha(produto, [opcao(), opcao({ id: "extra", nome: "Extra fictício", grupoTipo: "EXTRAS", preco: "5" })], ctx, versoes());
  expect(r).toHaveLength(1); expect(r[0]).toMatch(/^Extra fictício: /);
});
it("produto sem ficha salva, kit ou serviço não recebe conferência parcial", () => {
  expect(listarImpedimentosFicha(produto, [], ctx, versoes().filter(x => x.tipo !== "CLASSIFICACAO"))).toEqual([]);
  expect(listarImpedimentosFicha(produto, [], ctx, versoes(undefined, { ...classe, tratamento: "KIT_COMPOSTO" }))).toEqual([]);
});
it("receita registrada na análise não gera aviso falso", () => {
  const c = { ...classe, fotografiaTecnica: { algoritmo: "grazing.receita-fiscal.v1", principalHash: "h", materiais: { algoritmo: "grazing.material-fiscal.v1", insumos: [] } } } as unknown as ClassificacaoFiscal;
  expect(listarImpedimentosFicha(produto, [], ctx, versoes(undefined, c))).toEqual([]);
});
