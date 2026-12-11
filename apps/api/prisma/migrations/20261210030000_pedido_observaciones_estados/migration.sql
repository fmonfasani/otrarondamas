-- P04-V03 (Owner, 2026-12-10): order notes and two states. Adds enum values and nullable columns;
-- no existing row changes.

-- The store asks the customer to change the order (they accept or cancel), or rejects it.
ALTER TYPE "EstadoPedido" ADD VALUE IF NOT EXISTS 'REQUIERE_MODIFICACION';
ALTER TYPE "EstadoPedido" ADD VALUE IF NOT EXISTS 'RECHAZADO';

-- The customer's notes, carried from the checkout to the order; the store's request to change.
ALTER TABLE "CheckoutPedido" ADD COLUMN "observaciones" TEXT;
ALTER TABLE "Pedido" ADD COLUMN "observaciones" TEXT;
ALTER TABLE "Pedido" ADD COLUMN "motivoModificacion" TEXT;

ALTER TABLE "CheckoutPedido" ADD CONSTRAINT "CheckoutPedido_observaciones_check" CHECK (char_length("observaciones") <= 500);
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_observaciones_check" CHECK (char_length("observaciones") <= 500);
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_motivoModificacion_check" CHECK (char_length("motivoModificacion") <= 500);
