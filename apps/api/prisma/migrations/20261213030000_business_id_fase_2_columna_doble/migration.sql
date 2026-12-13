-- T-12, phase 2 «expand» (D1 §4.4, docs/WAPSELL-DOCUMENTATION/03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:141).
-- Class B1 (additive). Every one of the 77 tables that still names its business "empresaId" gets a second
-- column, "businessId", that a trigger keeps equal to it in both directions. Nothing reads the new
-- column yet: the API switches to it in phase 3, and constraints and RLS move in phase 4.
--
-- Works with the previous image (D1 §5 rule 2): that image writes only "empresaId" and the trigger fills
-- "businessId"; a later image may write only "businessId" and the trigger fills "empresaId".
--
-- Sized by the Owner's read-only row count of 2026-12-13: the largest of these tables holds 664 rows
-- (RolNegocioPermiso), then AuditLog with 374; the rest hold tens or none. So the backfill is one
-- UPDATE per table, with no batches.
--
-- The NOT NULL guarantee goes in as CHECK ... NOT VALID, as D1 §5 rule 4 asks: it already holds for
-- every row written from now on, and phase 3 validates it and turns it into SET NOT NULL.
-- RoleTemplate and DevTicket get no CHECK: their "empresaId" is optional (global templates and
-- platform tickets have none).
--
-- The UNIQUE ("businessId", "id") keys and mirror indexes are left to phase 3, together with the code
-- that uses them: a field Prisma ignores cannot be named in @@unique or @@index, and building them
-- on tables this small takes no time then.
--
-- Rollback (nothing reads the column yet), per table:
--   DROP TRIGGER "<Table>_sincronizar_business_id" ON "<Table>";
--   ALTER TABLE "<Table>" DROP COLUMN "businessId";
-- then DROP FUNCTION wapsell_sincronizar_business_id();

CREATE FUNCTION wapsell_sincronizar_business_id() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."businessId" IS NULL THEN
      NEW."businessId" := NEW."empresaId";
    ELSIF NEW."empresaId" IS NULL THEN
      NEW."empresaId" := NEW."businessId";
    END IF;
  ELSIF NEW."empresaId" IS DISTINCT FROM OLD."empresaId"
        AND NEW."businessId" IS NOT DISTINCT FROM OLD."businessId" THEN
    NEW."businessId" := NEW."empresaId";
  ELSIF NEW."businessId" IS DISTINCT FROM OLD."businessId"
        AND NEW."empresaId" IS NOT DISTINCT FROM OLD."empresaId" THEN
    NEW."empresaId" := NEW."businessId";
  END IF;
  IF NEW."empresaId" IS DISTINCT FROM NEW."businessId" THEN
    RAISE EXCEPTION 'empresaId y businessId difieren en %', TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;


