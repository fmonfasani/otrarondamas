-- T-12 fase 3, dominio «clientes, pedidos, ventas y pagos» (D1 §4.4, fila 3 de la tabla de
-- fases; clase B1). 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 22 tablas del dominio (Cliente, Pedido, PedidoItem, CheckoutPedido, Entrega,
-- PosicionRepartidor, PagoRepartidor, ValoracionPedido, Venta, VentaItem, Pago, Payment,
-- PaymentIntent, PaymentWebhook, Refund, Reembolso, ReembolsoPedido, DevolucionCliente,
-- DevolucionClienteItem, Deuda, CuentaCorriente, AplicacionPago) pasan a usar "businessId" como
-- columna de negocio. Según la consulta de solo lectura del Owner del 2026-12-13 (§3 del informe
-- BUSINESS-ID-PRUEBA-PREVIA-Y-FASE-1), ninguna pasa de unas decenas de filas: el VALIDATE y los
-- índices nuevos recorren pocas filas.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer otra vez: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Crea índices únicos espejo sobre "businessId" antes de mover las FKs, porque las FKs nuevas
--      que apuntan a una tabla del dominio los necesitan como destino.
--   4. Borra las FKs y los índices no únicos sobre "empresaId" y los crea sobre "businessId" con
--      los nombres que genera Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda
--      fila nueva y se validan en la fase 4. Las FKs hacia "Usuario" siguen sobre "empresaId" del
--      lado de Usuario, que cambia en la fase 3 de identidad.
--   5. Las FKs de otros dominios que apuntan a Cliente, Pedido o Venta (carrito, mensajería,
--      etiquetas, preferencias, legajo, notificaciones, teléfonos, push, SMS, auditoría) mantienen
--      su columna de origen y su nombre; solo cambia el destino, de ("empresaId", ...) a
--      ("businessId", ...). Las acciones ON DELETE/ON UPDATE son las de su migración original.
--   6. Deja los índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando): la imagen anterior
--      puede hacer upsert con ON CONFLICT sobre esas columnas. Se borran en la fase 4.
--   7. Cambia la función que numera los pedidos (20261126010000_numero_pedido). Los triggers BEFORE
--      corren por orden alfabético de nombre: "Pedido_numerar" corre antes que
--      "Pedido_sincronizar_business_id", así que con la imagen nueva NEW."empresaId" todavía está
--      vacío cuando numera. La función toma el negocio de "businessId" y, si falta (imagen
--      anterior), de "empresaId". La clave del lock y el número que asigna no cambian.
--
-- Imagen anterior (fase 1 del dominio): escribe "empresaId", el trigger completa "businessId" y
-- las FKs nuevas validan ese valor. La política RLS "negocio" sigue sobre "empresaId" hasta la
-- fase 4; el trigger mantiene las dos columnas iguales.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs e
-- índices viejos con las sentencias de las migraciones anteriores, borrar los nuevos, volver
-- "empresaId" a NOT NULL y la función de numeración a la de 20261126010000_numero_pedido.

