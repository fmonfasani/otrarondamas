# Matriz inicial de ownership de datos

**Estado:** DRAFT — ownership candidato derivado de las SPEC; requiere decisión y validación AS-IS.  
**Advertencia:** esta matriz no describe el schema Prisma actual, no autoriza migraciones y no convierte propuestas de SPEC en decisiones aprobadas.

## 1. Reglas

- Cada entidad transaccional tiene un único dominio owner.
- Los dominios consumidores mantienen referencias, snapshots o read models según necesidad; no se convierten en co-owners.
- Los nombres son conceptuales y deben reconciliarse con el modelo físico existente.
- El ownership del dato no implica que el dominio sea el único que puede consultarlo; define quién puede cambiarlo y garantizar sus invariantes.
- Auditoría, tenancy, seguridad y observabilidad requieren políticas transversales explícitas.

## 2. Matriz de entidades candidatas

| Entidad / agregado conceptual | Owner candidato | Consumidores principales | Evidencia documental | Estado |
|---|---|---|---|---|
| User, Session | Identity & Access | Organization, Platform Administration, todos los dominios con actor autenticado | SPEC-MSG §15 y decisiones AUTH referenciadas por TEAM | Propuesto |
| Business, BusinessProfile | Business & Tenancy | Todos los dominios tenant-scoped | SPEC-MSG §15; Plan Maestro §6 | Propuesto |
| Membership, Role, Permission | Identity & Access (ADR-001); Role→Permission fijo (AUTH-04) | Todos los dominios con autorización | SPEC-MSG §15 y SPEC-TEAM; ADR-001; SPEC-IAM-001 | Dirección aprobada (ADR-001); CON-002 pendiente de cierre formal |
| Team, Assignment operativa | Organization o Messaging según significado | Messaging, Fulfillment, administración | SPEC-MSG separa Inbox/Assignment; SPEC-TEAM cubre equipos | Requiere separar equipo organizativo de asignación de conversación |
| Customer, CustomerIdentity | Customers | Messaging, Cart, Orders, Sales, Customer Accounts | SPEC-CUS; SPEC-MSG §15 | Propuesto |
| MasterProduct, ProductIdentifier, ProductPresentation | Catalog (catálogo maestro) | Procurement, Inventory, Cart, Orders, Sales | SPEC-CAI §13 | Propuesto |
| BusinessProduct, BusinessProductPrice | Catalog (catálogo del negocio) | Cart, Orders, Sales, Reporting | SPEC-CAI §13 | Propuesto |
| Supplier, SupplierCatalog, SupplierCatalogItem, SupplierProductMapping | Procurement | Catalog, Inventory, Accounting, Integrations | SPEC-CAI §12–14 | Propuesto |
| Purchase, PurchaseItem, PurchaseDocument | Procurement | Inventory, Accounting, Reporting | SPEC-CAI §12–14 | Propuesto |
| GoodsReceipt, GoodsReceiptItem | Receiving (ADR-002); el movimiento de stock resultante es de Inventory (ADR-003) | Inventory, Procurement, Accounting | SPEC-CAI §12; ADR-002 | Dirección aprobada; Receiving no tiene SPEC de dominio propia (CON-019) |
| Stock, StockMovement, Lot, StockReservation | Inventory | Catalog, Cart, Orders, Fulfillment, Procurement, Reporting | SPEC-CAI §12–14; SPEC-ORD §2 | Propuesto |
| Cart, CartItem | Cart & Checkout | Orders, Customers, Catalog, Inventory | SPEC-MSG §15 y Plan Maestro §6 | Propuesto |
| Order, OrderItem, OrderStatusHistory | Orders | Cart, Payments, Inventory, Fulfillment, Sales, Messaging | SPEC-ORD §2 y §10; SPEC-COM §14 | Propuesto |
| Fulfillment, FulfillmentEvent, Delivery | Fulfillment | Orders, Customers, Messaging, Reporting | SPEC-COM §14; SPEC-ORD §5 | Propuesto |
| Sale, SaleItem, SaleAdjustment, Return | Sales (sin comprobantes fiscales: ADR-015) | Payments, Cash Management, Inventory, Accounting, Reporting | SPEC-COM §14–15 | Propuesto |
| Payment, PaymentAllocation, Refund, ProviderTransaction | Payments | Sales, Customer Accounts, Cash Management, Accounting | SPEC-COM §14–15 | Propuesto |
| CustomerAccount, Receivable, ReceivableAllocation | Accounts Receivable / Customer Accounts (ADR-011) | Customers, Sales, Payments, Accounting | SPEC-COM §14–15; ADR-011 | Dirección aprobada; sin SPEC de dominio propia (CON-019) |
| CashRegister, CashSession, CashAccount, CashMovement, CashCount, CashClosing | Cash Management | Payments, Sales, Accounting, Reporting | SPEC-COM §14–15 | Propuesto |
| DomainEvent, ProcessEvent | Envelope de evento compartido (ADR-013); cada dominio publica sus hechos y Process Intelligence los consume | Workflow & BPM, Reporting, auditoría y dominios consumidores | SPEC-COM §14; SPEC-MSG §15; SPEC-ORD §12 | Dirección aprobada (ADR-013, ADR-014); detalle del contrato OPEN |
| Conversation, Message, Participant, Attachment | Messaging | Customers, Orders, Assistant Runtime, Reporting | SPEC-MSG §15–16 | Propuesto |
| Inbox, Assignment, ConversationTag, InternalNote | Messaging (capacidad Inbox) | Organization, Assistant Runtime | SPEC-MSG §15–16 | Propuesto |
| Assistant, AssistantRun, ToolCall | Assistant Runtime — no está en el catálogo de 20 | Messaging, Workflow & BPM, Platform Administration | SPEC-MSG §15 | OPEN: definir como dominio, subdominio o componente |
| Notification, DeliveryAttempt | Notifications, capacidad compartida (ADR-014) | Messaging, Orders, Payments, Fulfillment | SPEC-MSG §15; ADR-014 | Dirección aprobada; sin SPEC propia (CON-019) |
| AuditLog, AuthorizationRequest, AuthorizationDecision | Audit, capacidad compartida (ADR-014) | Todos los dominios | SPEC-COM §14; SPEC-MSG §15; ADR-014 | Dirección aprobada; retención OPEN |
| IntegrationConnection, WebhookInbox | Integrations | Payments, Procurement, Billing, Accounting, Messaging | SPEC-COM §14; Plan Maestro §6; SPEC-INT-001 | Propuesto |
| Settlement, ReconciliationBatch | Payments (Integrations solo transporta el dato del proveedor) | Cash Management, Accounting | SPEC-PAY-001; SPEC-INT-001 | Propuesto (alineado en el pack 2026-12-14) |
| FiscalIssuerProfile, PointOfSale, FiscalSequence, PreInvoice, FiscalDocument, FiscalDocumentLine, FiscalDocumentTax, FiscalDocumentAssociation, FiscalSubmission | Billing & Fiscal Documents (ADR-015) | Sales, Customers, Accounting, Tax, Reporting | SPEC-BIL-001; ADR-015 | Dirección aprobada |

