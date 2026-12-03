import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const acoes = vi.hoisted(() => new Proxy({} as Record<string, ReturnType<typeof import("vitest")["vi"]["fn"]>>, { get: (alvo, nome: string) => nome === "then" ? undefined : (alvo[nome] ??= vi.fn(async () => ({ ok: true }))), has: () => true }));
vi.mock("@/app/(protegido)/rh/actions", () => acoes);
const servicos = vi.hoisted(() => ({ admissoes: vi.fn(async () => []), detalhe: vi.fn(), desligamentos: vi.fn(async () => []), dados: vi.fn(), cargos: vi.fn(async () => []), enfileirar: vi.fn(async () => ({ id: "operacao-ficticia", estado: "PENDENTE", mensagem: "Enfileirado." })) }));
vi.mock("@/lib/rh/colaboradores", () => ({ consultarCargos: servicos.cargos, consultarColaboradores: vi.fn(async () => []), consultarDadosColaborador: servicos.dados }));
vi.mock("@/lib/rh/admissoes", () => ({ consultarAdmissoes: servicos.admissoes, detalheAdmissao: servicos.detalhe }));
vi.mock("@/lib/rh/escalas", () => ({ consultarEscala: vi.fn(), consultarFolgas: vi.fn(), previaDoMes: vi.fn() }));
vi.mock("@/lib/rh/desligamentos", () => ({ consultarDesligamentos: servicos.desligamentos, detalheDesligamento: vi.fn(async () => null) }));
vi.mock("@/lib/rh/plantao", () => ({ consultarFreelancers: vi.fn(), consultarQuadro: vi.fn(), historicoPlantao: vi.fn() }));
vi.mock("@/lib/rh/configuracoes", () => ({ consultarConfiguracaoRh: vi.fn() }));
vi.mock("@/lib/mcp/efeito-externo", () => ({ enfileirarEfeitoExterno: servicos.enfileirar }));

import { EXECUTORES_RH } from "@/lib/mcp/rh-efeitos";
import { ADAPTADORES_RH } from "@/lib/mcp/rh";
import { FUNCOES_RH_MCP } from "@/lib/mcp/registro-rh";
import { FUNCOES_MCP, exigenciasDaFuncaoMcp } from "@/lib/mcp/catalogo";
import { permiteFuncaoMcp } from "@/lib/mcp/politica";

const funcao = (nome: string) => FUNCOES_MCP.find(f => f.nome === nome)!;
const efeitos = FUNCOES_RH_MCP.filter(f => "posAprovacao" in f);
const chave = `2026-12-03_${"a".repeat(20)}`;
type Sessao = Parameters<typeof permiteFuncaoMcp>[0];
const sessao = (permissoes: Record<string, string[]>, admin = false) => ({ admin, permissoes, excecoes: {} }) as unknown as Sessao;
const ambiente = (s: Sessao, restricoes = { contas: null as string[] | null, lancamentos: null as string[] | null }) => ({ sessao: s, acesso: { restricoes }, chave: "", operacaoId: "operacao-ficticia" }) as unknown as Parameters<typeof ADAPTADORES_RH.rh_folgas>[1];
beforeEach(() => { for (const f of Object.values(acoes)) f.mockClear(); for (const f of Object.values(servicos)) f.mockClear(); });

