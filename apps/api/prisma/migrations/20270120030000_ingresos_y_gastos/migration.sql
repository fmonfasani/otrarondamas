-- OR-B4-083 (Owner 2027-01-01): income and expenses in one screen. What the business pays outside
-- purchases and the cash register (rent, wages, taxes…), and the income of the days kept on paper
-- before Wapsell. New tables only.

CREATE TABLE "Gasto" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "categoria" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "nota" TEXT,
    "idempotencyKey" TEXT,
    "anuladoAt" TIMESTAMP(3),
    "anuladoPorId" TEXT,
    "motivoAnulacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gasto_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Gasto_monto_positivo" CHECK ("monto" > 0),
    CONSTRAINT "Gasto_categoria_catalogo" CHECK ("categoria" IN ('ALQUILER', 'SERVICIOS', 'SUELDOS', 'IMPUESTOS', 'MERCADERIA', 'OTROS'))
);
CREATE UNIQUE INDEX "Gasto_businessId_idempotencyKey_key" ON "Gasto"("businessId", "idempotencyKey");
CREATE INDEX "Gasto_businessId_fecha_idx" ON "Gasto"("businessId", "fecha");

CREATE TABLE "IngresoAnotado" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "rubro" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IngresoAnotado_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "IngresoAnotado_monto_no_negativo" CHECK ("monto" >= 0)
);
CREATE UNIQUE INDEX "IngresoAnotado_businessId_fecha_rubro_key" ON "IngresoAnotado"("businessId", "fecha", "rubro");

ALTER TABLE "Gasto" ADD CONSTRAINT "Gasto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Gasto" ADD CONSTRAINT "Gasto_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Gasto" ADD CONSTRAINT "Gasto_businessId_anuladoPorId_fkey" FOREIGN KEY ("businessId", "anuladoPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "IngresoAnotado" ADD CONSTRAINT "IngresoAnotado_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IngresoAnotado" ADD CONSTRAINT "IngresoAnotado_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "Gasto" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Gasto" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "IngresoAnotado" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "IngresoAnotado" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
