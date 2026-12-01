-- OR-B4-058 — a Business's CUIT, validated with ARCA and matching its Mercado Pago account.
-- Additive only. The Businesses that already exist are exempt (rule 6): they may give a CUIT
-- but never lose online orders for not doing it.

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN "cuit" TEXT,
ADD COLUMN "cuitEstado" TEXT,
ADD COLUMN "cuitRazonSocial" TEXT,
ADD COLUMN "cuitMotivo" TEXT,
ADD COLUMN "cuitAvisos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "cuitVerificadoAt" TIMESTAMP(3),
ADD COLUMN "cuitValidadoAt" TIMESTAMP(3),
ADD COLUMN "cuitExento" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "Empresa_cuit_key" ON "Empresa"("cuit");

-- Rule 6: every Business created before this rule.
UPDATE "Empresa" SET "cuitExento" = true;