describe("catálogo MCP de RH", () => {
  it("toda função de RH está no catálogo, com adaptador, e toda escrita tem executor", () => {
    expect(FUNCOES_RH_MCP).toHaveLength(47);
    for (const f of FUNCOES_RH_MCP) { expect(funcao(f.nome), f.nome).toMatchObject({ modulo: "RH", escopo: `hub:v2:${f.nome}` }); expect(typeof ADAPTADORES_RH[f.nome], f.nome).toBe("function"); expect(f.recurso.startsWith("rh."), f.nome).toBe(true); }
    expect(FUNCOES_RH_MCP.filter(f => !f.escrita).every(f => !("posAprovacao" in f))).toBe(true);
    expect(Object.keys(EXECUTORES_RH).sort()).toEqual(efeitos.map(f => f.nome).sort());
    for (const f of efeitos) expect(f, f.nome).toMatchObject({ escrita: true, externa: true, previaTransacional: true });
  });
  it("o que não tem volta ou alcança outra pessoa pede revisão humana; o restante avisa que executa direto", () => {
    expect(efeitos.filter(f => f.confirmacao).map(f => f.nome).sort()).toEqual(["rh_admissao_abrir", "rh_admissao_cancelar", "rh_admissao_concluir", "rh_admissao_dispensar_aso", "rh_admissao_reenviar_link", "rh_admissao_remover_arquivo", "rh_ausencia_remover",
      "rh_configuracao_salvar", "rh_desligamento_abrir", "rh_desligamento_avancar_etapa", "rh_desligamento_cancelar", "rh_desligamento_criar_entrega", "rh_desligamento_reabrir", "rh_desligamento_remover_anexo", "rh_desligamento_revogar_entrega",
      "rh_escala_gerar", "rh_feriado_remover", "rh_plantao_pagar", "rh_plantao_reabrir"]);
    for (const f of efeitos) expect(funcao(f.nome).descricao.includes("sem revisão no HUB"), f.nome).toBe(!f.confirmacao);
  });
  it("permissões: leitura não escreve, dados pessoais e prévia exigem o recurso próprio, administrador pode tudo", () => {
    const leitor = sessao({ "rh.colaboradores": ["visualizar"], "rh.escalas": ["visualizar"], "rh.folgas": ["visualizar"] });
    expect(permiteFuncaoMcp(leitor, funcao("rh_colaboradores"))).toBe(true);
    expect(permiteFuncaoMcp(leitor, funcao("rh_colaborador_dados"))).toBe(false);
    expect(permiteFuncaoMcp(leitor, funcao("rh_escala"))).toBe(true);
    expect(permiteFuncaoMcp(leitor, funcao("rh_escala_previa"))).toBe(false);
    for (const f of efeitos) expect(permiteFuncaoMcp(leitor, funcao(f.nome)), f.nome).toBe(false);
    expect(exigenciasDaFuncaoMcp(funcao("rh_colaborador_dados"))).toEqual([{ recurso: "rh.colaboradores.dados", acao: "visualizar" }, { recurso: "rh.colaboradores", acao: "visualizar" }]);
    expect(exigenciasDaFuncaoMcp(funcao("rh_desligamento_reabrir"))).toEqual([{ recurso: "rh.desligamentos.reabrir", acao: "editar" }]);
    for (const f of FUNCOES_RH_MCP) expect(permiteFuncaoMcp(sessao({}, true), funcao(f.nome)), f.nome).toBe(true);
  });
  it("contratos fechados: campo extra, hora, mês e versão fora do domínio são recusados", () => {
    const entrada = (nome: string, dados: unknown, etapa = false) => FUNCOES_RH_MCP.find(f => f.nome === nome)!.entrada.safeParse({ ...(etapa ? { etapa: "PREPARAR" } : {}), chave, dados }).success;
    expect(entrada("rh_cargo_salvar", { nome: "Cozinheiro", setor: "Cozinha", exigeRegulamento: false, ativo: true })).toBe(true);
    expect(entrada("rh_cargo_salvar", { nome: "Cozinheiro", setor: "Cozinha", exigeRegulamento: false, ativo: true, salario: 1 })).toBe(false);
    expect(entrada("rh_colaborador_salvar", { nome: "Pessoa Fictícia", cargoId: "c1", dataAdmissao: "2026-01-05" })).toBe(true);
    expect(entrada("rh_colaborador_salvar", { id: "p1", nome: "Pessoa Fictícia", cargoId: "c1", dataAdmissao: "2026-01-05" })).toBe(false);
    expect(entrada("rh_colaborador_salvar", { nome: "Pessoa Fictícia", cargoId: "c1", dataAdmissao: "2026-01-05", status: "DESLIGADO" })).toBe(false);
    expect(entrada("rh_escala_ajustar_dia", { colaboradorId: "p1", data: "2026-12-10", tipo: "FOLGA", horaEntrada: "", horaSaida: "", nota: "" })).toBe(true);
    expect(entrada("rh_escala_ajustar_dia", { colaboradorId: "p1", data: "2026-12-10", tipo: "TRABALHO", horaEntrada: "25:00", horaSaida: "", nota: "" })).toBe(false);
    expect(entrada("rh_banco_horas_lancar", { colaboradorId: "p1", minutos: 0, motivo: "Ajuste fictício" })).toBe(false);
    expect(entrada("rh_plantao_pagar", { id: "q1", versao: 2, valorCentavos: 15000 }, true)).toBe(true);
    expect(entrada("rh_plantao_pagar", { id: "q1", versao: 2, valorCentavos: 15000 })).toBe(false);
    expect(entrada("rh_escala_gerar", { mes: "2026-13", hash: "a".repeat(64) }, true)).toBe(false);
    expect(FUNCOES_RH_MCP.find(f => f.nome === "rh_escala")!.entrada.safeParse({ mes: "2026-12" }).success).toBe(true);
  });
});

