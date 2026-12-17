-- D-PAY-15..20: card payments at the counter (tarjeta_debito, tarjeta_credito) join the closed
-- method catalog set by D-PAY-03 (Pago_medio_catalogo). Both PRs merged separately; without this,
-- the database refuses every card sale.
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_medio_catalogo";
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_medio_catalogo"
  CHECK ("medio" IN ('efectivo', 'transferencia', 'QR', 'tarjeta_debito', 'tarjeta_credito', 'MERCADOPAGO', 'cambio'));
