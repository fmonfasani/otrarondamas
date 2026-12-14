# AS-IS técnico — inventario de implementación por dominios

**Estado:** DRAFT — auditoría estática de código  
**Repositorio:** `fmonfasani/otrarondamas`  
**Rama inspeccionada:** `main`  
**Commit inspeccionado:** `63dc78b56059f6d7dd885cf65a13c6447ebb12f7`  
**Fecha de inspección:** 2026-12-14  
**Alcance:** schema Prisma, módulos NestJS, controllers/services y presencia de tests en el repositorio.

> Este documento describe lo que existe en el código de la rama inspeccionada. No acredita que ese código esté desplegado en producción ni que las rutas hayan sido ejecutadas contra una base de datos real. No se consultó la base productiva ni se ejecutaron tests en esta auditoría remota.

## 1. Resumen ejecutivo

El repositorio contiene una aplicación operativa modular con NestJS y Prisma, una base PostgreSQL declarada en el schema, y un frontend Remix bajo `apps/wapsell-remix`. En el backend se identificaron **140 modelos Prisma** y módulos registrados en `AppModule` para catálogo, ventas, pagos, caja, inventario, compras, pedidos, clientes, membresías, contexto de negocio, mensajería, devoluciones, reportes, auditoría, integraciones ARCA y administración de plataforma, entre otros.

El AS-IS no es un ERP monolítico sin separación: ya hay límites de módulo en código y servicios dedicados. Sin embargo, las fronteras funcionales no coinciden uno a uno con el catálogo de dominios TO-BE. En particular:
- Compras contiene proveedores, órdenes de compra, recepciones, pagos y devoluciones a proveedores.
- Orders contiene coordinación de preparación/entrega y referencias a venta/pago.
- Customers tiene CRUD básico, mientras las cuentas corrientes y deudas son modelos separados.
- Payments tiene modelos de pago de pasarela y convive con el modelo legacy `Pago`.
- Identity & Access combina `Usuario` legacy, `User`, `Membership`, `UserEmpresa`, permisos y roles.

## 2. Evidencia de arquitectura y composición

### 2.1 Backend y módulos

**VERIFIED BY CODE** — `apps/api/src/app.module.ts` (blob `50a0a85cd1af8c68819aa41c8841901b9c739d53`).

El `AppModule` registra explícitamente, entre otros:
- Auth, Business, BusinessContext, Membership y MembershipRevocation.
- Catalog, BaseCatalogProposals, Offers.
- Sales, Payments, MercadoPago, ARCA.
- CashRegister, Inventory, Purchases.
- Store, Orders, Customers, Loyalty, PedidosWapsell.
- Messaging, CustomerNotices, Devoluciones.
- Reports, Auditoria, Audit, Email.
- Tenants, PlatformAdmin, Performance, Observability y Explorer.

La autenticación y autorización se conectan como guards globales, en este orden:
1. `JwtAuthGuard`
2. `PermissionsGuard`
3. `StaffIdentityGuard`

Esto es evidencia de composición del backend; no equivale a demostrar cobertura de permisos para cada endpoint.

### 2.2 Persistencia

**VERIFIED BY CODE** — `apps/api/prisma/schema.prisma` (blob `31d1acd23bf77df73812995bb0ed374894aa2eb2`).

- Provider declarado: PostgreSQL.
- Modelos Prisma: 140.
- Enums Prisma: 42.
- La persistencia combina modelos legacy en español (`Empresa`, `Usuario`, `Cliente`, `Pedido`, `Venta`, `Pago`) con modelos nuevos en inglés (`User`, `Membership`, `Conversation`, `Message`, `Payment`, `PaymentIntent`).

El recuento corresponde al schema de la rama indicada, no a tablas existentes en producción.

## 3. Hallazgos por dominio

### DOM-01 / DOM-02 — Identity & Access / Business & Tenancy

**VERIFIED BY CODE**
- `User`: identidad canónica con email único, nombre, credenciales opcionales, Google ID y `usuarioId` legacy único.
- `Membership`: relación User–Business con rol, estado (`ACTIVE` por defecto), fecha de alta/baja y asignación de roles.
- `Usuario`: identidad legacy vinculada a una `Empresa`, con rol y permisos históricos.
- `UserEmpresa`: relación adicional entre usuario legacy y empresa.
- `BusinessContextService` resuelve el User desde `AuthenticatedUser.id` (Usuario legacy), consulta sus Memberships activas y exige exactamente una. Cero Membership activa produce denegación; más de una produce conflicto y requiere selector explícito.
- Para clientes, el contexto se deriva del registro `Cliente`; para anónimos, del slug público de `Empresa`.
- El servicio valida la equivalencia Business → Empresa antes de adaptar el contexto a servicios legacy `forCompany(empresaId)`.

