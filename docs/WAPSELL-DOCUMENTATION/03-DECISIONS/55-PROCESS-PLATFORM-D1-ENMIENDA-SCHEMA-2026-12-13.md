# D1 — Enmienda al plan del 2026-12-05: cambios de schema para la Process Platform y la corrección de procesos

**Fecha:** 2026-12-13
**Estado:** PROPUESTA — pendiente de aprobación del Owner. No autoriza migraciones, código ni despliegues hasta que el Owner la apruebe.
**Baseline leído:** `fmonfasani/otrarondamas` `main` `669ee89c` (2026-12-12 19:56 -03).
**Documento que enmienda:** `PLAN-ANDROID-ERP-MODERNIZATION` v0.2 (APROBADO 2026-12-05), archivo `docs/PLAN-ANDROID-ERP-MODERNIZATION-v0.1.md` del repositorio archivado `fmonfasani/wapsell` (`54e1773`).
**Origen del pedido:** el Owner pidió (2026-12-12) tener el motor BPMN para corregir los procesos existentes del ERP, y que la enmienda permita **tablas nuevas y cambios en las tablas que ya existen**.

> Convención de evidencia: `ruta:línea` sobre el baseline de `otrarondamas`, salvo que se indique `wapsell:`. Lo que no se pudo comprobar dice **NO VERIFICADO**. Los defectos marcados **(deducido)** salen de leer el código; no se ejecutaron.

---

## 1. Qué dice hoy el plan

| Punto del plan | Texto | Ubicación |
|---|---|---|
| §4.4 Backend y datos | «No modificar schema ni ejecutar migraciones de base de datos durante la modernización inicial.» | `wapsell:docs/PLAN-ANDROID-ERP-MODERNIZATION-v0.1.md:78` |
| §7 Exclusiones | «Cambios de schema Prisma y migraciones productivas.» | ídem `:185` |
| §7 Exclusiones | «Nuevas funcionalidades de negocio no necesarias para la modernización.» | ídem `:187` |
| §10 Aprobación | «preservación de backend, contratos y schema» | ídem `:219` |
| §11.4 | «Backend y datos: preservar contratos y schema durante la modernización inicial.» | ídem `:228` |
| Alcance | Rama objetivo `migration/full-otrarondamas` | ídem `:6` |

La dirección BPMN (`WAPSELL-UPGRADE-ERP-BPMN-001`, estado PROPOSED) repite la restricción: «does not authorize Prisma schema changes, database migrations, data backfills…» (`wapsell:apps/wapsell-remix/UPGRADE-ERP-BPMN-DATA-INTEGRATION.md:11`) y deja el modelo físico y los datos del runtime BPMN como «separate approved implementation gate» (ídem `:156-157`).

## 2. Qué pasó desde entonces (evidencia)

### 2.1 El trabajo se movió a `otrarondamas`, donde el plan no existe

- **D3 resuelta el 2026-12-08:** la Process Platform se construye en `otrarondamas` (`docs/WAPSELL-DOCUMENTATION/13-AUDIT/PROCESS-PLATFORM-FASE-0-AUDITORIA-2026-12-07.md:584`).
- El plan del 5/12 **no está** en `otrarondamas`: la única mención es la auditoría (`grep -rl PLAN-ANDROID-ERP-MODERNIZATION` en el baseline).

### 2.2 El schema ya cambió, incluidas tablas existentes

Desde el 2026-12-08 entraron **20 migraciones** a `otrarondamas/main` (de 46 a 66 directorios en `apps/api/prisma/migrations`). Varias **modifican tablas que ya existían**:

| Migración | Cambio sobre tablas existentes |
|---|---|
| `20261210030000_pedido_observaciones_estados` | `Pedido` + `motivoModificacion` + `observaciones` con `CHECK`; `CheckoutPedido` + `observaciones`; `EstadoPedido` + `RECHAZADO` y `REQUIERE_MODIFICACION` |
| `20261211010000_importacion_fotos` | `ProductoFoto` + 3 columnas |
| `20261211120000_foto_perfil` | `User` y `Comprador` + 3 columnas cada uno |
| `20261211120000_presentaciones_f1a` | `CartItem`, `PedidoItem`, `VentaItem`, `CompraItem`: FK a `Presentacion` y `CHECK factor > 0` |
| `20261211150000_carrito_por_presentacion` | `DROP INDEX "CartItem_cartId_productoId_key"` |
| `20261211180000_cliente_confirmar_email` | `Cliente` + 3 columnas y un `UPDATE "Cliente"` (backfill) |
| `20261211200000_catalogo_base_e2` | `ALTER TABLE "Producto"` |
| `20261212120000_proveedor_catalogo_f2b1` | `ProductoProveedor`: FK a `Presentacion` y `CHECK` de cantidades |

