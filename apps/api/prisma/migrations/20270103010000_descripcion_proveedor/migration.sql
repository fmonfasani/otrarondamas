-- Plan v2 stage D: the description a supplier's documents print for a product, as kept.
ALTER TABLE "ProductoProveedor" ADD COLUMN "descripcionProveedor" TEXT;

CREATE INDEX "ProductoProveedor_businessId_proveedorId_descripcionProveedor_idx"
  ON "ProductoProveedor"("businessId", "proveedorId", "descripcionProveedor");
