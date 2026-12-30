-- D-PAY-22..27 (Owner, 2026-12-30; SPEC-PAY-001 §37.5): a store's checkout paid by bank transfer.
-- The customer says «Ya transferí»: the checkout waits for the business to confirm it
-- (ESPERA_TRANSFERENCIA) until confirmarAntes, holding its units (BR-PAY-038). The business
-- confirms it (PAGADO, it becomes the order) or says it did not arrive (TRANSFERENCIA_RECHAZADA).
ALTER TYPE "EstadoCheckout" ADD VALUE IF NOT EXISTS 'ESPERA_TRANSFERENCIA';
ALTER TYPE "EstadoCheckout" ADD VALUE IF NOT EXISTS 'TRANSFERENCIA_RECHAZADA';

ALTER TABLE "CheckoutPedido"
  ADD COLUMN "medioPago" TEXT NOT NULL DEFAULT 'MERCADOPAGO',
  ADD COLUMN "transferenciaAvisadaAt" TIMESTAMP(3),
  ADD COLUMN "confirmarAntes" TIMESTAMP(3),
  ADD COLUMN "referenciaTransferencia" TEXT,
  ADD COLUMN "comprobanteKey" TEXT,
  ADD COLUMN "comprobanteMime" TEXT;

ALTER TABLE "CheckoutPedido" ADD CONSTRAINT "CheckoutPedido_medioPago_catalogo"
  CHECK ("medioPago" IN ('MERCADOPAGO', 'transferencia'));

CREATE INDEX "CheckoutPedido_estado_confirmarAntes_idx" ON "CheckoutPedido"("estado", "confirmarAntes");
