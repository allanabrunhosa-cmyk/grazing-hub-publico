import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

vi.mock("server-only", () => ({}));
const banco = vi.hoisted(() => ({ create: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({ count: 1 })) }));
const fila = vi.hoisted(() => ({ create: vi.fn(async () => ({})) }));
vi.mock("@/lib/prisma", () => ({ bancoPrincipal: { atendimentoAcessoDelegado: banco }, prisma: { mcpEfeitoExterno: fila } }));

import { ErroEscritaAtendimentoIncerta, ErroLeituraAtendimento, escreverAtendimento, lerAtendimento, LIMITES_LEITURA_ATENDIMENTO, ROTAS_LEITURA_ATENDIMENTO } from "@/lib/atendimento/leitura-delegada";
import { EXECUTORES_ATENDIMENTO, uuidDaOperacao } from "@/lib/mcp/atendimento-efeitos";
import { comContextoExecucao } from "@/lib/contexto-execucao";
import { ADAPTADORES_ATENDIMENTO } from "@/lib/mcp/atendimento";
import { FUNCOES_ATENDIMENTO_MCP } from "@/lib/mcp/registro-atendimento";
import { FUNCOES_MCP, exigenciasDaFuncaoMcp } from "@/lib/mcp/catalogo";
import { permiteFuncaoMcp, ErroMcp } from "@/lib/mcp/politica";
import { RECURSOS_ATENDIMENTO } from "@/lib/permissoes/atendimento";

const acesso = { usuarioId: "usuario-ficticio", autorizacaoId: "autorizacao-ficticia" };
const ambiente = { acesso, sessao: {}, chave: "", operacaoId: "" } as unknown as Parameters<typeof ADAPTADORES_ATENDIMENTO.atendimento_conversas>[1];
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
let buscar: ReturnType<typeof vi.fn>;
beforeEach(() => { fila.create.mockClear(); banco.create.mockClear(); banco.deleteMany.mockClear(); buscar = vi.fn(async () => json({ registros: [], pagina: 0, mais: false })); vi.stubGlobal("fetch", buscar); });

describe("leitura delegada do Atendimento", () => {
  it("grava só o hash do token, com validade curta, e o envia no Authorization ao host fixo", async () => {
    const antes = Date.now();
    await lerAtendimento(acesso, "/conversas", { busca: "maria", estado: undefined, pagina: 0 });
    const gravado = (banco.create.mock.calls[0] as unknown as [{ data: { tokenHash: string; usuarioId: string; autorizacaoId: string; expiraEm: Date } }])[0].data;
    const [url, opcoes] = buscar.mock.calls[0] as [URL, RequestInit];
    const token = (opcoes.headers as Record<string, string>).authorization.replace("Bearer ", "");
    expect(token).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(gravado.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(gravado)).not.toContain(token);
    expect(gravado).toMatchObject(acesso);
    expect(gravado.expiraEm.getTime() - antes).toBeLessThanOrEqual(LIMITES_LEITURA_ATENDIMENTO.validadeMs + 1000);
    expect(url.origin).toBe("https://atendimento.grazinghub.com.br");
    expect(url.pathname).toBe("/api/atendimento/operacao/conversas");
    expect(Object.fromEntries(url.searchParams)).toEqual({ busca: "maria", pagina: "0" });
    expect(opcoes).toMatchObject({ method: "GET", redirect: "error", cache: "no-store" });
  });
  it("apaga o token usado mesmo quando o serviço falha ou não responde", async () => {
    buscar.mockRejectedValueOnce(new Error("rede"));
    await expect(lerAtendimento(acesso, "/status")).rejects.toMatchObject({ status: 503, codigo: "ATENDIMENTO_INDISPONIVEL" });
    buscar.mockResolvedValueOnce(json({ erro: "OPERACAO_ACESSO_NEGADO", permissao: "pipeline.visualizar" }, 403));
    await expect(lerAtendimento(acesso, "/pipeline")).rejects.toMatchObject({ status: 403, codigo: "OPERACAO_ACESSO_NEGADO", permissao: "pipeline.visualizar" });
    expect(banco.deleteMany).toHaveBeenCalledTimes(2);
    for (const [chamada] of banco.deleteMany.mock.calls as unknown as [{ where: { OR: unknown[] } }][]) expect(chamada.where.OR).toHaveLength(2);
  });
  it("não repassa texto livre do outro serviço nem aceita rota fora da lista ou resposta sem JSON", async () => {
    buscar.mockResolvedValueOnce(json({ erro: "detalhe interno com espaços", permissao: "DROP TABLE" }, 500));
    await expect(lerAtendimento(acesso, "/agenda")).rejects.toMatchObject({ codigo: "ATENDIMENTO_FALHOU", permissao: null });
    buscar.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    await expect(lerAtendimento(acesso, "/agenda")).rejects.toMatchObject({ status: 502 });
    buscar.mockResolvedValueOnce(json({ registros: "x".repeat(LIMITES_LEITURA_ATENDIMENTO.respostaBytes) }));
    await expect(lerAtendimento(acesso, "/agenda")).rejects.toMatchObject({ status: 422 });
    await expect(lerAtendimento(acesso, "/mensagens/envio" as never)).rejects.toBeInstanceOf(ErroLeituraAtendimento);
    expect(buscar).toHaveBeenCalledTimes(3);
  });
});

