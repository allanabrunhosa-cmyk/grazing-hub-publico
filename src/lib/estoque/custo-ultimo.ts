import "server-only";
import { Prisma } from "@/generated/prisma/client";

/**
 * Grava o último preço do insumo, base das receitas e do CMV. Só substitui um preço
 * de data igual ou anterior: entrada retroativa ou correção de documento antigo não
 * derruba um preço mais recente. Valores não positivos ou fora do cadastro são ignorados.
 */
export async function registrarCustoUltimo(tx: Prisma.TransactionClient, insumoId: string, custo: Prisma.Decimal | number | string, em: Date) {
  const valor = new Prisma.Decimal(custo).toDecimalPlaces(4);
  if (!valor.isFinite() || !valor.gt(0) || valor.gte(100000000)) return;
  await tx.insumo.updateMany({
    where: { id: insumoId, tipo: "INSUMO", OR: [{ custoUltimoEm: null }, { custoUltimoEm: { lte: em } }] },
    data: { custoUltimo: valor, custoUltimoEm: em },
  });
}
