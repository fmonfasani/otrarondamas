# AS-IS ↔ TO-BE — Reconciliación de ownership por dominio

**Estado:** DRAFT — diagnóstico estático y propuesta de límites; no constituye aprobación de ownership.  
**Repositorio operativo inspeccionado:** `fmonfasani/otrarondamas`  
**Base de código:** `main` — `63dc78b56059f6d7dd885cf65a13c6447ebb12f7`  
**Fecha de corte:** 2026-12-14  
**Alcance:** entidades, módulos, invariantes y fronteras entre dominios del catálogo normativo de 20 dominios.

> Este documento separa tres cosas: (1) lo que existe en el AS-IS del repositorio operativo, (2) el ownership candidato del TO-BE y (3) las decisiones todavía abiertas. No declara que Wapsell TO-BE esté implementado. No autoriza cambios de schema, contratos, migraciones ni funcionalidades.

## 1. Criterios de reconciliación

1. Se conserva el catálogo normativo de 20 dominios del Plan Maestro v1.0.
2. Un módulo NestJS no equivale automáticamente a un dominio de negocio.
3. Un modelo Prisma no define por sí solo el ownership funcional: hay que considerar invariantes, comandos, ciclo de vida y autoridad de escritura.
4. Cada agregado transaccional debe tener un único owner funcional. Los demás dominios consumen referencias, eventos o proyecciones.
5. Un proceso end-to-end puede coordinar varios dominios, pero no fusiona sus entidades ni sus estados.
6. El ownership técnico de tenancy, auditoría, autorización, notificaciones y observabilidad se documenta como capacidad transversal.
7. Las propuestas de ownership quedan en DRAFT hasta decisión registrada.

## 2. Resumen del AS-IS técnico

**VERIFIED BY CODE** — schema Prisma, composición de módulos NestJS y servicios inspeccionados en el commit indicado.

- El schema PostgreSQL contiene 140 modelos Prisma y 42 enums.
- Conviven entidades legacy `Empresa`, `Usuario`, `Cliente`, `Pedido`, `Venta`, `Pago` con entidades más recientes como `User`, `Membership`, `Conversation`, `Message`, `Payment` y `PaymentIntent`.
- La composición NestJS registra módulos de catálogo, clientes, pedidos, ventas, pagos, caja, inventario, compras, mensajería, tienda, fidelización, reportes, auditoría, tenancy y administración de plataforma.
- Hay módulos y servicios que cubren varias responsabilidades del Plan Maestro; no hay una correspondencia 1:1 entre los 20 dominios y los módulos actuales.
- `BusinessContext`, `Membership` y el adaptador hacia `Empresa` muestran una migración progresiva desde el modelo legacy.
- Los modelos y servicios de Pedidos, Ventas, Pagos y Caja conservan hechos y ciclos de vida separados, aunque existen relaciones y coordinación entre ellos.
- No se identificó un motor BPMN 2.0 implementado. Hay lógica de negocio y transiciones de estado en servicios.
- No se verificó un ledger contable integral ni un motor de Process Intelligence unificado.
- Las pruebas existentes no se consideran PASS en este documento: no se ejecutaron durante esta inspección.

## 3. Matriz de ownership propuesta y contraste AS-IS

