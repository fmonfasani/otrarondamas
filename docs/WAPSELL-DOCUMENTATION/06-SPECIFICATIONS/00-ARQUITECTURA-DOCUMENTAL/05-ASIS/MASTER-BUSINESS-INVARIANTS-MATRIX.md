# Matriz maestra de invariantes y reglas de negocio

**Estado:** DRAFT — catálogo de reglas candidatas para validación funcional y técnica  
**Fecha:** 2026-12-14  
**Repositorio AS-IS:** `fmonfasani/otrarondamas`  
**Commit de referencia:** `63dc78b56059f6d7dd885cf65a13c6447ebb12f7`  
**Documentos relacionados:** ASIS-TECHNICAL-INVENTORY, ASIS-DOMAIN-OWNERSHIP-CROSSWALK, DOMAIN-DEPENDENCIES, ENTITY-OWNERSHIP-MATRIX y END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.

> Esta matriz organiza reglas e invariantes para especificaciones posteriores. No es una autorización para implementar ni una declaración de que las reglas TO-BE ya estén implementadas. Cuando el AS-IS no demuestra una regla, se etiqueta como `NOT VERIFIED` o `DECISION REQUIRED`. Los tests indicados son escenarios requeridos; no se afirma que existan ni que hayan pasado.

## 1. Objetivo

Proveer una unidad de trazabilidad consistente entre:

`Regla → Proceso → Dominio owner → Agregado/entidad → Transición → Límite transaccional → Validación → Test → Evidencia`

La matriz evita que las reglas queden dispersas en documentos por módulo, que dos dominios mantengan la misma autoridad o que una secuencia end-to-end se interprete como una única transacción.

## 2. Semántica y estados

### 2.1 Clasificación de regla

- **INVARIANT:** condición que debe permanecer verdadera para preservar integridad del negocio/datos.
- **POLICY:** decisión configurable o regla de negocio cuyo valor requiere aprobación.
- **CONTROL:** validación de seguridad, autorización, auditoría o integridad.
- **PROCESS:** regla de coordinación y transición entre etapas.

### 2.2 Estado de evidencia

- **VERIFIED BY CODE:** el código inspeccionado respalda el comportamiento indicado, dentro del alcance del commit.
- **PRESENT IN TESTS:** existe un test source para el escenario; no significa ejecución ni PASS.
- **NOT VERIFIED:** no se encontró evidencia suficiente.
- **DECISION REQUIRED:** requiere decisión explícita antes de cerrar la SPEC.
- **TO-BE CANDIDATE:** regla propuesta para el diseño futuro.

### 2.3 Estado de aprobación

Todas las reglas de esta matriz están **DRAFT**. Una regla no pasa a APPROVED por aparecer aquí, por estar en un PR o por tener una implementación parcial en el repositorio.

## 3. Reglas transversales

| ID | Tipo | Regla / invariante | Owner | Entidad / alcance | Límite transaccional | Validación mínima | Test requerido | Evidencia AS-IS |
|---|---|---|---|---|---|---|---|---|
| INV-SEC-001 | CONTROL | Toda operación tenant-scoped debe resolver un Business válido y aplicar el contexto tenant a cada lectura/escritura. | Business & Tenancy + dominio ejecutor | BusinessContext; entidades tenant-scoped | Inicio de cada comando/consulta y transacción local | Contexto ausente, ambiguo o inconsistente debe denegar; validar referencias del mismo tenant | Lectura/escritura cross-tenant; nested relation; transaction; tenant ausente/ambiguo | **VERIFIED BY CODE (parcial):** BusinessContext y mecanismos de tenant; auditoría específica en PR #503 |
| INV-SEC-002 | CONTROL | La autorización debe usar una fuente coherente de identidad, Membership y permisos efectivos. | Identity & Access / Organization (OPEN) | User, Usuario, Membership, RoleGrant, permisos | Antes del comando; autorización revalidada en operaciones sensibles | Contrastar estado y rol efectivo con una única autoridad aprobada | Membership revocada; rol cambiado; Usuario legacy desincronizado; acceso directo a endpoint | **DECISION REQUIRED:** PermissionsGuard y BusinessContext consultan representaciones diferentes |
| INV-SEC-003 | CONTROL | Toda relación entre agregados tenant-scoped debe impedir referencias cruzadas entre Business distintos. | Dominio owner de cada agregado + Business & Tenancy | FKs, claves compuestas, referencias tenant | Transacción de escritura | Validar tenant del padre y de cada referencia hija | Crear/update con FK de otro tenant; nested create/update; delete/cascade | **VERIFIED BY CODE (mecanismos):** schema, extensión y RLS; cobertura exacta debe validarse por modelo |
| INV-SEC-004 | CONTROL | Las acciones sensibles deben conservar actor, contexto, fecha y resultado auditables. | Audit transversal + dominio ejecutor (OPEN) | AuditLog y registros de dominio | Junto al hecho crítico o mediante mecanismo durable acordado | No perder auditoría ante rollback/fallo; separar audit de analytics | Actor válido; actor de sistema; fallo de auditoría; consulta autorizada | **NOT VERIFIED** como cobertura uniforme de todos los dominios |
| INV-SEC-005 | INVARIANT | Los consumidores no deben modificar directamente tablas/estado de agregados cuyo owner es otro dominio. | Cada dominio owner | Todos los agregados | Comando dirigido al owner | Validación de contrato y permisos de escritura | Intento de escritura cruzada; contrato de comando; consumidor sin permisos | **TO-BE CANDIDATE**; revisar acoplamientos AS-IS antes de migrar |

