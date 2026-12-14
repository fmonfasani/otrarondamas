# Mapa de procesos end-to-end y límites transaccionales

**Estado:** DRAFT — mapa de análisis AS-IS y propuesta TO-BE para revisión  
**Repositorio de evidencia:** `fmonfasani/otrarondamas`  
**Commit AS-IS inspeccionado:** `63dc78b56059f6d7dd885cf65a13c6447ebb12f7`  
**Fecha:** 2026-12-14  
**Relación:** AS-IS Technical Inventory, AS-IS Domain Ownership Crosswalk, Domain Dependencies, Entity Ownership Matrix y SPECs de Procurement/CAI, Orders, Sales/Payments/Cash, Customers y Messaging.

> Este documento no aprueba procesos, ownership, contratos ni arquitectura de ejecución. Distingue evidencia del código actual de una propuesta de proceso TO-BE. No autoriza cambios de base de datos, schema Prisma, API, eventos, migraciones, nuevas funcionalidades ni despliegues. No se verificó runtime productivo ni se ejecutaron pruebas como parte de este mapa.

## 1. Objetivo y alcance

Construir una vista transversal de los dos grandes ciclos operativos que conectan los dominios ERP:

1. **Abastecimiento:** necesidad/reposición → proveedor → compra → recepción → inventario → costo/catálogo.
2. **Venta al cliente:** conversación/tienda → carrito → checkout → pedido → pago → preparación → entrega → venta → caja → contabilidad.

La secuencia es una vista de proceso, no una transacción ACID global. Cada dominio conserva la autoridad sobre sus agregados, invariantes y transiciones. La coordinación entre dominios debe tolerar fallas parciales, duplicación de mensajes y reintentos sin crear hechos comerciales duplicados.

## 2. Convenciones de evidencia

- **VERIFIED BY CODE:** existe evidencia en el commit AS-IS identificado.
- **PRESENT IN TESTS:** hay código de pruebas para el escenario; no implica que se haya ejecutado ni aprobado.
- **NOT VERIFIED:** no hay evidencia suficiente en el corte revisado.
- **TO-BE CANDIDATE:** propuesta para discusión; no describe funcionalidad ya implementada.
- **DECISION REQUIRED:** necesita una decisión de negocio/arquitectura antes de especificar o desarrollar.

El inventario AS-IS es una auditoría estática parcial. No acredita comportamiento en producción, datos reales ni garantías transaccionales no visibles en el código inspeccionado.

## 3. Principios de diseño que gobiernan el mapa

1. **Un owner por agregado:** el dominio owner crea y modifica el estado autoritativo de su agregado.
2. **Transacción local primero:** invariantes que involucran varias filas del mismo agregado/servicio se protegen dentro de una transacción local de base de datos, cuando la operación lo requiere.
3. **No asumir atomicidad distribuida:** una operación que cruza dominios no se considera una única transacción ACID.
4. **Referencias y snapshots:** los dominios consumidores guardan referencias estables y, cuando el proceso lo exige, snapshots inmutables de precio, descripción, dirección, impuestos y condiciones aceptadas.
5. **Idempotencia en comandos externos:** reintentos de checkout, captura, webhook, recepción o confirmación no deben duplicar hechos.
6. **Estados separados:** Pedido, Payment, Fulfillment, Sale, Cash Movement y Accounting Entry no comparten un estado global.
7. **Eventos no sustituyen invariantes:** un evento comunica un hecho ya confirmado; no reemplaza validaciones ni constraints del owner.
8. **Compensación explícita:** si una etapa posterior falla, se define una acción compensatoria o un estado de excepción; no se borra silenciosamente un hecho confirmado.
9. **Trazabilidad correlacionada:** cada proceso necesita correlación de extremo a extremo sin confundir Domain Event, Audit Event y Process Event.
10. **Aislamiento tenant:** todo comando/consulta tenant-scoped debe ejecutarse bajo contexto de negocio y autorización vigentes.

## 4. Proceso A — Abastecimiento, compra, recepción e inventario

### 4.1 Flujo lógico

