-- SSD-CAT-FOTO-001 PR-FOTO-04: the adjustment of a product photo (brightness, contrast, saturation,
-- warmth), applied when the photo is shown, and who chose it. Additive: existing rows keep null.
-- Rollback: DROP the two columns and the type; AJUSTE_FOTO stays in UsoLecturaIA (Postgres cannot
-- drop an enum value) and is harmless unused.
ALTER TYPE "UsoLecturaIA" ADD VALUE IF NOT EXISTS 'AJUSTE_FOTO';

CREATE TYPE "OrigenAjusteFoto" AS ENUM ('MANUAL', 'IA');

ALTER TABLE "ProductoFoto" ADD COLUMN "ajuste" JSONB;
ALTER TABLE "ProductoFoto" ADD COLUMN "ajusteOrigen" "OrigenAjusteFoto";
