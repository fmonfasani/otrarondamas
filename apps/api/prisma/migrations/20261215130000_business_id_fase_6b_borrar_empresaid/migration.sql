-- T-12 fase 6b: borra la columna vieja "empresaId" (D1 §4.4, fila de la fase 6; clase C,
-- irreversible sin datos). 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:145.
--
-- Requisitos antes de deployar (D1 §4.4 fila 6):
--   - el sí explícito del Owner;
--   - un backup restaurable verificado del día (además del pg_dump que deploy-docker.sh:119-123
--     hace y lista antes de toda migración pendiente);
--   - la imagen anterior a la que puede volver un rollback es la de la fase 6a, que declara
--     "empresaId" con @ignore y por eso Prisma ya no la lee ni la escribe.
--
-- Qué hace, en una transacción:
--   1. Las cuatro funciones de trigger que todavía nombran "empresaId" pasan a "businessId".
--      Hasta hoy funcionaban porque el trigger de sincronización mantiene las dos columnas iguales.
--   2. El CHECK "DevTicket_interno_check" pasa a "businessId" (mismo nombre, misma regla).
--   3. En las 77 tablas: DROP TRIGGER "<Tabla>_sincronizar_business_id" y DROP COLUMN "empresaId".
--   4. DROP FUNCTION wapsell_sincronizar_business_id().
--
-- Antes de esta migración (base local con todas las migraciones hasta la fase 4c y caja) no queda
-- sobre "empresaId" ninguna FK, índice, política RLS ni vista; el único constraint es el CHECK del
-- punto 2. No hace falta renombrar índices ni constraints: ninguno tiene "empresaId" en el nombre.
--
-- Vuelta atrás: restaurar el backup. Recrear la columna vacía no devuelve nada útil, porque la
-- imagen de la fase 6a ya no la usa; si hiciera falta, ADD COLUMN "empresaId" TEXT, UPDATE ... SET
-- "empresaId" = "businessId" y recrear el trigger de 20261213030000_business_id_fase_2_columna_doble.

BEGIN;

-- 1. Funciones de trigger
CREATE OR REPLACE FUNCTION wapsell_proteger_cuentas_internas() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Empresa" WHERE "id" = OLD."businessId" AND "interno") THEN
    RAISE EXCEPTION 'Las cuentas del negocio interno de Wapsell no se pueden borrar';
  END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION wapsell_ubicacion_principal_de_empresa() RETURNS trigger AS $$
BEGIN
  INSERT INTO "Ubicacion" ("id", "businessId", "nombre", "principal", "updatedAt")
  VALUES (gen_random_uuid()::text, NEW."id", 'Principal', true, CURRENT_TIMESTAMP)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION wapsell_lote_ubicacion_principal() RETURNS trigger AS $$
BEGIN
  IF NEW."ubicacionId" IS NULL THEN
    INSERT INTO "Ubicacion" ("id", "businessId", "nombre", "principal", "updatedAt")
    VALUES (gen_random_uuid()::text, NEW."businessId", 'Principal', true, CURRENT_TIMESTAMP)
    ON CONFLICT DO NOTHING;
    SELECT u."id" INTO NEW."ubicacionId"
    FROM "Ubicacion" u
    WHERE u."businessId" = NEW."businessId" AND u."principal";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION wapsell_numerar_pedido() RETURNS trigger AS $$
DECLARE
  negocio TEXT := NEW."businessId";
BEGIN
  IF NEW."numero" IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('pedido_numero:' || negocio, 0));
    SELECT COALESCE(MAX("numero"), 0) + 1 INTO NEW."numero"
    FROM "Pedido" WHERE "businessId" = negocio;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- 2. CHECK de DevTicket
ALTER TABLE "DevTicket" DROP CONSTRAINT "DevTicket_interno_check";
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_interno_check" CHECK ("origen" = 'CLIENTE' OR ("businessId" IS NULL AND "pedidoWapsellId" IS NULL));

