-- SSD-PROC-001 D-PROC-03 and D-PROC-09 (Owner, 2026-12-19: aplicar las recomendadas).
-- Additive only: two new states, four nullable columns, one trigger and one unique index. No row
-- or column is deleted.
--
-- Rollback: DROP the trigger and the function, DROP the unique index and the four columns. The
-- two enum values stay (PostgreSQL cannot drop them); no row uses them until the API does.

-- D-PROC-09: an order can be cancelled (draft, or issued with nothing received) or closed with
-- goods missing (partly received), always with a reason.
ALTER TYPE "EstadoCompra" ADD VALUE IF NOT EXISTS 'CANCELADA';
ALTER TYPE "EstadoCompra" ADD VALUE IF NOT EXISTS 'CERRADA';

ALTER TABLE "Compra" ADD COLUMN "numero" INTEGER;
ALTER TABLE "Compra" ADD COLUMN "motivoCierre" TEXT;
ALTER TABLE "Compra" ADD COLUMN "canceladaAt" TIMESTAMP(3);
ALTER TABLE "Compra" ADD COLUMN "cerradaAt" TIMESTAMP(3);

-- D-PROC-03: orders already issued get their number by age within each business (OC 1, 2, 3…).
-- Drafts keep none: they get theirs when issued.
UPDATE "Compra" c
SET "numero" = s.n
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "businessId" ORDER BY "fechaOrden", "id") AS n
  FROM "Compra"
  WHERE "estado" IN ('EMITIDA', 'RECEPCION_PARCIAL', 'RECIBIDA')
) s
WHERE s."id" = c."id";

-- New numbers: the database assigns the next one when an order leaves BORRADOR for an issued
-- state, whatever path writes it (like Pedido_numerar and Venta_numerar). The advisory lock (one
-- per business) makes two orders issued at the same time take 1 and 2, never 1 twice. A draft
-- that is cancelled never gets a number.
CREATE FUNCTION wapsell_numerar_compra() RETURNS trigger AS $$
BEGIN
  IF NEW."numero" IS NULL AND NEW."estado"::text IN ('EMITIDA', 'RECEPCION_PARCIAL', 'RECIBIDA') THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('compra_numero:' || NEW."businessId", 0));
    SELECT COALESCE(MAX("numero"), 0) + 1 INTO NEW."numero"
    FROM "Compra" WHERE "businessId" = NEW."businessId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "Compra_numerar"
  BEFORE INSERT OR UPDATE OF "estado" ON "Compra"
  FOR EACH ROW EXECUTE FUNCTION wapsell_numerar_compra();

CREATE UNIQUE INDEX "Compra_businessId_numero_key" ON "Compra"("businessId", "numero");
