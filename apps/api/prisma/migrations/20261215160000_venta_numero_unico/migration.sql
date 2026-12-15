-- D-SAL-03 (SSD-SAL-001, decided by the Owner 2026-12-15): the sale number is assigned by the
-- database, like the order number (20261126010000_numero_pedido), and is unique per business.
-- Before: the counter and the delivered order each computed MAX + 1 in the service, with only a
-- plain index, so two sales at the same moment could take the same number.
--
-- Rollback: DROP the trigger and the function, DROP the unique index and recreate
-- "Venta_businessId_numero_idx"; the previous image keeps working (it sends its own numero).

-- 1. Existing duplicates (if any): the oldest keeps its number; the others get the next free ones,
--    in order of age, after the business's current maximum.
WITH dup AS (
  SELECT "id", "businessId",
         row_number() OVER (PARTITION BY "businessId", "numero" ORDER BY "createdAt", "id") AS k
  FROM "Venta" WHERE "numero" IS NOT NULL
), extra AS (
  SELECT d."id",
         (SELECT MAX(v."numero") FROM "Venta" v WHERE v."businessId" = d."businessId")
           + row_number() OVER (PARTITION BY d."businessId" ORDER BY d."id") AS n
  FROM dup d WHERE d.k > 1
)
UPDATE "Venta" v SET "numero" = e.n FROM extra e WHERE e."id" = v."id";

-- 2. New sales: the database assigns the next number when the insert brings none. The advisory
--    lock (one per business) makes two sales at the same time take 1 and 2, never 1 twice.
CREATE FUNCTION wapsell_numerar_venta() RETURNS trigger AS $$
BEGIN
  IF NEW."numero" IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('venta_numero:' || NEW."businessId", 0));
    SELECT COALESCE(MAX("numero"), 0) + 1 INTO NEW."numero"
    FROM "Venta" WHERE "businessId" = NEW."businessId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "Venta_numerar"
  BEFORE INSERT ON "Venta"
  FOR EACH ROW EXECUTE FUNCTION wapsell_numerar_venta();

-- 3. The plain index becomes unique.
DROP INDEX "Venta_businessId_numero_idx";
CREATE UNIQUE INDEX "Venta_businessId_numero_key" ON "Venta"("businessId", "numero");