-- 1 y 2. Nulidad.
ALTER TABLE "AplicacionPago" VALIDATE CONSTRAINT "AplicacionPago_businessId_not_null";
ALTER TABLE "AplicacionPago" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "AplicacionPago" DROP CONSTRAINT "AplicacionPago_businessId_not_null";
ALTER TABLE "AplicacionPago" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "CheckoutPedido" VALIDATE CONSTRAINT "CheckoutPedido_businessId_not_null";
ALTER TABLE "CheckoutPedido" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "CheckoutPedido" DROP CONSTRAINT "CheckoutPedido_businessId_not_null";
ALTER TABLE "CheckoutPedido" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Cliente" VALIDATE CONSTRAINT "Cliente_businessId_not_null";
ALTER TABLE "Cliente" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Cliente" DROP CONSTRAINT "Cliente_businessId_not_null";
ALTER TABLE "Cliente" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "CuentaCorriente" VALIDATE CONSTRAINT "CuentaCorriente_businessId_not_null";
ALTER TABLE "CuentaCorriente" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "CuentaCorriente" DROP CONSTRAINT "CuentaCorriente_businessId_not_null";
ALTER TABLE "CuentaCorriente" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Deuda" VALIDATE CONSTRAINT "Deuda_businessId_not_null";
ALTER TABLE "Deuda" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Deuda" DROP CONSTRAINT "Deuda_businessId_not_null";
ALTER TABLE "Deuda" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "DevolucionCliente" VALIDATE CONSTRAINT "DevolucionCliente_businessId_not_null";
ALTER TABLE "DevolucionCliente" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "DevolucionCliente" DROP CONSTRAINT "DevolucionCliente_businessId_not_null";
ALTER TABLE "DevolucionCliente" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "DevolucionClienteItem" VALIDATE CONSTRAINT "DevolucionClienteItem_businessId_not_null";
ALTER TABLE "DevolucionClienteItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "DevolucionClienteItem" DROP CONSTRAINT "DevolucionClienteItem_businessId_not_null";
ALTER TABLE "DevolucionClienteItem" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Entrega" VALIDATE CONSTRAINT "Entrega_businessId_not_null";
ALTER TABLE "Entrega" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_businessId_not_null";
ALTER TABLE "Entrega" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Pago" VALIDATE CONSTRAINT "Pago_businessId_not_null";
ALTER TABLE "Pago" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_businessId_not_null";
ALTER TABLE "Pago" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PagoRepartidor" VALIDATE CONSTRAINT "PagoRepartidor_businessId_not_null";
ALTER TABLE "PagoRepartidor" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PagoRepartidor" DROP CONSTRAINT "PagoRepartidor_businessId_not_null";
ALTER TABLE "PagoRepartidor" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Payment" VALIDATE CONSTRAINT "Payment_businessId_not_null";
ALTER TABLE "Payment" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_businessId_not_null";
ALTER TABLE "Payment" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PaymentIntent" VALIDATE CONSTRAINT "PaymentIntent_businessId_not_null";
ALTER TABLE "PaymentIntent" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PaymentIntent" DROP CONSTRAINT "PaymentIntent_businessId_not_null";
ALTER TABLE "PaymentIntent" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PaymentWebhook" VALIDATE CONSTRAINT "PaymentWebhook_businessId_not_null";
ALTER TABLE "PaymentWebhook" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PaymentWebhook" DROP CONSTRAINT "PaymentWebhook_businessId_not_null";
ALTER TABLE "PaymentWebhook" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Pedido" VALIDATE CONSTRAINT "Pedido_businessId_not_null";
ALTER TABLE "Pedido" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_businessId_not_null";
ALTER TABLE "Pedido" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PedidoItem" VALIDATE CONSTRAINT "PedidoItem_businessId_not_null";
ALTER TABLE "PedidoItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_businessId_not_null";
ALTER TABLE "PedidoItem" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PosicionRepartidor" VALIDATE CONSTRAINT "PosicionRepartidor_businessId_not_null";
ALTER TABLE "PosicionRepartidor" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PosicionRepartidor" DROP CONSTRAINT "PosicionRepartidor_businessId_not_null";
ALTER TABLE "PosicionRepartidor" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Reembolso" VALIDATE CONSTRAINT "Reembolso_businessId_not_null";
ALTER TABLE "Reembolso" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Reembolso" DROP CONSTRAINT "Reembolso_businessId_not_null";
ALTER TABLE "Reembolso" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ReembolsoPedido" VALIDATE CONSTRAINT "ReembolsoPedido_businessId_not_null";
ALTER TABLE "ReembolsoPedido" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ReembolsoPedido" DROP CONSTRAINT "ReembolsoPedido_businessId_not_null";
ALTER TABLE "ReembolsoPedido" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Refund" VALIDATE CONSTRAINT "Refund_businessId_not_null";
ALTER TABLE "Refund" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_businessId_not_null";
ALTER TABLE "Refund" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ValoracionPedido" VALIDATE CONSTRAINT "ValoracionPedido_businessId_not_null";
ALTER TABLE "ValoracionPedido" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ValoracionPedido" DROP CONSTRAINT "ValoracionPedido_businessId_not_null";
ALTER TABLE "ValoracionPedido" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Venta" VALIDATE CONSTRAINT "Venta_businessId_not_null";
ALTER TABLE "Venta" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Venta" DROP CONSTRAINT "Venta_businessId_not_null";
ALTER TABLE "Venta" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "VentaItem" VALIDATE CONSTRAINT "VentaItem_businessId_not_null";
ALTER TABLE "VentaItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_businessId_not_null";
ALTER TABLE "VentaItem" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 6).
CREATE UNIQUE INDEX "CheckoutPedido_businessId_id_key" ON "CheckoutPedido"("businessId", "id");
CREATE UNIQUE INDEX "CheckoutPedido_businessId_pedidoId_key" ON "CheckoutPedido"("businessId", "pedidoId");
CREATE UNIQUE INDEX "Cliente_businessId_compradorId_key" ON "Cliente"("businessId", "compradorId");
CREATE UNIQUE INDEX "Cliente_businessId_email_key" ON "Cliente"("businessId", "email");
CREATE UNIQUE INDEX "Cliente_id_businessId_key" ON "Cliente"("id", "businessId");
CREATE UNIQUE INDEX "CuentaCorriente_businessId_clienteId_key" ON "CuentaCorriente"("businessId", "clienteId");
CREATE UNIQUE INDEX "CuentaCorriente_businessId_id_key" ON "CuentaCorriente"("businessId", "id");
CREATE UNIQUE INDEX "Deuda_businessId_id_key" ON "Deuda"("businessId", "id");
CREATE UNIQUE INDEX "DevolucionCliente_businessId_id_key" ON "DevolucionCliente"("businessId", "id");
CREATE UNIQUE INDEX "DevolucionCliente_businessId_numeroDevolucion_key" ON "DevolucionCliente"("businessId", "numeroDevolucion");
CREATE UNIQUE INDEX "Entrega_businessId_pedidoId_key" ON "Entrega"("businessId", "pedidoId");
CREATE UNIQUE INDEX "PagoRepartidor_businessId_id_key" ON "PagoRepartidor"("businessId", "id");
CREATE UNIQUE INDEX "Pago_businessId_id_key" ON "Pago"("businessId", "id");
CREATE UNIQUE INDEX "Pago_businessId_idempotencyKey_key" ON "Pago"("businessId", "idempotencyKey");
CREATE UNIQUE INDEX "Payment_businessId_id_key" ON "Payment"("businessId", "id");
CREATE UNIQUE INDEX "Pedido_businessId_id_key" ON "Pedido"("businessId", "id");
CREATE UNIQUE INDEX "Pedido_businessId_numero_key" ON "Pedido"("businessId", "numero");
CREATE UNIQUE INDEX "PosicionRepartidor_businessId_id_key" ON "PosicionRepartidor"("businessId", "id");
CREATE UNIQUE INDEX "ReembolsoPedido_businessId_id_key" ON "ReembolsoPedido"("businessId", "id");
CREATE UNIQUE INDEX "ReembolsoPedido_businessId_pagoId_key" ON "ReembolsoPedido"("businessId", "pagoId");
CREATE UNIQUE INDEX "Reembolso_businessId_devolucionClienteId_key" ON "Reembolso"("businessId", "devolucionClienteId");
CREATE UNIQUE INDEX "ValoracionPedido_businessId_id_key" ON "ValoracionPedido"("businessId", "id");
CREATE UNIQUE INDEX "ValoracionPedido_businessId_pedidoId_key" ON "ValoracionPedido"("businessId", "pedidoId");
CREATE UNIQUE INDEX "VentaItem_businessId_id_key" ON "VentaItem"("businessId", "id");
CREATE UNIQUE INDEX "Venta_businessId_id_key" ON "Venta"("businessId", "id");
CREATE UNIQUE INDEX "Venta_businessId_pedidoId_key" ON "Venta"("businessId", "pedidoId");

