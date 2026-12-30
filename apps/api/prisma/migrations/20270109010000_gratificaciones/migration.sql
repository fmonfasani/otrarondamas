-- OR-B4-076 (Owner 2026-12-30): Wapsell's share of the plan (gratificación), and the plan the Owner
-- chose for the next month.
ALTER TABLE "Empresa" ADD COLUMN "planSiguiente" "PlanWapsell";
ALTER TABLE "Empresa" ADD COLUMN "planSiguienteDesde" TIMESTAMP(3);

CREATE TABLE "GratificacionPlan" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "porcentaje" INTEGER NOT NULL,
    "desde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hasta" TIMESTAMP(3) NOT NULL,
    "motivo" TEXT,
    "avisoPorVencerAt" TIMESTAMP(3),
    "avisoVencidaAt" TIMESTAMP(3),
    "finalizadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GratificacionPlan_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GratificacionPlan_porcentaje_check" CHECK ("porcentaje" BETWEEN 1 AND 100)
);

CREATE UNIQUE INDEX "GratificacionPlan_id_businessId_key" ON "GratificacionPlan"("id", "businessId");
CREATE INDEX "GratificacionPlan_businessId_idx" ON "GratificacionPlan"("businessId");
CREATE INDEX "GratificacionPlan_hasta_idx" ON "GratificacionPlan"("hasta");
-- One current gratificación per Business.
CREATE UNIQUE INDEX "GratificacionPlan_una_vigente" ON "GratificacionPlan"("businessId") WHERE "finalizadaAt" IS NULL;

ALTER TABLE "GratificacionPlan" ADD CONSTRAINT "GratificacionPlan_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GratificacionPlan" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "GratificacionPlan" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- The Businesses that already existed (they did not have to pay, OR-B4-075) get 100% for 6 months.
INSERT INTO "GratificacionPlan" ("id", "businessId", "porcentaje", "desde", "hasta", "motivo")
SELECT gen_random_uuid()::text, "id", 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '6 months',
       'Negocios que ya existían (OR-B4-076)'
FROM "Empresa"
WHERE "cobroPlanDesde" IS NULL AND "interno" = false;
