-- D-PROC-15 (Owner, 2026-12-19): soft delete of a supplier, with its reason and when.
-- Additive: every existing supplier stays active.
-- The unique CUIT per business (BR-PROC-003) is checked by the API for now; its database index
-- goes in its own migration after a read-only check that there are no duplicates (SPEC-PROC-001 §36).
ALTER TABLE "Proveedor" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Proveedor" ADD COLUMN "bajaMotivo" TEXT;
ALTER TABLE "Proveedor" ADD COLUMN "bajaAt" TIMESTAMP(3);
