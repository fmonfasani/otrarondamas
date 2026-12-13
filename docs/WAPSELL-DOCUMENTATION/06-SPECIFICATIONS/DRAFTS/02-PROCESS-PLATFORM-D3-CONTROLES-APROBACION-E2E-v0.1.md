# D3 — Plan: controles y validaciones del motor BPMN para aprobar cada proceso de punta a punta (v0.1)

- **Estado:** borrador para aprobación del Owner. No autoriza código, migraciones ni cambios en producción.
- **Depende de:** D1 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md`), D2 (`06-SPECIFICATIONS/DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`) y F1 (`04-ASIS/15-PROCESS-PLATFORM-F1-MAPA-DE-PROCESOS-2026-12-13.md`).
- **Regla de este documento:** cada afirmación sobre el código cita archivo y línea en `otrarondamas` (rutas de la API relativas a `apps/api/src/`). Lo que no verifiqué dice **NO VERIFICADO**. Lo que es propuesta dice **propuesta**.

## 0. Objetivo

Que cada proceso del ERP (catálogo PR-01 a PR-16 de F1 §1) tenga un conjunto de controles declarado junto a su BPMN, que esos controles corran solos, que sus resultados queden registrados, y que "aprobado de punta a punta" sea un estado medible de una versión del proceso, no una opinión.

## 1. Qué existe hoy (verificado)

| Pieza | Dónde | Qué hace | Límite |
|---|---|---|---|
| Máquina de estados del pedido | `orders/order-states.ts:23-36` (`NEXT_STATES`), `:39-41` (`CANCELLABLE_STATES`), `:44-46` (`ASSIGNABLE_STATES`), `:52-54` (`stockLeaves`), `:57-59` (`stockReturns`) | Define a dónde puede ir un pedido desde cada estado | Solo PR-01 |
| Guarda de transición | `orders/orders.service.ts:414-418` | Rechaza un cambio que no está en `NEXT_STATES` | Solo en `updateStatus` |
| Compare-and-set del estado | `orders/orders.service.ts:424`, `:559`, `:616` (`updateMany where estado`) | Evita que dos cambios simultáneos pisen el estado | Patrón por servicio, no centralizado |
| Invariantes de PR-01 | `process-intelligence/order-integrity.service.ts:10-17`; `check()` en `:44`; INV-2 `:65`, INV-4 `:106`, INV-1 `:130-137`, INV-3 `:146`, INV-7 `:176` | Chequeo de solo lectura por negocio, con el cliente con RLS (`:7-8`) | Cubre pedido, venta, pago, stock y referencias de caja. INV-5 e INV-6 no existen (ver §4.7) |
| Event log del pedido | `process-intelligence/order-event-log.ts:48-86`; conteo de transiciones `:89-97` | Rearma el recorrido de cada pedido desde `Pedido.createdAt` y `AuditLog` | Solo PR-01; la creación del pedido no deja auditoría (F1 1-d) |
| Reporte por negocio | `process-intelligence/process-report.ts:17-37`; CSV `:42-58` | Junta violaciones y log | Resultado solo en memoria |
| CLI de chequeo | `process-intelligence/process-check.cli.ts:1-9`, recorre negocios en `:23-34`, código de salida `:39`, `:47` | Corre todo a mano e imprime JSON | Nada lo agenda: ningún workflow ni script de `package.json` lo llama; fuera de su módulo solo aparece en `prisma/system-client-allowlist.json` (búsqueda en `apps/api`, `scripts` y `.github`). El resultado no se guarda |
| Prueba de integración | `apps/api/test/integration/p29-invariantes-pedido.integration-spec.ts:11-13`; violación plantada y detectada en `:205-233` | Prueba los flujos reales y que el chequeo atrapa una violación | Corre en CI con todas las suites de integración (`.github/workflows/b4-verification.yml:136`, `:147`), sobre datos de prueba, no de producción |
| Otras validaciones en servicios | `sales/sales.service.ts:412`, `:417`, `:490` (`PAGO_EXCEDE_SALDO`); `purchases/purchases.service.ts:448` (pago mayor al saldo); `cash-register/cash-register.service.ts:338` (cierre bloqueado sin autorización) | Precondiciones sueltas dentro de cada servicio | No hay catálogo ni registro de cuándo rechazan |

**Conclusión:** hay una base buena para PR-01 (estados, invariantes, log y prueba). Lo que falta es lo mismo para los otros procesos, un lugar donde guardar resultados, algo que los corra solo y una definición de aprobado.

## 2. Modelo de controles (propuesta)

Cada control tiene un id `CTL-<proceso>-<n>`, un tipo, un lugar donde corre, una severidad y una prueba que lo demuestra.

| Tipo | Cuándo corre | Dónde | Si falla | Ejemplo que ya existe |
|---|---|---|---|---|
| **C1 Precondición** | Antes de escribir | Dentro de la capacidad ERP (D2 §6.2) | Rechaza el paso; no hay cambio | `orders.service.ts:414-418` |
| **C2 Guarda de gateway** | Al decidir el camino | Condición del gateway en el BPMN (perfil D2 §5) | En `SHADOW`: `DESVIO` si el camino real difiere del previsto. En `ON`: el motor elige el camino | `stockLeaves` decide retiro o envío (`order-states.ts:52-54`) |
| **C3 Postcondición** | Después de escribir, en la misma transacción | Dentro de la capacidad | Rollback del paso | El compare-and-set que exige `count = 1` (`orders.service.ts:424`) |
| **C4 Invariante** | Periódico y después de cada paso del motor | Job del worker (D2 §6.4) | Incidente `VIOLACION` | INV-1, 2, 3, 4, 7 (`order-integrity.service.ts:10-17`) |
| **C5 Plazo** | Al vencer un timer | Timer del perfil 0.2 (D2 §5) | Camino de vencimiento + registro del motivo | `ACCEPT_MINUTES` (`order-states.ts:4`), `CHANGE_ANSWER_HOURS` (`:7`) |
| **C6 Aprobación humana** | Antes de un paso sensible | User Task asignada por permiso (D2 §7.2) | El proceso espera | El arqueo con diferencia hoy bloquea el cierre (`cash-register.service.ts:338`), pero la autorización no es una tarea |

Severidad: **BLOQUEA** (C1, C3, C6), **INCIDENTE** (C4, C2 en sombra) y **AVISO** (métricas, como tiempo de aceptación).

Regla: un control C4 nunca escribe en el ERP. Igual que hoy (`order-integrity.service.ts:7-8`), lee con el cliente con RLS del negocio.

## 3. Cómo se registran

1. **Catálogo de controles en código** (propuesta), como el registro de capacidades de D2 §6.2: id, tipo, proceso, descripción, consulta o función, severidad y prueba asociada. `OrderIntegrityService` pasa a ser el primer módulo del catálogo, sin cambiar su lógica.
2. **Cada versión de proceso declara sus controles.** `ProcessVersion` (D2 §3) guarda la lista de ids de control que la versión exige. El hash de la versión (SHA-256 completo, D2 §3 punto 3) cubre el XML y esa lista, así un cambio de controles es una versión nueva.
3. **Resultados de las corridas** (propuesta de tabla nueva, categoría A de D1, con `businessId` según la regla 8 de D1 §5): `ProcessCheckRun` con `businessId`, `definitionKey`, `versionHash`, `controlId`, `at`, `resultado` (`OK` / `FALLA`), `casosRevisados`, `casosConFalla` y hasta 20 ids de ejemplo. Sin datos personales, igual que el reporte actual (`process-report.ts:4-7`).
4. **Fallas como incidentes.** `ProcessIncident` (D2 §3, §6.5) con tipo `VIOLACION` (C4), `DESVIO` (C2 en sombra o recorrido que no está en el BPMN) o `FALLO` (job agotado). Estados: `ABIERTO` → `EXPLICADO` (con motivo y defecto de F1 asociado) → `CORREGIDO` (con el PR que lo arregla) o `ACEPTADO` (el Owner decide convivir con él). Cada cambio de estado del incidente queda en `ProcessHistory` con quién y cuándo.
5. **Auditoría.** `recordAudit` (`auditoria/audit-catalog.ts:285`) sigue registrando las entidades ERP. `ProcessHistory` guarda el id del control que bloqueó o aprobó un paso.

## 4. Controles por proceso

Los defectos (1-a, 2-b…) son los de F1. Cada defecto conocido se convierte en un control que hoy **falla** y debe pasar a verde con la corrección.

### 4.1 PR-01 Pedido a cobro (+ PR-09 Checkout)

| Id | Tipo | Control | Base en el código |
|---|---|---|---|
| CTL-01-1 | C1 | La transición está en `NEXT_STATES` | `order-states.ts:23-36`; `orders.service.ts:414-418` |
| CTL-01-2 | C1 | `ASIGNADO` solo por asignación a repartidor | `order-states.ts:17-19`; `deliveries.assign` (D2 §6.2) |
| CTL-01-3 | C1 | Cancelar solo desde `CANCELLABLE_STATES` | `order-states.ts:39-41` |
| CTL-01-4 | C1 | Un envío avanza solo por el repartidor | `orders.service.ts:419-422` |
| CTL-01-5 | C3 | El compare-and-set cambió exactamente una fila | `orders.service.ts:424`, `:559`, `:616` |
| CTL-01-6 | C2 | Retiro o envío: dónde sale el stock | `order-states.ts:52-54` |
| CTL-01-7 | C2 | Tras entrega fallida: reintento, retiro o cancelación | `order-states.ts:31`, `:57-59` |
| CTL-01-8 | C5 | Aceptación en 3 minutos; si vence, `CANCELADO` con motivo `vencido` en el historial | `order-states.ts:4`; `order-deadline.service.ts:67`; F1 1-c (decidido) |
| CTL-01-9 | C5 | Respuesta del cliente al cambio en 24 h | `order-states.ts:7` |
| CTL-01-10 | C5 | Checkout vence a los 30 minutos | `store.service.ts:376-458`; `payments/mercadopago/mercadopago-checkout.service.ts:125` |
| CTL-01-11 a 15 | C4 | INV-1, INV-2, INV-3, INV-4, INV-7 | `order-integrity.service.ts:130-137`, `:65`, `:146`, `:106`, `:176` |
| CTL-01-16 | C4 | **Propuesta:** todo pedido pagado que termina `CANCELADO` o `RECHAZADO` tiene su reembolso encolado | Falla hoy si el proceso cae entre los dos pasos (F1 1-a, 1-b, **deducido**) |
| CTL-01-17 | C4 | **Propuesta:** un checkout `VENCIDO` que se pagó queda registrado como `DESVIO` | F1 1-g; `store.service.ts:470-475` |
| CTL-01-18 | C4 | **Propuesta:** todo pedido tiene evento de creación en el historial | F1 1-d |

### 4.2 PR-02 Devoluciones y reembolsos

| Id | Tipo | Control | Base |
|---|---|---|---|
| CTL-02-1 | C3 | `authorize` cambió exactamente una fila | Falta hoy: `devoluciones.service.ts:454` (F1 2-b) |
| CTL-02-2 | C3 | El cambio por otro producto crea venta y cobro en la misma transacción | Falta hoy: `devoluciones.service.ts:914`, `:1007` (F1 2-c) |
| CTL-02-3 | C4 | Ninguna devolución queda en `PENDIENTE_MANUAL` sin salida más de N días | F1 2-d |
| CTL-02-4 | C4 | Un reembolso `FALLIDO` es un incidente abierto | `payments/mercadopago/order-refunds.service.ts:187` (F1 2-e) |
| CTL-02-5 | C4 | Cancelar o rechazar no termina en el mismo estado que una devolución pagada | F1 2-a |
| CTL-02-6 | C4 | INV-4 cubre el stock que vuelve | El chequeo de lotes incluye devoluciones (auditoría fase 0, `13-AUDIT/PROCESS-PLATFORM-FASE-0-AUDITORIA-2026-12-07.md:690`) |
| CTL-02-7 | C4 | **Propuesta:** lo reembolsado de una venta no supera lo cobrado | **NO VERIFICADO** si el servicio ya lo impide |

### 4.3 PR-03 Caja

| Id | Tipo | Control | Base |
|---|---|---|---|
| CTL-03-1 | C6 | Arqueo con diferencia sobre el umbral: autorización como User Task con permiso | `cash-register.service.ts:338` (hoy bloquea, sin tarea); F1 3-a, 3-e |
| CTL-03-2 | C1 | Quien recibe la caja se autentica | F1 3-b (`cash-register.service.ts:158-172`) |
| CTL-03-3 | C3 | Autorización y arqueo en la misma transacción | F1 3-c (`:280` frente a `:292`) |
| CTL-03-4 | C1 | Umbral de diferencia por negocio | F1 3-d (`:22`) |
| CTL-03-5 | C4 | INV-7 | `order-integrity.service.ts:176` |
| CTL-03-6 | C4 | **Propuesta:** el saldo de cierre se explica por apertura más movimientos | **NO VERIFICADO** cómo calcula hoy el saldo `cash-register.service.ts` |

### 4.4 PR-04 Venta en mostrador

| Id | Tipo | Control | Base |
|---|---|---|---|
| CTL-04-1 | C1 | Pago no mayor al saldo | `sales.service.ts:412`, `:417`, `:490` |
| CTL-04-2 | C3 | Número de venta único | F1 4-a (D1 T-1) |
| CTL-04-3 | C3 | Reintento con la misma clave devuelve la venta existente | F1 4-b (`sales.service.ts:183-196`) |
| CTL-04-4 | C4 | INV-2 | `order-integrity.service.ts:65` |

### 4.5 PR-05 Compras

| Id | Tipo | Control | Base |
|---|---|---|---|
| CTL-05-1 | C1 | Pago no mayor al saldo pendiente | `purchases.service.ts:448`; falla por F1 5-a (**deducido**) |
| CTL-05-2 | C3 | Emisión con transacción y auditoría | F1 5-b |
| CTL-05-3 | C3 | Validación de la recepción dentro de la transacción | F1 5-c |
| CTL-05-4 | C4 | **Propuesta:** todo pago a proveedor tiene su movimiento de caja | F1 5-d; hoy falla por diseño |
| CTL-05-5 | C4 | INV-4 sobre la mercadería recibida y devuelta | Auditoría fase 0 `:690` |

### 4.6 PR-06 a PR-16

Para estos procesos el plan arranca con tres controles iguales para todos, y agrega los específicos cuando se diseñe su BPMN:

1. **C3:** todo cambio de estado usa compare-and-set y revisa `count`.
2. **C4:** el estado es un valor permitido (`CHECK` o enum; D1 T-7).
3. **C4:** todo cambio de estado deja auditoría.

Específicos ya visibles en F1 §3.5 y §3.6: aprobación de legajo que no parte de `RECHAZADO` (PR-07), `verify` de CUIT con compare-and-set (PR-10), envío programado sin doble envío (PR-13).

### 4.7 INV-5 e INV-6

La auditoría registra que no tienen comportamiento que verificar porque `Deuda`, `CuentaCorriente` y `AplicacionPago` no se usan en `apps/api/src` (hallazgo I-08, `13-AUDIT/PROCESS-PLATFORM-FASE-0-AUDITORIA-2026-12-07.md:692`). Su definición exacta no la verifiqué en esta pasada. Dependen de una decisión de producto: si el Owner decide tener cuenta corriente, entran como C4 de PR-04 y PR-05 (y resuelven F1 5-e); si no, esas tablas se marcan sin uso en D1.

## 5. Qué significa "aprobado de punta a punta"

Se aprueba **una versión** de un proceso (su hash), no el proceso en abstracto. Una versión nueva vuelve al nivel 2.

| Nivel | Nombre | Criterios medibles (todos) |
|---|---|---|
| 0 | Mapeado | AS-IS en F1 desde el código; defectos listados con archivo y línea |
| 1 | Diseñado | TO-BE publicado con hash; pasa el validador del perfil (D2 §9.1); el 100 % de las transiciones del estado de la entidad (para PR-01, las 29 de `order-states.ts:24-35`) está en el BPMN o marcada como eliminada a propósito; cada Service Task apunta a una capacidad existente; cada defecto de F1 tiene un control |
| 2 | Probado | En CI, una prueba de integración por camino feliz y una por control, que planta la falla y ve que el control la detecta (el patrón de P29, `p29-invariantes-pedido.integration-spec.ts:205-233`); todas en verde |
| 3 | Sombra limpia | En `SHADOW` (D2 §8) durante D días y C casos cerrados en los negocios piloto: 0 `VIOLACION` abiertas; 0 `DESVIO` sin explicar; cada `DESVIO` explicado está `CORREGIDO` o `ACEPTADO` por el Owner; cada control corrió al menos una vez por día con resultado guardado |
| 4 | Aprobado | El Owner firma la versión (User Task con permiso; queda en `ProcessHistory` con quién y cuándo). Habilita `ON` en un negocio piloto (D2 §10 fase 4) |
| 5 | En producción | Mismos controles en `ON`. Una `VIOLACION` nueva abre incidente y avisa; el Owner decide si vuelve a `SHADOW` (no requiere deploy, D2 §8) |

**Valores a decidir (propuesta inicial):** D = 14 días, C = 200 casos cerrados por proceso, 1 negocio piloto. El número de casos depende del volumen real, que **NO VERIFIQUÉ** en producción.

Un tablero por proceso muestra el nivel, los controles en verde y en rojo, y los incidentes abiertos. Sale de `ProcessCheckRun` y `ProcessIncident`.

## 6. Cómo encaja con `SHADOW` y `ON`

| | `OFF` | `SHADOW` | `ON` |
|---|---|---|---|
| C1 Precondición | El código actual | El código actual | La capacidad (el mismo método, D2 §6.2) |
| C2 Gateway | No corre | El motor calcula el camino y lo compara con el real; si difieren, `DESVIO` | El motor decide |
| C3 Postcondición | El código actual | El código actual | La capacidad, en la transacción del paso |
| C4 Invariante | Job periódico (desde el paso 1 de §7) | Periódico y después de cada cambio de estado | Igual |
| C5 Plazo | `setInterval` actual | El motor calcula el vencimiento y lo compara con el real | Timer del motor (D2 fase 3) |
| C6 Aprobación | No existe | Se registra si hubo o no aprobación | User Task obligatoria |

En `SHADOW` el motor no escribe en el ERP (D2 §8). Por eso los controles C1 y C3 nuevos (los que hoy faltan, como CTL-02-1) se agregan al código del ERP como correcciones normales, con su prueba, antes o durante la sombra.

## 7. Orden para avanzar

Cada paso es un PR aparte con aprobación. Ninguno corre migraciones en producción sin el sí del Owner.

| Paso | Qué | Necesita | Resultado |
|---|---|---|---|
| 0 | Aprobar D1, D2, F1 y este D3 | Owner | Plan cerrado |
| 1 | Línea base: correr el chequeo actual (`process-check.cli.ts`) una vez en producción, solo lectura | Sí del Owner; lo corre el Owner o con su autorización | Cuántas violaciones hay hoy por negocio |
| 2 | Catálogo de controles en código + `ProcessCheckRun` + job diario de solo lectura que reemplaza la corrida manual | Paso 0; tabla nueva categoría A | PR-01 en nivel 0 con resultados guardados |
| 3 | Pruebas de los controles de PR-01 que hoy fallan (CTL-01-16 a 18), con el patrón de P29 | Paso 2 | PR-01 nivel 2 |
| 4 | Fases 0 a 2 del renombre a `businessId` en los dominios de pedidos (D1 §4.4) | D1 aprobada | Base para las FK del motor |
| 5 | Motor fases 1 y 2 (D2 §10) con PR-01 en `SHADOW` en el piloto | Pasos 3 y 4 | Desvíos reales medidos |
| 6 | Corregir los defectos de PR-01 y PR-09 (F1 §4 punto 1) hasta sombra limpia | Paso 5 | PR-01 nivel 3, firma, nivel 4 y `ON` en el piloto |
| 7 | PR-02, luego PR-03 y PR-05, luego PR-04 y PR-13 (orden de F1 §4) | Paso 6 por proceso | Cada uno sube de nivel con los mismos criterios |
| 8 | PR-06 a PR-12 con los tres controles comunes (§4.6) | Paso 7 | Nivel 2 o 3 |
| 9 | Decisión I-08 y, si corresponde, INV-5 e INV-6 | Owner | Cierre de PR-04 y PR-05 |

## 8. Decisiones del Owner

1. Los umbrales del nivel 3 (D días, C casos, cuántos negocios piloto).
2. Quién firma una versión: solo el Owner o un permiso canónico.
3. La tabla `ProcessCheckRun` (categoría A de D1).
4. Correr la línea base de solo lectura en producción (paso 1).
5. Ante una `VIOLACION` en `ON`: volver solo a `SHADOW` o avisar y esperar.
6. Cuenta corriente (I-08), que define INV-5 e INV-6.

## 9. Qué no verifiqué

- La definición exacta de INV-5 e INV-6 más allá de la auditoría `:692`.
- Si las devoluciones ya impiden reembolsar más de lo cobrado (CTL-02-7).
- Cómo calcula hoy el saldo de caja `cash-register.service.ts` (CTL-03-6).
- El volumen de pedidos por negocio en producción (umbral C del nivel 3).
- Los permisos exactos de cada controller (ya marcado en D2 §6.2 y F1 §5).