-- AnalyticsAggregation
ALTER TABLE "AnalyticsAggregation" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "AnalyticsAggregation_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "AnalyticsAggregation"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "AnalyticsAggregation" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "AnalyticsAggregation" ADD CONSTRAINT "AnalyticsAggregation_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- AnalyticsDashboard
ALTER TABLE "AnalyticsDashboard" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "AnalyticsDashboard_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "AnalyticsDashboard"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "AnalyticsDashboard" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "AnalyticsDashboard" ADD CONSTRAINT "AnalyticsDashboard_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- AnalyticsEvent
ALTER TABLE "AnalyticsEvent" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "AnalyticsEvent_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "AnalyticsEvent"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "AnalyticsEvent" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- AperturaCaja
ALTER TABLE "AperturaCaja" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "AperturaCaja_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "AperturaCaja"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "AperturaCaja" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "AperturaCaja" ADD CONSTRAINT "AperturaCaja_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- AplicacionPago
ALTER TABLE "AplicacionPago" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "AplicacionPago_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "AplicacionPago"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "AplicacionPago" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "AplicacionPago" ADD CONSTRAINT "AplicacionPago_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ArqueoCaja
ALTER TABLE "ArqueoCaja" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ArqueoCaja_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ArqueoCaja"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ArqueoCaja" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- AuditLog
ALTER TABLE "AuditLog" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "AuditLog_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "AuditLog" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Autorizacion
ALTER TABLE "Autorizacion" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Autorizacion_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Autorizacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Autorizacion" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Autorizacion" ADD CONSTRAINT "Autorizacion_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Caja
ALTER TABLE "Caja" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Caja_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Caja"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Caja" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Caja" ADD CONSTRAINT "Caja_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- CheckoutPedido
ALTER TABLE "CheckoutPedido" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "CheckoutPedido_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "CheckoutPedido"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "CheckoutPedido" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "CheckoutPedido" ADD CONSTRAINT "CheckoutPedido_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- CierreCaja
ALTER TABLE "CierreCaja" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "CierreCaja_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "CierreCaja"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "CierreCaja" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "CierreCaja" ADD CONSTRAINT "CierreCaja_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Cliente
ALTER TABLE "Cliente" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Cliente_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Cliente"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Cliente" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Cliente" ADD CONSTRAINT "Cliente_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Compra
ALTER TABLE "Compra" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Compra_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Compra"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Compra" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- CompraItem
ALTER TABLE "CompraItem" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "CompraItem_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "CompraItem"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "CompraItem" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- CuentaCorriente
ALTER TABLE "CuentaCorriente" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "CuentaCorriente_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "CuentaCorriente"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "CuentaCorriente" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "CuentaCorriente" ADD CONSTRAINT "CuentaCorriente_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Deuda
ALTER TABLE "Deuda" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Deuda_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Deuda"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Deuda" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Deuda" ADD CONSTRAINT "Deuda_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- DevTicket
ALTER TABLE "DevTicket" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "DevTicket_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "DevTicket"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "DevTicket" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";