El resto son tablas nuevas: Gestión de Desarrollo (`DevTicket`, `DevProceso`, `DevProcesoVersion`…), `ScheduledMessage`, `Poll*`, `ValoracionPedido`, `ImportacionCatalogo`, `CatalogoBase*` y `PropuestaCatalogoBase`.

### 2.3 Esos cambios ya se despliegan

- El gate de auditoría de dependencias que bloqueaba los deploys (D4) hoy audita solo producción: `npm audit --omit=dev --audit-level=moderate` (`.github/workflows/deploy.yml:175`).
- Últimos deploys «Deploy to Hetzner»: `669ee89c` **success** (2026-12-12 23:02 UTC) y `25061ed5` **success** (21:08 UTC), según `gh api …/workflows/deploy.yml/runs`.
- El deploy aplica las migraciones con `prisma migrate deploy` (`scripts/deploy-docker.sh:76`, `:125`) y antes hace `pg_dump` si hay migraciones pendientes (`:121`).
- **NO VERIFICADO:** qué migraciones figuran aplicadas en `_prisma_migrations` de producción. Hace falta la consulta de solo lectura de §7.

**Conclusión:** la congelación de schema del plan no gobierna de hecho a `otrarondamas`, y el producto ya cambia tablas existentes sin una regla escrita. La enmienda no abre algo nuevo. Pone reglas a lo que ya ocurre y habilita el motor.

## 3. Texto de la enmienda (para aprobar)

**E-1.** Para el repositorio `fmonfasani/otrarondamas`, se reemplazan §4.4 viñeta 2, §7 viñetas 4 y 6, §10 («preservación de … schema») y §11.4 por:

> Se permiten cambios de schema Prisma y migraciones productivas en dos alcances:
> **(A) Tablas nuevas** de la Process Platform (motor BPMN) y de las capacidades necesarias para corregir procesos.
> **(B) Cambios en tablas existentes** cuando corrigen un defecto de proceso o de integridad documentado con evidencia (archivo y línea), o cuando el motor los necesita para orquestar un proceso existente.
> Todo cambio sigue las reglas de §5 y queda registrado en el anexo de migraciones de este documento. Siguen excluidos: la migración de identidad `Empresa → Business` y `Usuario → User/Membership`; borrar datos de negocio; y cualquier cambio de contrato API sin su propia aprobación.

**E-2.** «Nuevas funcionalidades de negocio» (§7 viñeta 6) deja de excluir: el motor, la bandeja de tareas, el registro de capacidades y las correcciones de procesos del mapa F1.

**E-3.** El resto del plan (Android por PWA + TWA, offline de solo lectura, React Router 8, `main` y producción con autorización del Owner) **no cambia**.

## 4. Alcance

### 4.1 Categoría A — tablas nuevas (motor)

Las define la spec D2 (§5 de `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`): `ProcessDefinition`, `ProcessVersion`, `ProcessActivation`, `ProcessInstance`, `ProcessToken`, `ProcessTask`, `ProcessJob`, `ProcessIncident`, `ProcessHistory` y `ProcessOutbox`. Son aditivas: no tocan filas de otras tablas.

### 4.2 Categoría B — cambios en tablas existentes

Se dividen por riesgo. **B1** no rechaza ningún dato existente. **B2** puede rechazar datos existentes o cambia el significado de una columna.

| Clase | Qué incluye | Ejemplo real |
|---|---|---|
| **B1 — expansión** | Columna nueva nullable o con default; valor nuevo de enum (`ADD VALUE`); índice nuevo no único; tabla puente nueva; `CHECK … NOT VALID` | `20261210030000` agregó columnas y valores de enum a `Pedido` |
| **B2 — restricción o transformación** | `NOT NULL` sobre columna existente; `CHECK` validado; `UNIQUE` nuevo; FK sobre una columna de texto existente; `String` → enum; cambio de default; backfill (`UPDATE`); renombrar o borrar columna, índice o tabla | `20261211180000` hizo `UPDATE "Cliente"`; `20261211150000` borró un índice único |

### 4.3 Correcciones candidatas en tablas existentes (todas con evidencia)

No se aprueban una por una en este documento: cada una entra con su PR y su anexo (§6). La lista muestra qué habilita la enmienda.

