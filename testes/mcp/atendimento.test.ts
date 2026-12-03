import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

vi.mock("server-only", () => ({}));
const banco = vi.hoisted(() => ({ create: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({ count: 1 })) }));
vi.mock("@/lib/prisma", () => ({ bancoPrincipal: { atendimentoAcessoDelegado: banco } }));

import { ErroLeituraAtendimento, lerAtendimento, LIMITES_LEITURA_ATENDIMENTO, ROTAS_LEITURA_ATENDIMENTO } from "@/lib/atendimento/leitura-delegada";
import { ADAPTADORES_ATENDIMENTO } from "@/lib/mcp/atendimento";
import { FUNCOES_ATENDIMENTO_MCP } from "@/lib/mcp/registro-atendimento";
import { FUNCOES_MCP, exigenciasDaFuncaoMcp } from "@/lib/mcp/catalogo";
import { permiteFuncaoMcp, ErroMcp } from "@/lib/mcp/politica";
import { RECURSOS_ATENDIMENTO } from "@/lib/permissoes/atendimento";

const acesso = { usuarioId: "usuario-ficticio", autorizacaoId: "autorizacao-ficticia" };
const ambiente = { acesso, sessao: {}, chave: "", operacaoId: "" } as unknown as Parameters<typeof ADAPTADORES_ATENDIMENTO.atendimento_conversas>[1];
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
let buscar: ReturnType<typeof vi.fn>;
beforeEach(() => { banco.create.mockClear(); banco.deleteMany.mockClear(); buscar = vi.fn(async () => json({ registros: [], pagina: 0, mais: false })); vi.stubGlobal("fetch", buscar); });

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
  it("são todas consultas, sem escrita nem confirmação, com recursos do catálogo central", () => {
    const recursos = new Set(RECURSOS_ATENDIMENTO.map(r => r.id));
    expect(FUNCOES_ATENDIMENTO_MCP).toHaveLength(7);
    for (const f of FUNCOES_ATENDIMENTO_MCP) {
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
});