**Interpretación AS-IS:** la transición a identidad y tenancy canónicas está parcialmente materializada, con coexistencia explícita de identidades/modelos y un adaptador hacia el modelo legacy. No es correcto describir el repositorio como si toda la aplicación ya usara únicamente `businessId`.

**Evidencia:** `business-context.service.ts` (blob `5d504e454eb8da90fdb0b0a379149e3e72a379f8`), `membership.service.ts` (blob `945cbc6b209dfea955cb74b2d233feb500e5a784`), `schema.prisma`.

### DOM-03 — Organization

**VERIFIED BY CODE**
- `Membership` guarda rol, estado, asignación de roles y pertenencia al Business.
- `team-management.service.ts` administra miembros, cambios de rol y baja, y sincroniza datos con `Usuario`/`UserEmpresa` legacy cuando existe vínculo.
- Mensajería usa Membership para participantes y asignación de conversaciones.
- Entregas y pedidos todavía referencian `Usuario` en varias relaciones operativas.

**Límite observado:** no se identificó en este corte un subsistema general de RR. HH. (liquidación, licencias, horarios o nómina). La evidencia respalda administración de equipo/membresías, no un ERP de recursos humanos completo.

### DOM-04 — Catalog

**VERIFIED BY CODE**
- `Producto` está asociado a Business y contiene código interno/barra, marca, unidad base, costo, costo promedio, precios minorista/mayorista, precio sugerido, publicación, destacado, stock mínimo, vencimiento y clasificación.
- Existen `CatalogoBase` y `CatalogoBaseItem` globales, sin precio ni costo; `Producto.catalogoBaseItemId` y `catalogoBaseVersion` registran el origen/versionado de adopción.
- `Presentacion`, `Oferta`, `OfertaProducto`, importación, fotos y propuestas del catálogo base amplían el dominio.
- `CatalogController` expone operaciones de productos, publicación, precio sugerido y fotos; hay controllers específicos para catálogo base, estructura, precios, presentaciones e importación.

**Límite observado:** `Producto` es el producto comercial del negocio; el catálogo base es una referencia global. No deben fusionarse como si fueran una sola tabla/autoridad.

### DOM-05 — Inventory

**VERIFIED BY CODE**
- Modelos `Lote`, `MovimientoStock`, `Ubicacion` y relaciones con `Producto`, `RecepcionCompra`.
- `MovimientoStock` registra tipo, cantidad, costo unitario, motivo, referencia, usuario, recepción y marca de lote vencido.
- `Lote` mantiene número, vencimiento, cantidad y ubicación.
- `InventoryController` expone stock, lotes, movimientos, ajustes, carga inicial, conteos y alertas.
- El comentario del controller indica que la recepción de compras se realiza en el módulo Purchases y no mediante un endpoint de recepción separado de Inventory.

**Límite observado:** inventario tiene su módulo propio, pero el evento/proceso de recepción es ejecutado desde Purchases y produce registros de stock.

### DOM-06 — Procurement

**VERIFIED BY CODE**
- Modelos: `Proveedor`, `ProductoProveedor`, `Compra`, `CompraItem`, `RecepcionCompra`, `PagoProveedor`, `DevolucionProveedor` y sus ítems.
- `PurchasesController` expone consulta/alta/edición de proveedores, consulta/alta/emisión de compras, recepción, pagos y devoluciones.
- `PurchasesService` confirma que una compra nace en `BORRADOR`, no reserva ni modifica stock al crearse y que la recepción confirmada genera `Lote` y `MovimientoStock`.
- El servicio registra el último costo del proveedor por producto y actualiza costo de producto mediante lógica de costos.
- Hay validación de CUIT de proveedor.

**Conclusión:** la cobertura de Compras es mayor que el alcance histórico RF-12 Phase 1 comentado en algunos encabezados; el código actual del controller ya incluye pagos y devoluciones. Los comentarios de alcance antiguos no deben usarse como descripción completa del código vigente.

### DOM-07 — Messaging

**VERIFIED BY CODE**
- Modelos `Conversation`, `ConversationParticipant`, `ConversationAssociation`, `Message`, `Attachment`, estados de lectura, preferencias, reacciones, estrellas, encuestas, mensajes programados y notificaciones relacionadas.
- `MessagingController` ofrece conversaciones, mensajes, adjuntos, contactos, búsqueda, quick replies, asociaciones con entidades y carrito asociado.
- `MessagingModule` importa BusinessContext, MembershipRevocation, Store, Cart, Email, CustomerNotices y MercadoPago.
- La asignación de conversación referencia Membership; el participante y el autor pueden ser Customer o Membership.
- El módulo publica eventos realtime mediante gateway; el código documenta que la publicación es best-effort y que HTTP queda como vía de recuperación.