| # | Tabla y columna | Defecto | Evidencia | Clase |
|---|---|---|---|---|
| T-1 | `Venta.numero` | La numeración es MAX+1 y el índice no es único; dos ventas simultáneas pueden repetir número (deducido) | `apps/api/src/sales/sales.service.ts:231-239` (el comentario habla de transacción serializable, pero el `$transaction` no fija `isolationLevel`); `apps/api/prisma/schema.prisma:1924` (`@@index`, no `@@unique`) | B2 (`UNIQUE` tras verificar duplicados) |
| T-2 | `Venta.idempotencyKey` | Único global; en `Pago` es por empresa (I-04) | auditoría `:612` | B2 |
| T-3 | `MovimientoCaja.referenciaId`, `MovimientoStock.referenciaId` | Texto sin FK (I-01) | auditoría `:609` | B1 (columnas FK tipadas nuevas) + B2 (backfill) |
| T-4 | `MovimientoCaja.tipo`, `MovimientoStock.tipoMovimiento` | `String` libre (I-02) | auditoría `:610` | B2 (`CHECK` o enum) |
| T-5 | Montos y cantidades | Sin `CHECK` de signo (I-03) | auditoría `:611` | B2 (`CHECK … NOT VALID`, luego `VALIDATE`) |
| T-6 | `Compra.saldo` | Default 0 y `createPurchase` no lo inicializa; `createPayment` usa `saldo ?? total`, y 0 no es null: el pago a proveedor se rechaza (deducido) | `schema.prisma:295`; `apps/api/src/purchases/purchases.service.ts:445` | B2 (backfill `saldo = total − pagos`) + fix de código |
| T-7 | `PedidoWapsell.estado`, `ScheduledMessage.estado`, `Empresa.cuitEstado`, `Legajo.identidadEstado`, `Refund.estado` | `String` sin `CHECK`; el vocabulario vive solo en código | `schema.prisma:2864-2875`, `:656`, `:861`, `:2630`; `20261203050000_pedidos_a_wapsell/migration.sql:10` y `20261210010000_mensajes_programados/migration.sql:13` sin `CHECK` | B2 (`CHECK` con los valores en uso) |
| T-8 | `DevolucionCliente` | No tiene estados de cancelación ni de rechazo: los cierres terminan en `PROCESADA` con un `Reembolso` RECHAZADO de $0 | `schema.prisma:1962-1967`; `apps/api/src/devoluciones/devoluciones.service.ts:1106-1113` | B1 (`ADD VALUE`) + B2 (reclasificar históricos, si el Owner lo decide) |
| T-9 | `Reembolso` | `PENDIENTE_MANUAL` no tiene salida; `EN_PROCESO` no lo usa nadie | `schema.prisma:1969-1976`; `devoluciones.service.ts:684` | B1 (columnas de cierre manual) |
| T-10 | `Pedido` | La creación no deja auditoría (I-06); no hay historial formal de transiciones | `apps/api/src/store/store.service.ts:467-545` (sin `recordAudit`); auditoría `:614` | A (historial en el motor) o B1 (`PedidoTransicion`) |
| T-11 | `Deuda`, `CuentaCorriente`, `AplicacionPago` | Ningún código las usa (I-08) | auditoría `:692` | **Ninguna**: la enmienda no autoriza borrarlas; es una decisión de producto pendiente |
| T-12 | Columna de empresa en 77 tablas | El schema usa dos nombres para lo mismo: `empresaId` y `businessId` | §4.4 | B1 (fase 2) + B2 (fases 4 y 6) |

### 4.4 T-12: unificar la columna de empresa en `businessId` (decisión del Owner, 2026-12-13)

El Owner decidió usar siempre `businessId`: las tablas nuevas nacen con `businessId` y `empresaId` se renombra en las tablas existentes. La tabla `Empresa` **no** se renombra (eso sigue siendo la migración de identidad que E-1 excluye); solo cambia el nombre de la columna que apunta a ella.

**Alcance relevado en el código** (`apps/api/prisma/schema.prisma`, conteos sobre el baseline):

