-- Plan v2 stage E (SPEC-ACC-001 §37.3): the supplier document's foot by IVA rate, its untaxed and
-- exempt amounts, and its perceptions by kind.
-- CreateEnum
CREATE TYPE "TipoPercepcion" AS ENUM ('IVA', 'IIBB', 'GANANCIAS', 'OTRA');

-- AlterTable
ALTER TABLE "DocumentoProveedor" ADD COLUMN     "exento" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "netoNoGravado" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DocumentoProveedorIva" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "alicuotaPorcentaje" DECIMAL(5,2) NOT NULL,
    "neto" DECIMAL(18,2) NOT NULL,
    "iva" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoProveedorIva_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentoProveedorPercepcion" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "tipo" "TipoPercepcion" NOT NULL,
    "jurisdiccion" TEXT,
    "importe" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoProveedorPercepcion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedorIva_businessId_id_key" ON "DocumentoProveedorIva"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedorIva_documentoId_alicuotaPorcentaje_key" ON "DocumentoProveedorIva"("documentoId", "alicuotaPorcentaje");

-- CreateIndex
CREATE INDEX "DocumentoProveedorPercepcion_documentoId_idx" ON "DocumentoProveedorPercepcion"("documentoId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedorPercepcion_businessId_id_key" ON "DocumentoProveedorPercepcion"("businessId", "id");

-- AddForeignKey
ALTER TABLE "DocumentoProveedorIva" ADD CONSTRAINT "DocumentoProveedorIva_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorIva" ADD CONSTRAINT "DocumentoProveedorIva_businessId_documentoId_fkey" FOREIGN KEY ("businessId", "documentoId") REFERENCES "DocumentoProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorPercepcion" ADD CONSTRAINT "DocumentoProveedorPercepcion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorPercepcion" ADD CONSTRAINT "DocumentoProveedorPercepcion_businessId_documentoId_fkey" FOREIGN KEY ("businessId", "documentoId") REFERENCES "DocumentoProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Tenant isolation, as every business table.
ALTER TABLE "DocumentoProveedorIva" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "DocumentoProveedorIva" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "DocumentoProveedorPercepcion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "DocumentoProveedorPercepcion" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
