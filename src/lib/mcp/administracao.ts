import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AUTOAPROVAVEIS_FINANCEIRO, AUTOAPROVAVEIS_PEDIDOS_SITE, LIMITE_AUTOAPROVACAO_MAXIMO } from "./autoaprovacao-lista";
import { prisma } from "@/lib/prisma";
import { ErroValidacaoPermissoes, permissaoEfetiva, todasPermissoes, validarExcecoes, type Permissoes, type Excecoes } from "@/lib/permissoes/catalogo";
import { RestricoesSchema, SEM_RESTRICAO, ErroMcp, intersectarEscopos } from "./politica";
import { auditarMcp, enderecosMcp, escoposDaAutorizacao, escoposParaConsentimento, INCLUIR_AUTORIZACAO, lerCorpoLimitado, limparRegistrosMcp } from "./servidor";
import { metadadosAutorizacao, metadadosRecurso } from "./metadados";

const nome = z.string().trim().min(3).max(100).regex(/^[^\u0000-\u001f\u007f]+$/);
const id = z.string().min(1).max(120);
export const OperacaoMcpSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("cliente"), nome, redirectUri: z.string().url().max(2048) }).strict(),
  z.object({ tipo: z.literal("autorizacao"), id: z.string().uuid().optional(), versao: z.number().int().optional(), nome, clienteId: z.string().uuid(), usuarioId: id,
    // Perfil central da conexão (nulo: segue o responsável) e personalizações sobre ele, como no cadastro de usuário.
    perfilAcessoId: id.nullable(), excecoes: z.record(z.string().max(120), z.record(z.string().max(20), z.boolean())) }).strict(),
  z.object({ tipo: z.literal("situacao"), id: z.string().uuid(), versao: z.number().int(), situacao: z.enum(["SUSPENSA", "PREPARADA", "REVOGADA"]) }).strict(),
  z.object({ tipo: z.literal("global"), ativo: z.boolean() }).strict(),
  // Opções da conexão reservadas ao Administrador. Não invalidam credenciais: valem na chamada seguinte.
  z.object({ tipo: z.literal("detalhes"), id: z.string().uuid(), ativo: z.boolean() }).strict(),
  z.object({ tipo: z.literal("autoaprovacao"), id: z.string().uuid(), ativa: z.boolean(), limite: z.string().regex(/^[0-9]{1,7}([.][0-9]{1,2})?$/) }).strict(),
  z.object({ tipo: z.literal("autoaprovacaoPedidos"), id: z.string().uuid(), ativa: z.boolean() }).strict(),
]);
export type OperacaoMcp = z.infer<typeof OperacaoMcpSchema>;

// Aplicativo instalado (RFC 8252, 7.3): retorno na própria máquina, somente pelo IP
// literal 127.0.0.1 e com porta declarada. `localhost` fica de fora porque depende de
// resolução de nomes. O redirecionamento continua comparado por igualdade exata e o
// fluxo segue exigindo PKCE S256, cadastro prévio e consentimento individual.
function retornoLocalDeAplicativo(valor: string, url: URL) {
  return url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port !== "" && valor.startsWith(`http://127.0.0.1:${url.port}/`);
}

export function validarRedirectCliente(valor: string) {
  const url = new URL(valor);
  if (url.username || url.password || url.hash || [...url.searchParams.keys()].some(k => /^(code|access_token|refresh_token|token|api_key|apikey|secret|password|senha|client_secret|authorization)$/i.test(k)) ||
    (url.protocol !== "https:" && !retornoLocalDeAplicativo(valor, url) && !(process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)))) throw new ErroMcp("invalid_request", 400, "Copie o redirecionamento exato informado pelo cliente, sem credenciais: HTTPS ou, para aplicativo instalado no computador, http://127.0.0.1 com a porta.");
  return valor;
}

