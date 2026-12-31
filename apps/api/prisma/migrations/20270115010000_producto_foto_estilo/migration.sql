-- SSD-CAT-FOTO-001 PR-FOTO-05 (D-FOTO-05): the styled file of a product photo for outside the store,
-- drawn when it is asked for, and the fingerprint of what it was drawn from. Additive: existing
-- rows keep null and get their file the first time someone asks.
-- Rollback: DROP the two columns; the files under the photos folder are then orphans to remove.
ALTER TABLE "ProductoFoto" ADD COLUMN "estiloKey" TEXT;
ALTER TABLE "ProductoFoto" ADD COLUMN "estiloHash" TEXT;