-- 4. FKs viejas del dominio sobre "empresaId".
ALTER TABLE "AplicacionPago" DROP CONSTRAINT "AplicacionPago_empresaId_deudaId_fkey";
ALTER TABLE "AplicacionPago" DROP CONSTRAINT "AplicacionPago_empresaId_pagoId_fkey";
ALTER TABLE "CheckoutPedido" DROP CONSTRAINT "CheckoutPedido_clienteId_empresaId_fkey";
ALTER TABLE "CheckoutPedido" DROP CONSTRAINT "CheckoutPedido_empresaId_fkey";
ALTER TABLE "CheckoutPedido" DROP CONSTRAINT "CheckoutPedido_empresaId_pedidoId_fkey";
ALTER TABLE "Cliente" DROP CONSTRAINT "Cliente_empresaId_fkey";
ALTER TABLE "CuentaCorriente" DROP CONSTRAINT "CuentaCorriente_clienteId_empresaId_fkey";
ALTER TABLE "CuentaCorriente" DROP CONSTRAINT "CuentaCorriente_empresaId_fkey";
ALTER TABLE "Deuda" DROP CONSTRAINT "Deuda_clienteId_empresaId_fkey";
ALTER TABLE "Deuda" DROP CONSTRAINT "Deuda_empresaId_cuentaCorrienteId_fkey";
ALTER TABLE "Deuda" DROP CONSTRAINT "Deuda_empresaId_fkey";
ALTER TABLE "Deuda" DROP CONSTRAINT "Deuda_empresaId_ventaId_fkey";
ALTER TABLE "DevolucionClienteItem" DROP CONSTRAINT "DevolucionClienteItem_empresaId_devolucionClienteId_fkey";
ALTER TABLE "DevolucionClienteItem" DROP CONSTRAINT "DevolucionClienteItem_empresaId_productoId_fkey";
ALTER TABLE "DevolucionClienteItem" DROP CONSTRAINT "DevolucionClienteItem_empresaId_ventaItemId_fkey";
ALTER TABLE "DevolucionCliente" DROP CONSTRAINT "DevolucionCliente_clienteId_empresaId_fkey";
ALTER TABLE "DevolucionCliente" DROP CONSTRAINT "DevolucionCliente_empresaId_createdBy_fkey";
ALTER TABLE "DevolucionCliente" DROP CONSTRAINT "DevolucionCliente_empresaId_fkey";
ALTER TABLE "DevolucionCliente" DROP CONSTRAINT "DevolucionCliente_empresaId_ventaId_fkey";
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_empresaId_fkey";
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_empresaId_pedidoId_fkey";
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_empresaId_preparadorId_fkey";
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_empresaId_repartidorId_fkey";
ALTER TABLE "PagoRepartidor" DROP CONSTRAINT "PagoRepartidor_empresaId_fkey";
ALTER TABLE "PagoRepartidor" DROP CONSTRAINT "PagoRepartidor_empresaId_repartidorId_fkey";
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_empresaId_deudaId_fkey";
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_empresaId_fkey";
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_empresaId_pedidoId_fkey";
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_empresaId_usuarioId_fkey";
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_empresaId_ventaId_fkey";
ALTER TABLE "PaymentIntent" DROP CONSTRAINT "PaymentIntent_empresaId_fkey";
ALTER TABLE "PaymentIntent" DROP CONSTRAINT "PaymentIntent_empresaId_paymentId_fkey";
ALTER TABLE "PaymentWebhook" DROP CONSTRAINT "PaymentWebhook_empresaId_fkey";
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_empresaId_fkey";
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_empresaId_ventaId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_ofertaId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_pedidoId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_presentacionId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_productoId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_reglaFidelizacionId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_clienteId_empresaId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_empresaId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_empresaId_pagoRepartidorId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_empresaId_repartidorId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_empresaId_usuarioId_fkey";
ALTER TABLE "PosicionRepartidor" DROP CONSTRAINT "PosicionRepartidor_empresaId_fkey";
ALTER TABLE "PosicionRepartidor" DROP CONSTRAINT "PosicionRepartidor_empresaId_pedidoId_fkey";
ALTER TABLE "PosicionRepartidor" DROP CONSTRAINT "PosicionRepartidor_empresaId_usuarioId_fkey";
ALTER TABLE "ReembolsoPedido" DROP CONSTRAINT "ReembolsoPedido_empresaId_fkey";
ALTER TABLE "ReembolsoPedido" DROP CONSTRAINT "ReembolsoPedido_empresaId_pagoId_fkey";
ALTER TABLE "ReembolsoPedido" DROP CONSTRAINT "ReembolsoPedido_empresaId_pedidoId_fkey";
ALTER TABLE "Reembolso" DROP CONSTRAINT "Reembolso_empresaId_devolucionClienteId_fkey";
ALTER TABLE "Reembolso" DROP CONSTRAINT "Reembolso_empresaId_fkey";
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_empresaId_fkey";
ALTER TABLE "Refund" DROP CONSTRAINT "Refund_empresaId_paymentId_fkey";
ALTER TABLE "ValoracionPedido" DROP CONSTRAINT "ValoracionPedido_clienteId_empresaId_fkey";
ALTER TABLE "ValoracionPedido" DROP CONSTRAINT "ValoracionPedido_empresaId_pedidoId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_ofertaId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_presentacionId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_productoId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_reglaFidelizacionId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_ventaId_fkey";
ALTER TABLE "Venta" DROP CONSTRAINT "Venta_clienteId_empresaId_fkey";
ALTER TABLE "Venta" DROP CONSTRAINT "Venta_empresaId_fkey";
ALTER TABLE "Venta" DROP CONSTRAINT "Venta_empresaId_pedidoId_fkey";
ALTER TABLE "Venta" DROP CONSTRAINT "Venta_empresaId_usuarioId_fkey";

