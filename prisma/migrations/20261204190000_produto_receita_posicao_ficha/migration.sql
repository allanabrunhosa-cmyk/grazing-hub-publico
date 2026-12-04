-- Produto pronto passa a ocupar uma linha da lista de ingredientes: posicao na lista
-- unificada (nulo = ao final) e exibicao na ficha de montagem.
ALTER TABLE "ProdutoReceitaVenda" ADD COLUMN "posicao" INTEGER;
ALTER TABLE "ProdutoReceitaVenda" ADD COLUMN "exibirFicha" BOOLEAN NOT NULL DEFAULT true;