| Paso | Actividad | Dominio owner candidato | Evidencia AS-IS | Resultado/condición |
|---|---|---|---|---|
| A0 | Detectar necesidad de reposición | Inventory / Procurement (DECISION REQUIRED) | Stock mínimo y alertas existen en Inventory; automatización de reposición NOT VERIFIED | Necesidad identificada, no orden de compra |
| A1 | Seleccionar proveedor y artículos | Procurement | Proveedor y ProductoProveedor existen; controller/service de Purchases | Proveedor y catálogo de abastecimiento referenciados |
| A2 | Preparar compra | Procurement | Compra y CompraItem; nueva compra nace BORRADOR | Documento editable sin impacto de stock |
| A3 | Emitir/confirmar compra | Procurement | Endpoints de emisión/confirmación presentes | Compra comprometida según reglas a definir |
| A4 | Registrar recepción física/documental | Procurement + Inventory (frontera abierta) | RecepcionCompra; PurchasesService confirma recepción y genera Lote/MovimientoStock | Cantidades recibidas y diferencias registradas |
| A5 | Actualizar existencias | Inventory | Lote y MovimientoStock creados en el flujo de Purchases | Stock físico actualizado |
| A6 | Actualizar costo de abastecimiento/valoración | Procurement / Inventory / Catalog (DECISION REQUIRED) | Servicio de compras actualiza último costo de proveedor y costo de producto | Costos con fuente y método explícitos |
| A7 | Conciliar compra, recepción y pago proveedor | Procurement + Payments/Accounting (DECISION REQUIRED) | PagoProveedor y devoluciones existen; contabilidad integral NOT VERIFIED | Saldos y obligaciones conciliables |

### 4.2 Límites transaccionales propuestos

- **TX-A1 — Guardado de compra:** persistir Compra y CompraItem de forma consistente. No crear existencias ni movimientos por el mero hecho de guardar un borrador.
- **TX-A2 — Emisión de compra:** transición de estado y registro de su evidencia deben ser atómicos dentro del owner Procurement.
- **TX-A3 — Confirmación de recepción:** el hecho de recepción, cantidades aceptadas/rechazadas y el efecto de inventario deben tener una regla de atomicidad definida. En AS-IS, PurchasesService orquesta creación de Lote y MovimientoStock. No se puede afirmar, con el inventario estático disponible, si toda la operación está protegida por una única transacción DB ni si cubre todos los efectos secundarios.
- **TX-A4 — Costo:** determinar si actualización de costo promedio, último costo proveedor y costo comercial son parte de TX-A3 o proyecciones posteriores. No mezclar costo de reposición con precio de venta.
- **TX-A5 — Pago a proveedor:** registrar obligación, pago y efecto contable como hechos distintos, con idempotencia/reconciliación del proveedor de pago si aplica.

### 4.3 Invariantes a especificar

- Una compra en BORRADOR no incrementa stock.
- La recepción no puede aceptar más cantidad que la pendiente sin una excepción autorizada.
- Cada línea recibida debe poder trazarse a la compra y al producto/unidad/presentación correspondiente.
- La confirmación de recepción no puede duplicar lotes ni movimientos ante reintentos.
- Devolución a proveedor debe referenciar compra/recepción/lote cuando corresponda y producir el movimiento inverso explícito.
- El stock físico se modifica por movimientos de inventario, no por cambios directos del catálogo.
- Los costos deben guardar método, moneda, fecha efectiva y fuente; el método de costo no está decidido en este documento.

### 4.4 Excepciones que el proceso debe contemplar

Recepción parcial; recepción excedente; producto sustituido; producto dañado; lote sin vencimiento o con vencimiento inválido; diferencia de unidad/presentación; proveedor duplicado; compra cancelada con recepción parcial; devolución posterior; webhook/pago proveedor duplicado; fallo entre confirmación de recepción y actualización de costo.

## 5. Proceso B — Venta, pedido, pago, fulfillment y caja

### 5.1 Flujo lógico

