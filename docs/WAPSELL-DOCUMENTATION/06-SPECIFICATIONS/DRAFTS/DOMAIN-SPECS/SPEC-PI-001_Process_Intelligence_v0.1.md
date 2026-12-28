# SSD-PI-001 — Process Intelligence: del registro de cada proceso al hallazgo explicable

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-PI-001. El archivo conserva el nombre `SPEC-PI-001_Process_Intelligence_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-PI-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-013 (contrato de evento de proceso), ADR-014 (capacidades compartidas; el runtime no ejecuta operaciones críticas solo), D3 de Process Platform (se construye en `otrarondamas`, 2026-12-08), D-SAL-11 **C** (2026-12-15: outbox de D2 y, mientras tanto, reconstrucción desde tablas), D-CASH-20 **C** (2026-12-15: alertas sobre turnos, nunca puntajes sobre personas). Siguen abiertas fuera de este SSD: D1 (enmienda de schema) y D2 (motor BPMN y su outbox) |
| Fecha | 2026-12-19 |
| Dominio | Process Intelligence |
| Se usa en | **Plataforma** (hoy, un comando de solo lectura) y, propuesto, **Panel** del negocio (D-PI-02) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | ORD (pedidos y su auditoría), SAL (ventas), PAY (pagos, checkouts, reembolsos), CASH (turnos), INV (lotes y movimientos), devoluciones, Audit (`AuditLog`), RLS por negocio; futuro: outbox de D2 (BPM) |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-PI-001-bpmn/`](SSD-PI-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual (ProcessEvent, ProcessCase, ProcessMetric, BottleneckFinding, Recommendation) |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (cuatro event logs reconstruidos desde tablas, invariantes INV-1, 2, 3, 4 y 7, comando de control de solo lectura, CSV para herramientas de Process Mining), 4 vistas propuestas, Mermaid, 2 BPMN y decisiones `D-PI-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-PI con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Process Intelligence responde tres preguntas: **qué pasó de verdad en cada proceso**, **dónde el sistema se aparta de sus propias reglas** y **qué conviene mirar o cambiar**.

Analogía: es la caja negra del avión más el mecánico que la lee. Hoy existe la caja negra, armada con lo que el ERP ya escribe, y un control que avisa si algo no cierra. El mecánico que sugiere arreglos todavía no.

Dónde está hoy (verificado en `26c3d9f`):
- **Cuatro event logs reconstruidos, sin tablas nuevas** (`src/process-intelligence/`): pedido (Order to Cash, desde `Pedido.createdAt` y `AuditLog`), turno de caja, venta y pagos (pago, checkout de la tienda y reembolso).
- **Cinco invariantes** verificadas en solo lectura (`OrderIntegrityService`): INV-1, INV-2, INV-3, INV-4 e INV-7. Las INV-5 e INV-6 no aplican porque la cuenta corriente no tiene código (hallazgo I-08 de la auditoría de Fase 0).
- **Un comando de control** (`process-check.cli.ts`) que recorre todos los negocios, imprime un JSON por negocio con casos, eventos, variantes y violaciones, puede escribir los logs en CSV y termina con código 1 si alguna invariante falla. No tiene script en `package.json` ni corre en CI: se ejecuta a mano sobre la build.
- **Sin pantallas, sin API y sin módulo Nest:** ninguna clase de PI está registrada en un módulo; solo la usan el comando y las pruebas.
- **Sin modelos predictivos:** la auditoría del 2026-12-07 contó 4 negocios, 7 pedidos y 2 ventas en producción; Markov, ML y HMM no tienen datos (A2.4).
- **Huecos:** la creación del pedido no deja auditoría (I-06); los intentos rechazados de caja y de pagos no se guardan; `AuditLog` no tiene `correlationId`; no hay outbox (D2 sin aprobar); el módulo `kafka/` existe pero nadie lo importa.

## 3. Contexto del negocio

El dueño de un comercio chico no quiere tableros con fórmulas: quiere saber si su operación cierra (lo cobrado coincide con lo vendido, el stock con lo entregado) y dónde se le traba el día. Por eso ADR-013 ordena primero datos de evento confiables y recién después minería de procesos, Markov y ML. El Owner pidió en 2026-12 la «Process & ERP Intelligence Platform» y el motor BPMN para corregir procesos; PI es la parte que observa y explica, el motor (SPEC-BPM-001, D2) es la parte que orquesta.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| Nadie se entera si un pedido entregado quedó sin venta o un lote no cuadra | Control de integridad que corra solo y avise (D-PI-01) |
| Los logs se reconstruyen desde tablas pensadas para otra cosa | Leer eventos del outbox cuando exista, con el mismo formato (D-PI-03) |
| El negocio no ve nada de esto | Una vista descriptiva honesta, con el tamaño de la muestra a la vista (D-PI-02) |
| Hay poco volumen para predecir | Umbral explícito antes de cualquier modelo (D-PI-05) |
| Riesgo de juzgar personas con datos de proceso | Hallazgos sobre procesos, nunca puntajes sobre personas (BR-PI-008) |

## 5. Alcance funcional y exclusiones

**Incluye:**
- Event logs por proceso (caso, actividad, hora, actor, origen) y su exportación CSV (EXISTENTE).
- Invariantes de integridad entre dominios en solo lectura (EXISTENTE).
- Variantes por proceso y conteo de transiciones (EXISTENTE).
- Tiempos de ciclo, retrabajo y desvíos (PROPUESTO).
- Hallazgos y recomendaciones con aprobación humana (PROPUESTO, D-PI-06).
- Catálogo de procesos observados, incluidos los de la Red (PROPUESTO, D-PI-09).

**Excluye:**
- Orquestar procesos o mover estados: es del motor BPM (SPEC-BPM-001, D2).
- Escribir en tablas de otros dominios: PI nunca escribe datos de negocio.
- Analítica de producto (`AnalyticsEvent`, `src/analytics/`): es de Reportes; hoy su módulo no está importado en ningún otro módulo (§37.1).
- Inventario de procesos de Gestión de Desarrollo (`DevProceso`, Plataforma → Desarrollo → Procesos): describe procesos para planificar, no los mide.
- Puntajes o rankings de personas (D-CASH-20).

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso hoy | Estado |
|---|---|---|---|
| Owner de la plataforma | Corre el control y lee el JSON y los CSV | Acceso al servidor y a la base (no hay permiso de aplicación) | EXISTENTE |
| Dueño o administrador del negocio | Ve sus procesos y hallazgos | `REPORTS_VIEW` (existe en el catálogo canónico) | PROPUESTO (D-PI-02, D-PI-07) |
| Quien aprueba una recomendación | Acepta o descarta | `RECOMMENDATION_APPROVE` (propuesto en v0.1, no existe) | PROPUESTO (D-PI-07 A, aprobada 2026-12-28) |
| Dominios emisores | Escriben sus hechos | — | EXISTENTE (tablas) / PROPUESTO (outbox) |
| Herramienta externa de Process Mining | Importa el CSV | — | EXISTENTE (formato) |

## 7. Contexto del dominio y DDD

PI es un dominio **de lectura**: su lenguaje es caso, actividad, variante, transición, invariante y hallazgo. No tiene agregados transaccionales propios hoy; sus «entidades» son proyecciones calculadas al vuelo. Si en el futuro guarda algo (métricas materializadas, hallazgos, recomendaciones), será dueño solo de eso (D-PI-04).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ORD["Pedidos (ORD)"] -- "Pedido + AuditLog" --> PI["Process Intelligence"]
  SAL["Ventas (SAL)"] -- "Venta, Pago, Devolución" --> PI
  PAY["Pagos (PAY)"] -- "Pago, CheckoutPedido, Reembolso" --> PI
  CASH["Caja (CASH)"] -- "Apertura, Movimiento, Arqueo, Cierre" --> PI
  INV["Inventario (INV)"] -- "Lote, MovimientoStock" --> PI
  BPM["Motor BPM (D2)"] -. "ProcessOutbox (PROPUESTO)" .-> PI
  PI -. "hallazgos (PROPUESTO)" .-> RPT["Reportes"]
  PI -. "recomendaciones con aprobación (PROPUESTO)" .-> OWN["Dueño del negocio"]
```

Relación: PI es **conformista** con cada dominio fuente (lee sus tablas tal como están) hasta que exista el outbox; ahí pasa a **consumidor de un contrato publicado** (ADR-013).

## 9. Dependencias con otros dominios

| Dominio | Qué lee PI | Cómo | Estado |
|---|---|---|---|
| ORD | `Pedido` (id, estado, `createdAt`), `PedidoItem`, `AuditLog` de `Pedido` | Cliente con RLS por negocio | EXISTENTE |
| SAL | `Venta`, `Pago` aprobados y cancelados, `DevolucionCliente` | ídem | EXISTENTE |
| PAY | `Pago`, `CheckoutPedido`, `ReembolsoPedido`, `Reembolso` | ídem | EXISTENTE |
| CASH | `Caja.umbralDiferencia`, `AperturaCaja`, `MovimientoCaja`, `ArqueoCaja` con autorización o rechazo, `CierreCaja` | ídem | EXISTENTE |
| INV | `Lote`, `MovimientoStock` | ídem | EXISTENTE |
| Proveedores | `PagoProveedor` (INV-7, D-CASH-23) | ídem | EXISTENTE |
| BPM | `ProcessOutbox` | Contrato de evento | PROPUESTO (D2) |
| Red | Event logs de cada módulo (RED-000 §14) | Mismo patrón | PROPUESTO (D-PI-09) |

## 10. Glosario

| Término | Significado |
|---|---|
| Caso | Una ejecución de un proceso: un pedido, un turno de caja, una venta, un pago |
| Actividad | Un paso registrado del caso (por ejemplo, `CONFIRMADO` o `CASH-A08 Arqueo`) |
| Event log | Lista de (caso, actividad, hora, actor, origen) que leen las herramientas de Process Mining |
| Variante | La secuencia de actividades de un caso; casos con la misma secuencia comparten variante |
| Transición | Par actividad anterior → actividad siguiente; su conteo es la base de una matriz de Markov |
| Invariante | Regla que siempre debe cumplirse entre datos de dominios distintos (INV-1…7) |
| Hallazgo | Un desvío detectado y explicado (PROPUESTO) |
| Nota | Fila de auditoría del pedido sin estado nuevo: explica el paso, no es una transición |

## 11. Procesos AS-IS

| ID | Proceso observado | Caso | Fuentes | Archivo | Estado |
|---|---|---|---|---|---|
| PR-01 | Order to Cash (pedido online) | `Pedido.id` | `Pedido.createdAt` abre el caso con `RECIBIDO`; cada fila de `AuditLog` con `valoresPosteriores.estado` es una transición | `order-event-log.ts` | EXISTENTE (PR #408) |
| PR-03 | Turno de caja | `AperturaCaja.id` | Apertura, movimientos (también los automáticos de ventas y devoluciones), arqueos con autorización o rechazo, cierre | `cash-event-log.ts` | EXISTENTE |
| PR-SAL-01 | Venta | `Venta.id` | Venta reconocida o anulada, pagos, «cobrada» cuando los pagos aprobados cubren total + envío, devoluciones | `sales-event-log.ts` | EXISTENTE |
| PR-PAY-01, 03, 04, 05, 06 | Pagos | `Pago.id`, `CheckoutPedido.id`, `ReembolsoPedido.id` o `Reembolso.id` | Registro, notificación, aprobación, falla, reasignación a la venta, cancelación, reembolso; checkout creado y vencido; reembolso pedido, hecho o fallido | `payments-event-log.ts` | EXISTENTE |
| PR-02 | Devolución → reembolso | — | Partes en ventas (`SalesSaleReturned`) y en pagos (reembolso) | — | Parcial |
| — | Compras | `Compra.id` | — | — | Sin log (A2.3: insuficiente, no verificado) |
| P-PI-01 | Control de integridad | Una corrida | Todos los anteriores más las invariantes | `process-check.cli.ts`, `order-integrity.service.ts`, `process-report.ts` | EXISTENTE |

Flujo del control (P-PI-01, EXISTENTE):
1. El Owner compila y corre el comando, con o sin `--log`, `--cash-log`, `--sales-log`, `--payments-log`.
2. El comando lista los negocios y, por cada uno, abre el cliente con RLS de ese negocio.
3. Arma los cuatro logs, cuenta casos, eventos y variantes, y verifica las invariantes.
4. Imprime un JSON por negocio; si pidió CSV, los escribe.
5. Termina con código 1 si hubo alguna violación, 2 si falló, 0 si todo cerró.

## 12. Procesos TO-BE

| ID | Proceso | Cambio | Decisión |
|---|---|---|---|
| P-PI-01 | Control de integridad | Corre solo, de solo lectura, y avisa al Owner si falla | D-PI-01 |
| P-PI-02 | Del evento al log | Lee el `ProcessOutbox` de D2 cuando exista; mientras tanto sigue reconstruyendo | D-PI-03 |
| P-PI-03 | Del log al hallazgo | Tiempos de ciclo, retrabajo, variantes raras y desvíos contra el BPMN del proceso | D-PI-04, D-PI-05 |
| P-PI-04 | Del hallazgo a la recomendación | Propuesta explicada; una persona la acepta o la descarta; nunca se ejecuta sola | D-PI-06 |
| P-PI-05 | Alta de un proceso nuevo | Cada módulo agrega su event log y su bandera al comando (patrón de RED-000 §14) | D-PI-09 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-PI-01 | Control de integridad | El Owner (hoy) o un horario (D-PI-01) | JSON por negocio, CSV opcionales, código de salida | EXISTENTE |
| P-PI-01.1 | Armar el log de pedidos | P-PI-01 | `OrderEvent[]` | EXISTENTE |
| P-PI-01.2 | Armar el log de caja | P-PI-01 | `CashEvent[]` y variantes | EXISTENTE |
| P-PI-01.3 | Armar el log de ventas | P-PI-01 | `SalesEvent[]` y variantes | EXISTENTE |
| P-PI-01.4 | Armar el log de pagos | P-PI-01 | `PaymentsEvent[]` y variantes | EXISTENTE |
| P-PI-01.5 | Verificar invariantes | P-PI-01 | `Violation[]` | EXISTENTE |
| P-PI-02 | Consumir el outbox | Evento nuevo | Log incremental | PROPUESTO |
| P-PI-03 | Calcular métricas | Horario | Métricas por proceso y ventana | PROPUESTO |
| P-PI-04 | Proponer recomendación | Hallazgo | Recomendación pendiente de aprobación | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Escenario principal | Alternativos |
|---|---|---|---|---|
| CU-PI-01 | Verificar que la operación cierra | Owner | Corre el control; todo da 0 | Una invariante falla: el JSON trae `detalle` con el id y la explicación |
| CU-PI-02 | Exportar a una herramienta de Process Mining | Owner | Pide `--log`; importa el CSV (caso, actividad, hora) | Proceso sin casos: CSV solo con encabezado |
| CU-PI-03 | Ver cómo corren mis pedidos | Dueño | Ve variantes y tiempos con la cantidad de casos | Pocos casos: aviso de muestra chica (PROPUESTO) |
| CU-PI-04 | Atender un hallazgo | Dueño | Lee la explicación y acepta o descarta la recomendación | Sin permiso: no la ve (PROPUESTO) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-PI-01 | Como Owner quiero saber cada semana si algún negocio rompe una invariante, sin tener que acordarme de correr nada | Dado un control programado, cuando una invariante falla, recibo un aviso con el negocio y la invariante, sin datos personales (D-PI-01) |
| HU-PI-02 | Como Owner quiero el log de pedidos en CSV para abrirlo en una herramienta de Process Mining | El CSV tiene `empresa_id,case_id,activity,from_state,timestamp,actor_id,source` y ningún monto ni texto libre (EXISTENTE) |
| HU-PI-03 | Como dueño quiero ver por dónde pasan mis pedidos y cuánto tardan | Veo variantes y tiempos con el número de casos al lado; con menos de N casos dice que es una muestra chica (D-PI-02) |
| HU-PI-04 | Como dueño quiero que me sugieran mejoras, pero decidir yo | Ninguna recomendación cambia nada hasta que la acepto (D-PI-06) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-PI-001 | PI solo lee: ninguna consulta del control escribe en la base | `process-check.cli.ts:10`, `order-integrity.service.ts:8` | EXISTENTE |
| BR-PI-002 | Cada negocio se lee con el cliente con RLS de ese negocio | `CompanyScopedPrismaService.forCompany` en los cuatro servicios | EXISTENTE |
| BR-PI-003 | Los logs y los CSV no llevan montos ni texto libre (un motivo de cancelación puede tener datos personales) | `process-report.ts:11-14`, `:93`, `:131`, `:175` | EXISTENTE |
| BR-PI-004 | Una fila de auditoría del pedido sin estado nuevo es una nota del paso actual, no una transición | `order-event-log.ts:5-7` | EXISTENTE |
| BR-PI-005 | Todo caso de pedido empieza en `RECIBIDO` con la hora de `Pedido.createdAt` | `order-event-log.ts` (`buildOrderEventLog`) | EXISTENTE |
| BR-PI-006 | El control termina con código 1 si cualquier negocio tiene una violación | `process-check.cli.ts` | EXISTENTE |
| BR-PI-007 | «Venta cobrada» es el momento en que los pagos aprobados cubren total + envío | `sales-event-log.ts:7` | EXISTENTE |
| BR-PI-008 | Los hallazgos son sobre procesos o turnos, nunca puntajes sobre personas | D-CASH-20 C | EXISTENTE (decisión) |
| BR-PI-009 | Ninguna recomendación se ejecuta sin aprobación humana | ADR-014, SPEC-PI-001 v0.1 regla 1 | PROPUESTO |
| BR-PI-010 | Toda métrica muestra su fórmula, su ventana y el número de casos | SPEC-PI-001 v0.1 §11 | PROPUESTO |
| BR-PI-011 | No se usan Markov, ML ni HMM por debajo del umbral de volumen | A2.4, A2.5 #4 | PROPUESTO (D-PI-05) |

### Invariantes que verifica el control (EXISTENTE, `order-integrity.service.ts`)

| ID | Regla |
|---|---|
| INV-1 | Un pedido `ENTREGADO` tiene exactamente una venta; ningún otro pedido tiene venta |
| INV-2 | Los pagos `APROBADO` de una venta no superan total + envío, y todo pago aprobado de un pedido entregado está en la venta de ese pedido |
| INV-3 | Lo que un pedido tiene afuera del negocio (salidas menos regresos) es igual a sus ítems en `EN_CAMINO` y `ENTREGADO`, y cero en los demás estados |
| INV-4 | Un lote tiene sus entradas menos sus salidas de `MovimientoStock` |
| INV-7 | Toda referencia de un movimiento de caja nombra una venta, un pago, una devolución de cliente o un pago a proveedor del mismo negocio |

## 17. Validaciones y excepciones

| Situación | Qué pasa hoy | Estado |
|---|---|---|
| Un negocio sin caja | El log de caja sale vacío | EXISTENTE |
| Auditoría de un pedido que ya no está en la lista | Se ignora | EXISTENTE |
| Arqueo con diferencia | «Diferencia detectada» usa el umbral que el negocio tiene hoy, no el que tenía ese día | EXISTENTE (límite documentado) |
| Intento rechazado de caja o de pago a mano | No se guarda en ninguna parte: no aparece en el log | EXISTENTE (límite, D-PI-08) |
| Hora de un pago del proveedor de pagos aprobado, cancelado o reembolsado | Es la última actualización de la fila, no el momento exacto | EXISTENTE (límite) |
| Error de conexión | Código de salida 2 | EXISTENTE |
| Evento fuera de orden o repetido (outbox) | Deduplicar por id de evento y ordenar por hora del hecho | PROPUESTO |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class OrderEvent {
    caseId
    activity
    from
    at
    actorId
    source
    motivo
  }
  class CashEvent {
    caseId
    activity
    at
    actorId
    source
  }
  class SalesEvent {
    caseId
    activity
    detail
    at
    actorId
    source
  }
  class PaymentsEvent {
    caseId
    activity
    detail
    at
    actorId
    source
  }
  class Violation {
    invariant
    id
    detail
  }
  class BusinessReport {
    businessId
    pedidos
    eventos
    violaciones
    detalle
  }
  BusinessReport "1" --> "*" Violation
  BusinessReport ..> OrderEvent : cuenta
```

Las clases de arriba son tipos de TypeScript, **no tablas** (EXISTENTE). Los agregados de v0.1 (`ProcessCase`, `ProcessVariant`, `ProcessMetric`, `AnomalyFinding`, `Recommendation`) quedan DESCARTADOS por ahora (D-PI-04 A, aprobada 2026-12-28: se calcula al vuelo hasta que el volumen lo pida).

## 19. Modelo de datos conceptual y lógico

- **Hoy:** PI no tiene tablas. Todo se calcula al leer.
- **Fuente principal del log de pedidos:** `AuditLog` (`businessId`, `usuarioId`, `accion`, `entidadAfectada`, `entidadId`, `valoresAnteriores` y `valoresPosteriores` en JSON, `motivo`, `createdAt`). No tiene `correlationId` ni `causationId` y su retención no está definida (A2.3).
- **Propuesto:** leer el `ProcessOutbox` de D2 con el sobre de ADR-013 (negocio, entidad, proceso, tipo de evento, estado anterior y nuevo, actor, hora, correlación, versión del proceso y resultado).
- **Pendiente:** si se materializan métricas, hallazgos y recomendaciones (D-PI-04).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  PEDIDO ||--o{ AUDIT_LOG : "entidadId"
  PEDIDO ||--o| VENTA : "pedidoId"
  VENTA ||--o{ PAGO : "ventaId"
  APERTURA_CAJA ||--o{ MOVIMIENTO_CAJA : "aperturaCajaId"
  APERTURA_CAJA ||--o{ ARQUEO_CAJA : "aperturaCajaId"
  APERTURA_CAJA ||--o| CIERRE_CAJA : "cierre"
  LOTE ||--o{ MOVIMIENTO_STOCK : "loteId"
  EMPRESA ||--o{ PROCESS_OUTBOX : "PROPUESTO D2"
```

| Fuente | Campo que usa PI | Para qué | Estado |
|---|---|---|---|
| `Pedido` | `id`, `createdAt`, `estado` | Caso, inicio, INV-1 y 3 | EXISTENTE |
| `AuditLog` | `entidadId`, `accion`, `usuarioId`, `createdAt`, `valoresAnteriores.estado`, `valoresPosteriores.estado`, `motivo` | Transiciones y notas | EXISTENTE |
| `Venta` | `id`, `total`, `costoEnvio`, `pedidoId`, `anuladaAt` | Caso de venta, INV-1 y 2 | EXISTENTE |
| `Pago` | `id`, `estado`, `monto`, `ventaId`, `pedidoId`, `medio` | Caso de pago, INV-2 | EXISTENTE |
| `CheckoutPedido` | `id`, `estado`, `createdAt`, `venceAt` | Checkout creado y vencido | EXISTENTE |
| `AperturaCaja`, `CierreCaja`, `MovimientoCaja`, `ArqueoCaja` | ids, usuarios, horas, `tipo`, `diferencia`, autorización o rechazo | Caso de turno | EXISTENTE |
| `MovimientoStock`, `Lote` | `referenciaId`, `loteId`, `tipoMovimiento`, `cantidad` | INV-3 y 4 | EXISTENTE |
| `MovimientoCaja.referenciaId` | texto sin clave foránea (I-01) | INV-7 | EXISTENTE |

Los montos se leen para verificar invariantes, pero **no salen** en los logs ni en los CSV (BR-PI-003).

## 21. Estados y transiciones

### 21.1 Corrida del control (EXISTENTE)

```mermaid
stateDiagram-v2
  [*] --> Leyendo
  Leyendo --> SinViolaciones: todo cierra
  Leyendo --> ConViolaciones: alguna invariante falla
  Leyendo --> Error: falla de conexión
  SinViolaciones --> [*]: código 0
  ConViolaciones --> [*]: código 1
  Error --> [*]: código 2
```

### 21.2 Recomendación (PROPUESTO, D-PI-06)

```mermaid
stateDiagram-v2
  [*] --> Propuesta
  Propuesta --> Aceptada: una persona la acepta
  Propuesta --> Descartada: una persona la descarta
  Propuesta --> Vencida: los datos cambiaron
  Aceptada --> [*]
  Descartada --> [*]
  Vencida --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Process Intelligence — contexto
  Person(owner, "Owner de la plataforma")
  Person(duenio, "Dueño del negocio", "PROPUESTO")
  System(sys, "Wapsell", "ERP y App Cliente")
  System_Ext(pm, "Herramienta de Process Mining", "Importa CSV")
  Rel(owner, sys, "Corre el control")
  Rel(sys, pm, "CSV de logs")
  Rel(duenio, sys, "Ve procesos y hallazgos")
```

```mermaid
C4Container
  title Process Intelligence — contenedores
  Container(cli, "Comando de control", "Node, sobre la build", "process-check.cli.ts")
  Container(api, "API", "NestJS", "Dominios que escriben")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Tablas de los dominios y AuditLog")
  Container(outbox, "ProcessOutbox", "Tabla", "PROPUESTO (D2)")
  Rel(api, db, "Escribe")
  Rel(cli, db, "Lee por negocio")
  Rel(api, outbox, "Hechos confirmados (PROPUESTO)")
  Rel(cli, outbox, "Lee (PROPUESTO)")
```

```mermaid
C4Component
  title Process Intelligence — componentes
  Container_Boundary(pi, "src/process-intelligence") {
    Component(cli, "process-check.cli", "Comando", "Recorre negocios")
    Component(oi, "OrderIntegrityService", "Servicio", "INV-1, 2, 3, 4, 7 y log de pedidos")
    Component(cp, "CashProcessService", "Servicio", "Log de caja")
    Component(sp, "SalesProcessService", "Servicio", "Log de ventas")
    Component(pp, "PaymentsProcessService", "Servicio", "Log de pagos")
    Component(rep, "process-report", "Funciones", "JSON y CSV")
  }
  Rel(cli, oi, "")
  Rel(cli, cp, "")
  Rel(cli, sp, "")
  Rel(cli, pp, "")
  Rel(cli, rep, "")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| Comando de control | `process-intelligence/process-check.cli.ts` (94 líneas) | EXISTENTE, sin script en `package.json` ni CI |
| Invariantes y log de pedidos | `order-integrity.service.ts` (243), `order-event-log.ts` (97) | EXISTENTE |
| Log de caja | `cash-process.service.ts`, `cash-event-log.ts` | EXISTENTE |
| Log de ventas | `sales-process.service.ts`, `sales-event-log.ts` | EXISTENTE |
| Log de pagos | `payments-process.service.ts`, `payments-event-log.ts` | EXISTENTE |
| Informe y CSV | `process-report.ts` | EXISTENTE |
| Módulo Nest | — | No existe: las clases tienen `@Injectable` pero ningún módulo las registra |
| `kafka/` | `kafka.module.ts`, `kafka.service.ts` | EXISTENTE sin uso (nadie lo importa) |
| Consumidor del outbox | — | PROPUESTO (D-PI-03) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

No hay endpoints. El contrato hoy es la salida del comando:
- **JSON por negocio:** `businessId`, `pedidos`, `eventos`, `violaciones` (conteo por invariante), `detalle` (`invariant`, `id`, `detail`), `turnosCaja`, `eventosCaja`, `variantesCaja`, `ventas`, `eventosVentas`, `variantesVentas`, `casosPagos`, `eventosPagos`, `variantesPagos`.
- **CSV de pedidos:** `empresa_id,case_id,activity,from_state,timestamp,actor_id,source`.
- **CSV de caja:** `empresa_id,case_id,activity,timestamp,actor_id,source`.
- **CSV de ventas y de pagos:** `empresa_id,case_id,activity,detail,timestamp,actor_id,source`.

### 24.2 PROPUESTO

| Método | Ruta | Para qué | Permiso | Decisión |
|---|---|---|---|---|
| GET | `/platform/process-check` | Último resultado del control | Plataforma | D-PI-01 |
| GET | `/process-intelligence/procesos` | Procesos del negocio con casos, variantes y tiempos | `REPORTS_VIEW` | D-PI-02, D-PI-07 |
| GET | `/process-intelligence/procesos/:clave` | Detalle: variantes, transiciones, casos lentos | `REPORTS_VIEW` | ídem |
| POST | `/process-intelligence/recomendaciones/:id/decision` | Aceptar o descartar | Por decidir | D-PI-06, D-PI-07 |

## 25. Eventos de dominio e integración

PI **consume**; hoy no publica nada.

| Evento | Productor | Estado |
|---|---|---|
| Transiciones del pedido (`PEDIDO_ESTADO`, `PEDIDO_ASIGNADO`, `CANCELAR_ORDEN`; `ENTREGA_NO_REALIZADA` como nota) | ORD, vía `AuditLog` | EXISTENTE |
| `SalesSaleRecognized`, `SalesPaymentRegistered`, `SalesSaleCollected`, `SalesSaleReturned`, `SalesSaleVoided` | Reconstruidos por PI | EXISTENTE (nombres de SSD-SAL-001 §25) |
| `PaymentsCheckoutCreated` … `PaymentsRefundFailed` (12) | Reconstruidos por PI | EXISTENTE (D-PAY-12) |
| `CASH-A01` … `CASH-A13` (12 actividades; las que no tienen fuente, como CASH-A15, no aparecen) | Reconstruidos por PI | EXISTENTE (SSD-CASH-001 §28.2) |
| Sobre común de ADR-013 por `ProcessOutbox` | Cada dominio | PROPUESTO (D2, D-PI-03) |
| `BottleneckDetected`, `RecommendationCreated` | PI | PROPUESTO (D-PI-04, D-PI-06) |

## 26. Arquitectura frontend

No hay pantallas de PI (EXISTENTE: ninguna ruta). Las vistas de §27 son PROPUESTAS y siguen `panel-layout` v1.1 (encabezado, tabs, KPIs, filtros, listado con detalle 7/5 y paginación). Pantallas vecinas que no son PI: Plataforma → Salud, Rendimiento, Auditoría y Desarrollo → Procesos (inventario de `DevProceso`).

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel del negocio (PROPUESTO)"]
    V01["PI-V01 Procesos"]
    V02["PI-V02 Detalle del proceso"]
    V03["PI-V03 Hallazgos y recomendaciones"]
  end
  subgraph Plat["Plataforma (PROPUESTO)"]
    V04["PI-V04 Control de integridad"]
  end
  V01 --> V02
  V02 --> V03
  V01 --> V03
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Reportes"] --> B["PI-V01 Procesos"]
  B --> C{"¿Hay casos suficientes?"}
  C -- No --> D["Muestra chica: solo conteos"]
  C -- Sí --> E["PI-V02 Variantes y tiempos"]
  E --> F["PI-V03 Hallazgo"]
  F --> G{"¿Acepta?"}
  G -- Sí --> H["Aceptada, sin cambios automáticos"]
  G -- No --> I["Descartada"]
```

### 27.3 User journey

```mermaid
journey
  title Entender por qué los pedidos tardan
  section Mirar
    Abre Procesos: 4: Dueño
    Ve la variante más común: 4: Dueño
  section Entender
    Ve que muchos esperan en CONFIRMADO: 3: Dueño
  section Decidir
    Acepta la sugerencia de revisar el horario: 4: Dueño
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["PI-V01 Procesos"]
    K["KPIs: casos, variantes, tiempo medio"] --> L["Lista de procesos"]
  end
  subgraph V02["PI-V02 Detalle"]
    VA["Variantes"] --> TR["Transiciones"]
  end
  L -- "GET /process-intelligence/procesos" --> API["API"]
  L --> VA
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinDatos: ningún caso
  Cargando --> MuestraChica: pocos casos
  Cargando --> ConDatos
  Cargando --> SinPermiso
  MuestraChica --> ConDatos: llegan más casos
```

### PI-V01 — Procesos (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Entrada | Panel → Reportes → Procesos |
| KPIs | Casos del período, variantes, tiempo medio de ciclo, casos con desvío |
| Listado | Un renglón por proceso (pedido, venta, pagos, caja) con su número de casos |
| Permiso | `REPORTS_VIEW` (D-PI-07) |

### PI-V02 — Detalle del proceso (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Variantes ordenadas por frecuencia, transiciones con conteo, casos más lentos |
| Regla | Cada número muestra cuántos casos lo sostienen (BR-PI-010) |

### PI-V03 — Hallazgos y recomendaciones (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Hallazgo explicado, evidencia (casos), recomendación |
| Acciones | Aceptar, descartar (D-PI-06) |
| Regla | Nada sobre personas (BR-PI-008) |

### PI-V04 — Control de integridad (PROPUESTO, Plataforma)

| Atributo | Especificación |
|---|---|
| Contenido | Última corrida, negocios con violaciones y por qué invariante |
| Datos | Solo ids, invariantes y conteos (BR-PI-003) |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Este módulo **es** PI. Captura hoy: cuatro logs reconstruidos (§11). Captura propuesta: el `ProcessOutbox` de D2 y los logs de cada módulo nuevo (D-PI-09).

### 28.B Contrato canónico

Sobre de ADR-013: `tenant_id` (negocio), `entity`, `process_key`, `event_type`, `from_state`, `to_state`, `actor_id`, `occurred_at`, `correlation_id`, `process_version`, `result`. Los logs actuales ya tienen caso, actividad, hora, actor y origen; les falta correlación y versión del proceso.

### 28.C Análisis

- Frecuencias y tiempos por actividad: viables hoy como demostración, con el n a la vista.
- Matriz de transiciones: el conteo existe (`transitionCounts`); estimar probabilidades necesita unas 30 transiciones por estado de origen (A2.4).
- Variantes: ya calculadas para caja, ventas y pagos.

### 28.D Data Mining

Ninguno hoy (sin volumen). Criterio para empezar: D-PI-05. Candidatos: demora de aceptación del pedido, vencimiento del checkout, riesgo de diferencia de caja por turno (nunca por persona).

### 28.E Process Mining

Conformidad contra los BPMN de cada SSD (por ejemplo, ningún pedido online sin checkout pagado, SSD-CHK-001). Exportación CSV ya compatible con herramientas externas.

### 28.F Visualización

Vistas PI-V01..V04 (§27); mientras no existan, JSON y CSV del comando.

### 28.G Gobierno de datos

Sin montos ni texto libre en logs (BR-PI-003). Retención de eventos: 5 años como `AuditLog` (OR-B4-041, citado en SSD-CASH-001); intentos rechazados: 13 meses (pendiente en SSD-CASH-001). Minimizar datos personales; los ids de actor se muestran solo a quien ya puede verlos.

## 29. Seguridad y aislamiento multi-tenant

- Cada negocio se lee con su cliente con RLS (`forCompany`); un negocio nunca ve datos de otro (EXISTENTE).
- La lista de negocios del comando sale del cliente del sistema (`prisma.empresa.findMany`, solo ids).
- El comando no tiene autenticación propia: lo corre quien tiene acceso al servidor (EXISTENTE). Ver D-PI-01.
- Las vistas propuestas usan `REPORTS_VIEW` en el panel y el rol de plataforma en PI-V04 (D-PI-07).

## 30. Integridad transaccional y concurrencia

- El control lee sin transacción: si el negocio opera mientras corre, una violación puede ser un falso positivo de un instante (EXISTENTE; mitigación: correrlo en horario sin uso o repetir antes de avisar).
- Las invariantes que el dominio sí garantiza en su transacción (estado del pedido con compare-and-set, stock, venta y auditoría juntos) están en `orders.service.ts` (A2.2).
- Con outbox: el evento se escribe en la misma transacción que el cambio y PI deduplica (PROPUESTO).

## 31. Auditoría y trazabilidad

`AuditLog` es la fuente del log de pedidos. Límites: sin `correlationId`, esquema JSON libre, retención sin definir; la creación del pedido no deja fila (I-06), por eso el inicio sale de `Pedido.createdAt`. La corrida del control no se audita a sí misma (PROPUESTO: guardar fecha, duración y conteos, D-PI-01).

## 32. Observabilidad y métricas

| Métrica | Definición | Estado |
|---|---|---|
| `pi.check.violations` | Violaciones por invariante y negocio en la última corrida | PROPUESTO (hoy solo en el JSON) |
| `pi.check.duration` | Duración de la corrida | PROPUESTO |
| `pi.outbox.lag` | Atraso entre el hecho y su lectura | PROPUESTO (RED-000 NFR-RED-05) |
| Casos y eventos por proceso | Conteo del JSON | EXISTENTE |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-PI-01 | El control no escribe | 0 escrituras (EXISTENTE) |
| NFR-PI-02 | El control no frena la operación | Correr fuera de horario pico; lecturas por negocio |
| NFR-PI-03 | Privacidad | Sin montos ni texto libre en logs y CSV |
| NFR-PI-04 | Honestidad estadística | Toda métrica con su n |
| NFR-PI-05 | Atraso del log con outbox | p95 menor a 5 minutos (PROPUESTO) |

## 34. Testing y estrategia QA

| Prueba | Qué cubre | Estado |
|---|---|---|
| `order-event-log.spec.ts` (4 casos) | Transiciones y notas del pedido | EXISTENTE |
| `cash-event-log.spec.ts` (6) | Log de caja y variantes | EXISTENTE |
| `sales-event-log.spec.ts` (5) | Log de ventas, «cobrada» | EXISTENTE |
| `payments-event-log.spec.ts` (7) | Pagos, checkouts, reembolsos | EXISTENTE |
| `test/integration/p29-invariantes-pedido.integration-spec.ts` (5) | Invariantes y log sobre base real | EXISTENTE |
| `d-cash-23-pago-proveedor-caja`, `p3-2-devoluciones` (integración) | INV-7 con pago a proveedor y devoluciones | EXISTENTE |
| Comando completo contra una base de prueba | Código de salida y CSV | PROPUESTO |
| Consumidor del outbox | Deduplicación y orden | PROPUESTO |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-PI-01 | Con datos sanos, el control termina en 0 para todos los negocios |
| UAT-PI-02 | Con un pedido entregado sin venta, el control termina en 1 y nombra INV-1 y el pedido |
| UAT-PI-03 | El CSV de pedidos abre en una herramienta de Process Mining con caso, actividad y hora |
| UAT-PI-04 | Ningún CSV tiene montos, nombres ni motivos |
| UAT-PI-05 | Un negocio nunca ve casos de otro en las vistas propuestas |
| UAT-PI-06 | Una recomendación no cambia nada hasta que alguien la acepta |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| Control programado (D-PI-01) | No | El comando sigue igual |
| Leer el outbox (D-PI-03) | La de D2 | Convivir: comparar log reconstruido y log del outbox durante dos semanas (modo sombra, RED-000 §16) |
| Materializar métricas o hallazgos (D-PI-04 B o C) | Sí | Aditiva |
| Auditoría de la creación del pedido (D-PI-08 A) | No (escribe `AuditLog`) | El log deja de depender de `createdAt` para el inicio |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-PI-01 | Nadie corre el control y una violación pasa meses sin verse | D-PI-01 |
| R-PI-02 | Conclusiones con 7 pedidos | BR-PI-010, BR-PI-011, D-PI-05 |
| R-PI-03 | Un cambio en cómo un dominio escribe su auditoría rompe el log sin aviso | Pruebas de los logs (§34); outbox (D-PI-03) |
| R-PI-04 | Uso de datos de proceso para juzgar personas | BR-PI-008 |
| R-PI-05 | `AnalyticsModule` (`src/analytics/`) no lo importa ningún módulo y `src/kafka/` no se usa: código que parece activo y no lo está | Decidirlo en Reportes (SPEC-RPT-001) y en RED-000; fuera de este SSD |
| R-PI-06 | Falsos positivos por leer sin transacción mientras el negocio opera | Repetir antes de avisar (§30) |

### 37.2 Decisiones

Heredadas: ADR-013, ADR-014, D3 (2026-12-08), D-SAL-11 C, D-CASH-20 C.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-PI-01 | ¿Cómo corre el control de integridad? | Tarea programada en el servidor, semanal y de solo lectura, que guarda el JSON y avisa al Owner si termina en 1 | Endpoint de Plataforma que lo corre a pedido | Como hoy, a mano | **A — APROBADA 2026-12-28** |
| D-PI-02 | ¿Qué ve el dueño del negocio? | Nada en el panel hasta que haya volumen; primero PI-V04 en Plataforma | PI-V01..V03 ahora, con aviso de muestra chica | Solo PI-V01 con conteos | **A — APROBADA 2026-12-28** (con 7 pedidos en producción, según la auditoría del 2026-12-07, no hay qué mostrar) |
| D-PI-03 | ¿De dónde salen los eventos? | Seguir reconstruyendo desde tablas y pasar al `ProcessOutbox` cuando D2 exista, con dos semanas en paralelo | Tabla de eventos propia de PI | Kafka | **A — APROBADA 2026-12-28** (como D-SAL-11 C) |
| D-PI-04 | ¿Se crean las entidades de v0.1 (caso, variante, métrica, hallazgo)? | No: calcular al vuelo hasta que el volumen lo pida | Materializar solo métricas diarias | Crear las tablas de v0.1 | **A — APROBADA 2026-12-28** |
| D-PI-05 | ¿Cuándo se habilitan Markov, ML o HMM? | Con 500 pedidos cerrados en 3 meses o más, por proceso (A2.5 #4) | 200 casos por negocio | Sin umbral | **A — APROBADA 2026-12-28** |
| D-PI-06 | ¿Cómo son las recomendaciones? | Solo sugerencias explicadas; una persona acepta o descarta; nada se ejecuta solo y nada es sobre personas | Acciones automáticas de bajo riesgo | Sin recomendaciones | **A — APROBADA 2026-12-28** |
| D-PI-07 | ¿Qué permisos usa PI? | `REPORTS_VIEW` para ver; el rol de plataforma para PI-V04; el permiso de aprobar se define cuando existan recomendaciones | Los tres permisos nuevos de v0.1 ahora | Solo el dueño | **A — APROBADA 2026-12-28** |
| D-PI-08 | ¿Qué huecos del log se cierran? | La auditoría de la creación del pedido (I-06, cambio en ORD); los intentos rechazados y la hora aproximada quedan como límite documentado | Cerrar todos | Ninguno | **A — APROBADA 2026-12-28** |
| D-PI-09 | ¿Cómo entran los procesos de la Red (adenda PI, M36)? | En este SSD: cada módulo agrega su log y su bandera al comando, y se suma al catálogo de §13 | Una adenda aparte | Esperar al outbox | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Componente | Vista | Test |
|---|---|---|---|---|---|
| BR-PI-001, 002 | A2.2, A2.5 | P-PI-01 | Los cuatro servicios | PI-V04 | `p29-invariantes-pedido` |
| BR-PI-003 | `process-report.ts` | P-PI-01 | `process-report` | PI-V04 | specs de los logs |
| BR-PI-004, 005 | I-07, A2.3 | P-PI-01.1 | `order-event-log` | PI-V02 | `order-event-log.spec` |
| BR-PI-007 | SSD-SAL-001 | P-PI-01.3 | `sales-event-log` | PI-V02 | `sales-event-log.spec` |
| INV-1, 2, 3, 4, 7 | A2.2, Adenda 3 | P-PI-01.5 | `OrderIntegrityService` | PI-V04 | `p29`, `d-cash-23`, `p3-2` |
| BR-PI-008, 009 | D-CASH-20, ADR-014 | P-PI-04 | — | PI-V03 | PROPUESTO |
| BR-PI-010, 011 | A2.4 | P-PI-03 | — | PI-V01, V02 | PROPUESTO |

## 39. Diagramas de secuencia

### 39.1 Control de integridad (EXISTENTE)

```mermaid
sequenceDiagram
  actor O as Owner
  participant C as process-check.cli
  participant DB as PostgreSQL
  participant S as Servicios de PI
  O->>C: correr con --log y otras banderas
  C->>DB: lista de negocios (solo ids)
  loop por negocio
    C->>S: logs e invariantes con RLS del negocio
    S->>DB: lecturas
    S-->>C: eventos, variantes y violaciones
  end
  C-->>O: JSON por negocio y CSV
  C-->>O: código 0, 1 o 2
```

### 39.2 Del evento a la recomendación (PROPUESTO)

```mermaid
sequenceDiagram
  participant D as Dominio
  participant X as ProcessOutbox
  participant P as Process Intelligence
  actor U as Dueño
  D->>X: hecho confirmado en la misma transacción
  P->>X: lee y deduplica
  P->>P: métricas y desvíos
  P-->>U: hallazgo con recomendación
  U->>P: acepta o descarta
  Note over P,U: nada cambia en el negocio sin esa decisión
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-PI-001-bpmn/PI-control-de-integridad.bpmn`](SSD-PI-001-bpmn/PI-control-de-integridad.bpmn) | P-PI-01: control de solo lectura por negocio | Owner, Sistema | AS-IS |
| [`SSD-PI-001-bpmn/PI-del-evento-al-hallazgo.bpmn`](SSD-PI-001-bpmn/PI-del-evento-al-hallazgo.bpmn) | P-PI-02 a 04: outbox, métricas, hallazgo y decisión humana | Dominio, Process Intelligence, Dueño | TO-BE conceptual |
