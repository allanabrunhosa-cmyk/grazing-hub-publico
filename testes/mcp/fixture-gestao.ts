import type { DadosAdministracaoMcp } from "@/lib/mcp/administracao";
import { ESCOPOS_GERENCIAIS } from "@/lib/mcp/catalogo";
const data = "2026-10-07T12:00:00.000Z";
export const dadosMcpFicticios: DadosAdministracaoMcp = {
  endereco: "https://hub.example.invalid/api/mcp", ambiente: "Prévia isolada — dados fictícios", ativo: false, configurado: true, diagnostico: null, diagnosticadoEm: null,
  clientes: [{ id: "20000000-0000-4000-8000-000000000001", nome: "Cliente de demonstração", redirectUris: ["https://cliente.example.invalid/callback"], ativo: true }],
  usuarios: [{ id: "pessoa-ficticia", nome: "Pessoa fictícia", perfilAcesso: { nome: "Atendimento" } }],
  perfis: [{ id: "perfil-atendimento", nome: "Atendimento", sistema: null, permissoes: { "vendas.pedidos": ["visualizar", "adicionar"], "vendas.clientes": ["visualizar"] } }, { id: "perfil-financeiro", nome: "Financeiro gerencial", sistema: null, permissoes: { "financeiro.dre": ["visualizar"], "financeiro.fluxo": ["visualizar"], "financeiro.bancario": ["visualizar"] } }],
  autorizacoes: [{ id: "30000000-0000-4000-8000-000000000001", nome: "Análises financeiras", clienteId: "20000000-0000-4000-8000-000000000001", clienteNome: "Cliente de demonstração", usuarioId: "pessoa-ficticia", usuarioNome: "Pessoa fictícia", perfilNome: "Atendimento", lojaId: "singleton", lojaNome: "Empresa fictícia", perfilAcessoId: null, perfilConexaoNome: null, excecoes: {}, autoaprovacao: { ativa: false, limite: "5000.00" }, autoaprovacaoPedidosSite: false, detalhesFinanceiros: false, escopos: ESCOPOS_GERENCIAIS, efetivos: [], disponiveis: ESCOPOS_GERENCIAIS, permitidos: ESCOPOS_GERENCIAIS, restricoes: { contas: null, lancamentos: null }, situacao: "PREPARADA", versao: 0, createdAt: data, ultimoUsoEm: null }],
  administrador: false, autoaprovacoes: null, autoaprovaveis: ["financeiro_baixar_lancamento", "financeiro_estornar_baixa", "extrato_conciliar"], autoaprovaveisPedidosSite: ["pedidos_confirmar"],
  eventos: [], totalEventos: 0, pagina: 1, filtros: { pagina: 1 },
};
/** Cenário fictício com acesso ativo, conexões em situações distintas, diagnóstico e eventos. */
export const dadosMcpFicticiosEmUso: DadosAdministracaoMcp = {
  ...dadosMcpFicticios, ativo: true, diagnosticadoEm: data, administrador: true,
  autoaprovacoes: { total: 2, pagina: 1, filtros: { conexao: "", de: "", ate: "" }, registros: [
    { id: "execucao-1", createdAt: data, autorizacaoId: "30000000-0000-4000-8000-000000000001", conexaoNome: "Análises financeiras", ferramenta: "financeiro_estornar_baixa", lancamentoIds: ["titulo-ficticio-1"], valor: "1250.00", limite: "5000.00", motivo: "Baixa lançada na conta errada; refazer na conta corrente", antes: "Lançamento baixado em 15/10/2026", depois: "Lançamento pendente" },
    { id: "execucao-2", createdAt: data, autorizacaoId: "30000000-0000-4000-8000-000000000001", conexaoNome: "Análises financeiras", ferramenta: "extrato_conciliar", lancamentoIds: ["titulo-ficticio-2", "titulo-ficticio-3"], valor: "348.90", limite: "5000.00", motivo: "Débito do extrato confere com os dois títulos", antes: "Lançamento pendente; Lançamento pendente; Extrato não conciliado", depois: "Lançamento baixado em 07/10/2026, conciliado; Lançamento baixado em 07/10/2026, conciliado; Extrato conciliado" },
  ] },
  diagnostico: { banco: "OK", empresa: "OK", permissoes: "CENTRAIS", descoberta: "OK", metadadosHttp: "OK", bloqueioSemToken: "FALHA", acesso: "ATIVO", consultaFinanceira: "NAO_EXECUTADA", clienteExterno: "NAO_TESTADO" },
  autorizacoes: [
    { ...dadosMcpFicticios.autorizacoes[0], situacao: "ATIVA", efetivos: ESCOPOS_GERENCIAIS, ultimoUsoEm: data, autoaprovacao: { ativa: true, limite: "5000.00" }, detalhesFinanceiros: true },
    { ...dadosMcpFicticios.autorizacoes[0], id: "30000000-0000-4000-8000-000000000002", nome: "Conexão suspensa de demonstração", situacao: "SUSPENSA" },
    { ...dadosMcpFicticios.autorizacoes[0], id: "30000000-0000-4000-8000-000000000003", nome: "Conexão revogada de demonstração", situacao: "REVOGADA" },
  ],
  eventos: [
    { id: "evento-1", createdAt: data, usuarioId: "pessoa-ficticia", clienteId: "20000000-0000-4000-8000-000000000001", autorizacaoId: "30000000-0000-4000-8000-000000000001", acao: "FERRAMENTA", ferramenta: "financeiro_dre", resultado: "OK", duracaoMs: 182, correlacao: "correlacao-ficticia-1" },
    { id: "evento-2", createdAt: data, usuarioId: null, clienteId: null, autorizacaoId: null, acao: "AUTENTICACAO", ferramenta: null, resultado: "invalid_token", duracaoMs: 4, correlacao: "correlacao-ficticia-2" },
  ] as DadosAdministracaoMcp["eventos"],
  totalEventos: 2,
};
