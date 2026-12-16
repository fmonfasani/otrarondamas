-- D-SAL-02 (SSD-SAL-001, decided by the Owner 2026-12-15): a sale can be voided on the same day,
-- with SALES_CANCEL and a reason. Who voided it, when and why stay on the sale.
-- Additive: nullable columns, nothing else changes. Rollback: drop the three columns.
ALTER TABLE "Venta" ADD COLUMN "anuladaAt" TIMESTAMP(3);
ALTER TABLE "Venta" ADD COLUMN "anuladaPorId" TEXT;
ALTER TABLE "Venta" ADD COLUMN "motivoAnulacion" TEXT;