| Paso | Actividad | Dominio owner candidato | Evidencia AS-IS | Resultado/condición |
|---|---|---|---|---|
| B0 | Iniciar interacción y seleccionar tienda | Messaging / Store | Conversation, Message y Store integrados | Contexto de negocio y cliente identificado |
| B1 | Construir carrito | Cart & Checkout | Cart/CartItem; unicidad customerId + businessId; Messaging integra Cart | Carrito persistido |
| B2 | Validar precio, disponibilidad y condiciones | Catalog + Inventory + Cart | El código documenta revalidación de precios antes de confirmar; semántica integral de reserva NOT VERIFIED | Snapshot de checkout validado |
| B3 | Confirmar checkout | Cart & Checkout → Orders | CheckoutPedido existe; Pedido es agregado separado | Solicitud confirmada y pedido creado |
| B4 | Iniciar/confirmar pago | Payments | Payment/PaymentIntent/webhooks y Pago legacy coexisten | Intento y resultado de pago identificables |
| B5 | Aceptar y preparar pedido | Orders / Fulfillment | Pedido tiene hitos y estados; OrdersController coordina tablero y estados | Pedido en preparación |
| B6 | Despachar y asignar entrega | Fulfillment (candidato) | Entrega 1:1, asignación de repartidor y posiciones existen; parte de la lógica está en Orders | Entrega asignada/en tránsito |
| B7 | Confirmar entrega | Fulfillment | Código de entrega e hitos existen | Resultado de entrega registrado |
| B8 | Reconocer/crear venta | Sales | Venta es entidad separada y Pedido.ventaId/ Venta.pedidoId vincula pedido y venta | Hecho de venta sin duplicación |
| B8b | Emitir comprobante fiscal | Billing (TO-BE, ADR-015) | No existe en el código AS-IS: no hay emisión ni integración con ARCA | Comprobante autorizado con CAE, o documento previo no fiscal que termina facturado o anulado |
| B9 | Registrar movimiento de caja | Cash Management | Caja, AperturaCaja, ArqueoCaja, CierreCaja, MovimientoCaja | Movimiento y sesión de caja trazables |
| B10 | Contabilizar | Accounting | Ledger integral NOT VERIFIED | Asientos y conciliación futuros, sujetos a SPEC |

### 5.2 Límites transaccionales propuestos

- **TX-B1 — Mutación de carrito:** actualizar Cart y CartItem con validación de tenant, cantidades y producto/presentación. No considerar el carrito una reserva de stock salvo que una política explícita lo establezca.
- **TX-B2 — Confirmación de checkout:** congelar los datos comerciales aceptados (ítems, cantidades, precios, descuentos, dirección, entrega e impuestos aplicables) y crear/handoff al Pedido de forma idempotente. La frontera exacta Cart–Orders y la persistencia de snapshot requieren SPEC.
- **TX-B3 — Intento de pago:** crear PaymentIntent/Payment bajo Payments. No mantener una transacción DB abierta mientras se llama a una pasarela externa.
- **TX-B4 — Webhook/resultado del proveedor:** validar autenticidad, idempotencia y transición de pago dentro de Payments; después comunicar el resultado confirmado a Orders/Sales/Cash según reglas. Webhook duplicado o fuera de orden no debe duplicar captura, venta ni movimiento de caja.
- **TX-B5 — Cambio de estado de pedido:** validar transición permitida y persistir el estado/hito dentro de Orders. La operación de Fulfillment no debe mutar arbitrariamente el estado de pago.
- **TX-B6 — Entrega:** asignación, tracking y prueba de entrega deben ser autoridad de Fulfillment cuando se separe formalmente; mientras tanto, el AS-IS mantiene acoplamiento con Orders.
- **TX-B7 — Creación de venta:** crear Venta y VentaItem con una clave de idempotencia o unicidad de negocio ligada al origen, si se decide que el pedido es su origen. No crear dos ventas por reintento ni equiparar automáticamente Pedido aceptado con Venta reconocida.
- **TX-B7b — Emisión fiscal (TO-BE, ADR-015):** Billing reserva número, solicita CAE a ARCA por el adaptador de Integrations y persiste el resultado. Un timeout no autoriza ni rechaza: el comprobante queda en resultado desconocido y se consulta antes de reintentar, para no emitir dos comprobantes por el mismo hecho.
- **TX-B8 — Movimiento de caja:** registrar movimiento asociado al hecho financiero que lo origina y a la sesión de caja. Un pago confirmado por pasarela no implica automáticamente entrada de efectivo físico; medio, conciliación y momento de impacto deben definirse.
- **TX-B9 — Contabilización:** generar asientos desde hechos financieros confirmados y reglas contables versionadas. No inferir que un movimiento de caja o AnalyticsEvent ya constituye asiento contable.

