-- Mercadería F1c (Owner 2026-12-11): a cart holds the same product in two presentations (the
-- bottle and the pack x6) as two lines. NULLS NOT DISTINCT keeps a single line for the base unit
-- (presentacionId null), as before. Existing rows all have presentacionId null and were unique by
-- (cartId, productoId), so they satisfy the new key.
-- Rollback: drop this index and recreate "CartItem_cartId_productoId_key" on (cartId, productoId).
DROP INDEX "CartItem_cartId_productoId_key";
CREATE UNIQUE INDEX "CartItem_cartId_productoId_presentacionId_key" ON "CartItem"("cartId", "productoId", "presentacionId") NULLS NOT DISTINCT;
