-- SPEC-CUS-001 D-CUS-08 A (Owner, 2026-12-28): borra la columna "Cliente"."limiteCredito", que
-- ningún código lee ni escribe. Si algún día hace falta un límite de crédito, va en Cuentas por
-- Cobrar. NO MERGEAR ANTES DEL 2/1 (D-DEV-02): va con el backup de ese día.
--
-- Si algún cliente tiene un límite cargado, la migración se detiene sin borrar nada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Cliente" WHERE "limiteCredito" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-CUS-08: hay clientes con "limiteCredito" cargado; no se borra. Revisarlos antes.';
  END IF;
END $$;

ALTER TABLE "Cliente" DROP COLUMN "limiteCredito";