-- DevolucionCliente
ALTER TABLE "DevolucionCliente" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "DevolucionCliente_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "DevolucionCliente"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "DevolucionCliente" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- DevolucionClienteItem
ALTER TABLE "DevolucionClienteItem" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "DevolucionClienteItem_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "DevolucionClienteItem"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "DevolucionClienteItem" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "DevolucionClienteItem" ADD CONSTRAINT "DevolucionClienteItem_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- DevolucionProveedor
ALTER TABLE "DevolucionProveedor" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "DevolucionProveedor_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "DevolucionProveedor"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "DevolucionProveedor" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "DevolucionProveedor" ADD CONSTRAINT "DevolucionProveedor_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- DevolucionProveedorItem
ALTER TABLE "DevolucionProveedorItem" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "DevolucionProveedorItem_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "DevolucionProveedorItem"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "DevolucionProveedorItem" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "DevolucionProveedorItem" ADD CONSTRAINT "DevolucionProveedorItem_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- DocumentoLegajo
ALTER TABLE "DocumentoLegajo" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "DocumentoLegajo_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "DocumentoLegajo"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "DocumentoLegajo" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "DocumentoLegajo" ADD CONSTRAINT "DocumentoLegajo_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- EmailCampaign
ALTER TABLE "EmailCampaign" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "EmailCampaign_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "EmailCampaign"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "EmailCampaign" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "EmailCampaign" ADD CONSTRAINT "EmailCampaign_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- EmailLog
ALTER TABLE "EmailLog" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "EmailLog_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "EmailLog"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "EmailLog" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- EmailPreference
ALTER TABLE "EmailPreference" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "EmailPreference_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "EmailPreference"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "EmailPreference" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "EmailPreference" ADD CONSTRAINT "EmailPreference_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- EmailTemplate
ALTER TABLE "EmailTemplate" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "EmailTemplate_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "EmailTemplate"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "EmailTemplate" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "EmailTemplate" ADD CONSTRAINT "EmailTemplate_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Entrega
ALTER TABLE "Entrega" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Entrega_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Entrega"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Entrega" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Entrega" ADD CONSTRAINT "Entrega_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Familia
ALTER TABLE "Familia" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Familia_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Familia"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Familia" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Familia" ADD CONSTRAINT "Familia_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ImportacionCatalogo
ALTER TABLE "ImportacionCatalogo" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ImportacionCatalogo_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ImportacionCatalogo"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ImportacionCatalogo" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ImportacionCatalogo" ADD CONSTRAINT "ImportacionCatalogo_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Invitacion
ALTER TABLE "Invitacion" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Invitacion_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Invitacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Invitacion" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Invitacion" ADD CONSTRAINT "Invitacion_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Legajo
ALTER TABLE "Legajo" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Legajo_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Legajo"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Legajo" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Legajo" ADD CONSTRAINT "Legajo_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Lote
ALTER TABLE "Lote" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Lote_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Lote"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Lote" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- MovimientoCaja
ALTER TABLE "MovimientoCaja" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "MovimientoCaja_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "MovimientoCaja"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "MovimientoCaja" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- MovimientoStock
ALTER TABLE "MovimientoStock" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "MovimientoStock_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "MovimientoStock"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "MovimientoStock" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Notificacion
ALTER TABLE "Notificacion" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Notificacion_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Notificacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Notificacion" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- NotificationDigest
ALTER TABLE "NotificationDigest" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "NotificationDigest_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "NotificationDigest"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "NotificationDigest" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "NotificationDigest" ADD CONSTRAINT "NotificationDigest_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- NotificationPreference
ALTER TABLE "NotificationPreference" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "NotificationPreference_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "NotificationPreference"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "NotificationPreference" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- OTPSession
ALTER TABLE "OTPSession" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "OTPSession_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "OTPSession"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "OTPSession" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "OTPSession" ADD CONSTRAINT "OTPSession_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Oferta
ALTER TABLE "Oferta" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Oferta_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Oferta"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Oferta" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Oferta" ADD CONSTRAINT "Oferta_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- OfertaProducto
ALTER TABLE "OfertaProducto" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "OfertaProducto_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "OfertaProducto"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "OfertaProducto" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "OfertaProducto" ADD CONSTRAINT "OfertaProducto_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Pago
ALTER TABLE "Pago" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Pago_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Pago"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Pago" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PagoProveedor
ALTER TABLE "PagoProveedor" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PagoProveedor_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PagoProveedor"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PagoProveedor" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PagoRepartidor
ALTER TABLE "PagoRepartidor" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PagoRepartidor_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PagoRepartidor"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PagoRepartidor" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PagoRepartidor" ADD CONSTRAINT "PagoRepartidor_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Payment
ALTER TABLE "Payment" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Payment_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Payment" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PaymentIntent
ALTER TABLE "PaymentIntent" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PaymentIntent_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PaymentIntent"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PaymentIntent" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PaymentWebhook
ALTER TABLE "PaymentWebhook" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PaymentWebhook_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PaymentWebhook"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PaymentWebhook" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PaymentWebhook" ADD CONSTRAINT "PaymentWebhook_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Pedido
ALTER TABLE "Pedido" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Pedido_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Pedido"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Pedido" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PedidoItem
ALTER TABLE "PedidoItem" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PedidoItem_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PedidoItem"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PedidoItem" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PedidoWapsell
ALTER TABLE "PedidoWapsell" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PedidoWapsell_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PedidoWapsell"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PedidoWapsell" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PedidoWapsell" ADD CONSTRAINT "PedidoWapsell_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PhoneNumber
ALTER TABLE "PhoneNumber" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PhoneNumber_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PhoneNumber"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PhoneNumber" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PosicionRepartidor
ALTER TABLE "PosicionRepartidor" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PosicionRepartidor_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PosicionRepartidor"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PosicionRepartidor" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Presentacion
ALTER TABLE "Presentacion" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Presentacion_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Presentacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Presentacion" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Presentacion" ADD CONSTRAINT "Presentacion_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Producto
ALTER TABLE "Producto" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Producto_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Producto"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Producto" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ProductoFoto
ALTER TABLE "ProductoFoto" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ProductoFoto_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ProductoFoto"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ProductoFoto" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ProductoFoto" ADD CONSTRAINT "ProductoFoto_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ProductoProveedor
ALTER TABLE "ProductoProveedor" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ProductoProveedor_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ProductoProveedor"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ProductoProveedor" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- PropuestaCatalogoBase
ALTER TABLE "PropuestaCatalogoBase" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "PropuestaCatalogoBase_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "PropuestaCatalogoBase"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "PropuestaCatalogoBase" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "PropuestaCatalogoBase" ADD CONSTRAINT "PropuestaCatalogoBase_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Proveedor
ALTER TABLE "Proveedor" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Proveedor_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Proveedor"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Proveedor" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Proveedor" ADD CONSTRAINT "Proveedor_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- RecepcionCompra
ALTER TABLE "RecepcionCompra" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "RecepcionCompra_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "RecepcionCompra"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "RecepcionCompra" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "RecepcionCompra" ADD CONSTRAINT "RecepcionCompra_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Reembolso
ALTER TABLE "Reembolso" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Reembolso_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Reembolso"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Reembolso" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Reembolso" ADD CONSTRAINT "Reembolso_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ReembolsoPedido
ALTER TABLE "ReembolsoPedido" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ReembolsoPedido_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ReembolsoPedido"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ReembolsoPedido" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ReembolsoPedido" ADD CONSTRAINT "ReembolsoPedido_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Refund
ALTER TABLE "Refund" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Refund_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Refund"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Refund" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ReglaFidelizacion
ALTER TABLE "ReglaFidelizacion" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ReglaFidelizacion_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ReglaFidelizacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ReglaFidelizacion" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ReglaFidelizacion" ADD CONSTRAINT "ReglaFidelizacion_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- RolNegocio
ALTER TABLE "RolNegocio" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "RolNegocio_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "RolNegocio"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "RolNegocio" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "RolNegocio" ADD CONSTRAINT "RolNegocio_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- RolNegocioPermiso
ALTER TABLE "RolNegocioPermiso" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "RolNegocioPermiso_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "RolNegocioPermiso"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "RolNegocioPermiso" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "RolNegocioPermiso" ADD CONSTRAINT "RolNegocioPermiso_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- RoleTemplate
ALTER TABLE "RoleTemplate" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "RoleTemplate_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "RoleTemplate"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "RoleTemplate" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";