export async function alterarAdministracaoMcp(entrada: unknown, autorId: string) {
  const p = OperacaoMcpSchema.parse(entrada);
  await prisma.$transaction(async db => {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gestao-acessos'))`;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('mcp-administracao'))`;
    const autor = await db.usuario.findUnique({ where: { id: autorId }, include: { perfilAcesso: true } });
    if (!autor?.ativo || autor.excluidoEm || !(autor.perfilAcesso?.sistema === "ADMINISTRADOR" || permissaoEfetiva((autor.perfilAcesso?.permissoes ?? {}) as Permissoes, autor.permissoesPersonalizadas as Excecoes, "configuracoes.mcp", "editar"))) throw new ErroMcp("insufficient_scope", 403, "Administração não permitida.");
    let autorizacaoId: string | undefined;
    let clienteId: string | undefined;
    if (p.tipo === "cliente") {
      const redirectUri = validarRedirectCliente(p.redirectUri);
      const existente = await db.mcpCliente.findFirst({ where: { nome: p.nome, redirectUris: { equals: [redirectUri] }, ativo: true } });
      if (existente) clienteId = existente.id;
      else {
        if (await db.mcpCliente.count() >= 200) throw new ErroMcp("invalid_request", 400, "Limite de aplicações atingido.");
        clienteId = (await db.mcpCliente.create({ data: { nome: p.nome, redirectUris: [redirectUri] } })).id;
      }
    } else if (p.tipo === "autorizacao") {
      clienteId = p.clienteId;
      const [cliente, usuario, loja] = await Promise.all([db.mcpCliente.findUnique({ where: { id: p.clienteId } }), db.usuario.findUnique({ where: { id: p.usuarioId }, select: { ativo: true, excluidoEm: true } }), db.configuracaoLoja.findUnique({ where: { id: "singleton" }, select: { id: true } })]);
      if (!cliente?.ativo || !usuario?.ativo || usuario.excluidoEm || !loja) throw new ErroMcp("invalid_request", 400, "Confira a empresa, o responsável, a aplicação ativos.");
      const perfil = p.perfilAcessoId ? await db.perfilAcesso.findUnique({ where: { id: p.perfilAcessoId }, select: { sistema: true, permissoes: true } }) : null;
      if (p.perfilAcessoId && !perfil) throw new ErroMcp("invalid_request", 400, "Perfil de acesso não encontrado. Atualize a página.");
      // Administrador não aceita personalização; sem perfil próprio, a conexão segue o responsável.
      let excecoes: Excecoes = {};
      try { if (perfil && perfil.sistema !== "ADMINISTRADOR") excecoes = validarExcecoes(p.excecoes, perfil.permissoes as Permissoes); }
      catch (e) { if (e instanceof ErroValidacaoPermissoes) throw new ErroMcp("invalid_request", 400, e.message); throw e; }
      const dados = { nome: p.nome, perfilAcessoId: p.perfilAcessoId, permissoesPersonalizadas: excecoes, situacao: "PREPARADA", consentidaEm: null };
      if (p.id) {
        if (p.versao === undefined) throw new ErroMcp("invalid_request", 409, "Atualize a página.");
        const atual = await db.mcpAutorizacao.findUnique({ where: { id: p.id } });
        if (!atual || atual.usuarioId !== p.usuarioId || atual.clienteId !== p.clienteId || atual.situacao === "REVOGADA") throw new ErroMcp("invalid_request", 409, "Conexão não disponível.");
        // Restrições de registros anteriores (contas/lançamentos) são preservadas; o formulário não as amplia.
        const atualizada = await db.mcpAutorizacao.updateMany({ where: { id: p.id, versao: p.versao, clienteId: p.clienteId, usuarioId: p.usuarioId, situacao: { not: "REVOGADA" } }, data: { ...dados, versao: { increment: 1 } } });
        if (atualizada.count !== 1) throw new ErroMcp("invalid_request", 409, "A autorização mudou ou foi revogada. Atualize a página.");
        autorizacaoId = p.id;
      } else {
        if (await db.mcpAutorizacao.count({ where: { usuarioId: p.usuarioId, clienteId: p.clienteId, situacao: { not: "REVOGADA" } } })) throw new ErroMcp("invalid_request", 409, "Já existe uma conexão desta aplicação para o usuário. Abra a conexão existente.");
        if (await db.mcpAutorizacao.count() >= 1000) throw new ErroMcp("invalid_request", 400, "Limite de autorizações atingido.");
        const criada = await db.mcpAutorizacao.create({ data: { ...dados, restricoes: SEM_RESTRICAO, clienteId: p.clienteId, usuarioId: p.usuarioId, lojaId: "singleton", modeloAcesso: 2, escopos: [] } }); autorizacaoId = criada.id;
      }
    } else if (p.tipo === "situacao") {
      const atualizada = await db.mcpAutorizacao.updateMany({ where: { id: p.id, versao: p.versao, situacao: { not: "REVOGADA" } }, data: { situacao: p.situacao, versao: { increment: 1 }, consentidaEm: null } });
      if (atualizada.count !== 1) throw new ErroMcp("invalid_request", 409, "Autorização alterada ou revogada. Atualize a página.");
      autorizacaoId = p.id;
    } else if (p.tipo === "detalhes") {
      // Expõe descrições e contrapartes ao assistente: decisão de Administrador, como a autoaprovação.
      if (autor.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new ErroMcp("insufficient_scope", 403, "Somente Administrador altera os Detalhes do financeiro.");
      const atualizada = await db.mcpAutorizacao.updateMany({ where: { id: p.id, situacao: { not: "REVOGADA" } }, data: { detalhesFinanceiros: p.ativo } });
      if (atualizada.count !== 1) throw new ErroMcp("invalid_request", 409, "Conexão não disponível ou revogada. Atualize a página.");
      autorizacaoId = p.id;
    } else if (p.tipo === "autoaprovacao") {
      // Dispensa revisão humana de ações financeiras: não basta a permissão de gestão do MCP.
      if (autor.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new ErroMcp("insufficient_scope", 403, "Somente Administrador altera a Autoaprovação do financeiro.");
      const limite = new Prisma.Decimal(p.limite);
      if (limite.lessThanOrEqualTo(0) || limite.greaterThan(LIMITE_AUTOAPROVACAO_MAXIMO)) throw new ErroMcp("invalid_request", 400, "Informe um limite por operação maior que zero e de até R$ 1.000.000,00.");
      const atualizada = await db.mcpAutorizacao.updateMany({ where: { id: p.id, situacao: { not: "REVOGADA" } }, data: { autoaprovacaoFinanceiro: p.ativa, autoaprovacaoLimite: limite } });
      if (atualizada.count !== 1) throw new ErroMcp("invalid_request", 409, "Conexão não disponível ou revogada. Atualize a página.");
      autorizacaoId = p.id;
    } else if (p.tipo === "autoaprovacaoPedidos") {
      // Dispensa revisão humana ao confirmar pedido do Site: decisão de Administrador. Não alcança nota fiscal.
      if (autor.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new ErroMcp("insufficient_scope", 403, "Somente Administrador altera a Autoaprovação de pedidos do Site.");
      const atualizada = await db.mcpAutorizacao.updateMany({ where: { id: p.id, situacao: { not: "REVOGADA" } }, data: { autoaprovacaoPedidosSite: p.ativa } });
      if (atualizada.count !== 1) throw new ErroMcp("invalid_request", 409, "Conexão não disponível ou revogada. Atualize a página.");
      autorizacaoId = p.id;
    } else {
      enderecosMcp();
      await db.mcpConfiguracao.upsert({ where: { id: "singleton" }, create: { ativo: p.ativo }, update: { ativo: p.ativo } });
    }
    await auditarMcp({ usuarioId: autorId, clienteId, autorizacaoId, acao: `ADMIN_${p.tipo.toUpperCase()}${p.tipo === "situacao" ? `_${p.situacao}` : p.tipo === "global" ? `_${p.ativo ? "ATIVO" : "SUSPENSO"}` : p.tipo === "autoaprovacao" || p.tipo === "autoaprovacaoPedidos" ? `_${p.ativa ? "LIGADA" : "DESLIGADA"}` : p.tipo === "detalhes" ? `_${p.ativo ? "LIGADOS" : "DESLIGADOS"}` : ""}`, resultado: "OK" }, db);
  });
}

const FiltroAutoaprovacoesSchema = z.object({ aconexao: z.string().uuid().optional(), ade: z.string().date().optional(), aate: z.string().date().optional(), apagina: z.coerce.number().int().min(1).max(1000).default(1) });
type EstadoRegistrado = { lancamentos?: { id: string; status: string; pagamento: string | null; transacaoExtratoId: string | null }[]; lancamentosAusentes?: string[]; transacoesExtrato?: { id: string; conciliada: boolean }[]; faturas?: { id: string; estado: string; versao: number }[]; pedidos?: { status: string; numeroCanal: string | null }[] };
/** Uma linha legível do estado gravado; só identificadores, situações e datas. */
function resumirEstado(valor: unknown) {
  const e = (valor && typeof valor === "object" ? valor : {}) as EstadoRegistrado;
  const partes = [
    ...(e.lancamentos ?? []).map(l => `Lançamento ${l.status === "BAIXADO" ? `baixado${l.pagamento ? ` em ${l.pagamento.split("-").reverse().join("/")}` : ""}` : l.status === "PENDENTE" ? "pendente" : "cancelado"}${l.transacaoExtratoId ? ", conciliado" : ""}`),
    ...(e.lancamentosAusentes ?? []).map(() => "Lançamento inexistente"),
    ...(e.transacoesExtrato ?? []).map(t => `Extrato ${t.conciliada ? "conciliado" : "não conciliado"}`),
    ...(e.faturas ?? []).map(f => `Fatura ${f.estado.toLowerCase().replaceAll("_", " ")}, versão ${f.versao}`),
    ...(e.pedidos ?? []).map(p => `Pedido ${p.status === "RASCUNHO" ? "em orçamento" : p.status === "CONFIRMADO" ? "confirmado" : p.status.toLowerCase().replaceAll("_", " ")}${p.numeroCanal ? `, nº ${p.numeroCanal}` : ""}`),
  ];
  return partes.length ? partes.slice(0, 6).join("; ") + (partes.length > 6 ? `; mais ${partes.length - 6}` : "") : "Sem registro anterior";
}
/** Registro das execuções sem revisão humana. Quem chama confere que o leitor é Administrador. */
export async function consultarAutoaprovacoesMcp(entrada: unknown = {}) {
  const f = FiltroAutoaprovacoesSchema.parse(entrada);
  const where = { ...(f.aconexao ? { autorizacaoId: f.aconexao } : {}), ...(f.ade || f.aate ? { createdAt: { ...(f.ade ? { gte: new Date(`${f.ade}T00:00:00Z`) } : {}), ...(f.aate ? { lte: new Date(`${f.aate}T23:59:59.999Z`) } : {}) } } : {}) };
  const [registros, total] = await Promise.all([prisma.mcpAutoaprovacao.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 50, skip: (f.apagina - 1) * 50 }), prisma.mcpAutoaprovacao.count({ where })]);
  return { total, pagina: f.apagina, filtros: { conexao: f.aconexao ?? "", de: f.ade ?? "", ate: f.aate ?? "" },
    registros: registros.map(r => ({ id: r.id, createdAt: r.createdAt.toISOString(), autorizacaoId: r.autorizacaoId, conexaoNome: r.conexaoNome, ferramenta: r.ferramenta, lancamentoIds: r.lancamentoIds, valor: r.valor.toFixed(2), limite: r.limite.toFixed(2), motivo: r.motivo, antes: resumirEstado(r.antes), depois: resumirEstado(r.depois) })) };
}
export type AutoaprovacoesMcp = Awaited<ReturnType<typeof consultarAutoaprovacoesMcp>>;
export const FiltroHistoricoSchema = z.object({ de: z.string().date().optional(), ate: z.string().date().optional(), resultado: z.enum(["OK", "NEGADO", "invalid_token", "insufficient_scope", "ERRO"]).optional(), ferramenta: z.string().max(100).optional(), pagina: z.coerce.number().int().min(1).max(1000).default(1) });
export async function carregarAdministracaoMcp(entrada: unknown = {}, administrador = false) {
  const f = FiltroHistoricoSchema.parse(entrada);
  const autoaprovacoes = administrador ? await consultarAutoaprovacoesMcp(entrada) : null;
  const where = { ...(f.de || f.ate ? { createdAt: { ...(f.de ? { gte: new Date(`${f.de}T00:00:00Z`) } : {}), ...(f.ate ? { lte: new Date(`${f.ate}T23:59:59.999Z`) } : {}) } } : {}), resultado: f.resultado, ferramenta: f.ferramenta };
  const [config, clientes, autorizacoes, usuarios, eventos, totalEventos, tokens, loja, perfis] = await Promise.all([
    prisma.mcpConfiguracao.findUnique({ where: { id: "singleton" } }), prisma.mcpCliente.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.mcpAutorizacao.findMany({ include: INCLUIR_AUTORIZACAO, orderBy: { createdAt: "desc" } }),
    prisma.usuario.findMany({ where: { ativo: true, excluidoEm: null }, select: { id: true, nome: true, perfilAcesso: { select: { nome: true } } }, orderBy: { nome: "asc" } }),
    prisma.mcpEvento.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 50, skip: (f.pagina - 1) * 50 }), prisma.mcpEvento.count({ where }),
    prisma.mcpToken.findMany({ where: { expiraEm: { gt: new Date() }, emissor: enderecosMcp().emissor, destinatario: enderecosMcp().recurso }, select: { autorizacaoId: true, versao: true, sessaoVersao: true, permissoesHash: true, escopos: true } }),
    prisma.configuracaoLoja.findUnique({ where: { id: "singleton" }, select: { nome: true } }),
    prisma.perfilAcesso.findMany({ orderBy: { nome: "asc" }, select: { id: true, nome: true, sistema: true, permissoes: true } }),
  ]);
  return { endereco: enderecosMcp().recurso, ambiente: process.env.NODE_ENV === "production" ? "Produção" : "Desenvolvimento / teste",
    ativo: config?.ativo ?? false, configurado: !!config, diagnostico: config?.diagnostico ?? null, diagnosticadoEm: config?.diagnosticadoEm?.toISOString() ?? null,
    clientes: clientes.map(c => ({ id: c.id, nome: c.nome, redirectUris: c.redirectUris, ativo: c.ativo })),
    usuarios,
    // Perfis centrais para escolher o acesso da conexão; Administrador é exibido com todas as permissões.
    perfis: perfis.map(p => ({ id: p.id, nome: p.nome, sistema: p.sistema, permissoes: p.sistema === "ADMINISTRADOR" ? todasPermissoes() : p.permissoes as Permissoes })),
    autorizacoes: autorizacoes.map(a => {
      const disponiveis = escoposDaAutorizacao(a);
      const consentidos = tokens.filter(t => t.autorizacaoId === a.id && t.versao === a.versao && t.sessaoVersao === a.usuario.sessaoVersao).flatMap(t => t.escopos);
      return { id: a.id, nome: a.nome, clienteId: a.clienteId, clienteNome: a.cliente.nome, usuarioId: a.usuarioId, usuarioNome: a.usuario.nome, perfilNome: a.usuario.perfilAcesso?.nome ?? "Sem perfil", lojaId: a.lojaId, lojaNome: loja?.nome ?? "Empresa do HUB",
        perfilAcessoId: a.perfilAcessoId, perfilConexaoNome: a.perfilAcesso?.nome ?? null, excecoes: a.permissoesPersonalizadas as Excecoes,
        // `permitidos`: o que o responsável e o perfil da conexão permitem hoje, mesmo antes do consentimento.
        escopos: a.escopos, disponiveis, permitidos: escoposParaConsentimento(a),
        efetivos: config?.ativo && a.situacao === "ATIVA" && a.cliente.ativo ? intersectarEscopos(disponiveis, consentidos) : [],
        autoaprovacao: { ativa: a.autoaprovacaoFinanceiro, limite: a.autoaprovacaoLimite.toFixed(2) }, autoaprovacaoPedidosSite: a.autoaprovacaoPedidosSite, detalhesFinanceiros: a.detalhesFinanceiros,
        restricoes: RestricoesSchema.parse(a.restricoes), situacao: a.situacao, versao: a.versao, createdAt: a.createdAt.toISOString(), ultimoUsoEm: a.ultimoUsoEm?.toISOString() ?? null };
    }),
    // Só para Administrador: registro das execuções sem revisão e a lista fixa de ações.
    administrador, autoaprovacoes, autoaprovaveis: [...AUTOAPROVAVEIS_FINANCEIRO] as string[], autoaprovaveisPedidosSite: [...AUTOAPROVAVEIS_PEDIDOS_SITE] as string[],
    eventos: eventos.map(e => ({ ...e, createdAt: e.createdAt.toISOString() })), totalEventos, pagina: f.pagina, filtros: f };
}
export type DadosAdministracaoMcp = Awaited<ReturnType<typeof carregarAdministracaoMcp>>;

