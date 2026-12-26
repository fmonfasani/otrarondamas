-- D-PLT-03 (Owner 2026-12-26): the Wapsell plans. Negocio $39.000, Cadena $89.000,
-- Franquicia $499.000 and Holding (a consultar); prices and limits live in src/negocio/planes.ts.
-- Expand-only: a new type and two columns with constant defaults.

-- CreateEnum
CREATE TYPE "PlanWapsell" AS ENUM ('NEGOCIO', 'CADENA', 'FRANQUICIA', 'HOLDING');

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "plan" "PlanWapsell" NOT NULL DEFAULT 'NEGOCIO',
ADD COLUMN     "planDesde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- The Businesses that already exist start in Cadena, at no charge until Wapsell starts charging
-- (Owner 2026-12-26). New ones start in Negocio.
UPDATE "Empresa" SET "plan" = 'CADENA' WHERE NOT "interno";