**Límite observado:** Assistant Runtime no aparece como módulo independiente en `AppModule`; el controller y módulo inspeccionados no bastan para acreditar un runtime autónomo de agentes con herramientas y políticas de autonomía.

### DOM-08 — Customers

**VERIFIED BY CODE**
- `CustomersController`: `GET /`, `GET /:id`, `POST /`, `PATCH /:id`.
- `CustomersService` implementa CRUD y nivel de fidelización calculado por compras confirmadas.
- `Cliente` contiene datos de contacto/fiscales, límite de crédito, estado, credenciales de acceso y relaciones con carrito, checkout, conversaciones, pedidos, cuenta corriente, deudas, ventas y devoluciones.

**Límite observado:** el servicio documenta explícitamente que no toca `CuentaCorriente`/`Deuda`; son responsabilidades separadas. No se verificó un CRM completo con pipeline comercial, oportunidades, tareas y actividades.

### DOM-09 — Cart & Checkout

**VERIFIED BY CODE**
- Modelos `Cart`, `CartItem`, `CheckoutPedido`.
- El carrito es por cliente y Business; unicidad `customerId + businessId`.
- Los ítems incluyen producto, presentación, factor y cantidad.
- `MessagingModule` integra `CartModule`; el comentario del módulo dice que los ítems persistentes son la fuente autoritativa y que los precios se revalidan antes de confirmar.
- Hay rutas frontend de carrito y checkout en `apps/wapsell-remix/app/routes`.

**Límite observado:** no se ha verificado en este corte la semántica completa de expiración de carrito, reserva de stock, idempotencia del checkout y compensaciones de fallas entre dominios.

### DOM-10 / DOM-12 — Orders / Fulfillment

**VERIFIED BY CODE**
- `Pedido` y `PedidoItem` mantienen cliente, empresa, estado, canal, total, dirección/indicaciones, geolocalización, hitos de aceptación/preparación/salida/entrega, repartidor y código de entrega.
- `Entrega` es un modelo separado 1:1 con Pedido, preparador, repartidor, resultado, medio de cobro y fecha de entrega.
- `OrdersController` expone listado, tablero, entregas, repartidores, asignación, pausa, detalle, cambios de estado, solicitudes de modificación, rechazo y cancelación.
- Existen `DeliveriesService`, `OrderEventsService`, servicio de vencimientos y retención de posiciones.
- El modelo `Venta` tiene `pedidoId` opcional y unicidad por empresa/pedido; esto vincula la venta con el pedido origen sin fusionar ambos agregados.

**Límite observado:** Orders concentra operaciones de pedido y parte de la coordinación logística. `Entrega` separada y posiciones de repartidor indican una frontera logística parcial, no un bounded context completamente autónomo demostrado.

### DOM-11 — Sales

**VERIFIED BY CODE**
- Modelos `Venta` y `VentaItem`; venta confirmada por defecto, canal, total, descuento, cliente, usuario, pedido origen, costo de envío e idempotency key.
- Controller/service de Sales registrados en AppModule.
- El servicio de ventas es un módulo distinto de Orders y Payments.
- `Venta` tiene relaciones con `Pago`, `Payment`, `Deuda`, devoluciones y auditoría.

**Límite observado:** las relaciones actuales conectan ciclos de vida distintos; no autorizan a asumir que pedido, venta y pago son una misma transacción o agregado.

### DOM-13 — Payments

**VERIFIED BY CODE**
- Conviven `Pago` (legacy, vinculado a venta/pedido/deuda y empresa) y `Payment`, `PaymentIntent`, `PaymentWebhook`, `Refund` (flujo de proveedores externos).
- `PaymentController` expone intents, confirmación, consulta, reembolso, webhooks Stripe/Mercado Pago, analíticas, retry y cancelación.
- Hay providers de Mercado Pago y Stripe y módulo Mercado Pago separado.
- El modelo `Payment` referencia `Venta`, proveedor, providerPaymentId, estado y método.
- Hay idempotencia declarada en pagos legacy y claves únicas de proveedor.

**Conflicto técnico relevante:** hay dos modelos/caminos de pago en el schema. Debe documentarse cuál es fuente de verdad por tipo de operación y cómo se concilian, sin inferir que uno reemplazó completamente al otro.

### DOM-14 — Cash Management

