// Ações simuladas da prévia do RH: nada é gravado. Dados fictícios.
const ok = async () => ({ ok: true as const });
export const salvarCargoAction = ok, salvarColaboradorAction = ok, salvarDadosAdmissaoAction = ok, removerArquivoAdmissaoAction = ok, enviarCadastroPeloRhAction = ok,
  dispensarAsoAction = ok, atualizarVagaAction = ok, cancelarAdmissaoAction = ok;
export const dadosColaboradorAction = async () => ({ cpf: "52998224725", cpfMascarado: "***.***.247-**", email: "ana@example.invalid", celular: "11999990000", salarioCentavos: 210000, tipoContrato: "INDETERMINADO", dataDesligamento: null, observacao: "", dados: { banco: { pixTipo: "Celular", pixChave: "11999990000" }, emergencia: { nome: "José Exemplo", telefone: "11988880000" } } });
const link = { link: { url: "https://grazinghub.com.br/admissao#link-ficticio-de-demonstracao", caminho: "/admissao#link-ficticio", expiraEm: "2026-12-09T13:00:00.000Z" }, emailEnviado: true, avisoEmail: "" };
export const abrirAdmissaoAction = async () => ({ ok: true as const, id: "admissaoficticia1", ...link });
export const reenviarLinkAction = async () => ({ ok: true as const, ...link });
export const concluirAdmissaoAction = async () => ({ ok: true as const, pendencias: [], colaboradorId: "colaboradorficticio1" });
export const salvarRegraEscalaAction = ok, ajustarDiaEscalaAction = ok, gerarEscalaAction = ok, salvarFeriadoAction = ok, removerFeriadoAction = ok, registrarAusenciaAction = ok, removerAusenciaAction = ok,
  registrarPedidoFolgaAction = ok, decidirPedidoFolgaAction = ok, cancelarPedidoFolgaAction = ok, lancarBancoHorasAction = ok, conferirCreditoFeriadoAction = ok;
export const previaEscalaAction = async (mes: string, cheia: string[]) => ({ ok: true as const, mes, hash: "previa-ficticia", pessoas: 3, gravar: 93, preservados: 1, bloqueados: 10, passados: 0, semRegra: ["Davi Exemplo"], creditos: cheia.length ? 3 : 2,
  avisos: [{ colaborador: "Ana Exemplo", mensagem: "7 dias seguidos de trabalho", inicio: "2026-12-08", fim: "2026-12-14" }] });
export const abrirDesligamentoAction = async () => ({ ok: true as const, id: "desligamentoficticio1" });
export const salvarCondicoesDesligamentoAction = ok, salvarValoresDesligamentoAction = ok, registrarPedidoContadorAction = ok, cancelarDesligamentoAction = ok, reabrirDesligamentoAction = ok, removerAnexoDesligamentoAction = ok, revogarEntregaDesligamentoAction = ok;
export const avancarEtapaDesligamentoAction = async () => ({ ok: true as const, bloqueios: [] as { codigo: string; mensagem: string }[] });
export const criarEntregaDesligamentoAction = async () => ({ ok: true as const, link: { url: "https://grazinghub.com.br/receber-rescisao#link-ficticio-de-demonstracao", caminho: "/receber-rescisao#link-ficticio", expiraEm: "2026-12-16T13:00:00.000Z" }, emailEnviado: true, avisoEmail: "" });
export const salvarConfiguracaoRhAction = ok;
export const salvarFreelancerAction = ok, salvarQuadroPlantaoAction = ok, reabrirQuadroPlantaoAction = ok, pagarQuadroPlantaoAction = ok;
