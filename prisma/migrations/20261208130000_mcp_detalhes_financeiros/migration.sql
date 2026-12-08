-- Detalhes de leitura do financeiro por conexão MCP (anunciado como financeiro:detalhes:ler).
-- Aditiva; desligada em toda conexão existente. Ligada por um Administrador, acrescenta
-- descrições, contrapartes e vínculos às consultas financeiras que a conexão já faz.
ALTER TABLE "McpAutorizacao" ADD COLUMN "detalhesFinanceiros" BOOLEAN NOT NULL DEFAULT false;
