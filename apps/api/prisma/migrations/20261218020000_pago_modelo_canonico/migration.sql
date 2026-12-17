-- D-PAY-03 (SSD-PAY-001): Pago is the canonical payment record.
-- Prod checked read-only on 2026-12-17: 2 rows, medios MERCADOPAGO and efectivo, no duplicate references.

-- Explicit currency (only ARS for now).
ALTER TABLE "Pago" ADD COLUMN "moneda" TEXT NOT NULL DEFAULT 'ARS';
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_moneda_ars" CHECK ("moneda" = 'ARS');

-- Medio is a closed catalog.
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_medio_catalogo"
  CHECK ("medio" IN ('efectivo', 'transferencia', 'QR', 'MERCADOPAGO', 'cambio'));

-- One provider payment is recorded once per Business. Manual transfer numbers may repeat.
CREATE UNIQUE INDEX "Pago_referencia_proveedor_unica"
  ON "Pago" ("businessId", "referencia")
  WHERE "referencia" LIKE 'mercadopago:%';
