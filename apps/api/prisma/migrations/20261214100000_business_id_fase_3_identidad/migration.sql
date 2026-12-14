-- T-12 fase 3, dominio «identidad» (D1 §4.4, última fila de fase 3 de la tabla de fases; clase
-- B1). 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 5 tablas del dominio (Usuario, UserEmpresa, AuditLog, PedidoWapsell, DevTicket) pasan a usar
-- "businessId" como columna de negocio. Según la consulta de solo lectura del Owner del 2026-12-13
-- (§3 del informe BUSINESS-ID-PRUEBA-PREVIA-Y-FASE-1), AuditLog tiene 374 filas y el resto del
-- dominio, decenas o menos: el VALIDATE y los índices nuevos recorren pocas filas.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer otra vez: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--      DevTicket no: su "empresaId" es opcional (tickets internos) y la fase 2 no le puso CHECK.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Crea índices únicos espejo sobre "businessId" antes de mover las FKs, porque las FKs nuevas
--      que apuntan a Usuario los necesitan como destino.
--   4. Borra las FKs y el índice no único sobre "empresaId" y los crea sobre "businessId" con los
--      nombres que genera Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda
--      fila nueva y se validan en la fase 4.
--   5. Las FKs de los otros dominios que apuntan a Usuario (caja, compras, inventario, personal,
--      clientes, pedidos, ventas, pagos, notificaciones, teléfonos, SMS) ya tienen "businessId" como
--      columna de origen desde la fase 3 de su dominio; mantienen el nombre y solo cambia el
--      destino, de Usuario("empresaId", "id") a Usuario("businessId", "id"). Las acciones
--      ON DELETE/ON UPDATE son las de su migración original. Con esto ninguna FK de la base usa
--      "empresaId".
--   6. Deja los índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando): la imagen anterior
--      puede hacer upsert con ON CONFLICT sobre esas columnas. Se borran en la fase 4.
--
-- Sin cambios: la política RLS "negocio" de Usuario y UserEmpresa sigue sobre "empresaId" hasta
-- la fase 4; el CHECK "DevTicket_interno_check" y la función wapsell_proteger_cuentas_internas leen
-- "empresaId", que el trigger mantiene igual a "businessId", y se pasan en la fase 6.
--
-- Imagen anterior (fase 1 del dominio): escribe "empresaId", el trigger completa "businessId" y
-- las FKs nuevas validan ese valor.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs e
-- índices viejos con las sentencias de las migraciones anteriores, borrar los nuevos y volver
-- "empresaId" a NOT NULL.

-- 1 y 2. Nulidad.
ALTER TABLE "AuditLog" VALIDATE CONSTRAINT "AuditLog_businessId_not_null";
ALTER TABLE "AuditLog" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_businessId_not_null";
ALTER TABLE "AuditLog" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PedidoWapsell" VALIDATE CONSTRAINT "PedidoWapsell_businessId_not_null";
ALTER TABLE "PedidoWapsell" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PedidoWapsell" DROP CONSTRAINT "PedidoWapsell_businessId_not_null";
ALTER TABLE "PedidoWapsell" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "UserEmpresa" VALIDATE CONSTRAINT "UserEmpresa_businessId_not_null";
ALTER TABLE "UserEmpresa" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "UserEmpresa" DROP CONSTRAINT "UserEmpresa_businessId_not_null";
ALTER TABLE "UserEmpresa" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Usuario" VALIDATE CONSTRAINT "Usuario_businessId_not_null";
ALTER TABLE "Usuario" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Usuario" DROP CONSTRAINT "Usuario_businessId_not_null";
ALTER TABLE "Usuario" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 6).
CREATE UNIQUE INDEX "PedidoWapsell_businessId_id_key" ON "PedidoWapsell"("businessId", "id");
CREATE UNIQUE INDEX "UserEmpresa_usuarioId_businessId_key" ON "UserEmpresa"("usuarioId", "businessId");
CREATE UNIQUE INDEX "Usuario_businessId_id_key" ON "Usuario"("businessId", "id");

-- 4. FKs viejas del dominio sobre "empresaId".
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_empresaId_autorizacionId_fkey";
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_empresaId_fkey";
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_empresaId_ventaId_fkey";
ALTER TABLE "DevTicket" DROP CONSTRAINT "DevTicket_empresaId_fkey";
ALTER TABLE "PedidoWapsell" DROP CONSTRAINT "PedidoWapsell_empresaId_fkey";
ALTER TABLE "UserEmpresa" DROP CONSTRAINT "UserEmpresa_empresaId_fkey";
ALTER TABLE "UserEmpresa" DROP CONSTRAINT "UserEmpresa_empresaId_usuarioId_fkey";
ALTER TABLE "Usuario" DROP CONSTRAINT "Usuario_empresaId_fkey";

