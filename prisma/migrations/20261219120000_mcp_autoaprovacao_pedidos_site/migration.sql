-- Autoaprovação de pedidos do Site por conexão MCP. Aditiva; desligada em toda conexão existente.
-- Ligada por um Administrador, dispensa a revisão humana apenas ao confirmar orçamento do canal
-- Site que traga o número do pedido no site. Emissão de nota fiscal não é alcançada.
ALTER TABLE "McpAutorizacao" ADD COLUMN "autoaprovacaoPedidosSite" BOOLEAN NOT NULL DEFAULT false;