| Qué | Cantidad | Evidencia |
|---|---|---|
| Tablas con `empresaId` | 77 | `awk` sobre `schema.prisma` (lista en el anexo §4.4.1) |
| Tablas con `businessId` | 23 (mensajería, carrito, membresías, encuestas, `ScheduledMessage`…) | ídem |
| Tablas con las dos columnas | 0 | ídem |
| Relaciones compuestas que usan `empresaId` | 175 `fields: [empresaId, …]` y 118 `references: [empresaId, …]` | `schema.prisma` |
| `@@unique` / `@@index` / `@@id` que empiezan con `empresaId` | 104 | ídem |
| Relaciones que ya cruzan los dos nombres | Sí: `Cart.businessId` apunta a `Cliente.empresaId` | `schema.prisma:181` |
| Políticas RLS sobre `"empresaId"` | 155 cláusulas `USING`/`WITH CHECK` en migraciones (46 sobre `"businessId"`) | `apps/api/prisma/migrations/*/migration.sql` |
| Variable de sesión de RLS | Ya se llama `app.business_id` | `apps/api/src/prisma/business-context.ts:14` |
| Archivos de la API que nombran `empresaId` | 145 archivos, 1.144 apariciones (113 archivos ya usan `businessId`) | `grep -r` en `apps/api/src` |
| SQL crudo con `"empresaId"` | 5 archivos: `sales/sales.service.ts`, `cash-register/cash-lock.ts` (`:20`), `messaging/messaging.service.ts`, `inventory/inventory.service.ts`, `platform-admin/platform-insights.service.ts` | `grep` en `apps/api/src` |
| Scope automático por empresa | Dos listas de modelos y un tipo `'empresaId' \| 'businessId'` | `apps/api/src/prisma/company-scope.extension.ts:14`, `:112`, `:148`, `:159-160` |
| Contrato API | El JWT lleva `empresaId` (`apps/api/src/auth/jwt.strategy.ts:42`) y el front lo tipa (`apps/wapsell-remix/app/types/auth.ts:23`); 15 archivos del front lo nombran | `grep` en `apps/wapsell-remix` |

**Decisión del Owner (2026-12-13, segunda respuesta):** reemplazar `empresaId` **en todos lados**: base, Prisma, API, frontend y JWT. Puede ser gradual y llevar tiempo. Por eso el plan elige el camino sin cortes (columna doble sincronizada) en lugar de una ventana de mantenimiento.

**Por qué no un `RENAME COLUMN` directo:** el deploy corre las migraciones mientras la imagen vieja sigue atendiendo y recién después cambia la imagen (`scripts/deploy-docker.sh:76`, `:125`, `:150-157`). Con la columna renombrada, la imagen vieja falla en cada consulta a esa tabla, y el rollback automático vuelve a esa misma imagen. La columna doble hace que **cada fase funcione con la imagen anterior**, que es la regla 2 de §5.

**Base técnica relevada:** PostgreSQL 16 (`docker-compose.wapsell.yml:32`); el repo ya usa triggers en migraciones (`20261118060000_negocio_interno/migration.sql:25`, `20261208010000_gestion_desarrollo_tickets/migration.sql:137`); el JWT de sesión vence a las 8 h (`apps/api/src/auth/auth-jwt.module.ts:14`).

#### Fases

Cada fase es uno o varios PR, con aprobación del Owner antes de ejecutarse en producción. Las fases 2, 4 y 6 tocan la base; las demás solo código.

