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
- **Que `@ignore` sobre un campo `NOT NULL` deje insertar con el trigger.** Respondido en §6: no deja (el modelo pierde `create`), así que la fase 3 cambia.
- ~~El tamaño de las tablas.~~ Respondido en §6.

## 6. Fase 2: columna doble sincronizada (PR aparte, en borrador)

**Tamaño de las tablas.** El Owner corrió la consulta de solo lectura de §3 el 2026-12-13. De las 77 tablas con `empresaId`, la más grande es `RolNegocioPermiso` con 664 filas, después `AuditLog` con 374, `RolNegocio` con 32 y `MovimientoStock` con 18; el resto tiene decenas o cero. Las 14 del dominio «avisos y métricas» están vacías.

**Qué cambió en el plan por ese volumen** (D1 §4.4, fila de la fase 2 y riesgos):

| Antes | Ahora | Por qué |
|---|---|---|
| Una migración por dominio | Una sola migración para las 77 tablas | Cada `ALTER` y cada `UPDATE` toca, como mucho, 664 filas |
| Backfill por lotes, fuera de hora pico | Un `UPDATE` por tabla | Ídem |
| `CHECK NOT VALID` + `VALIDATE` + `SET NOT NULL` en la fase 2 | `CHECK NOT VALID` en la fase 2; `VALIDATE` y `SET NOT NULL` en la fase 3 | La regla 4 de §5 pide validar en una migración aparte y la regla 1, una migración por PR. El `CHECK` ya protege toda fila nueva desde la fase 2 |
| `UNIQUE ("businessId", id)` e índices espejo en la fase 2 | En la fase 3 | En la fase 2 Prisma ignora la columna, y un campo ignorado no puede ir en `@@unique`/`@@index`; con este volumen, crearlos en la fase 3 no cuesta nada |
| Medir el costo del trigger antes de la fase 2 | No hace falta | Es una comparación por fila y solo corre cuando la escritura toca una de las dos columnas |

**Qué no cambia por el volumen:** la columna doble sigue haciendo falta. El motivo nunca fue el tamaño sino el orden del deploy: las migraciones corren mientras la imagen vieja sigue atendiendo (`scripts/deploy-docker.sh:76`, `:125`, `:150-157`), y esa imagen escribe `empresaId`.

**Qué hace la migración** (`apps/api/prisma/migrations/20261213030000_business_id_fase_2_columna_doble/migration.sql`):

1. Una función, `wapsell_sincronizar_business_id()`: al insertar, completa la columna que venga vacía con la otra; al actualizar, copia la que cambió; si las dos quedan distintas, rechaza la escritura. Al actualizar, una columna que queda con el mismo valor cuenta como no tocada, porque el trigger no distingue «se asignó su valor actual» de «no se asignó». Por eso `SET "empresaId" = <el actual>, "businessId" = <otro>` mueve la fila al otro negocio en lugar de rechazarse. La API no escribe así: Prisma solo manda una de las dos columnas.
2. En cada una de las 77 tablas: `ADD COLUMN "businessId" TEXT`, el trigger `"<Tabla>_sincronizar_business_id"`, el backfill y, salvo en `RoleTemplate` y `DevTicket` (empresa opcional), `CHECK ("businessId" IS NOT NULL) NOT VALID`.
3. En `schema.prisma`, cada uno de los 77 modelos declara `businessIdColumna String? @map("businessId") @ignore`. El cliente de Prisma no lo ve; existe para que `prisma migrate diff` no pida borrar la columna. El nombre no puede ser `businessId` porque el dominio 1 ya lo usa desde la fase 1 para la columna `"empresaId"`.

**Por qué funciona con lo que ya hay en la base, según el código:**

- RLS no está forzado en ninguna tabla: la migración corre como dueño y ve todas las filas (`apps/api/prisma/migrations/20261125010000_rls_por_negocio/migration.sql:7-9`; no hay `FORCE ROW LEVEL SECURITY` en ninguna migración). La prueba `p18-10` exige que siga así.
- Los permisos de `wapsell_app` y `wapsell_system` son por tabla, así que alcanzan a la columna nueva (`apps/api/prisma/db-roles/grants.sql:7`).
- Las políticas siguen sobre `"empresaId"`. El trigger corre antes que el `WITH CHECK` de RLS, así que una escritura que trae solo `businessId` queda filtrada por la empresa que el trigger copió (lo cubre la prueba nueva).
- El repo ya usa triggers `BEFORE` en migraciones con el mismo formato (`20261126010000_numero_pedido/migration.sql:17-29`).

**Prueba nueva:** `apps/api/test/integration/t12-2-business-id-columna-doble.integration-spec.ts`. Verifica que las 77 tablas tengan la columna y el trigger y ninguna fila distinta; que un insert solo con `empresaId` (la imagen vieja) complete `businessId`, y al revés; que un update de una arrastre la otra y que dos valores distintos se rechacen; y que RLS siga aplicando cuando se escribe solo `businessId`.