-- 5. FKs de otros dominios que apuntan al dominio sobre "empresaId".
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_empresaId_ventaId_fkey";
ALTER TABLE "Cart" DROP CONSTRAINT "Cart_customerId_businessId_fkey";
ALTER TABLE "ConversationParticipant" DROP CONSTRAINT "ConversationParticipant_customerId_businessId_fkey";
ALTER TABLE "CustomerLabelAssignment" DROP CONSTRAINT "CustomerLabelAssignment_customerId_businessId_fkey";
ALTER TABLE "EmailPreference" DROP CONSTRAINT "EmailPreference_clienteId_businessId_fkey";
ALTER TABLE "Legajo" DROP CONSTRAINT "Legajo_clienteId_businessId_fkey";
ALTER TABLE "MessageReadReceipt" DROP CONSTRAINT "MessageReadReceipt_customerId_businessId_fkey";
ALTER TABLE "Message" DROP CONSTRAINT "Message_authorCustomerId_businessId_fkey";
ALTER TABLE "MessagingReadPreference" DROP CONSTRAINT "MessagingReadPreference_customerId_businessId_fkey";
ALTER TABLE "Notificacion" DROP CONSTRAINT "Notificacion_businessId_pedidoId_fkey";
ALTER TABLE "PhoneNumber" DROP CONSTRAINT "PhoneNumber_clienteId_businessId_fkey";
ALTER TABLE "PushSubscription" DROP CONSTRAINT "PushSubscription_customerId_businessId_fkey";
ALTER TABLE "Reaction" DROP CONSTRAINT "Reaction_customerId_businessId_fkey";
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_clienteId_businessId_fkey";

