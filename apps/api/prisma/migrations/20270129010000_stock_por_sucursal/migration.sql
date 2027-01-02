-- SSD-SUC-001 stage E3: the stock of each branch. A lot already knows its deposit, and a deposit its
-- branch; what was missing is that the same lot number of a product may be in two deposits, which is
-- what a transfer between branches leaves. No row changes: today every lot of a business with one
-- branch is in its main deposit, so the new key accepts all of them.
--
-- The new index is created before the old one is dropped, so there is always one in force.
CREATE UNIQUE INDEX "Lote_productoId_numeroLote_businessId_ubicacionId_key" ON "Lote"("productoId", "numeroLote", "businessId", "ubicacionId");
DROP INDEX "Lote_productoId_numeroLote_businessId_key";

CREATE INDEX "Lote_businessId_ubicacionId_productoId_idx" ON "Lote"("businessId", "ubicacionId", "productoId");
