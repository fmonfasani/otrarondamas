-- SPEC-ACC-001 D-ACC-04 A (Owner, 2026-12-28): retira la cuenta corriente que nunca tuvo código:
-- las tablas "AplicacionPago", "Deuda" y "CuentaCorriente", y la columna "Pago"."deudaId" (que
-- apuntaba a "CuentaCorriente"). La deuda de un cliente se mostrará como la suma de sus ventas con
-- saldo. NO MERGEAR ANTES DEL 2/1 (D-DEV-02): va con el backup de ese día.
--
-- Si alguna de las tres tablas tiene filas, o algún pago tiene "deudaId", la migración se detiene
-- sin borrar nada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "AplicacionPago")
     OR EXISTS (SELECT 1 FROM "Deuda")
     OR EXISTS (SELECT 1 FROM "CuentaCorriente")
     OR EXISTS (SELECT 1 FROM "Pago" WHERE "deudaId" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-ACC-04: la cuenta corriente tiene datos; no se borra. Revisarlos antes.';
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_businessId_deudaId_fkey";

-- AlterTable
ALTER TABLE "Pago" DROP COLUMN "deudaId";

-- DROP TABLE se lleva sus claves foráneas, sus índices y su política RLS "negocio". Primero las
-- que apuntan a las otras.
DROP TABLE "AplicacionPago";

DROP TABLE "Deuda";

DROP TABLE "CuentaCorriente";
