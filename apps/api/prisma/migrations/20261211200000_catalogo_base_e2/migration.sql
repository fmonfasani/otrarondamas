-- F1e E2 (Owner 2026-12-11): where a product was copied from (base catalog item + version).
-- Nullable, no FK (the base catalog is global); additive, no backfill.

-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "catalogoBaseItemId" TEXT,
ADD COLUMN     "catalogoBaseVersion" INTEGER;

-- CreateIndex
CREATE INDEX "Producto_empresaId_catalogoBaseItemId_idx" ON "Producto"("empresaId", "catalogoBaseItemId");