| Dominio normativo | Entidades/agregados AS-IS relevantes | Owner TO-BE candidato | Consumidores / relaciones | Brecha o decisión |
|---|---|---|---|---|
| DOM-01 Identity & Access | `User`, `PasswordResetToken`, `MfaFactor`, `Usuario`, `UsuarioPermiso`, `Permiso`, `Membership`, `UserEmpresa` | Identidad global: Identity & Access. Membership/roles dentro de negocio: decisión compartida con Organization, pero un solo owner final | Business & Tenancy, Organization y todos los dominios autenticados | **OPEN:** Membership está entre Identity y Organization en fuentes. Resolver owner de Membership, RoleGrant, rol efectivo y revocación. |
| DOM-02 Business & Tenancy | `Empresa`, `Business` (representado por Empresa en parte del modelo), `BusinessContext`, tenant keys `empresaId/businessId` | Business & Tenancy | Todos los dominios tenant-scoped | **OPEN:** definir Business como agregado canónico y plan de retiro de alias/campos legacy sin romper la migración en curso. |
| DOM-03 Organization | `Legajo`, `DocumentoLegajo`, `Familia`, `Invitacion`, `RolNegocio`, `RolNegocioPermiso`, `CapabilityGrant`, `RoleGrant`, asignaciones | Organization | Identity & Access, Messaging, Fulfillment, Platform Administration | **OPEN:** separar estructura laboral/equipos y asignación operativa de conversación o entrega. No duplicar Membership ni permisos. |
| DOM-04 Catalog | `Producto`, `Familia`, `Subfamilia`, `Tipo`, `Subtipo`, `Presentacion`, `Oferta`, `OfertaProducto`, `ProductoFoto`, `CatalogoBase`, `CatalogoBaseItem`, `PropuestaCatalogoBase` | Catalog | Cart, Orders, Sales, Inventory, Procurement | **OPEN:** separar catálogo maestro global, catálogo comercial del negocio, precio/oferta y datos de abastecimiento. CAI no debe absorber todo el dominio. |
| DOM-05 Inventory | `Lote`, `MovimientoStock`, `Ubicacion` | Inventory | Catalog, Procurement, Cart, Orders, Fulfillment, Sales, Reporting | **OPEN:** stock físico, reservado, disponible y en tránsito deben tener semántica explícita; definir reserva y liberación. |
| DOM-06 Procurement | `Proveedor`, `ProductoProveedor`, `Compra`, `CompraItem`, `RecepcionCompra`, `PagoProveedor`, `DevolucionProveedor`, `DevolucionProveedorItem` | Procurement | Catalog, Inventory, Accounting, Integrations | **OPEN:** definir Purchase Order y recepción documental versus confirmación física; pago a proveedor no es pago de cliente. |
| DOM-07 Messaging | `Conversation`, `ConversationParticipant`, `ConversationAssociation`, `Message`, `Attachment`, estados de lectura, preferencias, reacciones, estrellas, encuestas, mensajes programados | Messaging | Customers, Cart, Orders, Assistant Runtime, Notifications | **OPEN:** conversación puede asociarse a entidades, pero no es owner de Customer, Cart ni Order. Assistant Runtime no figura en los 20 dominios. |
| DOM-08 Customers | `Cliente`, datos fiscales/contacto, relación de fidelización y perfil comercial | Customers | Messaging, Cart, Orders, Sales, Customer Accounts | **OPEN:** diferenciar persona/identidad de cliente, usuario autenticado, comprador universal y cuenta comercial. No asumir relación 1:1 con User. |
| DOM-09 Cart & Checkout | `Cart`, `CartItem`, `CheckoutPedido` | Cart & Checkout | Catalog, Customers, Inventory, Orders, Payments, Messaging | **OPEN:** checkout conserva snapshot y datos de compra; definir reserva/expiración, revalidación de precio/stock, idempotencia y handoff a Orders. |
| DOM-10 Orders | `Pedido`, `PedidoItem`, historial/estado de pedido y solicitudes de modificación | Orders | Cart, Payments, Inventory, Fulfillment, Sales, Messaging | **OPEN:** pedido es compromiso comercial; no debe convertirse en Venta ni absorber los estados logísticos. |
| DOM-11 Sales | `Venta`, `VentaItem`, devoluciones/ajustes de venta | Sales | Orders, Payments, Cash Management, Inventory, Accounting, Reporting | **OPEN:** definir cuándo nace la venta, comprobante y ajuste/devolución; el AS-IS vincula opcionalmente Venta con Pedido. |
| DOM-12 Fulfillment | `Entrega`, asignación de repartidor, `PosicionRepartidor`, `PagoRepartidor`, hitos de preparación/despacho/entrega | Fulfillment | Orders, Customers, Messaging, Payments, Reporting | **OPEN:** decidir si `Entrega` y tracking pertenecen a Fulfillment y dejar en Orders solo la referencia y el estado comercial derivado. |
| DOM-13 Payments | `Pago` legacy, `Payment`, `PaymentIntent`, `PaymentWebhook`, `Refund`, `Reembolso`, `ReembolsoPedido`, `AplicacionPago` | Payments | Orders, Sales, Customer Accounts, Cash Management, Accounting, Integrations | **OPEN:** dos generaciones de modelo de pago coexisten. Determinar source of truth, lifecycle, allocation, refund y reconciliación por proveedor. |
| DOM-14 Cash Management | `Caja`, `AperturaCaja`, `ArqueoCaja`, `CierreCaja`, `MovimientoCaja` | Cash Management | Payments, Sales, Customer Accounts, Accounting, Reporting | **OPEN:** caja registra movimientos de fondos y sesiones; no es owner del pago ni del hecho de venta. Aclarar imputación de cobros de deuda. |
| DOM-15 Accounting | No se verificó un ledger integral con plan de cuentas, asientos, períodos y balances | Accounting | Sales, Payments, Procurement, Cash Management, Integrations, Reporting | **GAP:** no equiparar reportes o movimientos operativos con contabilidad de doble partida. SPEC autónoma pendiente. |
| DOM-16 Reporting & Analytics | `AnalyticsEvent`, `AnalyticsAggregation`, `AnalyticsDashboard`, Reports y Performance | Reporting & Analytics | Todos los dominios | **OPEN:** reportes y agregaciones existen; definir contratos de métricas, semántica, linaje y acceso. No convertir read models en owners. |
| DOM-17 Workflow & BPM | No se identificó motor BPMN 2.0; flujos y transiciones están en servicios de dominio | Workflow & BPM | Todos los dominios participantes en procesos | **GAP/DECISION:** propuesta de motor no equivale a implementación ni autorización de tablas. Mantener reglas/invariantes transaccionales en los dominios. |
| DOM-18 Process Intelligence | Eventos de pedidos, AnalyticsEvent, auditoría y observabilidad parciales | Process Intelligence | Workflow & BPM, Reporting, Auditoría y dominios | **GAP:** no se verificó envelope de proceso uniforme ni process mining/predicción. Separar Domain Event, Audit Event y Process Event. |
| DOM-19 Integrations | Integraciones Mercado Pago, Stripe, ARCA, OAuth, email y webhooks | Integrations | Payments, Procurement, Accounting, Messaging, Platform Administration | **OPEN:** integraciones existen distribuidas; no se verificó un registro central completo de conexiones, retries, settlement y reconciliación. |
| DOM-20 Platform Administration | Tenants, PlatformAdmin, Business, administración de plataforma y capacidades internas | Platform Administration | Identity, Business & Tenancy, Integrations, Reporting, soporte | **OPEN:** separar operaciones internas SaaS de la administración cotidiana del negocio tenant. Planes, suscripciones, límites y provisioning no verificados integralmente. |

