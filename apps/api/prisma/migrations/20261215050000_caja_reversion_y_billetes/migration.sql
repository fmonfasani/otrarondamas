-- SSD-CASH-001 PR 6, decisions of the Owner (2026-12-15). Additive only.

-- D-CASH-08: a wrong movement is not edited nor deleted; a new movement reverses it.
ALTER TABLE "MovimientoCaja" ADD COLUMN "revierteMovimientoId" TEXT;
CREATE UNIQUE INDEX "MovimientoCaja_businessId_id_key" ON "MovimientoCaja"("businessId", "id");
-- A movement is reversed at most once.
CREATE UNIQUE INDEX "MovimientoCaja_businessId_revierteMovimientoId_key"
  ON "MovimientoCaja"("businessId", "revierteMovimientoId");
-- Same composite-key rule as the other references of the table (ADR-DAT-020).
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_businessId_revierteMovimientoId_fkey"
  FOREIGN KEY ("businessId", "revierteMovimientoId") REFERENCES "MovimientoCaja"("businessId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_no_se_revierte_a_si_mismo_check"
  CHECK ("revierteMovimientoId" IS NULL OR "revierteMovimientoId" <> "id");

-- D-CASH-11: optional count by denomination.
ALTER TABLE "ArqueoCaja" ADD COLUMN "detalleBilletes" JSONB;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_detalleBilletes_check"
  CHECK ("detalleBilletes" IS NULL OR jsonb_typeof("detalleBilletes") = 'array');
