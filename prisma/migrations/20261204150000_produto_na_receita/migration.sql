-- Produto pronto dentro da receita de outro produto (ex.: Cesta de pães na Grazing para 10).
-- Aditiva: nenhuma linha existente é alterada. As linhas de ComponenteProdutoVenda com
-- "origemProdutoId" preenchido são derivadas pelo servidor a partir do produto indicado.
CREATE TABLE "ProdutoReceitaVenda" (
  "id" TEXT NOT NULL,
  "produtoId" TEXT NOT NULL,
  "componenteId" TEXT NOT NULL,
  "quantidade" DECIMAL NOT NULL,
  "ordem" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ProdutoReceitaVenda_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProdutoReceitaVenda_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "ProdutoVenda"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProdutoReceitaVenda_componenteId_fkey" FOREIGN KEY ("componenteId") REFERENCES "ProdutoVenda"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProdutoReceitaVenda_sem_autorreferencia" CHECK ("produtoId" <> "componenteId"),
  CONSTRAINT "ProdutoReceitaVenda_quantidade_positiva" CHECK ("quantidade" > 0)
);
CREATE UNIQUE INDEX "ProdutoReceitaVenda_produtoId_componenteId_key" ON "ProdutoReceitaVenda"("produtoId","componenteId");
CREATE INDEX "ProdutoReceitaVenda_componenteId_idx" ON "ProdutoReceitaVenda"("componenteId");

ALTER TABLE "ComponenteProdutoVenda" ADD COLUMN "origemProdutoId" TEXT;

-- O mesmo insumo pode constar como ingrediente direto e também vir de um produto da receita.
-- A unicidade dos ingredientes diretos continua garantida por índice parcial.
DROP INDEX "ComponenteProdutoVenda_produtoId_insumoId_key";
CREATE INDEX "ComponenteProdutoVenda_produtoId_insumoId_idx" ON "ComponenteProdutoVenda"("produtoId","insumoId");
CREATE UNIQUE INDEX "ComponenteProdutoVenda_direto_unico" ON "ComponenteProdutoVenda"("produtoId","insumoId") WHERE "origemProdutoId" IS NULL;
