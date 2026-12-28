-- D-PROC-11 (Owner, 2026-12-19) / PROC-V08: a supplier's price list loaded from a spreadsheet, kept
-- in review until a person applies it. Expand-only: a new enum and one new business-owned table.

-- CreateEnum
CREATE TYPE "EstadoImportacionLista" AS ENUM ('REVISION', 'APLICADA', 'DESCARTADA');

-- CreateTable
CREATE TABLE "ImportacionListaProveedor" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "archivoNombre" TEXT NOT NULL,
    "archivoHash" TEXT NOT NULL,
    "listaFecha" TIMESTAMP(3) NOT NULL,
    "estado" "EstadoImportacionLista" NOT NULL DEFAULT 'REVISION',
    "columnas" JSONB NOT NULL,
    "renglones" JSONB NOT NULL,
    "resultado" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "aplicadaAt" TIMESTAMP(3),

    CONSTRAINT "ImportacionListaProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportacionListaProveedor_businessId_id_key" ON "ImportacionListaProveedor"("businessId", "id");

-- CreateIndex
CREATE INDEX "ImportacionListaProveedor_businessId_proveedorId_createdAt_idx" ON "ImportacionListaProveedor"("businessId", "proveedorId", "createdAt");

-- AddForeignKey
ALTER TABLE "ImportacionListaProveedor" ADD CONSTRAINT "ImportacionListaProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ImportacionListaProveedor" ADD CONSTRAINT "ImportacionListaProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ImportacionListaProveedor" ADD CONSTRAINT "ImportacionListaProveedor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Each business sees only its own rows.
ALTER TABLE "ImportacionListaProveedor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ImportacionListaProveedor" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
