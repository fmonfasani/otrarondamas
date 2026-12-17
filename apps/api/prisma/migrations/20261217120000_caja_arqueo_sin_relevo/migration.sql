-- SPEC-CASH-001 BR-CASH-041, D-CASH-22 (Owner, 2026-12-17): a business where nobody else can
-- receive the register counts it alone ("sin relevo"). Additive only: existing counts stay as
-- they are (sinRelevo false, no reason).
ALTER TABLE "ArqueoCaja"
  ADD COLUMN "sinRelevo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "motivoSinRelevo" TEXT;

-- A count without relief has no other person: whoever counts is recorded as the receiver.
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_sinRelevo_check"
  CHECK (NOT "sinRelevo" OR "usuarioEntranteId" = "usuarioId");

-- The reason belongs only to a count without relief, 3 to 200 characters (VAL-CASH-04).
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_motivoSinRelevo_check"
  CHECK (
    "motivoSinRelevo" IS NULL
    OR ("sinRelevo" AND char_length("motivoSinRelevo") BETWEEN 3 AND 200)
  );
