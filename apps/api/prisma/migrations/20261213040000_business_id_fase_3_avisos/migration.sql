-- T-12 fase 3, dominio «avisos y métricas» (D1 §4.4, fila 3 de la tabla de fases; clase B1).
-- 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 14 tablas del dominio pasan a usar "businessId" como columna de negocio. En producción están
-- vacías (conteo del Owner del 2026-12-13, solo lectura), así que ni el VALIDATE ni los índices
-- nuevos recorren filas.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Borra las FKs y los índices no únicos sobre "empresaId" y los crea sobre "businessId" con
--      los nombres que genera Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda
--      fila nueva y se validan en la fase 4.
--   4. Deja los 9 índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando) hasta la fase 4.
--      El upsert de apps/api/src/sms-notifications/sms-notifications.service.ts:330 (el único del
--      dominio) puede ir a la base como INSERT ... ON CONFLICT sobre ("empresaId", "phoneNumber")
--      en la imagen anterior, y sin ese índice falla. Los otros 8 quedan por la misma regla.
--
-- Imagen anterior (fase 2): escribe "empresaId", el trigger completa "businessId" y las FKs nuevas
-- validan ese valor. La política RLS "negocio" sigue sobre "empresaId" hasta la fase 4; el trigger
-- mantiene las dos columnas iguales.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs e
-- índices viejos con las sentencias de 00000000000000_baseline y 20261124010000_claves_compuestas_equipo_avisos, borrar los nuevos y
-- volver "empresaId" a NOT NULL.

-- 1 y 2. Nulidad.
ALTER TABLE "AnalyticsAggregation" VALIDATE CONSTRAINT "AnalyticsAggregation_businessId_not_null";
ALTER TABLE "AnalyticsAggregation" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "AnalyticsAggregation" DROP CONSTRAINT "AnalyticsAggregation_businessId_not_null";
ALTER TABLE "AnalyticsAggregation" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "AnalyticsDashboard" VALIDATE CONSTRAINT "AnalyticsDashboard_businessId_not_null";
ALTER TABLE "AnalyticsDashboard" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "AnalyticsDashboard" DROP CONSTRAINT "AnalyticsDashboard_businessId_not_null";
ALTER TABLE "AnalyticsDashboard" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "AnalyticsEvent" VALIDATE CONSTRAINT "AnalyticsEvent_businessId_not_null";
ALTER TABLE "AnalyticsEvent" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "AnalyticsEvent" DROP CONSTRAINT "AnalyticsEvent_businessId_not_null";
ALTER TABLE "AnalyticsEvent" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "EmailCampaign" VALIDATE CONSTRAINT "EmailCampaign_businessId_not_null";
ALTER TABLE "EmailCampaign" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "EmailCampaign" DROP CONSTRAINT "EmailCampaign_businessId_not_null";
ALTER TABLE "EmailCampaign" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "EmailLog" VALIDATE CONSTRAINT "EmailLog_businessId_not_null";
ALTER TABLE "EmailLog" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "EmailLog" DROP CONSTRAINT "EmailLog_businessId_not_null";
ALTER TABLE "EmailLog" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "EmailPreference" VALIDATE CONSTRAINT "EmailPreference_businessId_not_null";
ALTER TABLE "EmailPreference" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "EmailPreference" DROP CONSTRAINT "EmailPreference_businessId_not_null";
ALTER TABLE "EmailPreference" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "EmailTemplate" VALIDATE CONSTRAINT "EmailTemplate_businessId_not_null";
ALTER TABLE "EmailTemplate" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "EmailTemplate" DROP CONSTRAINT "EmailTemplate_businessId_not_null";
ALTER TABLE "EmailTemplate" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Notificacion" VALIDATE CONSTRAINT "Notificacion_businessId_not_null";
ALTER TABLE "Notificacion" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Notificacion" DROP CONSTRAINT "Notificacion_businessId_not_null";
ALTER TABLE "Notificacion" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "NotificationDigest" VALIDATE CONSTRAINT "NotificationDigest_businessId_not_null";
ALTER TABLE "NotificationDigest" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "NotificationDigest" DROP CONSTRAINT "NotificationDigest_businessId_not_null";
ALTER TABLE "NotificationDigest" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "NotificationPreference" VALIDATE CONSTRAINT "NotificationPreference_businessId_not_null";
ALTER TABLE "NotificationPreference" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "NotificationPreference" DROP CONSTRAINT "NotificationPreference_businessId_not_null";
ALTER TABLE "NotificationPreference" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "OTPSession" VALIDATE CONSTRAINT "OTPSession_businessId_not_null";
ALTER TABLE "OTPSession" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "OTPSession" DROP CONSTRAINT "OTPSession_businessId_not_null";
ALTER TABLE "OTPSession" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PhoneNumber" VALIDATE CONSTRAINT "PhoneNumber_businessId_not_null";
ALTER TABLE "PhoneNumber" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PhoneNumber" DROP CONSTRAINT "PhoneNumber_businessId_not_null";
ALTER TABLE "PhoneNumber" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "SMSAlert" VALIDATE CONSTRAINT "SMSAlert_businessId_not_null";
ALTER TABLE "SMSAlert" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_businessId_not_null";
ALTER TABLE "SMSAlert" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "SMSLog" VALIDATE CONSTRAINT "SMSLog_businessId_not_null";
ALTER TABLE "SMSLog" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "SMSLog" DROP CONSTRAINT "SMSLog_businessId_not_null";
ALTER TABLE "SMSLog" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. FKs viejas sobre "empresaId".
ALTER TABLE "AnalyticsAggregation" DROP CONSTRAINT "AnalyticsAggregation_empresaId_fkey";
ALTER TABLE "AnalyticsDashboard" DROP CONSTRAINT "AnalyticsDashboard_empresaId_fkey";
ALTER TABLE "AnalyticsEvent" DROP CONSTRAINT "AnalyticsEvent_empresaId_fkey";
ALTER TABLE "EmailCampaign" DROP CONSTRAINT "EmailCampaign_empresaId_fkey";
ALTER TABLE "EmailCampaign" DROP CONSTRAINT "EmailCampaign_empresaId_templateId_fkey";
ALTER TABLE "EmailLog" DROP CONSTRAINT "EmailLog_empresaId_fkey";
ALTER TABLE "EmailLog" DROP CONSTRAINT "EmailLog_empresaId_templateId_fkey";
ALTER TABLE "EmailPreference" DROP CONSTRAINT "EmailPreference_clienteId_empresaId_fkey";
ALTER TABLE "EmailPreference" DROP CONSTRAINT "EmailPreference_empresaId_fkey";
ALTER TABLE "EmailPreference" DROP CONSTRAINT "EmailPreference_empresaId_usuarioId_fkey";
ALTER TABLE "EmailTemplate" DROP CONSTRAINT "EmailTemplate_empresaId_fkey";
ALTER TABLE "Notificacion" DROP CONSTRAINT "Notificacion_empresaId_fkey";
ALTER TABLE "Notificacion" DROP CONSTRAINT "Notificacion_empresaId_pedidoId_fkey";
ALTER TABLE "NotificationDigest" DROP CONSTRAINT "NotificationDigest_empresaId_fkey";
ALTER TABLE "NotificationDigest" DROP CONSTRAINT "NotificationDigest_empresaId_usuarioId_fkey";
ALTER TABLE "NotificationPreference" DROP CONSTRAINT "NotificationPreference_empresaId_fkey";
ALTER TABLE "NotificationPreference" DROP CONSTRAINT "NotificationPreference_empresaId_usuarioId_fkey";
ALTER TABLE "OTPSession" DROP CONSTRAINT "OTPSession_empresaId_phoneNumberId_fkey";
ALTER TABLE "PhoneNumber" DROP CONSTRAINT "PhoneNumber_clienteId_empresaId_fkey";
ALTER TABLE "PhoneNumber" DROP CONSTRAINT "PhoneNumber_empresaId_fkey";
ALTER TABLE "PhoneNumber" DROP CONSTRAINT "PhoneNumber_empresaId_usuarioId_fkey";
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_clienteId_empresaId_fkey";
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_empresaId_fkey";
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_empresaId_phoneNumberId_fkey";
ALTER TABLE "SMSAlert" DROP CONSTRAINT "SMSAlert_empresaId_usuarioId_fkey";
ALTER TABLE "SMSLog" DROP CONSTRAINT "SMSLog_empresaId_phoneNumberId_fkey";

