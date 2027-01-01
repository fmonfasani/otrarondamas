-- OR-B4-081 (Owner 2026-12-31): cuenta corriente. What a customer already owed before Wapsell, and
-- what is collected of it. New tables only: no existing row changes.

CREATE TABLE "DeudaAnterior" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "fecha" DATE NOT NULL,
    "nota" TEXT,
    "anuladaAt" TIMESTAMP(3),
    "anuladaPorId" TEXT,
    "motivoAnulacion" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeudaAnterior_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeudaAnterior_monto_positivo" CHECK ("monto" > 0)
);
CREATE UNIQUE INDEX "DeudaAnterior_businessId_id_key" ON "DeudaAnterior"("businessId", "id");
CREATE UNIQUE INDEX "DeudaAnterior_businessId_idempotencyKey_key" ON "DeudaAnterior"("businessId", "idempotencyKey");
CREATE INDEX "DeudaAnterior_businessId_clienteId_idx" ON "DeudaAnterior"("businessId", "clienteId");

CREATE TABLE "CobroDeudaAnterior" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "deudaAnteriorId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "medio" TEXT NOT NULL,
    "referencia" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CobroDeudaAnterior_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CobroDeudaAnterior_monto_positivo" CHECK ("monto" > 0),
    CONSTRAINT "CobroDeudaAnterior_medio_catalogo"
      CHECK ("medio" IN ('efectivo', 'transferencia', 'QR', 'tarjeta_debito', 'tarjeta_credito'))
);
CREATE UNIQUE INDEX "CobroDeudaAnterior_businessId_id_key" ON "CobroDeudaAnterior"("businessId", "id");
CREATE UNIQUE INDEX "CobroDeudaAnterior_businessId_idempotencyKey_key" ON "CobroDeudaAnterior"("businessId", "idempotencyKey");
CREATE INDEX "CobroDeudaAnterior_businessId_deudaAnteriorId_idx" ON "CobroDeudaAnterior"("businessId", "deudaAnteriorId");

ALTER TABLE "DeudaAnterior" ADD CONSTRAINT "DeudaAnterior_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DeudaAnterior" ADD CONSTRAINT "DeudaAnterior_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeudaAnterior" ADD CONSTRAINT "DeudaAnterior_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeudaAnterior" ADD CONSTRAINT "DeudaAnterior_businessId_anuladaPorId_fkey" FOREIGN KEY ("businessId", "anuladaPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "CobroDeudaAnterior" ADD CONSTRAINT "CobroDeudaAnterior_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CobroDeudaAnterior" ADD CONSTRAINT "CobroDeudaAnterior_businessId_deudaAnteriorId_fkey" FOREIGN KEY ("businessId", "deudaAnteriorId") REFERENCES "DeudaAnterior"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "CobroDeudaAnterior" ADD CONSTRAINT "CobroDeudaAnterior_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "DeudaAnterior" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "DeudaAnterior" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "CobroDeudaAnterior" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "CobroDeudaAnterior" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