-- 5. FKs de otros dominios que apuntan al dominio sobre "empresaId".
ALTER TABLE "AperturaCaja" DROP CONSTRAINT "AperturaCaja_businessId_usuarioId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_businessId_usuarioEntranteId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_businessId_usuarioId_fkey";
ALTER TABLE "Autorizacion" DROP CONSTRAINT "Autorizacion_businessId_autorizadorId_fkey";
ALTER TABLE "CierreCaja" DROP CONSTRAINT "CierreCaja_businessId_usuarioId_fkey";
ALTER TABLE "Compra" DROP CONSTRAINT "Compra_businessId_usuarioId_fkey";
ALTER TABLE "DevolucionCliente" DROP CONSTRAINT "DevolucionCliente_businessId_createdBy_fkey";
ALTER TABLE "DevolucionProveedor" DROP CONSTRAINT "DevolucionProveedor_businessId_usuarioId_fkey";
ALTER TABLE "EmailPreference" DROP CONSTRAINT "EmailPreference_businessId_usuarioId_fkey";
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_businessId_preparadorId_fkey";
ALTER TABLE "Entrega" DROP CONSTRAINT "Entrega_businessId_repartidorId_fkey";
ALTER TABLE "Invitacion" DROP CONSTRAINT "Invitacion_businessId_invitadoPorId_fkey";
ALTER TABLE "Legajo" DROP CONSTRAINT "Legajo_businessId_usuarioId_fkey";
ALTER TABLE "MovimientoCaja" DROP CONSTRAINT "MovimientoCaja_businessId_usuarioId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_businessId_usuarioId_fkey";
ALTER TABLE "NotificationDigest" DROP CONSTRAINT "NotificationDigest_businessId_usuarioId_fkey";
ALTER TABLE "NotificationPreference" DROP CONSTRAINT "NotificationPreference_businessId_usuarioId_fkey";
ALTER TABLE "PagoProveedor" DROP CONSTRAINT "PagoProveedor_businessId_usuarioId_fkey";
ALTER TABLE "PagoRepartidor" DROP CONSTRAINT "PagoRepartidor_businessId_repartidorId_fkey";
ALTER TABLE "Pago" DROP CONSTRAINT "Pago_businessId_usuarioId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_businessId_repartidorId_fkey";
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_businessId_usuarioId_fkey";
ALTER TABLE "PhoneNumber" DROP CONSTRAINT "PhoneNumber_businessId_usuarioId_fkey";
ALTER TABLE "PosicionRepartidor" DROP CONSTRAINT "PosicionRepartidor_businessId_usuarioId_fkey";
ALTER TABLE "RecepcionCompra" DROP CONSTRAINT "RecepcionCompra_businessId_usuarioId_fkey";
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_businessId_usuarioId_fkey";
ALTER TABLE "UsuarioPermiso" DROP CONSTRAINT "UsuarioPermiso_businessId_usuarioId_fkey";
ALTER TABLE "Venta" DROP CONSTRAINT "Venta_businessId_usuarioId_fkey";

-- 4. Índices no únicos viejos sobre "empresaId".
DROP INDEX "UserEmpresa_empresaId_idx";

-- 4. Índices no únicos sobre "businessId".
CREATE INDEX "UserEmpresa_businessId_idx" ON "UserEmpresa"("businessId");

-- 4. FKs del dominio sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_businessId_autorizacionId_fkey" FOREIGN KEY ("businessId", "autorizacionId") REFERENCES "Autorizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
ALTER TABLE "PedidoWapsell" ADD CONSTRAINT "PedidoWapsell_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "UserEmpresa" ADD CONSTRAINT "UserEmpresa_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "UserEmpresa" ADD CONSTRAINT "UserEmpresa_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- 5. FKs de otros dominios, mismo origen, destino ("businessId", ...), NOT VALID.
ALTER TABLE "AperturaCaja" ADD CONSTRAINT "AperturaCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_usuarioEntranteId_fkey" FOREIGN KEY ("businessId", "usuarioEntranteId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Autorizacion" ADD CONSTRAINT "Autorizacion_businessId_autorizadorId_fkey" FOREIGN KEY ("businessId", "autorizadorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CierreCaja" ADD CONSTRAINT "CierreCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_businessId_createdBy_fkey" FOREIGN KEY ("businessId", "createdBy") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedor" ADD CONSTRAINT "DevolucionProveedor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "EmailPreference" ADD CONSTRAINT "EmailPreference_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_preparadorId_fkey" FOREIGN KEY ("businessId", "preparadorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_repartidorId_fkey" FOREIGN KEY ("businessId", "repartidorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Invitacion" ADD CONSTRAINT "Invitacion_businessId_invitadoPorId_fkey" FOREIGN KEY ("businessId", "invitadoPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Legajo" ADD CONSTRAINT "Legajo_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "NotificationDigest" ADD CONSTRAINT "NotificationDigest_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PagoRepartidor" ADD CONSTRAINT "PagoRepartidor_businessId_repartidorId_fkey" FOREIGN KEY ("businessId", "repartidorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_repartidorId_fkey" FOREIGN KEY ("businessId", "repartidorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "RecepcionCompra" ADD CONSTRAINT "RecepcionCompra_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "UsuarioPermiso" ADD CONSTRAINT "UsuarioPermiso_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