-- 3. Índices no únicos viejos sobre "empresaId".
DROP INDEX "AnalyticsAggregation_empresaId_period_periodStart_idx";
DROP INDEX "AnalyticsDashboard_empresaId_idx";
DROP INDEX "AnalyticsEvent_empresaId_eventType_timestamp_idx";
DROP INDEX "AnalyticsEvent_empresaId_userId_timestamp_idx";
DROP INDEX "EmailCampaign_empresaId_estadio_idx";
DROP INDEX "EmailCampaign_empresaId_iniciadaEn_idx";
DROP INDEX "EmailCampaign_empresaId_programadaPara_idx";
DROP INDEX "EmailLog_empresaId_destinatario_createdAt_idx";
DROP INDEX "EmailLog_empresaId_tipoReferencia_idReferencia_idx";
DROP INDEX "EmailPreference_empresaId_desuscritaEn_idx";
DROP INDEX "EmailPreference_empresaId_suscrito_idx";
DROP INDEX "EmailTemplate_empresaId_tipo_activo_idx";
DROP INDEX "NotificationDigest_empresaId_usuarioId_period_idx";
DROP INDEX "NotificationPreference_empresaId_usuarioId_idx";
DROP INDEX "PhoneNumber_empresaId_idx";
DROP INDEX "SMSAlert_empresaId_idx";

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 4).
CREATE UNIQUE INDEX "AnalyticsAggregation_businessId_period_periodStart_eventTyp_key" ON "AnalyticsAggregation"("businessId", "period", "periodStart", "eventType", "eventName");
CREATE UNIQUE INDEX "EmailPreference_clienteId_businessId_key" ON "EmailPreference"("clienteId", "businessId");
CREATE UNIQUE INDEX "EmailPreference_businessId_email_key" ON "EmailPreference"("businessId", "email");
CREATE UNIQUE INDEX "EmailPreference_businessId_usuarioId_key" ON "EmailPreference"("businessId", "usuarioId");
CREATE UNIQUE INDEX "EmailTemplate_businessId_id_key" ON "EmailTemplate"("businessId", "id");
CREATE UNIQUE INDEX "EmailTemplate_businessId_nombre_versionActual_key" ON "EmailTemplate"("businessId", "nombre", "versionActual");
CREATE UNIQUE INDEX "NotificationPreference_usuarioId_businessId_key" ON "NotificationPreference"("usuarioId", "businessId");
CREATE UNIQUE INDEX "PhoneNumber_businessId_id_key" ON "PhoneNumber"("businessId", "id");
CREATE UNIQUE INDEX "PhoneNumber_businessId_phoneNumber_key" ON "PhoneNumber"("businessId", "phoneNumber");

