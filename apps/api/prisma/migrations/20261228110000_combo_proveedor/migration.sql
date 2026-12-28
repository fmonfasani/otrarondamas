-- SSD-PROC-DOC-001 D-DOC-11: a supplier's combos, mapped once to their components.

-- CreateTable
CREATE TABLE "ComboProveedor" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "codigoProveedor" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComboProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComboProveedorComponente" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "comboId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "ComboProveedorComponente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComboProveedor_businessId_proveedorId_codigoProveedor_key" ON "ComboProveedor"("businessId", "proveedorId", "codigoProveedor");

-- CreateIndex
CREATE UNIQUE INDEX "ComboProveedor_businessId_id_key" ON "ComboProveedor"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ComboProveedorComponente_comboId_productoId_key" ON "ComboProveedorComponente"("comboId", "productoId");

-- CreateIndex
CREATE UNIQUE INDEX "ComboProveedorComponente_businessId_id_key" ON "ComboProveedorComponente"("businessId", "id");

-- AddForeignKey
ALTER TABLE "ComboProveedor" ADD CONSTRAINT "ComboProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComboProveedor" ADD CONSTRAINT "ComboProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ComboProveedorComponente" ADD CONSTRAINT "ComboProveedorComponente_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComboProveedorComponente" ADD CONSTRAINT "ComboProveedorComponente_businessId_comboId_fkey" FOREIGN KEY ("businessId", "comboId") REFERENCES "ComboProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ComboProveedorComponente" ADD CONSTRAINT "ComboProveedorComponente_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A component brings at least something; the code is stored upper-case.
ALTER TABLE "ComboProveedorComponente" ADD CONSTRAINT "ComboProveedorComponente_cantidad" CHECK ("cantidad" > 0);
ALTER TABLE "ComboProveedor" ADD CONSTRAINT "ComboProveedor_codigo" CHECK ("codigoProveedor" = upper("codigoProveedor") AND length("codigoProveedor") BETWEEN 1 AND 60);

-- Tenant isolation, as every business table.
ALTER TABLE "ComboProveedor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ComboProveedor" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "ComboProveedorComponente" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ComboProveedorComponente" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
