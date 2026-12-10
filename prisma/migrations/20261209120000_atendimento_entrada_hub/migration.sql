-- Entrada no Atendimento a partir da sessão aberta no HUB, sem novo login. Aditiva.
-- O HUB grava um passe de uso único e vida curta (somente o hash) quando a pessoa
-- autenticada clica no atalho; o Atendimento o confere pela view somente leitura da
-- integração, relê a identidade e abre a própria sessão. A versão da sessão acompanha
-- o passe para que uma sessão do HUB revogada no intervalo não abra o Atendimento.
CREATE TABLE "AtendimentoEntradaHub" (
  "tokenHash" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "sessaoVersao" INTEGER NOT NULL,
  "expiraEm" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AtendimentoEntradaHub_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "AtendimentoEntradaHub_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AtendimentoEntradaHub_expiraEm_idx" ON "AtendimentoEntradaHub"("expiraEm");

-- O esquema e o papel da integração são privados do ambiente publicado. A view só é
-- criada onde a integração de identidade já existe e as tabelas estão em public; em
-- bases de teste (schema temporário próprio) a tabela existe e a view não é criada.
-- "expiraEm" é instante UTC em TIMESTAMP(3) sem fuso, como as demais datas do HUB.
DO $$ BEGIN
  IF to_regclass('atendimento_integracao.identidade') IS NOT NULL AND current_schema() = 'public' THEN
    EXECUTE 'CREATE VIEW atendimento_integracao.entrada_hub WITH (security_barrier=true) AS
      SELECT e."tokenHash" AS token_hash, e."usuarioId" AS usuario_id, e."sessaoVersao" AS sessao_versao
      FROM "AtendimentoEntradaHub" e
      WHERE e."expiraEm" > (now() AT TIME ZONE ''UTC'')';
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'donatella_identidade_operacao') THEN
      EXECUTE 'GRANT SELECT ON atendimento_integracao.entrada_hub TO donatella_identidade_operacao';
    END IF;
  END IF;
END $$;