describe("adaptadores MCP de RH", () => {
  const admin = sessao({}, true);
  it("escrita só enfileira; conexão com restrição financeira não acessa o RH", async () => {
    const dados = { id: "f1" };
    expect(await ADAPTADORES_RH.rh_feriado_remover(dados, ambiente(admin))).toEqual({ efeito: { id: "operacao-ficticia", estado: "PENDENTE", mensagem: "Enfileirado." } });
    expect(servicos.enfileirar).toHaveBeenCalledExactlyOnceWith("rh_feriado_remover", dados, expect.anything());
    expect(Object.values(acoes).every(f => f.mock.calls.length === 0)).toBe(true);
    await expect(ADAPTADORES_RH.rh_feriado_remover(dados, ambiente(admin, { contas: ["c1"], lancamentos: null }))).rejects.toMatchObject({ status: 403 });
    await expect(ADAPTADORES_RH.rh_colaboradores({}, ambiente(admin, { contas: null, lancamentos: [] }))).rejects.toMatchObject({ status: 403 });
  });
  it("consultas não disparam manutenção com escrita e escondem dados pessoais sem a permissão", async () => {
    await ADAPTADORES_RH.rh_admissoes({}, ambiente(admin));
    expect(servicos.admissoes).toHaveBeenCalledWith({ manutencao: false });
    await ADAPTADORES_RH.rh_desligamentos({}, ambiente(admin));
    expect(servicos.desligamentos).toHaveBeenCalledWith({ manutencao: false });
    servicos.detalhe.mockResolvedValue({ id: "a1", nome: "Pessoa Fictícia", celular: "11999990000", email: "pessoa@exemplo.test", dados: { pis: "000" } });
    const semDados = sessao({ "rh.admissoes": ["visualizar"] });
    expect(await ADAPTADORES_RH.rh_admissoes({ id: "a1" }, ambiente(semDados))).toEqual({ id: "a1", nome: "Pessoa Fictícia", celular: "", email: "", dados: {} });
    expect(servicos.detalhe).toHaveBeenLastCalledWith("a1", false);
    expect(await ADAPTADORES_RH.rh_admissoes({ id: "a1" }, ambiente(admin))).toMatchObject({ email: "pessoa@exemplo.test", dados: { pis: "000" } });
    servicos.dados.mockResolvedValue(null);
    await expect(ADAPTADORES_RH.rh_colaborador_dados({ id: "x" }, ambiente(admin))).rejects.toMatchObject({ status: 404 });
    await expect(ADAPTADORES_RH.rh_colaborador_dados({ id: "x" }, ambiente(sessao({ "rh.colaboradores.dados": ["visualizar"] })))).rejects.toMatchObject({ status: 403 });
    await expect(ADAPTADORES_RH.rh_desligamentos({ id: "x" }, ambiente(admin))).rejects.toMatchObject({ status: 404 });
  });
});