## 4. Abastecimiento, compras y recepción

| ID | Tipo | Regla / invariante | Owner | Entidad / alcance | Límite transaccional | Validación mínima | Test requerido | Evidencia AS-IS |
|---|---|---|---|---|---|---|---|---|
| INV-PROC-001 | INVARIANT | Guardar una compra en estado BORRADOR no incrementa stock ni crea movimientos de inventario. | Procurement | Compra, CompraItem, MovimientoStock | Guardado de compra | Confirmar que no se invoca efecto de stock en creación de borrador | Crear borrador y verificar stock/lotes/movimientos sin cambios | **VERIFIED BY CODE:** PurchasesService documenta que BORRADOR no modifica stock |
| INV-PROC-002 | PROCESS | La compra debe transicionar de BORRADOR a estado emitido/confirmado mediante una operación validada. | Procurement | Compra, CompraItem | TX de emisión de compra | Validar estado actual, tenant, líneas, proveedor y cantidades | Emitir compra válida; emitir dos veces; emitir compra cancelada/inválida | Endpoints de emisión presentes; matriz exacta de estados **NOT VERIFIED** |
| INV-PROC-003 | INVARIANT | Cada recepción debe referenciar una compra y sus líneas, y conservar cantidades pedidas, recibidas, rechazadas y pendientes. | Procurement (recepción) / Inventory (existencia) — OPEN | RecepcionCompra, CompraItem, Lote | Confirmación de recepción | No aceptar recepción sin referencia o con cantidad inconsistente | Recepción parcial; total; excedente; producto no pedido | Modelos/servicio presentes; granularidad de diferencias **NOT VERIFIED** |
| INV-PROC-004 | INVARIANT | Reintentar la confirmación de una recepción no debe duplicar Lote ni MovimientoStock. | Inventory (movimiento) + Procurement (recepción) | RecepcionCompra, Lote, MovimientoStock | TX-A3 / operación idempotente | Clave de operación y constraint/lookup idempotente | Doble submit concurrente; timeout y retry; webhook/worker repetido | **DECISION REQUIRED:** garantías de idempotencia y atomicidad no demostradas en auditoría estática |
| INV-PROC-005 | INVARIANT | El stock físico solo cambia por movimientos de inventario autorizados y trazables. | Inventory | Lote, MovimientoStock, Ubicacion | Transacción local de movimiento | Tipo, cantidad, producto, ubicación, actor y referencia válidos | Ajuste positivo/negativo; movimiento inválido; concurrencia | **VERIFIED BY CODE:** modelos y endpoints de movimientos/ajustes; invariantes completas por revisar |
| INV-PROC-006 | POLICY | Una recepción parcial/excedente/dañada debe tener política explícita de aceptación, rechazo y saldo pendiente. | Procurement + Inventory | RecepcionCompra, CompraItem, Lote | Confirmación de recepción | Reglas por tipo de diferencia y autorización | Parcial, excedente, dañado, vencido, sustitución, cancelación parcial | **DECISION REQUIRED** |
| INV-PROC-007 | INVARIANT | Una devolución a proveedor debe referenciar la compra/recepción y generar una reversión de inventario cuando corresponda, sin borrar el movimiento original. | Procurement + Inventory | DevolucionProveedor, items, MovimientoStock | Registro de devolución + movimiento compensatorio | Cantidad devuelta no superior a cantidad elegible; lote/origen trazable | Devolución parcial/total; devolución duplicada; lote ya consumido | Modelos/servicio de devoluciones presentes; reglas de stock **NOT VERIFIED** |
| INV-PROC-008 | POLICY | Costo de proveedor, costo promedio/valoración y precio de venta son conceptos distintos y deben tener fuente y método explícitos. | Procurement / Inventory / Catalog — OPEN | ProductoProveedor, Producto, costo promedio y precios | Actualización de costo y proyección de catálogo | Moneda, fecha efectiva, proveedor, método y base de cálculo | Cambio de proveedor; recepción parcial; costo cero; moneda distinta; devolución | Actualización de último costo y costo producto presente; algoritmo y ownership final **DECISION REQUIRED** |
| INV-PROC-009 | INVARIANT | El pago a proveedor no debe confundirse con el pago recibido de un cliente. | Procurement + Payments/Accounting (contratos OPEN) | PagoProveedor vs Payment/Pago | Registro financiero independiente | Tipo de contraparte, obligación y referencia origen | Pago proveedor y pago cliente con mismos importes; duplicidad | PagoProveedor y modelos de pago coexisten; reconciliación integral **NOT VERIFIED** |