## 3. Separaciones críticas

### 3.1 Pedido, venta, pago y caja

No son una misma entidad ni comparten un único estado:
- Orders conserva solicitud/compromiso comercial e historial.
- Sales conserva el hecho de venta y sus ajustes/devoluciones.
- Billing conserva el comprobante fiscal (factura, nota de crédito, nota de débito) y el documento previo no fiscal (ADR-015).
- Payments conserva intentos, capturas, asignaciones y reembolsos.
- Cash Management conserva movimientos de fondos, sesiones, arqueos y cierres.
- Customer Accounts conserva obligaciones e imputaciones si se confirma ese subdominio.

Una operación end-to-end puede coordinar varios dominios, pero cada uno registra su propio hecho.

### 3.2 Producto, oferta, compra, recepción y stock

- Catalog mantiene identidad y atributos de producto y oferta/precio del negocio.
- Procurement mantiene relación con proveedor, documentos y órdenes de compra.
- Receiving debe separar recepción documental de confirmación física; el owner final está abierto.
- Inventory mantiene existencias, lotes, reservas y movimientos.
- CAI puede coordinar el proceso de abastecimiento sin apropiarse automáticamente de estas entidades.

### 3.3 Cliente, usuario y membership

- Customer representa identidad comercial del comprador.
- User representa identidad de acceso de una persona.
- Membership representa pertenencia/autorización dentro de un negocio.
- La relación entre Customer y User no debe asumirse 1:1.
- La autoridad final de Membership permanece abierta hasta reconciliar Plan Maestro, SPEC-TEAM y decisiones AUTH.

## 4. Campos transversales a verificar

No se prescribe un cambio de esquema. Para cada agregado tenant-scoped, la auditoría AS-IS debe comprobar:
- tenant/business scope y su fuente de autoridad;
- claves primarias y relaciones tenant-safe;
- actor y timestamps de auditoría;
- estrategia de concurrencia e idempotencia;
- estado e historial de transiciones;
- integridad referencial y restricciones únicas;
- política de borrado/retención;
- clasificación de datos personales y permisos de acceso.

## 5. Criterios de aceptación de ownership

Un registro de ownership solo puede pasar a APPROVED cuando:
1. se identifica el agregado y su invariante;
2. se define un owner único;
3. se enumeran consumidores y operaciones permitidas;
4. se define cómo se publican cambios y cómo se manejan fallas;
5. se compara contra schema, migraciones, servicios y tests existentes;
6. se registra la decisión y sus impactos.

## 6. Decisiones abiertas

| ID | Decisión | Relación |
|---|---|---|
| OWN-001 | Owner de Membership y frontera con Organization | CON-002 |
| OWN-002 | Owner de GoodsReceipt y distinción recepción documental/física | CON-003 |
| OWN-003 | Customer Accounts como subdominio de Sales, Payments o dominio propio | CON-005 |
| OWN-004 | Assistant Runtime como dominio/subdominio/componente | CON-010 |
| OWN-005 | Owner de Notification y AuditLog | Transversal |
| OWN-006 | Separación de evento de dominio, evento de auditoría y evento de proceso | CON-009 |
