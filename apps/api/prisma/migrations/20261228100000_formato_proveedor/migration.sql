-- SSD-PROC-DOC-001 D-DOC-07: how each supplier writes the quantities on its documents.

-- CreateEnum
CREATE TYPE "FormatoCantidad" AS ENUM ('UNIDADES', 'BULTOS_PUNTO_UNIDADES', 'COLUMNA_UNIDAD');

-- CreateEnum
CREATE TYPE "OrigenFormato" AS ENUM ('APRENDIDO', 'MANUAL');

-- CreateTable
CREATE TABLE "FormatoProveedor" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "cantidad" "FormatoCantidad" NOT NULL,
    "origen" "OrigenFormato" NOT NULL,
    "ejemplos" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FormatoProveedor_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormatoProveedor_ejemplos_lista" CHECK (jsonb_typeof("ejemplos") = 'array' AND jsonb_array_length("ejemplos") <= 5)
);

-- CreateIndex
CREATE UNIQUE INDEX "FormatoProveedor_businessId_proveedorId_key" ON "FormatoProveedor"("businessId", "proveedorId");

-- CreateIndex
CREATE UNIQUE INDEX "FormatoProveedor_businessId_id_key" ON "FormatoProveedor"("businessId", "id");

-- AddForeignKey
ALTER TABLE "FormatoProveedor" ADD CONSTRAINT "FormatoProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormatoProveedor" ADD CONSTRAINT "FormatoProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Tenant isolation, as every business table.
ALTER TABLE "FormatoProveedor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "FormatoProveedor" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