## 5. Catálogo, inventario, carrito y checkout

| ID | Tipo | Regla / invariante | Owner | Entidad / alcance | Límite transaccional | Validación mínima | Test requerido | Evidencia AS-IS |
|---|---|---|---|---|---|---|---|---|
| INV-CAT-001 | INVARIANT | El producto comercial de un negocio no debe confundirse con el producto de catálogo maestro global. | Catalog | Producto, CatalogoBase, CatalogoBaseItem | Alta/actualización de catálogo | Tenant scope para producto; global scope explícito para maestro | Vincular producto; actualizar maestro; aislar precios/costos del negocio | **VERIFIED BY CODE:** modelos separados y catálogo base global |
| INV-CAT-002 | INVARIANT | Los ítems del carrito deben referenciar producto/presentación válida y cantidades positivas bajo el Business del carrito. | Cart & Checkout | Cart, CartItem, Product, Presentation | Mutación local del carrito | Producto activo/publicable, presentación y factor válidos, cantidad > 0 | Producto de otro tenant; presentación inválida; cantidad cero/negativa | Cart/CartItem y unicidad customerId + businessId; validaciones detalladas **NOT VERIFIED** |
| INV-CAT-003 | INVARIANT | Debe existir como máximo un carrito activo por combinación Customer–Business, según la clave de negocio definida. | Cart & Checkout | Cart | Creación/obtención de carrito | Unique constraint y tratamiento de concurrencia | Dos requests concurrentes para mismo Customer–Business | **VERIFIED BY CODE:** unicidad customerId + businessId |
| INV-CAT-004 | POLICY | La disponibilidad debe distinguir stock físico, reservado/comprometido y disponible para prometer. | Inventory | Stock, StockReservation, MovimientoStock | Consulta y eventual reserva | Fórmula y política de reserva aprobadas | Stock concurrente; reserva vencida; cancelación; picking | **DECISION REQUIRED:** semántica completa de reserva no verificada |
| INV-CAT-005 | PROCESS | Antes de confirmar checkout se deben revalidar precio, disponibilidad y condiciones comerciales vigentes. | Cart & Checkout con Catalog/Inventory | CartItem, Product/Price, CheckoutPedido | TX-B2 | Revalidar contra fuente owner y producir resultado reproducible | Precio cambió; stock agotado; oferta vencida; producto inactivo | Revalidación de precios documentada en código; cobertura completa **NOT VERIFIED** |
| INV-CAT-006 | INVARIANT | El checkout confirmado debe conservar snapshot de ítems, cantidades, precio/descuento y condiciones aceptadas. | Cart & Checkout / Orders — frontera OPEN | CheckoutPedido, PedidoItem y snapshots | Confirmación checkout → pedido | Snapshot no debe cambiar por ediciones posteriores de catálogo/carrito | Modificar precio/producto luego de confirmar; reintento de checkout | **DECISION REQUIRED:** forma y alcance del snapshot |
| INV-CAT-007 | INVARIANT | Repetir la confirmación de checkout con la misma clave de operación no debe crear pedidos duplicados. | Cart & Checkout / Orders | CheckoutPedido, Pedido | TX-B2 | Idempotency key y resultado original reproducible | Doble click; timeout HTTP; concurrencia; retry | Idempotency/compensación del handoff **NOT VERIFIED** |
| INV-CAT-008 | POLICY | El momento de reservar y liberar stock debe ser explícito (checkout, aceptación, preparación, cancelación o expiración). | Inventory + Orders | StockReservation, Pedido | Comandos de reserva/liberación | Transición y expiración atómicas; no liberar stock consumido | Reserva expirada; pedido cancelado; pago tardío; stock concurrente | **DECISION REQUIRED** |

