# F1 — Mapa de procesos del ERP: AS-IS y TO-BE

**Fecha:** 2026-12-13
**Estado:** BORRADOR PARA REVISAR. Es el insumo del motor (spec D2) y de las correcciones de tablas (enmienda D1).
**Baseline leído:** `fmonfasani/otrarondamas` `main` `669ee89c` (obsoleto para implementación; `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969` está 43 commits adelante).
> **ADVERTENCIA DE VIGENCIA — 2026-12-13:** el baseline `669ee89c` está 43 commits detrás de `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`. Las rutas y líneas deben revalidarse antes de usarse como evidencia actual. Ver [reconciliación AS-IS vigente](16-ASIS-CURRENT-RECONCILIATION-2026-12-13.md).

**Relacionados:** `03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md`, `06-SPECIFICATIONS/DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`, auditoría `13-AUDIT/PROCESS-PLATFORM-FASE-0-AUDITORIA-2026-12-07.md`.

> **Cómo leer este mapa.** Todo lo AS-IS sale de leer el código, con `ruta:línea`. Ningún flujo se ejecutó: los defectos marcados **(deducido)** son conclusiones de la lectura y hay que confirmarlos con una prueba antes de corregirlos. **NO VERIFICADO** marca lo que no se pudo comprobar. Lo TO-BE es una propuesta.
> Rutas relativas a `apps/api/src/` salvo que se indique otra cosa; `schema.prisma` = `apps/api/prisma/schema.prisma`.

---

## 1. Catálogo de procesos

| Código | Proceso | Entidad y estados | Código principal | Prioridad de corrección |
|---|---|---|---|---|
| **PR-01** | Pedido a cobro (order-to-cash) | `Pedido.estado` (`EstadoPedido`, `schema.prisma:2095-2110`) | `orders/order-states.ts`, `orders/orders.service.ts`, `orders/deliveries.service.ts`, `store/store.service.ts` | 1 |
| **PR-02** | Devoluciones y reembolsos | `DevolucionCliente` (`schema.prisma:1962-1967`), `Reembolso` (`:1969-1976`), `ReembolsoPedido` (`:2076-2080`) | `devoluciones/devoluciones.service.ts`, `payments/mercadopago/order-refunds.service.ts` | 2 |
| **PR-03** | Caja: apertura, arqueo y cierre | `Caja.estado` (`EstadoCaja`, `schema.prisma:1978-1982`) | `cash-register/cash-register.service.ts`, `authorizations/` | 3 |
| **PR-04** | Venta en mostrador (POS) | `Venta.estado` (`EstadoVenta`, `schema.prisma:2112-2115`) | `sales/sales.service.ts` | 4 |
| **PR-05** | Compras a proveedor | `Compra.estado` (`EstadoCompra`, `schema.prisma:1984-1989`) | `purchases/purchases.service.ts` | 3 |
| **PR-06** | Alta de negocio | `Empresa` sin estado de ciclo de vida (`schema.prisma:639`) | `auth/signup.service.ts`, `platform-admin/` | 6 |
| **PR-07** | Alta de colaborador | `Invitacion` sin estado (`:829`); `Legajo.estado` (`:1751`) | `invitations/`, `dossier/`, `membership/` | 5 |
| **PR-08** | Pedidos a Wapsell | `PedidoWapsell.estado` `String` (`:2864-2875`) | `pedidos-wapsell/`, `platform-admin/` | 6 |
| **PR-09** | Checkout con Mercado Pago | `CheckoutPedido.estado` (`EstadoCheckout`, `:2083`) | `store/store.service.ts`, `payments/mercadopago/` | 1 (es parte de PR-01) |
| **PR-10** | Verificación de CUIT en ARCA | `Empresa.cuitEstado` `String` (`:656`) | `arca/business-cuit.service.ts` | 5 |
| **PR-11** | Catálogo base y propuestas | `CatalogoBase` (`:3416`), `PropuestaCatalogoBase` (`:3447`) | `catalog/` | 6 |
| **PR-12** | Importación de catálogo | `ImportacionCatalogo` (`:1436`) | `catalog/import/catalog-import.service.ts` | 6 |
| **PR-13** | Mensajes programados | `ScheduledMessage.estado` `String` | `messaging/messaging.service.ts`, `messaging/scheduled-messages.sender.ts` | 4 |
| **PR-14** | Valoración del pedido | `ValoracionPedido` | `orders/order-ratings.service.ts` | 7 |
| **PR-15** | Confirmación de email del cliente | `Cliente` (columnas de `20261211180000_cliente_confirmar_email`) | `auth/auth.customer.service.ts` | 7 |
| **PR-16** | Tickets de desarrollo (plataforma) | `DevTicket` | `platform-admin/development/` | Fuera del ERP del negocio |

