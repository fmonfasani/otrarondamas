-- T-12 fase 4a: la seguridad por negocio (RLS) pasa a leer "businessId" (D1 §4.4, fila de la
-- fase 4; clase B1). 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:143.
--
-- Las políticas creadas en 20261125010000_rls_por_negocio/migration.sql (y en las migraciones
-- posteriores que agregaron tablas) comparan "empresaId" con app.business_id. Desde la fase 3 de
-- cada dominio, la columna que escribe la API es "businessId" y el trigger de la fase 2
-- (wapsell_sincronizar_business_id) mantiene "empresaId" igual o rechaza la fila. Esta migración
-- borra y recrea cada política con el mismo nombre, comando, roles y forma, y solo cambia la
-- columna: 79 políticas en 76 tablas (RoleTemplate tiene 4, una por comando, y su lectura deja
-- pasar las plantillas globales con "businessId" IS NULL).
--
-- La imagen anterior (fase 3) sigue funcionando: escribe "businessId", y las escrituras en SQL
-- que todavía nombran solo "empresaId" (por ejemplo wapsell_ubicacion_principal_de_empresa)
-- pasan por el trigger BEFORE, que completa "businessId" antes de que se evalúe el WITH CHECK.
--
-- Sin cambios: DevTicket (su política no usa la columna de negocio), las claves foráneas NOT VALID
-- (fase 4b, después del conteo de huérfanas del Owner) y los índices únicos sobre "empresaId"
-- (fase 4c).
--
-- Vuelta atrás: la misma lista con "businessId" reemplazado por "empresaId".

DROP POLICY negocio ON "AnalyticsAggregation";
CREATE POLICY negocio ON "AnalyticsAggregation" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "AnalyticsDashboard";
CREATE POLICY negocio ON "AnalyticsDashboard" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "AnalyticsEvent";
CREATE POLICY negocio ON "AnalyticsEvent" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "AperturaCaja";
CREATE POLICY negocio ON "AperturaCaja" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "AplicacionPago";
CREATE POLICY negocio ON "AplicacionPago" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ArqueoCaja";
CREATE POLICY negocio ON "ArqueoCaja" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "AuditLog";
CREATE POLICY negocio ON "AuditLog" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Autorizacion";
CREATE POLICY negocio ON "Autorizacion" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Caja";
CREATE POLICY negocio ON "Caja" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "CheckoutPedido";
CREATE POLICY negocio ON "CheckoutPedido" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "CierreCaja";
CREATE POLICY negocio ON "CierreCaja" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Cliente";
CREATE POLICY negocio ON "Cliente" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Compra";
CREATE POLICY negocio ON "Compra" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "CompraItem";
CREATE POLICY negocio ON "CompraItem" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "CuentaCorriente";
CREATE POLICY negocio ON "CuentaCorriente" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Deuda";
CREATE POLICY negocio ON "Deuda" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "DevolucionCliente";
CREATE POLICY negocio ON "DevolucionCliente" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "DevolucionClienteItem";
CREATE POLICY negocio ON "DevolucionClienteItem" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "DevolucionProveedor";
CREATE POLICY negocio ON "DevolucionProveedor" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "DevolucionProveedorItem";
CREATE POLICY negocio ON "DevolucionProveedorItem" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "DocumentoLegajo";
CREATE POLICY negocio ON "DocumentoLegajo" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "EmailCampaign";
CREATE POLICY negocio ON "EmailCampaign" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "EmailLog";
CREATE POLICY negocio ON "EmailLog" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "EmailPreference";
CREATE POLICY negocio ON "EmailPreference" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "EmailTemplate";
CREATE POLICY negocio ON "EmailTemplate" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Entrega";
CREATE POLICY negocio ON "Entrega" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Familia";
CREATE POLICY negocio ON "Familia" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ImportacionCatalogo";
CREATE POLICY negocio ON "ImportacionCatalogo" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Invitacion";
CREATE POLICY negocio ON "Invitacion" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Legajo";
CREATE POLICY negocio ON "Legajo" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Lote";
CREATE POLICY negocio ON "Lote" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "MovimientoCaja";
CREATE POLICY negocio ON "MovimientoCaja" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "MovimientoStock";
CREATE POLICY negocio ON "MovimientoStock" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Notificacion";
CREATE POLICY negocio ON "Notificacion" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "NotificationDigest";
CREATE POLICY negocio ON "NotificationDigest" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "NotificationPreference";
CREATE POLICY negocio ON "NotificationPreference" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "OTPSession";
CREATE POLICY negocio ON "OTPSession" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Oferta";
CREATE POLICY negocio ON "Oferta" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "OfertaProducto";
CREATE POLICY negocio ON "OfertaProducto" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Pago";
CREATE POLICY negocio ON "Pago" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PagoProveedor";
CREATE POLICY negocio ON "PagoProveedor" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PagoRepartidor";
CREATE POLICY negocio ON "PagoRepartidor" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Payment";
CREATE POLICY negocio ON "Payment" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PaymentIntent";
CREATE POLICY negocio ON "PaymentIntent" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PaymentWebhook";
CREATE POLICY negocio ON "PaymentWebhook" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Pedido";
CREATE POLICY negocio ON "Pedido" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PedidoItem";
CREATE POLICY negocio ON "PedidoItem" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PedidoWapsell";
CREATE POLICY negocio ON "PedidoWapsell" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PhoneNumber";
CREATE POLICY negocio ON "PhoneNumber" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PosicionRepartidor";
CREATE POLICY negocio ON "PosicionRepartidor" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Presentacion";
CREATE POLICY negocio ON "Presentacion" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Producto";
CREATE POLICY negocio ON "Producto" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ProductoFoto";
CREATE POLICY negocio ON "ProductoFoto" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ProductoProveedor";
CREATE POLICY negocio ON "ProductoProveedor" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "PropuestaCatalogoBase";
CREATE POLICY negocio ON "PropuestaCatalogoBase" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Proveedor";
CREATE POLICY negocio ON "Proveedor" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "RecepcionCompra";
CREATE POLICY negocio ON "RecepcionCompra" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Reembolso";
CREATE POLICY negocio ON "Reembolso" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ReembolsoPedido";
CREATE POLICY negocio ON "ReembolsoPedido" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Refund";
CREATE POLICY negocio ON "Refund" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ReglaFidelizacion";
CREATE POLICY negocio ON "ReglaFidelizacion" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "RolNegocio";
CREATE POLICY negocio ON "RolNegocio" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "RolNegocioPermiso";
CREATE POLICY negocio ON "RolNegocioPermiso" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio_borrar ON "RoleTemplate";
CREATE POLICY negocio_borrar ON "RoleTemplate" AS PERMISSIVE FOR DELETE TO public
  USING ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio_crear ON "RoleTemplate";
