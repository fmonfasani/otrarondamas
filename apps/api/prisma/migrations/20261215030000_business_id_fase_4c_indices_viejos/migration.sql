-- T-12 fase 4c: borra los índices únicos viejos sobre "empresaId" (D1 §4.4, fila de la fase 4;
-- clase B2). 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:143.
--
-- La fase 3 de cada dominio creó un índice único espejo sobre "businessId" por cada único sobre
-- "empresaId" y dejó los viejos para el upsert de la imagen anterior (la de la fase 1, que escribía
-- "empresaId"). Desde la fase 3 de identidad, la imagen en producción y cualquier imagen a la que
-- pueda volver el rollback ya escriben "businessId", y en apps/api/src no hay ON CONFLICT ni clave
-- compuesta sobre "empresaId" (regla 2 de §5, :178-180: el borrado va después del PR que deja de
-- usarlos).
--
-- Borra 72 índices: 71 que Prisma declaraba como @@unique o @unique (se sacan del esquema en este
-- mismo PR) y el parcial "Ubicacion_una_principal_por_negocio"
-- (20261120010000_ubicacion_principal/migration.sql:26), que Prisma no declara; su espejo es
-- "Ubicacion_una_principal_por_businessId" (20261213070000_business_id_fase_3_compras, :103).
-- Cada uno tiene un gemelo con las mismas columnas, condición y unicidad sobre "businessId", y el
-- trigger de la fase 2 mantiene las dos columnas iguales, así que no se pierde ninguna regla.
-- La función wapsell_ubicacion_principal_de_empresa() usa ON CONFLICT DO NOTHING sin columnas:
-- sigue funcionando con el índice espejo.
--
-- Vuelta atrás: recrear los índices con su definición original (pg_indexes antes de esta migración;
-- las definiciones están en las migraciones de cada tabla).

DROP INDEX "AnalyticsAggregation_empresaId_period_periodStart_eventType_key";
DROP INDEX "AperturaCaja_empresaId_id_key";
DROP INDEX "Autorizacion_empresaId_id_key";
DROP INDEX "Caja_empresaId_id_key";
DROP INDEX "Caja_empresaId_key";
DROP INDEX "CheckoutPedido_empresaId_id_key";
DROP INDEX "CheckoutPedido_empresaId_pedidoId_key";
DROP INDEX "CierreCaja_empresaId_aperturaCajaId_key";
DROP INDEX "Cliente_empresaId_compradorId_key";
DROP INDEX "Cliente_empresaId_email_key";
DROP INDEX "Cliente_id_empresaId_key";
DROP INDEX "Compra_empresaId_id_key";
DROP INDEX "CuentaCorriente_empresaId_clienteId_key";
DROP INDEX "CuentaCorriente_empresaId_id_key";
DROP INDEX "Deuda_empresaId_id_key";
DROP INDEX "DevolucionCliente_empresaId_id_key";
DROP INDEX "DevolucionCliente_empresaId_numeroDevolucion_key";
DROP INDEX "DevolucionProveedor_empresaId_id_key";
DROP INDEX "EmailPreference_clienteId_empresaId_key";
DROP INDEX "EmailPreference_empresaId_email_key";
DROP INDEX "EmailPreference_empresaId_usuarioId_key";
DROP INDEX "EmailTemplate_empresaId_id_key";
DROP INDEX "EmailTemplate_empresaId_nombre_versionActual_key";
DROP INDEX "Entrega_empresaId_pedidoId_key";
DROP INDEX "Familia_empresaId_id_key";
DROP INDEX "Familia_empresaId_nombre_key";
DROP INDEX "Familia_empresaId_prefijo_key";
DROP INDEX "ImportacionCatalogo_empresaId_id_key";
DROP INDEX "Legajo_clienteId_empresaId_key";
DROP INDEX "Legajo_empresaId_id_key";
DROP INDEX "Legajo_empresaId_usuarioId_key";
DROP INDEX "Lote_empresaId_id_key";
DROP INDEX "Lote_productoId_numeroLote_empresaId_key";
DROP INDEX "NotificationPreference_usuarioId_empresaId_key";
DROP INDEX "Oferta_empresaId_id_key";
DROP INDEX "Pago_empresaId_id_key";
DROP INDEX "Pago_empresaId_idempotencyKey_key";
DROP INDEX "PagoRepartidor_empresaId_id_key";
DROP INDEX "Payment_empresaId_id_key";
DROP INDEX "Pedido_empresaId_id_key";
DROP INDEX "Pedido_empresaId_numero_key";
DROP INDEX "PedidoWapsell_empresaId_id_key";
DROP INDEX "PhoneNumber_empresaId_id_key";
DROP INDEX "PhoneNumber_empresaId_phoneNumber_key";
DROP INDEX "PosicionRepartidor_empresaId_id_key";
DROP INDEX "Presentacion_empresaId_codigoBarras_key";
DROP INDEX "Presentacion_empresaId_id_key";
DROP INDEX "Producto_empresaId_codigoInterno_key";
DROP INDEX "Producto_empresaId_id_key";
DROP INDEX "PropuestaCatalogoBase_empresaId_id_key";
DROP INDEX "Proveedor_empresaId_id_key";
DROP INDEX "Proveedor_empresaId_nombre_key";
DROP INDEX "RecepcionCompra_empresaId_id_key";
DROP INDEX "Reembolso_empresaId_devolucionClienteId_key";
DROP INDEX "ReembolsoPedido_empresaId_id_key";
DROP INDEX "ReembolsoPedido_empresaId_pagoId_key";
DROP INDEX "ReglaFidelizacion_empresaId_id_key";
DROP INDEX "RolNegocio_empresaId_codigo_key";
DROP INDEX "RolNegocio_empresaId_id_key";
DROP INDEX "Subfamilia_empresaId_id_key";
DROP INDEX "Subtipo_empresaId_id_key";
DROP INDEX "Tipo_empresaId_id_key";
DROP INDEX "Ubicacion_empresaId_id_key";
DROP INDEX "Ubicacion_empresaId_nombre_key";
DROP INDEX "Ubicacion_una_principal_por_negocio";
DROP INDEX "UserEmpresa_usuarioId_empresaId_key";
DROP INDEX "Usuario_empresaId_id_key";
DROP INDEX "ValoracionPedido_empresaId_id_key";
DROP INDEX "ValoracionPedido_empresaId_pedidoId_key";
DROP INDEX "Venta_empresaId_id_key";
DROP INDEX "Venta_empresaId_pedidoId_key";
DROP INDEX "VentaItem_empresaId_id_key";
