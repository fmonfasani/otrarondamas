-- OR-B4-056 — a delivered order becomes a Sale. The Sale remembers the order it came from (one
-- Sale per order at most) and the order's delivery fee, kept apart from the products' total.
-- Additive only.

-- AlterTable
ALTER TABLE "Venta" ADD COLUMN "pedidoId" TEXT,
ADD COLUMN "costoEnvio" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "Venta_empresaId_pedidoId_key" ON "Venta"("empresaId", "pedidoId");

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_empresaId_pedidoId_fkey" FOREIGN KEY ("empresaId", "pedidoId") REFERENCES "Pedido"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