**Corrección a la fase 3.** D1 decía que `empresaId` quedaría como campo requerido con `@ignore`. Prisma le quita `create`, `update` y `upsert` a un modelo que tiene un campo requerido ignorado, y lo considera intencional ([prisma/orm#13467](https://github.com/prisma/orm/issues/13467)). Con un campo opcional no pasa. La forma final, al escribir el dominio 1, está en §7.

**Qué no verifiqué en la fase 2:**

- ~~Que `prisma migrate diff` quede vacío con el campo `@ignore`.~~ Verificado en el CI de este PR: «No difference detected» en el paso «Migrations match schema.prisma», con la migración, el `CHECK` y los triggers aplicados.
- Que pasen todas las suites: lo dice el CI de este PR.
- Cuánto tarda la migración en producción. Con este volumen deberían ser segundos, pero toma un lock exclusivo breve en cada una de las 77 tablas mientras la imagen vieja atiende. Si choca con una transacción larga, la migración falla y el deploy se corta antes de cambiar la imagen (`scripts/deploy-docker.sh:150-157`).

**Consulta para después del deploy (solo lectura), para el Owner:**

```sql
BEGIN TRANSACTION READ ONLY;
SELECT k.table_name, x.n
FROM information_schema.columns k
CROSS JOIN LATERAL (
  SELECT (xpath('/row/n/text()', query_to_xml(format(
    'SELECT count(*) AS n FROM %I WHERE "businessId" IS DISTINCT FROM "empresaId"',
    k.table_name), false, true, '')))[1]::text::int AS n
) x
WHERE k.table_schema = 'public' AND k.column_name = 'empresaId' AND x.n > 0;
ROLLBACK;
```

Debe devolver 0 filas.

## 7. Fase 3, dominio 1: avisos y métricas pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 2: la rama sale de la del PR de la fase 2 y lo incluye.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 14 modelos de D1 §4.4, dominio 1):

- `businessId String @map("empresaId")` pasa a `businessId String`: el campo que el código ya usa desde la fase 1 ahora es la columna `"businessId"`.
- `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`: la columna vieja queda declarada, opcional y sin `@ignore`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (9 en total), que corresponde a un índice que ya existe en la base.
- El código de servicios no cambia: ya usaba `businessId` y los nombres compuestos (`businessId_phoneNumber`, `usuarioId_businessId`, `businessId_email`) siguen iguales. El dominio no tiene SQL crudo: ninguno de los archivos con `$queryRaw`/`$executeRaw` de `apps/api/src` nombra estas tablas.

**Qué hace la migración** (`apps/api/prisma/migrations/20261213040000_business_id_fase_3_avisos/migration.sql`, generada desde el estado de las migraciones anteriores):

1. En las 14 tablas: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"` (Postgres no recorre la tabla porque el `CHECK` validado ya lo garantiza) y se borra el `CHECK`; `DROP NOT NULL` en `"empresaId"`.
2. Borra las 26 FKs y los 16 índices no únicos que usan `"empresaId"` y los crea sobre `"businessId"` con los nombres que genera Prisma. Las FKs nuevas van `NOT VALID` (regla 4 de §5): valen para toda fila nueva y se validan en la fase 4. Las que apuntaban a `EmailTemplate` y `PhoneNumber` por `("empresaId", "id")` ahora apuntan por `("businessId", "id")`; las que apuntan a `Usuario`, `Cliente` y `Pedido` siguen yendo a su `"empresaId"`, porque esos dominios todavía no pasaron.
3. Crea los 9 índices únicos sobre `"businessId"` y **deja** los 9 sobre `"empresaId"`.

**Dos correcciones al plan** (D1 §4.4, filas de las fases 3 y 4):

| Antes | Ahora | Por qué |
|---|---|---|
| FKs e índices nuevos en la fase 4 | FKs e índices no únicos en la fase 3, en la misma migración | Al apuntar el campo de Prisma a la columna nueva, las relaciones e índices que Prisma declara pasan a esa columna, y el paso B4 del CI («Migrations match schema.prisma») exige que la base coincida. Las políticas RLS no las declara Prisma, así que siguen en la fase 4 |
| `empresaId String? @ignore` con un `CHECK NOT VALID` | `empresaId String?` común, sin `CHECK` | Prisma tiene que poder declarar los índices únicos viejos, y un campo ignorado no puede ir en `@@unique` (fila de la fase 2). El `CHECK` sobra: el trigger rechaza si `"empresaId"` difiere de `"businessId"`, que ya es `NOT NULL` |

**Por qué quedan los índices únicos viejos.** Entre la migración y el cambio de imagen atiende la imagen de la fase 2 (`scripts/deploy-docker.sh:76`, `:125`, `:150-157`), y si el deploy falla vuelve a esa misma imagen. Su `phoneNumber.upsert` (`apps/api/src/sms-notifications/sms-notifications.service.ts:330`) puede ir a la base como `INSERT … ON CONFLICT ("empresaId", "phoneNumber")`, que falla si ese índice no existe. Es el único `upsert` del dominio; los otros 8 índices quedan por la misma regla y se borran todos en la fase 4.

**Prueba nueva:** `apps/api/test/integration/t12-3-business-id-avisos.integration-spec.ts`. Verifica que en las 14 tablas `"businessId"` sea obligatoria y `"empresaId"` opcional; que ninguna FK ni índice no único use `"empresaId"` y que queden exactamente los 9 únicos; que el `upsert` de la API escriba `"businessId"` y el trigger complete `"empresaId"`; que el `upsert` de la imagen anterior (`ON CONFLICT ("empresaId", "phoneNumber")`) siga funcionando; y que la FK compuesta nueva rechace una campaña con la plantilla de otro negocio. `p18-9` sigue contando 27 FKs compuestas en su módulo, porque cada FK vieja se reemplaza por una nueva.

**Qué no verifiqué:**

- ~~Que `prisma migrate diff` quede vacío, en particular los nombres de índices largos que Prisma recorta (`AnalyticsAggregation_businessId_period_periodStart_eventTyp_key`, calculado con la misma regla que reproduce el nombre viejo) y que no le importe que las FKs estén `NOT VALID`.~~ Verificado en el CI del PR: «No difference detected» en los pasos B4.
- ~~Que compile y pasen todas las suites con el campo `empresaId` nuevo en los tipos de Prisma.~~ Verificado en el CI del PR: el chequeo de tipos, `test (22)`, `b3-tenant-isolation` y las suites de integración (con `t12-3` y `p18-9`) en verde.
- Que la política RLS sobre `"empresaId"` siga rápida sin índice no único en esa columna: las 14 tablas están vacías y la política pasa a `"businessId"` en la fase 4.


## 8. Fase 1, dominio 2: catálogo (12 tablas, PR aparte)

Tablas: Familia, Subfamilia, Tipo, Subtipo, Producto, ProductoFoto, Presentacion, Oferta, OfertaProducto, ImportacionCatalogo, PropuestaCatalogoBase, ReglaFidelizacion.

**Qué cambia:**

1. `apps/api/prisma/schema.prisma`: en las 12 tablas, `businessId String @map("empresaId")`; sus `fields`, `@@unique` e `@@index` usan `businessId`. La columna sigue siendo `"empresaId"`: `prisma migrate diff --from-schema-datamodel` (schema de main) `--to-schema-datamodel` (este schema) da «This is an empty migration».
2. Las relaciones que **entran** al catálogo desde otros dominios conservan su propio campo y apuntan a `businessId` del catálogo, que es la misma columna: `PedidoItem` y `VentaItem` (Producto, Presentacion, Oferta, ReglaFidelizacion), `CompraItem` y `ProductoProveedor` (Producto, Presentacion), `Lote`, `MovimientoStock`, `DevolucionClienteItem` y `DevolucionProveedorItem` (Producto). `CartItem` ya usaba `businessId` de su lado.
3. `apps/api/src/prisma/company-scope.extension.ts`: los 12 modelos pasan a `MODELS_WITH_BUSINESS_ID`.
4. Código que consulta el catálogo con el campo explícito: servicios de catálogo, importación, catálogo base, ofertas, fidelización, carrito, devoluciones, mensajería, explorador y administración de plataforma; `prisma/seed.ts` y `prisma/migrate-categoria-a-jerarquia.ts` (claves compuestas `businessId_nombre` y `businessId_codigoInterno`); pruebas unitarias e integración que arman datos del catálogo.
5. Las respuestas que devuelven filas del catálogo traen `businessId` en lugar de `empresaId`. El front no lee ese campo: los usos de `empresaId` en `apps/wapsell-remix/app` son los mismos de §4, punto 5. `apps/mobile/src/types/index.ts:83` declara `empresaId` en el tipo de producto pero ninguna pantalla lo lee (las pantallas usan `user.empresaId`).

**Qué no cambia:** el SQL crudo (la columna sigue siendo `"empresaId"`), el JWT, las políticas RLS, los parámetros de ruta y los demás dominios.

**Verificado en local** (dependencias instaladas con el sí del Owner del 2026-12-13): `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los mismos 181 errores que ya tenía main en pruebas, ninguno nuevo; las 122 suites unitarias en verde. **No verificado en local:** las suites de integración (necesitan Postgres); las corre el CI de este PR.

Primera corrida del CI: fallaron las pruebas de integración que leían `empresaId` en respuestas del catálogo (`s-v1-04`, `s-v1-10`, `s-v1-store-01`, `s-v1-store-02`) y el spike `p18-3-rls`, cuyo esquema propio copia los nombres de campo de `schema.prisma` para correr la extensión real de alcance por empresa. Se actualizaron esas pruebas a `businessId` y el `Producto` del spike a `businessId @map("empresaId")`, igual que el esquema real; las políticas del spike no cambian porque la columna sigue siendo `"empresaId"`.

## 9. Fase 3, dominio 2: el catálogo pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 1 del catálogo (§8): la rama sale de la de ese PR y lo incluye. Sigue el mismo esquema que §7.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 12 modelos de §8):

- `businessId String @map("empresaId")` pasa a `businessId String`.
- `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (14 en total), que corresponde a un índice que ya existe en la base.
- Las relaciones que entran desde otros dominios ya decían `references: [businessId, id]` desde la fase 1; ahora eso es la columna `"businessId"`.
- El código de servicios no cambia. El SQL crudo que nombra tablas del catálogo con `"empresaId"` sigue funcionando: la columna existe y el trigger la mantiene igual a `"businessId"`.
- Las respuestas que devuelven filas completas del catálogo vuelven a traer `empresaId`, con el mismo valor que `businessId`, porque el campo está declarado otra vez. Se va en la fase 6, cuando se borra la columna. Prisma 5.22 solo puede ocultarlo con la función en vista previa `omitApi`, que no vale la pena activar para esto. El CI lo mostró en `s-v1-10` LH-16, que compara la lista exacta de claves de una regla de fidelización.

**Qué hace la migración** (`apps/api/prisma/migrations/20261213050000_business_id_fase_3_catalogo/migration.sql`, generada desde el estado de las migraciones anteriores):

1. En las 12 tablas: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"`, se borra el `CHECK` y `DROP NOT NULL` en `"empresaId"`.
2. Crea los 14 índices únicos sobre `"businessId"` **antes** de mover las FKs, porque las FKs que apuntan al catálogo los usan como destino; deja los 14 sobre `"empresaId"`.
3. Borra las 29 FKs propias del catálogo y los 5 índices no únicos sobre `"empresaId"` y los crea sobre `"businessId"`, con las FKs `NOT VALID`.
4. Las 18 FKs de otros dominios que apuntan al catálogo (`CartItem`, `CompraItem`, `DevolucionClienteItem`, `DevolucionProveedorItem`, `Lote`, `MovimientoStock`, `PedidoItem`, `ProductoProveedor`, `VentaItem`) se borran y se crean con el **mismo nombre y la misma columna de origen**, apuntando a `("businessId", "id")` de la tabla del catálogo, `NOT VALID`. Su origen pasa a `"businessId"` en la fase 3 de su dominio.

El catálogo tiene filas en producción (conteo del Owner, §3: Producto 13, Familia 5, Subfamilia, Tipo y Subtipo 13, ProductoFoto 7). El `VALIDATE` y los índices nuevos las recorren; con ese volumen no hay bloqueo apreciable. Los `VALIDATE` de las FKs quedan para la fase 4.

**Comprobado en local:** `prisma migrate diff --from-schema-datamodel` (schema de la fase 1) `--to-schema-datamodel` (este schema) da las mismas sentencias que la migración, salvo que Prisma junta los dos cambios de nulidad de cada tabla en un solo `ALTER TABLE` y no escribe ni el `CHECK` ni `NOT VALID`; `prisma validate`; `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los 181 errores de base; las 122 suites unitarias en verde.

**Pruebas:**

- Nueva: `apps/api/test/integration/t12-3-business-id-catalogo.integration-spec.ts`. Verifica la nulidad en las 12 tablas; que ninguna FK ni índice no único del catálogo use `"empresaId"` y que queden exactamente los 14 únicos; que ninguna FK de la base apunte al `"empresaId"` del catálogo; el `upsert` de la API sobre `businessId_nombre` y el de la imagen anterior con `ON CONFLICT ("empresaId", "nombre")`; y que las claves compuestas nuevas rechacen otro negocio dentro del catálogo (`Subfamilia` → `Familia`) y desde otro dominio (`Lote` → `Producto`).
- `p18-6` (claves compuestas del catálogo) ahora exige que cada FK lleve `"businessId"` de los dos lados; `p18-5` (compras e inventario) acepta que la referencia a un producto o presentación vaya a `"businessId"`. `p18-4` ya aceptaba las dos columnas. `t12-2` solo cambia un comentario: una fila sin negocio sigue rechazándose con `23502`, ahora por `"businessId"`.

**No verificado en local:** las suites de integración (necesitan Postgres); las corre el CI del PR.

## 10. Fase 1, dominio 3: personal y permisos (8 tablas, PR aparte)

Tablas: Invitacion, Legajo, DocumentoLegajo, RolNegocio, RolNegocioPermiso, RoleTemplate, UsuarioPermiso, Autorizacion.

**Qué cambia:**

1. `apps/api/prisma/schema.prisma`: en las 7 tablas del negocio, `businessId String @map("empresaId")`; en `RoleTemplate`, que es global y tiene la columna opcional, `businessId String? @map("empresaId")`. Sus `fields`, `@@unique` e `@@index` usan `businessId`. Las relaciones de estas tablas hacia `Usuario` y `Cliente` siguen apuntando a `[empresaId, id]` de esos modelos, que todavía no se migraron. `prisma migrate diff --from-schema-datamodel` (schema de main) `--to-schema-datamodel` (este schema) da «This is an empty migration».
2. `apps/api/src/prisma/company-scope.extension.ts`: los 7 modelos del negocio pasan de `MODELS_WITH_COMPANY_ID` a `MODELS_WITH_BUSINESS_ID`. `RoleTemplate` sigue en `GLOBAL_MODELS`.
3. Código que consulta estas tablas con el campo explícito: invitaciones, legajos, roles del negocio y su diseño desde la plataforma, autorizaciones y revocación de membresías; `prisma/sync-permisos-owner.ts`; pruebas unitarias e integración que arman o leen estas filas.
4. Las respuestas que devuelven filas de estas tablas traen `businessId` en lugar de `empresaId` (por ejemplo `POST /autorizaciones`). El front no lee ese campo: los usos de `empresaId` en `apps/wapsell-remix/app` son los mismos de §4, punto 5, más `utils/desarrollo.ts`, que es de `DevTicket`; `packages/shared-types` no declara tipos para estas tablas.

**Hallazgo:** el compilador no marcó todos los usos. Ocho usos de `empresaId` sobre estas tablas pasaban `tsc` sin error: seis filtros `where` (`invitations.service.ts` ×4, `dossier.controller.ts`, `membership-revocation.service.ts`) y dos `create` de `RoleTemplate` en pruebas (`test/helpers/fixture-factory.ts`, `p16-1-admin`), y un `toHaveBeenCalledWith` de `invitations.cancel-resend.spec.ts` lo confirmó al fallar. Se encontraron recorriendo cada llamada `.<modelo>.<operación>(...)` de las 8 tablas y cada filtro anidado por sus relaciones, y se corrigieron. Lección para los dominios que siguen: no alcanza con dejar `tsc` en la línea de base; hay que hacer ese recorrido.

**Qué no cambia:** el SQL crudo (la columna sigue siendo `"empresaId"`), el JWT, las políticas RLS, los parámetros de ruta y los demás dominios.

**Verificado en local:** `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los mismos 181 errores de main; los scripts de `prisma/` sin errores nuevos; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin errores. **No verificado en local:** las suites de integración (necesitan Postgres); las corre el CI de este PR.

## 11. Fase 3, dominio 3: personal y permisos pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 1 de este dominio (§10): la rama sale de la de ese PR y lo incluye. Sigue el mismo esquema que §9.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 8 modelos de §10):

- En las 7 tablas del negocio, `businessId String @map("empresaId")` pasa a `businessId String`; en `RoleTemplate`, `businessId String? @map("empresaId")` pasa a `businessId String?`, porque es global y la columna sigue siendo opcional.
- `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (6 en total: `Autorizacion` 1, `Legajo` 3, `RolNegocio` 2), que corresponde a un índice que ya existe en la base.
- Las relaciones hacia `Usuario` y `Cliente` siguen apuntando a `[empresaId, id]` de esos modelos hasta su propia fase 3. `ArqueoCaja` y `AuditLog` conservan su campo `empresaId` y apuntan a `[businessId, id]` de `Autorizacion`.
- El código de servicios no cambia. Las respuestas que devuelven filas completas de estas tablas vuelven a traer `empresaId`, con el mismo valor que `businessId`, igual que en §9.

**Qué hace la migración** (`apps/api/prisma/migrations/20261213060000_business_id_fase_3_personal/migration.sql`):

1. En las 7 tablas del negocio: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"`, se borra el `CHECK` y `DROP NOT NULL` en `"empresaId"`. `RoleTemplate` no se toca: sus dos columnas ya son opcionales.
2. Crea los 6 índices únicos sobre `"businessId"` antes de mover las FKs; deja los 6 sobre `"empresaId"`.
3. Borra las 10 FKs propias del dominio y el índice `RolNegocioPermiso_empresaId_idx` y los crea sobre `"businessId"`, con las FKs `NOT VALID`. Las que van a `Usuario` y `Cliente` mantienen su destino `"empresaId"`.
4. Las 2 FKs de otros dominios que apuntan a `Autorizacion` (`ArqueoCaja_empresaId_autorizacionId_fkey` y `AuditLog_empresaId_autorizacionId_fkey`) se crean con el mismo nombre y la misma columna de origen, apuntando a `Autorizacion("businessId", "id")`, `NOT VALID`.

Filas en producción (conteo del Owner del 2026-12-13): RolNegocioPermiso 664, RolNegocio 32, Legajo 3, DocumentoLegajo 2, Invitacion 1; RoleTemplate, Autorizacion y UsuarioPermiso 0. El `VALIDATE` y los índices nuevos las recorren; con ese volumen no hay bloqueo apreciable.

**Comprobado en local:** `prisma migrate diff --from-schema-datamodel` (schema de la fase 1) `--to-schema-datamodel` (este schema) da las mismas sentencias que la migración, con las mismas diferencias que en §9; `prisma validate`; `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los 181 errores de base; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin errores.

**Pruebas:**

- Nueva: `apps/api/test/integration/t12-3-business-id-personal.integration-spec.ts`. Verifica la nulidad en las 7 tablas y en `RoleTemplate`; que ninguna FK ni índice no único del dominio use `"empresaId"` y que queden exactamente los 6 únicos; que ninguna FK de la base apunte al `"empresaId"` del dominio; el `upsert` de la API sobre `businessId_codigo` de `RolNegocio` y el de la imagen anterior con `ON CONFLICT ("empresaId", "codigo")`; y que las claves compuestas nuevas rechacen otro negocio dentro del dominio (`RolNegocioPermiso` → `RolNegocio`) y desde otro dominio (`AuditLog` → `Autorizacion`).
- `p18-7` (claves compuestas de caja y cobros) ahora acepta que la FK de `Autorizacion` lleve `"businessId"` y que `ArqueoCaja` apunte al `"businessId"` de `Autorizacion`. `p18-9` ya aceptaba las dos columnas.

**No verificado en local:** las suites de integración (necesitan Postgres); las corre el CI del PR.

## 12. Fase 1, dominio 4: compras e inventario (11 tablas, PR aparte)

Tablas: Proveedor, ProductoProveedor, Compra, CompraItem, RecepcionCompra, PagoProveedor, DevolucionProveedor, DevolucionProveedorItem, Lote, MovimientoStock, Ubicacion.

**Qué cambia:**

1. `apps/api/prisma/schema.prisma`: en las 11 tablas, `businessId String @map("empresaId")`. Sus `fields`, `@@unique` e `@@index` usan `businessId`. Las relaciones de `Compra`, `RecepcionCompra`, `PagoProveedor`, `DevolucionProveedor` y `MovimientoStock` hacia `Usuario` siguen apuntando a `[empresaId, id]` de `Usuario`, que todavía no se migró. `prisma migrate diff --from-schema-datamodel` (schema de main) `--to-schema-datamodel` (este schema) da «No difference detected».
2. `apps/api/src/prisma/company-scope.extension.ts`: los 11 modelos pasan de `MODELS_WITH_COMPANY_ID` a `MODELS_WITH_BUSINESS_ID`.
3. Código que consulta estas tablas con el campo explícito: compras, proveedores, inventario, el descuento de stock de pedidos (`orders.service.ts`), `prisma/seed.ts`, y las pruebas unitarias e integración que arman, filtran o leen estas filas.
4. Las respuestas que devuelven filas de estas tablas traen `businessId` en lugar de `empresaId` (por ejemplo `GET /proveedores`, `POST /compras`, `POST /inventario/ajustes`). El front no lee ese campo: los usos de `empresaId` en `apps/wapsell-remix/app` son los mismos de §4, punto 5, más `utils/desarrollo.ts` y los de Kafka y websocket de §2, que arman sus propios mensajes y no leen estas filas. `apps/mobile/src/types/index.ts` no declara tipos para estas tablas. `packages/shared-types/src/index.ts:442` declara `empresaId` en `Lote`, pero ningún paquete de `apps/` importa `@otrarondamas/shared-types`.

**Usos que `tsc` no marcaba:** se aplicó la lección de §10 y se recorrió cada llamada `.<modelo>.<operación>(...)` de las 11 tablas en `src/`, `test/` y `prisma/`. Aparecieron 67 usos de `empresaId` que pasaban `tsc` sin error (52 filtros `where`, 11 `select`, 4 `data`, uno de ellos en `prisma/seed.ts`). Tampoco los marcaba en la prueba unitaria `inventory.service.spec.ts`, cuyo `toHaveBeenCalledWith` esperaba `empresaId`, ni en ocho lecturas de `res.body.empresaId` en `s-v1-05-purchases-http` y `s-v1-05-inventory-http`. Además se corrigieron a mano cinco objetos auxiliares de pruebas que arman filas de estas tablas (`b3-lote-producto`, `b3-devolucion-proveedor-item`, `b3-movimientostock-producto`, `b3-tenant-isolation`, `b3-producto-proveedor`). No hay filtros anidados de otras tablas hacia estas que usen `empresaId`, y el esquema propio del spike `p18-3-rls` no incluye ninguna de estas tablas.

**Qué no cambia:** el SQL crudo. `inventory.service.ts:309` (`UPDATE "Lote" ... WHERE "empresaId" = ...`) sigue usando la columna `"empresaId"`, que existe y la mantiene el trigger de la fase 2; pasa a `"businessId"` en la fase 3 de este dominio. Tampoco cambian el JWT, las políticas RLS, los eventos de Kafka (`kafka.service.ts` arma su propio `empresaId`), los parámetros de ruta ni los demás dominios.

**Verificado en local:** `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los mismos 181 errores de main (dos mensajes de `b3-devolucion-proveedor-item` y `b3-tenant-isolation` ahora nombran `businessId` en vez de `empresaId`: son las pruebas que crean una línea sin negocio a propósito); los scripts de `prisma/` sin errores; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin errores. **No verificado en local:** las suites de integración; las corre el CI de este PR.

## 13. Fase 3, dominio 4: compras e inventario pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 1 de este dominio (§12, PR 483, ya en `main`). Sigue el mismo esquema que §11.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 11 modelos de §12):

- `businessId String @map("empresaId")` pasa a `businessId String`, y `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (9 en total: `Compra` 1, `DevolucionProveedor` 1, `Lote` 2, `Proveedor` 2, `RecepcionCompra` 1, `Ubicacion` 2), que corresponde a un índice que ya existe en la base.
- Las relaciones de `Compra`, `RecepcionCompra`, `PagoProveedor`, `DevolucionProveedor` y `MovimientoStock` hacia `Usuario` siguen apuntando a `[empresaId, id]` de `Usuario` hasta la fase 3 de identidad.

**Qué cambia en el código:**

- `apps/api/src/inventory/inventory.service.ts:309`: el `UPDATE "Lote"` en SQL crudo filtra por `"businessId"` en vez de `"empresaId"`. Era el único SQL crudo de `src` sobre estas tablas.
- `apps/api/src/prisma/company-scope.extension.ts`: el comentario del grupo dice que desde la fase 3 el campo es la columna `"businessId"`.

**Qué hace la migración** (`apps/api/prisma/migrations/20261213070000_business_id_fase_3_compras/migration.sql`):

1. En las 11 tablas: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"`, se borra el `CHECK` y `DROP NOT NULL` en `"empresaId"`.
2. Crea los 9 índices únicos sobre `"businessId"` antes de mover las FKs y deja los 9 sobre `"empresaId"`. Además crea `Ubicacion_una_principal_por_businessId`, espejo del índice único parcial `Ubicacion_una_principal_por_negocio` (una sola ubicación principal por negocio, de `20261120010000_ubicacion_principal`), que Prisma no declara. Ese paso lo agregué a mano sobre lo que genera la herramienta.
3. Borra las 34 FKs propias del dominio y las crea sobre `"businessId"`, `NOT VALID`. Las 5 que van a `Usuario` mantienen su destino `"empresaId"`.
4. Ninguna tabla de otro dominio apunta a estas y el dominio no tiene índices no únicos sobre `"empresaId"`.

Filas en producción (conteo del Owner del 2026-12-13): MovimientoStock 18, Lote 10, Ubicacion 4; el resto 0.

**Triggers que siguen escribiendo `"empresaId"`:** `wapsell_lote_ubicacion_principal` (un lote sin ubicación va a la principal) y `wapsell_ubicacion_principal_de_empresa` insertan y buscan por `"empresaId"`. Siguen funcionando porque el trigger de la fase 2 de `Lote` (`Lote_sincronizar_business_id`) corre antes que `Lote_ubicacion_principal` (Postgres los ejecuta en orden alfabético) y completa `"empresaId"`. Lo prueba la nueva t12-3. Hay que pasarlos a `"businessId"` antes de borrar la columna vieja.

**Comprobado en local** (Postgres 16, base nueva): `prisma migrate deploy` aplica todas las migraciones y `prisma migrate diff --from-url --to-schema-datamodel` da «No difference detected»; `prisma validate`; `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los 181 errores de base; los scripts de `prisma/` sin errores; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin errores. Contra esa base corrieron en verde la nueva t12-3, `p18-5`, `p19-7` y la t12-3 del catálogo.

**Pruebas:**

- Nueva: `apps/api/test/integration/t12-3-business-id-compras.integration-spec.ts`. Verifica la nulidad en las 11 tablas; que ninguna FK ni índice no único del dominio use `"empresaId"` y que queden exactamente los 10 únicos (9 más el parcial); que solo las 5 FKs hacia `Usuario` apunten a un `"empresaId"`; el `upsert` de la API sobre `businessId_nombre` de `Proveedor` y el de la imagen anterior con `ON CONFLICT ("empresaId", "nombre")`; que un lote escrito solo con `businessId` quede en la ubicación principal y que no haya dos principales; y que la clave compuesta de `Lote` → `Ubicacion` rechace otro negocio.
- `p18-5` (claves compuestas de compras) espera los nombres nuevos de las FKs (`Lote_businessId_ubicacionId_fkey`, `CompraItem_businessId_presentacionId_fkey`, `ProductoProveedor_businessId_presentacionId_fkey`) y la columna de origen `"businessId"`.
- La t12-3 del catálogo solo cambia un comentario sobre `Lote`.

**No verificado en local:** el resto de las suites de integración; las corre el CI del PR.

## 14. Fase 1, dominio 5: caja (5 tablas, PR aparte)

Tablas: Caja, AperturaCaja, ArqueoCaja, CierreCaja, MovimientoCaja.

**Qué cambia:**

1. `apps/api/prisma/schema.prisma`: en las 5 tablas, `businessId String @map("empresaId")`; en `Caja`, que tiene una caja por negocio, `businessId String @unique @map("empresaId")`. Sus `fields`, `@@unique` e `@@index` usan `businessId`. `prisma migrate diff --from-schema-datamodel` (schema de main) `--to-schema-datamodel` (este schema) da «No difference detected».
2. `apps/api/src/prisma/company-scope.extension.ts`: los 5 modelos pasan de `MODELS_WITH_COMPANY_ID` a `MODELS_WITH_BUSINESS_ID`.
3. Código que consulta estas tablas con el campo explícito: `cash-register.service.ts`, `cash-lock.ts`, `sales.service.ts`, `devoluciones.service.ts` (los movimientos de caja de un reembolso), `platform-admin/create-business.ts` (la caja de un negocio nuevo), `process-intelligence/order-integrity.service.ts`, `prisma/seed.ts` y las pruebas de integración que arman o filtran estas filas.
4. Las respuestas que devuelven filas de estas tablas traen `businessId` en lugar de `empresaId` (por ejemplo `res.body.caja` en `s-v1-13-cash-http`). Ningún archivo de `apps/` fuera de `apps/api` lee `empresaId` de una caja o de sus movimientos.

**Usos que `tsc` no marcaba:** se recorrieron las llamadas `.<modelo>.<operación>(...)` de los 5 modelos en `src/`, `test/` y `prisma/`, las aserciones `toEqual`, `toMatchObject` y `toHaveBeenCalledWith` con `empresaId` cerca de estas tablas, y las lecturas de `res.body`. Aparecieron dos lecturas de `res.body.caja.empresaId` en `s-v1-13-cash-http` y una de `caja.empresaId` en `p9-3-reportes`. No hay pruebas unitarias con mocks de estas tablas.

**Qué no cambia:** el SQL crudo de `cash-lock.ts:20` (`SELECT "id" FROM "Caja" WHERE "empresaId" = ... FOR UPDATE`) sigue sobre `"empresaId"` hasta la fase 3 de este dominio. Tampoco cambian el JWT, las políticas RLS ni los demás dominios. `AplicacionPago` queda en `MODELS_WITH_COMPANY_ID`: es del dominio de cobros.

**Verificado en local:** `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los 181 errores de main (los mensajes que cambian son los mismos que en §12 más uno de `business-migration.spec.ts` que nombra otro modelo); los scripts de `prisma/` sin errores; las 122 suites unitarias (889 pruebas) en verde; prettier sin cambios y eslint sin errores. Contra Postgres 16 con todas las migraciones de main corrieron en verde 15 suites de integración (195 pruebas): `s-v1-13-cash-http`, `p18-7`, `p9-3`, `p3-2`, las dos `s-v1-07`, `p14-1`, `p15-1`, `p17-2`, `p17-3`, las dos `p29`, las dos `p31` y `b3-tenant-isolation`.

## 15. Fase 3, dominio 5: caja pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 1 de este dominio (§14, PR 485, ya en `main` y desplegada). Sigue el mismo esquema que §13.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 5 modelos de §14):

- `businessId String @map("empresaId")` pasa a `businessId String`, y `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`. En `Caja`, `businessId` conserva su `@unique` (una caja por negocio) y `empresaId` lleva otro `@unique`, que corresponde a `Caja_empresaId_key`. Ese `@unique` lo agregué a mano: la herramienta solo arma los gemelos de `@@unique`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (3: `AperturaCaja` 1, `Caja` 1, `CierreCaja` 1), que corresponde a un índice que ya existe en la base.
- Las relaciones hacia `Usuario` siguen apuntando a `[empresaId, id]` de `Usuario` hasta la fase 3 de identidad.

**Qué cambia en el código:**

- `apps/api/src/cash-register/cash-lock.ts:20`: el `SELECT ... FOR UPDATE` en SQL crudo sobre `"Caja"` filtra por `"businessId"`. Era el único SQL crudo de `src` sobre estas tablas.
- `apps/api/src/cash-register/cash-register.service.ts`: el comentario de la clase describía que estas tablas no tenían columna de negocio; ahora dice que llevan `businessId` y que las filtra la extensión.
- `apps/api/src/prisma/company-scope.extension.ts`: el comentario del grupo dice que desde la fase 3 el campo es la columna `"businessId"`.

**Qué hace la migración** (`apps/api/prisma/migrations/20261213080000_business_id_fase_3_caja/migration.sql`):

1. En las 5 tablas: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"`, se borra el `CHECK` y `DROP NOT NULL` en `"empresaId"`.
2. Crea los 4 índices únicos sobre `"businessId"` (`AperturaCaja_businessId_id_key`, `Caja_businessId_id_key`, `Caja_businessId_key`, `CierreCaja_businessId_aperturaCajaId_key`) antes de mover las FKs y deja los 4 sobre `"empresaId"`.
3. Borra las 13 FKs propias del dominio y las crea sobre `"businessId"`, `NOT VALID`. Las 5 que van a `Usuario` mantienen su destino `"empresaId"`; la de `ArqueoCaja` a `Autorizacion` ya apuntaba a `"businessId"` desde la fase 3 de personal y permisos.
4. Ninguna tabla de otro dominio apunta a estas y el dominio no tiene índices no únicos sobre `"empresaId"`. No hay triggers propios del dominio, fuera del de la fase 2.

**No verificado:** cuántas filas tienen estas tablas en producción. La consulta de verificación las cuenta.

**Comprobado en local** (Postgres 16, base con todas las migraciones de `main`): `prisma migrate deploy` aplica la migración y `prisma migrate diff --from-url --to-schema-datamodel` da «No difference detected»; `prisma validate`; `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con los 181 errores de base; las 122 suites unitarias (889 pruebas) en verde; prettier sin cambios. Contra esa base corrieron en verde 16 suites de integración (210 pruebas): la nueva t12-3 de caja, las otras cuatro t12-3, `p18-7`, `s-v1-13-cash-http`, `p9-3`, `p3-2`, las dos `s-v1-07`, `b3-tenant-isolation`, `p14-1`, `p15-1`, `p17-2` y `p17-3`.

**Pruebas:**

- Nueva: `apps/api/test/integration/t12-3-business-id-caja.integration-spec.ts`. Verifica la nulidad en las 5 tablas; que ninguna FK ni índice no único del dominio use `"empresaId"` y que queden exactamente los 4 únicos; que solo las 5 FKs hacia `Usuario` apunten a un `"empresaId"`; que la API escriba `businessId`, el trigger complete `"empresaId"` y no haya dos cajas por negocio; que la imagen anterior pueda hacer `upsert` con `ON CONFLICT ("empresaId")` y bloquear la caja con el `SELECT ... FOR UPDATE` viejo; y que la clave compuesta de `AperturaCaja` → `Caja` rechace otro negocio.
- `p18-7` (claves compuestas de caja y cobros) solo cambia un comentario: su comprobación ya aceptaba `"businessId"` como columna de origen.

**No verificado en local:** el resto de las suites de integración; las corre el CI del PR.

## 16. Fase 1, dominio 6: clientes, pedidos, ventas y pagos (22 tablas, PR aparte)

Tablas: Cliente, Pedido, PedidoItem, CheckoutPedido, Entrega, PosicionRepartidor, PagoRepartidor, ValoracionPedido, Venta, VentaItem, Pago, Payment, PaymentIntent, PaymentWebhook, Refund, Reembolso, ReembolsoPedido, DevolucionCliente, DevolucionClienteItem, Deuda, CuentaCorriente, AplicacionPago.

**Qué cambia:**

1. `apps/api/prisma/schema.prisma`: en las 22 tablas, `businessId String @map("empresaId")`. Sus `fields`, `@@unique` e `@@index` usan `businessId`. Las relaciones hacia `Usuario` siguen apuntando a `[empresaId, id]` de `Usuario`, que todavía no se migró. `prisma migrate diff --from-schema-datamodel` (schema de main) `--to-schema-datamodel` (este schema) da «No difference detected».
2. `apps/api/src/prisma/company-scope.extension.ts`: los 22 modelos pasan de `MODELS_WITH_COMPANY_ID` a `MODELS_WITH_BUSINESS_ID`. En `MODELS_WITH_COMPANY_ID` quedan `Usuario`, `PedidoWapsell`, `UserEmpresa` y `AuditLog` (dominio de identidad). La prueba unitaria `company-scope.extension.spec.ts` que revisa el camino de `empresaId` ahora usa `Usuario` en lugar de `Cliente`.
3. Código que consulta estas tablas con el campo explícito: pedidos, entregas y valoraciones (`src/orders`), ventas, pagos y Mercado Pago (`src/sales`, `src/payments`), reembolsos y devoluciones (`src/refunds`, `src/devoluciones`), clientes y legajos (`src/customers`, `src/dossier`), la tienda y el carrito (`src/store`, `src/cart`), el explorador del comprador (`src/explorer`), mensajería (`src/messaging`), el ingreso de clientes (`src/auth`), métricas, reportes y el panel de plataforma, `src/admin/services/analytics-dashboard.service.ts` (fuera de `tsconfig`), `prisma/seed-e2e-messaging.ts` y las pruebas unitarias y de integración que arman, filtran o leen estas filas.
4. Las respuestas que devuelven filas de estas tablas traen `businessId` en lugar de `empresaId` (por ejemplo `GET /pedidos`, `GET /ventas`, `GET /clientes`, `POST /clientes`, `GET /ventas/:id/pagos`). Las respuestas que arman su propio objeto siguen con la clave `empresaId`: el perfil del cliente (`auth.customer.controller.ts:159`, `auth.customer.service.ts:258` y `:272`) y el detalle de pago (`payment.service.ts:263`). El front no lee `empresaId` de estas filas: los usos de `apps/wapsell-remix/app` son los de §12, punto 4, y `utils/pedidos-wapsell.ts` y `utils/desarrollo.ts` son de `PedidoWapsell` y `DevTicket`, que siguen igual. `apps/mobile/src/types/index.ts:133` y `:160` declaran `empresaId` en `Pedido` y `Venta`, pero ninguna pantalla lo lee de una respuesta; `CheckoutScreen.tsx:51` lo manda en el cuerpo de `POST /pedidos`, una ruta que la API no tiene (`orders.controller.ts` no declara `@Post()` sin subruta). `packages/shared-types` no lo importa ningún paquete de `apps/` (§12).

**Usos que `tsc` no marcaba:** se recorrieron las llamadas `.<modelo>.<operación>(...)` de los 22 modelos en `src/`, `test/` y `prisma/`: 212 usos de `empresaId` dentro de los argumentos. Además:

- `refunds/refund-queue.service.ts:166`, `:200`, `:238`, `:265` y `:309` leían `refund.empresaId` de una fila de `Reembolso` tipada como `any`. Sin el cambio, la cola de reembolsos habría trabajado con negocio `undefined`. Ahora leen `refund.businessId`.
- Pruebas unitarias con `toHaveBeenCalledWith` sobre estas tablas: `metrics.service.spec.ts`, `order-ratings.service.spec.ts`, `refund-queue.service.spec.ts`, `buyer-purchases.service.spec.ts`, `buyer-chats.service.spec.ts`, `messaging.service.spec.ts`, `auth.customer.service.spec.ts` y `dossier.customer.controller.spec.ts`.
- Lecturas de `res.body...empresaId` en `s-v1-03-clientes-http`, `s-v1-06-orders-http` y `s-v1-07-sales-http`, y de `result.empresaId` sin tipo en `s-v1-06-orders-business-context`. Objetos auxiliares de pruebas en `b3-tenant-isolation`, `p30-borrar-cuenta-comprador`, `store-catalog.fixture.ts`, `p11-1-payment`, `p11-2-payment-webhooks`, `p13-1-chat-comercio`, `s-v1-store-03-customer-account`, `s-v1-store-05-conversation-order` y `p18-3-rls-spike`.

- `customers/customers.service.ts:113` (`create`) armaba la fila con `{ ...dto, empresaId: companyId }`: si el que llamaba metía un `empresaId` en el DTO, la clave del final lo pisaba. Con `businessId` esa clave ya no lo pisa, y el `empresaId` metido llegaba a Prisma como campo desconocido (lo mostró `s-v1-03-clientes-business-context`, T8, que llama al controlador sin el `ValidationPipe`). Ahora el servicio descarta `empresaId` y `businessId` del DTO antes de armar la fila. Por HTTP no cambiaba nada: `main.ts:12` usa `ValidationPipe({ whitelist: true })`, que ya los quita.
- Comparaciones de filas con `toMatchObject` en `p11-5-mercadopago-checkout:311` (`Pago`), `s-v1-store-05-conversation-order:238` (`Pedido`), `s-v1-store-01-characterization:749` (`Cliente`) y `s-v1-07-sales-http:472` (respuesta de `GET /ventas/:id`, que devuelve la fila de `Venta`).

- `test/integration/p18-3-rls/schema.prisma`, el mini schema de la prueba técnica de RLS, usa la extensión de alcance real: `Cliente`, `Venta` y `VentaItem` pasan a `businessId String @map("empresaId")`, como ya estaba `Producto`. La columna no cambia, así que las políticas de la prueba tampoco. En local esa suite se omite si faltan `SYSTEM_DATABASE_URL` y `OWNER_DATABASE_URL`; la falla apareció en el CI del PR.

**Qué no cambia:** el SQL crudo sigue sobre la columna `"empresaId"`, que existe y la mantiene el trigger de la fase 2; pasa a `"businessId"` en la fase 3 de este dominio. Son `sales.service.ts:483` (`SELECT ... FROM "Venta" ... FOR UPDATE`), `messaging.service.ts:2407` (`Cliente`) y `platform-admin/platform-insights.service.ts:240-241` (`Venta` y `Pedido`). Tampoco cambian el JWT, las políticas RLS, los eventos de Kafka ni las claves `empresaId` de `AuditLog` que arman los servicios.

**Verificado en local:** `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con 178 errores, todos de main (tres de main desaparecen: dos de `business-migration.spec.ts` y uno de `p9-2-metrics`, que ahora encuentran el campo; los mensajes que cambian nombran `businessId` en vez de `empresaId`, como en §12); los scripts de `prisma/` sin errores; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin errores.

**Integración en local** (PostgreSQL 16 con todas las migraciones de main, `dist` recompilado): de 155 suites, 141 pasaron en la primera corrida, 4 se omiten siempre y 10 fallaron. Seis eran de este cambio y ya están corregidas (las de la lista de arriba, más las lecturas de `s-v1-06-orders-http` y `p25-repartidores`); al volver a correr esas suites y las que se tocaron después, 16 pasan y `p18-3-rls-spike` sigue omitida (`describe.skip` en main). Las otras cuatro (`t12-2`, `p18-10`, `p45-catalogo-base` y `p48-catalogo-base-propuestas`) prueban RLS con los roles `wapsell_app` y `wapsell_system`, que esa base local no tenía: se conecta como superusuario, que se saltea RLS. En una base local nueva, armada como el CI (`roles.sql`, `migrate deploy` como `wapsell_owner` y `grants.sql`), esas cuatro y `p18-3-rls-spike` pasan (5 suites, 39 pruebas).

## 17. Fase 3, dominio 6: clientes, pedidos, ventas y pagos pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 1 de este dominio (§16, PR 510, ya en `main` y desplegada). Sigue el mismo esquema que §9, porque, como el catálogo, hay tablas de otros dominios que apuntan a estas.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 22 modelos de §16):

- `businessId String @map("empresaId")` pasa a `businessId String`, y `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (26: `Cliente` 3; `CheckoutPedido`, `CuentaCorriente`, `DevolucionCliente`, `Pago`, `Pedido`, `ReembolsoPedido`, `ValoracionPedido` y `Venta` 2 cada uno; `Deuda`, `Entrega`, `PagoRepartidor`, `Payment`, `PosicionRepartidor`, `Reembolso` y `VentaItem` 1 cada uno), que corresponde a un índice que ya existe en la base.
- Las relaciones hacia `Usuario` siguen apuntando a `[empresaId, id]` de `Usuario` hasta la fase 3 de identidad.

**Qué cambia en el código:** el SQL crudo de §16 pasa a `"businessId"`: `apps/api/src/sales/sales.service.ts:483` (`SELECT ... FROM "Venta" ... FOR UPDATE`), `apps/api/src/messaging/messaging.service.ts:2407` (`UPDATE "Cliente"`) y `apps/api/src/platform-admin/platform-insights.service.ts:240-241` (`Venta` y `Pedido`). Eran los únicos de `src` sobre estas tablas. `apps/api/src/prisma/company-scope.extension.ts` cambia solo el comentario del grupo. `apps/api/prisma/migrate-categoria-a-jerarquia.ts:191` sigue sobre `"empresaId"`, pero lee `Producto` (catálogo), no estas tablas.

**Qué hace la migración** (`apps/api/prisma/migrations/20261214090000_business_id_fase_3_cobros/migration.sql`):

1. En las 22 tablas: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"`, se borra el `CHECK` y `DROP NOT NULL` en `"empresaId"`.
2. Crea los 26 índices únicos sobre `"businessId"` antes de mover las FKs y deja los 26 sobre `"empresaId"`.
3. Borra las 66 FKs propias del dominio y las crea sobre `"businessId"`, `NOT VALID`. Las 9 que van a `Usuario` mantienen su destino `"empresaId"`.
4. Borra los 17 índices no únicos sobre `"empresaId"` y los crea sobre `"businessId"`.
5. Las 14 FKs de otros dominios que apuntan a `Cliente`, `Pedido` o `Venta` (`AuditLog`, `Cart`, `ConversationParticipant`, `CustomerLabelAssignment`, `EmailPreference`, `Legajo`, `Message`, `MessageReadReceipt`, `MessagingReadPreference`, `Notificacion`, `PhoneNumber`, `PushSubscription`, `Reaction`, `SMSAlert`) conservan su columna de origen y su nombre; su destino pasa a `"businessId"`, `NOT VALID`. Comparé sus acciones con la migración que las creó: todas son `ON DELETE RESTRICT ON UPDATE RESTRICT`.
6. Reemplaza la función `wapsell_numerar_pedido()` de `20261126010000_numero_pedido`. Los triggers `BEFORE` corren en orden alfabético de nombre: `Pedido_numerar` corre antes que `Pedido_sincronizar_business_id`. Con la imagen nueva, que solo escribe `"businessId"`, la función vieja veía `NEW."empresaId"` vacío. Lo probé en una copia local con datos: con la función vieja, el segundo pedido de un negocio falla por `Pedido_empresaId_numero_key` duplicado. La función nueva toma el negocio de `"businessId"` y, si falta (imagen anterior), de `"empresaId"`; la clave del lock no cambia.

Las políticas RLS `negocio` siguen sobre `"empresaId"` hasta la fase 4, como en los otros dominios.

**No verificado:** cuántas filas tienen estas tablas en producción. Según §3 ninguna pasa de unas decenas; la consulta de verificación las cuenta.

**Comprobado en local** (Postgres 16): en una base nueva armada como el CI (`roles.sql`, `prisma migrate deploy` como `wapsell_owner`, `grants.sql`), la migración se aplica y `prisma migrate diff --from-url --to-schema-datamodel` da «No difference detected»; `prisma validate`. En una copia de una base con datos (13 clientes y 2 pedidos con número 1 creados antes de la migración) la migración se aplica, los pedidos nuevos que solo escriben `"businessId"` reciben el número 2 y `"empresaId"` queda igual a `"businessId"` en todas las filas. `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con 178 errores, los mismos de §16; las 122 suites unitarias (889 pruebas) en verde; prettier sin cambios. Contra la base nueva armada como el CI, con `dist` recompilado, corrió la integración completa: 155 suites en verde (2 omitidas, como en main), incluidas las de RLS. La t12-3 nueva falló en esa corrida por un `ORDER BY 1 COLLATE "C"` mal armado en su propia consulta; corregida, pasa sola (7 pruebas).

**Pruebas:**

- Nueva: `apps/api/test/integration/t12-3-business-id-cobros.integration-spec.ts`. Verifica la nulidad en las 22 tablas; que ninguna FK ni índice no único del dominio use `"empresaId"` y que queden exactamente los 26 únicos; que solo las 9 FKs hacia `Usuario` apunten a un `"empresaId"` y ninguna de las que llegan de otros dominios; que la API escriba `businessId`, el trigger complete `"empresaId"` y el `upsert` funcione; que la imagen anterior pueda hacer `upsert` con `ON CONFLICT ("empresaId", "email")`; que los pedidos se numeren 1, 2, 3 dentro de un negocio, los escriba la imagen nueva o la anterior; y que la clave compuesta `Pedido` → `Cliente` rechace otro negocio.
- `p18-4` (claves compuestas de ventas) y `p18-9` (equipo y avisos): los nombres de FK del dominio que listan pasan de `_empresaId_` a `_businessId_`.

## 18. Fase 1, dominio 7: identidad (5 tablas, PR aparte)

Tablas: Usuario, UserEmpresa, AuditLog, PedidoWapsell, DevTicket. Es el último dominio: con este cambio ningún modelo de Prisma tiene un campo `empresaId` obligatorio; los únicos `empresaId` que quedan son las columnas viejas opcionales de los dominios que ya pasaron la fase 3.

**Qué cambia:**

1. `apps/api/prisma/schema.prisma`: en las 5 tablas, `businessId String @map("empresaId")` (en `DevTicket`, `businessId String? @map("empresaId")`, porque el campo ya era opcional). Sus `fields`, `@@unique` e `@@index` usan `businessId`, y todas las relaciones de otros dominios hacia `Usuario` pasan de `references: [empresaId, id]` a `references: [businessId, id]`. La columna no cambia: contra una base local armada como el CI con todas las migraciones de main, `prisma migrate diff --from-url --to-schema-datamodel` da «No difference detected».
2. `apps/api/src/prisma/company-scope.extension.ts`: los 4 modelos que quedaban en `MODELS_WITH_COMPANY_ID` (`Usuario`, `PedidoWapsell`, `UserEmpresa`, `AuditLog`) pasan a `MODELS_WITH_BUSINESS_ID`. `MODELS_WITH_COMPANY_ID` queda vacía; el camino de `empresaId` de la extensión se borra en una fase posterior. `DevTicket` sigue en `GLOBAL_MODELS`. Las pruebas unitarias de `company-scope.extension.spec.ts` que usaban `Usuario` para el camino de `empresaId` ahora lo usan con `businessId`.
3. Código que consulta estas tablas con el campo explícito: ingreso, sesión, MFA y cuenta (`src/auth`), negocios y cambio de negocio (`src/tenants`, `src/business-context`), equipo e invitaciones (`src/membership`, `src/invitations`), legajos (`src/dossier`), auditoría (`src/audit`, `src/auditoria`, `src/process-intelligence`), plataforma y Gestión de Desarrollo (`src/platform-admin`), pedidos a Wapsell (`src/pedidos-wapsell`), y las filas de `AuditLog` que escriben ventas, pedidos, caja, devoluciones, reembolsos y negocio. También los scripts de `prisma/` (`seed.ts`, `seed-multi-tenancy.ts`, `seed-multi-business.ts`, `sync-permisos-owner.ts`, `bootstrap-platform.ts`, `backfill-s-v1-01-user-membership.ts`, `seed-e2e-messaging.ts`) y las pruebas unitarias y de integración que arman, filtran o leen estas filas.
4. APIs internas que eran la forma de una fila de estas tablas cambian su clave a `businessId`: las entradas de `AuditService` (`log`, `logAsync`, `logBatch`, `getLogs`, `countLogs`, `getUserActivitySummary`, `getActionDistribution` y `logSystemAction`) y sus llamadas en `src/refunds/refund-queue.service.ts`; el objeto de `createBusinessWithOwner` (`src/platform-admin/create-business.ts`) y sus usos en `signup.service.ts`, `platform-admin.service.ts` y `prisma/bootstrap-platform.ts`; y `UserForSession` en `src/auth/auth.service.ts`.
5. Las respuestas que devuelven filas de estas tablas traen `businessId` en lugar de `empresaId`: la lista y el detalle de tickets de Gestión de Desarrollo (`development.service.ts`, `list` y `get`) y los pedidos a Wapsell (`pedidos-wapsell.service.ts:52`). El front leía `ticket.empresaId` en `apps/wapsell-remix/app/routes/_platform.$lang.platform-admin.desarrollo_.$id.tsx:296-297`; pasa a `ticket.businessId`, y los tipos `DevTicket` (`app/utils/desarrollo.ts:34`) y `PedidoWapsell` (`app/utils/pedidos-wapsell.ts:15`) cambian igual. La API y la web se despliegan juntas.

**Qué no cambia:** la sesión. El JWT, la respuesta de ingreso (`auth.service.ts`, `issueSession`), `GET /auth/me` (`auth.controller.ts:152`) y `tenants.controller.ts:27` siguen con la clave `empresaId`; ahora toman el valor de `businessId`. Cambian en la fase 5. Agregué a `auth.controller.spec.ts` que `GET /auth/me` siga devolviendo `empresaId`. Tampoco cambian las políticas RLS, que siguen sobre la columna `"empresaId"`, ni el SQL crudo: en `src` no hay SQL crudo sobre estas tablas.

**Usos que `tsc` no marcaba:** Prisma no marca un campo desconocido dentro de un `where` o un `select` anidado cuando infiere el tipo de los argumentos. Se recorrieron las llamadas `.<modelo>.<operación>(...)` de los 5 modelos en `src/`, `test/`, `prisma/` y `scripts/`: 361 usos de `empresaId` dentro de los argumentos. Entre ellos, en `src`: `dossier.controller.ts:119`, `:148`, `:163`, `:199` y `:210`, `membership-revocation.service.ts:59`, `audit-reporting.service.ts:109` y `:274`, `auditoria.service.ts:163`, `messaging.service.ts:1717`, `mfa.service.ts:305`, `business-context.service.ts:160`, `platform-insights.service.ts:360`, `business-roles-design.service.ts:221` y `development.service.ts:91` y `:114`. Sin el cambio, esas consultas habrían fallado al ejecutarse. Además:

- Pruebas unitarias con `toHaveBeenCalledWith` o filas simuladas de estas tablas: `audit.service.spec.ts`, `audit.controller.spec.ts`, `refund-queue.service.spec.ts`, `team-management.service.spec.ts`, `membership-revocation.service.spec.ts`, `dossier.service.spec.ts`, `auth.controller.spec.ts` y `design-load-draft.spec.ts`.
- Comparaciones de filas con `toEqual` o `toMatchObject` en `b3-tenant-isolation`, `b3-iso-006`, `tenant-isolation`, `p14-1-plataforma`, `s-v1-02-team-invitations`, `s-v1-07-sales-business-context` (`AuditLog`) y `p33-gestion-desarrollo` (respuesta de `POST` de un ticket).

**Verificado en local:** `prisma validate`; `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con 176 errores, todos de main (los mensajes que cambian nombran `businessId` en vez de `empresaId`); las 122 suites unitarias (889 pruebas) en verde; prettier sin cambios en lo tocado y eslint sin errores.

**Integración en local** (Postgres 16, base nueva armada como el CI con todas las migraciones de main, `dist` recompilado): de 157 suites, 149 pasaron en la primera corrida, 2 se omiten como en main y 6 fallaron. Cinco eran comparaciones de la lista de arriba; la sexta (`fixture-factory`) chocó con un prefijo repetido que la prueba arma al azar. Corregidas, esas 6 y las 2 que se tocaron después pasan (8 suites, 136 pruebas).

**Siguiente:** la fase 3 de identidad. Además de las 5 tablas, mueve el destino de todas las FKs que llegan a `Usuario` desde otros dominios (las que las fases 3 anteriores dejaron sobre `"empresaId"`, por ejemplo las 9 de §17) a `"businessId"`.

## 19. Fase 3, dominio 7: identidad pasa a la columna `"businessId"` (PR aparte, en borrador)

Va después de la fase 1 de este dominio (§18, PR 514, ya en `main` y desplegada). Es la última fase 3: después de esta migración ninguna FK de la base usa una columna `"empresaId"`.

**Qué cambia en Prisma** (`apps/api/prisma/schema.prisma`, los 5 modelos de §18):

- `businessId String @map("empresaId")` pasa a `businessId String` (en `DevTicket`, `businessId String?`), y `businessIdColumna String? @map("businessId") @ignore` pasa a `empresaId String?`.
- Cada `@@unique` sobre `businessId` tiene un gemelo sobre `empresaId` (3: `Usuario` `[empresaId, id]`, `UserEmpresa` `[usuarioId, empresaId]` y `PedidoWapsell` `[empresaId, id]`), que corresponde a un índice que ya existe en la base.

**Qué cambia en el código:** solo el comentario del grupo en `apps/api/src/prisma/company-scope.extension.ts`. En `src` no hay SQL crudo sobre estas tablas (§18).

**Qué hace la migración** (`apps/api/prisma/migrations/20261214100000_business_id_fase_3_identidad/migration.sql`):

1. En `Usuario`, `UserEmpresa`, `AuditLog` y `PedidoWapsell`: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `"businessId"`, se borra el `CHECK` y `DROP NOT NULL` en `"empresaId"`. `DevTicket` no: su negocio es opcional (tickets internos) y la fase 2 no le puso `CHECK`.
2. Crea los 3 índices únicos sobre `"businessId"` antes de mover las FKs y deja los 3 sobre `"empresaId"`.
3. Borra las 8 FKs propias del dominio y las crea sobre `"businessId"`, `NOT VALID`.
4. Borra el índice `UserEmpresa_empresaId_idx` y lo crea sobre `"businessId"`.
5. Las 28 FKs de otros dominios que apuntan a `Usuario` (caja, compras e inventario, personal y permisos, clientes, pedidos, ventas y pagos, y avisos) ya salían de `"businessId"` desde la fase 3 de su dominio; conservan su nombre y su destino pasa de `Usuario("empresaId", "id")` a `Usuario("businessId", "id")`, `NOT VALID`, con las acciones de su migración original.

Sin cambios hasta fases posteriores: las políticas RLS `negocio` de `Usuario` y `UserEmpresa` siguen sobre `"empresaId"` (fase 4); el `CHECK` `DevTicket_interno_check` (`20261208010000_gestion_desarrollo_tickets/migration.sql:121`) y la función `wapsell_proteger_cuentas_internas()` (`20261118060000_negocio_interno/migration.sql:29-35`) leen `"empresaId"`, que el trigger mantiene igual a `"businessId"`, y se pasan antes de borrar la columna (fase 6).

**Filas en producción** (conteo del Owner del 2026-12-13, §3): `AuditLog` 374; las otras 4 tablas, decenas o menos.

**Comprobado en local** (Postgres 16): en la base armada como el CI, `prisma migrate deploy` aplica la migración y `prisma migrate diff --from-url --to-schema-datamodel` da «No difference detected»; `prisma validate`. Después, ninguna FK ni índice no único de toda la base usa `"empresaId"`. En una copia de una base con datos (5 usuarios y 2 membresías) la migración se aplica en una transacción y la consulta de verificación da lo esperado. `tsc -p tsconfig.build.json` sin errores; `tsc -p tsconfig.json` con 175 errores, todos de main; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin cambios ni errores en lo tocado. Contra la base armada como el CI, con `dist` recompilado, corrió la integración completa: 156 suites en verde (1282 pruebas) y 2 omitidas, como en main, incluidas las de RLS y las 7 `t12-3`.

**Pruebas:**

- Nueva: `apps/api/test/integration/t12-3-business-id-identidad.integration-spec.ts`. Verifica la nulidad en las 5 tablas; que ninguna FK ni índice no único del dominio use `"empresaId"` y que queden exactamente los 3 únicos; que ninguna FK de la base use `"empresaId"` de ningún lado; que la API escriba `businessId`, el trigger complete `"empresaId"` y el `upsert` de `UserEmpresa` sobre `usuarioId_businessId` funcione; que la imagen anterior pueda hacer `upsert` con `ON CONFLICT ("usuarioId", "empresaId")`; y que la clave compuesta `UserEmpresa` → `Usuario` rechace un usuario de otro negocio.
- `t12-3` de caja, compras e inventario y cobros: la prueba que listaba las FKs hacia `Usuario` sobre `"empresaId"` ahora espera ninguna.

**Siguiente:** la fase 4 (validar las FKs `NOT VALID`, borrar los índices únicos viejos y pasar las políticas RLS a `"businessId"`).

## 20. Fase 4a: la seguridad por negocio (RLS) pasa a leer `"businessId"` (PR aparte, en borrador)

La fase 4 de D1 §4.4 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:143`) se divide en tres PRs, una migración cada uno (regla 1 de §5): **4a** políticas RLS, **4b** `VALIDATE` de las FKs `NOT VALID`, **4c** borrado de los índices únicos sobre `"empresaId"`. La fila de la tabla pide hacerlo «por dominio»; ese orden servía para que las FKs entre dominios cambiaran de columna destino, y eso quedó resuelto en la fase 3 de identidad (§19): ninguna FK de la base usa `"empresaId"`.

**Inventario antes de la migración** (base armada como el CI, con todas las fases 3 aplicadas): 79 políticas leen `"empresaId"`, en 76 tablas. 76 son la política `negocio` (`FOR ALL`, `USING` y `WITH CHECK` iguales); `RoleTemplate` tiene 4, una por comando, y su lectura deja pasar las plantillas globales con negocio vacío (`20261125010000_rls_por_negocio/migration.sql:259-262`). `DevTicket` es la única tabla con columna de negocio cuya política no la usa (deny-all para la API, `20261208010000_gestion_desarrollo_tickets`).

**Qué hace la migración** (`apps/api/prisma/migrations/20261215010000_business_id_fase_4a_rls/migration.sql`): borra y crea cada una de las 79 políticas con el mismo nombre, comando, roles y forma, cambiando solo la columna. Corre en la transacción de la migración.

**Por qué no rompe la imagen anterior:** la imagen de la fase 3 escribe `"businessId"`. Lo que todavía escribe solo `"empresaId"` en SQL (por ejemplo `wapsell_ubicacion_principal_de_empresa()`) pasa por el trigger `BEFORE` de la fase 2, que completa `"businessId"`; Postgres evalúa el `WITH CHECK` después de los triggers `BEFORE`. En el código de `apps/api/src` no hay `ON CONFLICT` ni claves compuestas sobre `"empresaId"`.

**Chequeo previo de la fase 4b** (regla 3 de §5): el Owner corrió en producción, el 2026-12-15, la consulta de filas huérfanas de las FKs `NOT VALID`: 196 claves sin validar y ninguna fila huérfana.

**Comprobado en local** (Postgres 16): `prisma migrate deploy` aplica la migración y `prisma migrate diff --from-url --to-schema-datamodel` da «No difference detected». Después, 0 políticas leen `"empresaId"` y 102 de las 107 leen `"businessId"`. `tsc -p tsconfig.build.json` sin errores; las 122 suites unitarias (889 pruebas) en verde; prettier y eslint sin errores en lo tocado. Con `dist` recompilado, la integración completa: 157 suites en verde (1285 pruebas) y 2 omitidas, incluidas `p18-10-rls-por-negocio`, `b3-tenant-isolation`, `tenant-isolation`, `p18-3-rls-spike` y `p18-1-roles-base-de-datos`.

**Prueba nueva:** `apps/api/test/integration/t12-4a-business-id-rls.integration-spec.ts`. Verifica que ninguna política lea `"empresaId"`; que toda tabla con `"businessId"` tenga RLS y una política sobre esa columna, salvo `DevTicket`; y que una escritura que nombra solo `"empresaId"` pase para el propio negocio y se rechace para otro, también al mover una fila con `"businessId"`.

**Vuelta atrás:** la misma lista de políticas con `"businessId"` reemplazado por `"empresaId"`.

**Siguiente:** 4b, `VALIDATE` de las 196 FKs.

## 21. Fases 4b y 4c: claves validadas e índices viejos (PRs 517 y 518)

**4b** (`apps/api/prisma/migrations/20261215020000_business_id_fase_4b_validar_claves/migration.sql`): `VALIDATE CONSTRAINT` de las 196 FKs que la fase 3 dejó `NOT VALID` (186 de las tablas renombradas y 10 de tablas que nacieron con `businessId` y apuntan a `Cliente`, `Producto` o `Presentacion`). El chequeo previo en producción dio 0 filas huérfanas (§20). Prueba: `t12-4b-business-id-validar-claves.integration-spec.ts`.

**4c** (`apps/api/prisma/migrations/20261215030000_business_id_fase_4c_indices_viejos/migration.sql`, PR 518): borra los 72 índices únicos sobre `"empresaId"`, 71 declarados en Prisma y el parcial `Ubicacion_una_principal_por_negocio` (`20261120010000_ubicacion_principal/migration.sql:26`); cada uno tiene su gemelo exacto sobre `"businessId"`. En `schema.prisma` se quitan las 70 declaraciones `@@unique` con `empresaId` y el `@unique` de `Caja.empresaId`. Las 7 pruebas `t12-3-*` pasan a exigir 0 índices sobre `"empresaId"`.

## 22. Fase 5a: la sesión nombra el negocio como `businessId` (PR aparte, en borrador)

D1 §4.4, fila 5 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:144`). La fase 5 se divide en tres PRs: **5a** API (este), **5b** la web lee `businessId`, **5c** el token deja de llevar `empresaId`, después de que pase el plazo del token y haya una versión estable con 5b.

**Qué cambia:**
- El token de la sesión del equipo (`apps/api/src/auth/auth.service.ts`, `issueSession`) y el del cliente (`auth.customer.service.ts`) llevan `businessId` y `empresaId` con el mismo valor. Lo mismo las respuestas de login, `GET /auth/me` y `GET /auth/cliente/me`.
- `AuthenticatedUser` (`auth/auth.types.ts`), lo que Nest pone en `request.user`, pasa de `empresaId` a `businessId`. `jwt.strategy.ts` lo lee de `businessId` y, en un token emitido antes de esta fase, de `empresaId`.
- Quienes leían `user.empresaId` pasan a `user.businessId`: `permissions.guard.ts` (dos lecturas), `tenants.controller.ts` (`current` de `GET /tenants/my-empresas`), `messaging.service.ts` (dos sesiones armadas en código) y, en módulos que `app.module.ts` no importa, `analytics.controller.ts` y `sms-notifications.service.ts`.

**Por qué no rompe la imagen anterior:** la web sigue leyendo `empresaId`, que sigue en el token y en las respuestas. Un token emitido por la imagen anterior abre sesión hasta vencer.

**Fuera de este PR:** la ruta `POST /auth/switch-empresa/:empresaId` no tiene quién la llame en `apps/wapsell-remix/app` (búsqueda vacía); se renombra en 5c. Los nombres internos `empresaId` de variables y parámetros en `apps/api/src` y los mensajes de Kafka (`kafka/kafka.service.ts:19-29`) también van en un PR aparte antes de la fase 6.

**Comprobado en local** (Postgres 16): `tsc -p tsconfig.build.json` sin errores; `tsc` completo con los mismos 175 errores de antes; 122 suites unitarias (891 pruebas) en verde; prettier sin cambios y eslint sin errores en lo tocado. Integración con `dist` recompilado: todas en verde salvo las 7 `t12-3-*`, que fallan solo porque la base local ya tiene la fase 4c (PR 518) y esta rama no.

**Prueba nueva:** `apps/api/test/integration/t12-5a-business-id-sesion.integration-spec.ts`. El login devuelve `businessId` y `empresaId` iguales en la respuesta, en `usuario` y en el token, y `GET /auth/me` también; un token firmado solo con `empresaId` sigue abriendo `/auth/me` y `/tenants/my-empresas`. `s-v1-store-01` (STORE-08a) cambia a propósito: el token del cliente ahora lleva `businessId`.

**Vuelta atrás:** revertir el PR. No toca la base.

## 23. Fases 5b y 5c: la web lee `businessId` y el contrato deja `empresaId` (PR 520 y PR aparte, en borrador)

**5b** (PR 520, en producción desde el deploy de PR 522, 2026-12-15 04:13 UTC): la web (`apps/wapsell-remix`) lee `businessId` del login, de `/auth/me` y de los mensajes de Kafka, y cae a `empresaId` solo si la respuesta viene de una API anterior a 5a.

**5c** (este PR): la API deja de emitir `empresaId` y la web deja de leerlo.
- El token del equipo y el del cliente llevan solo `businessId` (`auth/auth.service.ts`, `issueSession`; `auth/auth.customer.service.ts`). Lo mismo las respuestas de login, `GET /auth/me` y `GET /auth/cliente/me`. `JwtPayload` (`auth/auth.types.ts`) tiene un solo campo `businessId`, y `jwt.strategy.ts` ya no lee `empresaId`.
- `POST /auth/switch-empresa/:empresaId` pasa a `POST /auth/switch-business/:businessId` (`auth/auth.controller.ts`). La web no la llama.
- Kafka publica `businessId` (`kafka/kafka.service.ts`, `publishInventoryUpdated` y `publishNotification`).
- Las rutas de notificaciones renombran el parámetro `:empresaId` a `:businessId` (misma forma de URL) y `?empresaId=` a `?businessId=`; ninguna la llama la web.
- `company-scope.extension.ts` pierde el camino `empresaId` (la lista de modelos con esa columna estaba vacía desde la fase 3).
- En `apps/api/src` los nombres internos `empresaId` de variables, parámetros y campos pasan a `businessId`. La salida JSON del comando `process-check` cambia de clave; los encabezados CSV `empresa_id` quedan igual.
- La web saca los respaldos `?? empresaId` de `auth.server.ts`, `kafka.server.ts` y `auth.google.callback.tsx`. `packages/shared-types` renombra sus campos (no lo importa nadie).

**Qué queda con `empresaId` hasta la fase 6:** la columna, el trigger que la llena, las 77 líneas `empresaId String?` de `schema.prisma`, el filtro que la descarta en `customers/customers.service.ts` (`create`) y las pruebas `t12-*` que comprueban el trigger por SQL.

**Cuándo se puede mergear:** después de 2026-12-15 12:13 UTC (09:13 ART). El token dura 8 h (`auth/auth-jwt.module.ts:14`) y 5a entró en producción a las 04:13 UTC; un token emitido antes de 5a lleva solo `empresaId` y con 5c dejaría de servir.

**Prueba:** `t12-5a-business-id-sesion` pasa a `t12-5c-business-id-contrato.integration-spec.ts`: el login, el token y `/auth/me` llevan `businessId` y no `empresaId`; `switch-business` responde 200 y `switch-empresa` 404. `jwt.strategy.spec.ts` comprueba que un token con solo `empresaId` ya no da negocio.

**Vuelta atrás:** revertir el PR. No toca la base.

## 24. Fase 6a: Prisma deja de leer y escribir `"empresaId"` (PR aparte, en borrador)

D1 §4.4, fila 6 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:145`). La fase 6 se divide en dos PRs: **6a** (este) marca la columna vieja como `@ignore` en Prisma, sin migración; **6b** borra el trigger y la columna. La división hace falta porque Prisma lee todas las columnas declaradas en cada consulta: si 6b borrara la columna con una imagen que todavía la declara, esa imagen fallaría en cada lectura, y el rollback de 6b tiene que poder volver a una imagen que funcione sin la columna.

**Qué cambia:** las 77 líneas `empresaId String?` de `apps/api/prisma/schema.prisma` llevan `@ignore`. Prisma no la incluye en el cliente, ni en las lecturas ni en las escrituras; el trigger de la fase 2 la sigue completando desde `"businessId"`. `prisma migrate diff` contra una base con todas las migraciones da vacío. Las respuestas que devolvían filas enteras de Prisma dejan de traer `empresaId` (la web no lo lee desde 5b y 5c; `s-v1-10-loyalty-http` LH-16 cambia a propósito).

**Comprobado en local:** `tsc -p tsconfig.build.json` sin errores; `tsc` completo con 1 error más que main, en `test/migrations/business-migration.spec.ts`, que ya no compilaba (usa `prisma.business`, que no existe) y no corre en ninguna suite; 124 suites unitarias en verde; integración en verde.

**Vuelta atrás:** revertir el PR. No toca la base.

## 25. Fase 6b: se borran la columna `"empresaId"` y su trigger (PR aparte, en borrador; **espera el sí del Owner y un backup del día**)

D1 §4.4, fila 6 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md:145`). Clase C: **irreversible sin datos**.

