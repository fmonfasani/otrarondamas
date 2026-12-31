-- BR-PAY-040 (Owner, 2026-12-30: «armá el PR de la devolución manual»): Wapsell never gives back a
-- transfer. When the store cancels an order paid by transfer, the refund waits for the store to
-- give it back by hand (PENDIENTE_MANUAL) in the refunds tray; the Mercado Pago sweep only takes
-- PENDIENTE, so it never tries it. EXPAND only: one enum value, no row changes.
--
-- Rollback: none needed. The value stays (PostgreSQL cannot drop it); no row uses it until the API does.

-- AlterEnum
ALTER TYPE "EstadoReembolsoPedido" ADD VALUE IF NOT EXISTS 'PENDIENTE_MANUAL';