describe("executores MCP de RH", () => {
  const c = { operacaoId: "0b6f0a52-1111-4222-8333-444455556666" };
  it("chamam a ação da tela com os mesmos argumentos e devolvem só identificadores", async () => {
    acoes.salvarCargoAction.mockResolvedValueOnce({ ok: true, id: "cargo-1", segredo: "x" });
    const cargo = { nome: "Cozinheiro", setor: "Cozinha", exigeRegulamento: false, ativo: true };
    expect(await EXECUTORES_RH.rh_cargo_salvar(cargo, c)).toEqual({ sucesso: true, mensagem: "Cargo salvo.", detalhes: { id: "cargo-1" } });
    expect(acoes.salvarCargoAction).toHaveBeenCalledExactlyOnceWith(cargo);
    await EXECUTORES_RH.rh_folga_decidir({ id: "p1", versao: 3, acao: "APROVAR", motivo: "" }, c);
    expect(acoes.decidirPedidoFolgaAction).toHaveBeenCalledExactlyOnceWith("p1", 3, "APROVAR", "");
    await EXECUTORES_RH.rh_desligamento_valores({ id: "d1", versao: 2, valorLiquidoCentavos: 100000, multaFgtsCentavos: null, prazoInformado: "", chavePix: "" }, c);
    expect(acoes.salvarValoresDesligamentoAction).toHaveBeenCalledExactlyOnceWith("d1", 2, { valorLiquidoCentavos: 100000, multaFgtsCentavos: null, prazoInformado: "", chavePix: "" });
    await EXECUTORES_RH.rh_plantao_pagar({ id: "q1", versao: 2, valorCentavos: 15000 }, c);
    expect(acoes.pagarQuadroPlantaoAction).toHaveBeenCalledExactlyOnceWith("q1", 2, 15000);
  });
  it("conclusão de admissão e avanço de etapa usam a operação do MCP como chave de idempotência", async () => {
    await EXECUTORES_RH.rh_admissao_concluir({ id: "a1", versao: 4 }, c);
    expect(acoes.concluirAdmissaoAction).toHaveBeenCalledExactlyOnceWith("a1", 4, c.operacaoId);
    await EXECUTORES_RH.rh_desligamento_avancar_etapa({ id: "d1", versao: 2, etapa: "PAGAMENTO" }, c);
    expect(acoes.avancarEtapaDesligamentoAction).toHaveBeenCalledExactlyOnceWith("d1", 2, "PAGAMENTO", c.operacaoId);
    expect(/^[a-zA-Z0-9-]{8,80}$/.test(c.operacaoId)).toBe(true);
  });
  it("link público nunca volta para a conexão; recusa da tela vira falha com o motivo", async () => {
    const link = { url: "https://exemplo.test/admissao#segredo", caminho: "/admissao#segredo", expiraEm: "2026-12-10T00:00:00.000Z" };
    acoes.abrirAdmissaoAction.mockResolvedValueOnce({ ok: true, id: "a1", link, emailEnviado: false, avisoEmail: "Sem e-mail cadastrado: envie o link pelo WhatsApp." });
    const aberta = await EXECUTORES_RH.rh_admissao_abrir({ nome: "Pessoa Fictícia", celular: "", email: "", cpf: "", cargoId: "c1", salarioCentavos: 200000, tipoContrato: "CLT", dataAdmissao: "2026-12-15", jornada: {}, gerarLink: true }, c);
    expect(JSON.stringify(aberta)).not.toContain("segredo");
    expect(aberta).toMatchObject({ sucesso: true, detalhes: { id: "a1", emailEnviado: false } });
    expect(aberta.mensagem).toContain("entregue-o pela tela do HUB");
    acoes.criarEntregaDesligamentoAction.mockResolvedValueOnce({ ok: true, link, emailEnviado: true, avisoEmail: "" });
    expect(JSON.stringify(await EXECUTORES_RH.rh_desligamento_criar_entrega({ id: "d1", versao: 1, chaves: ["TRCT"] }, c))).not.toContain("segredo");
    acoes.salvarFeriadoAction.mockResolvedValueOnce({ erro: "Já existe feriado nesta data." });
    expect(await EXECUTORES_RH.rh_feriado_salvar({ data: "2026-12-25", nome: "Natal", tipo: "NACIONAL", empresaFecha: true }, c)).toEqual({ sucesso: false, mensagem: "Já existe feriado nesta data." });
  });
});
