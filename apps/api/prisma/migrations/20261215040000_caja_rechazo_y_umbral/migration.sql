-- SSD-CASH-001 PR 3, decisions of the Owner (2026-12-15).
-- Additive only: existing rows keep working (threshold 5000, counts not rejected).

-- D-CASH-02: each business sets its own difference threshold; it starts at the old fixed 5000.
ALTER TABLE "Caja" ADD COLUMN "umbralDiferencia" DECIMAL(18,2) NOT NULL DEFAULT 5000;
ALTER TABLE "Caja" ADD CONSTRAINT "Caja_umbralDiferencia_check" CHECK ("umbralDiferencia" >= 0);

-- D-CASH-04: a pending difference is authorized or rejected; a rejected count asks for a new count.
ALTER TABLE "ArqueoCaja"
  ADD COLUMN "rechazadoPorId" TEXT,
  ADD COLUMN "rechazadoAt" TIMESTAMP(3),
  ADD COLUMN "motivoRechazo" TEXT;

-- Same composite-key rule as the other user references of the table (ADR-DAT-020).
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_rechazadoPorId_fkey"
  FOREIGN KEY ("businessId", "rechazadoPorId") REFERENCES "Usuario"("businessId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A count is either authorized or rejected, never both; a rejection always says who, when and why.
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_autorizado_o_rechazado_check"
  CHECK (NOT ("autorizacionId" IS NOT NULL AND "rechazadoAt" IS NOT NULL));
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_rechazo_completo_check"
  CHECK (
    ("rechazadoAt" IS NULL AND "rechazadoPorId" IS NULL AND "motivoRechazo" IS NULL)
    OR ("rechazadoAt" IS NOT NULL AND "rechazadoPorId" IS NOT NULL AND "motivoRechazo" IS NOT NULL)
  );
