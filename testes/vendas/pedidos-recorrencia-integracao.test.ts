import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ prisma: null as PrismaClient | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ get prisma() { return estado.prisma; } }));
import { ordemPedidosNoCliente } from "@/lib/vendas/pedidos-recorrencia";

const schema = `teste_recorrencia_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
let banco: Client | null = null;

describe.skipIf(process.env.PEDIDOS_BANCO_TESTE !== "1")("Posição do pedido na sequência do cliente em PostgreSQL", () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "http://invalido");
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Exige banco local.");
    banco = new Client({ connectionString: url.toString() });
    await banco.connect();
    await banco.query(`CREATE SCHEMA "${schema}"`);
    await banco.query(`SET search_path TO "${schema}"`);
    await banco.query(`
      CREATE TABLE "ClienteVenda" (id text PRIMARY KEY, "unificadoEmId" text);
      CREATE TABLE "PedidoVenda" (id text PRIMARY KEY, "clienteId" text, status text, origem text DEFAULT 'INTERNO', "referenciaOrigem" text, "createdAt" timestamp, "confirmadoEm" timestamp, "dataCompra" date);
      INSERT INTO "ClienteVenda" VALUES ('ana', NULL), ('ana-antiga', 'ana'), ('bia', NULL);
      INSERT INTO "PedidoVenda" VALUES
        ('legado', 'ana-antiga', 'HISTORICO', 'HISTORICO_LEGADO', 'grazing-legado-orders', '2025-01-10', NULL, NULL),
        ('revertido', 'ana', 'HISTORICO_REVERTIDO', 'HISTORICO_LEGADO', 'grazing-legado-orders', '2025-01-11', NULL, NULL),
        ('cancelado', 'ana', 'CANCELADO', 'INTERNO', NULL, '2026-01-01', '2026-01-01', NULL),
        ('retroativo', 'ana', 'CONFIRMADO', 'INTERNO', NULL, '2026-05-01', '2026-05-01', '2026-02-01'),
        ('marco', 'ana', 'CONFIRMADO', 'INTERNO', NULL, '2026-03-01', '2026-03-02', NULL),
        ('rascunho', 'ana', 'RASCUNHO', 'INTERNO', NULL, '2026-03-03', NULL, NULL),
        ('bia-1', 'bia', 'CONFIRMADO', 'INTERNO', NULL, '2026-04-01', '2026-04-01', NULL),
        ('sem-cliente', NULL, 'CONFIRMADO', 'INTERNO', NULL, '2026-04-01', '2026-04-01', NULL);`);
    estado.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString(), options: `-c search_path=${schema}` }) });
  });
  afterAll(async () => {
    await estado.prisma?.$disconnect();
    if (banco) { await banco.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await banco.end(); }
  });

  it("soma histórico e cadastro unificado, respeita a data da compra e ignora o que não é venda", async () => {
    const ordem = await ordemPedidosNoCliente(["retroativo", "marco", "bia-1", "cancelado", "rascunho", "sem-cliente"]);
    expect(Object.fromEntries(ordem)).toEqual({ retroativo: 2, marco: 3, "bia-1": 1 });
    expect((await ordemPedidosNoCliente(["legado"])).get("legado")).toBe(1);
    expect((await ordemPedidosNoCliente([])).size).toBe(0);
  });
});
