-- SSD-PROC-001 D-PROC-07, D-PROC-08 and D-PROC-13 (Owner, 2026-12-19: aplicar las recomendadas).
-- Additive only: one enum, three nullable columns and one unique index. No row or column is
-- deleted; PagoProveedor."medioPago" keeps the text as it was typed.
--
-- Rollback: DROP the index and the three columns, then DROP TYPE "MedioPagoProveedor".

-- D-PROC-07: the payment method as one of four values.
CREATE TYPE "MedioPagoProveedor" AS ENUM ('EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'OTRO');
ALTER TABLE "PagoProveedor" ADD COLUMN "medio" "MedioPagoProveedor";

-- Existing payments: the new column is filled from the text (it is new, nothing is overwritten).
-- The same reading the API uses: «Efectivo» in any case and without spaces around it is cash.
UPDATE "PagoProveedor"
SET "medio" = CASE lower(btrim("medioPago"))
  WHEN 'efectivo' THEN 'EFECTIVO'::"MedioPagoProveedor"
  WHEN 'transferencia' THEN 'TRANSFERENCIA'::"MedioPagoProveedor"
  WHEN 'cheque' THEN 'CHEQUE'::"MedioPagoProveedor"
  ELSE 'OTRO'::"MedioPagoProveedor"
END;

-- D-PROC-08: what a return took off the order's saldo, at the purchase line's cost.
ALTER TABLE "DevolucionProveedor" ADD COLUMN "importe" DECIMAL(18,2);

-- D-PROC-13: a retried return carries the same key and returns the first one.
ALTER TABLE "DevolucionProveedor" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "DevolucionProveedor_businessId_idempotencyKey_key" ON "DevolucionProveedor"("businessId", "idempotencyKey");
