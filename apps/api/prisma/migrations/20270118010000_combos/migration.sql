-- SSD-CAT-COMBO-001: combos, several products sold together at one price. New tables, one enum, one
-- value of OrigenPrecio and a nullable comboId on the order and sale lines. Nothing to move.

-- CreateEnum
CREATE TYPE "EstadoCombo" AS ENUM ('ACTIVO', 'PAUSADO', 'TERMINADO');

-- AlterEnum
ALTER TYPE "OrigenPrecio" ADD VALUE 'COMBO';

-- CreateTable
CREATE TABLE "Combo" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "tipo" "TipoOferta" NOT NULL,
    "precio" DECIMAL(18,2),
    "descuentoPorcentaje" DECIMAL(5,2),
    "estado" "EstadoCombo" NOT NULL DEFAULT 'ACTIVO',
    "desde" TIMESTAMP(3),
    "hasta" TIMESTAMP(3),
    "terminadoEn" TIMESTAMP(3),
    "usuarioId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Combo_pkey" PRIMARY KEY ("id"),
    -- BR-COMBO-004/005: a total price or a percent, each with its own value.
    CONSTRAINT "Combo_precio_o_porcentaje" CHECK (
        ("tipo" = 'PRECIO' AND "precio" IS NOT NULL AND "precio" > 0 AND "descuentoPorcentaje" IS NULL)
        OR ("tipo" = 'PORCENTAJE' AND "descuentoPorcentaje" IS NOT NULL AND "descuentoPorcentaje" BETWEEN 1 AND 90 AND "precio" IS NULL)
    ),
    CONSTRAINT "Combo_nombre" CHECK (length("nombre") BETWEEN 1 AND 80),
    CONSTRAINT "Combo_dias" CHECK ("desde" IS NULL OR "hasta" IS NULL OR "hasta" > "desde")
);

-- CreateTable
CREATE TABLE "ComboComponente" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "comboId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "ComboComponente_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ComboComponente_cantidad" CHECK ("cantidad" > 0)
);

-- AlterTable
ALTER TABLE "PedidoItem" ADD COLUMN "comboId" TEXT;
ALTER TABLE "VentaItem" ADD COLUMN "comboId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Combo_businessId_id_key" ON "Combo"("businessId", "id");
CREATE INDEX "Combo_businessId_estado_idx" ON "Combo"("businessId", "estado");
CREATE UNIQUE INDEX "ComboComponente_comboId_productoId_key" ON "ComboComponente"("comboId", "productoId");
CREATE UNIQUE INDEX "ComboComponente_businessId_id_key" ON "ComboComponente"("businessId", "id");
CREATE INDEX "ComboComponente_productoId_idx" ON "ComboComponente"("productoId");

-- AddForeignKey
ALTER TABLE "Combo" ADD CONSTRAINT "Combo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ComboComponente" ADD CONSTRAINT "ComboComponente_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ComboComponente" ADD CONSTRAINT "ComboComponente_businessId_comboId_fkey" FOREIGN KEY ("businessId", "comboId") REFERENCES "Combo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ComboComponente" ADD CONSTRAINT "ComboComponente_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_comboId_fkey" FOREIGN KEY ("businessId", "comboId") REFERENCES "Combo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_comboId_fkey" FOREIGN KEY ("businessId", "comboId") REFERENCES "Combo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Tenant isolation, as every business table.
ALTER TABLE "Combo" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Combo" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "ComboComponente" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ComboComponente" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