describe("funções MCP de atendimento", () => {
  it("consultas sem escrita nem confirmação, com recursos do catálogo central", () => {
    const recursos = new Set(RECURSOS_ATENDIMENTO.map(r => r.id));
    const consultas = FUNCOES_ATENDIMENTO_MCP.filter(f => !f.escrita);
    expect(consultas).toHaveLength(9);
    for (const f of consultas) {
      expect(f).toMatchObject({ modulo: "Atendimento", acao: "visualizar", escrita: false, confirmacao: false, destrutiva: false, externa: true });
      expect(recursos.has(f.recurso)).toBe(true);
      expect(FUNCOES_MCP.some(x => x.nome === f.nome && x.escopo === `hub:v2:${f.nome}`)).toBe(true);
      expect(exigenciasDaFuncaoMcp(f as typeof FUNCOES_MCP[number])).toEqual([{ recurso: f.recurso, acao: "visualizar" }]);
    }
    expect(Object.keys(ADAPTADORES_ATENDIMENTO).sort()).toEqual(FUNCOES_ATENDIMENTO_MCP.map(f => f.nome).sort());
  });
  it("exigem a permissão central correspondente; administrador vê todas", () => {
    const mensagens = FUNCOES_MCP.find(f => f.nome === "atendimento_mensagens")!;
    expect(permiteFuncaoMcp({ admin: true, permissoes: {}, excecoes: {} }, mensagens)).toBe(true);
    expect(permiteFuncaoMcp({ admin: false, permissoes: {}, excecoes: {} }, mensagens)).toBe(false);
    expect(permiteFuncaoMcp({ admin: false, permissoes: { "crm.atendimento.mensagens": ["visualizar"] }, excecoes: {} }, mensagens)).toBe(true);
  });
  it("validam entrada: identificadores, cursor completo e paginação", () => {
    const entrada = (nome: string) => FUNCOES_ATENDIMENTO_MCP.find(f => f.nome === nome)!.entrada;
    const conversa = "11111111-1111-4111-a111-111111111111";
    expect(entrada("atendimento_mensagens").safeParse({ conversaId: conversa }).success).toBe(true);
    expect(entrada("atendimento_mensagens").safeParse({ conversaId: "x' OR 1=1" }).success).toBe(false);
    expect(entrada("atendimento_mensagens").safeParse({ conversaId: conversa, antes: "2026-12-01T10:00:00.000Z" }).success).toBe(false);
    expect(entrada("atendimento_conversas").safeParse({ estado: "todas" }).success).toBe(false);
    expect(entrada("atendimento_conversas").safeParse({ pagina: 0 }).success).toBe(false);
    expect(entrada("atendimento_conversas").safeParse({ busca: "a", enviar: true }).success).toBe(false);
  });
  it("repassam ao Atendimento só leituras da lista, com página a partir de zero e identidade do responsável", async () => {
    await ADAPTADORES_ATENDIMENTO.atendimento_conversas({ busca: "ana", estado: "humano", pagina: 2 }, ambiente);
    await ADAPTADORES_ATENDIMENTO.atendimento_mensagens({ conversaId: "11111111-1111-4111-a111-111111111111" }, ambiente);
    await ADAPTADORES_ATENDIMENTO.atendimento_contatos({ id: "22222222-2222-4222-a222-222222222222", busca: "", pagina: 1 }, ambiente);
    await ADAPTADORES_ATENDIMENTO.atendimento_contatos({ busca: "ana", pagina: 1 }, ambiente);
    await ADAPTADORES_ATENDIMENTO.atendimento_situacao({}, ambiente);
    const urls = (buscar.mock.calls as [URL, RequestInit][]).map(([u, o]) => { expect(o.method).toBe("GET"); return u.pathname.replace("/api/atendimento/operacao", "") + u.search; });
    expect(urls.slice(0, 4)).toEqual(["/conversas?busca=ana&estado=humano&pagina=1", "/historico?conversaId=11111111-1111-4111-a111-111111111111", "/contato?id=22222222-2222-4222-a222-222222222222", "/contatos?busca=ana&pagina=0"]);
    for (const u of urls) expect(ROTAS_LEITURA_ATENDIMENTO).toContain(u.split("?")[0]);
    for (const [c] of banco.create.mock.calls as unknown as [{ data: typeof acesso }][]) expect(c.data).toMatchObject(acesso);
  });
  it("traduzem recusas em erros do MCP sem expor o serviço", async () => {
    buscar.mockResolvedValueOnce(json({ erro: "SESSAO_NECESSARIA" }, 401));
    await expect(ADAPTADORES_ATENDIMENTO.atendimento_agenda({}, ambiente)).rejects.toMatchObject({ codigo: "insufficient_scope", status: 403 });
    buscar.mockResolvedValueOnce(json({ erro: "OPERACAO_CONVERSA_AUSENTE" }, 404));
    await expect(ADAPTADORES_ATENDIMENTO.atendimento_mensagens({ conversaId: "11111111-1111-4111-a111-111111111111" }, ambiente)).rejects.toMatchObject({ codigo: "invalid_request", status: 404 });
    buscar.mockRejectedValueOnce(new Error("tempo esgotado"));
    const erro: unknown = await ADAPTADORES_ATENDIMENTO.atendimento_negocios({}, ambiente).catch(e => e);
    expect(erro).toBeInstanceOf(ErroMcp); expect((erro as ErroMcp).status).toBe(503);
  });
  it("escritas: efeito enfileirado, sem revisão humana, com ação existente no recurso central", () => {
    const escritas = FUNCOES_ATENDIMENTO_MCP.filter(f => f.escrita);
    expect(escritas.map(f => f.nome).sort()).toEqual(["atendimento_compromisso_salvar", "atendimento_contato_criar", "atendimento_contato_editar", "atendimento_contato_iniciar_conversa", "atendimento_conversa_acao", "atendimento_conversa_etiquetas", "atendimento_conversa_nota", "atendimento_lembrete", "atendimento_mensagem_enviar", "atendimento_mensagem_tentar_novamente", "atendimento_negocio_salvar"]);
    expect(Object.keys(EXECUTORES_ATENDIMENTO).sort()).toEqual(escritas.map(f => f.nome).sort());
    for (const f of escritas) {
      expect(f).toMatchObject({ modulo: "Atendimento", escrita: true, confirmacao: false, externa: true, previaTransacional: true, posAprovacao: true });
      expect(RECURSOS_ATENDIMENTO.find(r => r.id === f.recurso)?.acoes).toContain(f.acao);
      expect(FUNCOES_MCP.some(x => x.nome === f.nome && x.escopo === `hub:v2:${f.nome}`)).toBe(true);
      expect(f.titulo).toContain("sem revisão no HUB");
    }
  });
  it("validam a escrita: texto ou modelo, transferência com responsável, criação com versão zero", () => {
    const chave = "2026-12-04_abcdefghijklmnop", c = "11111111-1111-4111-a111-111111111111";
    const ok = (nome: string, dados: unknown) => FUNCOES_ATENDIMENTO_MCP.find(f => f.nome === nome)!.entrada.safeParse({ chave, dados }).success;
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2, texto: "Olá" })).toBe(true);
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2, modeloId: "modelo_1", variaveis: ["Ana"] })).toBe(true);
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2, texto: "Olá", modeloId: "modelo_1" })).toBe(false);
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2 })).toBe(false);
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2, texto: "  " })).toBe(false);
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2, texto: "Olá", anexoId: c })).toBe(false);
    expect(ok("atendimento_mensagem_enviar", { conversaId: c, versao: 2, texto: "Olá", variaveis: [] })).toBe(false);
    expect(ok("atendimento_conversa_acao", { conversaId: c, versao: 1, acao: "assumir" })).toBe(true);
    expect(ok("atendimento_conversa_acao", { conversaId: c, versao: 1, acao: "transferir" })).toBe(false);
    expect(ok("atendimento_conversa_acao", { conversaId: c, versao: 1, acao: "assumir", responsavelId: "u1" })).toBe(false);
    expect(ok("atendimento_conversa_acao", { conversaId: c, versao: 1, acao: "apagar" })).toBe(false);
    expect(ok("atendimento_negocio_salvar", { conversaId: c, etapa: c, versao: 0, titulo: "Evento" })).toBe(true);
    expect(ok("atendimento_negocio_salvar", { conversaId: c, etapa: c, versao: 3, titulo: "Evento" })).toBe(false);
    expect(ok("atendimento_contato_criar", { nome: "Pessoa fictícia", telefone: "(11) 90000-0000" })).toBe(true);
    expect(ok("atendimento_contato_criar", { nome: "Pessoa fictícia", telefone: "onze" })).toBe(false);
    expect(FUNCOES_ATENDIMENTO_MCP.find(f => f.nome === "atendimento_conversa_nota")!.entrada.safeParse({ dados: { conversaId: c, versao: 1, texto: "x" } }).success).toBe(false);
  });
  it("o adaptador de escrita só enfileira: nenhuma chamada ao Atendimento antes do commit", async () => {
    const a = { acesso: { ...acesso, restricoes: { contas: null, lancamentos: null } }, sessao: { userId: "usuario-ficticio" }, chave: "", operacaoId: "op-1" } as unknown as typeof ambiente;
    const r = await ADAPTADORES_ATENDIMENTO.atendimento_mensagem_enviar({ conversaId: "11111111-1111-4111-a111-111111111111", versao: 2, texto: "Olá" }, a) as { efeito: { estado: string } };
    expect(r.efeito.estado).toBe("PENDENTE"); expect(fila.create).toHaveBeenCalledOnce(); expect(buscar).not.toHaveBeenCalled();
    const restrita = { ...a, acesso: { ...acesso, restricoes: { contas: ["c1"], lancamentos: null } } } as unknown as typeof ambiente;
    await expect(ADAPTADORES_ATENDIMENTO.atendimento_conversa_nota({}, restrita)).rejects.toMatchObject({ status: 403 });
  });
});

