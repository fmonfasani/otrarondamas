# PR-01 — Auditoría funcional Order-to-Cash

**ID:** WPS-AUD-PR01-2026-12-13  
**Estado:** DRAFT — STATIC CODE REVIEW; OWNER REVIEW REQUIRED  
**Baseline:** `fmonfasani/otrarondamas` `main@a5353133d2f61afff1db4c65331b0427746b2e95`  
**Fecha:** 2026-12-13  
**Alcance:** checkout, pago, pedido, aceptación, inventario, preparación, entrega, venta, cobro y cancelación/reembolso.  
**Método:** revisión estática de servicios, controladores, estados, schema y tests. No se ejecutaron tests ni consultas a PostgreSQL/VPS. No certifica producción.

> Este documento no autoriza cambios de código, schema, migraciones ni despliegues. Los hallazgos potenciales deben reproducirse con tests antes de corregirlos.

## 1. Resumen ejecutivo

PR-01 tiene una base transaccional sólida en movimientos centrales: cierre de checkout con compare-and-set, reserva de stock al confirmar, salida/devolución coordinada con transiciones y creación de venta en la misma transacción de entrega. El webhook valida firma y consulta el pago directamente al proveedor.

La brecha principal es que cancelar/rechazar el pedido y persistir el trabajo de reembolso son operaciones separadas. Una caída entre ambas puede dejar un pedido cancelado sin fila de reembolso. La cola `ReembolsoPedido` ya es persistente y reintentable; falta hacer atómica su creación con la transición del pedido.

También existe una diferencia entre la máquina de estados y las restricciones reales de endpoints/servicios por tipo de entrega y actor. `NEXT_STATES` no representa por sí sola todos los caminos alcanzables.

## 2. Flujo AS-IS reconstruido

### 2.1 Checkout y pago inicial

1. `StoreService.openCheckout` valida cliente, negocio habilitado/no pausado, normaliza líneas y recalcula precios en servidor. Congela líneas, importes y datos de entrega en `CheckoutPedido`; vence a los 30 minutos. No crea todavía un `Pedido` ni reserva stock.
2. El webhook MP valida HMAC, identifica el Business por la cuenta cobradora, consulta el pago en Mercado Pago y valida `collector_id` y `external_reference`.
3. Para `external_reference=checkout:<id>`, `payCheckout` exige pago aprobado y monto suficiente para productos + envío.
4. `StoreService.closeCheckout` cambia `PENDIENTE|VENCIDO → PAGADO` mediante CAS y crea el pedido `RECIBIDO` en la misma transacción. Vincula checkout/pedido y, si corresponde, conversación.
5. Luego se registra `Pago` en una transacción separada. Un webhook repetido puede recuperar el pedido ya creado e intentar registrar el pago.

El checkout vencido puede ser honrado si llega una notificación de pago aprobado tardío; el endpoint de URL no permite iniciar un pago luego del vencimiento. Productos y costo de envío se conservan por separado.

### 2.2 Aceptación y cambios

- `RECIBIDO → CONFIRMADO`: el negocio acepta dentro de 3 minutos y se valida/reserva stock.
- `RECIBIDO → REQUIERE_MODIFICACION`: el negocio solicita un cambio y establece 24 horas para responder. No se reserva stock.
- `REQUIERE_MODIFICACION → RECIBIDO`: el cliente acepta; vuelve a correr el plazo de 3 minutos para que el negocio confirme.
- `RECIBIDO → RECHAZADO`: rechazo del negocio; el controlador solicita el reembolso después de la transición.
- El vencimiento de `RECIBIDO` o `REQUIERE_MODIFICACION` termina en `CANCELADO`, con motivo de vencimiento y solicitud de reembolso posterior.

### 2.3 Inventario y fulfillment

- Las reservas no tienen tabla independiente: se derivan de pedidos en `CONFIRMADO`, `EN_PREPARACION`, `LISTO`, `ASIGNADO` y `ENTREGA_FALLIDA`.
- La confirmación comprueba disponibilidad descontando reservas de otros pedidos.
- El stock físico sale en la primera transición a `EN_CAMINO` o `ENTREGADO`.
- Una entrega fallida devuelve cantidades a los lotes de origen, pero el pedido conserva la reserva hasta reintento/cancelación.
- Para envío: asignación desde `LISTO` o `ENTREGA_FALLIDA`, salida desde `ASIGNADO`, entrega mediante código del cliente. Cinco intentos incorrectos bloquean la validación.
- Para retiro, la entrega puede completarse en el local.