### 5.3 Invariantes a especificar

- Un pedido pertenece a un solo Business y conserva el contexto tenant en todas sus relaciones.
- El precio/condición aceptado en checkout debe quedar reproducible aunque el catálogo cambie después.
- La disponibilidad debe distinguir stock físico, comprometido/reservado y disponible; el AS-IS no permite afirmar que toda esta semántica esté implementada.
- Un pago debe tener proveedor, referencia externa, moneda, importe y estado trazables.
- Un webhook repetido no debe duplicar efectos.
- Pedido, pago, entrega y venta mantienen estados separados y transiciones propias.
- La creación de venta debe tener una regla explícita de reconocimiento (por confirmación, despacho, entrega u otro hito); hoy es DECISION REQUIRED.
- Un movimiento de caja debe reflejar un movimiento de fondos de su medio correspondiente, no una mera transición de pedido.
- Reembolsos, cancelaciones, devoluciones y contracargos deben compensar los hechos originales sin borrar el historial.

### 5.4 Excepciones que el proceso debe contemplar

Precio cambiado entre carrito y checkout; stock insuficiente; producto discontinuado; checkout repetido; pago rechazado; timeout con resultado desconocido; webhook duplicado o fuera de orden; pago aprobado después de cancelación; pedido rechazado después de autorización; preparación parcial; cliente ausente; entrega fallida; cancelación con pago capturado; devolución parcial; reembolso parcial; caja cerrada antes de liquidación; conciliación de pasarela diferente al importe esperado.

## 6. Modelo de coordinación entre dominios

### 6.1 Qué debe ser síncrono

Las validaciones que determinan si un dominio puede aceptar un comando deben ejecutarse antes de confirmar su propio agregado: autorización tenant, estado actual, cantidades, invariantes locales, claves únicas e idempotencia. La respuesta síncrona debe indicar si el comando fue aceptado por el owner.

### 6.2 Qué puede coordinarse de forma asíncrona

Una vez confirmado un hecho local, el dominio puede notificar a otros dominios para continuar el proceso: pago confirmado, recepción confirmada, pedido aceptado, entrega completada, venta reconocida, movimiento conciliado. El consumidor debe poder procesar el mismo mensaje más de una vez sin duplicar efectos.

### 6.3 Patrón de consistencia candidato

**TO-BE CANDIDATE:** orquestación de proceso (por ejemplo, saga) con:
- identificador de proceso y correlación estable;
- comando dirigido al dominio owner;
- persistencia del resultado local antes de publicar el hecho;
- deduplicación por identificador de mensaje/operación;
- reintentos acotados y observables;
- estado de excepción y mecanismo de reparación;
- compensación explícita cuando el negocio permita revertir el efecto;
- trazabilidad de actor, tenant, timestamp y versión de proceso.

El uso de outbox/inbox, colas, tablas adicionales, nuevo motor BPMN o cualquier componente persistente requiere diseño y autorización separados. Este documento no autoriza su implementación.

### 6.4 Separación de tipos de eventos

| Tipo | Propósito | Ejemplo | Owner |
|---|---|---|---|
| Domain Event | Hecho confirmado dentro de un dominio | `PurchaseReceived`, `PaymentCaptured`, `OrderAccepted` | Dominio que confirmó el hecho |
| Integration Event | Contrato publicado para otro sistema/dominio | `PaymentStatusChanged` publicado al proceso | Dominio publicador + contrato gobernado |
| Audit Event | Quién hizo qué y bajo qué contexto | Usuario autorizó ajuste de stock | Capacidad de auditoría |
| Process Event | Progreso de una instancia end-to-end | Proceso avanzó de Checkout a Payment | Orquestador/proceso |
| Analytics Event | Métrica/telemetría para consulta | Tiempo de preparación | Reporting/Analytics |

