-- D-SAL-12 (SSD-SAL-001): a sale's idempotency key is unique per business, like Pago's.
-- A global UNIQUE let one business learn that another had used a key. Moving from global to
-- per business can never find duplicates: every key that was unique globally stays unique
-- within its business.
DROP INDEX IF EXISTS "Venta_idempotencyKey_key";
CREATE UNIQUE INDEX "Venta_businessId_idempotencyKey_key" ON "Venta"("businessId", "idempotencyKey");
