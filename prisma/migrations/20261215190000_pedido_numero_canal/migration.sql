-- Número do pedido no canal de venda: Site (5 dígitos), iFood (4 dígitos) e
-- Giuliana Flores (letra + 3 dígitos). Aditiva: pedidos anteriores ficam nulos e
-- continuam exibindo o número interno. Sem unicidade: iFood e GFL reutilizam números.
ALTER TABLE "PedidoVenda" ADD COLUMN "numeroCanal" TEXT;
ALTER TABLE "PedidoVenda" ADD CONSTRAINT "PedidoVenda_numeroCanal_formato"
  CHECK ("numeroCanal" IS NULL OR "numeroCanal" ~ '^([0-9]{4,5}|[A-Z][0-9]{3})$');
