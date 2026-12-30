-- OR-B4-074 (Owner 2026-12-30): the Business pays its Wapsell plan every month with Mercado Pago;
-- 7 days unpaid pause its public store. EXPAND only: two new business tables, two enums and one
-- nullable column. Rollback = DROP TABLE "PagoSuscripcion", "SuscripcionWapsell"; DROP TYPE
-- "EstadoSuscripcion", "ProveedorSuscripcion"; ALTER TABLE "Empresa" DROP COLUMN "pausadaPorPagoAt".

-- CreateEnum
CREATE TYPE "ProveedorSuscripcion" AS ENUM ('MERCADOPAGO', 'GOCUOTAS');

-- CreateEnum
CREATE TYPE "EstadoSuscripcion" AS ENUM ('PENDIENTE', 'ACTIVA', 'EN_MORA', 'CANCELADA');

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN "pausadaPorPagoAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SuscripcionWapsell" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "plan" "PlanWapsell" NOT NULL,
    "proveedor" "ProveedorSuscripcion" NOT NULL DEFAULT 'MERCADOPAGO',
    "estado" "EstadoSuscripcion" NOT NULL DEFAULT 'PENDIENTE',
    "mpPreapprovalId" TEXT,
    "montoMensual" DECIMAL(18,2) NOT NULL,
    "emailPagador" TEXT NOT NULL,
    "pagadoHasta" TIMESTAMP(3),
    "enMoraDesde" TIMESTAMP(3),
    "canceladaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SuscripcionWapsell_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PagoSuscripcion" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "suscripcionId" TEXT NOT NULL,
    "proveedor" "ProveedorSuscripcion" NOT NULL,
    "referenciaProveedor" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "meses" INTEGER NOT NULL DEFAULT 1,
    "aprobado" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PagoSuscripcion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SuscripcionWapsell_mpPreapprovalId_key" ON "SuscripcionWapsell"("mpPreapprovalId");

-- CreateIndex
CREATE UNIQUE INDEX "SuscripcionWapsell_id_businessId_key" ON "SuscripcionWapsell"("id", "businessId");

-- CreateIndex
CREATE INDEX "SuscripcionWapsell_businessId_idx" ON "SuscripcionWapsell"("businessId");

-- CreateIndex
CREATE INDEX "SuscripcionWapsell_estado_idx" ON "SuscripcionWapsell"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "PagoSuscripcion_proveedor_referenciaProveedor_key" ON "PagoSuscripcion"("proveedor", "referenciaProveedor");

-- CreateIndex
CREATE INDEX "PagoSuscripcion_businessId_idx" ON "PagoSuscripcion"("businessId");

-- CreateIndex
CREATE INDEX "PagoSuscripcion_suscripcionId_idx" ON "PagoSuscripcion"("suscripcionId");

-- AddForeignKey
ALTER TABLE "SuscripcionWapsell" ADD CONSTRAINT "SuscripcionWapsell_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoSuscripcion" ADD CONSTRAINT "PagoSuscripcion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
-- A charge belongs to a subscription of its own Business (ADR-DAT-020).
ALTER TABLE "PagoSuscripcion" ADD CONSTRAINT "PagoSuscripcion_suscripcionId_businessId_fkey" FOREIGN KEY ("suscripcionId", "businessId") REFERENCES "SuscripcionWapsell"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- At most one subscription in force per Business: a new one needs the old one CANCELADA.
CREATE UNIQUE INDEX "SuscripcionWapsell_una_vigente" ON "SuscripcionWapsell"("businessId") WHERE "estado" <> 'CANCELADA';

-- Money is never negative; a charge pays at least one month.
ALTER TABLE "SuscripcionWapsell" ADD CONSTRAINT "SuscripcionWapsell_monto" CHECK ("montoMensual" > 0);
ALTER TABLE "PagoSuscripcion" ADD CONSTRAINT "PagoSuscripcion_monto" CHECK ("monto" >= 0);
ALTER TABLE "PagoSuscripcion" ADD CONSTRAINT "PagoSuscripcion_meses" CHECK ("meses" >= 1);

-- Tenant isolation, as every business table.
ALTER TABLE "SuscripcionWapsell" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "SuscripcionWapsell" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "PagoSuscripcion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PagoSuscripcion" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
