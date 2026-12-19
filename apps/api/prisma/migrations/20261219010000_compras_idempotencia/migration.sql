-- SSD-PROC-001 D-PROC-13 (Owner, 2026-12-19: aplicar las recomendadas): a goods receipt and a
-- supplier payment carry an optional idempotency key, unique per business like Pago's, Venta's
-- and MovimientoCaja's, so a retried request returns the first record instead of writing it
-- twice. Additive only: existing rows keep no key, and NULLs never collide in a unique index.
ALTER TABLE "RecepcionCompra" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "PagoProveedor" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "RecepcionCompra_businessId_idempotencyKey_key" ON "RecepcionCompra"("businessId", "idempotencyKey");
CREATE UNIQUE INDEX "PagoProveedor_businessId_idempotencyKey_key" ON "PagoProveedor"("businessId", "idempotencyKey");