**VERIFIED BY CODE**
- Modelos `Caja`, `AperturaCaja`, `ArqueoCaja`, `CierreCaja`, `MovimientoCaja`.
- Controller: estado, apertura, movimientos, candidatos de turno, arqueo, autorización de arqueo y cierre.
- Servicio calcula efectivo esperado desde movimientos de caja; la implementación comentada deja el cobro de deuda en cero porque no existe módulo de cobranza de deuda en ese flujo.
- La diferencia de arqueo que excede un umbral de referencia requiere autorización explícita; el comentario aclara que el umbral no es una decisión final confirmada.

**Límite observado:** Caja mantiene sus movimientos y arqueos; no se debe tratar como owner del estado de pago de la pasarela.

### DOM-15 — Accounting

**NOT VERIFIED**
- En este corte no se identificó un módulo contable integral (libro diario, plan de cuentas, asientos, períodos, balance, mayor y cierres contables) en la composición revisada.
- Hay datos y movimientos que podrían alimentar contabilidad: ventas, pagos, caja, compras, pagos a proveedores, costos e impuestos.
- No afirmar que existe contabilidad completa solo por existir `AuditLog`, reportes o movimientos de caja.

### DOM-16 — Reporting & Analytics

**VERIFIED BY CODE (parcial)**
- `ReportsModule`, `AnalyticsEvent`, `AnalyticsAggregation`, `AnalyticsDashboard` y `PerformanceModule` aparecen en el repositorio/schema.
- Hay endpoints de analítica de pagos y páginas de reportes en frontend.
- La existencia de modelos y módulos no demuestra cobertura de todos los KPIs ni calidad semántica de métricas.

### DOM-17 — Workflow & BPM

**NOT VERIFIED**
- No se identificó un motor BPMN 2.0 ni un módulo de workflow general registrado en `AppModule`.
- Existen workflows de negocio implementados como lógica de aplicación y estados específicos: pedidos, compras, membresías, caja, autorizaciones y mensajería programada.
- No confundir máquinas de estado específicas con un motor BPMN configurable y versionado.

### DOM-18 — Process Intelligence

**NOT VERIFIED (como capacidad integral)**
- Hay `AnalyticsEvent`, auditoría, eventos de pedidos y métricas de performance.
- No se verificó un modelo unificado de eventos de proceso con processInstanceId, processDefinitionVersion, estado anterior/posterior, actor, correlación y resultado para todos los dominios.
- Tampoco se verificó minería de procesos, análisis de variantes o predicción operativa ya implementados.

### DOM-19 — Integrations

**VERIFIED BY CODE (parcial)**
- Integraciones identificadas: Mercado Pago, Stripe, ARCA, Google OAuth y servicios de notificación/email.
- Webhooks de pago y clientes ARCA están presentes.
- No se encontró en el corte una capa única de administración de conexiones, credenciales, catálogo de conectores, reintentos y reconciliación que cubra todas las integraciones.

### DOM-20 — Platform Administration

**VERIFIED BY CODE (parcial)**
- `TenantsModule`, `PlatformAdminModule`, `BusinessModule`, `NegocioModule` y modelos relacionados con Empresa.
- `Empresa` tiene slug, CUIT y campos de validación fiscal; incluye marca `interno` para el negocio interno Wapsell.
- El alcance exacto de planes, suscripciones, facturación SaaS, límites y provisioning no se verificó en esta auditoría.

## 4. Riesgos y discrepancias AS-IS ↔ TO-BE

| ID | Hallazgo | Evidencia | Riesgo / consecuencia |
|---|---|---|---|
| ASIS-001 | Identidad legacy y canónica coexisten | User, Usuario, Membership, UserEmpresa; BusinessContext adapter | Doble representación y sincronización de roles/identidad |
| ASIS-002 | Transición de tenancy por fases | Migración T-12 fase 2 agrega businessId espejo a 77 tablas; schema conserva mapeos y campos legacy | No se puede asumir migración completa a businessId |
| ASIS-003 | Compras incluye proveedores, pagos y devoluciones | PurchasesController/Service y modelos Prisma | El dominio Procurement es más amplio que compras de mercadería |
| ASIS-004 | Recepción compra genera inventario | PurchasesService; RecepcionCompra y MovimientoStock | Contrato Procurement–Inventory debe modelar atomicidad/idempotencia |
| ASIS-005 | Dos caminos/modelos de pago | Pago vs Payment/PaymentIntent/PaymentWebhook/Refund | Conciliación y fuente de verdad por flujo |
| ASIS-006 | Customer y Customer Account separados | CustomersService no toca CuentaCorriente/Deuda | Ownership y saldos requieren SPEC separada |
| ASIS-007 | Pedido y venta separados pero vinculados | Pedido, Venta.pedidoId, Pedido.Venta | Evitar doble conteo y reglas ambiguas de reconocimiento |
| ASIS-008 | Entrega parcialmente separada de Pedido | Entrega 1:1 + campos logísticos en Pedido | Frontera Orders/Fulfillment incompleta |
| ASIS-009 | Caja calcula desde movimientos y aún no integra cobro de deuda | CashRegisterService comentario explícito | Cierre/arqueo no refleja cobranzas de deuda en este flujo |
| ASIS-010 | BPM y Process Intelligence no verificados | AppModule y schema inspeccionados | El TO-BE no debe presentarse como funcionalidad existente |