## 6. Pedidos, pagos, fulfillment y ventas

| ID | Tipo | Regla / invariante | Owner | Entidad / alcance | Límite transaccional | Validación mínima | Test requerido | Evidencia AS-IS |
|---|---|---|---|---|---|---|---|---|
| INV-ORD-001 | INVARIANT | Un Pedido pertenece a un único Business y todas sus referencias comerciales/operativas deben ser tenant-safe. | Orders + Business & Tenancy | Pedido, PedidoItem, Cliente, Business | Comando de creación/actualización | Tenant del pedido y referencias coincidentes | Pedido con cliente/producto de otro tenant; nested update | Modelos y tenant mechanisms presentes; prueba por endpoint requerida |
| INV-ORD-002 | PROCESS | Las transiciones de Pedido deben validar estado actual y transición permitida; no se debe cambiar estado arbitrariamente. | Orders | Pedido, historial/hitos | TX-B5 | Máquina de estados explícita y control de concurrencia | Transición válida; inválida; terminal; dos cambios simultáneos | Estados/endpoints y tests presentes; matriz normativa a consolidar |
| INV-ORD-003 | INVARIANT | Pedido, Payment, Fulfillment y Sale mantienen ciclos de vida separados y se relacionan por referencias. | Orders / Payments / Fulfillment / Sales | Pedido, Payment, Entrega, Venta | Una transacción local por owner | No actualizar agregado ajeno como efecto implícito | Pago rechazado no cambia venta; entrega fallida no reescribe pago | Separación de modelos/módulos **VERIFIED BY CODE**; regla TO-BE candidata |
| INV-PAY-001 | INVARIANT | Cada intento/transacción de pago debe conservar proveedor, referencia externa, importe, moneda, método y estado. | Payments | Payment, PaymentIntent, PaymentWebhook, Refund | TX-B3/TX-B4 | Validar provider reference, importe/moneda y transición | Proveedor desconocido; importe distinto; referencia repetida | Payment/PaymentIntent y providers presentes; integridad total **NOT VERIFIED** |
| INV-PAY-002 | INVARIANT | Un webhook debe validarse y procesarse idempotentemente; un evento repetido no puede volver a aplicar efectos financieros. | Payments | PaymentWebhook, Payment, Refund | TX-B4 | Verificación de firma, deduplicación y transición monotónica/permitida | Webhook duplicado, fuera de orden, firma inválida, evento tardío | Webhooks presentes; cobertura/garantías exactas **NOT VERIFIED** |
| INV-PAY-003 | POLICY | Pago aprobado luego de cancelación, rechazo o expiración del Pedido debe tener política explícita. | Payments + Orders | Payment, Pedido | Proceso de excepción | Resolver reactivación, devolución o revisión manual | Pago tardío tras cancelación; captura tras timeout | **DECISION REQUIRED** |
| INV-PAY-004 | INVARIANT | Refund es un hecho separado que referencia al pago original y no debe sobrescribirlo ni exceder el saldo reembolsable. | Payments | Refund/Reembolso, Payment/Pago | TX de reembolso | Importe acumulado, moneda y estado elegible | Reembolso parcial, total, duplicado y concurrente | Modelos/operaciones de reembolso presentes; regla acumulada **NOT VERIFIED** |
| INV-FUL-001 | PROCESS | La preparación, despacho, asignación y entrega deben tener estados operativos explícitos y no confundirse con el estado financiero. | Fulfillment (candidato) | Entrega, asignación, posiciones, hitos de Pedido | TX local de fulfillment | Actor, asignación, secuencia y prueba de entrega | Reasignación, entrega fallida, código inválido, doble confirmación | Entrega y lógica logística presentes parcialmente en Orders |
| INV-FUL-002 | INVARIANT | La prueba de entrega debe vincularse al Pedido/Entrega correctos y ser de un solo uso según política. | Fulfillment | Entrega, código de entrega | Confirmación de entrega | Código válido, vigente y vinculado al recurso/tenant | Código incorrecto, reutilizado, expirado, entrega de otro tenant | Código/hitos presentes; seguridad y unicidad **NOT VERIFIED** |
| INV-SALE-001 | POLICY | Debe definirse el hito de reconocimiento/creación de Venta respecto de pedido, pago y entrega. | Sales | Venta, VentaItem, Pedido | TX-B7 | Condición de reconocimiento única y auditable | Pedido cancelado; pago aprobado; entrega completada; venta duplicada | Venta separada y vínculo opcional con Pedido **VERIFIED BY CODE**; regla temporal **DECISION REQUIRED** |
| INV-SALE-002 | INVARIANT | Crear la Venta a partir de un mismo origen no debe producir ventas duplicadas ante reintentos. | Sales | Venta, Pedido, idempotency key | TX-B7 | Unique key/origen y manejo de concurrencia | Dos workers; doble submit; retry luego de timeout | Campo idempotency key presente en Venta; garantía de flujo **NOT VERIFIED** |
| INV-SALE-003 | INVARIANT | Una devolución/ajuste de venta debe referenciar el hecho original y conservar historial y cantidades acumuladas. | Sales | Venta, VentaItem, Devolución/Ajuste | Transacción local de ajuste | Cantidad/importe elegible y saldo no revertido | Devolución parcial/total; repetición; venta ya ajustada | Relaciones de devoluciones presentes; reglas completas **NOT VERIFIED** |

