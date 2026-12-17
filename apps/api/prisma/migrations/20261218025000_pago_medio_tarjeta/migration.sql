-- D-PAY-15/16 (Owner, 2026-12-17): the counter accepts debit and credit cards (tarjeta_debito,
-- tarjeta_credito). Pago_medio_catalogo (D-PAY-03, 20261218020000) was written before them and
-- refuses every card payment. Same closed catalog, plus the two card methods.
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_medio_catalogo";
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_medio_catalogo"
  CHECK ("medio" IN ('efectivo', 'transferencia', 'QR', 'MERCADOPAGO', 'cambio', 'tarjeta_debito', 'tarjeta_credito'));
