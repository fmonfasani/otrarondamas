-- OR-B4-086 (Owner 2027-01-02): the invoices Wapsell makes to a Business for its plan, uploaded by
-- Wapsell as the PDF ARCA gives. New table only.

CREATE TABLE "FacturaWapsell" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "quitadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacturaWapsell_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FacturaWapsell_monto_positivo" CHECK ("monto" > 0)
);
CREATE INDEX "FacturaWapsell_businessId_fecha_idx" ON "FacturaWapsell"("businessId", "fecha");
-- One invoice per number while it is not taken back (partial: not in schema.prisma).
CREATE UNIQUE INDEX "FacturaWapsell_businessId_numero_vigente_key" ON "FacturaWapsell"("businessId", "numero") WHERE "quitadaAt" IS NULL;

ALTER TABLE "FacturaWapsell" ADD CONSTRAINT "FacturaWapsell_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FacturaWapsell" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "FacturaWapsell" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