## 7. Caja, cuentas de clientes y contabilidad

| ID | Tipo | Regla / invariante | Owner | Entidad / alcance | Límite transaccional | Validación mínima | Test requerido | Evidencia AS-IS |
|---|---|---|---|---|---|---|---|---|
| INV-CASH-001 | INVARIANT | Un movimiento de caja debe pertenecer a una sesión/caja válida y registrar medio, importe, sentido, origen y actor. | Cash Management | Caja, AperturaCaja, MovimientoCaja | TX-B8 | Sesión abierta, medio válido, importe y referencia | Caja cerrada; medio inválido; movimiento duplicado | Modelos/endpoints presentes; contrato completo **NOT VERIFIED** |
| INV-CASH-002 | INVARIANT | El arqueo debe calcular diferencia a partir de movimientos y conservar valores esperados/contados y autorizaciones. | Cash Management | ArqueoCaja, CierreCaja, MovimientoCaja | Arqueo/cierre | Fórmula por medio y umbral aprobado | Diferencia cero/positiva/negativa; autorización requerida | Cálculo desde movimientos **VERIFIED BY CODE**; umbral es referencia no final |
| INV-CASH-003 | POLICY | Un pago electrónico no debe registrarse como efectivo físico por el solo hecho de estar aprobado. | Cash Management + Payments | Payment, MovimientoCaja | Registro de impacto por medio | Mapear medio y evento de liquidación/impacto | Pago con tarjeta; transferencia; efectivo; liquidación diferida | **TO-BE CANDIDATE / DECISION REQUIRED** |
| INV-AR-001 | POLICY | Customer, User y Membership son conceptos separados; su relación no debe asumirse 1:1. | Customers / Identity & Access / Organization | Cliente, User, Membership | Alta/vinculación de identidad | Reglas de matching y consentimiento/ownership aprobadas | Cliente invitado; usuario con varios negocios; emails compartidos | Coexistencia de modelos **VERIFIED BY CODE**; política de vinculación **DECISION REQUIRED** |
| INV-AR-002 | POLICY | El saldo de cuenta corriente/deuda debe tener una autoridad única y movimientos imputables, no duplicarse en Customer, Sales y Payments. | Customer Accounts (dominio no confirmado) | CuentaCorriente, Deuda, AplicacionPago | Movimiento de cuenta/imputación | Saldo derivado o mantenido con reconciliación y referencias | Cobro parcial; nota de crédito; devolución; imputación duplicada | CustomersService no manipula CuentaCorriente/Deuda; ownership **DECISION REQUIRED** |
| INV-ACC-001 | INVARIANT | Todo asiento contable debe derivar de un hecho fuente confirmado, ser balanceado y quedar asociado a período/cuentas. | Accounting | Ledger, JournalEntry, Account, Period (TO-BE) | TX contable local | Débitos = créditos; período abierto; regla vigente | Asiento desbalanceado; período cerrado; reproceso duplicado | **NOT VERIFIED:** no se identificó ledger integral en el corte AS-IS |
| INV-ACC-002 | PROCESS | La contabilización debe ser idempotente y reconciliable sin modificar el hecho operativo fuente. | Accounting | JournalEntry, referencia origen | TX de contabilización | Clave origen + regla/versionado | Reprocesar venta/pago/compra; reversión; evento duplicado | **NOT VERIFIED** |

