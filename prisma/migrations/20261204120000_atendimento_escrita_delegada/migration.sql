-- Escrita no Atendimento pela conexão MCP, em nome do responsável. Aditiva.
-- O token de escrita guarda o hash do pedido exato (método, rota e corpo): o
-- Atendimento só o aceita para aquele pedido. Tokens de leitura ficam com NULL e
-- nunca aparecem na view de escrita.
ALTER TABLE "AtendimentoAcessoDelegado" ADD COLUMN "pedidoHash" TEXT;

-- Mesmas condições da view de leitura (20261202120000): só onde a integração de
-- identidade existe e as tabelas estão em public.
DO $$ BEGIN
  IF to_regclass('atendimento_integracao.identidade') IS NOT NULL AND current_schema() = 'public' THEN
    EXECUTE 'CREATE VIEW atendimento_integracao.acesso_delegado_escrita WITH (security_barrier=true) AS
      SELECT d."tokenHash" AS token_hash, d."usuarioId" AS usuario_id, d."pedidoHash" AS pedido_hash
      FROM "AtendimentoAcessoDelegado" d
      WHERE d."pedidoHash" IS NOT NULL AND d."expiraEm" > (now() AT TIME ZONE ''UTC'')';
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'donatella_identidade_operacao') THEN
      EXECUTE 'GRANT SELECT ON atendimento_integracao.acesso_delegado_escrita TO donatella_identidade_operacao';
    END IF;
  END IF;
END $$;
