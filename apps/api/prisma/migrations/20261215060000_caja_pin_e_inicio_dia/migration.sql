-- SSD-CASH-001 PR 7, decisions of the Owner (2026-12-15). Additive only.

-- D-CASH-05: whoever receives the cash confirms with their own 4-digit PIN (stored as a bcrypt hash).
ALTER TABLE "Usuario"
  ADD COLUMN "pinCajaHash" TEXT,
  ADD COLUMN "pinCajaFallidos" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pinCajaBloqueadoHasta" TIMESTAMP(3);
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_pinCajaFallidos_check" CHECK ("pinCajaFallidos" >= 0);

-- D-CASH-21: hour at which the business day starts (0 = midnight, the old behavior).
ALTER TABLE "Caja" ADD COLUMN "inicioDiaHora" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Caja" ADD CONSTRAINT "Caja_inicioDiaHora_check" CHECK ("inicioDiaHora" BETWEEN 0 AND 23);