CREATE POLICY negocio_crear ON "RoleTemplate" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio_leer ON "RoleTemplate";
CREATE POLICY negocio_leer ON "RoleTemplate" AS PERMISSIVE FOR SELECT TO public
  USING (("businessId" IS NULL) OR ("businessId" = current_setting('app.business_id'::text, true)));
DROP POLICY negocio_modificar ON "RoleTemplate";
CREATE POLICY negocio_modificar ON "RoleTemplate" AS PERMISSIVE FOR UPDATE TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "SMSAlert";
CREATE POLICY negocio ON "SMSAlert" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "SMSLog";
CREATE POLICY negocio ON "SMSLog" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Subfamilia";
CREATE POLICY negocio ON "Subfamilia" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Subtipo";
CREATE POLICY negocio ON "Subtipo" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Tipo";
CREATE POLICY negocio ON "Tipo" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Ubicacion";
CREATE POLICY negocio ON "Ubicacion" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "UserEmpresa";
CREATE POLICY negocio ON "UserEmpresa" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Usuario";
CREATE POLICY negocio ON "Usuario" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "UsuarioPermiso";
CREATE POLICY negocio ON "UsuarioPermiso" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "ValoracionPedido";
CREATE POLICY negocio ON "ValoracionPedido" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "Venta";
CREATE POLICY negocio ON "Venta" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
DROP POLICY negocio ON "VentaItem";
CREATE POLICY negocio ON "VentaItem" AS PERMISSIVE FOR ALL TO public
  USING ("businessId" = current_setting('app.business_id'::text, true))
  WITH CHECK ("businessId" = current_setting('app.business_id'::text, true));
