import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ORIGEM_HISTORICA } from "./historico-dominio";

/**
 * Posição de cada pedido na sequência de compras do cliente (1 = primeira compra).
 * Considera a mesma coorte das métricas de Clientes: confirmados e históricos importados.
 * Cadastros unificados contam juntos. Orçamentos, cancelados, declinados e estornados ficam sem posição.
 */
export async function ordemPedidosNoCliente(pedidoIds: readonly string[]): Promise<Map<string, number>> {
  if (!pedidoIds.length) return new Map();
  const ids = Prisma.join([...pedidoIds]);
  const historico = Prisma.sql`(p."origem" = 'HISTORICO_LEGADO' OR p."referenciaOrigem" = ${ORIGEM_HISTORICA})`;
  const linhas = await prisma.$queryRaw<{ id: string; posicao: number }[]>(Prisma.sql`
    WITH raizes AS (
      SELECT DISTINCT COALESCE(c."unificadoEmId", c."id") AS raiz
      FROM "PedidoVenda" p JOIN "ClienteVenda" c ON c."id" = p."clienteId" WHERE p."id" IN (${ids})
    ), sequencia AS (
      SELECT p."id", ROW_NUMBER() OVER (
        PARTITION BY COALESCE(c."unificadoEmId", c."id")
        ORDER BY CASE WHEN p."dataCompra" IS NOT NULL THEN p."dataCompra"::timestamp WHEN ${historico} THEN p."createdAt" ELSE COALESCE(p."confirmadoEm", p."createdAt") END, p."createdAt", p."id"
      )::int AS posicao
      FROM "ClienteVenda" c JOIN "PedidoVenda" p ON p."clienteId" = c."id"
      WHERE (c."id" IN (SELECT raiz FROM raizes) OR c."unificadoEmId" IN (SELECT raiz FROM raizes))
        AND (p."status" = 'CONFIRMADO' OR (p."status" = 'HISTORICO' AND ${historico}))
    )
    SELECT "id", posicao FROM sequencia WHERE "id" IN (${ids})`);
  return new Map(linhas.map(l => [l.id, Number(l.posicao)]));
}
