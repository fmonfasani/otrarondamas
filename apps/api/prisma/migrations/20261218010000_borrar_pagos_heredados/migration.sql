-- D-PAY-02 A, paso 2 (Owner, 2026-12-17): borra las tablas de la pasarela heredada /pagos.
-- El codigo que las usaba se retiro en el paso 1 (#573). Verificado en produccion el 2026-12-17
-- con una transaccion de solo lectura: las cuatro tablas tienen 0 filas.
-- Sus triggers de businessId ya se borraron en 20261215130000; DROP TABLE se lleva indices y politicas RLS.

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_businessId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_businessId_ventaId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentIntent" DROP CONSTRAINT "PaymentIntent_businessId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentIntent" DROP CONSTRAINT "PaymentIntent_businessId_paymentId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentWebhook" DROP CONSTRAINT "PaymentWebhook_businessId_fkey";

-- DropForeignKey
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_businessId_fkey";

-- DropForeignKey
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_businessId_paymentId_fkey";

-- DropTable
DROP TABLE "Payment";

-- DropTable
DROP TABLE "PaymentIntent";

-- DropTable
DROP TABLE "PaymentWebhook";

-- DropTable
DROP TABLE "Refund";