-- 4. Índices no únicos viejos sobre "empresaId".
DROP INDEX "DevolucionCliente_empresaId_clienteId_idx";
DROP INDEX "DevolucionCliente_empresaId_createdAt_idx";
DROP INDEX "DevolucionCliente_empresaId_estado_idx";
DROP INDEX "DevolucionCliente_empresaId_ventaId_idx";
DROP INDEX "PagoRepartidor_empresaId_repartidorId_idx";
DROP INDEX "PaymentIntent_empresaId_expiresAt_idx";
DROP INDEX "PaymentWebhook_empresaId_createdAt_idx";
DROP INDEX "PaymentWebhook_empresaId_processed_idx";
DROP INDEX "Payment_empresaId_createdAt_idx";
DROP INDEX "Payment_empresaId_estado_idx";
DROP INDEX "Pedido_empresaId_repartidorId_estado_idx";
DROP INDEX "PosicionRepartidor_empresaId_pedidoId_createdAt_idx";
DROP INDEX "Reembolso_empresaId_createdAt_idx";
DROP INDEX "Reembolso_empresaId_estado_idx";
DROP INDEX "Refund_empresaId_estado_idx";
DROP INDEX "ValoracionPedido_empresaId_createdAt_idx";
DROP INDEX "Venta_empresaId_numero_idx";