**Migración** `apps/api/prisma/migrations/20261215130000_business_id_fase_6b_borrar_empresaid/migration.sql`, en una transacción:
1. Las cuatro funciones de trigger que todavía nombraban `"empresaId"` pasan a `"businessId"`: `wapsell_proteger_cuentas_internas` (`20261118060000_negocio_interno/migration.sql:29`), `wapsell_ubicacion_principal_de_empresa` y `wapsell_lote_ubicacion_principal` (`20261120010000_ubicacion_principal/migration.sql:53` y `:67`) y `wapsell_numerar_pedido` (`20261214090000_business_id_fase_3_cobros/migration.sql:390`, que caía a `"empresaId"` para la imagen anterior).
2. `DevTicket_interno_check` (`20261208010000_gestion_desarrollo_tickets/migration.sql:121`) pasa a `"businessId"`, con el mismo nombre y la misma regla.
3. En las 77 tablas: `DROP TRIGGER "<Tabla>_sincronizar_business_id"` y `DROP COLUMN "empresaId"`.
4. `DROP FUNCTION wapsell_sincronizar_business_id()`.

Relevado en la base local con todas las migraciones hasta main (fases 4a, 4b, 4c y caja): sobre `"empresaId"` no quedaba ninguna FK, índice, política ni vista; el único constraint era el `CHECK` del punto 2, y las únicas funciones que la nombraban eran las cinco de arriba. Ningún índice ni constraint tiene `empresaId` en el nombre, así que no hay nada que renombrar.

