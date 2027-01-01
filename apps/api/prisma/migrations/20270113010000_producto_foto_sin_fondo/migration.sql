-- SSD-CAT-FOTO-001 PR 3 (Owner, 2026-12-30: «Sí, con pincel»): each photo can keep a version
-- without its background, made in the browser without AI; the store shows it when it is on.
-- EXPAND only: four columns, three of them empty and one with a default; no row changes meaning
-- (no photo has a version without background yet, so the store keeps showing the original).
--
-- Rollback: ALTER TABLE "ProductoFoto" DROP COLUMN "sinFondoKey", DROP COLUMN "sinFondoBytes", DROP COLUMN "sinFondoAt", DROP COLUMN "usarSinFondo";
-- (delete first the files named by "sinFondoKey", or they stay orphaned in the photos folder).

-- AlterTable
ALTER TABLE "ProductoFoto" ADD COLUMN "sinFondoKey" TEXT;
ALTER TABLE "ProductoFoto" ADD COLUMN "sinFondoBytes" INTEGER;
ALTER TABLE "ProductoFoto" ADD COLUMN "sinFondoAt" TIMESTAMP(3);
ALTER TABLE "ProductoFoto" ADD COLUMN "usarSinFondo" BOOLEAN NOT NULL DEFAULT true;