-- 3. Índices no únicos sobre "businessId".
CREATE INDEX "AnalyticsAggregation_businessId_period_periodStart_idx" ON "AnalyticsAggregation"("businessId", "period", "periodStart");
CREATE INDEX "AnalyticsDashboard_businessId_idx" ON "AnalyticsDashboard"("businessId");
CREATE INDEX "AnalyticsEvent_businessId_eventType_timestamp_idx" ON "AnalyticsEvent"("businessId", "eventType", "timestamp");
CREATE INDEX "AnalyticsEvent_businessId_userId_timestamp_idx" ON "AnalyticsEvent"("businessId", "userId", "timestamp");
CREATE INDEX "EmailCampaign_businessId_estadio_idx" ON "EmailCampaign"("businessId", "estadio");
CREATE INDEX "EmailCampaign_businessId_iniciadaEn_idx" ON "EmailCampaign"("businessId", "iniciadaEn");
CREATE INDEX "EmailCampaign_businessId_programadaPara_idx" ON "EmailCampaign"("businessId", "programadaPara");
CREATE INDEX "EmailLog_businessId_destinatario_createdAt_idx" ON "EmailLog"("businessId", "destinatario", "createdAt");
CREATE INDEX "EmailLog_businessId_tipoReferencia_idReferencia_idx" ON "EmailLog"("businessId", "tipoReferencia", "idReferencia");
CREATE INDEX "EmailPreference_businessId_desuscritaEn_idx" ON "EmailPreference"("businessId", "desuscritaEn");
CREATE INDEX "EmailPreference_businessId_suscrito_idx" ON "EmailPreference"("businessId", "suscrito");
CREATE INDEX "EmailTemplate_businessId_tipo_activo_idx" ON "EmailTemplate"("businessId", "tipo", "activo");
CREATE INDEX "NotificationDigest_businessId_usuarioId_period_idx" ON "NotificationDigest"("businessId", "usuarioId", "period");
CREATE INDEX "NotificationPreference_businessId_usuarioId_idx" ON "NotificationPreference"("businessId", "usuarioId");
CREATE INDEX "PhoneNumber_businessId_idx" ON "PhoneNumber"("businessId");
CREATE INDEX "SMSAlert_businessId_idx" ON "SMSAlert"("businessId");

-- 3. FKs sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "AnalyticsAggregation" ADD CONSTRAINT "AnalyticsAggregation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "AnalyticsDashboard" ADD CONSTRAINT "AnalyticsDashboard_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "EmailCampaign" ADD CONSTRAINT "EmailCampaign_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "EmailCampaign" ADD CONSTRAINT "EmailCampaign_businessId_templateId_fkey" FOREIGN KEY ("businessId", "templateId") REFERENCES "EmailTemplate"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_businessId_templateId_fkey" FOREIGN KEY ("businessId", "templateId") REFERENCES "EmailTemplate"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "EmailPreference" ADD CONSTRAINT "EmailPreference_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "empresaId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "EmailPreference" ADD CONSTRAINT "EmailPreference_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "EmailPreference" ADD CONSTRAINT "EmailPreference_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "EmailTemplate" ADD CONSTRAINT "EmailTemplate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_businessId_pedidoId_fkey" FOREIGN KEY ("businessId", "pedidoId") REFERENCES "Pedido"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "NotificationDigest" ADD CONSTRAINT "NotificationDigest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "NotificationDigest" ADD CONSTRAINT "NotificationDigest_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "OTPSession" ADD CONSTRAINT "OTPSession_businessId_phoneNumberId_fkey" FOREIGN KEY ("businessId", "phoneNumberId") REFERENCES "PhoneNumber"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "empresaId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "PhoneNumber" ADD CONSTRAINT "PhoneNumber_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "empresaId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_businessId_phoneNumberId_fkey" FOREIGN KEY ("businessId", "phoneNumberId") REFERENCES "PhoneNumber"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "SMSAlert" ADD CONSTRAINT "SMSAlert_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "SMSLog" ADD CONSTRAINT "SMSLog_businessId_phoneNumberId_fkey" FOREIGN KEY ("businessId", "phoneNumberId") REFERENCES "PhoneNumber"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