-- SMSAlert
ALTER TABLE "SMSAlert" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "SMSAlert_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "SMSAlert"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "SMSAlert" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- SMSLog
ALTER TABLE "SMSLog" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "SMSLog_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "SMSLog"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "SMSLog" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "SMSLog" ADD CONSTRAINT "SMSLog_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Subfamilia
ALTER TABLE "Subfamilia" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Subfamilia_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Subfamilia"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Subfamilia" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Subfamilia" ADD CONSTRAINT "Subfamilia_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Subtipo
ALTER TABLE "Subtipo" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Subtipo_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Subtipo"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Subtipo" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Subtipo" ADD CONSTRAINT "Subtipo_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Tipo
ALTER TABLE "Tipo" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Tipo_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Tipo"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Tipo" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Tipo" ADD CONSTRAINT "Tipo_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Ubicacion
ALTER TABLE "Ubicacion" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Ubicacion_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Ubicacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Ubicacion" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Ubicacion" ADD CONSTRAINT "Ubicacion_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- UserEmpresa
ALTER TABLE "UserEmpresa" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "UserEmpresa_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "UserEmpresa"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "UserEmpresa" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "UserEmpresa" ADD CONSTRAINT "UserEmpresa_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Usuario
ALTER TABLE "Usuario" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Usuario_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Usuario"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Usuario" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- UsuarioPermiso
ALTER TABLE "UsuarioPermiso" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "UsuarioPermiso_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "UsuarioPermiso"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "UsuarioPermiso" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "UsuarioPermiso" ADD CONSTRAINT "UsuarioPermiso_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- ValoracionPedido
ALTER TABLE "ValoracionPedido" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "ValoracionPedido_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "ValoracionPedido"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "ValoracionPedido" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "ValoracionPedido" ADD CONSTRAINT "ValoracionPedido_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- Venta
ALTER TABLE "Venta" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "Venta_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "Venta"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "Venta" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;

-- VentaItem
ALTER TABLE "VentaItem" ADD COLUMN "businessId" TEXT;
CREATE TRIGGER "VentaItem_sincronizar_business_id"
  BEFORE INSERT OR UPDATE OF "empresaId", "businessId" ON "VentaItem"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sincronizar_business_id();
UPDATE "VentaItem" SET "businessId" = "empresaId" WHERE "businessId" IS DISTINCT FROM "empresaId";
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_businessId_not_null" CHECK ("businessId" IS NOT NULL) NOT VALID;
