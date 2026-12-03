-- OR-B4-060 C2 (Owner 2026-12-03): an Administrador assigns roles only when the Owner lets them.
-- Adds one column, false for everyone: from this deploy no Administrador assigns roles until the
-- Owner turns it on for them. No other change.
ALTER TABLE "Membership" ADD COLUMN "asignaRoles" BOOLEAN NOT NULL DEFAULT false;
