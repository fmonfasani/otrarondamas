-- SSD-CAT-ALTA-001 (etapa 1): the free attributes of a product (D-ALTA-05 A) and the key that
-- makes a quick create sent twice create one product (BR-ALTA-010). Additive only.
ALTER TABLE "Producto" ADD COLUMN "atributos" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Producto" ADD COLUMN "claveAlta" TEXT;
CREATE UNIQUE INDEX "Producto_businessId_claveAlta_key" ON "Producto"("businessId", "claveAlta");