-- 4. Índices no únicos sobre "businessId".
CREATE INDEX "DevolucionCliente_businessId_clienteId_idx" ON "DevolucionCliente"("businessId", "clienteId");
CREATE INDEX "DevolucionCliente_businessId_createdAt_idx" ON "DevolucionCliente"("businessId", "createdAt");
CREATE INDEX "DevolucionCliente_businessId_estado_idx" ON "DevolucionCliente"("businessId", "estado");
CREATE INDEX "DevolucionCliente_businessId_ventaId_idx" ON "DevolucionCliente"("businessId", "ventaId");
CREATE INDEX "PagoRepartidor_businessId_repartidorId_idx" ON "PagoRepartidor"("businessId", "repartidorId");
CREATE INDEX "PaymentIntent_businessId_expiresAt_idx" ON "PaymentIntent"("businessId", "expiresAt");
CREATE INDEX "PaymentWebhook_businessId_createdAt_idx" ON "PaymentWebhook"("businessId", "createdAt");
CREATE INDEX "PaymentWebhook_businessId_processed_idx" ON "PaymentWebhook"("businessId", "processed");
CREATE INDEX "Payment_businessId_createdAt_idx" ON "Payment"("businessId", "createdAt");
CREATE INDEX "Payment_businessId_estado_idx" ON "Payment"("businessId", "estado");
CREATE INDEX "Pedido_businessId_repartidorId_estado_idx" ON "Pedido"("businessId", "repartidorId", "estado");
CREATE INDEX "PosicionRepartidor_businessId_pedidoId_createdAt_idx" ON "PosicionRepartidor"("businessId", "pedidoId", "createdAt");
CREATE INDEX "Reembolso_businessId_createdAt_idx" ON "Reembolso"("businessId", "createdAt");
CREATE INDEX "Reembolso_businessId_estado_idx" ON "Reembolso"("businessId", "estado");
CREATE INDEX "Refund_businessId_estado_idx" ON "Refund"("businessId", "estado");
CREATE INDEX "ValoracionPedido_businessId_createdAt_idx" ON "ValoracionPedido"("businessId", "createdAt");
CREATE INDEX "Venta_businessId_numero_idx" ON "Venta"("businessId", "numero");

