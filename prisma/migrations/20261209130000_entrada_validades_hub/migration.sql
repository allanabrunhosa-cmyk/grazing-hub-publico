-- Entrada nos endereços dedicados da própria aplicação (Validades) a partir da sessão
-- aberta no HUB, sem novo login. Aditiva. O HUB grava um passe de uso único e vida curta
-- (somente o hash), preso ao destino e à versão da sessão; o endereço de destino o consome
-- e abre a própria sessão. Tabela separada da entrada do Atendimento: a view da integração
-- não enxerga estes passes e um passe não serve em outro destino.
CREATE TABLE "EntradaHostPasse" (
  "tokenHash" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "sessaoVersao" INTEGER NOT NULL,
  "destino" TEXT NOT NULL,
  "expiraEm" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EntradaHostPasse_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "EntradaHostPasse_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EntradaHostPasse_expiraEm_idx" ON "EntradaHostPasse"("expiraEm");