| Fase | Qué se hace | Dónde | Funciona con la imagen anterior | Verificación | Vuelta atrás |
|---|---|---|---|---|---|
| **0. Preparación** | Script de solo lectura que guarda `pg_policies`, índices y FKs de las 77 tablas; conteo de filas por tabla (hecho por el Owner el 2026-12-13, solo lectura: la tabla más grande con `empresaId` es `RolNegocioPermiso` con 664 filas, luego `AuditLog` con 374; el resto, decenas o cero); prueba de CI que cuenta apariciones de `empresaId` en `apps/api/src` y `apps/wapsell-remix/app` y solo deja bajar el número | Scripts y CI | Sí (no cambia nada) | El script corre en local y en CI | Borrar el PR |
| **1. Nombre en el código** | En Prisma, `businessId String @map("empresaId")` en las 77 tablas; la extensión de scope pasa a una sola lista con `businessId` (`apps/api/src/prisma/company-scope.extension.ts:14`, `:112`, `:148`, `:159-160`). El SQL crudo de los 5 archivos sigue con `"empresaId"` | API, por dominio | Sí: **sin migración** | `prisma migrate diff` vacío (**NO VERIFICADO** que lo sea); suites B4, `b3-tenant-isolation`, `test` | Revertir el PR; la base no cambió |
| **2. Expandir la base** | En **todas** las tablas, en **una sola migración** (por el volumen: ninguna pasa de 664 filas): `ADD COLUMN "businessId"` nullable; trigger `BEFORE INSERT OR UPDATE OF "empresaId", "businessId"` que copia en ambos sentidos y rechaza si difieren; backfill con un `UPDATE` por tabla, sin lotes; `CHECK ("businessId" IS NOT NULL) NOT VALID` (salvo `RoleTemplate` y `DevTicket`, donde la empresa es opcional), que ya vale para toda fila nueva. En Prisma, la columna se declara `businessIdColumna String? @map("businessId") @ignore` en los 77 modelos (el nombre `businessId` ya lo usa el dominio 1 desde la fase 1). El `VALIDATE`, el `SET NOT NULL`, el `UNIQUE ("businessId", id)` y los índices espejo pasan a la fase 3 (regla 4 de §5 y un campo ignorado no puede ir en `@@unique`/`@@index`) | Migración `20261213030000_business_id_fase_2_columna_doble` | Sí: la imagen vieja escribe `empresaId` y el trigger completa `businessId` | Prueba `t12-2-business-id-columna-doble`; en producción: 0 filas con `"businessId" IS DISTINCT FROM "empresaId"`; `pg_policies` igual al de la fase 0 | Por tabla: `DROP TRIGGER` y `DROP COLUMN "businessId"`; después `DROP FUNCTION` (nadie lee la columna todavía) |
| **3. El código usa la columna nueva** | Se quita el `@map`: `businessId` es la columna `"businessId"`. `empresaId` queda como campo opcional común (`empresaId String?`, sin `@ignore`) para que Prisma pueda seguir declarando los índices únicos viejos. La migración, por dominio: `VALIDATE` del `CHECK` de la fase 2, `SET NOT NULL` en `businessId` y se borra ese `CHECK`; `DROP NOT NULL` en `empresaId` (el trigger la completa y rechaza si difiere de `businessId`, que ya es `NOT NULL`, así que no hace falta otro `CHECK`); **las FKs y los índices no únicos pasan a `"businessId"` en esta misma migración**, con las FKs nuevas `NOT VALID`; los índices **únicos** sobre `"empresaId"` quedan hasta la fase 4, porque la imagen anterior puede hacer `upsert` con `ON CONFLICT` sobre ellos (`apps/api/src/sms-notifications/sms-notifications.service.ts:330`). El SQL crudo de los 5 archivos pasa a `"businessId"` en el dominio que lo use (`apps/api/src/cash-register/cash-lock.ts:20`, por ejemplo; el dominio 1 no tiene). **Corrección (2026-12-13, al escribir el dominio 1):** antes decía que las FKs e índices se movían en la fase 4. Con el campo de Prisma apuntando a la columna nueva, las relaciones e índices que Prisma declara pasan a esa columna, y `prisma migrate diff` (paso B4 del CI) pide moverlos en la misma migración. También decía `String? @ignore` con un `CHECK NOT VALID` en `empresaId`; quedó como campo común sin `CHECK` por las dos razones de arriba | Migración `20261213040000_business_id_fase_3_avisos` (dominio 1) | Sí: la imagen de la fase 2 escribe `empresaId`, el trigger completa `businessId` y las FKs nuevas validan ese valor; su `upsert` encuentra el índice único viejo | Prueba `t12-3-business-id-avisos`; `p18-9` sigue contando 27 FKs compuestas; B4 `migrate diff` vacío | Volver a la imagen anterior alcanza. Para deshacer la base: recrear FKs e índices viejos (sentencias de `00000000000000_baseline` y `20261124010000_claves_compuestas_equipo_avisos`), borrar los nuevos y `SET NOT NULL` en `empresaId` |
| **4. Constraints y RLS sobre la columna nueva** | Por dominio: `VALIDATE` de las FKs que la fase 3 dejó `NOT VALID`; se borran los índices únicos sobre `"empresaId"` y su declaración en Prisma; reemplazo de la política `negocio` por una sobre `"businessId"` (`DROP POLICY` + `CREATE POLICY` en la misma transacción). **Orden:** primero las tablas apuntadas (catálogo, clientes, caja) y después las que apuntan (pedidos, ventas, pagos). Cuando un dominio apuntado hace su fase 3, las FKs de otros dominios que lo apuntan cambian de columna destino en esa misma migración (hoy el dominio 1 apunta a `Usuario`, `Cliente` y `Pedido` por `"empresaId"`) | Migraciones | Sí: la imagen de la fase 3 ya no usa los índices viejos; la de la fase 2 escribe `empresaId` y el trigger mantiene las dos iguales | `pg_policies` muestra `"businessId"` en las 77 tablas; `b3-tenant-isolation` y `p18-1` en verde | Migración inversa que recrea los índices únicos y las políticas viejas (los nombres salen del snapshot de la fase 0) |
| **5. JWT y frontend** | El token lleva `businessId` y `empresaId` con el mismo valor; `jwt.strategy.ts` lee `businessId ?? empresaId` (`apps/api/src/auth/jwt.strategy.ts:42`); el front pasa a `businessId` (`apps/wapsell-remix/app/types/auth.ts:23` y los otros 14 archivos, incluidos `services/kafka.server.ts` y `services/websocket.server.ts`). Pasadas 8 h del último deploy que emitía solo `empresaId` y una versión estable, el token deja de llevar `empresaId`. **NO VERIFICADO:** si los otros tokens (comprador, MFA, alta) llevan `empresaId`; se releva antes de esta fase | API + front | Sí: las sesiones viejas siguen valiendo hasta vencer | Prueba de login con token viejo y nuevo; `apps/wapsell-remix/tests/auth.test.ts` | Volver a emitir los dos campos |
| **6. Contraer** | Por dominio, una versión después de la fase 4 y sin lecturas de `empresaId` (la prueba de CI de la fase 0 en 0): `DROP TRIGGER`, `DROP COLUMN "empresaId"`, se quita el campo `@ignore`; se renombran índices y constraints que aún digan `empresaId` | Migraciones | **No**: la imagen de la fase 1 ya no funciona. Se ejecuta recién cuando la imagen anterior es la de la fase 5 | Búsqueda de `empresaId` en código y en `pg_constraint`/`pg_indexes`: 0 | **Irreversible sin datos**: restaurar el `pg_dump` del deploy (`deploy-docker.sh:121`). Requiere el sí del Owner y un backup restaurable verificado del día |