**Código:** `schema.prisma` pierde las 77 líneas `empresaId String? @ignore`. `migrate-categoria-a-jerarquia.ts` (script viejo, no corre en el deploy) filtra por `"businessId"`. `customers.service.ts` sigue descartando `empresaId` del DTO, como nombre viejo. Las pruebas `t12-3-*` y `t12-4a` dejan de escribir solo `"empresaId"` y de comparar las dos columnas; `t12-2-business-id-columna-doble` se borra (probaba el trigger que se va) y entra `t12-6b-business-id-sin-empresaid`.

**Orden de deploy:** primero 6a en producción (la imagen de rollback de 6b tiene que ser una que no lea la columna); después 6b, con el sí explícito del Owner y un backup restaurable verificado del mismo día. `deploy-docker.sh:117-123` hace además un `pg_dump` y lo lista antes de aplicar cualquier migración pendiente.

**Comprobado en local:** la migración corre sobre una copia de la base con todos los datos de prueba (`pg_dump` de la base de integración), como `wapsell_owner`, y deja 0 columnas `empresaId`, 0 triggers de sincronización, 0 funciones que la nombren y el `CHECK` sobre `businessId`. Con `prisma migrate deploy` sobre una copia de la base con todas las migraciones de `main` del 2026-12-15 (incluidas las de caja `20261215050000` y `20261215060000`), `prisma migrate diff` contra este `schema.prisma` da "No difference detected"; build sin errores, unit 903 pasadas e integración 159 suites (1285 pruebas) pasadas sobre esa base.

La migración se llama `20261215130000_…` para quedar después de las dos de caja que ya están en producción.

**Vuelta atrás:** restaurar el backup. Volver a la imagen de 6a no alcanza para recuperar los datos de la columna, pero esa imagen funciona sin ella.
