-- Ultimo preco registrado do insumo (por unidade de controle), base do custo das
-- receitas e do CMV dos produtos. O custo medio contabil ("custoMedio") nao muda.
ALTER TABLE "Insumo" ADD COLUMN "custoUltimo" DECIMAL(12,4);
ALTER TABLE "Insumo" ADD COLUMN "custoUltimoEm" TIMESTAMP(3);

-- Carga inicial: entrada com valor mais recente e nao estornada de cada insumo.
-- Sem entrada com valor, o campo fica nulo e a receita segue usando o custo do cadastro.
UPDATE "Insumo" i
SET "custoUltimo" = u.custo, "custoUltimoEm" = u."createdAt"
FROM (
  SELECT DISTINCT ON (m."insumoId") m."insumoId", m."createdAt",
    ROUND(CASE WHEN m."custoUnitario" > 0 THEN m."custoUnitario" ELSE m."valorTotal" / m."quantidade" END, 4) AS custo
  FROM "MovimentacaoEstoque" m
  WHERE m."tipo" IN ('ENTRADA_COMPRA', 'AJUSTE_ENTRADA')
    AND (m."custoUnitario" > 0 OR (m."valorTotal" > 0 AND m."quantidade" > 0))
    AND NOT EXISTS (SELECT 1 FROM "MovimentacaoEstoque" e WHERE e."estornoDeId" = m."id")
  ORDER BY m."insumoId", m."createdAt" DESC, m."id" DESC
) u
WHERE i."id" = u."insumoId" AND i."tipo" = 'INSUMO' AND u.custo > 0 AND u.custo < 100000000;