> Los PR-01 a PR-10 siguen la numeración de la auditoría. PR-11 a PR-16 son procesos que entraron después del 2026-12-08.

El BPMN AS-IS de PR-01 que existe en el repo (`docs/WAPSELL-DOCUMENTATION/13-AUDIT/bpmn/PR-01-order-to-cash-AS-IS.bpmn`) **está desactualizado**: no tiene `REQUIERE_MODIFICACION` ni `RECHAZADO`.

---

## 2. PR-01 — Pedido a cobro

### 2.1 AS-IS (desde `NEXT_STATES`, `orders/order-states.ts:23-36`)

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE_PAGO: openCheckout (store.service.ts:376)
    PENDIENTE_PAGO --> RECIBIDO: webhook MP → closeCheckout (store.service.ts:467)
    [*] --> RECIBIDO: pedido sin pago online
    RECIBIDO --> CONFIRMADO
    RECIBIDO --> REQUIERE_MODIFICACION: requestChange (+24 h)
    RECIBIDO --> RECHAZADO: reject
    RECIBIDO --> CANCELADO
    REQUIERE_MODIFICACION --> RECIBIDO: acceptChange (+3 min)
    REQUIERE_MODIFICACION --> CANCELADO
    CONFIRMADO --> EN_PREPARACION
    CONFIRMADO --> LISTO
    CONFIRMADO --> EN_CAMINO
    CONFIRMADO --> ENTREGADO
    CONFIRMADO --> CANCELADO
    EN_PREPARACION --> LISTO
    EN_PREPARACION --> EN_CAMINO
    EN_PREPARACION --> ENTREGADO
    EN_PREPARACION --> CANCELADO
    LISTO --> ASIGNADO: assign (deliveries.service.ts:85)
    LISTO --> EN_CAMINO
    LISTO --> ENTREGADO
    LISTO --> CANCELADO
    ASIGNADO --> ASIGNADO: reasignar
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
    CANCELADO --> [*]
    RECHAZADO --> [*]