-- 4. FKs del dominio sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "AplicacionPago" ADD CONSTRAINT "AplicacionPago_businessId_deudaId_fkey" FOREIGN KEY ("businessId", "deudaId") REFERENCES "Deuda"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "AplicacionPago" ADD CONSTRAINT "AplicacionPago_businessId_pagoId_fkey" FOREIGN KEY ("businessId", "pagoId") REFERENCES "Pago"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CheckoutPedido" ADD CONSTRAINT "CheckoutPedido_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CheckoutPedido" ADD CONSTRAINT "CheckoutPedido_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "CheckoutPedido" ADD CONSTRAINT "CheckoutPedido_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Cliente" ADD CONSTRAINT "Cliente_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "CuentaCorriente" ADD CONSTRAINT "CuentaCorriente_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CuentaCorriente" ADD CONSTRAINT "CuentaCorriente_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Deuda" ADD CONSTRAINT "Deuda_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Deuda" ADD CONSTRAINT "Deuda_businessId_cuentaCorrienteId_fkey" FOREIGN KEY ("businessId", "cuentaCorrienteId") REFERENCES "CuentaCorriente"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Deuda" ADD CONSTRAINT "Deuda_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Deuda" ADD CONSTRAINT "Deuda_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionClienteItem" ADD CONSTRAINT "DevolucionClienteItem_businessId_devolucionClienteId_fkey" FOREIGN KEY ("businessId", "devolucionClienteId") REFERENCES "DevolucionCliente"("businessId", "id") ON DELETE CASCADE ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionClienteItem" ADD CONSTRAINT "DevolucionClienteItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionClienteItem" ADD CONSTRAINT "DevolucionClienteItem_businessId_ventaItemId_fkey" FOREIGN KEY ("businessId", "ventaItemId") REFERENCES "VentaItem"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_businessId_createdBy_fkey" FOREIGN KEY ("businessId", "createdBy") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_preparadorId_fkey" FOREIGN KEY ("businessId", "preparadorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_repartidorId_fkey" FOREIGN KEY ("businessId", "repartidorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PagoRepartidor" ADD CONSTRAINT "PagoRepartidor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "PagoRepartidor" ADD CONSTRAINT "PagoRepartidor_businessId_repartidorId_fkey" FOREIGN KEY ("businessId", "repartidorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_deudaId_fkey" FOREIGN KEY ("businessId", "deudaId") REFERENCES "CuentaCorriente"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_businessId_paymentId_fkey" FOREIGN KEY ("businessId", "paymentId") REFERENCES "Payment"("businessId", "id") ON DELETE CASCADE ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PaymentWebhook" ADD CONSTRAINT "PaymentWebhook_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_ofertaId_fkey" FOREIGN KEY ("businessId", "ofertaId") REFERENCES "Oferta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_reglaFidelizacionId_fkey" FOREIGN KEY ("businessId", "reglaFidelizacionId") REFERENCES "ReglaFidelizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_pagoRepartidorId_fkey" FOREIGN KEY ("businessId", "pagoRepartidorId") REFERENCES "PagoRepartidor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_repartidorId_fkey" FOREIGN KEY ("businessId", "repartidorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ReembolsoPedido" ADD CONSTRAINT "ReembolsoPedido_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "ReembolsoPedido" ADD CONSTRAINT "ReembolsoPedido_businessId_pagoId_fkey" FOREIGN KEY ("businessId", "pagoId") REFERENCES "Pago"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ReembolsoPedido" ADD CONSTRAINT "ReembolsoPedido_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Reembolso" ADD CONSTRAINT "Reembolso_businessId_devolucionClienteId_fkey" FOREIGN KEY ("businessId", "devolucionClienteId") REFERENCES "DevolucionCliente"("businessId", "id") ON DELETE CASCADE ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Reembolso" ADD CONSTRAINT "Reembolso_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_businessId_paymentId_fkey" FOREIGN KEY ("businessId", "paymentId") REFERENCES "Payment"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ValoracionPedido" ADD CONSTRAINT "ValoracionPedido_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ValoracionPedido" ADD CONSTRAINT "ValoracionPedido_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_ofertaId_fkey" FOREIGN KEY ("businessId", "ofertaId") REFERENCES "Oferta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_reglaFidelizacionId_fkey" FOREIGN KEY ("businessId", "reglaFidelizacionId") REFERENCES "ReglaFidelizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;

-- 5. FKs de otros dominios, mismo origen, destino ("businessId", ...), NOT VALID.
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_empresaId_ventaId_fkey" FOREIGN KEY ("empresaId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CustomerLabelAssignment" ADD CONSTRAINT "CustomerLabelAssignment_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "EmailPreference" ADD CONSTRAINT "EmailPreference_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Legajo" ADD CONSTRAINT "Legajo_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MessageReadReceipt" ADD CONSTRAINT "MessageReadReceipt_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Message" ADD CONSTRAINT "Message_authorCustomerId_businessId_fkey" FOREIGN KEY ("authorCustomerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MessagingReadPreference" ADD CONSTRAINT "MessagingReadPreference_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Reaction" ADD CONSTRAINT "Reaction_customerId_businessId_fkey" FOREIGN KEY ("customerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;

-- 7. Numeración de pedidos: el negocio sale de "businessId" (o de "empresaId" si la imagen anterior
--    no lo mandó; el trigger de sincronización corre después de este).
CREATE OR REPLACE FUNCTION wapsell_numerar_pedido() RETURNS trigger AS $$
DECLARE
  negocio TEXT := COALESCE(NEW."businessId", NEW."empresaId");
BEGIN
  IF NEW."numero" IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('pedido_numero:' || negocio, 0));
    SELECT COALESCE(MAX("numero"), 0) + 1 INTO NEW."numero"
    FROM "Pedido" WHERE "businessId" = negocio;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
