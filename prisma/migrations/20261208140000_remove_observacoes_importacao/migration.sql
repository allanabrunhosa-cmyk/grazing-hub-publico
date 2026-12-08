-- Retira das observações operacionais dos produtos o texto gerado pela importação de
-- catálogo ("Importado de <origem>. Conferir antes de ativar." e pendências), que saía
-- impresso na ficha técnica. As pendências continuam em IdentidadeExternaVenda.dadosOrigem.
-- Reversão: os valores anteriores ficam na tabela de apoio abaixo; para restaurar,
--   UPDATE "ProdutoVenda" p SET "observacoes" = b."observacoes"
--   FROM "ApoioObservacoesImportacao20261208" b WHERE b."id" = p."id" AND p."observacoes" IS NULL;
CREATE TABLE IF NOT EXISTS "ApoioObservacoesImportacao20261208" AS
  SELECT "id", "observacoes" FROM "ProdutoVenda"
  WHERE "observacoes" LIKE 'Importado de %. Conferir antes de ativar.%';

UPDATE "ProdutoVenda" SET "observacoes" = NULL
  WHERE "observacoes" LIKE 'Importado de %. Conferir antes de ativar.%';
