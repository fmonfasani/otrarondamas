-- Fase 4 (OR-B4-054) — the customer follows their order. When it was accepted, ready, out for
-- delivery and delivered is kept on the order, so the tracking screen shows each step's time.
-- Additive only.

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN "aceptadoAt" TIMESTAMP(3),
ADD COLUMN "listoAt" TIMESTAMP(3),
ADD COLUMN "salioAt" TIMESTAMP(3),
ADD COLUMN "entregadoAt" TIMESTAMP(3);