```

> `PENDIENTE_PAGO` en el diagrama representa el `CheckoutPedido` abierto (PR-09), no un valor de `EstadoPedido`. `PARCIALMENTE_ENTREGADO` existe en el enum pero no se alcanza (comentario en `order-states.ts:20-21`).

**Temporizadores (fuera del diagrama, en código):**
- Plazo para aceptar: `ACCEPT_MINUTES = 3` (`order-states.ts:4`), fijado al cerrar el checkout (`store.service.ts:495`).
- Plazo para responder un cambio: `CHANGE_ANSWER_HOURS = 24` (`order-states.ts:7`).
- Barrido cada 15 s (`orders/order-deadline.service.ts:17`, `:39`): toma `RECIBIDO` o `REQUIERE_MODIFICACION` vencidos y los pasa a **CANCELADO** (`:67`), no a `RECHAZADO`.

**Efectos de stock y venta por transición** (en `updateStatus`, `orders.service.ts:383`): reserva (`:440`), salida (`:441`) y devolución (`:443`) según `stockLeaves`/`stockReturns` (`order-states.ts:52`, `:57`); conversión en venta (`:447`); auditoría `PEDIDO_ESTADO` (`:450`). Transacción `SERIALIZABLE` (`:462`) con compare-and-set (`:424`).

**Defectos y desvíos encontrados:**

| # | Desvío | Evidencia | Corrección propuesta |
|---|---|---|---|
| 1-a | El pedido vencido queda **CANCELADO** y el reembolso se encola en un paso aparte; si el proceso cae entre los dos, no hay reembolso **(deducido)** | `order-deadline.service.ts:67-68` | Outbox en la misma transacción (D2 §6.3) |
| 1-b | Lo mismo en la cancelación y el rechazo manuales: el reembolso se encola después de la transacción | `orders/orders.controller.ts:165`, `:210-224` | Outbox |
| 1-c | El vencimiento automático usa CANCELADO y el rechazo manual usa RECHAZADO. El comentario de la regla dice «it is rejected and refunded» (OR-B4-055, `store.service.ts:494`) | `order-deadline.service.ts:67` | **Decidido (Owner, 2026-12-13): el pedido vencido queda en CANCELADO.** Se corrige el comentario de `store.service.ts:494` para que diga lo mismo, y el motor registra el motivo (`vencido`) en el historial para distinguirlo de una cancelación del cliente |
| 1-d | La creación del pedido y el cierre del checkout no dejan auditoría; el primer evento del log sale de `Pedido.createdAt` | `store.service.ts:467-545` (sin `recordAudit`); auditoría I-06 | Historial del motor (D1 T-10) |
| 1-e | El DTO de transiciones del panel no incluye `ASIGNADO` ni `PARCIALMENTE_ENTREGADO` | `orders/dto/update-order-status.dto.ts:6-14` | Unificar con `NEXT_STATES` |
| 1-f | `moveBeforeAccept` no fija nivel de aislamiento, a diferencia de `updateStatus` y `cancelOrder` | `orders.service.ts:539-567` frente a `:462` y `:666` | Revisar; el compare-and-set (`:559`) cubre la carrera principal |
| 1-g | Un checkout `VENCIDO` que recibe el pago se acepta | `store.service.ts:470-475` (CAS `PENDIENTE|VENCIDO→PAGADO`) | Mantener (no perder el pago) pero registrarlo como desvío |
| 1-h | El BPMN AS-IS del repo no refleja los estados nuevos | `13-AUDIT/bpmn/PR-01-order-to-cash-AS-IS.bpmn` | Rehacerlo desde este mapa |

### 2.2 TO-BE (propuesta)

```mermaid
flowchart TD
    S([Cliente confirma el carrito]) --> C{¿Pago online?}
    C -- Sí --> P[Checkout MP · timer 30 min]
    P -- pago aprobado --> R[RECIBIDO]
    P -- vence sin pago --> X1([Checkout VENCIDO])
    C -- No --> R
    R --> D{Negocio decide · timer 3 min}
    D -- confirma --> CF[CONFIRMADO · reserva stock]
    D -- pide cambio --> M[REQUIERE_MODIFICACION · timer 24 h]
    D -- rechaza --> RJ[RECHAZADO]
    D -- vence --> CN
    M -- cliente acepta --> R
    M -- vence o cliente cancela --> CN[CANCELADO]
    RJ --> RF[Reembolso por outbox]
    CN --> RF
    CF --> F{Entrega}
    F -- retiro en local --> E[ENTREGADO · venta]
    F -- envío --> A[ASIGNADO a repartidor]
    A --> EC[EN_CAMINO]
    EC -- entrega con código --> E
    EC -- falla --> EF[ENTREGA_FALLIDA]
    EF --> A
    EF --> CN
    E --> V([Valoración PR-14])
    RF --> Z([Fin])
```

Cambios respecto del AS-IS: el reembolso pasa a outbox; el vencimiento queda en `CANCELADO`, como hoy, con el motivo en el historial (decisión del Owner, 1-c); cada paso queda en el historial del motor. `NEXT_STATES` sigue siendo la autoridad de transiciones válidas (D2 §2, decisión 6).

---

## 3. Otros procesos

### 3.1 PR-02 — Devoluciones y reembolsos

```mermaid
stateDiagram-v2
    [*] --> SOLICITADA: register (devoluciones.service.ts:368)
    SOLICITADA --> AUTORIZADA: authorize (:450)
    AUTORIZADA --> RECIBIDA: receive (:488)
    RECIBIDA --> PROCESADA: processRefund (:640) / exchange (:887)
    SOLICITADA --> PROCESADA: cancel (:1052) / reject (:1073) con Reembolso RECHAZADO $0
    AUTORIZADA --> PROCESADA: cancel / reject
