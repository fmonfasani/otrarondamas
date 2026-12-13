# Wapsell — Capability & Module Catalog

**ID:** WPS-ARCH-CAPABILITY-CATALOG-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER / DOMAIN REVIEW REQUIRED

## 1. Propósito

Catalogar capacidades horizontales y dominios verticales para identificar ownership, evitar duplicación y revelar dependencias. Este catálogo es conceptual y no reemplaza el inventario AS-IS de módulos NestJS ni autoriza crear módulos nuevos.

## 2. Capacidades horizontales (cross-cutting)

| Capacidad | Responsabilidad | Consumidores principales |
|---|---|---|
| Identity | autenticación, principal y sesión | todos los dominios y canales |
| Tenancy / Context | tenant, Business y contexto de ejecución | todo acceso a datos de negocio |
| Authorization | membership, roles, permisos y políticas | API, UI y jobs |
| Audit | registro de acciones críticas y cambios | dominios y administración |
| Event Platform | publicación, consumo, outbox y deduplicación | dominios integrados |
| Process Platform | definición, versión, instancia y coordinación BPMN | procesos end-to-end |
| Integration Platform | conectores, webhooks y credenciales externas | pagos, fiscal, mensajería y otros |
| Notification | email, push, SMS y preferencias | procesos y dominios |
| File Management | almacenamiento, metadatos, ownership y acceso | productos, clientes, legajos y documentos |
| Configuration | políticas y parámetros por tenant | todos los dominios |
| Observability | logs, métricas, trazas y alertas | runtime y procesos |

Regla: cada capacidad tiene un contrato y una implementación propietaria. Los dominios la consumen; no crean clones locales.

## 3. Dominios verticales (business capabilities)

| Dominio | Entidades/objetos candidatos | Dependencias típicas |
|---|---|---|
| Catalog | Product, Category, Variant, Unit | Suppliers, Inventory, Commerce |
| Commerce | Store, BusinessProduct, Cart, Checkout | Catalog, Customer, Orders |
| Orders & Fulfillment | Order, OrderItem, Shipment, Delivery | Commerce, Inventory, Payments, Customer |
| Inventory | Stock, Reservation, Lot, Location, StockMovement | Catalog, Procurement, Sales, Orders |
| Procurement | Purchase, PurchaseItem, Reception, Return | Suppliers, Catalog, Inventory, Payables |
| Suppliers | Supplier, SupplierTerms | Procurement, Payables |
| Sales | Sale, SaleItem | Orders, Payments, Cash, Receivables |
| Payments | Pago, external payment attempt, Refund | Sales, Orders, Cash, Receivables, Integration |
| Cash & Treasury | CashRegister, CashMovement, CashCount | Sales, Payments, Receivables, Payables |
| Accounts Receivable | Debt, PaymentApplication, Collection | Sales, Payments |
| Accounts Payable | SupplierObligation, SupplierPayment, CreditNote | Procurement, Suppliers, Cash |
| CRM | Customer, Contact, Segment | Commerce, Orders, Sales, Messaging |
| Workforce | Employee, Membership, Assignment, OperationalProfile | Identity, Authorization, Process |
| Reporting | ReadModel, KPI, Report | all domains via controlled projections |

Los nombres de entidades son conceptuales. Deben reconciliarse con `schema.prisma` antes de proponer cambios de persistencia. No confundir los conceptos Pago, Payment, movimiento de caja y aplicación de pago: tienen responsabilidades y ciclos de vida distintos.

## 4. Capacidades compartidas vs. dominios

- Identidad identifica al actor; Authorization decide qué puede hacer.
- Tenancy resuelve el contexto; cada dominio sigue siendo responsable de filtrar y proteger sus datos.
- Audit registra evidencia; no reemplaza logs técnicos ni eventos de dominio.
- Event Platform transporta eventos; no decide reglas de negocio.
- Process Platform coordina procesos; no reemplaza los servicios de dominio.
- Integration Platform traduce protocolos externos; el dominio conserva la semántica del negocio.
- Observability mide el comportamiento técnico y operacional; Reporting presenta indicadores de negocio.

## 5. Relaciones de dominio que requieren contratos

| Relación | Dirección de ownership recomendada | Control clave |
|---|---|---|
| Procurement → Inventory | Procurement registra recepción; Inventory aplica movimientos | atomicidad y concurrencia |
| Orders → Inventory | Orders solicita reserva/liberación; Inventory gobierna stock | reserva vs. stock físico |
| Sales → Payments | Sales solicita/correlaciona cobro; Payments registra identidad económica | idempotencia y conciliación |
| Payments → Cash | solo efectos que correspondan producen movimiento de caja | no duplicar movimientos |
| Sales → Receivables | ventas a crédito generan deuda según regla aprobada | aplicación explícita |
| Procurement → Payables | recepción/condiciones determinan obligación según política aprobada | evitar doble contabilización |
| Domains → Audit | emiten acciones de negocio relevantes | actor, tenant y correlación |
| Domains → Process Platform | publican hitos/estados de proceso | consistencia evento-proceso |

Estas relaciones son propuestas de ownership y deben validarse contra decisiones aprobadas y contratos existentes.

## 6. Ficha mínima por dominio

Cada carpeta de dominio debe documentar solo:
1. responsabilidad y límites;
2. owner y actores;
3. entidades propietarias;
4. casos de uso y procesos;
5. reglas e invariantes;
6. contratos de entrada/salida;
7. eventos publicados/consumidos;
8. permisos y controles de tenancy;
9. UI/canales que lo consumen;
10. pruebas, métricas y runbooks aplicables.

Los contratos transversales se referencian, no se copian.

## 7. Regla para nuevas capacidades

Antes de crear un módulo o servicio:
- buscar capacidad existente y dueño;
- demostrar que no es responsabilidad de otro dominio;
- definir contrato y dependencias;
- justificar persistencia propia;
- identificar pruebas de aislamiento, integridad y concurrencia;
- obtener decisión si cambia arquitectura o alcance aprobado.
