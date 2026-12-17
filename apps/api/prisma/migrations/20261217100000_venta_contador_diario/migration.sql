-- D-SAL-13 (SSD-SAL-001 §37.3, C then A): daily totals of quotes and rejected payment attempts,
-- per business and Argentina day. Only counts: no person, no amount, no product. A statistic of
-- its business: deleting the business deletes its counters (CASCADE).
CREATE TABLE "VentaContadorDiario" (
    "businessId" TEXT NOT NULL,
    "dia" DATE NOT NULL,
    "cotizaciones" INTEGER NOT NULL DEFAULT 0,
    "cobrosRechazados" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VentaContadorDiario_pkey" PRIMARY KEY ("businessId", "dia")
);

ALTER TABLE "VentaContadorDiario" ADD CONSTRAINT "VentaContadorDiario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- Fase 2 (#264): each business sees only its own rows.
ALTER TABLE "VentaContadorDiario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "VentaContadorDiario" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