**Importante:** los agregados listados son entidades físicas relevantes observadas en el schema y servicios, no una decisión de que cada tabla sea un agregado DDD ni de que todos sus campos permanezcan en el modelo final.

## 4. Fronteras de ownership que deben preservarse

### 4.1 Pedido → Venta → Pago → Caja → Contabilidad

| Hecho | Dominio owner | No debe confundirse con |
|---|---|---|
| Solicitud/compromiso comercial y su estado | Orders | Venta, pago o movimiento de caja |
| Hecho comercial de venta y sus ítems | Sales | Pedido o liquidación del proveedor |
| Autorización/captura, imputación y devolución de fondos | Payments | Venta o arqueo de caja |
| Entrada/salida física o lógica de fondos y cierre de sesión | Cash Management | Estado del pago o asiento contable |
| Asiento, cuenta, período y saldo contable | Accounting | Reporte operativo o movimiento de caja |

Un flujo coordinado no debe tener un único estado global. Cada dominio mantiene su estado e invariantes y comunica resultados a los demás.

### 4.2 Compra → Recepción → Inventario → Costo

- Procurement es owner de proveedor, orden/documento de compra y relación contractual.
- La recepción documental acredita lo recibido frente a lo pedido.
- Inventory es owner de la existencia física, lotes, ubicaciones y movimientos.
- El costo puede ser dato de valoración de inventario o dato comercial de catálogo; deben definirse fuente y reglas para costo de reposición, costo promedio y precio sugerido.
- **OPEN:** quién confirma recepción física y en qué transacción se crea el movimiento de stock. En el AS-IS, el servicio de compras confirma recepción y crea lote/movimiento, por lo que el límite entre Procurement e Inventory está acoplado.

### 4.3 Customer ≠ User ≠ Membership

- Customer: identidad y relación comercial con un negocio.
- User: principal global que se autentica.
- Membership: pertenencia y autorización de ese principal dentro de un Business.
- Un mismo User podría tener memberships diferentes; la política de V1 puede limitar selección simultánea, pero eso no convierte las entidades en una sola.
- El Customer puede interactuar como invitado o autenticado; no asumir igualdad de IDs ni relación 1:1.

### 4.4 Conversation ≠ Order

Messaging es owner de la conversación y sus mensajes. Orders es owner del pedido. Una asociación Conversation → Order no transfiere el pedido al módulo de mensajería. El carrito vinculado es una referencia al agregado Cart.

## 5. Acoplamientos AS-IS detectados

