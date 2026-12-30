-- PLAN-PLT-USO-002 fase 3 (D-PLT-USO-05 B, Owner 2026-12-30): how many times each Business's team
-- opened each screen of the panel, per day. Business, screen and day; never who. EXPAND only: one
-- new business table. Rollback = DROP TABLE "UsoPantallaDiario".

-- CreateTable
CREATE TABLE "UsoPantallaDiario" (
    "businessId" TEXT NOT NULL,
    "dia" DATE NOT NULL,
    "pantalla" TEXT NOT NULL,
    "visitas" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UsoPantallaDiario_pkey" PRIMARY KEY ("businessId","dia","pantalla")
);

-- CreateIndex
CREATE INDEX "UsoPantallaDiario_dia_pantalla_idx" ON "UsoPantallaDiario"("dia", "pantalla");

-- AddForeignKey
ALTER TABLE "UsoPantallaDiario" ADD CONSTRAINT "UsoPantallaDiario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Counts are never negative.
ALTER TABLE "UsoPantallaDiario" ADD CONSTRAINT "UsoPantallaDiario_visitas" CHECK ("visitas" >= 0);

-- Tenant isolation, as every business table.
ALTER TABLE "UsoPantallaDiario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "UsoPantallaDiario" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
