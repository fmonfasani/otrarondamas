-- CreateTable
CREATE TABLE "DocumentoProveedorAdjunto" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoProveedorAdjunto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentoProveedorAdjunto_businessId_hash_idx" ON "DocumentoProveedorAdjunto"("businessId", "hash");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedorAdjunto_businessId_id_key" ON "DocumentoProveedorAdjunto"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedorAdjunto_documentoId_orden_key" ON "DocumentoProveedorAdjunto"("documentoId", "orden");

-- AddForeignKey
ALTER TABLE "DocumentoProveedorAdjunto" ADD CONSTRAINT "DocumentoProveedorAdjunto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorAdjunto" ADD CONSTRAINT "DocumentoProveedorAdjunto_businessId_documentoId_fkey" FOREIGN KEY ("businessId", "documentoId") REFERENCES "DocumentoProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- A sheet's size is never negative.
ALTER TABLE "DocumentoProveedorAdjunto" ADD CONSTRAINT "DocumentoProveedorAdjunto_tamano" CHECK ("sizeBytes" > 0 AND "orden" >= 0);

-- Each business sees only its own rows.
ALTER TABLE "DocumentoProveedorAdjunto" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "DocumentoProveedorAdjunto" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
