-- D-CAT-08 A (Owner 2026-12-21): a barcode names one product of the business.
-- Products without a barcode (NULL) never clash. Presentations already have the same rule
-- ("Presentacion_businessId_codigoBarras_key"); products against presentations are checked in
-- the writing transaction (catalog/barcode-lock.ts).
--
-- BEFORE DEPLOYING: 13-AUDIT/D-CAT-08-CODIGOS-DE-BARRAS-REPETIDOS.sql must show 0 repeated
-- products in production. If any business has two products with the same code, this index cannot
-- be built and the migration fails; nothing here changes or deletes those products.

CREATE UNIQUE INDEX "Producto_businessId_codigoBarras_key" ON "Producto"("businessId", "codigoBarras");
