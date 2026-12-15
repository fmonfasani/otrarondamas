# D2 — Especificación del motor BPMN de Wapsell (Process Platform) v0.1

**Fecha:** 2026-12-13
**Estado:** BORRADOR PARA APROBAR. **No se escribe código del motor, ni schema, ni migraciones hasta que el Owner apruebe esta spec y la enmienda D1.**
**Baseline leído:** `fmonfasani/otrarondamas` `main` `669ee89c`.
**Parte de:** sección D de `docs/WAPSELL-DOCUMENTATION/13-AUDIT/PROCESS-PLATFORM-FASE-0-AUDITORIA-2026-12-07.md` (`:223-308`) y de sus adendas (`:450-692`).
**Relacionados:** enmienda D1 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md`); mapa de procesos F1 (`04-ASIS/15-PROCESS-PLATFORM-F1-MAPA-DE-PROCESOS-2026-12-13.md`).

> Convención de evidencia: `ruta:línea` sobre el baseline. **NO VERIFICADO** marca lo que no se pudo comprobar. Lo que esta spec *propone* no existe todavía en el código.

---

## 0. Objetivo

El Owner quiere el motor para **corregir los procesos existentes del ERP**. Por eso el motor no se diseña en abstracto: su primer trabajo es orquestar **PR-01 (order-to-cash)** tal como corre hoy, mostrar en modo sombra dónde el código se aparta del proceso, y después tomar la orquestación de a un proceso por vez.

## 1. Qué cambió desde la auditoría del 2026-12-07

| Tema | Auditoría | Código hoy | Efecto en la spec |
|---|---|---|---|
| Repo destino (D3) | Abierta | Resuelta: `otrarondamas` (auditoría `:584`) | El motor es un módulo de `apps/api` |
| Gate de deploy (D4) | Bloqueaba | Audita solo producción (`.github/workflows/deploy.yml:175`); los deploys del 12/12 terminaron bien | No bloquea |
| Repositorio BPMN | Propuesto | **Ya existe** a nivel plataforma: `DevProceso` y `DevProcesoVersion` (`apps/api/prisma/schema.prisma:3181-3216`), con editor `bpmn-js` 18.33.1 (`apps/wapsell-remix/package.json:25`) | Se reutiliza como fuente de diseño (§4) |
| Estados del pedido | 11 | Se sumaron `REQUIERE_MODIFICACION` y `RECHAZADO`, con plazo de 24 h (`apps/api/src/orders/order-states.ts:7`, `:23-36`) | PR-01 tiene dos caminos más |
| Temporizadores | 6 `setInterval` | **10 activos** y 2 en módulos no importados (inventario en §6.4) | El worker los reemplaza de a uno |
| Invariantes | Propuestas | INV-1, 2, 3, 4 y 7 implementadas en `apps/api/src/process-intelligence/order-integrity.service.ts`; INV-5 y 6 no (I-08, auditoría `:692`) | El motor reusa ese chequeo como prueba de sombra |
| Chequeo de procesos | — | `process-check.cli.ts` existe, pero ningún workflow ni script de `package.json` lo corre (búsqueda vacía) | Se agenda en el worker (§6.4) |

## 2. Respuesta a las 12 decisiones abiertas de la dirección BPMN

Fuente: `wapsell:apps/wapsell-remix/UPGRADE-ERP-BPMN-DATA-INTEGRATION.md:304-321`.

| # | Decisión | Propuesta |
|---|---|---|
| 1 | Arquitectura del frontend | Fuera de esta spec. El diseñador sigue en `apps/wapsell-remix` |
| 2 | Jerarquía Business/Location | Fuera de alcance. El motor usa la empresa del `BusinessContextService` (`apps/api/src/business-context/business-context.service.ts:26`) |
| 3 | `empresaId` vs `businessId` | **Decidido (Owner, 2026-12-13): `businessId` siempre.** Las tablas del motor nacen con `businessId`; el renombre de las existentes va por D1 §4.4 (T-12) |
| 4 | User/Membership | Fuera de alcance |
| 5 | Secuencia de capacidades ERP | PR-01 → PR-02 → PR-03 → PR-05 (orden del mapa F1 §4) |
| 6 | Máquina de estados order-to-cash | La autoridad sigue siendo `NEXT_STATES` (`order-states.ts:23-36`). El BPMN la orquesta; no la reemplaza |
| 7 | Perfil BPMN y persistencia | Perfil 0.1 y 0.2 (§5); tablas en §3 |
| 8 | Plantillas globales vs del negocio | Las definiciones de Wapsell (`businessId NULL`) son plantillas; un negocio solo activa una versión publicada. Editar procesos propios del negocio queda fuera del MVP |
| 9 | Contratos de Service Task | Registro de capacidades (§6.2) |
| 10 | Outbox, timers, jobs, reintentos, incidentes y compensación | §6.3 a §6.6 |
| 11 | Retención, auditoría, historial y variables sensibles | §7.3 |
| 12 | IA | Fuera del MVP (auditoría `:243`) |

## 3. Modelo de datos (categoría A de D1)

Ajustes sobre la auditoría D.3 (`:245-260`):

1. **Columna de empresa:** `businessId` (decisión del Owner, 2026-12-13). Las FK compuestas `(businessId, …)` hacia `Pedido`, `Venta`, `Caja` y `DevolucionCliente` necesitan el `UNIQUE ("businessId", id)` de esas tablas, que crea la fase 2 del renombre (D1 §4.4). Por eso la fase 1 del motor va **después** de la fase 2 del renombre en esos dominios.
2. **Vínculo con el diseño:** `ProcessVersion` guarda `devProcesoVersionId` (nullable, sin FK entre planos) para saber de qué versión de Gestión de Desarrollo salió. El XML se **copia** al publicar: `DevProcesoVersion` es de plataforma y `wapsell_app` no la puede leer (`20261208040000_gestion_desarrollo_procesos/migration.sql:1-4`).
3. **Hash completo:** `ProcessVersion.hash` = SHA-256 de 64 caracteres hex. El de `DevProcesoVersion` se trunca a 16 (`apps/api/src/platform-admin/development/architecture.service.ts:185`). Sirve para mostrar, no para identificar una versión ejecutable.
4. **`ProcessInstance.businessKey` tipado:** `businessKeyType` (`PEDIDO`, `DEVOLUCION`, `COMPRA`, `CAJA`…) + `businessKeyId`, con índice único parcial `(businessId, versionId, businessKeyType, businessKeyId)` mientras la instancia está activa. Así no hay dos instancias vivas del mismo proceso para el mismo pedido.
5. **`ProcessHistory` append-only:** en las excepciones de `grants.sql` (D1 §5.7). Registra `fromElement`, `toElement`, `actor` (usuario o `system:<job>`), `capability`, `idempotencyKey`, `versionHash` y `at`.
6. **Variables:** `ProcessInstance.variables` JSON validado por un esquema declarado en la versión. **No** se guardan datos de pago, documentos de identidad ni contraseñas; sí ids de entidades ERP.

| Tabla | Clave | RLS | Notas |
|---|---|---|---|
| `ProcessDefinition` | `id`; único `(businessId, key)` | Sí (`NULL` = plantilla, solo lectura para la app) | |
| `ProcessVersion` | `id`; único `(definitionId, version)`; único `hash` | Sí | Inmutable desde `PUBLISHED` |
| `ProcessActivation` | `(businessId, definitionId)` | Sí | Modo `OFF` / `SHADOW` / `ON` (§8) |
| `ProcessInstance` | `(businessId, id)` | Sí | `versionId` fijo |
| `ProcessToken` | `(businessId, id)` | Sí | `rev` para compare-and-set |
| `ProcessTask` | `(businessId, id)` | Sí | Tareas humanas |
| `ProcessJob` | `(businessId, id)` | Sí; el worker reclama con el rol de sistema | `dueAt`, `lockedBy`, `lockedUntil`, `attempts` |
| `ProcessIncident` | `(businessId, id)` | Sí | |
| `ProcessHistory` | `(businessId, id)` | Sí; append-only | |
| `ProcessOutbox` | `(businessId, id)`; único `idempotencyKey` | Sí | Efectos externos |

## 4. Componentes

Se mantienen los de la auditoría D.1 (`:227-236`), con dos cambios:

- **Process Repository = dos planos.** El diseño (AS-IS y TO-BE, borradores) vive en `DevProceso`/`DevProcesoVersion`, que ya existen. La ejecución usa `ProcessDefinition`/`ProcessVersion`. «Publicar» copia una `DevProcesoVersion` de tipo `TOBE` a `ProcessVersion` después de validarla.
- **Validación real del XML.** Hoy `assertBpmn` revisa el XML con expresiones regulares (`architecture.service.ts:29-44`). Para publicar se necesita un parser BPMN que rechace todo elemento fuera del perfil (§5). La librería **no está elegida**: elegirla es parte de la aprobación (§11.3).

El motor (`apps/api/src/process-engine/`, módulo NestJS nuevo) **no importa repositorios Prisma de otros módulos** y **no escribe tablas ERP** (auditoría `:239-242`; dirección `wapsell:…:131`).

## 5. Perfil BPMN ejecutable

| Perfil | Elementos | Para qué |
|---|---|---|
| **0.1** | Start, End (none), Sequence Flow con condición, Exclusive Gateway, User Task, Service Task | PR-01 sin plazos, PR-02, PR-05 |
| **0.2** | + Intermediate Timer Catch, Boundary Timer (interrumpe), Error End / Boundary Error | El plazo de 3 min y el de 24 h de PR-01 (`order-states.ts:4`, `:7`), el vencimiento del checkout (PR-09) |
| Fuera | Parallel/Inclusive Gateway, subprocesos, mensajes, compensación BPMN, scripts | Se rechazan al publicar |

Las condiciones de los flujos se escriben en un lenguaje de expresiones acotado sobre `variables` (sin acceso a código). El lenguaje **no está elegido** (§11.3).

## 6. Runtime

### 6.1 Avance de tokens

Cada paso es una transacción de PostgreSQL: bloquea el token (`SELECT … FOR UPDATE` o compare-and-set sobre `rev`), ejecuta la capacidad, escribe `ProcessHistory` y crea el token o job siguiente. Es el patrón que ya usa el ERP: compare-and-set con `updateMany where estado` (`apps/api/src/orders/orders.service.ts:424`) y transacciones `SERIALIZABLE` con reintento ante `P2034` (`orders.service.ts:462`).

**Regla:** cuando la capacidad es local, su escritura ERP y el avance del token van en **la misma transacción**. Para eso, las capacidades aceptan un `tx` opcional. Hoy métodos como `updateStatus` abren su propia transacción (`orders.service.ts:383-399`): adaptar esa firma es trabajo de la fase 2 (§10), no de esta spec.

### 6.2 Registro de capacidades ERP (sobre métodos que ya existen)

| Capacidad | Método actual | Permiso canónico | Idempotencia hoy | Notas del código |
|---|---|---|---|---|
| `orders.changeStatus` | `OrdersService.updateStatus` `orders.service.ts:383` | `ORDER_CONFIRM` / `ORDERS_MANAGE` (`apps/api/src/authorization/canonical-permissions.ts:23-24`) | Por estado (CAS `:424`) | Valida `NEXT_STATES` (`:414`) |
| `orders.requestChange` | `OrdersService.requestChange` `:500` | `ORDER_CONFIRM` (NO VERIFICADO qué permiso exige el controller) | Por estado | Abre plazo de 24 h |
| `orders.reject` | `OrdersService.reject` `:516` | ídem | Por estado | El reembolso se encola **después** de la transacción (`orders.controller.ts:210-224`) |
| `orders.acceptChange` | `OrdersService.acceptChange` `:532` | Cliente | Por estado | Vuelve a RECIBIDO con +3 min |
| `orders.cancel` | `OrdersService.cancelOrder` `:581` | `ORDERS_MANAGE` | Por estado (CAS `:616`) | Reembolso fuera de la transacción (`orders.controller.ts:165`) |
| `orders.assignCourier` | `DeliveriesService.assign` `apps/api/src/orders/deliveries.service.ts:85` | `ORDERS_MANAGE` | Por estado (CAS `:105`) | |
| `orders.refund` | `OrderRefundsService.enqueueForOrder` `apps/api/src/payments/mercadopago/order-refunds.service.ts:62` | sistema | Fila `ReembolsoPedido` | **Externa** (Mercado Pago) → outbox |
| `checkout.close` | `StoreService.closeCheckout` `apps/api/src/store/store.service.ts:467` | sistema (webhook) | CAS `PENDIENTE|VENCIDO→PAGADO` | Sin auditoría (I-06) |
| `sales.create` | `SalesService.create` `apps/api/src/sales/sales.service.ts:181` | `PAYMENTS_REGISTER` (`canonical-permissions.ts:42`) | Pre-chequeo de `idempotencyKey` | Numeración MAX+1 (D1 T-1) |
| `sales.registerPayment` | `SalesService.createPayment` `sales.service.ts:386` | `PAYMENTS_REGISTER` | `idempotencyKey` | Toca caja |
| `cash.open` / `cash.registerMovement` / `cash.count` / `cash.authorizeCount` / `cash.close` | `CashRegisterService` `apps/api/src/cash-register/cash-register.service.ts:63`, `:91`, `:158`, `:261`, `:313` | `CASH_EXPENSE` (`canonical-permissions.ts:38`) y otros (NO VERIFICADO por método) | Por estado de caja | Defectos en F1 PR-03 |
| `returns.authorize` / `receive` / `refund` / `exchange` / `cancel` / `reject` | `DevolucionesService` `apps/api/src/devoluciones/devoluciones.service.ts:450`, `:488`, `:640`, `:887`, `:1052`, `:1073` | `REFUNDS_MANAGE` (`canonical-permissions.ts:29`) | Por estado (`authorize` no revisa el `count`) | Defectos en F1 PR-02 |
| `purchases.issue` / `receive` / `pay` / `return` | `PurchasesService` `apps/api/src/purchases/purchases.service.ts:245`, `:277`, `:438`, `:502` | NO VERIFICADO | Débil | Defectos en F1 PR-05 |

Cada capacidad declara: código estable, versión, esquema de entrada y salida, permiso, modo de idempotencia, si es local o externa, errores tipados y compensación (si tiene). **La capacidad llama al servicio; nunca a Prisma.**

### 6.3 Outbox

Todo efecto externo (Mercado Pago, mensajes, mails, ARCA) se escribe como fila de `ProcessOutbox` **en la misma transacción** que el cambio de estado, y lo despacha el worker con `idempotencyKey`. Resuelve un caso concreto de hoy: `rejectLate` cancela el pedido y **después**, en otro paso, encola el reembolso (`apps/api/src/orders/order-deadline.service.ts:67-68`); si el proceso cae entre los dos, el pedido queda cancelado sin reembolso **(deducido)**.

**Pendiente de Caja (D-CASH-13, Owner 2026-12-15):** los eventos de caja (apertura, movimiento, arqueo, autorización, cierre) se publicarán por este `ProcessOutbox` cuando D2 se apruebe; no habrá un outbox propio de caja. Hasta entonces la caja solo se lee desde la base (`apps/api/src/process-intelligence/cash-event-log.ts`). Detalle en SPEC-CASH-001 (`06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SPEC-CASH-001_Cash_Management_v0.1.md`) §37.2.

### 6.4 Worker de jobs (reemplaza los `setInterval`)

Un solo worker reclama `ProcessJob` con `FOR UPDATE SKIP LOCKED` y un lease (`lockedUntil`). Hoy **no hay** `SKIP LOCKED` en el código (búsqueda vacía en `apps/api/src`); los barridos corren en cada instancia y solo los protege el compare-and-set de cada fila.

Temporizadores actuales (todos `setInterval` en `onModuleInit`):

| Servicio | Período | Evidencia | Qué hace el worker |
|---|---|---|---|
| Vencimiento de checkout | 60 s | `apps/api/src/payments/mercadopago/mercadopago-checkout.service.ts:125` | Timer 0.2 de PR-09 |
| Reembolsos de pedido | 20 s | `order-refunds.service.ts:39` | Despacho de outbox |
| Plazos de pedido | 15 s | `order-deadline.service.ts:17`, `:39` | Boundary timer de PR-01 |
| Mensajes programados | 20 s | `apps/api/src/messaging/scheduled-messages.sender.ts:24` | Job TIMER |
| Reintentos ARCA | 5 min | `apps/api/src/arca/business-cuit.service.ts:55`, `:242` (`retryPending`) | Job RETRY |
| Identidad de legajos | 5 min | `apps/api/src/dossier/dossier.service.ts:86`, `:266` (`sweepIdentities`) | Job RETRY |
| Retención de posiciones de repartidores | 1 h | `apps/api/src/orders/courier-positions-retention.service.ts:20` | Job de mantenimiento |
| Alertas de mensajería | 60 s (se apaga por variable de entorno) | `apps/api/src/messaging/messaging-alerts.service.ts:191` | Job de mantenimiento |
| Log de búsquedas | 60 s | `apps/api/src/explorer/search-log.service.ts:35` | Job de mantenimiento |
| Métricas de performance | 60 s (se apaga por variable de entorno) | `apps/api/src/performance/performance.collector.ts:61` | Job de mantenimiento |
| Cola de reembolsos y eventos de analytics | 30 s | `apps/api/src/refunds/refund-queue.service.ts:43`, `apps/api/src/analytics/event-tracking.service.ts:231`; sus módulos no se importan (`apps/api/src/app.module.ts:46`, `:99` para la cola) | No se migran hasta decidir si se usan |

La migración es **de a uno**, con el `setInterval` apagado en el mismo PR que lo reemplaza.

### 6.5 Reintentos e incidentes

Política por capacidad: intentos máximos, espera exponencial y errores no reintentables. Al agotarse, el job pasa a `ProcessIncident` y aparece en el monitoreo. Hoy el estado `FALLIDO` de `ReembolsoPedido` es terminal y no avisa a nadie (`order-refunds.service.ts`, F1 PR-02); en el motor sería un incidente visible.

### 6.6 Compensación

Por capacidad, no por BPMN (perfil 0.1 no incluye compensación). Ejemplo: `orders.cancel` después de `checkout.close` compensa con `orders.refund`.

## 7. Seguridad

### 7.1 Multi-tenancy

- La empresa sale siempre de `BusinessContextService` (`business-context.service.ts:26`), nunca del cliente.
- Toda tabla del motor lleva RLS. La sesión fija `app.business_id` con `set_config` (`apps/api/src/prisma/business-context.ts:14`).
- El worker reclama jobs con el rol de sistema y ejecuta cada job dentro de `forCompany(businessId)` (`apps/api/src/prisma/company-scoped-prisma.service.ts`).

### 7.2 Permisos

Cada Service Task corre con la identidad de quien la disparó; las automáticas, con una identidad de sistema auditada. El permiso se valida con `hasCanonicalPermission` (`apps/api/src/authorization/canonical-permissions.ts:254`). Las User Tasks se asignan por permiso, no por persona.

### 7.3 Historial, auditoría y retención

- `ProcessHistory` es el registro del proceso; `recordAudit` (`apps/api/src/auditoria/audit-catalog.ts:285`) sigue siendo el de las entidades ERP. No se duplica: el historial guarda el id del evento de auditoría cuando la capacidad lo genera.
- Retención: la misma que `AuditLog`, 5 años según OR-B4-041; hoy nada agenda esa limpieza (`apps/api/src/audit/audit.service.ts:148-150`). El worker la agenda.

## 8. Modo sombra y activación

Por negocio y por definición (`ProcessActivation.modo`):

| Modo | Qué pasa |
|---|---|
| `OFF` | El ERP corre como hoy |
| `SHADOW` | El ERP corre como hoy. Después de cada cambio de estado, el motor reconstruye el recorrido con el event log existente (`apps/api/src/process-intelligence/order-event-log.ts`) y lo compara con el BPMN publicado. Las diferencias son incidentes de tipo `DESVIO`. **El motor no escribe nada en el ERP.** |
| `ON` | El motor orquesta y llama capacidades |

Volver de `ON` a `SHADOW` no requiere deploy. Las instancias en curso terminan con la versión con la que arrancaron.

El modo sombra es lo que da el **mapa de correcciones**: cada desvío es un proceso del ERP que no sigue su diseño.

## 9. Pruebas y criterios de aceptación

1. Un BPMN fuera del perfil no se publica.
2. Una versión publicada no se modifica (prueba de inmutabilidad por hash).
3. Aislamiento: el motor no lee ni escribe datos de otra empresa (extiende `b3-tenant-isolation`).
4. Privilegios: `wapsell_app` no puede borrar ni modificar `ProcessHistory` (extiende `p18-1`).
5. Concurrencia: dos workers no ejecutan el mismo job (prueba con dos clientes y `SKIP LOCKED`).
6. Caída a mitad de paso: al reiniciar, el job con lease vencido se retoma y la capacidad no duplica efectos (idempotencia).
7. PR-01 en `SHADOW` contra pedidos reales de prueba: cero desvíos en los caminos felices y un desvío esperado por cada defecto conocido del mapa F1.
8. `order-integrity` (INV-1, 2, 3, 4, 7) sigue en verde con el motor en `ON`.

## 10. Fases (cada una es un PR aparte, con aprobación)

| Fase | Entregable | Necesita |
|---|---|---|
| 0 | Esta spec + D1 + F1 aprobadas | Owner |
| 1 | Tablas del motor (categoría A) + publicación desde `DevProcesoVersion` + validador de perfil | D1, D2, y la fase 2 del renombre `businessId` (D1 §4.4) |
| 2 | Runtime 0.1 + registro con capacidades de PR-01 + worker + outbox. Todo en `SHADOW` | Fase 1 |
| 3 | Perfil 0.2 (timers). Reemplazo de `order-deadline` y vencimiento de checkout | Fase 2 |
| 4 | PR-01 en `ON` para un negocio piloto | Fase 3 + desvíos de PR-01 corregidos |
| 5 | PR-02, PR-03, PR-05… con las correcciones de tablas (categoría B de D1) | Por proceso |

## 11. Qué aprueba el Owner

1. El alcance y el perfil 0.1/0.2 (§5).
2. El modelo de datos (§3), con `businessId`.
3. Que la fase 1 elija la librería de parseo BPMN y el lenguaje de condiciones, y los presente antes de escribir el runtime.
4. Las fases (§10).
5. Que el motor se prueba primero en `SHADOW`.
