-- SPEC-CASH-001 BR-CASH-031 / DM-CASH-02 (Owner, 2026-12-17: «Arrancá duplicados»): a manual cash
-- movement carries an optional idempotency key, unique per business like Pago's and Venta's, so a
-- retried request returns the first movement instead of recording it twice. Additive only:
-- existing movements keep no key, and NULLs never collide in a unique index.
ALTER TABLE "MovimientoCaja" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "MovimientoCaja_businessId_idempotencyKey_key" ON "MovimientoCaja"("businessId", "idempotencyKey");