| ID | Acoplamiento observado | Impacto TO-BE | Tratamiento recomendado |
|---|---|---|---|
| OWN-ASIS-01 | `BusinessContext` adapta Business a `Empresa` legacy; conviven `empresaId` y `businessId` | Riesgo de doble representación del tenant | Mantener adapter temporal, declarar autoridad y plan de transición por fases |
| OWN-ASIS-02 | `Usuario` y `User/Membership` coexisten; cambios de equipo sincronizan estructuras | Doble fuente de identidad/rol/estado | Resolver autoridad de Membership y hacer explícita la sincronización o reemplazo |
| OWN-ASIS-03 | Compras confirma recepción y crea lote/movimiento de stock | Procurement e Inventory comparten transacción/servicio | Definir contrato de recepción y dueño de existencia; no dividir sin preservar atomicidad |
| OWN-ASIS-04 | Messaging integra Cart, Store, Mercado Pago y avisos | Orquestación de canal acoplada a dominios transaccionales | Mantener Messaging como canal/orquestador, no owner de cart/order/payment |
| OWN-ASIS-05 | Orders incluye board, entrega, driver assignment y tracking | Orders y Fulfillment no están delimitados completamente | Separar agregado Delivery/Fulfillment y definir eventos/contratos con Orders |
| OWN-ASIS-06 | `Venta` puede referenciar `Pedido`; pagos legacy y nuevos se relacionan con ventas | Lifecycle y source of truth aún mixtos | Especificar creación de venta, pago, refund y conciliación |
| OWN-ASIS-07 | Cash calcula esperado desde movimientos; cobro de deuda no está integrado en ese flujo | Riesgo de diferencia entre cuentas de clientes y caja | Definir evento de cobro, allocation y movimiento de caja con idempotencia |
| OWN-ASIS-08 | Analytics, audit y eventos de pedidos no conforman todavía un envelope uniforme | Process Intelligence no puede asumir datos homogéneos | Definir contratos de eventos por separado antes de ML/process mining |
| OWN-ASIS-09 | Integraciones están distribuidas por dominios | Reintentos, secretos y reconciliación con responsabilidades fragmentadas | Definir ownership de conexión/proveedor/webhook y dejar la lógica de negocio en cada dominio |

## 6. Invariantes y contratos que cada SPEC debe definir

Para cada agregado owner, la SPEC correspondiente debe establecer:

1. **Identidad:** ID, tenant/business, actor y correlación.
2. **Autoridad:** único dominio que crea y cambia el estado del agregado.
3. **Comandos:** operaciones permitidas, precondiciones y permisos.
4. **Estados:** máquina de estados, transiciones, eventos y terminalidad.
5. **Integridad:** claves, restricciones, relaciones cross-domain y consistencia.
6. **Concurrencia:** optimistic locking, idempotency keys, orden y conflictos.
7. **Efectos:** inventario, dinero, notificaciones y eventos secundarios.
8. **Fallas:** rollback local, outbox/inbox, retry, compensación y reconciliación.
9. **Auditoría:** actor, timestamp, motivo, origen y versión de proceso.
10. **Lecturas:** read models y consultas consumidoras sin ownership compartido.
11. **Seguridad:** tenant scope, roles/capabilities y datos sensibles.
12. **Retención:** borrado lógico, retención legal, anonimización y trazabilidad.

## 7. Decisiones pendientes consolidadas

| ID | Decisión | Dominios afectados | Prioridad |
|---|---|---|---|
| OWN-001 | Owner de Membership y fuente de verdad de rol/estado (dirección aprobada: ADR-001; detalle OPEN) | Identity & Access, Organization, Business & Tenancy | Crítica |
| OWN-002 | Separar recepción documental de confirmación física y movimiento de stock (dirección aprobada: ADR-002, ADR-003; detalle OPEN) | Procurement, Inventory | Crítica |
| OWN-003 | Customer Accounts: dominio propio o subdominio y owner de obligaciones/imputaciones (dirección aprobada: ADR-011; detalle OPEN) | Customers, Sales, Payments, Cash, Accounting | Alta |
| OWN-004 | Assistant Runtime: dominio, subdominio de Messaging o componente de plataforma (dirección aprobada: ADR-014; detalle OPEN) | Messaging, Workflow & BPM, Platform Administration | Media |
| OWN-005 | Owner técnico y retención de Notification y AuditLog (dirección aprobada: ADR-014; detalle OPEN) | Transversal | Alta |
| OWN-006 | Separar Domain Event, Audit Event y Process Event (dirección aprobada: ADR-013, ADR-014; detalle OPEN) | Todos, Reporting, Process Intelligence | Alta |
| OWN-007 | Límite de Order y Fulfillment, incluido Delivery y tracking (dirección aprobada: ADR-008; detalle OPEN) | Orders, Fulfillment | Crítica |
| OWN-008 | Source of truth entre Pago legacy y Payment/PaymentIntent/Refund (dirección aprobada: ADR-007; detalle OPEN) | Payments, Sales, Integrations | Crítica |
| OWN-009 | Momento de nacimiento de Venta y relación con entrega/pedido (dirección aprobada: ADR-009; ver CON-015; detalle OPEN) | Orders, Fulfillment, Sales | Alta |
| OWN-010 | Semántica de reserva de stock y liberación ante expiración/cancelación (dirección aprobada: ADR-005; detalle OPEN) | Inventory, Cart, Orders, Fulfillment | Crítica |
| OWN-011 | Owner del costo de inventario, costo promedio y precio sugerido (dirección aprobada: ADR-004; detalle OPEN) | Catalog, Procurement, Inventory | Alta |
| OWN-012 | Posición de Integrations en la secuencia de especificación de 19 pasos | Integrations y todos los dominios | Media |