### 2.4 Venta, cobro y cancelación

- Al pasar a `ENTREGADO`, `OrdersService.becomeSale` crea una sola venta vinculada al pedido, copia líneas/precios, transfiere pagos aprobados y registra auditoría dentro de la transacción de entrega.
- El saldo de la venta considera `total + costoEnvio`; el envío pertenece al repartidor y permanece separado del total de productos.
- Cancelar revierte el stock neto que efectivamente había salido y registra auditoría dentro de una transacción serializable.
- Rechazo, cancelación por negocio/cliente y vencimiento llaman después a `OrderRefundsService.enqueueForOrder`.
- `ReembolsoPedido` es una cola persistente, única por pago y procesada con lease/reintentos.

## 3. Invariantes de PR-01

| ID | Invariante |
|---|---|
| PR01-I01 | Un checkout se convierte en un pedido como máximo una vez. |
| PR01-I02 | El pedido conserva precios, presentaciones, cantidades y costo de envío congelados en checkout. |
| PR01-I03 | Un pedido confirmado no compromete stock ya reservado por otro pedido. |
| PR01-I04 | El stock sale una sola vez y vuelve solo por la cantidad neta efectivamente salida. |
| PR01-I05 | Un pedido entregado tiene exactamente una venta vinculada. |
| PR01-I06 | La venta derivada conserva importes del pedido y sus pagos aprobados. |
| PR01-I07 | Todo pedido cancelado/rechazado con pagos MP aprobados tiene reembolso persistido o incidencia explícita. |
| PR01-I08 | Ningún actor ejecuta una transición incompatible con tipo de entrega o asignación. |
| PR01-I09 | Cada transición crítica conserva actor, motivo, timestamp, correlationId y resultado. |

## 4. Hallazgos

### F01 — Cancelación y persistencia del reembolso no son atómicas

**Prioridad:** P0 — integridad financiera.  
**Evidencia:** `orders/orders.controller.ts:212-225` (rechazo), `:243-255` (cancelación); `orders/customer-cancel.controller.ts:91-98`; `orders/order-deadline.service.ts:67-69`; `payments/mercadopago/order-refunds.service.ts:62-97`.

**Riesgo:** una caída después del commit de cancelación y antes de crear `ReembolsoPedido` deja el pedido cancelado sin reembolso programado. Es un riesgo deducido del orden de operaciones; no fue reproducido.

**Corrección funcional propuesta:** insertar las filas `ReembolsoPedido` dentro de la misma transacción que cancela/rechaza. Reutilizar la cola y su unicidad por pago; la llamada a Mercado Pago sigue fuera de la transacción. No hace falta esperar al runtime BPMN ni crear una tabla genérica para resolver este caso concreto.

**Tests requeridos:** fallo inducido entre transición y enqueue; rollback/persistencia conjunta; reintento; cancelaciones concurrentes; una sola fila por pago; monto correcto, incluyendo retención del costo de envío cuando el pedido ya salió.

### F02 — La máquina de estados no expresa todas las guardas de entrega

**Prioridad:** P1 — integridad del proceso.  
**Evidencia:** `orders/order-states.ts:23-35`; `orders/orders.service.ts:47,414-422`; `orders/deliveries.service.ts:85-127,197-210,232-317`.

**Observación:** `NEXT_STATES` permite `ENTREGA_FALLIDA → ENTREGADO`, pero `DeliveriesService.deliver` exige `EN_CAMINO`; el endpoint genérico bloquea `ENTREGADO` para pedidos `ENVIO`. También debe verificarse que pedidos `RETIRO` no puedan entrar en estados exclusivos de reparto (`EN_CAMINO`, `ENTREGA_FALLIDA`).

**Corrección propuesta:** definir la matriz efectiva estado × tipoEntrega × actor y aplicar las validaciones en el servicio de dominio. No cambiar estados hasta confirmar el comportamiento esperado.

**Tests requeridos:** matriz completa de transiciones permitidas/prohibidas por API, no solo tests de la constante `NEXT_STATES`.

### F03 — Checkout y registro del pago usan dos transacciones

**Prioridad:** P1 — recuperación ante fallos.  
**Evidencia:** `mercadopago-checkout.service.ts:405-431,434-465`; `store.service.ts:467-524`.