## 5. Evidencia de pruebas

**PRESENT IN TESTS** — el árbol de `main` contiene, entre otros:
- Auth: `auth.controller.spec.ts`, `auth.customer.service.spec.ts`, guards de autorización/permisos y MFA.
- Customers: `customers.service.spec.ts`.
- Inventory: `inventory.service.spec.ts`.
- Orders: `orders.service.spec.ts`, `order-states.spec.ts`, tests de entregas y ratings.
- Payments: tests de Mercado Pago, providers, webhooks y módulos.
- Messaging: `messaging.service.spec.ts`, controllers, gateway y serialización.
- Frontend: tests de rutas de caja, clientes, inventario, mensajes, pedidos, compras, pagos, ventas y tenant.

**No ejecutados en esta auditoría:** no se reportan como PASS. La presencia de un archivo de test solo prueba que existe un test source.

## 6. Exclusiones y límites de la auditoría

No se hizo:
- conexión a PostgreSQL productivo ni staging;
- lectura de datos de clientes/negocios;
- ejecución de Jest, Vitest, Playwright, lint, typecheck o build;
- verificación de endpoints contra un servidor en ejecución;
- revisión completa de todos los 140 modelos y todos los métodos de los servicios;
- verificación de despliegue/versión de imagen en VPS;
- revisión de contratos externos reales ni credenciales/configuración secreta.

Por lo tanto, los estados `VERIFIED BY CODE` se refieren exclusivamente al contenido del commit indicado.

## 7. Próxima auditoría recomendada

1. Completar inventario de entidades Prisma con claves, relaciones, índices, tenant scope y constraints por dominio.
2. Auditar CompanyScopedPrisma/tenant isolation y guards de permisos por endpoint.
3. Contrastar los procesos de compra → recepción → stock → costo y pedido → pago → venta → caja con tests de integración.
4. Resolver los dos modelos de pago y el ownership de CuentaCorriente/Deuda.
5. Revisar el estado de migraciones T-12 contra la tabla real de migraciones en un entorno autorizado.
6. Registrar trazabilidad SPEC → requisito → endpoint/service → entidad → test → evidencia de despliegue.

## 8. Archivos fuente inspeccionados

| Archivo | Evidencia |
|---|---|
| `apps/api/src/app.module.ts` | Registro de módulos y guards globales |
| `apps/api/prisma/schema.prisma` | Modelos, enums, relaciones y provider |
| `apps/api/src/business-context/business-context.service.ts` | Resolución de BusinessContext y adaptación legacy |
| `apps/api/src/membership/membership.service.ts` | Resolución User/Membership |
| `apps/api/src/customers/customers.controller.ts` / `customers.service.ts` | CRUD de clientes y fidelización |
| `apps/api/src/catalog/catalog.controller.ts` | Endpoints de catálogo/productos |
| `apps/api/src/inventory/inventory.controller.ts` / `inventory.service.ts` | Stock, ajustes, conteos y alertas |
| `apps/api/src/purchases/purchases.controller.ts` / `purchases.service.ts` | Proveedores, compras, recepciones, pagos y devoluciones |
| `apps/api/src/orders/orders.controller.ts` / `orders.service.ts` | Pedido y coordinación de entrega |
| `apps/api/src/sales/sales.controller.ts` / `sales.service.ts` | Ventas |
| `apps/api/src/payments/payment.controller.ts` / `payment.service.ts` | Pagos de proveedores externos |
| `apps/api/src/cash-register/cash-register.controller.ts` / `cash-register.service.ts` | Caja y arqueos |
| `apps/api/src/messaging/messaging.controller.ts` / `messaging.module.ts` | Conversaciones, mensajería e integración con carrito |
| `apps/api/prisma/migrations/20261213030000_business_id_fase_2_columna_doble/migration.sql` | Expansión dual de businessId/empresaId |
| `apps/api/prisma/migrations/20261213070000_business_id_fase_3_compras/migration.sql` | Migración del dominio Compras a businessId |
