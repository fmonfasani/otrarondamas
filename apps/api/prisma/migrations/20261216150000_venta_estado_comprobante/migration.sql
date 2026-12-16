-- D-SAL-08 (SSD-SAL-001 §37.3): every sale records whether its fiscal receipt is still to be
-- issued. Until Billing (ARCA) exists, every sale is born PENDIENTE so they can be issued in a
-- batch later. Existing sales have no receipt either: they start PENDIENTE too.
CREATE TYPE "EstadoComprobante" AS ENUM ('PENDIENTE', 'EMITIDO', 'NO_CORRESPONDE');

ALTER TABLE "Venta" ADD COLUMN "estadoComprobante" "EstadoComprobante" NOT NULL DEFAULT 'PENDIENTE';

CREATE INDEX "Venta_businessId_estadoComprobante_idx" ON "Venta"("businessId", "estadoComprobante");