**Evaluación:** puede converger mediante reintento del webhook: el checkout ya pagado devuelve el pedido existente y se vuelve a registrar el pago. No es un defecto demostrado.

**Test requerido:** simular fallo después de crear el pedido y antes de registrar `Pago`; reentregar el webhook; demostrar un pedido, un pago y una sola notificación, sin duplicados.

### F04 — La reserva de stock comienza al confirmar, no al pagar

**Prioridad:** P1 — regla de negocio a explicitar.  
**Evidencia:** `StoreService.openCheckout` crea checkout sin reserva; `OrdersService.updateStatus` reserva al pasar a `CONFIRMADO`; `reservedByProduct` deriva reservas de estados.

**Implicación:** el cliente puede pagar antes de que el negocio acepte y reserve stock. Si luego no hay disponibilidad, la confirmación falla y el negocio debe solicitar modificación o rechazar/reembolsar.

**Decisión requerida:** confirmar el modelo “pago primero, aceptación/reserva después”, con rechazo/reembolso como salida normal ante falta de stock. Si no, especificar reserva temporal de checkout con vencimiento y liberación.

### F05 — Falta evento de auditoría explícito para checkout y pedido inicial

**Prioridad:** P1 — trazabilidad.  
**Evidencia:** `store/store.service.ts:447-459,467-524` crea checkout y pedido sin `recordAudit`. El event log reconstruye el inicio desde `Pedido.createdAt`.

**Riesgo:** falta un evento de negocio explícito que relacione actor/canal, checkout, pago confirmado, pedido creado y correlationId. La fecha de creación permite reconstrucción parcial, no evidencia causal completa.

**Corrección propuesta:** registrar evento inicial con `businessId`, `checkoutId`, `orderId`, `paymentId`, `correlationId`, actor sistema/webhook, versión/regla y resultado, sin datos personales innecesarios.

### F06 — El diagrama AS-IS basado solo en NEXT_STATES es insuficiente

**Prioridad:** P1 — especificación.  
**Evidencia:** `NEXT_STATES` no incorpora guardas por tipo de entrega, actor, asignación ni código de entrega.

**Corrección propuesta:** modelar dos capas: (1) transiciones de dominio posibles; (2) endpoints/actores que pueden ejecutarlas y sus precondiciones. BPMN debe derivarse de caminos alcanzables, no solo del enum.

### F07 — Hay buena cobertura de integración, pero faltan pruebas de límites transaccionales

**Evidencia existente:**
- `p11-5-mercadopago-checkout.integration-spec.ts`: checkout, firma, pago, ownership e idempotencia.
- `p2-3-order-cancellation.integration-spec.ts`: cancelación, reversión, idempotencia y concurrencia.
- `p19-6-reserva-salida-pedidos.integration-spec.ts`: reserva, salida, entrega fallida y concurrencia por stock.
- `p29-invariantes-pedido.integration-spec.ts`: invariantes y event log.
- `p33-pedido-cambio-rechazo.integration-spec.ts`: modificación, rechazo y vencimiento.
- `checkout-envio.integration-spec.ts`, `p28-entregas-panel.integration-spec.ts`: logística y entregas.

**Huecos:** atomicidad transición-reembolso; fallo entre cierre de checkout y registro de pago; matriz estado × tipoEntrega × actor; reintentos/notificaciones tras fallos parciales. Las suites unitarias de `OrdersService` y `StoreService` son limitadas frente al peso funcional de esos servicios; la cobertura real debe medirse con ejecución CI.


### F08 — La cancelación del cliente no vuelve a validar su política dentro de la transacción

**Prioridad:** P1 — integridad de la regla comercial y concurrencia.  
**Evidencia:** `apps/api/src/orders/customer-cancel.controller.ts` comprueba inicialmente que el pedido esté en `RECIBIDO` o `REQUIERE_MODIFICACION`, pero luego delega en `OrdersService.cancelOrder`. Ese servicio aplica `CANCELLABLE_STATES`, que también incluye estados que el negocio puede cancelar (`CONFIRMADO`, `EN_PREPARACION`, `LISTO`, `ASIGNADO` y `ENTREGA_FALLIDA`).

**Riesgo:** si el negocio confirma el pedido después de la comprobación inicial del endpoint y antes de que `cancelOrder` lea el estado, la cancelación del cliente puede ejecutarse sobre un pedido ya aceptado. La comprobación del controlador no es una guarda transaccional suficiente. Es un escenario de carrera deducido del código; no fue reproducido.

