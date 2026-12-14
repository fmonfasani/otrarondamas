# Matriz inicial de dependencias entre dominios

**Estado:** DRAFT — dependencias inferidas de los flujos documentados; validar en diseño de contratos.  
**Fuentes:** Plan Maestro v1.0 §6.1 y §11; SPEC-ORD-001; SPEC-COM-001; SPEC-MSG-001; SPEC-CAI-001.

## 1. Tipos de relación

| Tipo | Significado |
|---|---|
| Requiere | Necesita una capacidad/dato del dominio para completar su propio caso de uso |
| Consume evento | Reacciona a un hecho publicado por el dominio owner |
| Orquesta | Coordina un proceso que involucra varios dominios, sin apropiarse de sus datos |
| Provee contexto | Expone datos de referencia o lectura; no transfiere ownership |

La matriz es lógica y no prescribe comunicación síncrona, asíncrona ni infraestructura concreta.

## 2. Dependencias principales

| Dominio consumidor | Dominio proveedor | Dependencia | Motivo / límite |
|---|---|---|---|
| Organization | Identity & Access | Requiere | Identidad de usuarios y autorización para gestionar colaboradores; Membership debe resolverse como conflicto abierto |
| Todos los dominios tenant-scoped | Business & Tenancy | Requiere | Contexto de empresa/negocio y aislamiento de datos |
| Catalog | Business & Tenancy | Requiere | Publicación de catálogo por negocio, separado del catálogo maestro global |
| Inventory | Catalog | Provee contexto | Referencia de producto/presentación; Inventory conserva la existencia física |
| Procurement | Catalog | Requiere | Vincula líneas compradas con productos/presentaciones normalizadas |
| Procurement | Integrations | Consume evento / requiere | Importación de catálogos, documentos y datos de proveedores, según conectores autorizados |
| Inventory | Procurement | Consume evento | Registra recepción confirmada; una orden de compra no equivale a stock recibido |
| Cart & Checkout | Catalog | Requiere | Consulta productos, precios y disponibilidad comercial |
| Cart & Checkout | Customers | Provee contexto | Identidad comercial del comprador cuando corresponde |
| Cart & Checkout | Inventory | Requiere | Consulta/reserva de disponibilidad conforme a reglas de stock |
| Orders | Cart & Checkout | Requiere | Convierte una intención validada en pedido; preservar snapshots aceptados |
| Orders | Customers | Provee contexto | Referencia de cliente, sin apropiarse de su perfil |
| Orders | Inventory | Requiere | Disponibilidad/reserva; Inventory gobierna stock |
| Orders | Payments | Consume evento / coordina | Consulta o recibe estado de pago; Orders no declara pagos |
| Fulfillment | Orders | Requiere | Instrucciones e ítems del pedido confirmado |
| Fulfillment | Inventory | Coordina | Picking, reserva/consumo y movimientos según política definida |
| Sales | Orders | Requiere | Referencia al pedido origen cuando existe; Sales conserva el hecho de venta |
| Sales | Payments | Consume evento / coordina | Estado y asignaciones de pago no son propiedad de Sales |
| Payments | Integrations | Requiere | Pasarelas, bancos y notificaciones externas |
| Cash Management | Payments | Consume evento | Registra impactos monetarios/liquidaciones según reglas; no cambia el estado del pago |
| Cash Management | Sales | Provee referencia | Movimiento de caja puede referenciar venta, sin decidir su existencia |
| Billing | Sales | Consume evento | Emite el comprobante fiscal (o el documento previo no fiscal) del hecho de venta; Sales no emite comprobantes fiscales (ADR-015) |
| Billing | Customers | Provee contexto | Datos fiscales del receptor (tipo y número de documento, condición frente al IVA) |
| Billing | Catalog | Provee contexto | Categoría impositiva / alícuota de IVA de cada producto |
| Billing | Integrations | Requiere | Adaptador ARCA (WSAA + WSFEv1) para obtener CAE; Billing conserva el comprobante y su estado |
| Billing | Business & Tenancy | Requiere | Contexto de negocio emisor; la configuración fiscal del emisor es de Billing |
| Accounting | Billing | Consume evento | Registra el comprobante autorizado en el plan de cuentas único del negocio (ADR-015) |
| Accounting | Sales / Payments / Cash Management / Procurement | Consume eventos/lecturas | Registra hechos contables derivados; no reemplaza los subledgers operativos |
| Messaging | Customers | Provee contexto | Vincula conversación con cliente; Messaging conserva mensajes y conversación |
| Messaging | Orders | Provee contexto | Referencia pedido en la conversación; no administra su ciclo de vida |
| Messaging | Assistant Runtime (por definir) | Orquesta / requiere | Ejecución del asistente separada del almacenamiento de mensajes |
| Reporting & Analytics | Dominios operativos | Consume lecturas/eventos | KPIs y reportes derivados con definiciones gobernadas |
| Process Intelligence | Workflow & BPM y dominios operativos | Consume eventos | Analiza instancias, transiciones, tiempos y resultados; no gobierna transacciones |
| Platform Administration | Business & Tenancy / Identity & Access | Requiere | Administración SaaS, planes y políticas. El ciclo de vida del Business es de Business & Tenancy; Platform actúa por comando (CON-016) |