No se debe usar un único evento genérico para reemplazar todos estos propósitos. El envelope común mínimo es una propuesta de arquitectura y debe alinearse con decisiones existentes antes de aprobarse.

## 7. Matriz de fallas, recuperación y compensación

| Escenario | Estado que debe preservarse | Recuperación candidata | No hacer |
|---|---|---|---|
| Compra guardada pero no emitida | Compra BORRADOR | Editar, emitir o cancelar según política | Crear stock |
| Recepción confirmada y actualización secundaria fallida | Recepción/stock confirmado según atomicidad aprobada | Reintentar proyección/costo con idempotencia o marcar excepción | Repetir ingreso de stock |
| Checkout creado y respuesta HTTP perdida | Checkout/Pedido existente | Consultar por idempotency key y devolver resultado original | Crear segundo Pedido |
| Timeout de pasarela | Payment con resultado pendiente/desconocido | Consultar proveedor y conciliar antes de reintentar captura | Marcar rechazado sin verificar |
| Webhook duplicado | Estado financiero ya aplicado | Deduplicar y responder éxito idempotente | Reaplicar caja/venta |
| Pago aprobado con pedido cancelado | Ambos hechos preservados | Política explícita: reactivar, reembolsar o revisión manual | Borrar pago o reescribir historial |
| Pedido entregado sin venta reconocida | Entrega completada | Reintentar creación de venta de forma idempotente y alertar | Duplicar venta |
| Venta creada sin movimiento de caja esperado | Venta preservada | Conciliar origen/medio y registrar ajuste autorizado | Alterar venta para cuadrar caja |
| Reembolso parcial | Pago original y refund separados | Registrar importe acumulado y saldo reembolsable | Sobrescribir pago original |
| Falla contable posterior | Hechos operativos preservados | Reprocesar contabilización y registrar diferencia | Cambiar el hecho fuente |

La política exacta de compensación, límites temporales y escalamiento es DECISION REQUIRED por dominio.

## 8. Riesgos y decisiones abiertas

| ID | Decisión | Por qué bloquea una SPEC cerrada |
|---|---|---|
| PROC-TX-001 | ¿Inventory o Procurement inicia y confirma la recepción física? | Define owner del comando y límite de atomicidad |
| PROC-TX-002 | ¿Recepción y movimiento de stock son una misma transacción local? | Define consistencia y recuperación ante fallas |
| PROC-TX-003 | ¿Qué método gobierna costo promedio, último costo y costo de reposición? | Evita autoridades de costo contradictorias |
| PROC-TX-004 | ¿Cómo se representan recepción parcial, excedente, daño y devolución? | Determina estados e invariantes |
| ORD-TX-001 | ¿Qué evento crea el Pedido y qué datos quedan congelados en checkout? | Define contrato Cart–Orders |
| ORD-TX-002 | ¿Se reserva stock al checkout, al aceptar pedido o al preparar? | Define disponibilidad y liberación |
| PAY-TX-001 | ¿Cuál es el source of truth entre Pago legacy y Payment/PaymentIntent? | Evita doble contabilización y estados divergentes |
| PAY-TX-002 | ¿Qué política se aplica a pago tardío tras cancelación? | Define reembolso/reactivación/excepción |
| FUL-TX-001 | ¿Qué estados son comerciales de Orders y cuáles operativos de Fulfillment? | Evita doble autoridad de estado |
| SALE-TX-001 | ¿En qué hito se reconoce/crea Venta? | Afecta caja, ingresos, reportes y contabilidad |
| CASH-TX-001 | ¿Qué eventos generan MovimientoCaja por medio de pago? | Evita confundir pago electrónico con efectivo |
| ACC-TX-001 | ¿Cuál es el alcance y source of truth del ledger/contabilidad? | No hay evidencia de contabilidad integral en AS-IS |
| PROC-INT-001 | ¿Cómo se concilian pagos a proveedores y obligaciones? | PagoProveedor existe, pero no prueba ledger ni conciliación integral |
| BPM-TX-001 | ¿Qué procesos requieren orquestación configurable y cuáles permanecen en servicios? | No asumir motor BPMN ni cambiar invariantes locales |
| PI-TX-001 | ¿Qué envelope y retención se usarán para eventos de proceso? | No existe evidencia de Process Intelligence integral |

