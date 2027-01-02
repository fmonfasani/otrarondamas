-- D-CAT-01 A (Owner 2026-12-21): the IVA rate of each product, for Billing.
-- Every product takes 21 % and stays "not reviewed" until the business chooses or confirms it.
-- Adds columns with a default only: no row is rewritten by hand and nothing is dropped.

CREATE TYPE "AlicuotaIva" AS ENUM ('IVA_0', 'IVA_2_5', 'IVA_5', 'IVA_10_5', 'IVA_21', 'IVA_27', 'EXENTO', 'NO_GRAVADO');

ALTER TABLE "Producto"
  ADD COLUMN "alicuotaIva" "AlicuotaIva" NOT NULL DEFAULT 'IVA_21',
  ADD COLUMN "alicuotaIvaRevisada" BOOLEAN NOT NULL DEFAULT false;