## 8. Orden de trabajo recomendado para las SPEC

No se propone reordenar la secuencia del Plan Maestro sin decisión. Para reducir ambigüedades de ownership, las siguientes especificaciones deben cerrar primero sus dependencias:

1. Identity & Access + Business & Tenancy + Organization: User, Business, Membership, role y tenant context.
2. Catalog: identidad de producto, presentación, catálogo base, precio y oferta.
3. Procurement + Inventory: proveedor, compra, recepción, lote, stock, costo y movimientos.
4. Customers + Customer Accounts: identidad comercial, deuda, cuenta, crédito y fidelización.
5. Cart & Checkout + Orders: snapshot, disponibilidad, reserva, confirmación, cancelación y expiración.
6. Fulfillment: preparación, asignación, tracking, prueba de entrega y cierre.
7. Sales + Payments + Cash Management: venta, captura, allocation, refund, cobro, caja y arqueo.
8. Accounting + Integrations: asientos, settlement, conciliación y sistemas externos.
9. Messaging + Workflow & BPM + Process Intelligence: eventos, automatización y análisis con ownership ya definido.

El orden anterior es una recomendación de dependencias para cerrar límites, no una modificación aprobada del roadmap del Plan Maestro.

## 9. Criterios para aprobar ownership

Un agregado solo puede pasar a `APPROVED` si:
- tiene un único owner y un responsable de proceso;
- su invariante y ciclo de vida están definidos;
- las operaciones de escritura de otros dominios están explícitamente prohibidas o mediadas por contrato;
- se conoce su correspondencia con modelos Prisma, servicios, endpoints y tests AS-IS;
- se definieron eventos, consistencia, fallas y reconciliación;
- se registraron impacto en SPEC, ADR, schema y migraciones;
- se aprobó la decisión por el responsable correspondiente.

## 10. Limitaciones de evidencia

- **VERIFIED BY CODE:** schema, módulos y servicios inspeccionados en el commit indicado.
- **PRESENT IN TESTS:** existen pruebas para aislamiento, BusinessContext y flujos de varios dominios; esta auditoría no ejecutó esas suites.
- **NOT VERIFIED:** datos reales de producción, estado de migraciones desplegadas, volumen, comportamiento runtime, contratos externos, cobertura E2E completa y permisos efectivos por endpoint.
- **DECISION REQUIRED:** todos los owners TO-BE y las fronteras que figuran como OPEN.

No se inspeccionó una base productiva ni se hicieron consultas de datos. Este documento no debe citarse como evidencia de estado productivo ni como aprobación de diseño.

## 11. Fuentes principales

- Plan Maestro Wapsell v1.0, catálogo de 20 dominios, flujo conceptual y secuencia de especificación.
- SPEC-COM-001 v0.1: Sales, Payments, Cash Management y Customer Accounts.
- SPEC-CUS-CRM-001 v0.1: Customers y CRM.
- SPEC-MSG-001 v0.1: Messaging y Assistant Runtime.
- SPEC-ORD-001 v0.1: Orders y coordinación con Fulfillment.
- SPEC-CAI-001 v0.2: catálogo maestro, proveedores, compras, recepción, precios e inventario.
- SPEC-TEAM-001 v0.1: colaboradores, equipos y referencia a decisiones AUTH.
- `apps/api/prisma/schema.prisma`.
- `apps/api/src/app.module.ts`.
- `apps/api/src/business-context/business-context.service.ts`.
- Servicios de Purchases, Inventory, Orders, Sales, Payments, Cash Register, Customers y Messaging.
- `apps/api/prisma/migrations/` y pruebas de integración asociadas.

