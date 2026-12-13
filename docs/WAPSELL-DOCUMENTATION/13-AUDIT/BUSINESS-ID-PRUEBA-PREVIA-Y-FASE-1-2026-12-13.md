# Renombre a `businessId`: prueba previa y fase 1, dominio avisos y métricas (2026-12-13)

Plan de referencia: `03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md` §4.4. Decisión del Owner (2026-12-13): el renombre va antes del motor BPMN.

Este documento cierra los puntos que §4.4 dejó **NO VERIFICADO** y describe la fase 1 del primer dominio. Todo lo que sigue sale de leer el código en este commit; lo que no se pudo comprobar está en §5.

## 1. Tokens que llevan `empresaId`

| Token | Dónde se firma | ¿Lleva `empresaId`? |
|---|---|---|
| Sesión de usuario del panel | `apps/api/src/auth/auth.service.ts:176` (payload) y `:186` (firma) | **Sí** |
| Sesión de cliente de tienda | `apps/api/src/auth/auth.customer.service.ts:258` (payload) y `:267` (firma) | **Sí** |
| Ticket MFA | `apps/api/src/auth/mfa/mfa.service.ts:68` | No (`sub`, `typ`) |
| Dispositivo de confianza MFA | `apps/api/src/auth/mfa/mfa.service.ts:90-91` | No (`sub`, `typ`, `fv`) |
| Comprador (cuenta única de tiendas) | `apps/api/src/auth/comprador/comprador.service.ts:332` | No (`sub`, `typ`) |
| Alta con Google | `apps/api/src/auth/signup.service.ts:268-275` | No |
| Estado del login de tienda con Google | `apps/api/src/auth/store-google.service.ts:59-64` | Lleva `businessId` |

El tipo compartido es `JwtPayload` (`apps/api/src/auth/auth.types.ts:35`) y el usuario autenticado `AuthenticatedUser` (`:59`); los lee `apps/api/src/auth/jwt.strategy.ts:42`. La fase 5 cambia solo los dos primeros tokens.

## 2. Consumidores de eventos Kafka y websocket

| Pieza | Qué hace con `empresaId` | ¿Se usa? |
|---|---|---|
| `apps/api/src/kafka/kafka.service.ts:19-29` | Publica `empresaId` en dos tópicos | **No**: ningún módulo fuera de `src/kafka/` importa `KafkaModule` ni `KafkaService` (búsqueda en `apps/api/src`) |
| `apps/wapsell-remix/app/services/kafka.server.ts:57-63` | Lee `parsed.empresaId` y reenvía por websocket | **No**: `startKafkaConsumer` no se llama desde ningún archivo |
| `apps/wapsell-remix/app/services/kafka-producer.server.ts:20-32` | Publica `empresaId` | **No**: ningún archivo lo importa |
| `apps/wapsell-remix/app/services/websocket.server.ts:17-42` | Sala `empresa-${empresaId}` | **No**: `initWebSocket` no se llama desde ningún archivo |
| Socket.IO de la API, `apps/api/src/messaging/messaging.gateway.ts:57-71` | Salas por negocio | Sí, y ya usa `businessId` |

Conclusión: no hay consumidores vivos que esperen `empresaId` en eventos. Los cuatro archivos sin uso se pueden borrar en un PR aparte (no entran en este).

## 3. Tamaño de las tablas (lo corre el Owner)

Solo lectura. Cuenta filas exactas de cada tabla que tiene la columna `empresaId` y su tamaño en disco. El contenedor `wapsell-postgres` es el que usa el deploy (`scripts/deploy-docker.sh:121`).

```bash
docker exec -i wapsell-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
BEGIN READ ONLY;
SELECT c.relname AS tabla,
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1]::text::bigint AS filas,
       pg_size_pretty(pg_total_relation_size(c.oid)) AS tamano
FROM pg_class c
JOIN pg_namespace ns ON ns.oid = c.relnamespace AND ns.nspname = 'public'
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'empresaId' AND NOT a.attisdropped
WHERE c.relkind = 'r'
ORDER BY pg_total_relation_size(c.oid) DESC;
ROLLBACK;
SQL
```

Con el resultado se decide qué tablas necesitan backfill por lotes en la fase 2.

## 4. Fase 1, dominio 1: avisos y métricas (14 tablas)

Tablas: EmailCampaign, EmailLog, EmailPreference, EmailTemplate, Notificacion, NotificationDigest, NotificationPreference, SMSAlert, SMSLog, PhoneNumber, OTPSession, AnalyticsAggregation, AnalyticsDashboard, AnalyticsEvent.

**Por qué este dominio puede ir solo:** las únicas relaciones compuestas que apuntan a tablas del dominio (`EmailTemplate` y `PhoneNumber`) salen de tablas del mismo dominio (`apps/api/prisma/schema.prisma`, modelos EmailCampaign, EmailLog, SMSAlert, SMSLog, OTPSession). Las que salen del dominio hacia Usuario, Cliente, Pedido y Empresa siguen apuntando a `empresaId` del otro lado.

**Qué cambia:**

1. `schema.prisma`: en las 14 tablas, `businessId String @map("empresaId")`; `fields`, `@@unique` e `@@index` usan `businessId`. La columna en la base sigue llamándose `"empresaId"`, así que **no hay migración**.
2. `apps/api/src/prisma/company-scope.extension.ts`: las 14 pasan de `MODELS_WITH_COMPANY_ID` a `MODELS_WITH_BUSINESS_ID`. El filtro automático por negocio sigue igual; solo cambia el nombre del campo que usa.
3. Prueba nueva en `company-scope.extension.spec.ts`: cada modelo está en la lista del campo que realmente tiene. Si un PR futuro renombra el campo y olvida mover el modelo (o al revés), la prueba falla.
4. Servicios de email, notificaciones, SMS y analytics, sus pruebas unitarias y las de integración `p8-2` y `p18-9`: usan `businessId` en las consultas y en las claves compuestas (`businessId_email`, `usuarioId_businessId`, `businessId_phoneNumber`).
5. Las respuestas de esos módulos devuelven `businessId` en lugar de `empresaId`. El front no lee ese campo en ninguna de esas respuestas: los únicos usos de `empresaId` en `apps/wapsell-remix/app` son la sesión (`services/auth.server.ts:82-137`, `types/auth.ts:23`, `context/TenantContext.tsx:4`), `PedidoWapsell` (`utils/pedidos-wapsell.ts:15`), `DevTicket` (`utils/desarrollo.ts:34`) y los dos archivos sin uso de §2.

**Qué no cambia:** los parámetros de ruta `:empresaId` de `notifications.controller.ts` (contrato de URL, fase 5), el JWT, el SQL crudo y las políticas RLS.

## 5. Qué no verifiqué

- **Que `prisma migrate diff` dé vacío con `@map`.** No hay dependencias instaladas en mi entorno. Lo comprueba el CI de este PR en el paso «Migrations match schema.prisma» (`.github/workflows/b4-verification.yml:98-106`), que falla si el schema pide una migración.
- **Que compile y pasen las pruebas.** Mismo motivo: lo dicen `lint.yml` (lint y `tsc`) y las suites B4 de este PR.
- **Que `@ignore` sobre un campo `NOT NULL` deje insertar con el trigger.** Es de la fase 3; se prueba con un PR de ensayo antes de esa fase.
- **El tamaño de las tablas.** Depende de la consulta de §3.