describe("escrita delegada no Atendimento", () => {
  const conversa = "11111111-1111-4111-a111-111111111111";
  const rodar = (nome: keyof typeof EXECUTORES_ATENDIMENTO, d: Record<string, unknown>, operacaoId = "op-1") =>
    comContextoExecucao({ usuarioId: acesso.usuarioId, sessaoVersao: 1, autorizacaoId: acesso.autorizacaoId }, () => EXECUTORES_ATENDIMENTO[nome](d, { operacaoId }));
  const pedido = (i = 0) => { const [url, o] = buscar.mock.calls[i] as [URL, RequestInit]; return { rota: url.pathname.replace("/api/atendimento/operacao", "") + url.search, metodo: o.method, texto: o.body as string, corpo: JSON.parse(o.body as string) as Record<string, unknown>, cabecalhos: o.headers as Record<string, string> }; };
  it("o token gravado carrega o hash do pedido exato: método, rota e corpo", async () => {
    buscar.mockResolvedValueOnce(json({ id: "x", mensagemId: "m1", estado: "pendente" }, 202));
    const r = await escreverAtendimento(acesso, "POST", "/mensagens/envio", { conversaId: conversa, tipo: "text", texto: "Olá" });
    expect(r).toMatchObject({ mensagemId: "m1" });
    const p = pedido(), gravado = (banco.create.mock.calls[0] as unknown as [{ data: { tokenHash: string; pedidoHash: string } }])[0].data;
    expect(p).toMatchObject({ rota: "/mensagens/envio", metodo: "POST" }); expect(p.cabecalhos["content-type"]).toBe("application/json");
    expect(gravado.pedidoHash).toBe(createHash("sha256").update("POST\n/mensagens/envio\n").update(p.texto).digest("hex"));
    expect(gravado.tokenHash).toBe(createHash("sha256").update(p.cabecalhos.authorization.replace("Bearer ", "")).digest("hex"));
    expect(banco.deleteMany).toHaveBeenCalledOnce();
  });
  it("token de leitura não carrega hash de pedido", async () => {
    await lerAtendimento(acesso, "/modelos");
    expect((banco.create.mock.calls[0] as unknown as [{ data: { pedidoHash: unknown } }])[0].data.pedidoHash).toBeNull();
  });
  it("recusa rota ou método fora da lista sem chamar o serviço", async () => {
    for (const [m, r] of [["POST", "/configuracao"], ["PUT", "/mensagens/envio"], ["POST", "/anexos"], ["POST", "/agente/controle"], ["POST", "/conversa/x/acao"], ["POST", `/conversa/${conversa}/leitura`], ["POST", "/mensagens/envio?x=1"]] as const)
      await expect(escreverAtendimento(acesso, m, r, {})).rejects.toBeInstanceOf(ErroLeituraAtendimento);
    expect(buscar).not.toHaveBeenCalled(); expect(banco.create).not.toHaveBeenCalled();
  });
  it("recusa do serviço é falha certa; rede, prazo e erro interno são resultado incerto", async () => {
    buscar.mockResolvedValueOnce(json({ erro: "OPERACAO_CONFLITO" }, 409));
    await expect(escreverAtendimento(acesso, "PUT", "/agenda", {})).rejects.toMatchObject({ status: 409, codigo: "OPERACAO_CONFLITO" });
    buscar.mockResolvedValueOnce(json({ erro: "SERVICO_OCUPADO" }, 503));
    await expect(escreverAtendimento(acesso, "PUT", "/agenda", {})).rejects.toMatchObject({ status: 503 });
    buscar.mockRejectedValueOnce(new Error("prazo"));
    await expect(escreverAtendimento(acesso, "PUT", "/agenda", {})).rejects.toBeInstanceOf(ErroEscritaAtendimentoIncerta);
    buscar.mockResolvedValueOnce(json({ erro: "OPERACAO_FALHOU" }, 500));
    await expect(escreverAtendimento(acesso, "PUT", "/agenda", {})).rejects.toBeInstanceOf(ErroEscritaAtendimentoIncerta);
    expect(banco.deleteMany).toHaveBeenCalledTimes(4);
  });
  it("a idempotência deriva da operação, estável e no formato do Atendimento", () => {
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
    expect(uuidDaOperacao("op-1")).toMatch(uuid); expect(uuidDaOperacao("op-1")).toBe(uuidDaOperacao("op-1"));
    expect(uuidDaOperacao("op-1")).not.toBe(uuidDaOperacao("op-2")); expect(uuidDaOperacao("op-1", "negocio")).not.toBe(uuidDaOperacao("op-1"));
  });
  it("executores montam o pedido da tela com a identidade da conexão", async () => {
    buscar.mockImplementation(async () => json({ id: "x", mensagemId: "m1", estado: "pendente", conversa: { id: conversa, versao: 3, estado: "humano", ultimaMensagem: "texto do cliente" } }, 200));
    const envio = await rodar("atendimento_mensagem_enviar", { conversaId: conversa, versao: 2, texto: "Olá" });
    expect(envio).toMatchObject({ sucesso: true, detalhes: { mensagemId: "m1", estado: "pendente", conversa: { id: conversa, versao: 3, estado: "humano" } } });
    expect(JSON.stringify(envio)).not.toContain("texto do cliente");
    expect(pedido(0)).toMatchObject({ rota: "/mensagens/envio", metodo: "POST", corpo: { conversaId: conversa, versao: 2, tipo: "text", texto: "Olá", idempotencia: uuidDaOperacao("op-1") } });
    await rodar("atendimento_mensagem_enviar", { conversaId: conversa, versao: 2, modeloId: "modelo_1" });
    expect(pedido(1).corpo).toEqual({ conversaId: conversa, versao: 2, tipo: "template", modeloId: "modelo_1", variaveis: [], idempotencia: uuidDaOperacao("op-1") });
    await rodar("atendimento_conversa_acao", { conversaId: conversa, versao: 2, acao: "devolver_ia" });
    expect(pedido(2)).toMatchObject({ rota: `/conversa/${conversa}/acao`, corpo: { acao: "ia", versao: 2 } });
    await rodar("atendimento_conversa_etiquetas", { conversaId: conversa, versao: 2, etiquetas: ["vip"] });
    expect(pedido(3).corpo).toMatchObject({ acao: "etiquetas", tags: ["vip"] });
    await rodar("atendimento_negocio_salvar", { conversaId: conversa, etapa: conversa, versao: 0, titulo: "Evento" }, "op-9");
    expect(pedido(4)).toMatchObject({ rota: "/pipeline", metodo: "POST", corpo: { id: uuidDaOperacao("op-9", "negocio"), idempotencia: uuidDaOperacao("op-9") } });
    await rodar("atendimento_contato_editar", { id: conversa, versao: 1, nome: "Pessoa fictícia", email: "", descricao: "", classificacao: "lead", etiquetas: [], notas: "" });
    expect(pedido(5)).toMatchObject({ rota: "/contatos/editar", metodo: "PUT", corpo: { tags: [], notas: "" } });
    for (const [c] of banco.create.mock.calls as unknown as [{ data: typeof acesso & { pedidoHash: string } }][]) { expect(c.data).toMatchObject(acesso); expect(c.data.pedidoHash).toMatch(/^[a-f0-9]{64}$/); }
  });
  it("recusas viram falha com motivo fixo; resultado desconhecido propaga para virar INCERTO", async () => {
    buscar.mockResolvedValueOnce(json({ erro: "OPERACAO_ASSUMIR_OBRIGATORIO" }, 409));
    expect(await rodar("atendimento_mensagem_enviar", { conversaId: conversa, versao: 2, texto: "Olá" })).toMatchObject({ sucesso: false, mensagem: expect.stringContaining("Assuma a conversa") });
    buscar.mockResolvedValueOnce(json({ erro: "OPERACAO_ACESSO_NEGADO", permissao: "mensagens.adicionar" }, 403));
    expect(await rodar("atendimento_mensagem_enviar", { conversaId: conversa, versao: 2, texto: "Olá" })).toMatchObject({ sucesso: false, mensagem: expect.stringContaining("mensagens.adicionar") });
    buscar.mockResolvedValueOnce(json({ erro: "texto livre do serviço" }, 400));
    const generica = await rodar("atendimento_conversa_nota", { conversaId: conversa, versao: 2, texto: "x" });
    expect(generica).toMatchObject({ sucesso: false }); expect(generica.mensagem).not.toContain("texto livre");
    buscar.mockRejectedValueOnce(new Error("prazo"));
    await expect(rodar("atendimento_conversa_nota", { conversaId: conversa, versao: 2, texto: "x" })).rejects.toBeInstanceOf(ErroEscritaAtendimentoIncerta);
    await expect(EXECUTORES_ATENDIMENTO.atendimento_conversa_nota({ conversaId: conversa }, { operacaoId: "op-1" })).rejects.toThrow("sem contexto");
  });
});
