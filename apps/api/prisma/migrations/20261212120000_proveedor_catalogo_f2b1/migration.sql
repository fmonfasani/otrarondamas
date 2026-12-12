-- F2b-1 (Owner 2026-12-12): the box a supplier sells a product in, its minimum and multiple,
-- and the date of its price list. Same business only (composite FK, like CompraItem).

-- AlterTable
ALTER TABLE "ProductoProveedor" ADD COLUMN     "listaFecha" TIMESTAMP(3),
ADD COLUMN     "multiplo" DECIMAL(18,4),
ADD COLUMN     "pedidoMinimo" DECIMAL(18,4),
ADD COLUMN     "presentacionId" TEXT;

-- AddForeignKey
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_cantidades_positivas" CHECK (("pedidoMinimo" IS NULL OR "pedidoMinimo" > 0) AND ("multiplo" IS NULL OR "multiplo" > 0));
