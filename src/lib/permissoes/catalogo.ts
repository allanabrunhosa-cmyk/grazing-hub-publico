import { RECURSOS_ATENDIMENTO } from "./atendimento";

export const ACOES = ["visualizar", "editar", "adicionar", "excluir"] as const;
export type Acao = typeof ACOES[number];
export const ROTULOS: Record<Acao, string> = { visualizar: "Visualizar", editar: "Editar", adicionar: "Adicionar", excluir: "Excluir" };
export type Permissoes = Record<string, Acao[]>;
export type Excecoes = Record<string, Partial<Record<Acao, boolean>>>;
export type SecaoCatalogo = { id: string; nome: string; rota: string; acoes: readonly Acao[]; administradorApenas?: boolean; nomeMatriz?: string; descricao?: string };
type ModuloCatalogo = { id: string; nome: string; secoes: SecaoCatalogo[] };
export const CATALOGO = [
  { id: "suprimentos", nome: "Suprimentos", secoes: [
    { id: "fornecedores", nome: "Fornecedores", rota: "/fornecedores", acoes: ACOES },
    { id: "insumos", nome: "Insumos e preparações", rota: "/insumos", acoes: ACOES },
    { id: "suprimentos.porcoes", nome: "Tabela de Porções", rota: "/porcoes", acoes: ACOES },
    { id: "compras", nome: "Pedidos de compra", rota: "/compras", acoes: ACOES },
    { id: "compras.receber", nome: "Receber pedidos", rota: "", acoes: ["visualizar", "editar"] },
    { id: "compras.reabrir", nome: "Reabrir recebimentos de compra", rota: "", acoes: ["visualizar", "editar"] },
    { id: "compras.cancelar", nome: "Cancelar pedidos de compra", rota: "", acoes: ["visualizar", "editar"] },
    { id: "notas", nome: "Manifesto de notas", rota: "/notas-fiscais", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "notas.manifestar", nome: "Manifestar e conciliar notas", rota: "", acoes: ["visualizar", "editar"] },
    { id: "inventario", nome: "Estoque e locais", rota: "/inventario", acoes: ACOES },
    { id: "inventario.producao.corrigir", nome: "Produção de preparações: corrigir registro", rota: "", acoes: ["visualizar", "editar"] },
    { id: "inventario.contagem", nome: "Contagens", rota: "/inventario/contagem", acoes: ACOES },
    { id: "inventario.contagem.cancelar", nome: "Contagens: cancelar contagem finalizada", rota: "", acoes: ["visualizar", "editar"] },
    { id: "inventario.entrada", nome: "Entrada de insumo", rota: "/inventario/entrada-avulsa", acoes: ["visualizar", "adicionar"] },
    { id: "inventario.perdas", nome: "Perdas", rota: "/inventario/perdas", acoes: ["visualizar", "adicionar", "editar", "excluir"] },
    { id: "inventario.perdas.exclusoes", nome: "Perdas: histórico de exclusões", rota: "", acoes: ["visualizar"] },
    { id: "inventario.perdas.categorias", nome: "Categorias de perdas", rota: "", acoes: ["visualizar", "adicionar", "editar", "excluir"] },
  ] },
  { id: "financeiro", nome: "Financeiro", secoes: [
    { id: "financeiro.dre", nome: "DRE", rota: "/financeiro", acoes: ["visualizar"] },
    { id: "financeiro.fluxo", nome: "Fluxo de caixa", rota: "/financeiro/fluxo-de-caixa", acoes: ["visualizar"] },
    { id: "financeiro.fluxo.fechamento", nome: "Fluxo de caixa: fechar e reabrir mês", rota: "", acoes: ["visualizar", "editar"] },
    { id: "financeiro.movimentacoes", nome: "Movimentações e lançamentos", rota: "/financeiro/movimentacoes", acoes: ACOES },
    { id: "financeiro.conciliacao", nome: "Conciliação bancária (importar, conciliar e desfazer)", rota: "", acoes: ACOES },
    { id: "financeiro.nfse", nome: "Manifesto de NFS-e", rota: "/financeiro/manifesto-nfs", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "financeiro.baixas", nome: "Registrar pagamentos e recebimentos", rota: "/financeiro/contas", acoes: ["visualizar", "editar"] },
    { id: "financeiro.estornos", nome: "Reverter baixas financeiras", rota: "", acoes: ["visualizar", "editar"] },
    { id: "financeiro.custos", nome: "Consultar custos e margens", rota: "", acoes: ["visualizar"] },
    { id: "financeiro.bancario", nome: "Conta bancária e cartões", rota: "/financeiro/bancario", acoes: ACOES },
    { id: "financeiro.faturas", nome: "Cartões e faturas (importar, classificar e cancelar)", rota: "/financeiro/cartoes", acoes: ACOES },
    { id: "financeiro.cartoes-pagamentos", nome: "Faturas: conciliar e desfazer pagamentos", rota: "", acoes: ["visualizar", "editar", "excluir"] },
    { id: "financeiro.cartoes-regras", nome: "Faturas: regras de classificação", rota: "", acoes: ACOES },
    { id: "financeiro.saldo", nome: "Alterar saldo inicial", rota: "", acoes: ["visualizar", "editar"] },
    { id: "financeiro.plano", nome: "Plano de contas", rota: "/financeiro/plano-de-contas", acoes: ACOES },
    { id: "financeiro.fiscal.painel", nome: "Fiscal: visão geral", rota: "/financeiro/fiscal", acoes: ["visualizar"] },
    { id: "financeiro.fiscal.emissao", nome: "Fiscal: emitir notas de venda", rota: "", acoes: ["visualizar", "editar"] },
    { id: "financeiro.fiscal.cancelamento", nome: "Fiscal: cancelar notas emitidas", rota: "", acoes: ["visualizar", "editar"] },
    { id: "financeiro.fiscal.numeracao", nome: "Fiscal: numeração das notas", rota: "", acoes: ["visualizar", "editar"] },
    { id: "financeiro.fiscal.tributacao", nome: "Fiscal: aplicar alterações tributárias e NCM", rota: "", acoes: ["visualizar", "editar"] },
    // ID histórico mantido: concessões e exceções existentes não são alteradas.
    { id: "vendas.fiscal", nome: "Fiscal: grupos e vínculos dos produtos", rota: "/financeiro/fiscal/grupos", acoes: ["visualizar", "editar", "excluir"] },
  ] },
  { id: "producao", nome: "Produção", secoes: [
    { id: "producao", nome: "Validades (consultar e preparar etiquetas)", rota: "/producao", acoes: ["visualizar", "adicionar"] },
    { id: "producao.imprimir", nome: "Imprimir, reimprimir e conferir etiquetas", rota: "", acoes: ["visualizar", "adicionar"] },
    { id: "producao.validades", nome: "Configurar prazos de validade dos produtos", rota: "", acoes: ["visualizar", "editar"] },
    { id: "producao.pontos", nome: "Etiquetas: pontos de impressão, impressora e Wi-Fi", rota: "", acoes: ["visualizar", "editar"] },
    { id: "producao.responsaveis", nome: "Etiquetas: responsáveis", rota: "", acoes: ["visualizar", "editar"] },
  ] },
  { id: "vendas", nome: "Vendas & CRM", secoes: [
    { id: "vendas.bi", nome: "Dashboard", rota: "/vendas/bi", acoes: ["visualizar"], descricao: "Consulta os indicadores comerciais, sem alterar pedidos, financeiro ou estoque." },
    { id: "vendas.bi.exportar", nome: "Dashboard: exportar consultas", rota: "", acoes: ["visualizar"], descricao: "Exige também acesso ao Dashboard. A exportação respeita as permissões de contatos e custos." },
    { id: "vendas.bi.contatos", nome: "Dashboard: identificar compradores", rota: "", acoes: ["visualizar"], descricao: "Permite consultar nomes e contatos dos compradores no Dashboard. Exige também acesso ao Dashboard." },
    { id: "vendas.bi.custos", nome: "Dashboard: consultar custos", rota: "", acoes: ["visualizar"], descricao: "Permite consultar custos conhecidos e rentabilidade coberta no Dashboard. Exige também acesso ao Dashboard." },
    { id: "vendas", nome: "Visão geral", rota: "/vendas", acoes: ["visualizar"] },
    // Chave histórica preservada para não alterar concessões/exceções existentes.
    ...RECURSOS_ATENDIMENTO,
    { id: "vendas.clientes", nome: "Clientes", rota: "/vendas/clientes", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "vendas.produtos", nome: "Produtos, composição e preços", rota: "/vendas/produtos", acoes: ACOES },
    { id: "vendas.catalogo", nome: "Categorias e complementos compartilhados", rota: "/vendas/catalogo", acoes: ACOES },
    { id: "vendas.formas-pagamento", nome: "Formas de pagamento e taxas", rota: "/vendas/formas-pagamento", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "vendas.horarios", nome: "Horários de entrega", rota: "/vendas/horarios", acoes: ["visualizar", "editar"] },
    { id: "vendas.area-entrega", nome: "Entregas: configuração e simulador", rota: "/vendas/area-entrega", acoes: ["visualizar", "editar"] },
    { id: "vendas.importacao", nome: "Importação assistida do catálogo", rota: "/vendas/importacao", acoes: ["visualizar", "adicionar"] },
    { id: "vendas.pedidos", nome: "Gestor de pedidos: consultar e criar/editar orçamentos", rota: "/vendas/pedidos", acoes: ["visualizar", "adicionar"] },
    { id: "vendas.pedidos.producao", nome: "Pedidos: equipe de produção", rota: "/vendas/pedidos/producao", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.confirmar", nome: "Pedidos: confirmar", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.revisar", nome: "Pedidos: revisar e registrar entrega", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.desconto", nome: "Pedidos: conceder desconto", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.preco", nome: "Pedidos: alterar preço manualmente", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.cancelar", nome: "Pedidos: cancelar", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.frete", nome: "Pedidos: ajustar frete manualmente", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.cobertura", nome: "Pedidos: aprovar cobertura excepcional", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.logistica", nome: "Pedidos: registrar custos de entrega", rota: "", acoes: ["visualizar", "editar"] },
    { id: "vendas.pedidos.estoque", nome: "Pedidos: configurar movimentação de estoque", rota: "", acoes: ["visualizar", "editar"] },
  ] },
  { id: "rh", nome: "RH", secoes: [
    { id: "rh", nome: "Visão geral do RH", rota: "/rh", acoes: ["visualizar"] },
    { id: "rh.colaboradores", nome: "Colaboradores e cargos", rota: "/rh/colaboradores", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "rh.colaboradores.dados", nome: "Colaboradores: dados pessoais e salário", rota: "", acoes: ["visualizar", "editar"] },
    { id: "rh.admissoes", nome: "Admissões", rota: "/rh/admissoes", acoes: ACOES },
    { id: "rh.admissoes.saude", nome: "Admissões: ASO e saúde ocupacional", rota: "", acoes: ["visualizar", "editar"] },
    { id: "rh.escalas", nome: "Escalas", rota: "/rh/escalas", acoes: ["visualizar", "editar"] },
    { id: "rh.folgas", nome: "Folgas, banco de horas e feriados", rota: "/rh/folgas", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "rh.plantao", nome: "Plantão de freelancers", rota: "/rh/plantao", acoes: ["visualizar", "adicionar", "editar"] },
    { id: "rh.desligamentos", nome: "Desligamentos", rota: "/rh/desligamentos", acoes: ACOES },
    { id: "rh.desligamentos.reabrir", nome: "Desligamentos: reabrir após encerrar o vínculo", rota: "", acoes: ["visualizar", "editar"] },
    { id: "rh.configuracoes", nome: "Configurações do RH", rota: "/rh/configuracoes", acoes: ["visualizar", "editar"] },
  ] },
  ...[ ["patrimonio", "Patrimônio"] ].map(([id,nome]) => ({ id, nome, secoes: [{ id, nome: "Acesso ao módulo", rota: `/${id}`, acoes: ["visualizar"] }] })),
  { id: "configuracoes", nome: "Configurações", secoes: [
    { id: "configuracoes.brasilnfe", nome: "Integrações: Brasil NFe (configuração e diagnóstico)", rota: "/configuracoes/integracoes/brasilnfe", acoes: ["visualizar", "editar"] },
    { id: "configuracoes.mcp", nome: "Integrações: administrar MCP", rota: "/configuracoes/integracoes", acoes: ["visualizar", "editar"] },
    { id: "configuracoes.usuarios", nome: "Usuários & Permissões", rota: "/configuracoes/usuarios", acoes: ACOES },
    { id: "configuracoes.usuarios.atividades", nome: "Usuários: consultar atividades", rota: "", acoes: ["visualizar"] },
    { id: "configuracoes.loja", nome: "Dados da empresa e certificado", rota: "/configuracoes/empresa", acoes: ["visualizar", "editar", "excluir"] },
    { id: "configuracoes.certificado", nome: "Certificado digital A1", rota: "", acoes: ["visualizar", "editar", "excluir"] },
    { id: "configuracoes.design", nome: "Central de Design", rota: "/configuracoes/design", acoes: ["visualizar"], administradorApenas: true },
  ] },
] as ModuloCatalogo[];
export const SECOES = CATALOGO.flatMap(m => m.secoes);
export function recursoDaRota(rota: string): string | null {
  if (["/financeiro/fiscal/empresa", "/financeiro/fiscal/cobertura"].some(base => rota === base || rota.startsWith(base + "/"))) return "vendas.fiscal";
  if (rota === "/financeiro/fiscal/regras-brasilnfe" || rota.startsWith("/financeiro/fiscal/regras-brasilnfe/") || rota === "/financeiro/fiscal/homologacao" || rota.startsWith("/financeiro/fiscal/homologacao/")) return "vendas.fiscal";
  if (rota === "/crm" || rota.startsWith("/crm/")) return "crm";
  if (rota === "/vendas/fiscal" || rota.startsWith("/vendas/fiscal/")) return "vendas.fiscal";
  if (rota === "/financeiro/fiscal/grupos" || rota.startsWith("/financeiro/fiscal/grupos/") || rota === "/financeiro/fiscal/vinculos" || rota.startsWith("/financeiro/fiscal/vinculos/")) return "vendas.fiscal";
  if (rota === "/vendas/canais" || rota.startsWith("/vendas/canais/")) return "vendas.produtos";
  if (rota === "/configuracoes/entregas") return "vendas.area-entrega";
  if (rota === "/configuracoes") return "configuracoes.usuarios";
  if (rota.startsWith("/financeiro/lancamentos")) return "financeiro.movimentacoes";
  if (rota.startsWith("/inventario/movimentacoes")) return "inventario";
  return [...SECOES].filter(s => s.rota && (rota === s.rota || rota.startsWith(s.rota + "/"))).sort((a,b) => b.rota.length-a.rota.length)[0]?.id ?? null;
}
export function permissaoEfetiva(base: Permissoes, excecoes: Excecoes, recurso: string, acao: Acao) {
  const valor = (a: Acao) => excecoes[recurso]?.[a] ?? base[recurso]?.includes(a) ?? false;
  return valor("visualizar") && valor(acao);
}
// A revisão de pedidos já inclui sua operação física; compartilhar a mesma regra
// com os canais evita retirar essa capacidade ao trocar a interface.
export function permissaoOperarPedido(base: Permissoes, excecoes: Excecoes) {
  return permissaoEfetiva(base, excecoes, "vendas.pedidos.producao", "editar") ||
    permissaoEfetiva(base, excecoes, "vendas.pedidos.revisar", "editar");
}
/** Sessão já resolvida: administrador ou permissão efetiva. Operações que antes eram só do administrador usam um recurso próprio do catálogo. */
export function acessoPermite(acesso: { admin?: boolean; permissoes?: Permissoes; excecoes?: Excecoes }, recurso: string, acao: Acao = "visualizar") {
  return acesso.admin === true || permissaoEfetiva(acesso.permissoes ?? {}, acesso.excecoes ?? {}, recurso, acao);
}
export const RECURSOS_CONSULTA_PORCOES = ["suprimentos.porcoes", "insumos", "vendas.produtos"] as const;
export function permissaoConsultarPorcoes(base: Permissoes, excecoes: Excecoes) {
  return RECURSOS_CONSULTA_PORCOES.some(recurso => permissaoEfetiva(base, excecoes, recurso, "visualizar"));
}
export function todasPermissoes(): Permissoes { return Object.fromEntries(SECOES.filter(s => !s.administradorApenas).map(s => [s.id, [...s.acoes]])); }
export class ErroValidacaoPermissoes extends Error {}
export function validarPermissoes(entrada: unknown): Permissoes {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) throw new ErroValidacaoPermissoes("Permissões inválidas.");
  const saida: Permissoes = {};
  for (const [recurso, acoes] of Object.entries(entrada)) {
    const secao = SECOES.find(s => s.id === recurso);
    if (!secao || secao.administradorApenas || !Array.isArray(acoes) || acoes.some(a => !secao.acoes.includes(a)) || new Set(acoes).size !== acoes.length) throw new ErroValidacaoPermissoes("Permissão desconhecida.");
    if (acoes.length && !acoes.includes("visualizar")) throw new ErroValidacaoPermissoes("Habilite Visualizar antes das demais ações.");
    saida[recurso] = acoes;
  }
  return saida;
}
export function validarExcecoes(entrada: unknown, base: Permissoes): Excecoes {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) throw new ErroValidacaoPermissoes("Personalizações inválidas.");
  const saida: Excecoes = {};
  for (const [recurso, valores] of Object.entries(entrada)) {
    const secao = SECOES.find(s => s.id === recurso);
    if (!secao || secao.administradorApenas || !valores || typeof valores !== "object" || Array.isArray(valores)) throw new ErroValidacaoPermissoes("Personalização desconhecida.");
    for (const [acao, valor] of Object.entries(valores)) {
      if (!secao.acoes.includes(acao as Acao) || typeof valor !== "boolean") throw new ErroValidacaoPermissoes("Personalização inválida.");
      if (valor !== (base[recurso]?.includes(acao as Acao) ?? false)) (saida[recurso] ??= {})[acao as Acao] = valor;
    }
  }
  return saida;
}

