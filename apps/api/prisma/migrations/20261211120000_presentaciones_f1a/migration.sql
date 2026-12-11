-- Mercadería ERP F1a (Owner 2026-12-11): presentations come alive (pack x6, caja x12…).
-- Additive only: every new column is nullable or has a default, so existing rows read as
-- "the base unit, factor 1" and nothing changes in behavior until the API uses them (F1b/F1c).
-- Rollback: drop the constraints, indexes and columns added here.
ALTER TABLE "CartItem" ADD COLUMN     "factor" DECIMAL(18,4) NOT NULL DEFAULT 1,
ADD COLUMN     "presentacionId" TEXT;

ALTER TABLE "CompraItem" ADD COLUMN     "factor" DECIMAL(18,4) NOT NULL DEFAULT 1,
ADD COLUMN     "presentacionId" TEXT;

ALTER TABLE "Familia" ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "PedidoItem" ADD COLUMN     "factor" DECIMAL(18,4) NOT NULL DEFAULT 1,
ADD COLUMN     "presentacionId" TEXT;

ALTER TABLE "Presentacion" ADD COLUMN     "codigoBarras" TEXT,
ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "precioManual" DECIMAL(18,2);

ALTER TABLE "Subfamilia" ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "VentaItem" ADD COLUMN     "factor" DECIMAL(18,4) NOT NULL DEFAULT 1,
ADD COLUMN     "presentacionId" TEXT;

CREATE UNIQUE INDEX "Presentacion_empresaId_id_key" ON "Presentacion"("empresaId", "id");

CREATE UNIQUE INDEX "Presentacion_empresaId_codigoBarras_key" ON "Presentacion"("empresaId", "codigoBarras");

ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Guards the API also checks: a presentation holds a positive amount, a frozen factor is positive,
-- a manual price is not negative, and a barcode is a GTIN (8, 12, 13 or 14 digits; the check digit
-- is validated by the API).
ALTER TABLE "Presentacion" ADD CONSTRAINT "Presentacion_factor_positivo" CHECK ("factorConversion" > 0);
ALTER TABLE "Presentacion" ADD CONSTRAINT "Presentacion_precioManual_no_negativo" CHECK ("precioManual" IS NULL OR "precioManual" >= 0);
ALTER TABLE "Presentacion" ADD CONSTRAINT "Presentacion_codigoBarras_gtin" CHECK ("codigoBarras" IS NULL OR "codigoBarras" ~ '^([0-9]{8}|[0-9]{12,14})$');
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_factor_positivo" CHECK ("factor" > 0);
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_factor_positivo" CHECK ("factor" > 0);
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_factor_positivo" CHECK ("factor" > 0);
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_factor_positivo" CHECK ("factor" > 0);
