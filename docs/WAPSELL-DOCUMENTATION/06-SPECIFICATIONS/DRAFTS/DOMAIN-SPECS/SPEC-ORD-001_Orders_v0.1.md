# SSD-ORD-001 — Pedidos: ciclo de vida del pedido online, de la compra pagada a la entrega

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-ORD-001. El archivo conserva el nombre `SPEC-ORD-001_Orders_v0.1.md`: se renombra junto con todos los SPEC al final (D-ORD-07 C, aprobada 2026-12-21) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-ORD-01..07 **APROBADAS** por el Owner el 2026-12-21 con la opción sugerida: D-ORD-04 B, D-ORD-05 B, D-ORD-07 C y el resto A (§37.2); ninguna implementada todavía. Hereda como aprobadas R8-ORD-002, OR-B4-013, OR-B4-049, OR-B4-054, OR-B4-055, P04-V03 y D-ADS-01..03 |
| Fecha | 2026-12-19 |
| Dominio | Orders (Pedidos) |
| Se usa en | **Ambos**: panel del negocio (Pedidos, En vivo, Detalle) y App Cliente (carrito, pago, seguimiento, cancelar, aceptar un cambio, valorar). La entrega a domicilio se especifica en SPEC-FUL-001 |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos de formato: SSD-CASH-001 y SSD-SAL-001 |
| Absorbe | La parte de Pedidos de **SSD-ORD-SAL-ADENDA-RED-001** (captura del código de atribución, punto P2). La adenda sigue vigente para Ventas y Devoluciones; no se modifica |
| Depende de | CHK (checkout y carrito), PAY (Mercado Pago, reembolsos), INV (reserva y salida de stock), SAL (venta al entregar, D-SAL-07), FUL (repartidores), MSG (pedido desde el chat), CUS (cliente del negocio) |
| AS-IS verificado | `origin/main` `b4c55d9` (merge de #611), 2026-12-19 |
| BPMN | [`SSD-ORD-001-bpmn/`](SSD-ORD-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack de dominios (#508): 17 secciones, sin AS-IS verificado, modelo conceptual en inglés |
| 0.2 | 2026-12-19 | Evolución al esqueleto `ssd-modulo`: 40 secciones, AS-IS verificado en el código y en `schema.prisma`, 8 vistas especificadas, Process Intelligence, diagramas Mermaid, 2 BPMN con DI y 7 decisiones nuevas `D-ORD-01..07`. El contenido de 0.1 (invariantes, permisos, UAT, estados, decisiones relacionadas) se conserva en la sección que le corresponde; el modelo conceptual en inglés se reemplaza por el modelo real, con una tabla de equivalencias (§19) |
| 0.3 | 2026-12-21 | El Owner aprueba D-ORD-01..07 con la opción sugerida («Apruebo las sugeridas», 2026-12-21 23:12 UTC): D-ORD-04 B, D-ORD-05 B, D-ORD-07 C y el resto A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO. Nada de esto está implementado todavía |

## 2. Resumen ejecutivo

Pedidos administra el **pedido online** de un negocio: el cliente arma el carrito en la tienda o en el chat, paga con Mercado Pago y recién ahí nace el pedido. El negocio tiene **3 minutos** para aceptarlo; si no, se rechaza y se devuelve el dinero. Aceptado, reserva el stock, se prepara, se retira en el local o lo lleva un repartidor, y al entregarse nace la **venta** en el mismo paso.

Analogía: el pedido es la comanda de un restaurante con delivery. La comanda entra pagada, la cocina la acepta o la devuelve, se prepara, sale y se entrega. El ticket fiscal (la venta) se emite recién al entregar, y la cocina nunca cobra: cobra la caja (Pagos).

Dónde está hoy (verificado en `b4c55d9`):
- **Ciclo de vida completo** con 12 estados, transiciones cerradas en `NEXT_STATES` y cambios atómicos (`SERIALIZABLE` + `updateMany` condicionado), `EXISTENTE`.
- **Reserva al confirmar, salida al despachar o entregar, vuelta al fallar la entrega** (OR-B4-049), `EXISTENTE`.
- **Venta al entregar** en la misma transacción (D-SAL-07), `EXISTENTE`.
- **Rechazo por vencimiento**, pedir un cambio al cliente y **reembolso automático** con reintentos, `EXISTENTE`.
- **Pantallas:** Pedidos, En vivo, Detalle y Entregas en el panel; carrito, pago y seguimiento en la App, `EXISTENTE`.
- **Huecos:** no hay eventos de proceso ni historial propio de transiciones; la creación no deja auditoría; `PARCIALMENTE_ENTREGADO` es inalcanzable; solo se cobra con Mercado Pago; la captura del código de atribución no tiene dónde guardar el código entre el carrito y el pago. Cada hueco queda como decisión (§37.2).

## 3. Contexto del negocio

Wapsell vende para comercios chicos: almacenes, kioscos, bebidas, ropa. El pedido online es la segunda puerta de entrada de ventas, junto al mostrador (SAL). Desde OR-B4-055 (Owner, 2026-11-27) todo pedido llega **pagado**: se eliminó el pedido sin cuenta y sin pago porque generaba pedidos fantasma.

El negocio puede **pausar** los pedidos 30 minutos cuando está desbordado, y puede **pedir un cambio** antes de aceptar («no hay Fernet, ¿te mando Branca?», P04-V03).

## 4. Problema y objetivos

**Problema que resuelve:** que un pedido pagado llegue al negocio, se acepte rápido, mueva el stock una sola vez y termine en venta, sin cobros perdidos ni mercadería que sale dos veces.

| ID | Objetivo | Medida |
|---|---|---|
| O-ORD-01 | Que ningún pedido pagado quede sin respuesta | 0 pedidos en RECIBIDO pasados 3 minutos sin rechazo automático |
| O-ORD-02 | Que el stock salga una sola vez | Movimientos `Venta` por pedido = ítems × 1 (p19-6) |
| O-ORD-03 | Que todo pedido rechazado o cancelado y pagado se reembolse | `ReembolsoPedido` en REALIZADO o FALLIDO con aviso, nunca olvidado |
| O-ORD-04 | Que todo pedido entregado tenga su venta | 1 `Venta` por `Pedido` ENTREGADO (`@@unique([businessId, pedidoId])` en `Venta`) |
| O-ORD-05 | Que el negocio acepte rápido | Mediana de RECIBIDO → CONFIRMADO (§28.C) |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1, con su estado):**
- canales: tienda online y chat de la tienda (`EXISTENTE`); mostrador y API externa no crean pedidos (el mostrador crea ventas directas en SAL);
- snapshot de ítems con precio, presentación, oferta y fidelización al cerrar el checkout (`EXISTENTE`);
- estados y transiciones (`EXISTENTE`);
- modificaciones: pedir un cambio antes de aceptar (`EXISTENTE`); modificar ítems de un pedido aceptado (`PENDIENTE`, fuera de esta versión);
- parciales: `PARCIALMENTE_ENTREGADO` existe en el enumerado y no se alcanza (D-ORD-01);
- cancelaciones del negocio y del cliente (`EXISTENTE`);
- expiración: 3 minutos para aceptar y 24 horas para responder un cambio (`EXISTENTE`);
- trazabilidad: auditoría por transición (`EXISTENTE`, parcial) y eventos de proceso (`PROPUESTO`, D-ORD-02);
- pausa de pedidos (`EXISTENTE`);
- valoración del pedido entregado (`EXISTENTE`);
- captura del código de atribución (`PROPUESTO`, absorbido de la adenda; D-ORD-05).

**Excluye:**
- el cobro y los reembolsos como operación financiera (PAY);
- la reserva y los movimientos de stock como registro (INV): Pedidos los pide;
- la venta reconocida (SAL);
- la ejecución de la entrega a domicilio: asignar repartidor, salir, posición, código de entrega, pago a repartidores (FUL);
- el carrito y la cotización del envío (CHK);
- **Pedidos a Wapsell** (`PedidoWapsell`, `_business.panel.pedidos-wapsell.tsx`): son pedidos del negocio a la plataforma y pertenecen a Plataforma (PLT).

## 6. Actores, roles y permisos

| Actor | Puede | Permiso | Estado |
|---|---|---|---|
| OWNER, ADMIN | Ver, aceptar, mover, pedir cambio, rechazar, cancelar, pausar, asignar repartidor, pagar repartidores | Todos los de abajo | EXISTENTE |
| VENDEDOR | Ver, aceptar y mover; llevar un pedido como repartidor | `ORDERS_VIEW`, `ORDERS_MANAGE`, `ORDER_CONFIRM`, `DELIVERIES_OWN` | EXISTENTE |
| GESTOR_DE_STOCK | Ver y mover (preparar) | `ORDERS_VIEW`, `ORDERS_MANAGE` | EXISTENTE |
| REPARTIDOR | Solo sus entregas (FUL) | `DELIVERIES_OWN` | EXISTENTE |
| Cliente de la tienda (con cuenta) | Pagar, seguir, cancelar antes de que se acepte, aceptar un cambio, valorar | Política de cliente (`CUSTOMER_POLICY`) | EXISTENTE |
| Cualquiera con el id | Ver el seguimiento sin datos de otros (`GET /:slug/tienda/pedidos/:id`) | Público, id UUID | EXISTENTE |
| Sistema | Rechazar por vencimiento, cancelar por cambio sin respuesta, reintentar reembolsos | Barrido de `OrderDeadlineService` | EXISTENTE |

`PATCH /pedidos/:id/estado` decide el permiso por el valor del cuerpo (`ORDER_STATUS_CHANGE`): CONFIRMADO pide `ORDER_CONFIRM`, CANCELADO pide `ORDER_CANCEL` y el resto `ORDERS_MANAGE` (`canonical-permission.decorator.ts:121`). Los cuatro permisos de v0.1 (ORDERS_VIEW, ORDERS_MANAGE, ORDER_CONFIRM, ORDER_CANCEL) son los del catálogo (`canonical-permissions.ts:22-25`).

## 7. Contexto del dominio y DDD

Pedidos es un **subdominio central**: sin él no hay venta online. Su lenguaje: pedido, aceptar, preparar, listo, sale, entregado, rechazado, cambio, pausa.

Es el **dueño del ciclo de vida del pedido y del snapshot de ítems aceptados**. No es dueño del dinero (PAY), del stock (INV), de la venta (SAL) ni de la ejecución de la entrega (FUL). Coordina con ellos **dentro de la misma transacción**, por funciones de cada dominio (`reserve`, `takeOut`, `bringBack`, `createSaleFromDeliveredOrder`, `enqueueForOrderInTransaction`), no por eventos (R8-ORD-002 B1, F1).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CHK["Checkout (CHK)<br/>CheckoutPedido"]
  PAY["Pagos (PAY)<br/>Mercado Pago, reembolsos"]
  ORD["Pedidos (ORD)<br/>Pedido, PedidoItem"]
  INV["Inventario (INV)<br/>reserva, MovimientoStock"]
  SAL["Ventas (SAL)<br/>Venta"]
  FUL["Entregas (FUL)<br/>repartidor, código"]
  MSG["Mensajería (MSG)<br/>pedido desde el chat"]
  NOT["Avisos al cliente"]
  ATR["Atribución (ATR)<br/>no implementado"]
  PI["Process Intelligence"]
  CHK -->|"closeCheckout crea el pedido"| ORD
  PAY -->|"pago aprobado cierra el checkout"| CHK
  ORD -->|"reserve, takeOut, bringBack (misma tx)"| INV
  ORD -->|"createSaleFromDeliveredOrder (misma tx)"| SAL
  ORD -->|"enqueueForOrderInTransaction (misma tx)"| PAY
  FUL -->|"updateStatus byCourier"| ORD
  MSG -->|"openCheckout desde el chat"| CHK
  ORD -->|"received, confirmed, changeRequested"| NOT
  ORD -.->|"capture (PROPUESTO)"| ATR
  ORD -.->|"eventos por outbox (PROPUESTO)"| PI
```

| Relación | Tipo | Estado |
|---|---|---|
| CHK → ORD | Customer/Supplier: el checkout pagado se convierte en pedido una sola vez (`StoreService.closeCheckout`) | EXISTENTE |
| ORD → INV | Shared Kernel transaccional: funciones de reserva y movimiento en la misma transacción | EXISTENTE |
| ORD → SAL | Customer/Supplier: Ventas es dueña de la venta; Pedidos la pide al entregar (D-SAL-07) | EXISTENTE |
| ORD → PAY | Customer/Supplier: encolar el reembolso dentro de la transacción | EXISTENTE |
| FUL → ORD | Los pasos del repartidor mueven el pedido por `updateStatus(…, { byCourier: true })` | EXISTENTE |
| ORD → tiempo real | `OrderEventsService` en memoria, best-effort, para las pantallas abiertas | EXISTENTE |
| ORD → PI | Publisher por outbox | PROPUESTO (D-ORD-02) |

## 9. Dependencias con otros dominios

| Dominio | Qué usa ORD | Estado |
|---|---|---|
| CHK | `CheckoutPedido` (líneas congeladas, envío, vence a los 30 minutos) | EXISTENTE |
| PAY | `Pago`, `ReembolsoPedido`, `OrderRefundsService` (reintentos con espera creciente) | EXISTENTE |
| INV | `reservedByProduct`, `deductStock` (FEFO con fecha, FIFO sin fecha), `MovimientoStock` tipo `Venta` | EXISTENTE |
| SAL | `createSaleFromDeliveredOrder` | EXISTENTE |
| FUL | `DeliveriesService` (asignar, salir, posición, entregar con código, no entregado) | EXISTENTE |
| CUS | `Cliente` del negocio (FK compuesta con `businessId`) | EXISTENTE |
| MSG | `ConversationAssociation` tipo `ORDER` cuando el pedido nace del chat | EXISTENTE |
| Avisos | `OrderNoticeService` (`received`, `confirmed`, `changeRequested`), `Notificacion` | EXISTENTE |
| Auditoría | `recordAudit`, `AuditLog` | EXISTENTE (parcial, D-ORD-03) |
| ATR | `AttributionCapturePort` | PROPUESTO (adenda, D-ORD-05) |
| Process Platform D2 | `ProcessOutbox` | PENDIENTE (D2 no implementado) |

## 10. Glosario

| Término | Significado |
|---|---|
| Pedido | `Pedido`: compra online pagada, con número por negocio |
| Checkout | `CheckoutPedido`: el carrito cerrado para pagar; vence a los 30 minutos sin pago |
| Aceptar | Pasar de RECIBIDO a CONFIRMADO; reserva el stock y fija el tiempo de preparación |
| Pedir un cambio | RECIBIDO → REQUIERE_MODIFICACION con un motivo; el cliente tiene 24 horas |
| Rechazar | RECIBIDO → RECHAZADO; se devuelve el dinero |
| Pausa | `Empresa.pedidosPausadosHasta`: la tienda no toma pedidos nuevos por 30 minutos |
| Sale | El stock deja el negocio: primer paso a EN_CAMINO o ENTREGADO |
| Entrega fallida | El repartidor no pudo entregar; el stock vuelve, reservado |
| Tipo de entrega | `RETIRO` en el local o `ENVIO` a domicilio |
| Código de entrega | Clave que el cliente dicta al repartidor (FUL) |

## 11. Procesos AS-IS

Verificado en `b4c55d9`.

**P-ORD-01 Comprar y pagar.**
1. El cliente con cuenta arma el carrito en la tienda (`_customer.carrito.tsx`) o en el chat.
2. Elige retiro o envío; el envío se valida contra el radio del negocio y su costo se calcula en el servidor (`deliveryFor`).
3. `POST /:slug/tienda/mis-pedidos` (o el chat) llama `StoreService.openCheckout`: congela líneas y precios y crea el `CheckoutPedido` PENDIENTE, que vence a los 30 minutos. Si la tienda está pausada, no abre (`store.service.ts:414`).
4. El cliente paga con Mercado Pago (`_customer.tienda_.$slug_.pagar.$checkoutId.tsx`).
5. Mercado Pago aprueba → `MercadoPagoCheckoutService` → `StoreService.closeCheckout`: en una transacción marca el checkout PAGADO (también si había vencido: el cliente pagó), crea el `Pedido` RECIBIDO con `aceptarAntes = ahora + 3 min` e `idempotencyKey = checkout:<id>`, copia los ítems, y si vino del chat lo asocia a la conversación.
6. La base pone el número con un trigger que toma un lock por negocio y usa `MAX(numero) + 1` (migración `20261126010000_numero_pedido`).
7. Fuera de la transacción: aviso a las pantallas del equipo (`OrderEventsService.changed`, `nuevo = true`) y tarjeta del pedido en el chat del cliente (`OrderNoticeService.received`).
8. `POST /:slug/tienda/pedidos` (el pedido viejo sin cuenta ni pago) responde 410 Gone.

**P-ORD-02 Aceptar, rechazar o pedir un cambio (panel, En vivo).**
- *Aceptar:* `PATCH /pedidos/:id/estado { estado: CONFIRMADO, minutosPreparacion }` → reserva cada producto contra el stock libre de otras reservas; fija `aceptadoAt` y `listoEstimado`.
- *Rechazar:* `POST /pedidos/:id/rechazar { motivo? }` → RECHAZADO y reembolso encolado.
- *Pedir un cambio:* `POST /pedidos/:id/pedir-cambio { motivo }` → REQUIERE_MODIFICACION; el plazo pasa a 24 horas.
- *Vencimiento:* un barrido periódico pasa a RECHAZADO los RECIBIDO con `aceptarAntes` vencido («El negocio no lo aceptó a tiempo») y a CANCELADO los REQUIERE_MODIFICACION sin respuesta en 24 horas, con reembolso.

**P-ORD-03 Preparar y despachar.** EN_PREPARACION y LISTO son opcionales. Si es **retiro**, LISTO → ENTREGADO lo marca el equipo. Si es **envío**, el equipo asigna un repartidor (ASIGNADO, FUL) y los pasos EN_CAMINO, ENTREGADO y ENTREGA_FALLIDA solo los da el repartidor desde su pantalla (`COURIER_STEPS`, `orders.service.ts:49`, `:422`).

**P-ORD-04 Entregar.** Al pasar a ENTREGADO (o a EN_CAMINO si es el primer paso que saca el stock) se descuenta el stock como movimientos `Venta`; al llegar a ENTREGADO se crea la venta en la misma transacción (`createSaleFromDeliveredOrder`).

**P-ORD-05 Cancelar.** El negocio cancela desde RECIBIDO, CONFIRMADO, EN_PREPARACION, LISTO, ASIGNADO o ENTREGA_FALLIDA (`CANCELLABLE_STATES`); libera la reserva, devuelve lo que hubiera salido y encola el reembolso. Cancelar dos veces responde lo mismo sin volver a mover stock. El cliente cancela solo en RECIBIDO o REQUIERE_MODIFICACION (`customer-cancel.controller.ts`).

**P-ORD-06 Aceptar el cambio (cliente).** `POST /:slug/tienda/mis-pedidos/:id/aceptar-cambio` → RECIBIDO otra vez, con 3 minutos nuevos para el negocio.

**P-ORD-07 Pausar.** `PUT /pedidos/pausa { minutos: 0 | 30 }` fija o borra `Empresa.pedidosPausadosHasta` y lo audita.

**P-ORD-08 Seguir y valorar.** El cliente sigue el pedido (`_customer.tienda_.$slug_.pedido.$id.tsx`, `GET /:slug/tienda/mis-pedidos/:id` y el seguimiento público por id). Con el pedido ENTREGADO puede valorarlo (`order-ratings.service.ts:51`).

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-ORD-01 | Guardar el código de atribución en el checkout y capturarlo al crear el pedido | PROPUESTO (adenda P2; dónde guardarlo: D-ORD-05) |
| P-ORD-01 | Auditoría de creación (`PEDIDO_CREADO`, actor `SYSTEM`) | PROPUESTO (D-ORD-03 A, aprobada 2026-12-21) |
| P-ORD-01 | Otros medios de pago (efectivo o transferencia al retirar o recibir) | FUERA DEL MVP (D-ORD-04 B, aprobada 2026-12-21: solo Mercado Pago) |
| Todos | Eventos `Order*` por el outbox de D2 en la misma transacción | PROPUESTO (D-ORD-02 A, aprobada 2026-12-21) |
| Todos | Historial de transiciones consultable sin leer la auditoría general | PROPUESTO (D-ORD-06 A, aprobada 2026-12-21) |
| P-ORD-04 | Entrega parcial con cantidades por ítem | PROPUESTO (D-ORD-01 A, aprobada 2026-12-21) |
| Modificar un pedido aceptado | Cambiar ítems después de CONFIRMADO con ajuste y reembolso parcial | Fuera de esta versión (v0.1 lo listaba como «modificaciones») |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Subprocesos | Actor | BPMN |
|---|---|---|---|---|
| P-ORD-01 | Comprar y pagar | Abrir checkout · Pagar · Cerrar checkout · Numerar · Avisar | Cliente, Mercado Pago, sistema | `ORD-ciclo-pedido.bpmn` |
| P-ORD-02 | Responder el pedido | Aceptar · Rechazar · Pedir cambio · Vencer | Equipo, sistema | `ORD-ciclo-pedido.bpmn` |
| P-ORD-03 | Preparar y despachar | Preparar · Listo · Asignar (FUL) | Equipo | `ORD-ciclo-pedido.bpmn` |
| P-ORD-04 | Entregar | Salida de stock · Venta | Equipo o repartidor | `ORD-ciclo-pedido.bpmn` |
| P-ORD-05 | Cancelar | Liberar reserva · Devolver stock · Reembolsar | Equipo o cliente | `ORD-cancelar-reembolsar.bpmn` |
| P-ORD-06 | Aceptar un cambio | Volver a RECIBIDO | Cliente | `ORD-ciclo-pedido.bpmn` |
| P-ORD-07 | Pausar | — | Equipo | — |
| P-ORD-08 | Seguir y valorar | — | Cliente | — |

## 14. Casos de uso y escenarios

| ID | Caso | Escenario principal | Alternativos y excepciones |
|---|---|---|---|
| UC-ORD-01 | Comprar online | El cliente paga y el pedido entra RECIBIDO con número | Tienda pausada o sin pagos online → no abre el checkout; producto sin precio o no disponible → 400; pago después de los 30 minutos → igual se crea (el cliente pagó); webhook repetido → el mismo pedido (`created: false`) |
| UC-ORD-02 | Aceptar | El equipo acepta con 20 minutos de preparación y se reserva el stock | Sin stock libre → 400 «Stock insuficiente…»; otro usuario lo movió antes → 400 «ya fue gestionado…»; minutos de preparación en otro paso → 400 |
| UC-ORD-03 | Rechazar | El equipo rechaza con motivo y se encola el reembolso | Ya no está en RECIBIDO → 409 |
| UC-ORD-04 | Pedir un cambio | El equipo explica qué falta; el cliente tiene 24 horas | Ya aceptado → 409 «Solo se puede pedir un cambio o rechazar…» |
| UC-ORD-05 | Vencer | Pasaron 3 minutos sin respuesta → RECHAZADO y reembolso | Cambio sin respuesta en 24 h → CANCELADO y reembolso |
| UC-ORD-06 | Preparar y entregar en el local | CONFIRMADO → LISTO → ENTREGADO; sale el stock y nace la venta | Paso inválido → 400 con el estado actual |
| UC-ORD-07 | Envío | LISTO → ASIGNADO (FUL) → EN_CAMINO → ENTREGADO por el repartidor | El equipo intenta EN_CAMINO en un envío → 400 «asignale un repartidor…» |
| UC-ORD-08 | Entrega fallida | EN_CAMINO → ENTREGA_FALLIDA; el stock vuelve reservado | Se reasigna, se retira o se cancela |
| UC-ORD-09 | Cancelar (negocio) | Libera la reserva, devuelve lo que salió, encola el reembolso | Mercadería en camino o entregada → 409; cancelar dos veces → 200 sin mover stock |
| UC-ORD-10 | Cancelar (cliente) | Antes de la aceptación | Después → 409 |
| UC-ORD-11 | Aceptar el cambio | Vuelve a RECIBIDO con 3 minutos nuevos | Ya no espera respuesta → 409 |
| UC-ORD-12 | Pausar | 30 minutos sin pedidos nuevos | 0 minutos la levanta |
| UC-ORD-13 | Valorar | Pedido ENTREGADO → una valoración | No entregado → 409; segunda vez → 409 |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-ORD-01 | Como cliente quiero pagar y saber que el negocio recibió mi pedido | Dado un pago aprobado, cuando vuelvo a la tienda, entonces veo el pedido «por confirmar» con su número y la tarjeta en el chat |
| HU-ORD-02 | Como dueño quiero enterarme al instante de un pedido nuevo | Dado el panel En vivo abierto, cuando entra un pedido, entonces aparece sin recargar y suena |
| HU-ORD-03 | Como dueño quiero que un pedido que no acepté no quede cobrado | Dado un pedido sin respuesta en 3 minutos, entonces pasa a rechazado y el reembolso queda encolado |
| HU-ORD-04 | Como vendedor quiero ofrecer un reemplazo antes de aceptar | Dado un pedido RECIBIDO, cuando pido un cambio, entonces el cliente lo ve y tiene 24 horas |
| HU-ORD-05 | Como encargado de stock quiero que lo reservado no se venda dos veces | Dado un pedido aceptado, cuando otro pedido pide el mismo producto, entonces solo cuenta el stock libre |
| HU-ORD-06 | Como dueño quiero que el pedido entregado sea una venta | Dado un pedido que pasa a ENTREGADO, entonces existe su venta con los mismos ítems |
| HU-ORD-07 | Como cliente quiero cancelar si me arrepentí antes de que lo acepten | Dado mi pedido RECIBIDO, cuando cancelo, entonces queda cancelado y se me devuelve el dinero |

## 16. Reglas de negocio

Las 7 invariantes de v0.1 se conservan como BR-ORD-001..007. Las demás salen del código.

| ID | Regla | Evidencia AS-IS | Estado |
|---|---|---|---|
| BR-ORD-001 | Pedidos es dueño del pedido y del snapshot de ítems aceptados. Entregas, Pagos, Inventario y Ventas son dueños de lo suyo. CONFIRMADO es la confirmación comercial y CANCELADO es terminal (R8-ORD-002 B1, F1) | `NEXT_STATES` (`order-states.ts:23-36`) | EXISTENTE |
| BR-ORD-002 | Toda operación valida negocio, actor, permiso y estado en el servidor | `CompanyScopedPrismaService`, `@CanonicalPermission`, `NEXT_STATES` | EXISTENTE |
| BR-ORD-003 | Los cambios conservan actor, momento, motivo y correlación; se corrige con operaciones compensatorias | `recordAudit` por transición; cancelar audita `CANCELAR_ORDEN` | EXISTENTE parcial: la creación no se audita y no hay `correlationId` (D-ORD-03) |
| BR-ORD-004 | Los reintentos no duplican efectos | `idempotencyKey = checkout:<id>`; `closeCheckout` reclama el checkout con `updateMany`; cancelar es idempotente | EXISTENTE |
| BR-ORD-005 | Ninguna transición por actualización arbitraria desde la interfaz | Solo los pasos de `NEXT_STATES`; ASIGNADO solo por `DeliveriesService.assign` | EXISTENTE |
| BR-ORD-006 | La información aceptada no cambia por cambios posteriores de datos maestros | `PedidoItem.precioUnitario`, `factor`, `ofertaId`, `origenPrecio` copiados del checkout | EXISTENTE (el nombre del producto no se copia: se lee de `Producto`, R-ORD-03) |
| BR-ORD-007 | Las reglas financieras, contables, fiscales y legales requieren validación especializada | — | Vigente |
| BR-ORD-008 | Todo pedido nace **pagado**: el checkout se convierte en pedido solo cuando Mercado Pago aprueba (OR-B4-055) | `StoreService.closeCheckout`; `POST /:slug/tienda/pedidos` → 410 | EXISTENTE |
| BR-ORD-009 | Un checkout sin pago vence a los **30 minutos**; uno pagado después igual se convierte en pedido | `CHECKOUT_MINUTES = 30`; `closeCheckout` acepta PENDIENTE y VENCIDO | EXISTENTE |
| BR-ORD-010 | El negocio tiene **3 minutos** para aceptar un pedido RECIBIDO; si no, se rechaza y se reembolsa | `ACCEPT_MINUTES = 3`; `OrderDeadlineService.rejectLate` | EXISTENTE |
| BR-ORD-011 | El cliente tiene **24 horas** para responder un cambio; si no, se cancela y se reembolsa (P04-V03) | `CHANGE_ANSWER_HOURS = 24`; `LATE_CHANGE_ANSWER` | EXISTENTE |
| BR-ORD-012 | Aceptar **reserva**: cada producto necesita lo pedido, libre de las reservas de otros pedidos. No mueve stock físico | `reserve` + `reservedByProduct` | EXISTENTE |
| BR-ORD-013 | El stock **sale** en el primer paso a EN_CAMINO o ENTREGADO, como movimientos `Venta`, con FEFO si hay vencimiento y FIFO si no (OR-B4-049) | `stockLeaves`, `takeOut` | EXISTENTE |
| BR-ORD-014 | Una entrega fallida devuelve el stock a los lotes de los que salió y lo deja reservado | `stockReturns`, `bringBack` | EXISTENTE |
| BR-ORD-015 | Se cancela antes de que salga el stock o después de una entrega fallida. Con la mercadería afuera, 409 | `CANCELLABLE_STATES` | EXISTENTE |
| BR-ORD-016 | En un **envío**, EN_CAMINO, ENTREGADO y ENTREGA_FALLIDA solo los da el repartidor | `COURIER_STEPS` | EXISTENTE |
| BR-ORD-017 | Al llegar a ENTREGADO nace la venta, en la misma transacción (D-SAL-07) | `createSaleFromDeliveredOrder` | EXISTENTE |
| BR-ORD-018 | Rechazar, cancelar o vencer un pedido pagado encola su reembolso en la misma transacción | `enqueueForOrderInTransaction` | EXISTENTE |
| BR-ORD-019 | El cliente cancela solo en RECIBIDO o REQUIERE_MODIFICACION | `customer-cancel.controller.ts:85` | EXISTENTE |
| BR-ORD-020 | Con la tienda pausada no se abren checkouts nuevos | `store.service.ts:410-426` | EXISTENTE |
| BR-ORD-021 | Los minutos de preparación solo se eligen al aceptar | `orders.service.ts:397` | EXISTENTE |
| BR-ORD-022 | Número de pedido único por negocio, asignado por la base con un lock por negocio | Trigger de `20261126010000_numero_pedido`; `@@unique([businessId, numero])` | EXISTENTE |
| BR-ORD-023 | Solo se valora un pedido ENTREGADO, una vez | `order-ratings.service.ts:51-67` | EXISTENTE |
| BR-ORD-024 | Un código de atribución inválido nunca impide el pedido (BR-ADS-001/002); un error inesperado de base sí lo hace fallar (BR-ADS-003, D-ADS-02 A) | Adenda §3 | PROPUESTO |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje | Dónde |
|---|---|---|---|
| 404 | Pedido de otro negocio o inexistente | «Pedido no encontrado» | `orders.service.ts:218, 342, 415, 555, 610` |
| 400 | Paso fuera de `NEXT_STATES` | «El pedido está en estado X, no se puede pasar a Y desde ahí.» | `:418` |
| 400 | Paso del repartidor dado por el equipo en un envío | «Este pedido es un envío: asignale un repartidor…» | `:423` |
| 400 | Carrera: otro usuario lo movió | «El pedido ya fue gestionado por otro usuario.» | `:439` |
| 400 | Carrera serializable (pedido o stock) | «…o su stock cambió al mismo tiempo. Actualizá y probá de nuevo.» | `:474` |
| 400 | Minutos de preparación fuera de la aceptación | «El tiempo de preparación se elige al aceptar el pedido.» | `:397` |
| 400 | Stock libre insuficiente al aceptar | «Stock insuficiente para «X»: disponible N, pedido M.» | `:741` |
| 409 | Pedir cambio o rechazar fuera de RECIBIDO | «Solo se puede pedir un cambio o rechazar un pedido antes de aceptarlo.» | `:557` |
| 409 | Carrera en pedir cambio o rechazar | «El pedido cambió de estado recién…» | `:568` |
| 409 | Cancelar con la mercadería afuera | «…no puede ser cancelado: su mercadería ya salió del local…» | `:628` |
| 409 | Cancelación concurrente | «El pedido cambió de estado mientras se cancelaba.» | `:714` |
| 409 | El cliente cancela después de la aceptación | Mensaje según el estado | `customer-cancel.controller.ts:85` |
| 403 | Cuenta de otra tienda | «Tu cuenta es de otra tienda» | `customer-cancel.controller.ts:50` |
| 409 | Tienda pausada o sin pedidos online | «El negocio no está tomando pedidos ahora. Probá de nuevo después de las HH:MM.» | `store.service.ts:410-426` |
| 400 | Producto no disponible o sin precio al abrir el checkout | «Producto X no disponible» | `store.service.ts:234-261` |
| 409 | Valorar antes de recibir o dos veces | «Podés calificar el pedido cuando te llegue.» · «Ya calificaste este pedido.» | `order-ratings.service.ts:52, 67` |
| 410 | Pedido viejo sin cuenta ni pago | «Para pedir, entrá con tu cuenta y pagá el pedido con Mercado Pago.» | `public-store.controller.ts` (`createOrder`) |

Nota: las transiciones inválidas responden **400**, no 409. v0.1 pedía errores tipados; hoy son mensajes sin `code`. Se propone sumar `code` sin cambiar el texto ni el HTTP (§24.5).

Excepciones de v0.1 §10 y cómo se resuelven hoy:

| Excepción | Tratamiento AS-IS |
|---|---|
| Conflicto de concurrencia | `SERIALIZABLE` + `updateMany` condicionado; el perdedor recibe 400 o 409 y relee |
| Duplicación o reintento | `idempotencyKey` del checkout; cancelar idempotente |
| Dependencia no disponible | Mercado Pago caído: el checkout queda PENDIENTE y vence; reembolso fallido: reintentos con espera creciente y luego FALLIDO |
| Evento tardío | Pago aprobado tarde: igual crea el pedido |
| Operación parcial | No existe: todo en una transacción |
| Tenant suspendido | A verificar: no se encontró un control propio en Pedidos |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Pedido {
    <<Aggregate Root>>
    +id
    +businessId
    +numero
    +estado
    +canalOrigen
    +tipoEntrega
    +total
    +costoEnvio
    +aceptarAntes
    +aceptar(minutosPreparacion)
    +rechazar(motivo)
    +pedirCambio(motivo)
    +mover(estado)
    +cancelar(motivo)
  }
  class PedidoItem {
    +productoId
    +presentacionId
    +factor
    +cantidad
    +precioUnitario
    +descuentoItem
    +ofertaId
    +origenPrecio
  }
  class CheckoutPedido {
    <<CHK>>
    +estado
    +lineas
    +venceAt
  }
  class ReembolsoPedido {
    <<PAY>>
    +monto
    +estado
    +intentos
  }
  class ValoracionPedido
  class Venta {
    <<SAL>>
  }
  Pedido "1" *-- "1..*" PedidoItem
  CheckoutPedido "1" --> "0..1" Pedido : se convierte
  Pedido "1" --> "0..*" ReembolsoPedido
  Pedido "1" --> "0..1" Venta : al entregar
  Pedido "1" --> "0..1" ValoracionPedido
```

| Agregado | Raíz | Invariantes |
|---|---|---|
| Pedido | `Pedido` | BR-ORD-001, 004, 005, 010..019, 022 |
| Checkout | `CheckoutPedido` (dueño CHK) | BR-ORD-008, 009 |
| Reembolso | `ReembolsoPedido` (dueño PAY) | Único por `(businessId, pagoId)` |

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | Estado | Notas |
|---|---|---|---|
| `Pedido` | ORD | EXISTENTE | `schema.prisma:1191` |
| `PedidoItem` | ORD | EXISTENTE | `schema.prisma:1294` |
| `CheckoutPedido` | CHK | EXISTENTE | `schema.prisma:2132` |
| `ReembolsoPedido` | PAY | EXISTENTE | `schema.prisma:2169` |
| `ValoracionPedido` | ORD | EXISTENTE | `schema.prisma:3395` |
| `PosicionRepartidor`, `PagoRepartidor` | FUL | EXISTENTE | Se especifican en SPEC-FUL-001 |
| `Empresa.pedidosPausadosHasta` | TEN (campo usado por ORD) | EXISTENTE | — |
| Historial de transiciones | ORD | PROPUESTO (D-ORD-06 A, aprobada 2026-12-21) | Hoy vive en `AuditLog` (`PEDIDO_ESTADO`, `CANCELAR_ORDEN`) |
| `CheckoutPedido.codigoAtribucion` (o equivalente) | CHK | PROPUESTO (D-ORD-05 B, aprobada 2026-12-21) | La adenda no previó dónde guardar el código entre el carrito y el pago |

**Equivalencias con el modelo conceptual de v0.1** (que se retira por no coincidir con el código):

| v0.1 | AS-IS |
|---|---|
| `ORDER` | `Pedido` (`status` → `estado`, `channel` → `canalOrigen`, `order_number` → `numero`, `confirmed_at` → `aceptadoAt`; `currency` no existe: todo es ARS) |
| `ORDER_ITEM` | `PedidoItem` (`sku_snapshot` y `name_snapshot` no existen; `unit_price_snapshot` → `precioUnitario`) |
| `ORDER_STATUS_HISTORY` | No existe como tabla; `AuditLog` (D-ORD-06) |
| `ORDER_ADJUSTMENT` | No existe; los ajustes son `descuento`, `descuentoItem` y `costoEnvio` |
| `ORDER_ADDRESS_SNAPSHOT` | Columnas de entrega en `Pedido` (`direccionEntrega`, `indicacionesEntrega`, `latEntrega`, `lngEntrega`, `kmEntrega`) |
| `ORDER_EVENT_OUTBOX` | `ProcessOutbox` de D2 (PROPUESTO, D-ORD-02) |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Pedido : "negocio"
  Cliente ||--o{ Pedido : "compra"
  Pedido ||--|{ PedidoItem : "ítems"
  Producto ||--o{ PedidoItem : "producto"
  Presentacion ||--o{ PedidoItem : "presentación"
  CheckoutPedido |o--o| Pedido : "se convierte"
  Pedido ||--o{ ReembolsoPedido : "reembolsos"
  Pago ||--o{ ReembolsoPedido : "sobre el pago"
  Pedido ||--o| Venta : "al entregar"
  Pedido ||--o{ ValoracionPedido : "valoración"
  Usuario |o--o{ Pedido : "repartidor"
  Pedido {
    string id PK "uuid"
    string businessId FK
    string clienteId FK "compuesta con businessId"
    string usuarioId FK "último actor, nullable"
    string estado "EstadoPedido"
    string canalOrigen
    decimal total "18,2"
    decimal descuento "18,2"
    int numero UK "por negocio, trigger"
    string idempotencyKey "checkout:id"
    string tipoEntrega "RETIRO ENVIO, nullable"
    string direccionEntrega
    float latEntrega
    float lngEntrega
    float kmEntrega
    decimal costoEnvio "18,2"
    datetime aceptarAntes "plazo vigente"
    datetime listoEstimado
    datetime aceptadoAt
    datetime listoAt
    datetime salioAt
    datetime entregadoAt
    string repartidorId FK "FUL"
    string codigoEntrega "FUL"
    string motivoModificacion
  }
  PedidoItem {
    string id PK
    string pedidoId FK
    string productoId FK
    string presentacionId FK "nullable"
    decimal factor "18,4"
    decimal cantidad "18,4"
    decimal precioUnitario "18,2"
    decimal descuentoItem "18,2"
    string ofertaId FK "nullable"
    string origenPrecio "nullable"
    decimal descuentoFidelizacionPorcentaje "5,2"
  }
  CheckoutPedido {
    string id PK
    string estado "PENDIENTE PAGADO VENCIDO"
    json lineas "congeladas"
    decimal total
    datetime venceAt "30 min"
    string pedidoId UK "nullable"
    string conversationId "si vino del chat"
  }
  ReembolsoPedido {
    string id PK
    string pagoId UK
    decimal monto
    string estado "PENDIENTE REALIZADO FALLIDO"
    int intentos
    datetime proximoIntento
  }
```

### 20.1 Diccionario de `Pedido` (EXISTENTE)

| Campo | Tipo | Regla | Nota |
|---|---|---|---|
| `estado` | `EstadoPedido` | 12 valores (§21) | Default RECIBIDO |
| `canalOrigen` | text | Canal de la tienda o del chat | Lo copia el checkout |
| `total` / `descuento` / `costoEnvio` | decimal(18,2) | ≥ 0 | ARS |
| `numero` | int | Único por negocio | Trigger con lock por negocio |
| `idempotencyKey` | text | `checkout:<id>` | BR-ORD-004 |
| `aceptarAntes` | timestamp | 3 min en RECIBIDO, 24 h en REQUIERE_MODIFICACION | Índice `(estado, aceptarAntes)` para el barrido |
| `usuarioId` | text | Se pisa en cada transición | No sirve como historial (D-ORD-06) |
| `aceptadoAt`, `listoAt`, `salioAt`, `entregadoAt` | timestamp | Se fijan la primera vez (`stepTimes`) | Base de los tiempos de PI |
| `motivoModificacion` | text | Motivo del cambio pedido | P04-V03 |
| `repartidorId`, `codigoEntrega`, `intentosCodigo`, `pagoRepartidorId` | — | Los usa FUL | SPEC-FUL-001 |

## 21. Estados y transiciones

### 21.1 Pedido (EXISTENTE, `order-states.ts`)

```mermaid
stateDiagram-v2
  [*] --> RECIBIDO: pago aprobado (closeCheckout)
  RECIBIDO --> CONFIRMADO: aceptar (ORDER_CONFIRM), reserva
  RECIBIDO --> REQUIERE_MODIFICACION: pedir cambio
  RECIBIDO --> RECHAZADO: rechazar o vencen 3 min
  RECIBIDO --> CANCELADO: cancela el negocio o el cliente
  REQUIERE_MODIFICACION --> RECIBIDO: el cliente acepta
  REQUIERE_MODIFICACION --> CANCELADO: el cliente cancela o vencen 24 h
  CONFIRMADO --> EN_PREPARACION
  CONFIRMADO --> LISTO
  CONFIRMADO --> EN_CAMINO
  CONFIRMADO --> ENTREGADO: retiro
  CONFIRMADO --> CANCELADO
  EN_PREPARACION --> LISTO
  EN_PREPARACION --> EN_CAMINO
  EN_PREPARACION --> ENTREGADO
  EN_PREPARACION --> CANCELADO
  LISTO --> ASIGNADO: asignar repartidor (FUL)
  LISTO --> EN_CAMINO
  LISTO --> ENTREGADO
  LISTO --> CANCELADO
  ASIGNADO --> ASIGNADO: otro repartidor
  ASIGNADO --> EN_CAMINO
  ASIGNADO --> ENTREGADO
  ASIGNADO --> CANCELADO
  EN_CAMINO --> ENTREGADO
  EN_CAMINO --> ENTREGA_FALLIDA
  ENTREGA_FALLIDA --> ASIGNADO
  ENTREGA_FALLIDA --> EN_CAMINO
  ENTREGA_FALLIDA --> ENTREGADO
  ENTREGA_FALLIDA --> CANCELADO
  ENTREGADO --> [*]
  RECHAZADO --> [*]
  CANCELADO --> [*]
```

`PARCIALMENTE_ENTREGADO` existe en el enumerado, sin transiciones de entrada ni de salida (D-ORD-01). v0.1 lo dibujaba desde EN_CAMINO.

| Transición | Actor | Condición | Efectos | Auditoría AS-IS | Evento (PROPUESTO) |
|---|---|---|---|---|---|
| → RECIBIDO | Sistema | Pago aprobado | Crea pedido, ítems y número; asocia el chat | — (D-ORD-03) | `OrderReceived` |
| RECIBIDO → CONFIRMADO | Equipo con `ORDER_CONFIRM` | Stock libre suficiente | Reserva; `aceptadoAt`, `listoEstimado`; aviso al cliente | `PEDIDO_ESTADO` | `OrderConfirmed` |
| RECIBIDO → REQUIERE_MODIFICACION | Equipo con `ORDERS_MANAGE` | Motivo | Plazo de 24 h; aviso al cliente | Sí (`moveBeforeAccept`) | `OrderChangeRequested` |
| RECIBIDO → RECHAZADO | Equipo con `ORDER_CANCEL` o sistema | Motivo opcional; vencimiento | Reembolso encolado | Sí | `OrderRejected` (`motivo: NEGOCIO` o `VENCIDO`) |
| REQUIERE_MODIFICACION → RECIBIDO | Cliente | Dentro de las 24 h | 3 minutos nuevos | A verificar | `OrderChangeAccepted` |
| → EN_PREPARACION / LISTO | Equipo con `ORDERS_MANAGE` | `NEXT_STATES` | `listoAt` | `PEDIDO_ESTADO` | `OrderPreparing` / `OrderReady` |
| → ASIGNADO | Equipo con `ORDERS_MANAGE` | Desde LISTO, ASIGNADO o ENTREGA_FALLIDA | Repartidor y código (FUL) | Sí (FUL) | `OrderAssigned` |
| → EN_CAMINO | Equipo (retiro) o repartidor (envío) | BR-ORD-016 | Sale el stock si es el primer paso que lo saca; `salioAt` | `PEDIDO_ESTADO` | `OrderDispatched` |
| → ENTREGADO | Equipo (retiro) o repartidor con el código (envío) | BR-ORD-016 | Sale el stock si no había salido; nace la venta; `entregadoAt` | `PEDIDO_ESTADO` | `OrderDelivered` |
| EN_CAMINO → ENTREGA_FALLIDA | Repartidor | Motivo | El stock vuelve, reservado | Sí (FUL) | `OrderDeliveryFailed` |
| → CANCELADO | Equipo con `ORDER_CANCEL`, cliente o sistema | BR-ORD-015, 019 | Libera la reserva, devuelve lo que salió, encola el reembolso | `CANCELAR_ORDEN` | `OrderCancelled` |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Pedidos — contexto
  Person(cliente, "Cliente", "Compra en la tienda o en el chat")
  Person(equipo, "Equipo del negocio", "OWNER, ADMIN, VENDEDOR, GESTOR_DE_STOCK")
  Person(repartidor, "Repartidor", "DELIVERIES_OWN")
  System(wapsell, "Wapsell", "Tienda, panel y API")
  System_Ext(mp, "Mercado Pago", "Cobro y reembolso")
  Rel(cliente, wapsell, "Paga, sigue, cancela, valora")
  Rel(equipo, wapsell, "Acepta, prepara, despacha, cancela")
  Rel(repartidor, wapsell, "Sale, entrega con código")
  Rel(wapsell, mp, "Preferencia de pago, reembolsos")
  Rel(mp, wapsell, "Webhook de pago aprobado")
```

```mermaid
C4Container
  title Pedidos — contenedores
  Person(cliente, "Cliente")
  Person(equipo, "Equipo")
  Container(app, "App Cliente y tienda", "Remix PWA", "Carrito, pago, seguimiento")
  Container(panel, "Panel del negocio", "Remix PWA", "Pedidos, En vivo, Detalle, Entregas")
  Container(api, "API", "NestJS", "orders, store, payments, sales, inventory")
  Container(rt, "Tiempo real", "Gateway en proceso", "OrderEventsService")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS por negocio", "Pedido, PedidoItem, CheckoutPedido")
  System_Ext(mp, "Mercado Pago")
  Rel(cliente, app, "Usa")
  Rel(equipo, panel, "Usa")
  Rel(app, api, "REST")
  Rel(panel, api, "REST")
  Rel(api, rt, "changed(businessId, orderId)")
  Rel(rt, panel, "Aviso de recarga")
  Rel(api, db, "SQL SERIALIZABLE en transiciones")
  Rel(api, mp, "HTTPS")
```

```mermaid
C4Component
  title Pedidos — componentes de la API
  Container_Boundary(api, "API") {
    Component(oc, "OrdersController", "/pedidos/*", "Panel")
    Component(os, "OrdersService", "Servicio", "Transiciones, reserva, salida, cancelación")
    Component(st, "order-states.ts", "Reglas puras", "NEXT_STATES, CANCELLABLE_STATES, stockLeaves")
    Component(dl, "OrderDeadlineService", "Barrido", "3 min y 24 h")
    Component(cc, "CustomerCancelController", "/:slug/tienda/mis-pedidos/*", "Cliente")
    Component(ss, "StoreService", "CHK", "openCheckout, closeCheckout")
    Component(rf, "OrderRefundsService", "PAY", "Reembolsos con reintentos")
    Component(sf, "createSaleFromDeliveredOrder", "SAL", "Venta al entregar")
    Component(ev, "OrderEventsService", "En memoria", "Pantallas en vivo")
    Component(nt, "OrderNoticeService", "Avisos", "Tarjeta en el chat del cliente")
  }
  Rel(oc, os, "usa")
  Rel(os, st, "consulta")
  Rel(os, rf, "encola en la tx")
  Rel(os, sf, "crea venta en la tx")
  Rel(os, ev, "avisa")
  Rel(dl, os, "rechaza o cancela")
  Rel(cc, os, "cancela, acepta cambio")
  Rel(ss, ev, "pedido nuevo")
  Rel(ss, nt, "received")
```

## 23. Arquitectura backend

| Componente | Archivo | Responsabilidad | Estado |
|---|---|---|---|
| `OrdersController` | `orders/orders.controller.ts` | Rutas del panel con `@CanonicalPermission` | EXISTENTE |
| `OrdersService` | `orders/orders.service.ts` (≈ 860 líneas) | `board`, `list`, `get`, `updateStatus`, `moveBeforeAccept` (cambio y rechazo), `cancelOrder`, `pauseOrders`, `trackForCustomer`, `deliveries`; reserva, salida y vuelta de stock | EXISTENTE |
| `order-states.ts` | `orders/order-states.ts` | Reglas puras con tests (`order-states.spec.ts`) | EXISTENTE |
| `OrderDeadlineService` | `orders/order-deadline.service.ts` | Barrido cada 15 s (`setInterval`, `SWEEP_MS`) sobre `(estado, aceptarAntes)`; sobrevive a reinicios porque el plazo está en la fila | EXISTENTE |
| `CustomerCancelController` | `orders/customer-cancel.controller.ts` | Detalle, cancelar y aceptar el cambio desde la tienda | EXISTENTE |
| `OrderRatingsService` | `orders/order-ratings.service.ts` | Valoraciones | EXISTENTE |
| `DeliveriesService` / `DeliveriesController` | `orders/deliveries.*` | Repartidores (SPEC-FUL-001) | EXISTENTE |
| `OrderEventsService` | `orders/order-events.service.ts` | Bus en memoria, best-effort, solo ids; la pantalla relee por HTTP | EXISTENTE |
| `StoreService.openCheckout` / `closeCheckout` | `store/store.service.ts` | Crear el pedido pagado una sola vez | EXISTENTE |
| `OrderRefundsService` | `payments/mercadopago/order-refunds.service.ts` | Encolar y procesar reembolsos (`processDue`, espera creciente) | EXISTENTE |
| `recordAudit` | auditoría común | Auditoría por transición | EXISTENTE |
| `OrderEventPublisher` | — | Outbox D2 en la misma transacción | PROPUESTO (D-ORD-02) |
| `AttributionCapturePort.capture` en `closeCheckout` | — | Captura del código (adenda P2) | PROPUESTO (D-ORD-05) |

Cada transición corre en una transacción `SERIALIZABLE` con `updateMany` condicionado por el estado leído: si otro usuario movió el pedido, la condición no encuentra la fila y se responde el error de carrera (`orders.service.ts:427-440`).

## 24. APIs, DTOs y contratos

### 24.1 Panel (`/pedidos`) — EXISTENTE

| Método y ruta | Permiso | Descripción |
|---|---|---|
| `GET /pedidos?estado` | `ORDERS_VIEW` | Lista del negocio |
| `GET /pedidos/tablero` | `ORDERS_VIEW` | Columnas de En vivo y `pausadoHasta` |
| `GET /pedidos/entregas` | `ORDERS_VIEW` | Entregas recientes (FUL) |
| `GET /pedidos/:id` | `ORDERS_VIEW` | Detalle con ítems, pagos y reembolsos |
| `PATCH /pedidos/:id/estado` | `ORDER_STATUS_CHANGE` | `UpdateOrderStatusDto { estado, minutosPreparacion? }`; CANCELADO deriva a `cancelOrder` |
| `POST /pedidos/:id/pedir-cambio` | `ORDER_STATUS_CHANGE` (sin `estado`: `ORDERS_MANAGE`) | `{ motivo }` |
| `POST /pedidos/:id/rechazar` | `ORDER_CANCEL` | `{ motivo? }` |
| `POST /pedidos/:id/cancel` | `ORDER_CANCEL` | `{ motivo? }`; idempotente |
| `PUT /pedidos/pausa` | `ORDER_STATUS_CHANGE` | `{ minutos: 0 | 30 }` → `{ pausadoHasta }` |
| `GET /pedidos/repartidores`, `PUT /pedidos/:id/repartidor`, `GET /pedidos/repartidores/a-pagar`, `POST /pedidos/repartidores/:usuarioId/pagar` | `ORDERS_MANAGE` / `COURIER_PAYOUTS` | FUL |

### 24.2 Tienda (`/:businessSlug/tienda`) — EXISTENTE

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `POST mis-pedidos` | Cliente con cuenta | Abre el checkout (no crea el pedido) |
| `POST mis-checkouts/:id/pagar`, `POST mis-pedidos/:id/pagar` | Cliente | Preferencia de Mercado Pago |
| `GET mis-pedidos` | Cliente | Sus pedidos en este negocio |
| `GET mis-pedidos/:id` | Cliente | Seguimiento propio con tiempos y reembolsos |
| `POST mis-pedidos/:id/cancelar` | Cliente | Antes de la aceptación |
| `POST mis-pedidos/:id/aceptar-cambio` | Cliente | P04-V03 |
| `GET/POST mis-pedidos/:id/valoracion`, `GET valoraciones` | Cliente / público | Valoraciones |
| `GET pedidos/:id` | Público por id | Seguimiento sin datos de otros |
| `POST pedidos` | — | 410 Gone (OR-B4-055) |

### 24.3 Contratos internos — EXISTENTE

| Función | Dueño | Contrato |
|---|---|---|
| `closeCheckout(companyId, checkoutId)` | CHK | `{ order, created }`; idempotente |
| `createSaleFromDeliveredOrder(tx, companyId, order, userId)` | SAL | Dentro de la transacción del pedido |
| `enqueueForOrderInTransaction(tx, …)` | PAY | Un reembolso por pago, dentro de la transacción |
| `OrderEventsService.changed(businessId, orderId, customerId, nuevo, team)` | ORD | Solo ids, sin garantía de entrega |

### 24.4 Adenda RED-001 (absorbida) — PROPUESTO

La captura del código entra en `closeCheckout`, que es donde nace el pedido (adenda P2, `store.service.ts:477`). El código lo escribe el cliente antes, al abrir el checkout. La adenda proponía sumar `codigoAtribucion`, `codigoVia` y `linkVistoAt` al DTO de creación del pedido de tienda, pero ese DTO abre el checkout y no crea el pedido: falta dónde guardar el código hasta que llega el pago (D-ORD-05). El pedido no emite evento de venta: el evento `sales.SaleCompleted` con `pedidoId` sale de `createSaleFromDeliveredOrder` (adenda P3, dueño SAL). Respuesta: campo opcional `atribucion?: { estado: 'CAPTURADA' | 'NO_VALIDA' }`.

### 24.5 PROPUESTO

| Cambio | Para qué |
|---|---|
| Campo `code` en los errores de §17 (por ejemplo `TRANSICION_INVALIDA`, `PASO_DEL_REPARTIDOR`, `STOCK_INSUFICIENTE`, `PEDIDO_EN_CAMINO`, `TIENDA_PAUSADA`) | Errores tipados de v0.1 sin cambiar el texto ni el HTTP |
| `GET /pedidos/:id/historial` | Transiciones con actor y momento (D-ORD-06) |

## 25. Eventos de dominio e integración

AS-IS: solo `OrderEventsService` (en memoria, para las pantallas abiertas) y los avisos al cliente (`OrderNoticeService`). No hay eventos de proceso ni outbox. v0.1 proponía ORDER_CREATED, ORDER_CONFIRMED, ORDER_AMENDED, ORDER_CANCELLED y ORDER_COMPLETED; se reemplazan por el catálogo de abajo, alineado con los estados reales.

| Evento (PROPUESTO) | Cuándo | Payload mínimo (sin datos personales) |
|---|---|---|
| `OrderReceived` | `closeCheckout` crea el pedido | pedidoId, numero, canal, tipoEntrega, total, costoEnvio, cantidad de ítems |
| `OrderConfirmed` | → CONFIRMADO | pedidoId, minutosPreparacion |
| `OrderChangeRequested` / `OrderChangeAccepted` | Cambio pedido / aceptado | pedidoId |
| `OrderRejected` | → RECHAZADO | pedidoId, motivo: NEGOCIO o VENCIDO (sin el texto) |
| `OrderPreparing` / `OrderReady` | → EN_PREPARACION / LISTO | pedidoId |
| `OrderAssigned` | → ASIGNADO (FUL) | pedidoId |
| `OrderDispatched` | → EN_CAMINO | pedidoId |
| `OrderDelivered` | → ENTREGADO | pedidoId, ventaId |
| `OrderDeliveryFailed` | → ENTREGA_FALLIDA | pedidoId |
| `OrderCancelled` | → CANCELADO | pedidoId, actor: NEGOCIO, CLIENTE o SISTEMA, estadoPrevio |
| `OrderRefundQueued` | Reembolso encolado | pedidoId, monto |

Todos se escriben en el outbox **en la misma transacción** que el cambio (D-ORD-02). Los consumidores deduplican por `event_id` y toleran el desorden (v0.1 §6).

## 26. Arquitectura frontend

| Superficie | Ruta | Marco `panel-layout` (roadmap §3) | Estado |
|---|---|---|---|
| Panel | `_business.panel.pedidos.tsx` (200 líneas) | 🟩 `PageHeader`, 5 KPIs, `FilterBar`, tabla, paginación | EXISTENTE |
| Panel | `_business.panel.pedidos_.vivo.tsx` (514 líneas) | 🟧 `PageHeader` y KPIs; tablero por columnas, sin filtros | EXISTENTE |
| Panel | `_business.panel.pedidos_.$id.tsx` (383 líneas) | 🟧 `PageHeader`; tiene 1 color hex suelto | EXISTENTE |
| Panel | `_business.panel.pedidos_.entregas.tsx` | 🟩 (FUL) | EXISTENTE |
| App | `_customer.carrito.tsx`, `_customer.tienda_.$slug_.pagar.$checkoutId.tsx` | — | EXISTENTE (CHK) |
| App | `_customer.tienda_.$slug_.pedido.$id.tsx` | — | EXISTENTE |

La normalización del panel va en un PR aparte (roadmap §4, pasos 3 y 4). Este SSD no cambia pantallas.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel del negocio"]
    M["Ítem Pedidos"] --> V01["ORD-V01 Pedidos"]
    M --> V02["ORD-V02 En vivo"]
    M --> V04["Entregas (FUL)"]
    V01 --> V03["ORD-V03 Detalle"]
    V02 --> V03
    V04 --> V03
  end
  subgraph App["App Cliente"]
    T["Tienda"] --> V05["ORD-V05 Carrito"]
    V05 --> V06["ORD-V06 Pagar"]
    V06 --> V07["ORD-V07 Seguimiento"]
    C["Mis pedidos"] --> V07
    V07 --> V08["ORD-V08 Valorar"]
  end
```

### 27.2 Flujo de navegación (pedido nuevo en el panel)

```mermaid
flowchart LR
  A["Entra un pedido pagado"] --> B["En vivo suena y muestra Nuevos"]
  B --> C{"¿Qué hace el equipo?"}
  C -- "Aceptar" --> D["Elige minutos de preparación"]
  D --> E["Preparando"]
  C -- "Pedir cambio" --> F["Escribe el motivo"]
  F --> G["Espera al cliente 24 h"]
  C -- "Rechazar" --> H["Motivo opcional, reembolso"]
  C -- "Nada en 3 min" --> I["Rechazo automático, reembolso"]
  E --> J{"¿Retiro o envío?"}
  J -- "Retiro" --> K["Listo, Entregado"]
  J -- "Envío" --> L["Asignar repartidor (FUL)"]
```

### 27.3 User journey

```mermaid
journey
  title Del pago a la entrega
  section Cliente
    Arma el carrito: 4: Cliente
    Paga con Mercado Pago: 3: Cliente
    Ve el pedido por confirmar: 4: Cliente
  section Negocio
    Escucha el aviso y acepta: 4: Equipo
    Prepara: 3: Equipo
    Entrega o asigna repartidor: 4: Equipo
  section Cierre
    Recibe el pedido: 5: Cliente
    Valora: 4: Cliente
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph W1["ORD-V02 En vivo"]
    K["KPIs"] --> COL["Columnas: Nuevos, Preparando, Listos, En camino"]
    COL --> CARD["Tarjeta del pedido"]
  end
  CARD -- "Aceptar" --> ACC["PATCH estado CONFIRMADO"] --> COL
  CARD -- "Rechazar o pedir cambio" --> REJ["POST rechazar o pedir-cambio"] --> COL
  CARD -- "Mover" --> MOV["PATCH estado"] --> COL
  CARD -- "Ver" --> DET["ORD-V03 Detalle"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Tablero: datos
  Cargando --> Error: falla la API
  Tablero --> Enviando: acción en una tarjeta
  Enviando --> Tablero: OK, relee
  Enviando --> Aviso: 400 o 409
  Aviso --> Tablero: relee
  Tablero --> Tablero: aviso de tiempo real
  Error --> Cargando: reintentar
```

### ORD-V01 — Pedidos (panel)

| Atributo | Especificación |
|---|---|
| Objetivo | Ver todos los pedidos y filtrarlos |
| Proceso | P-ORD-02..05 (lectura) |
| Actor | `ORDERS_VIEW` |
| Entrada | Ítem Pedidos → `/panel/pedidos` |
| Layout | `PageHeader` «Pedidos» con el botón «Pedidos en vivo»; 5 KPIs (Pedidos hoy con variación, Por confirmar, En preparación, En camino, Vendido hoy sin cancelados); `FilterBar` (período, canal, estado); tabla (N°, cliente, fecha y hora, canal, productos, total, estado); paginación |
| Datos | `GET /pedidos` (toda la lista; los filtros y la paginación se aplican en el loader) |
| Estados | Vacío por filtros; error de API |
| Acciones | Ir al detalle |
| Criterios | Los KPIs con link filtran la tabla; «Vendido hoy» excluye cancelados |
| Riesgo | El loader trae todos los pedidos y filtra en memoria (R-ORD-04) |

### ORD-V02 — Pedidos en vivo (panel)

| Atributo | Especificación |
|---|---|
| Objetivo | Atender los pedidos del momento |
| Proceso | P-ORD-02, 03, 07 y la asignación de FUL |
| Actor | `ORDERS_VIEW`; acciones según permiso |
| Entrada | Botón «Pedidos en vivo» → `/panel/pedidos/vivo` |
| Layout | `PageHeader` con «Activar sonido» y pausa; KPIs (Nuevos, Preparando, Listos, En camino, A pagar a repartidores si corresponde); columnas por estado; tarjetas; sección «A pagar a cada repartidor» |
| Acciones (`intent`) | `accept` (con minutos), `reject`, `change`, `move`, `assign`, `payCourier`, `pause` |
| Datos | `GET /pedidos/tablero`, `/pedidos/repartidores`, `/pedidos/repartidores/a-pagar` |
| Tiempo real | Se suscribe a los avisos y relee; suena con `playChime` si el sonido está activado |
| Estados | Mensaje de error de la API sobre la tarjeta; pausa visible con su hora |
| Eventos PI | `OrderConfirmed`, `OrderRejected`, `OrderChangeRequested`, etc. (PROPUESTOS) |
| Accesibilidad | Botón de sonido con `aria-pressed`; títulos de columna con `h2` |
| Criterios | (1) Un pedido nuevo aparece sin recargar; (2) aceptar sin stock libre muestra el error y no mueve nada; (3) la pausa impide checkouts nuevos |

### ORD-V03 — Detalle del pedido (panel)

| Atributo | Especificación |
|---|---|
| Objetivo | Ver y operar un pedido |
| Entrada | Desde V01, V02 o Entregas → `/panel/pedidos/:id` |
| Contenido | Encabezado con número y estado; cliente; ítems con presentación; entrega; pagos con su estado (Aprobado, Pendiente, En proceso, Rechazado, Cancelado, Reembolso parcial, Reembolsado); reembolsos; tiempos |
| Acciones (`intent`) | `confirm`, `move`, `pedir-cambio`, `rechazar`, `cancel` |
| Endpoints | `GET /pedidos/:id` y los de §24.1 |
| Criterios | Solo ofrece los pasos de `NEXT_STATES` para el estado actual; cancelar pide confirmación |
| Deuda de marco | 1 color hex suelto (roadmap §3) |

### ORD-V05 — Carrito y ORD-V06 — Pagar (App Cliente)

Pertenecen a CHK. Para Pedidos importan: el carrito no reserva stock; al pagar se congelan líneas y precios; si la tienda está pausada no se abre el checkout; el checkout vence a los 30 minutos. Cuando exista ATR, el campo «¿Te recomendó alguien?» va en el checkout (adenda §5).

### ORD-V07 — Seguimiento del pedido (App Cliente)

| Atributo | Especificación |
|---|---|
| Objetivo | Saber en qué está el pedido |
| Entrada | Después de pagar, desde Mis pedidos o desde la tarjeta del chat → `/tienda/:slug/pedido/:id` |
| Contenido | Número, estado en palabras (`STATE_NAMES`), tiempos de cada paso, entrega, posición del repartidor si está en camino (FUL), reembolsos |
| Acciones | Cancelar (solo RECIBIDO o REQUIERE_MODIFICACION); aceptar el cambio; valorar al entregarse |
| Tiempo real | El aviso `customerId` del bus relee la pantalla |
| Criterios | Nunca muestra datos de otro cliente; un pedido de otro negocio → 404 |

### ORD-V08 — Valorar (App Cliente)

Solo con el pedido ENTREGADO y una sola vez (`order-ratings.service.ts`).

ORD-V04 no se usa en este documento: la pantalla Entregas del panel es de SPEC-FUL-001.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura de eventos

El catálogo de §25 es la fuente. Hoy nada llega a PI (D-ORD-02). Proceso PI único: `ORD.PEDIDO`, con un caso por pedido (`process_instance_id = pedidoId`). El checkout previo (CHK) y la entrega (FUL) se correlacionan por `correlation_id`.

Mientras no exista el outbox, los tiempos de las etapas ya se pueden reconstruir de las columnas `createdAt`, `aceptadoAt`, `listoAt`, `salioAt` y `entregadoAt`, y las transiciones de `AuditLog` (`PEDIDO_ESTADO`, `CANCELAR_ORDEN`). Es una fuente de respaldo con huecos: la creación no se audita y `usuarioId` se pisa (D-ORD-03, D-ORD-06).

### 28.B Contrato canónico

| Campo | Valor en ORD |
|---|---|
| `tenant_id` | `businessId` |
| `process_id` | `ORD.PEDIDO` |
| `process_instance_id` | `pedidoId` |
| `process_version` | `1` (los 12 estados de `EstadoPedido`) |
| `activity_id` | Nombre del evento sin prefijo (`Confirmed`) |
| `event_id` | uuid v7 del outbox |
| `entity_type` / `entity_id` | `Pedido` / `pedidoId` |
| `previous_state` / `current_state` | Estados de §21 |
| `occurred_at` | Momento de la transacción |
| `recorded_at` | Escritura en el outbox |
| `actor_id` | userId del equipo, id del cliente o `SYSTEM` (barrido) |
| `correlation_id` | `checkoutId` en todo el caso, para unir checkout, pago, pedido, entrega y venta |
| `causation_id` | En `OrderDelivered`, el evento del repartidor (FUL); en `OrderRejected` por vencimiento, el barrido |
| `result` | `OK` o el código de rechazo |
| `source` | `api.orders`, `api.store` o `api.deliveries` |

Se distinguen eventos de dominio (§25), eventos de proceso (este contrato), logs técnicos (`orders.changed.failed` del bus) y métricas (§32).

### 28.C Casos de análisis

- Duración del pedido y de cada etapa: recibido → aceptado, aceptado → listo, listo → salió, salió → entregado.
- Frecuencia y volumen por hora, día, canal y tipo de entrega.
- Excepciones: rechazos por el negocio y por vencimiento, cambios pedidos y su respuesta, entregas fallidas; tiempo hasta resolverlas.
- Reversiones: cancelaciones después de aceptar, reembolsos fallidos.
- Patrones por negocio, canal y tipo de entrega (nunca por persona del equipo).
- Variantes: ¿pasa por EN_PREPARACION y LISTO o salta directo?
- Cumplimiento: 0 pedidos en RECIBIDO pasados 3 minutos; 0 ENTREGADO sin venta; 0 CANCELADO o RECHAZADO pagado sin reembolso.
- Anomalías: picos de rechazos por vencimiento (negocio sin mirar el panel), pausas largas.
- Propias: precisión del tiempo de preparación prometido (`listoEstimado` contra `listoAt`); efecto de la pausa en los pedidos perdidos.

### 28.D Data Mining

| Caso | Uso | Cuidado |
|---|---|---|
| Anomalías | Rechazos por vencimiento anormales | Alerta sobre el proceso del negocio (D-CASH-20) |
| Patrones | Productos que más disparan pedidos de cambio | Correlación, no causa |
| Clustering | Negocios según su ritmo de atención | Sin datos personales |
| Asociación | Tipo de entrega y entregas fallidas | No causal |
| Predicción de riesgo | Pedido con riesgo de vencer sin respuesta | Sobre el pedido, no sobre el cliente ni el empleado |
| Predicción de tiempos | Tiempo de preparación real | Requiere 3 meses de datos |
| Retrabajo | Pedidos con cambio y re-aceptación | Señal de stock desactualizado en el catálogo |

### 28.E Process Mining

- **Discovery** de `ORD.PEDIDO` desde el outbox (o desde columnas y auditoría como respaldo).
- **Variantes:** retiro directo, retiro con preparación, envío con repartidor, envío con falla y reintento.
- **Performance:** cuello de botella entre RECIBIDO y CONFIRMADO.
- **Conformance** contra `ORD-ciclo-pedido.bpmn`: transiciones fuera de `NEXT_STATES` (no deberían existir), ENTREGADO sin salida de stock, venta faltante.
- **Omitidas:** pedidos que saltan LISTO en envíos.
- **Inesperadas:** cualquier entrada a `PARCIALMENTE_ENTREGADO` mientras no esté habilitado.

### 28.F Visualización

| Dónde | Qué |
|---|---|
| ORD-V01 y V02 | KPIs operativos del día (existentes) |
| ORD-V03 | Tiempos de cada paso del pedido |
| Módulo PI | Variantes, conformidad, cuellos de botella y predicciones. Pedidos no es dueño de los modelos |

### 28.G Gobierno de datos

| Tema | Regla |
|---|---|
| Idempotencia | `event_id`; `OrderReceived` solo cuando `closeCheckout` devuelve `created: true` |
| Orden | Por `pedidoId` y `occurred_at`; la serialización de transiciones garantiza el orden de origen |
| Duplicados | Descartados por `event_id` |
| Tardíos | Aceptados; el pago tardío ya está contemplado (BR-ORD-009) |
| Retención | Según la política de PI (a definir en SPEC-PI-001) |
| Calidad | Test de completitud del contrato |
| Multi-tenant | `tenant_id` obligatorio |
| Auditoría | `AuditLog` separado del outbox |
| Versionado | `process_version`; agregar un estado sube la versión |
| Reprocesamiento | Desde el outbox, sin efectos de negocio |
| Consistencia | Outbox en la misma transacción `SERIALIZABLE` que la transición |

## 29. Seguridad y aislamiento multi-tenant

- RLS por `app.business_id` en `Pedido`, `PedidoItem`, `CheckoutPedido`, `ReembolsoPedido` vía `CompanyScopedPrismaService`; las FK son compuestas con `businessId` (`@@unique([businessId, id])`), así que un ítem no puede apuntar a un pedido de otro negocio.
- El negocio sale del contexto autenticado; el de la tienda sale del slug, nunca del cuerpo.
- El cliente solo ve sus pedidos (`trackForCustomer` filtra por cliente; otro → 404).
- El seguimiento público por id no expone datos de otros clientes ni campos internos como `usuarioId` (`store.service.ts`, comentario de `tracking`).
- El costo de envío se calcula en el servidor, nunca se toma del pedido (`deliveryFor`).
- Permisos separados para confirmar y cancelar (#168).
- Pruebas s-v1-06 (contexto de negocio y HTTP) en `shadow` y `enforce`.

## 30. Integridad transaccional y concurrencia

| Caso | Protección | Estado |
|---|---|---|
| Dos personas aceptan a la vez | `SERIALIZABLE` + `updateMany` con el estado leído; el segundo recibe error | EXISTENTE |
| Aceptar mientras otro pedido toma el mismo stock | La reserva cuenta las reservas de otros pedidos dentro de la transacción serializable | EXISTENTE (p19-6) |
| Webhook de pago repetido | `closeCheckout` reclama el checkout con `updateMany`; el segundo devuelve el pedido existente | EXISTENTE |
| Dos cancelaciones | Gana una; la otra relee y responde idempotente | EXISTENTE (p2-3) |
| Barrido y aceptación al mismo tiempo | Ambos usan `updateMany` condicionado por estado | EXISTENTE |
| Número de pedido | Trigger con lock por negocio | EXISTENTE |
| Stock que sale dos veces | `stockLeaves` solo si el estado previo no estaba afuera | EXISTENTE |
| Venta duplicada | La venta nace en la misma transacción del paso a ENTREGADO; `Venta` tiene `@@unique([businessId, pedidoId])` | EXISTENTE |
| Evento y transición | Outbox en la misma transacción | PROPUESTO (D-ORD-02) |

## 31. Auditoría y trazabilidad

| Acción | Registro AS-IS | Propuesta |
|---|---|---|
| Crear el pedido | Ninguno | `PEDIDO_CREADO` con actor `SYSTEM` y el `checkoutId` (D-ORD-03) |
| Transiciones | `PEDIDO_ESTADO` con antes y después (`recordAudit`) | Sumar `correlationId` |
| Pedir cambio y rechazar | `recordAudit` en `moveBeforeAccept` | — |
| Cancelar | `CANCELAR_ORDEN` con estado, ítems y lotes devueltos | — |
| Vencimientos del barrido | A verificar si audita | `PEDIDO_VENCIDO` con actor `SYSTEM` (D-ORD-03) |
| Pausa | Auditada (`pedidosPausadosHasta` antes y después) | — |
| Historial consultable | Solo leyendo `AuditLog` | D-ORD-06 |

## 32. Observabilidad y métricas

| Métrica | Tipo | Umbral |
|---|---|---|
| `ord_received_total{canal,tipoEntrega}` | Contador | — |
| `ord_accept_latency_seconds` | Histograma | p50 < 60 s |
| `ord_rejected_late_total` | Contador | Alerta si > 10 % de los recibidos en el día |
| `ord_transition_conflicts_total` | Contador | — |
| `ord_refund_failed_total` | Contador | Alerta ante cualquier FALLIDO |
| `ord_deadline_sweep_lag_seconds` | Gauge | < 60 s |
| `orders.changed.failed` | Log de advertencia | — |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-ORD-01 | Un pedido nuevo aparece en En vivo en menos de 2 segundos | EXISTENTE (bus en memoria); no funciona con varias instancias de la API (R-ORD-05) |
| RNF-ORD-02 | El rechazo por vencimiento ocurre a lo sumo 1 minuto después del plazo | EXISTENTE: el barrido corre cada 15 segundos (`SWEEP_MS`, `order-deadline.service.ts:17`) |
| RNF-ORD-03 | Transiciones p95 < 300 ms | A verificar |
| RNF-ORD-04 | La lista del panel escala a 10.000 pedidos | No: el loader trae todo (R-ORD-04) |
| RNF-ORD-05 | Accesibilidad AA en V01, V02, V03 y V07 | Parcial |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `order-states.spec.ts`, `orders.service.spec.ts`, `order-ratings.service.spec.ts` | Reglas puras y servicio | EXISTENTE |
| p2-3 | Cancelación, idempotencia, concurrencia | EXISTENTE |
| p11-5, checkout-envio | Pago con Mercado Pago y envío | EXISTENTE |
| p13-2 | Avisos de pedidos | EXISTENTE |
| p19-6 | Reserva y salida de stock | EXISTENTE |
| p23 | Pedidos en vivo | EXISTENTE |
| p24 | Seguimiento | EXISTENTE |
| p28 | Entregas del panel | EXISTENTE (FUL) |
| p29 | Invariantes del pedido | EXISTENTE |
| p33 | Pedir cambio y rechazo | EXISTENTE |
| p43 | Presentaciones en el pedido | EXISTENTE |
| s-v1-06 (2), s-v1-store-05 | Contexto de negocio, HTTP, pedido desde el chat | EXISTENTE |
| Outbox y auditoría de creación | — | PROPUESTO (D-ORD-02, 03) |
| Captura del código | Las 8 pruebas de no regresión de la adenda §6 que tocan el pedido | PROPUESTO (D-ORD-05) |

Todas las de integración corren en `shadow` y `enforce`.

## 35. Criterios UAT

Los 10 criterios de v0.1 se conservan:

- UAT-ORD-001: un actor autorizado ejecuta el flujo principal y el pedido queda en el negocio correcto.
- UAT-ORD-002: un actor sin permiso recibe denegación y no obtiene datos.
- UAT-ORD-003: una referencia de otro negocio no permite lectura ni modificación.
- UAT-ORD-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-ORD-005: una transición inválida se rechaza sin alterar el estado.
- UAT-ORD-006: una falla de dependencia deja un estado recuperable y trazable.
- UAT-ORD-007: cada evento publicado corresponde a un cambio confirmado y conserva su correlación (requiere D-ORD-02).
- UAT-ORD-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado (completo con D-ORD-03).
- UAT-ORD-009: las vistas y reportes respetan permisos y negocio.
- UAT-ORD-010: las operaciones compensatorias conservan el historial original.

Nuevos:

- UAT-ORD-011: un pedido sin respuesta en 3 minutos queda rechazado con su reembolso encolado.
- UAT-ORD-012: un pedido entregado tiene su venta y su salida de stock, una sola vez.
- UAT-ORD-013: con la tienda pausada, el cliente ve la hora en que vuelve a tomar pedidos.

## 36. Migración y compatibilidad

Ninguno de los cambios pendientes rompe contratos: suman campos, eventos o rutas.

| Incremento | Depende de | Migración |
|---|---|---|
| Auditoría de creación y del barrido | D-ORD-03 | No |
| Campo `code` en errores | — | No |
| Historial de transiciones | D-ORD-06 | Solo con la opción B |
| Outbox | D2 + D-ORD-02 | Sí, en la migración de D2 |
| Captura del código | ATR + D-ORD-05 | Sí (columna en `CheckoutPedido` o tabla de ATR) |
| Entrega parcial | D-ORD-01 + FUL | Sí (cantidades entregadas por ítem) |
| Otros medios de pago | D-ORD-04 + PAY + CHK | Sí |
| Renombre del archivo | D-ORD-07 | No |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-ORD-01 | El bus de tiempo real es en memoria: con más de una instancia, algunas pantallas no se enteran | Outbox o pub/sub compartido cuando se escale |
| R-ORD-02 | `usuarioId` se pisa en cada paso | Historial (D-ORD-06) |
| R-ORD-03 | El nombre del producto no se copia al pedido: si cambia en el catálogo, el pedido viejo muestra el nombre nuevo (contradice BR-ORD-006 de v0.1) | Copiar el nombre al ítem en una migración futura, o aceptarlo explícitamente |
| R-ORD-04 | La lista del panel trae todos los pedidos | Paginación y filtros en la API |
| R-ORD-05 | Sin eventos de proceso no hay Process Mining confiable | D-ORD-02 |
| R-ORD-06 | La captura de atribución de la adenda no tiene dónde guardar el código | D-ORD-05 |
| R-ORD-07 | `PARCIALMENTE_ENTREGADO` en el enumerado sin uso confunde reportes | D-ORD-01 |
| R-ORD-08 | Solo Mercado Pago: un negocio sin MP no recibe pedidos online | D-ORD-04 |

### 37.2 Decisiones

Heredadas y aprobadas: R8-ORD-002 (A1 vocabulario, B1 confirmación, D1 cancelación, F1 dueño, K1 ENTREGADO no es venta), OR-B4-013, OR-B4-049 (reserva y salida), OR-B4-054 (repartidores), OR-B4-055 (todo pedido pagado, 3 minutos), P04-V03 (cambio con 24 h), D-SAL-07 (venta al entregar), D-ADS-01..03 (adenda). ADR-005, 006, 007, 008, 009 y 013 siguen como en v0.1.

Nuevas, **APROBADAS** por el Owner el 2026-12-21 con la opción sugerida («Apruebo las sugeridas», 2026-12-21 23:12 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-ORD-01 | ¿Qué hacemos con `PARCIALMENTE_ENTREGADO`, que hoy no se alcanza? | Mantenerlo y habilitarlo con SPEC-FUL-001, cuando el repartidor cargue cantidades entregadas por ítem | Marcarlo `DEPRECADO` y quitarlo del enumerado en una migración futura | Dejarlo como está, sin uso | **A** |
| D-ORD-02 | ¿Cómo llegan los pedidos a Process Intelligence? | Eventos `Order*` en el outbox de D2, en la misma transacción | Reutilizar el bus en memoria para mandar a PI | Nada hasta que exista D2; mientras, reconstruir desde columnas y auditoría | **A** (con C como respaldo hasta D2) |
| D-ORD-03 | ¿Se audita la creación y los vencimientos? | Sí: `PEDIDO_CREADO` y `PEDIDO_VENCIDO` con actor `SYSTEM` | Solo eventos, sin auditoría | Como hoy | **A** |
| D-ORD-04 | ¿Se aceptan pedidos sin Mercado Pago? | Sí: efectivo o transferencia al retirar o recibir, con el pedido en RECIBIDO y el pago pendiente, y el mismo plazo de 3 minutos | No: solo Mercado Pago (OR-B4-055 tal cual) | Solo efectivo y solo para retiro en el local | **B** por ahora (es una decisión de producto; abre riesgos de pedidos fantasma que OR-B4-055 cerró) |
| D-ORD-05 | ¿Dónde se guarda el código de atribución entre el carrito y el pago? | Columna nueva en `CheckoutPedido` (código, vía y fecha del link); la captura se hace en `closeCheckout` | Tabla propia de ATR con el `checkoutId`, y `closeCheckout` la pasa al pedido | Capturar al abrir el checkout, sobre el `checkoutId` | **B** (deja el ERP sin columnas nuevas, como pide R-RED-012) |
| D-ORD-06 | ¿Cómo se consulta el historial de transiciones? | Leer `AuditLog` (`PEDIDO_ESTADO`) y exponerlo en `GET /pedidos/:id/historial` | Tabla `PedidoTransicion` propia | Como hoy | **A** |
| D-ORD-07 | ¿Se renombra el archivo a `SSD-ORD-001`? | Sí, cuando el Owner apruebe el SSD | No, se queda `SPEC-…` | Renombrar todos los SPEC juntos al final | **C** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Entidad | Endpoint | Vista | Test |
|---|---|---|---|---|---|---|
| BR-ORD-004 | v0.1 inv. 4 | P-ORD-01 | `Pedido.idempotencyKey` | webhook MP | — | p11-5 |
| BR-ORD-005 | v0.1 inv. 5, #168 | Todos | `Pedido.estado` | `PATCH /pedidos/:id/estado` | V02, V03 | p29, `order-states.spec.ts` |
| BR-ORD-008 | OR-B4-055 | P-ORD-01 | `CheckoutPedido` | `POST mis-pedidos`, `POST pedidos` (410) | V05, V06 | p11-5 |
| BR-ORD-010 | OR-B4-055 | P-ORD-02 | `Pedido.aceptarAntes` | barrido | V02 | p33 |
| BR-ORD-011 | P04-V03 | P-ORD-02, 06 | `Pedido.aceptarAntes` | `pedir-cambio`, `aceptar-cambio` | V02, V07 | p33 |
| BR-ORD-012..014 | OR-B4-049 | P-ORD-02, 04 | `MovimientoStock` | `PATCH …/estado` | V02 | p19-6 |
| BR-ORD-015 | R8-ORD-002 D1 | P-ORD-05 | `Pedido` | `POST …/cancel` | V03 | p2-3 |
| BR-ORD-016 | OR-B4-054 | P-ORD-03 | `Pedido.tipoEntrega` | `PATCH …/estado` | V02 | p28 |
| BR-ORD-017 | D-SAL-07 | P-ORD-04 | `Venta` | `PATCH …/estado` | V03 | p29 |
| BR-ORD-018 | OR-B4-055 | P-ORD-02, 05 | `ReembolsoPedido` | `rechazar`, `cancel` | V03, V07 | p11-5, p33 |
| BR-ORD-019 | P04-V03 | P-ORD-05 | `Pedido` | `mis-pedidos/:id/cancelar` | V07 | p33 |
| BR-ORD-020 | — | P-ORD-07 | `Empresa.pedidosPausadosHasta` | `PUT /pedidos/pausa` | V02 | p23 |
| BR-ORD-024 | D-ADS-02 | P-ORD-01 | ATR | `closeCheckout` | V06 | Adenda §6 |

## 39. Diagramas de secuencia

### 39.1 Pago aprobado → pedido

```mermaid
sequenceDiagram
  participant MP as Mercado Pago
  participant PAY as MercadoPagoCheckoutService
  participant ST as StoreService
  participant DB as PostgreSQL
  participant EV as OrderEventsService
  participant NT as OrderNoticeService
  MP->>PAY: Webhook pago aprobado
  PAY->>ST: closeCheckout(businessId, checkoutId)
  ST->>DB: BEGIN
  ST->>DB: updateMany checkout PENDIENTE o VENCIDO a PAGADO
  alt ya estaba pagado
    ST->>DB: COMMIT
    ST-->>PAY: pedido existente, created false
  else primera vez
    ST->>DB: crea Pedido RECIBIDO, aceptarAntes +3 min, ítems
    Note over DB: el trigger pone el número con lock por negocio
    ST->>DB: asocia la conversación si vino del chat
    ST->>DB: COMMIT
    ST->>EV: changed(nuevo true)
    ST->>NT: received
    ST-->>PAY: pedido, created true
  end
```

### 39.2 Aceptar

```mermaid
sequenceDiagram
  actor U as Equipo
  participant P as Panel En vivo
  participant OC as OrdersController
  participant OS as OrdersService
  participant DB as PostgreSQL
  U->>P: Aceptar con 20 minutos
  P->>OC: PATCH /pedidos/:id/estado CONFIRMADO
  OC->>OS: updateStatus
  OS->>DB: BEGIN SERIALIZABLE, lee pedido
  alt estado no permite CONFIRMADO
    OS-->>P: 400
  else
    OS->>DB: updateMany donde estado sigue igual
    alt otro lo movió
      OS-->>P: 400 ya fue gestionado
    else
      OS->>DB: reserva contra stock libre
      alt sin stock
        OS-->>P: 400 Stock insuficiente
      else
        OS->>DB: auditoría PEDIDO_ESTADO y COMMIT
        OS-->>P: pedido
      end
    end
  end
```

### 39.3 Vencimiento

```mermaid
sequenceDiagram
  participant DL as OrderDeadlineService
  participant DB as PostgreSQL
  participant RF as OrderRefundsService
  loop cada 15 segundos
    DL->>DB: busca RECIBIDO o REQUIERE_MODIFICACION con aceptarAntes vencido
    DL->>DB: RECIBIDO a RECHAZADO, REQUIERE_MODIFICACION a CANCELADO
    DL->>RF: encola el reembolso en la misma transacción
  end
  RF->>RF: processDue con espera creciente
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-ORD-001-bpmn/ORD-ciclo-pedido.bpmn`](SSD-ORD-001-bpmn/ORD-ciclo-pedido.bpmn) | P-ORD-01 a 04 y 06: pago, respuesta, preparación y entrega | Cliente, Sistema, Equipo | Conceptual, no ejecutable |
| [`SSD-ORD-001-bpmn/ORD-cancelar-reembolsar.bpmn`](SSD-ORD-001-bpmn/ORD-cancelar-reembolsar.bpmn) | P-ORD-05: cancelar, liberar, devolver y reembolsar | Equipo o cliente, Sistema, Mercado Pago | Conceptual, no ejecutable |

Los dos tienen diagram interchange (`bpmndi`). La entrega a domicilio se detalla en SPEC-FUL-001.
