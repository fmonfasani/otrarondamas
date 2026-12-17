# Payments (Pagos / Cobros)

Design: `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SPEC-PAY-001_Payments_v0.1.md` (SSD-PAY-001).

`Pago` (Prisma) is the only payment model (D-PAY-03). What lives here:

| Route | What | Permission |
|---|---|---|
| `POST/GET /ventas/:ventaId/pagos` (`payments.controller.ts`) | Payment by hand of a sale: cash, transfer or QR (delegates to `SalesService`) | PAYMENTS_REGISTER / PAYMENTS_VIEW |
| `GET /cobros/movimientos[/:id]` (`payments-list.controller.ts`) | Read-only list and detail of the business's payments (D-PAY-11) | PAYMENTS_VIEW |
| `/cobros/mercadopago/*` (`mercadopago/`) | Each business's Mercado Pago account (OAuth), checkout, signed webhook, automatic refunds of orders not taken (OR-B4-032, OR-B4-055) | PAYMENTS_CONFIGURE / public by signature |

The legacy payment gateway (`/pagos/*`, `Payment`/`PaymentIntent`/`Refund`/`PaymentWebhook`, simulated Stripe and Mercado Pago providers, the deferred refund queue) was removed by D-PAY-02 (Owner, 2026-12-17). Its tables are dropped in a later migration, once verified empty.