## 8. Mensajería, notificaciones, auditoría y eventos

| ID | Tipo | Regla / invariante | Owner | Entidad / alcance | Límite transaccional | Validación mínima | Test requerido | Evidencia AS-IS |
|---|---|---|---|---|---|---|---|---|
| INV-MSG-001 | INVARIANT | La conversación y sus mensajes son propiedad de Messaging; asociar un Pedido/Carrito no transfiere su ownership. | Messaging | Conversation, Message, ConversationAssociation | Escritura local de mensaje/asociación | Validar tenant, participantes y entidad asociada | Asociar pedido de otro tenant; borrar asociación sin borrar pedido | Modelos/controller y vínculo a Cart/Orders **VERIFIED BY CODE** |
| INV-MSG-002 | PROCESS | Una notificación fallida no debe borrar ni revertir el hecho de negocio que la originó. | Notifications/Messaging (owner OPEN) | Notification, DeliveryAttempt | Proceso asíncrono separado | Persistencia de intento, retry y estado final | Email fallido; proveedor caído; retry duplicado | Eventos realtime best-effort; política integral **NOT VERIFIED** |
| INV-EVT-001 | INVARIANT | Domain Event, Audit Event, Integration Event, Process Event y Analytics Event tienen semánticas distintas. | Domain owner + Audit + Process Intelligence | Envelopes/event records | Publicación después de confirmar hecho; auditoría según política | Tipo, owner, tenant, correlación, versión y actor | Evento duplicado; auditoría; evento de proceso sin dominio fuente | **DECISION REQUIRED:** separación uniforme no verificada |
| INV-EVT-002 | INVARIANT | Un consumidor de eventos debe deduplicar mensajes y tolerar reintentos y entregas fuera de orden. | Dominio consumidor | Inbox/consumer state (TO-BE) | TX local del consumidor | Message ID, versión/orden y resultado persistido | Reentrega; out-of-order; consumidor caído; replay | **NOT VERIFIED** como infraestructura uniforme |
| INV-PI-001 | POLICY | Los eventos de proceso deben correlacionar instancia, versión de proceso, actividad, actor, estado anterior/posterior, timestamp y resultado, según contrato aprobado. | Process Intelligence / Workflow & BPM (OPEN) | Process Event (TO-BE) | Instrumentación del proceso | Validación de envelope y privacidad/retención | Proceso multi-dominio; reintento; cambio de versión | **NOT VERIFIED** como capacidad transversal |

## 9. Decisiones que bloquean aprobación

