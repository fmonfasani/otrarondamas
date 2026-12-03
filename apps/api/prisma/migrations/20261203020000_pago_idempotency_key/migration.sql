-- A retried payment (double click, network retry) returns the first one instead of charging twice.
-- Unique per Business, not global (a global key leaked a P2002 across tenants for Venta, SV7-H-12).
-- Existing rows keep NULL; PostgreSQL allows many NULLs under a unique index.
ALTER TABLE "Pago" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "Pago_empresaId_idempotencyKey_key" ON "Pago"("empresaId", "idempotencyKey");
