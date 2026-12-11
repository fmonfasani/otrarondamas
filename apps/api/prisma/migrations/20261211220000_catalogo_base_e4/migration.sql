-- F1e E4 (Owner 2026-12-11): the catalog version in which each base item last changed.
-- Additive, global table only (no business data); existing rows start at 1.

-- AlterTable
ALTER TABLE "CatalogoBaseItem" ADD COLUMN     "versionCambio" INTEGER NOT NULL DEFAULT 1;