**Corrección propuesta:** mantener la política general de cancelación del negocio, pero introducir una precondición específica para el canal cliente (solo `RECIBIDO` o `REQUIERE_MODIFICACION`) y evaluarla dentro de la misma transacción que cambia el estado. No resolverlo restringiendo globalmente `cancelOrder`, porque alteraría la política del negocio.

**Tests requeridos:** carrera entre confirmación del negocio y cancelación del cliente en ambos órdenes de ejecución; confirmar que solo una operación gana según el estado serializado; verificar que la cancelación del negocio siga permitiendo sus estados autorizados; verificar que el reembolso solo se persista cuando la cancelación del cliente sea válida.

## 5. TO-BE funcional recomendado

1. **Checkout:** congelar precios, presentación, cantidades, descuentos, dirección y costo de envío; registrar vencimiento y correlación.
2. **Pago:** validar firma y estado con el proveedor; registrar idempotentemente y asociar a checkout/pedido.
3. **Pedido recibido:** crear una sola vez, con evidencia de origen y evento inicial.
4. **Decisión del negocio:** aceptar y reservar; solicitar modificación; o rechazar. Timers con resultado y motivo explícitos.
5. **Preparación:** registrar responsable y tiempos; mantener reserva.
6. **Fulfillment:** separar retiro y envío. En envío, asignar, registrar salida, posiciones y entrega por código. Una falla devuelve stock a lotes y mantiene reserva hasta reintento/cancelación.
7. **Entrega y venta:** confirmar entrega, crear una sola venta y transferir pagos en la misma transacción. Envío separado como importe del repartidor.
8. **Cancelación/rechazo:** transición, reversión de stock, auditoría y creación de trabajos de reembolso en una misma transacción local. Llamadas externas asíncronas e idempotentes.
9. **Cierre:** reconciliar Pedido ↔ Venta ↔ Pago ↔ Reembolso ↔ MovimientoStock y generar incidencias visibles ante inconsistencias.

## 6. Criterios de aceptación

- [ ] Un checkout produce como máximo un pedido ante webhooks repetidos/concurrentes.
- [ ] El pago se registra una sola vez y la recuperación tras fallo parcial está probada.
- [ ] El pedido conserva precios y condiciones confirmados en checkout.
- [ ] La reserva impide vender unidades comprometidas por otros pedidos.
- [ ] Ninguna transición incompatible con tipo de entrega/actor puede ejecutarse por API.
- [ ] La cancelación del cliente revalida sus estados permitidos dentro de la transacción, incluso ante concurrencia con la aceptación del negocio.
- [ ] El stock sale y vuelve una sola vez, por lote y cantidad neta.
- [ ] Cada pedido entregado tiene exactamente una venta.
- [ ] Los pagos aprobados quedan asociados a la venta y el saldo incluye costo de envío.
- [ ] Cancelación/rechazo y persistencia de reembolso son atómicas.
- [ ] Los reembolsos externos son idempotentes y sus fallos quedan visibles.
- [ ] Cada transición crítica conserva actor, motivo, timestamp, correlationId y resultado.
- [ ] Las pruebas cubren camino feliz, excepciones, concurrencia y recuperación.
- [ ] La sombra del proceso cumple los umbrales D3 antes de activar runtime.

## 7. Decisiones pendientes del Owner

1. Mantener “pago inicial antes de aceptación y reserva”, con rechazo/reembolso si falta stock al confirmar.
2. Confirmar si una entrega fallida solo se reintenta mediante nueva asignación y salida, sin transición directa a entregado.
3. Confirmar que `EN_CAMINO` y `ENTREGA_FALLIDA` son exclusivos de `ENVIO`.
4. Confirmar el evento de auditoría inicial requerido para checkout/pedido/pago.
5. Aprobar corregir la atomicidad del reembolso reutilizando `ReembolsoPedido`, sin esperar al runtime BPMN.

## 8. Fuera de alcance

- No se cambió código, Prisma schema, migraciones, workflows ni infraestructura.
- No se consultó ni modificó PostgreSQL de producción.
- No se reejecutó el CLI de invariantes ni se verificaron nuevamente los seis casos históricos.
- No se certificó que el último SHA esté desplegado.
- No se aprobó D1/D2 ni se autorizó el runtime BPMN.
