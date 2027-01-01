-- OR-B4-082 (Owner 2026-12-31): rules for selling on credit. What was decided by hand for a customer
-- (suspended, own limit) and the agreement to pay an old debt in installments. New tables only.

CREATE TABLE "CreditoCliente" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "limite" DECIMAL(18,2),
    "suspendidoAt" TIMESTAMP(3),
    "motivo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreditoCliente_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CreditoCliente_limite_no_negativo" CHECK ("limite" IS NULL OR "limite" >= 0)
);
CREATE UNIQUE INDEX "CreditoCliente_businessId_clienteId_key" ON "CreditoCliente"("businessId", "clienteId");

CREATE TABLE "AcuerdoPago" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "cuotas" INTEGER NOT NULL,
    "frecuencia" TEXT NOT NULL,
    "primerVencimiento" DATE NOT NULL,
    "nota" TEXT,
    "anuladoAt" TIMESTAMP(3),
    "anuladoPorId" TEXT,
    "motivoAnulacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcuerdoPago_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AcuerdoPago_total_positivo" CHECK ("total" > 0),
    CONSTRAINT "AcuerdoPago_cuotas_rango" CHECK ("cuotas" BETWEEN 1 AND 60),
    CONSTRAINT "AcuerdoPago_frecuencia_catalogo" CHECK ("frecuencia" IN ('SEMANAL', 'QUINCENAL', 'MENSUAL'))
);
CREATE INDEX "AcuerdoPago_businessId_clienteId_idx" ON "AcuerdoPago"("businessId", "clienteId");

ALTER TABLE "CreditoCliente" ADD CONSTRAINT "CreditoCliente_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditoCliente" ADD CONSTRAINT "CreditoCliente_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "CreditoCliente" ADD CONSTRAINT "CreditoCliente_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "AcuerdoPago" ADD CONSTRAINT "AcuerdoPago_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AcuerdoPago" ADD CONSTRAINT "AcuerdoPago_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "AcuerdoPago" ADD CONSTRAINT "AcuerdoPago_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "AcuerdoPago" ADD CONSTRAINT "AcuerdoPago_businessId_anuladoPorId_fkey" FOREIGN KEY ("businessId", "anuladoPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "CreditoCliente" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "CreditoCliente" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "AcuerdoPago" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "AcuerdoPago" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