/** Leitura mínima para o seletor de Integrações fora da gestão do MCP. Quem chama confere `configuracoes.mcp`. */
export async function resumirServidorMcp() {
  const [config, autorizacoes] = await Promise.all([
    prisma.mcpConfiguracao.findUnique({ where: { id: "singleton" }, select: { ativo: true } }),
    prisma.mcpAutorizacao.findMany({ select: { id: true, nome: true, situacao: true, cliente: { select: { nome: true } } }, orderBy: { createdAt: "desc" } }),
  ]);
  return { endereco: enderecosMcp().recurso, ativo: config?.ativo ?? false, configurado: !!config,
    conexoes: autorizacoes.map(a => ({ id: a.id, nome: a.nome, clienteNome: a.cliente.nome, situacao: a.situacao })) };
}

export async function diagnosticarMcp(autorId: string) {
  const inicio = Date.now();
  const recurso = metadadosRecurso(); const oauth = metadadosAutorizacao();
  const config = await prisma.mcpConfiguracao.findUnique({ where: { id: "singleton" } });
  const loja = await prisma.configuracaoLoja.findUnique({ where: { id: "singleton" }, select: { id: true } });
  await limparRegistrosMcp();
  // URLs fixas derivadas exclusivamente do host HUB permitido, sem redirects,
  // credenciais ou URLs fornecidas por clientes. Nenhum superusuário de diagnóstico.
  const verificacaoHttp = await Promise.allSettled([
    fetch(enderecosMcp().metadados, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000) }).then(async response => {
      if (!response.ok) return false;
      const json: unknown = JSON.parse(await lerCorpoLimitado(response));
      const parsed = z.object({ resource: z.literal(recurso.resource), authorization_servers: z.array(z.string()) }).safeParse(json);
      return parsed.success && parsed.data.authorization_servers.includes(oauth.issuer);
    }),
    fetch(recurso.resource, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}', cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000) }).then(response => response.status === 401 && response.headers.get("www-authenticate")?.includes(enderecosMcp().metadados) === true),
  ]);
  const resultado = { banco: "OK", empresa: loja ? "OK" : "AUSENTE", permissoes: "CENTRAIS", descoberta: recurso.authorization_servers.includes(oauth.issuer) ? "OK" : "FALHA",
    metadadosHttp: verificacaoHttp[0].status === "fulfilled" && verificacaoHttp[0].value ? "OK" : "FALHA",
    bloqueioSemToken: verificacaoHttp[1].status === "fulfilled" && verificacaoHttp[1].value ? "OK" : "FALHA",
    acesso: config?.ativo ? "ATIVO" : "SUSPENSO", consultaFinanceira: "NAO_EXECUTADA", clienteExterno: "NAO_TESTADO" };
  await prisma.$transaction(async db => {
    await db.mcpConfiguracao.upsert({ where: { id: "singleton" }, create: { diagnostico: resultado, diagnosticadoEm: new Date() }, update: { diagnostico: resultado, diagnosticadoEm: new Date() } });
    await auditarMcp({ usuarioId: autorId, acao: "DIAGNOSTICO", resultado: loja && resultado.metadadosHttp === "OK" && resultado.bloqueioSemToken === "OK" ? "OK" : "INCOMPLETO", duracaoMs: Date.now() - inicio }, db);
  });
  return resultado;
}
