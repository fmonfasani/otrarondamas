-- SSD-CAT-FOTO-001 (Owner, 2026-12-30: «Sí, etiquetas libres»): the Fotos screen finds photos by
-- free tags (BR-FOTO-011) and refuses a change made over an older copy of a photo (§30).
-- EXPAND only: two columns with defaults and one index; existing rows get no tags and their
-- creation time as last change. Row-level security of "ProductoFoto" already covers them.
--
-- Rollback: DROP INDEX "ProductoFoto_etiquetas_idx"; ALTER TABLE "ProductoFoto" DROP COLUMN "etiquetas", DROP COLUMN "updatedAt";

-- AlterTable
ALTER TABLE "ProductoFoto" ADD COLUMN "etiquetas" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ProductoFoto" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "ProductoFoto" SET "updatedAt" = "createdAt";

-- CreateIndex
CREATE INDEX "ProductoFoto_etiquetas_idx" ON "ProductoFoto" USING GIN ("etiquetas");