## 9. Criterios de aceptación para las SPEC por dominio

Una SPEC de proceso/dominio no está lista para desarrollo hasta que incluya:

1. Owner del agregado y autoridad de escritura.
2. Actores, permisos y contexto tenant.
3. Estados, transiciones permitidas y transiciones terminales.
4. Invariantes y validaciones dentro de cada transacción local.
5. Contratos de comandos y resultados, con claves de idempotencia cuando aplique.
6. Eventos emitidos solo después de confirmar el hecho.
7. Consumidores, orden esperado, duplicados y mensajes fuera de orden.
8. Política de timeout, retry, dead-letter/revisión manual y reparación.
9. Compensaciones permitidas y hechos que nunca se borran.
10. Reglas de auditoría, correlación y observabilidad.
11. Matriz de excepciones y criterios de resolución.
12. Casos UAT/E2E de éxito, rechazo, repetición, concurrencia y falla parcial.
13. Trazabilidad requisito → proceso → dominio → entidad → endpoint/servicio → test → evidencia de ejecución.

## 10. Plan de especificación recomendado

Orden propuesto por dependencias y riesgo transaccional:

1. **PROC-001 Procurement & Receiving:** compra, emisión, recepción, devolución y pago a proveedor.
2. **INV-001 Inventory & Stock Ledger:** movimientos, lotes, reservas, disponibilidad y ajustes.
3. **CAT-001 Catalog & Pricing:** producto comercial, catálogo base, costo y precio.
4. **CART-001 Cart & Checkout:** snapshot, revalidación, idempotencia y handoff.
5. **ORD-001 Orders Lifecycle:** creación, aceptación, cancelación y estados comerciales.
6. **PAY-001 Payments & Refunds:** intentos, captura, webhooks, reembolso y conciliación.
7. **FUL-001 Fulfillment & Delivery:** preparación, asignación, tracking y prueba de entrega.
8. **SALE-001 Sales Recognition:** momento de creación, devoluciones y vínculo con pedido.
9. **CASH-001 Cash Management:** sesiones, medios, movimientos, arqueo y conciliación.
10. **ACC-001 Accounting:** ledger, asientos, períodos y reglas contables. Las reglas fiscales del comprobante son de BIL-001 Billing (ADR-015) y las obligaciones impositivas de TAX-001.
11. **BPM-001 Process Orchestration:** recién después de definir los límites e invariantes de los dominios.
12. **PI-001 Process Intelligence:** instrumentación y métricas una vez estabilizados los eventos fuente.

Este orden es una recomendación de trabajo, no una modificación aprobada del Plan Maestro ni una decisión de roadmap.

## 11. Fuentes y límites

### Evidencia de código consultada

- `apps/api/prisma/schema.prisma`
- `apps/api/src/app.module.ts`
- `apps/api/src/purchases/purchases.controller.ts` y `purchases.service.ts`
- `apps/api/src/inventory/inventory.controller.ts` y `inventory.service.ts`
- `apps/api/src/orders/orders.controller.ts` y `orders.service.ts`
- `apps/api/src/sales/sales.controller.ts` y `sales.service.ts`
- `apps/api/src/payments/payment.controller.ts` y `payment.service.ts`
- `apps/api/src/cash-register/cash-register.controller.ts` y `cash-register.service.ts`
- `apps/api/src/messaging/messaging.controller.ts` y `messaging.module.ts`

### Documentos de auditoría relacionados

- `05-ASIS/ASIS-TECHNICAL-INVENTORY.md`
- `05-ASIS/ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md`
- `03-DEPENDENCIES/DOMAIN-DEPENDENCIES.md`
- `04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md`
- `06-CONFLICTS/CONFLICT-REGISTER.md`

### Exclusiones

No se inspeccionó una base de datos en ejecución, logs de producción, estado de despliegue, contratos reales de pasarelas, colas ni configuración de infraestructura. No se ejecutaron tests. Las transacciones exactas, constraints e idempotencia deben verificarse en el código fuente detallado y pruebas específicas antes de etiquetarlas como VERIFIED BY CODE/PRESENT IN TESTS.
