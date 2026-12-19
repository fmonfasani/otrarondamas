-- SSD-PROC-001 D-PROC-04, paso 1b (Owner, 2026-12-19): the debt with the supplier is what was
-- received at the line's cost, minus what was paid. Since #609 (migration
-- 20261219010000_compras_idempotencia) every receipt adds to Compra.saldo; before it, receipts
-- left saldo at 0, so those purchases show no debt and cannot be paid.
--
-- This recalculates saldo ONLY for purchases with at least one receipt made under the old rule
-- (created before 20261219010000 finished). Purchases received only under the new rule, and
-- purchases with nothing received, are not touched. The value does not depend on the current
-- saldo, so running it twice gives the same result.
--
--   saldo = max(0, round(Σ cantidadRecibida × costoUnitario, 2) − totalPagado)
--
-- RecepcionCompra.createdAt is UTC without time zone; finished_at is timestamptz, so it is
-- compared in UTC explicitly. If 20261219010000 is not recorded (or there is no _prisma_migrations
-- table, as in the shadow database of `prisma migrate diff`), nothing changes. It runs as the
-- table owner (RLS enabled, not forced), so it sees every business.
--
-- Before deploying: the Owner runs the read-only query of the PR (per purchase: current saldo and
-- the recalculated one) and keeps its output, plus the day's backup. Rollback: set saldo back to
-- the values of that output (UPDATE "Compra" SET "saldo" = <before> WHERE "id" = <id>).
DO $$
DECLARE
  cutoff timestamp(3);
BEGIN
  IF to_regclass('public."_prisma_migrations"') IS NULL THEN
    RETURN;
  END IF;
  EXECUTE 'SELECT MAX("finished_at") AT TIME ZONE ''UTC'' FROM "_prisma_migrations"
           WHERE "migration_name" = ''20261219010000_compras_idempotencia''
             AND "rolled_back_at" IS NULL'
    INTO cutoff;
  IF cutoff IS NULL THEN
    RETURN;
  END IF;

  UPDATE "Compra" c
  SET "saldo" = GREATEST(0, ROUND(r."recibido", 2) - c."totalPagado")
  FROM (
    SELECT i."compraId", SUM(i."cantidadRecibida" * i."costoUnitario") AS "recibido"
    FROM "CompraItem" i
    GROUP BY i."compraId"
  ) r
  WHERE r."compraId" = c."id"
    AND EXISTS (
      SELECT 1
      FROM "RecepcionCompra" rc
      WHERE rc."compraId" = c."id"
        AND rc."createdAt" < cutoff
    );
END $$;
