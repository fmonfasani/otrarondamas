-- D-PROC-05 / D-PROC-20 (Owner, 2026-12-19) and D-DOC-13 / D-DOC-15 (Owner, 2026-12-28): the documents a
-- supplier issues (invoice, delivery note, credit and debit note), each applied to one or more of
-- its orders. Expand-only: a new enum and two new business-owned tables.

-- CreateEnum
CREATE TYPE "TipoDocumentoProveedor" AS ENUM ('FACTURA', 'REMITO', 'NOTA_CREDITO', 'NOTA_DEBITO');

-- CreateTable
CREATE TABLE "DocumentoProveedor" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" "TipoDocumentoProveedor" NOT NULL,
    "letra" TEXT NOT NULL,
    "puntoVenta" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "vencimiento" TIMESTAMP(3) NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "cae" TEXT,
    "sinAutorizacion" BOOLEAN NOT NULL DEFAULT false,
    "motivo" TEXT,
    "notas" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentoProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentoProveedorCompra" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "compraId" TEXT NOT NULL,
    "importeAplicado" DECIMAL(18,2) NOT NULL,
    "cubre" DECIMAL(18,2) NOT NULL,
    "ajuste" DECIMAL(18,2) NOT NULL,
    "reemplazadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoProveedorCompra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedor_businessId_id_key" ON "DocumentoProveedor"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedor_businessId_proveedorId_tipo_letra_puntoV_key" ON "DocumentoProveedor"("businessId", "proveedorId", "tipo", "letra", "puntoVenta", "numero");

-- CreateIndex
CREATE INDEX "DocumentoProveedorCompra_businessId_compraId_idx" ON "DocumentoProveedorCompra"("businessId", "compraId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoProveedorCompra_documentoId_compraId_key" ON "DocumentoProveedorCompra"("documentoId", "compraId");

-- AddForeignKey
ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorCompra" ADD CONSTRAINT "DocumentoProveedorCompra_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorCompra" ADD CONSTRAINT "DocumentoProveedorCompra_businessId_documentoId_fkey" FOREIGN KEY ("businessId", "documentoId") REFERENCES "DocumentoProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentoProveedorCompra" ADD CONSTRAINT "DocumentoProveedorCompra_businessId_compraId_fkey" FOREIGN KEY ("businessId", "compraId") REFERENCES "Compra"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- An amount applied is never negative.
ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_importe" CHECK ("importe" >= 0);
ALTER TABLE "DocumentoProveedorCompra" ADD CONSTRAINT "DocumentoProveedorCompra_importe" CHECK ("importeAplicado" >= 0 AND "cubre" >= 0);

-- Each business sees only its own rows.
ALTER TABLE "DocumentoProveedor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "DocumentoProveedor" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "DocumentoProveedorCompra" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "DocumentoProveedorCompra" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
