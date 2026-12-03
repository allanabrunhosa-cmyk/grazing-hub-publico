import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => {
  class ErroPermissao extends Error {}
  return { ErroPermissao, linha: null as null | Record<string, unknown>, permitido: true, executor: vi.fn(), contexto: [] as unknown[] };
});
vi.mock("@/lib/permissoes/servidor", () => ({ ErroPermissao: m.ErroPermissao }));
vi.mock("@/lib/mcp/efeito-pendente", () => ({ permitirEfeitoPendenteMcp: vi.fn(async () => m.permitido) }));
vi.mock("@/lib/mcp/notas-efeitos", () => ({ EXECUTORES_NOTAS: { notas_manifestar: m.executor } }));
vi.mock("@/lib/mcp/rh-efeitos", () => ({ EXECUTORES_RH: {} }));
vi.mock("@/lib/prisma", () => {
  const efeitos = {
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { m.linha = { estado: "PENDENTE", resultado: null, iniciadoEm: null, ...data }; return m.linha; }),
    // Reivindicação atômica: só passa de PENDENTE para EXECUTANDO uma vez.
    updateMany: vi.fn(async ({ where, data }: { where: { estado: string }; data: Record<string, unknown> }) => { if (!m.linha || m.linha.estado !== where.estado) return { count: 0 }; Object.assign(m.linha, data); return { count: 1 }; }),
    findUnique: vi.fn(async () => m.linha ? { ...m.linha } : null),
    update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { Object.assign(m.linha!, data); return { ...m.linha }; }),
  };
  const banco = { mcpEfeitoExterno: efeitos, usuario: { findUnique: vi.fn(async () => ({ sessaoVersao: 4 })) }, $transaction: async (f: (tx: unknown) => unknown) => f({}) };
  return { bancoPrincipal: banco, prisma: banco };
});

import { concluirEfeitoExterno, enfileirarEfeitoExterno } from "@/lib/mcp/efeito-externo";
import { contextoExecucao } from "@/lib/contexto-execucao";

const ambiente = { operacaoId: "operacao-ficticia", sessao: { userId: "usuario-ficticio" }, acesso: { autorizacaoId: "conexao-ficticia" } };
const dados = { notaFiscalId: "nota-ficticia", tipo: "CIENCIA_DA_OPERACAO" };
beforeEach(() => { m.linha = null; m.permitido = true; m.contexto = []; m.executor.mockReset(); m.executor.mockImplementation(async () => { m.contexto.push(contextoExecucao()); return { sucesso: true, mensagem: "Evento registrado (fictício).", detalhes: { protocolo: "135000000000000" } }; }); });

describe("efeito externo de operação MCP aprovada", () => {
  it("enfileirar apenas grava a linha pendente: nenhum executor roda na proposta", async () => {
    const r = await enfileirarEfeitoExterno("notas_manifestar", dados, ambiente);
    expect(r).toMatchObject({ id: "operacao-ficticia", estado: "PENDENTE" });
    expect(m.linha).toMatchObject({ operacaoId: "operacao-ficticia", ferramenta: "notas_manifestar", usuarioId: "usuario-ficticio", autorizacaoId: "conexao-ficticia", entrada: dados });
    expect(m.executor).not.toHaveBeenCalled();
    await expect(enfileirarEfeitoExterno("funcao_sem_executor", dados, ambiente)).rejects.toThrow();
    await expect(enfileirarEfeitoExterno("notas_manifestar", dados, { ...ambiente, operacaoId: "" })).rejects.toThrow();
  });
  it("executa uma única vez, com a identidade da conexão e sem transação do MCP, e apaga a entrada", async () => {
    await enfileirarEfeitoExterno("notas_manifestar", dados, ambiente);
    const primeira = await concluirEfeitoExterno("operacao-ficticia");
    expect(primeira).toMatchObject({ executou: true, situacao: { estado: "CONCLUIDO", mensagem: "Evento registrado (fictício).", protocolo: "135000000000000" } });
    expect(m.executor).toHaveBeenCalledExactlyOnceWith(dados, { operacaoId: "operacao-ficticia" });
    expect(m.contexto[0]).toEqual({ usuarioId: "usuario-ficticio", sessaoVersao: 4, autorizacaoId: "conexao-ficticia" });
    expect(m.linha).toMatchObject({ estado: "CONCLUIDO", entrada: {} });
    const repetida = await concluirEfeitoExterno("operacao-ficticia");
    expect(repetida).toMatchObject({ executou: false, situacao: { estado: "CONCLUIDO", protocolo: "135000000000000" } });
    expect(m.executor).toHaveBeenCalledTimes(1);
  });
  it("chamadas simultâneas não enviam duas vezes: a segunda lê 'em andamento'", async () => {
    await enfileirarEfeitoExterno("notas_manifestar", dados, ambiente);
    let liberar!: () => void;
    m.executor.mockImplementationOnce(() => new Promise(resolve => { liberar = () => resolve({ sucesso: true, mensagem: "ok" }); }));
    const primeira = concluirEfeitoExterno("operacao-ficticia");
    await vi.waitFor(() => expect(m.executor).toHaveBeenCalledTimes(1));
    expect((await concluirEfeitoExterno("operacao-ficticia"))).toMatchObject({ executou: false, situacao: { estado: "EM_ANDAMENTO" } });
    liberar();
    expect((await primeira).situacao.estado).toBe("CONCLUIDO");
    expect(m.executor).toHaveBeenCalledTimes(1);
  });
  it("conexão, sessão ou consentimento alterados antes do envio: nada é enviado", async () => {
    await enfileirarEfeitoExterno("notas_manifestar", dados, ambiente);
    m.permitido = false;
    expect(await concluirEfeitoExterno("operacao-ficticia")).toMatchObject({ executou: true, situacao: { estado: "FALHOU" } });
    expect(m.executor).not.toHaveBeenCalled();
    expect(m.linha).toMatchObject({ estado: "FALHOU", entrada: {} });
  });
  it("recusa da regra vira FALHOU; permissão negada vira FALHOU; erro inesperado vira INCERTO sem reenvio", async () => {
    for (const [falha, estado] of [[async () => ({ sucesso: false, mensagem: "Rejeição 999 (fictícia)." }), "FALHOU"], [async () => { throw new m.ErroPermissao("negado"); }, "FALHOU"], [async () => { throw new Error("rede"); }, "INCERTO"]] as const) {
      m.linha = null; m.executor.mockReset(); m.executor.mockImplementation(falha);
      await enfileirarEfeitoExterno("notas_manifestar", dados, ambiente);
      expect((await concluirEfeitoExterno("operacao-ficticia")).situacao.estado).toBe(estado);
      expect((await concluirEfeitoExterno("operacao-ficticia"))).toMatchObject({ executou: false, situacao: { estado } });
      expect(m.executor).toHaveBeenCalledTimes(1);
    }
    expect(JSON.stringify(m.linha)).not.toContain("rede");
  });
  it("execução presa há mais de cinco minutos é informada como incerta, nunca reexecutada", async () => {
    m.linha = { operacaoId: "operacao-ficticia", ferramenta: "notas_manifestar", estado: "EXECUTANDO", resultado: null, iniciadoEm: new Date(Date.now() - 6 * 60_000) };
    expect(await concluirEfeitoExterno("operacao-ficticia")).toMatchObject({ executou: false, situacao: { estado: "INCERTO" } });
    expect(await concluirEfeitoExterno("inexistente")).toMatchObject({ executou: false });
    expect(m.executor).not.toHaveBeenCalled();
  });
});