export type Acesso = { admin: boolean; permissoes: Permissoes; excecoes: Excecoes };
/**
 * Interseção de dois acessos: só permanece o que ambos permitem. Usada quando um
 * acesso delegado (conexão MCP) tem perfil próprio e nunca pode exceder o responsável.
 * O resultado já vem resolvido em `permissoes`, sem exceções pendentes.
 */
export function intersectarAcessos(a: Acesso, b: Acesso): Acesso {
  if (a.admin && b.admin) return { admin: true, permissoes: a.permissoes, excecoes: a.excecoes };
  if (a.admin) return { admin: false, permissoes: b.permissoes, excecoes: b.excecoes };
  if (b.admin) return { admin: false, permissoes: a.permissoes, excecoes: a.excecoes };
  const valor = (x: Acesso, recurso: string, acao: Acao) => x.excecoes[recurso]?.[acao] ?? x.permissoes[recurso]?.includes(acao) ?? false;
  const recursos = new Set([...SECOES.map(s => s.id), ...[a, b].flatMap(x => [...Object.keys(x.permissoes), ...Object.keys(x.excecoes)])]);
  const permissoes: Permissoes = {};
  for (const recurso of recursos) {
    const acoes = ACOES.filter(acao => valor(a, recurso, acao) && valor(b, recurso, acao));
    if (acoes.length) permissoes[recurso] = acoes;
  }
  return { admin: false, permissoes, excecoes: {} };
}