#### Orden por dominio (las 77 tablas)

De menor a mayor riesgo. La fase 2 se hace en todos los dominios antes de la fase 4 de cualquiera.

1. **Avisos y métricas (14):** EmailCampaign, EmailLog, EmailPreference, EmailTemplate, Notificacion, NotificationDigest, NotificationPreference, SMSAlert, SMSLog, PhoneNumber, OTPSession, AnalyticsAggregation, AnalyticsDashboard, AnalyticsEvent.
2. **Catálogo (12):** Familia, Subfamilia, Tipo, Subtipo, Producto, ProductoFoto, Presentacion, Oferta, OfertaProducto, ImportacionCatalogo, PropuestaCatalogoBase, ReglaFidelizacion.
3. **Personal y permisos (8):** Invitacion, Legajo, DocumentoLegajo, RolNegocio, RolNegocioPermiso, RoleTemplate, UsuarioPermiso, Autorizacion.
4. **Compras e inventario (11):** Proveedor, ProductoProveedor, Compra, CompraItem, RecepcionCompra, PagoProveedor, DevolucionProveedor, DevolucionProveedorItem, Lote, MovimientoStock, Ubicacion.
5. **Caja (5):** Caja, AperturaCaja, ArqueoCaja, CierreCaja, MovimientoCaja.
6. **Clientes, pedidos, ventas y pagos (22):** Cliente, Pedido, PedidoItem, CheckoutPedido, Entrega, PosicionRepartidor, PagoRepartidor, ValoracionPedido, Venta, VentaItem, Pago, Payment, PaymentIntent, PaymentWebhook, Refund, Reembolso, ReembolsoPedido, DevolucionCliente, DevolucionClienteItem, Deuda, CuentaCorriente, AplicacionPago.
7. **Identidad y plataforma (5):** Usuario, UserEmpresa, AuditLog, DevTicket, PedidoWapsell. Van últimas porque `Usuario.empresaId` y `UserEmpresa` sostienen el cambio de negocio en el login (`apps/api/src/auth/auth.service.ts:96-104`). El nombre de la tabla `UserEmpresa` y la tabla `Empresa` **no** cambian: eso es la migración de identidad que E-1 excluye.

#### Riesgos propios del renombre