```

| # | Desvío | Evidencia | Corrección |
|---|---|---|---|
| 2-a | Cancelar y rechazar terminan en `PROCESADA` con un reembolso de $0: no se distingue de una devolución pagada | `devoluciones.service.ts:1095-1113` | D1 T-8 (estados nuevos) |
| 2-b | `authorize` no revisa cuántas filas cambió el `updateMany` | `devoluciones.service.ts:454` | Chequear `count` |
| 2-c | En el cambio por otro producto, la venta y el cobro nuevos se crean fuera de la transacción | `devoluciones.service.ts:914`, `:1007` | Capacidad única con outbox |
| 2-d | `PENDIENTE_MANUAL` no tiene salida | `devoluciones.service.ts:684`; `schema.prisma:1969-1976` | D1 T-9 |
| 2-e | `ReembolsoPedido` llega a `FALLIDO` y queda ahí sin aviso ni auditoría | `payments/mercadopago/order-refunds.service.ts:187` | Incidente del motor (D2 §6.5) |
| 2-f | Numeración de devoluciones MAX+1 | `devoluciones.service.ts:370-385` | Secuencia o `UNIQUE` |
| 2-g | Existe una segunda cola de reembolsos (`refunds/`) que no se importa | `app.module.ts:46`, `:99` | Decidir: borrar o integrar |

### 3.2 PR-03 — Caja

```mermaid
stateDiagram-v2
    [*] --> CERRADA
    CERRADA --> ABIERTA: open (cash-register.service.ts:63)
    ABIERTA --> ABIERTA: registerMovement (:91)
    ABIERTA --> EN_ARQUEO: countCash (:158) con diferencia > umbral
    ABIERTA --> ABIERTA: countCash sin diferencia
    EN_ARQUEO --> ABIERTA: authorizeCashCount (:261)
    ABIERTA --> CERRADA: close (:313)
```

> La transición `EN_ARQUEO → ABIERTA` vía `authorizeCashCount` sale del relevamiento por exploración del código; el detalle de cada rama NO VERIFICADO línea por línea en esta pasada.

| # | Desvío | Evidencia | Corrección |
|---|---|---|---|
| 3-a | Un segundo arqueo puede evitar la autorización: el cierre usa el último arqueo **(deducido)** | `cash-register.service.ts:324-327` | El motor exige la tarea de autorización |
| 3-b | El usuario que recibe la caja en el arqueo no se autentica | `cash-register.service.ts:158-172` | User Task con permiso |
| 3-c | La autorización se crea fuera de la transacción del arqueo | `cash-register.service.ts:280` frente a `:292` | Misma transacción |
| 3-d | El umbral de diferencia es fijo (`5000`) | `cash-register.service.ts:22` | Parámetro por negocio |
| 3-e | `POST /authorizations` solo exige estar autenticado | `authorizations/authorizations.controller.ts:38-39` | Permiso canónico |

### 3.3 PR-04 — Venta en mostrador

`EstadoVenta` tiene `CONFIRMADA` y `ANULADA`; `ANULADA` no se alcanza (`schema.prisma:2112-2115`). Flujo: `create` (`sales/sales.service.ts:181`) → `createPayment` (`:386`, bloqueo de caja `:483`, movimiento `:520-535`, auditoría `:538`).

| # | Desvío | Evidencia | Corrección |
|---|---|---|---|
| 4-a | Numeración MAX+1 sin `UNIQUE` ni aislamiento fijo | `sales.service.ts:231-239`; `schema.prisma:1924` | D1 T-1 |
| 4-b | La idempotencia se chequea antes y no captura `P2002` | `sales.service.ts:183-196` | Capturar y devolver la venta existente |
| 4-c | No hay anulación | `schema.prisma:2112-2115` | Proceso nuevo (decisión del Owner) |

### 3.4 PR-05 — Compras

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: createPurchase (purchases.service.ts:169)
    BORRADOR --> EMITIDA: issuePurchase (:245)
    EMITIDA --> RECEPCION_PARCIAL: receivePurchase (:277)
    EMITIDA --> RECIBIDA: receivePurchase
    RECEPCION_PARCIAL --> RECIBIDA: receivePurchase
```

| # | Desvío | Evidencia | Corrección |
|---|---|---|---|
| 5-a | `saldo` arranca en 0 y el pago usa `saldo ?? total`: el pago se rechaza **(deducido)** | `purchases.service.ts:445`; `schema.prisma:295` | D1 T-6 |
| 5-b | `issuePurchase` sin transacción ni auditoría | `purchases.service.ts:245` | Capacidad con historial |
| 5-c | La validación de la recepción corre fuera de la transacción | `purchases.service.ts:284-300` frente a `:321` | Moverla adentro |
| 5-d | El pago no mueve caja ni deja auditoría | `purchases.service.ts:438-470` | Capacidad `cash.registerMovement` |
| 5-e | La devolución al proveedor no baja la deuda; el código lo dice a propósito («outside the system for now») | `purchases.service.ts:497-499` | Decisión de producto junto con I-08 |
| 5-f | No hay estado de cancelación | `schema.prisma:1984-1989` | `ADD VALUE` (D1 B1) |

### 3.5 PR-06 a PR-10 (tabla)

