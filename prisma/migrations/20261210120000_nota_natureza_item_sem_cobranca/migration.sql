-- Naturezas de operação na conferência de notas recebidas. Aditiva.
-- 1) Cópia do <natOp> na nota, para a coluna "Natureza" da lista (o XML continua sendo a fonte).
-- 2) Item sem cobrança (bonificação, brinde, amostra): entra no estoque a custo zero, sem despesa.
ALTER TABLE "NotaFiscalRecebida" ADD COLUMN "naturezaOperacao" VARCHAR(60);
ALTER TABLE "NotaFiscalItem" ADD COLUMN "semCobranca" BOOLEAN NOT NULL DEFAULT false;

-- Notas já armazenadas: lê a natureza do XML completo, desfazendo as entidades XML básicas.
UPDATE "NotaFiscalRecebida"
SET "naturezaOperacao" = left(btrim(replace(replace(replace(replace(replace(
      substring("xml" from '<natOp>([^<]*)</natOp>'),
      '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&apos;', ''''), '&amp;', '&')), 60)
WHERE "xml" IS NOT NULL AND "naturezaOperacao" IS NULL
  AND substring("xml" from '<natOp>([^<]*)</natOp>') IS NOT NULL;
