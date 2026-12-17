-- SPEC-CASH-001 BR-CASH-043, D-CASH-25 (Owner, 2026-12-17): the opening amount starts from the
-- last closing; when whoever opens changes it, the reason stays on the opening. Additive only:
-- existing openings keep no reason.
ALTER TABLE "AperturaCaja" ADD COLUMN "motivoMontoInicial" TEXT;

-- 3 to 200 characters, as VAL-CASH-04.
ALTER TABLE "AperturaCaja" ADD CONSTRAINT "AperturaCaja_motivoMontoInicial_check"
  CHECK ("motivoMontoInicial" IS NULL OR char_length("motivoMontoInicial") BETWEEN 3 AND 200);