| Riesgo | Tratamiento |
|---|---|
| El trigger agrega costo a cada escritura | Es una comparación y una asignación por fila, y solo corre cuando la escritura toca una de las dos columnas (`UPDATE OF`); con este volumen no hay nada que medir antes |
| Backfill largo bloquea tablas grandes | Descartado por el conteo del 2026-12-13: ninguna de las 77 tablas pasa de 664 filas, así que alcanza con un `UPDATE` por tabla |
| Doble política RLS mal escrita deja ver otra empresa | La política se reemplaza, no se suma; `b3-tenant-isolation` en el mismo PR |
| Consumidores externos de eventos (Kafka, websocket) esperan `empresaId` | Fase 5 emite los dos campos; se relevan consumidores antes de quitar el viejo (**NO VERIFICADO** quiénes son) |
| Fase 6 no tiene vuelta atrás sin restaurar | Una versión de espera, CI en 0 apariciones, sí del Owner y backup verificado |

#### 4.4.1 Tablas con `empresaId` (77)

AnalyticsAggregation, AnalyticsDashboard, AnalyticsEvent, AperturaCaja, AplicacionPago, ArqueoCaja, AuditLog, Autorizacion, Caja, CheckoutPedido, CierreCaja, Cliente, Compra, CompraItem, CuentaCorriente, Deuda, DevTicket, DevolucionCliente, DevolucionClienteItem, DevolucionProveedor, DevolucionProveedorItem, DocumentoLegajo, EmailCampaign, EmailLog, EmailPreference, EmailTemplate, Entrega, Familia, ImportacionCatalogo, Invitacion, Legajo, Lote, MovimientoCaja, MovimientoStock, Notificacion, NotificationDigest, NotificationPreference, OTPSession, Oferta, OfertaProducto, Pago, PagoProveedor, PagoRepartidor, Payment, PaymentIntent, PaymentWebhook, Pedido, PedidoItem, PedidoWapsell, PhoneNumber, PosicionRepartidor, Presentacion, Producto, ProductoFoto, ProductoProveedor, PropuestaCatalogoBase, Proveedor, RecepcionCompra, Reembolso, ReembolsoPedido, Refund, ReglaFidelizacion, RolNegocio, RolNegocioPermiso, RoleTemplate, SMSAlert, SMSLog, Subfamilia, Subtipo, Tipo, Ubicacion, UserEmpresa, Usuario, UsuarioPermiso, ValoracionPedido, Venta, VentaItem.

> `DevTicket` y `RoleTemplate` son globales en la extensión de scope (`company-scope.extension.ts:110`); su `empresaId` es opcional y se renombra igual.

## 5. Reglas de migración (obligatorias)

1. **Una migración por PR**, con nombre `AAAAMMDDhhmmss_<proceso>_<cambio>` y un comentario en la cabecera que cita el defecto (archivo:línea) y la clase (A, B1 o B2). Así lo hacen ya las migraciones recientes (por ejemplo, `20261208040000_gestion_desarrollo_procesos/migration.sql:1-4`).
2. **Solo hacia adelante.** El rollback automático del deploy cambia la imagen de la API, no la base (`scripts/deploy-docker.sh:21-23`, `:150-157`). Por eso:
   - toda migración debe funcionar con la imagen anterior (la que puede volver por rollback);
   - un cambio B2 destructivo (borrar o renombrar) va en un PR **posterior** al que deja de usar lo borrado: expand → migrar → contract, como propone `wapsell:…UPGRADE-ERP-BPMN-DATA-INTEGRATION.md:191-201`.
3. **Chequeo previo de datos para B2.** Antes del PR se corre una consulta de solo lectura (`BEGIN TRANSACTION READ ONLY … ROLLBACK`, mismo formato que la auditoría `:653-674`) que cuenta las filas que el cambio rechazaría o transformaría. La ejecuta el Owner en producción. Sin ese número, el PR no se mergea.
4. **`CHECK` y FK nuevas sobre datos existentes** se crean `NOT VALID` y se validan en una migración aparte, después del chequeo de datos.
5. **Backfill** dentro de la migración solo si es determinista e idempotente (un `UPDATE … WHERE` que se puede repetir sin efecto). Si no, va como script versionado con conteo antes y después.
6. **Multi-tenancy:** toda tabla de negocio nueva lleva la columna de empresa y `ENABLE ROW LEVEL SECURITY` con su política por empresa (por ejemplo, `20261210010000_mensajes_programados/migration.sql:37`) y FK compuestas `(empresaId, id)` con `Restrict` (patrón ADR-DAT-020, citado en la auditoría `:597`). Una tabla de plataforma sin empresa lleva política deny-all para `wapsell_app` (patrón `DevTicket`, `20261208010000`).
7. **Privilegios:** toda tabla nueva entra en `apps/api/prisma/db-roles/grants.sql`. Si es append-only (`ProcessHistory`), va en sus excepciones (`apps/api/prisma/db-roles/README.md`, sección Files).
8. **Nombre de la columna de empresa:** `businessId` en toda tabla nueva (decisión del Owner, 2026-12-13). Mientras una tabla existente no pase la fase 4 de §4.4, una FK compuesta desde una tabla nueva apunta a su `(empresaId, id)` en la base; el patrón ya existe (`Cart.businessId` → `Cliente.empresaId`, `schema.prisma:181`).
9. **Tests en el mismo PR:**
   - integración del cambio;
   - aislamiento (`b3-tenant-isolation`);
   - privilegios (`p18-1-roles-base-de-datos`, citado en `db-roles/README.md`);
   - las suites de paridad del proceso afectado (listadas en el mapa F1).