## 3. Flujo comercial de referencia

El Plan Maestro representa el flujo conceptual:

Customers → Messaging → Cart & Checkout → Orders

Orders se relaciona con Payments, Inventory y Fulfillment. Fulfillment se relaciona con Sales; Sales con Billing (ADR-015, agregado al flujo del Plan); Payments con Cash Management; Billing, Sales y Cash Management alimentan Accounting; Accounting alimenta Reporting & Analytics.

La secuencia es un mapa de colaboración, no una transacción distribuida única. Cada dominio debe confirmar su propio hecho de negocio y publicar evidencia confiable para los participantes.

## 4. Principios para evitar acoplamiento

1. El consumidor no escribe directamente en las tablas del proveedor.
2. El proveedor es responsable de validar comandos y mantener invariantes de su agregado.
3. Las referencias externas deben incluir el contexto tenant/business requerido y validarse en cada frontera.
4. Los eventos deben ser idempotentes, versionados y correlacionables.
5. Los procesos de varios dominios deben definir estados intermedios, timeout, reintentos y compensaciones.
6. Los datos de lectura replicados deben declarar fuente, frescura y política de reconciliación.
7. La integración con sistemas externos pertenece a Integrations o al adaptador correspondiente; no se distribuye lógica de proveedor por todos los dominios.

## 5. Dependencias críticas para ordenar el trabajo

- Identity & Access + Business & Tenancy: prerrequisito transversal de seguridad y aislamiento.
- Organization: depende de identidad y tenancy, sujeto a resolver Membership.
- Catalog, Inventory y Procurement: deben especificarse coordinadamente para evitar confundir producto, oferta, compra, recepción y existencia.
- Cart & Checkout, Orders, Payments, Sales y Cash Management: requieren modelado end-to-end de estados e invariantes.
- Integrations: debe definirse temprano como capacidad habilitante para proveedores, pagos y canales; su ubicación formal en el roadmap está abierta.
- Workflow & BPM y Process Intelligence: se especifican sobre procesos y eventos ya definidos; no deben introducir cambios de persistencia hasta contar con aprobación específica.

## 6. Pendientes

| ID | Pendiente | Estado |
|---|---|---|
| DEP-001 | Confirmar la posición de Integrations en la secuencia del Plan Maestro | OPEN |
| DEP-002 | Resolver Membership ownership | OPEN |
| DEP-003 | Definir contrato de disponibilidad/reserva entre Cart, Orders e Inventory | OPEN |
| DEP-004 | Definir cuándo se reconoce Sales respecto de Orders, Payments y Fulfillment | OPEN |
| DEP-005 | Definir el alcance de Accounting y sus fuentes de hechos | OPEN |
| DEP-006 | Definir arquitectura de eventos y garantías de entrega sin autorizar todavía su implementación | OPEN |