| Proceso | AS-IS | Desvíos principales | TO-BE |
|---|---|---|---|
| PR-06 Alta de negocio | `registerWithEmail` / Google en `auth/signup.service.ts:243`, `:298`; auditoría `NEGOCIO_REGISTRADO` (`:218`); alta por plataforma en `platform-admin` | `Empresa` sin estado de ciclo de vida; límite de intentos en memoria (`signup.service.ts:22`, `:124`) | Proceso con estados (alta, verificación de CUIT, activo) |
| PR-07 Colaborador | Invitación (`invitations/invitations.service.ts`: crear `:63`, activar `:216-296`); legajo aprobado por defecto (`schema.prisma:1751`) | Activación mayorista sin CAS ni auditoría (`:366-401`); aprobar legajo sin CAS, puede aprobar uno RECHAZADO | User Tasks de aprobación con permiso |
| PR-08 Pedidos a Wapsell | `pedidos-wapsell/` (crear `:69-90`); respuesta en `platform-admin/platform-admin.service.ts:680` (CAS `:691`) | Estado `String` sin `CHECK` (D1 T-7); mapeo con pérdida a tickets (`platform-admin/development/ticket-states.ts:59-87`) | `CHECK` + proceso de plataforma |
| PR-09 Checkout | Abre (`store.service.ts:376-458`, 30 min), URL de pago (`payments/mercadopago/mercadopago-checkout.service.ts:152`), vence cada 60 s (`:125`), webhook con HMAC | Hay un segundo webhook detrás de JWT (`payments/payment.controller.ts:154`, `:172-174`) (NO VERIFICADO si se usa) | Timer 0.2 del motor (D2 §5) |
| PR-10 CUIT en ARCA | `setCuit` (`arca/business-cuit.service.ts:94-139`), `verify` (`:141`), reintento cada 5 min (`:242`) | `verify` sin CAS (`:149`); `cuitEstado` `String` (D1 T-7) | Job RETRY del motor |

### 3.6 PR-11 a PR-16 (tabla)

| Proceso | AS-IS | Desvíos principales |
|---|---|---|
| PR-11 Catálogo base y propuestas | Alta en `catalog/base/base-catalog-admin.service.ts:50-72`; propuestas en `catalog/base/base-catalog-proposals.service.ts` y `base-catalog-proposals-admin.service.ts` (aprobación con CAS) | Sin auditoría en altas, aprobaciones ni rechazos (líneas de propuestas NO VERIFICADAS en esta pasada) |
| PR-12 Importación de catálogo | `catalog/import/catalog-import.service.ts:306`; lease `:577-585` | Usa lease propio: candidato al worker del motor |
| PR-13 Mensajes programados | Envío cada 20 s (`messaging/scheduled-messages.sender.ts:24`); estado en `messaging.service.ts:1619-1660` | El cierre no usa CAS (`messaging.service.ts:1679`): posible envío doble con dos instancias **(deducido)**; estado `String` |
| PR-14 Valoración | `orders/order-ratings.service.ts:39-70` | Sin desvíos relevantes |
| PR-15 Confirmación de email | `auth/auth.customer.service.ts:71`, `:135-150`, `:169-170` | Sin desvíos relevantes |
| PR-16 Tickets de desarrollo | `platform-admin/development/` | Proceso de plataforma; no entra en el motor del negocio |

---

## 4. Orden de corrección propuesto

1. **PR-01 + PR-09**: outbox del reembolso (1-a, 1-b), historial (1-d), motivo del vencimiento en el historial (1-c). Es el proceso con más plata y más clientes en juego.
2. **PR-02**: estados de cierre (2-a), `count` (2-b), cambio atómico (2-c), salida de `PENDIENTE_MANUAL` (2-d).
3. **PR-03 y PR-05**: arqueo y autorización (3-a a 3-c); saldo de compras (5-a).
4. **PR-04 y PR-13**: numeración (4-a), idempotencia (4-b), envío doble (13).
5. **PR-06, PR-07, PR-08, PR-10, PR-11, PR-12**: estados `String` a `CHECK` y auditoría.

Cada corrección de tabla entra por la categoría B de D1 con su chequeo previo de datos; cada corrección de proceso se valida primero con el motor en modo `SHADOW` (D2 §8).

## 5. Qué falta verificar

- Que las 20 migraciones posteriores al 2026-12-08 estén aplicadas en producción (D1 §7).
- Cada defecto **(deducido)**, con una prueba que lo reproduzca antes de corregirlo.
- Los permisos exactos que exige cada controller (marcados NO VERIFICADO en D2 §6.2).