| ID decisión | Tema | Reglas relacionadas | Decisión requerida | Fuente de conflicto |
|---|---|---|---|---|
| DEC-INV-001 | Membership y rol efectivo | SEC-002, AR-001 | Definir owner de Membership, rol efectivo y revocación | CON-002 / OWN-001 |
| DEC-INV-002 | Recepción documental vs física | PROC-003 a PROC-007 | Definir owner del GoodsReceipt y quién confirma existencia física | CON-003 / OWN-002 |
| DEC-INV-003 | Costo de compra, valoración y precio | PROC-008 | Definir métodos, fuentes y owners de cada concepto | CON-003 |
| DEC-INV-004 | Reserva y disponibilidad | CAT-004, CAT-008 | Definir cuándo reservar, expirar, consumir y liberar stock | DEP-003 |
| DEC-INV-005 | Snapshot y handoff checkout-pedido | CAT-005 a CAT-007 | Definir datos congelados, idempotencia y owner de conversión | CON-007 |
| DEC-INV-006 | Source of truth de pagos | PAY-001 a PAY-004 | Resolver coexistencia Pago vs Payment/PaymentIntent y reconciliación | ASIS-005 / OWN-008 |
| DEC-INV-007 | Frontera Orders/Fulfillment | FUL-001, FUL-002, ORD-003 | Separar estados comerciales y operativos | CON-006 / OWN-007 |
| DEC-INV-008 | Momento de creación/reconocimiento de venta | SALE-001, SALE-002 | Definir evento/hito que genera Venta | OWN-009 |
| DEC-INV-009 | Caja por medio y liquidación | CASH-001 a CASH-003 | Definir qué hecho genera movimiento por medio de pago | CON-004 |
| DEC-INV-010 | Customer Accounts | AR-002 | Definir si es dominio, subdominio o capability y su ledger | CON-005 / OWN-003 |
| DEC-INV-011 | Contabilidad integral | ACC-001, ACC-002 | Definir alcance, modelo contable, fuentes y reglas | ASIS-TECHNICAL-INVENTORY § DOM-15 |
| DEC-INV-012 | Eventos y proceso | EVT-001, EVT-002, PI-001 | Definir contratos y garantías antes de elegir infraestructura | CON-009 / OWN-006 |
| DEC-INV-013 | Notificaciones y auditoría | MSG-002, SEC-004 | Definir owner, durabilidad, retención y responsabilidades | OWN-005 |
| DEC-INV-014 | Assistant Runtime | MSG-001 (interacción), PI-001 | Definir dominio/subdominio/componente y límites de ejecución | CON-010 / OWN-004 |

## 10. Estrategia mínima de pruebas por regla

Cada regla aprobada debe tener al menos un caso de aceptación y, cuando corresponda, pruebas en estos niveles:

1. **Unit:** regla pura, cálculo, transición y política.
2. **Integration:** transacción local, constraint, repositorio y aislamiento tenant.
3. **Contract:** request/response, evento, versionado y compatibilidad entre dominios.
4. **E2E:** camino feliz y fallas parciales de proceso.
5. **Concurrency/idempotency:** doble submit, retry, carrera, webhook duplicado y replay.
6. **Security:** actor/rol revocado, tenant cruzado, acceso directo y operación administrativa.

No todos los casos requieren todos los niveles; la SPEC debe justificar la selección. Un test source existente no se marca como PASS sin resultado de ejecución asociado al commit.

## 11. Regla de cierre y trazabilidad

Una regla solo puede pasar a **APPROVED** cuando:
- tiene owner único y responsable de aprobación;
- el agregado, sus estados y sus invariantes están definidos;
- el límite transaccional y el comportamiento ante fallas están especificados;
- las decisiones relacionadas están resueltas o explícitamente aceptadas como fuera de alcance;
- existen criterios de aceptación verificables;
- los tests requeridos están identificados y vinculados a casos/archivos concretos;
- la evidencia AS-IS está separada del diseño TO-BE;
- la decisión y la versión de SPEC quedan registradas.

Una regla implementada sin aprobación documental no queda automáticamente aprobada; una regla aprobada sin evidencia de ejecución tampoco se considera verificada.

## 12. Fuentes y límites de esta versión

### Fuentes documentales consultadas
- `04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md`
- `03-DEPENDENCIES/DOMAIN-DEPENDENCIES.md`
- `06-CONFLICTS/CONFLICT-REGISTER.md`
- `05-ASIS/ASIS-TECHNICAL-INVENTORY.md`
- `05-ASIS/ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md`
- `05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`

### Límites
- Se basa en una auditoría estática del commit AS-IS indicado.
- No se consultó PostgreSQL productivo/staging ni se inspeccionaron datos reales.
- No se ejecutaron tests, lint, typecheck ni E2E como parte de la construcción de esta matriz.
- Los IDs de tests son escenarios requeridos, no referencias a archivos de test ya existentes.
- Las reglas TO-BE no autorizan cambios de schema, contratos, APIs, eventos, migraciones o despliegues.