-- 3. Trigger y columna, tabla por tabla
DROP TRIGGER "AnalyticsAggregation_sincronizar_business_id" ON "AnalyticsAggregation";
ALTER TABLE "AnalyticsAggregation" DROP COLUMN "empresaId";
DROP TRIGGER "AnalyticsDashboard_sincronizar_business_id" ON "AnalyticsDashboard";
ALTER TABLE "AnalyticsDashboard" DROP COLUMN "empresaId";
DROP TRIGGER "AnalyticsEvent_sincronizar_business_id" ON "AnalyticsEvent";
ALTER TABLE "AnalyticsEvent" DROP COLUMN "empresaId";
DROP TRIGGER "AperturaCaja_sincronizar_business_id" ON "AperturaCaja";
ALTER TABLE "AperturaCaja" DROP COLUMN "empresaId";
DROP TRIGGER "AplicacionPago_sincronizar_business_id" ON "AplicacionPago";
ALTER TABLE "AplicacionPago" DROP COLUMN "empresaId";
DROP TRIGGER "ArqueoCaja_sincronizar_business_id" ON "ArqueoCaja";
ALTER TABLE "ArqueoCaja" DROP COLUMN "empresaId";
DROP TRIGGER "AuditLog_sincronizar_business_id" ON "AuditLog";
ALTER TABLE "AuditLog" DROP COLUMN "empresaId";
DROP TRIGGER "Autorizacion_sincronizar_business_id" ON "Autorizacion";
ALTER TABLE "Autorizacion" DROP COLUMN "empresaId";
DROP TRIGGER "Caja_sincronizar_business_id" ON "Caja";
ALTER TABLE "Caja" DROP COLUMN "empresaId";
DROP TRIGGER "CheckoutPedido_sincronizar_business_id" ON "CheckoutPedido";
ALTER TABLE "CheckoutPedido" DROP COLUMN "empresaId";
DROP TRIGGER "CierreCaja_sincronizar_business_id" ON "CierreCaja";
ALTER TABLE "CierreCaja" DROP COLUMN "empresaId";
DROP TRIGGER "Cliente_sincronizar_business_id" ON "Cliente";
ALTER TABLE "Cliente" DROP COLUMN "empresaId";
DROP TRIGGER "Compra_sincronizar_business_id" ON "Compra";
ALTER TABLE "Compra" DROP COLUMN "empresaId";
DROP TRIGGER "CompraItem_sincronizar_business_id" ON "CompraItem";
ALTER TABLE "CompraItem" DROP COLUMN "empresaId";
DROP TRIGGER "CuentaCorriente_sincronizar_business_id" ON "CuentaCorriente";
ALTER TABLE "CuentaCorriente" DROP COLUMN "empresaId";
DROP TRIGGER "Deuda_sincronizar_business_id" ON "Deuda";
ALTER TABLE "Deuda" DROP COLUMN "empresaId";
DROP TRIGGER "DevTicket_sincronizar_business_id" ON "DevTicket";
ALTER TABLE "DevTicket" DROP COLUMN "empresaId";
DROP TRIGGER "DevolucionCliente_sincronizar_business_id" ON "DevolucionCliente";
ALTER TABLE "DevolucionCliente" DROP COLUMN "empresaId";
DROP TRIGGER "DevolucionClienteItem_sincronizar_business_id" ON "DevolucionClienteItem";
ALTER TABLE "DevolucionClienteItem" DROP COLUMN "empresaId";
DROP TRIGGER "DevolucionProveedor_sincronizar_business_id" ON "DevolucionProveedor";
ALTER TABLE "DevolucionProveedor" DROP COLUMN "empresaId";
DROP TRIGGER "DevolucionProveedorItem_sincronizar_business_id" ON "DevolucionProveedorItem";
ALTER TABLE "DevolucionProveedorItem" DROP COLUMN "empresaId";
DROP TRIGGER "DocumentoLegajo_sincronizar_business_id" ON "DocumentoLegajo";
ALTER TABLE "DocumentoLegajo" DROP COLUMN "empresaId";
DROP TRIGGER "EmailCampaign_sincronizar_business_id" ON "EmailCampaign";
ALTER TABLE "EmailCampaign" DROP COLUMN "empresaId";
DROP TRIGGER "EmailLog_sincronizar_business_id" ON "EmailLog";
ALTER TABLE "EmailLog" DROP COLUMN "empresaId";
DROP TRIGGER "EmailPreference_sincronizar_business_id" ON "EmailPreference";
ALTER TABLE "EmailPreference" DROP COLUMN "empresaId";
DROP TRIGGER "EmailTemplate_sincronizar_business_id" ON "EmailTemplate";
ALTER TABLE "EmailTemplate" DROP COLUMN "empresaId";
DROP TRIGGER "Entrega_sincronizar_business_id" ON "Entrega";
ALTER TABLE "Entrega" DROP COLUMN "empresaId";
DROP TRIGGER "Familia_sincronizar_business_id" ON "Familia";
ALTER TABLE "Familia" DROP COLUMN "empresaId";
DROP TRIGGER "ImportacionCatalogo_sincronizar_business_id" ON "ImportacionCatalogo";
ALTER TABLE "ImportacionCatalogo" DROP COLUMN "empresaId";
DROP TRIGGER "Invitacion_sincronizar_business_id" ON "Invitacion";
ALTER TABLE "Invitacion" DROP COLUMN "empresaId";
DROP TRIGGER "Legajo_sincronizar_business_id" ON "Legajo";
ALTER TABLE "Legajo" DROP COLUMN "empresaId";
DROP TRIGGER "Lote_sincronizar_business_id" ON "Lote";
ALTER TABLE "Lote" DROP COLUMN "empresaId";
DROP TRIGGER "MovimientoCaja_sincronizar_business_id" ON "MovimientoCaja";
ALTER TABLE "MovimientoCaja" DROP COLUMN "empresaId";
DROP TRIGGER "MovimientoStock_sincronizar_business_id" ON "MovimientoStock";
ALTER TABLE "MovimientoStock" DROP COLUMN "empresaId";
DROP TRIGGER "Notificacion_sincronizar_business_id" ON "Notificacion";
ALTER TABLE "Notificacion" DROP COLUMN "empresaId";
DROP TRIGGER "NotificationDigest_sincronizar_business_id" ON "NotificationDigest";
ALTER TABLE "NotificationDigest" DROP COLUMN "empresaId";
DROP TRIGGER "NotificationPreference_sincronizar_business_id" ON "NotificationPreference";
ALTER TABLE "NotificationPreference" DROP COLUMN "empresaId";
DROP TRIGGER "OTPSession_sincronizar_business_id" ON "OTPSession";
ALTER TABLE "OTPSession" DROP COLUMN "empresaId";
DROP TRIGGER "Oferta_sincronizar_business_id" ON "Oferta";
ALTER TABLE "Oferta" DROP COLUMN "empresaId";
DROP TRIGGER "OfertaProducto_sincronizar_business_id" ON "OfertaProducto";
ALTER TABLE "OfertaProducto" DROP COLUMN "empresaId";
DROP TRIGGER "Pago_sincronizar_business_id" ON "Pago";
ALTER TABLE "Pago" DROP COLUMN "empresaId";
DROP TRIGGER "PagoProveedor_sincronizar_business_id" ON "PagoProveedor";
ALTER TABLE "PagoProveedor" DROP COLUMN "empresaId";
DROP TRIGGER "PagoRepartidor_sincronizar_business_id" ON "PagoRepartidor";
ALTER TABLE "PagoRepartidor" DROP COLUMN "empresaId";
DROP TRIGGER "Payment_sincronizar_business_id" ON "Payment";
ALTER TABLE "Payment" DROP COLUMN "empresaId";
DROP TRIGGER "PaymentIntent_sincronizar_business_id" ON "PaymentIntent";
ALTER TABLE "PaymentIntent" DROP COLUMN "empresaId";
DROP TRIGGER "PaymentWebhook_sincronizar_business_id" ON "PaymentWebhook";
ALTER TABLE "PaymentWebhook" DROP COLUMN "empresaId";
DROP TRIGGER "Pedido_sincronizar_business_id" ON "Pedido";
ALTER TABLE "Pedido" DROP COLUMN "empresaId";
DROP TRIGGER "PedidoItem_sincronizar_business_id" ON "PedidoItem";
ALTER TABLE "PedidoItem" DROP COLUMN "empresaId";
DROP TRIGGER "PedidoWapsell_sincronizar_business_id" ON "PedidoWapsell";
ALTER TABLE "PedidoWapsell" DROP COLUMN "empresaId";
DROP TRIGGER "PhoneNumber_sincronizar_business_id" ON "PhoneNumber";
ALTER TABLE "PhoneNumber" DROP COLUMN "empresaId";
DROP TRIGGER "PosicionRepartidor_sincronizar_business_id" ON "PosicionRepartidor";
ALTER TABLE "PosicionRepartidor" DROP COLUMN "empresaId";
DROP TRIGGER "Presentacion_sincronizar_business_id" ON "Presentacion";
ALTER TABLE "Presentacion" DROP COLUMN "empresaId";
DROP TRIGGER "Producto_sincronizar_business_id" ON "Producto";
ALTER TABLE "Producto" DROP COLUMN "empresaId";
DROP TRIGGER "ProductoFoto_sincronizar_business_id" ON "ProductoFoto";
ALTER TABLE "ProductoFoto" DROP COLUMN "empresaId";
DROP TRIGGER "ProductoProveedor_sincronizar_business_id" ON "ProductoProveedor";
ALTER TABLE "ProductoProveedor" DROP COLUMN "empresaId";
DROP TRIGGER "PropuestaCatalogoBase_sincronizar_business_id" ON "PropuestaCatalogoBase";
ALTER TABLE "PropuestaCatalogoBase" DROP COLUMN "empresaId";
DROP TRIGGER "Proveedor_sincronizar_business_id" ON "Proveedor";
ALTER TABLE "Proveedor" DROP COLUMN "empresaId";
DROP TRIGGER "RecepcionCompra_sincronizar_business_id" ON "RecepcionCompra";
ALTER TABLE "RecepcionCompra" DROP COLUMN "empresaId";
DROP TRIGGER "Reembolso_sincronizar_business_id" ON "Reembolso";
ALTER TABLE "Reembolso" DROP COLUMN "empresaId";
DROP TRIGGER "ReembolsoPedido_sincronizar_business_id" ON "ReembolsoPedido";
ALTER TABLE "ReembolsoPedido" DROP COLUMN "empresaId";
DROP TRIGGER "Refund_sincronizar_business_id" ON "Refund";
ALTER TABLE "Refund" DROP COLUMN "empresaId";
DROP TRIGGER "ReglaFidelizacion_sincronizar_business_id" ON "ReglaFidelizacion";
ALTER TABLE "ReglaFidelizacion" DROP COLUMN "empresaId";
DROP TRIGGER "RolNegocio_sincronizar_business_id" ON "RolNegocio";
ALTER TABLE "RolNegocio" DROP COLUMN "empresaId";
DROP TRIGGER "RolNegocioPermiso_sincronizar_business_id" ON "RolNegocioPermiso";
ALTER TABLE "RolNegocioPermiso" DROP COLUMN "empresaId";
DROP TRIGGER "RoleTemplate_sincronizar_business_id" ON "RoleTemplate";
ALTER TABLE "RoleTemplate" DROP COLUMN "empresaId";
DROP TRIGGER "SMSAlert_sincronizar_business_id" ON "SMSAlert";
ALTER TABLE "SMSAlert" DROP COLUMN "empresaId";
DROP TRIGGER "SMSLog_sincronizar_business_id" ON "SMSLog";
ALTER TABLE "SMSLog" DROP COLUMN "empresaId";
DROP TRIGGER "Subfamilia_sincronizar_business_id" ON "Subfamilia";
ALTER TABLE "Subfamilia" DROP COLUMN "empresaId";
DROP TRIGGER "Subtipo_sincronizar_business_id" ON "Subtipo";
ALTER TABLE "Subtipo" DROP COLUMN "empresaId";
DROP TRIGGER "Tipo_sincronizar_business_id" ON "Tipo";
ALTER TABLE "Tipo" DROP COLUMN "empresaId";
DROP TRIGGER "Ubicacion_sincronizar_business_id" ON "Ubicacion";
ALTER TABLE "Ubicacion" DROP COLUMN "empresaId";
DROP TRIGGER "UserEmpresa_sincronizar_business_id" ON "UserEmpresa";
ALTER TABLE "UserEmpresa" DROP COLUMN "empresaId";
DROP TRIGGER "Usuario_sincronizar_business_id" ON "Usuario";
ALTER TABLE "Usuario" DROP COLUMN "empresaId";
DROP TRIGGER "UsuarioPermiso_sincronizar_business_id" ON "UsuarioPermiso";
ALTER TABLE "UsuarioPermiso" DROP COLUMN "empresaId";
DROP TRIGGER "ValoracionPedido_sincronizar_business_id" ON "ValoracionPedido";
ALTER TABLE "ValoracionPedido" DROP COLUMN "empresaId";
DROP TRIGGER "Venta_sincronizar_business_id" ON "Venta";
ALTER TABLE "Venta" DROP COLUMN "empresaId";
DROP TRIGGER "VentaItem_sincronizar_business_id" ON "VentaItem";
ALTER TABLE "VentaItem" DROP COLUMN "empresaId";

-- 4. Función de sincronización
DROP FUNCTION wapsell_sincronizar_business_id();

COMMIT;
