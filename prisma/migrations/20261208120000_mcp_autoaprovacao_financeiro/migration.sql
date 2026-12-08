-- Autoaprovação do financeiro por conexão MCP. Aditiva; desligada em toda conexão existente.
-- Ligada por um Administrador, dispensa a revisão humana de uma lista fixa de ações
-- financeiras até o limite por operação. Nenhuma conexão muda de comportamento aqui.
ALTER TABLE "McpAutorizacao" ADD COLUMN "autoaprovacaoFinanceiro" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "McpAutorizacao" ADD COLUMN "autoaprovacaoLimite" DECIMAL(12,2) NOT NULL DEFAULT 5000.00;

-- Registro permanente de cada execução sem revisão: quem, o quê, valor, motivo e
-- estado antes e depois. Sem FK para a conexão sobreviver ao histórico técnico.
CREATE TABLE "McpAutoaprovacao" (
  "id" TEXT NOT NULL,
  "operacaoId" TEXT NOT NULL,
  "autorizacaoId" TEXT NOT NULL,
  "conexaoNome" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "ferramenta" TEXT NOT NULL,
  "lancamentoIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "registros" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "valor" DECIMAL(14,2) NOT NULL,
  "limite" DECIMAL(12,2) NOT NULL,
  "motivo" TEXT NOT NULL,
  "antes" JSONB NOT NULL,
  "depois" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "McpAutoaprovacao_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "McpAutoaprovacao_operacaoId_key" ON "McpAutoaprovacao"("operacaoId");
CREATE INDEX "McpAutoaprovacao_autorizacaoId_createdAt_idx" ON "McpAutoaprovacao"("autorizacaoId", "createdAt");
CREATE INDEX "McpAutoaprovacao_createdAt_idx" ON "McpAutoaprovacao"("createdAt");
