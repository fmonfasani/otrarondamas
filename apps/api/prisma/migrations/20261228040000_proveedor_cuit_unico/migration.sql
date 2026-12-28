-- D-PROC-15 / BR-PROC-003 (Owner, 2026-12-19): the CUIT is unique among a business's suppliers.
-- Checked before writing it: the read-only query of SPEC-PROC-001 §36, run by the Owner in
-- production on 2026-12-28, found no repeated CUIT. NULL (no CUIT) can repeat.
CREATE UNIQUE INDEX "Proveedor_businessId_cuit_key" ON "Proveedor"("businessId", "cuit");