10. **Backup:** el deploy ya hace `pg_dump` antes de migraciones pendientes (`scripts/deploy-docker.sh:121`). Para B2, además, el Owner confirma un backup restaurable del día (procedimiento de la auditoría `:560-564`).
11. **Producción:** sigue la regla vigente: merge a `main` = deploy con aprobación del entorno `production` (auditoría `:574`). Esta enmienda no cambia quién aprueba.

## 6. Anexo de migraciones (se completa con cada PR)

| Fecha | Migración | Clase | Tablas | Defecto que corrige | Chequeo previo (filas afectadas) | PR |
|---|---|---|---|---|---|---|
| 2026-12-13 | `20261213030000_business_id_fase_2_columna_doble` | B1 | Las 77 de §4.4.1 | T-12: dos nombres para la columna de empresa | Conteo de filas del Owner (2026-12-13): máximo 664 | Fase 2 (en borrador) |
| 2026-12-13 | `20261213040000_business_id_fase_3_avisos` | B1 | Las 14 del dominio 1 (§4.4, orden por dominio) | T-12: el dominio 1 pasa a la columna `"businessId"` | Conteo de filas del Owner (2026-12-13): las 14 vacías | Fase 3, dominio 1 (en borrador, va después de la fase 2) |

## 7. Verificación pendiente en producción (solo lectura, la corre el Owner)

```bash
docker exec -i wapsell-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 <<'SQL'
BEGIN TRANSACTION READ ONLY;
SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY finished_at DESC LIMIT 25;
-- T-1: números de venta repetidos por empresa
SELECT "empresaId", numero, count(*) FROM "Venta" GROUP BY 1,2 HAVING count(*) > 1;
-- T-6: compras emitidas con saldo 0 y total > 0
SELECT count(*) FROM "Compra" WHERE estado <> 'BORRADOR' AND saldo = 0 AND total > 0;
ROLLBACK;
SQL
```

> El nombre del contenedor y las variables salen del entorno del servidor (mismo supuesto que la auditoría `:676`).

## 8. Riesgos y decisiones abiertas

### 8.1 Riesgos

| Riesgo | Tratamiento |
|---|---|
| Un B2 rechaza datos reales en el deploy y la migración falla a mitad | Chequeo previo (regla 3); `NOT VALID` + `VALIDATE` aparte (regla 4); el deploy aborta antes del swap (`deploy-docker.sh:9-23`) |
| Rollback de imagen con la base ya migrada | Regla 2 (compatibilidad con la imagen anterior) |
| Schema del motor creado antes de aprobar la spec D2 | La categoría A solo se habilita junto con la aprobación de D2 |
| Cambios de enum de estado que el código viejo no conoce | `ADD VALUE` primero; el código que los escribe, en un PR posterior |
| Cambios de tablas sin dueño de proceso | Cada B exige un defecto con evidencia (E-1) |
| Renombre de `empresaId` (T-12) con la imagen vieja atendiendo | Columna doble sincronizada por trigger; cada fase compatible con la imagen anterior salvo la 6 (§4.4) |
| Mezcla de `empresaId` y `businessId` durante la transición | Fase 1 por dominio completo; la extensión de scope maneja los dos nombres mientras dure (`company-scope.extension.ts:148`) |

### 8.2 Decisiones del Owner

1. ¿Aprobás E-1, E-2 y E-3 tal como están?
2. ~~¿`empresaId` o `businessId`?~~ **Decidido el 2026-12-13: `businessId` siempre.** Y el renombre es completo (base, Prisma, API, front y JWT), gradual y sin cortes (§4.4). Cada fase que toque producción vuelve al Owner para su sí.
3. ¿Los B2 que reclasifican históricos (T-8) se aprueban caso por caso, o alcanza con este documento más el anexo?
