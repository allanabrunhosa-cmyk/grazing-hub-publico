-- Leitura do Atendimento pela conexão MCP, em nome do responsável. Aditiva.
-- O HUB grava um token de vida curta (somente o hash) a cada consulta; o Atendimento
-- o confere pela view somente leitura da integração e nunca enxerga o token do MCP.
-- A linha é apagada ao fim da consulta; a view ignora o que já expirou.
CREATE TABLE "AtendimentoAcessoDelegado" (
  "tokenHash" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "autorizacaoId" TEXT NOT NULL,
  "expiraEm" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AtendimentoAcessoDelegado_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "AtendimentoAcessoDelegado_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AtendimentoAcessoDelegado_autorizacaoId_fkey" FOREIGN KEY ("autorizacaoId") REFERENCES "McpAutorizacao"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AtendimentoAcessoDelegado_expiraEm_idx" ON "AtendimentoAcessoDelegado"("expiraEm");

-- O esquema e o papel da integração são privados do ambiente publicado. A view só é
-- criada onde a integração de identidade já existe e as tabelas estão em public; em
-- bases de teste (schema temporário próprio) a tabela existe e a view não é criada.
-- "expiraEm" é instante UTC em TIMESTAMP(3) sem fuso, como as demais datas do HUB.
DO $$ BEGIN
  IF to_regclass('atendimento_integracao.identidade') IS NOT NULL AND current_schema() = 'public' THEN
    EXECUTE 'CREATE VIEW atendimento_integracao.acesso_delegado WITH (security_barrier=true) AS
      SELECT d."tokenHash" AS token_hash, d."usuarioId" AS usuario_id
      FROM "AtendimentoAcessoDelegado" d
      WHERE d."expiraEm" > (now() AT TIME ZONE ''UTC'')';
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'donatella_identidade_operacao') THEN
      EXECUTE 'GRANT SELECT ON atendimento_integracao.acesso_delegado TO donatella_identidade_operacao';
    END IF;
  END IF;
END $$;
