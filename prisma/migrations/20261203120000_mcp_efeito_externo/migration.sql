-- Efeito externo de uma operação MCP aprovada (ex.: manifestação de NF-e na SEFAZ). Aditiva.
-- A operação aprovada apenas enfileira a linha, na mesma transação do recibo de
-- idempotência; o envio ocorre uma única vez, depois do commit, fora de qualquer prévia.
-- A entrada é apagada ao concluir; o resultado conserva somente o desfecho.
CREATE TABLE "McpEfeitoExterno" (
  "operacaoId" TEXT NOT NULL,
  "ferramenta" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "autorizacaoId" TEXT NOT NULL,
  "entrada" JSONB NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'PENDENTE',
  "resultado" JSONB,
  "iniciadoEm" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "McpEfeitoExterno_pkey" PRIMARY KEY ("operacaoId"),
  CONSTRAINT "McpEfeitoExterno_estado_check" CHECK ("estado" IN ('PENDENTE', 'EXECUTANDO', 'CONCLUIDO', 'FALHOU', 'INCERTO'))
);
CREATE INDEX "McpEfeitoExterno_estado_createdAt_idx" ON "McpEfeitoExterno"("estado", "createdAt");
