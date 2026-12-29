-- Plan v2 stage G: the «Por revisar» tray of supplier documents read in the background.

-- CreateEnum
CREATE TYPE "EstadoBandejaDocumento" AS ENUM ('LEYENDO', 'POR_REVISAR', 'FALLO', 'EN_ESPERA', 'CARGADO', 'DESCARTADO');

-- CreateTable
CREATE TABLE "BandejaDocumento" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "estado" "EstadoBandejaDocumento" NOT NULL DEFAULT 'LEYENDO',
    "hojas" JSONB NOT NULL DEFAULT '[]',
    "lectura" JSONB,
    "motivo" TEXT,
    "documentoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BandejaDocumento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BandejaDocumento_businessId_estado_idx" ON "BandejaDocumento"("businessId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "BandejaDocumento_businessId_id_key" ON "BandejaDocumento"("businessId", "id");

-- AddForeignKey
ALTER TABLE "BandejaDocumento" ADD CONSTRAINT "BandejaDocumento_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BandejaDocumento" ADD CONSTRAINT "BandejaDocumento_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BandejaDocumento" ADD CONSTRAINT "BandejaDocumento_businessId_documentoId_fkey" FOREIGN KEY ("businessId", "documentoId") REFERENCES "DocumentoProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Up to 5 sheets, as the document attachments.
ALTER TABLE "BandejaDocumento" ADD CONSTRAINT "BandejaDocumento_hojas_lista" CHECK (jsonb_typeof("hojas") = 'array' AND jsonb_array_length("hojas") <= 5);

-- Tenant isolation, as every business table.
ALTER TABLE "BandejaDocumento" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "BandejaDocumento" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
