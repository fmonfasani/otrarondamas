# WAPSELL — SPEC-PROC-001
## Procurement

| Campo | Valor |
|---|---|
| Identificador | `SPEC-PROC-001` |
| Dominio | Procurement |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Gestionar proveedores, condiciones de compra, solicitudes, órdenes y seguimiento de abastecimiento.

## 2. Alcance funcional

**Incluye:** Proveedores, catálogos/ofertas, condiciones, mínimos/múltiplos, órdenes, documentos y análisis comparativo.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Alta proveedor; comparar ofertas; solicitar/autorizar compra; emitir orden; modificar/cancelar; conciliar documento proveedor.

## 4. Ownership y límites de contexto

**Owner:** Procurement es owner de proveedores, ofertas de proveedor y órdenes de compra; Catalog es owner de la identidad de producto; Receiving (ADR-002) es owner de la recepción física.

**Entidades conceptuales:** Supplier, SupplierContact, SupplierProduct, SupplierOffer, PurchaseRequest, PurchaseOrder, PurchaseOrderItem.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Procurement es owner de proveedor y orden de compra. Recepción física se separa (Receiving, ADR-002; todavía sin SPEC de dominio propia, ver CON-019); Inventory registra stock. PARTIALLY_RECEIVED y RECEIVED se actualizan al consumir eventos de recepción, no por edición directa. CAI es capacidad/orquestación, no owner de las entidades invocadas.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DRAFT → PENDING_APPROVAL → APPROVED → ISSUED → PARTIALLY_RECEIVED → RECEIVED/CLOSED; CANCELLED.

**Eventos de dominio candidatos:** SUPPLIER_CREATED, PURCHASE_REQUESTED, PURCHASE_APPROVED, PURCHASE_ORDER_ISSUED, PURCHASE_CANCELLED, PURCHASE_CLOSED. Consume GOODS_RECEIVED (Receiving). Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): PURCHASES_VIEW, PURCHASES_MANAGE. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): PURCHASE_APPROVE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-PROC-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-PROC-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-PROC-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-PROC-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-PROC-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-PROC-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-PROC-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-PROC-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-PROC-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-PROC-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-002, ADR-003, ADR-004; OR-B4-017.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-CAI-001 (`WAPSELL_SPEC_CAI_001`, Draft; CAI-001/002/003 son secciones de esa fuente, no decisiones aprobadas).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-PROC-001, INV-PROC-002, INV-PROC-003, INV-PROC-006, INV-PROC-007, INV-PROC-008, INV-PROC-009; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-002, ADR-003, ADR-004; OR-B4-017. Fuentes de referencia: SRC-CAI-001 (`WAPSELL_SPEC_CAI_001`, Draft; CAI-001/002/003 son secciones de esa fuente, no decisiones aprobadas).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    SUPPLIER ||--o{ SUPPLIERCONTACT : contacto
    SUPPLIER ||--o{ SUPPLIERPRODUCT : ofrece
    SUPPLIERPRODUCT ||--o{ SUPPLIEROFFER : cotiza
    PURCHASEREQUEST |o--o{ PURCHASEORDER : origina
    SUPPLIER ||--o{ PURCHASEORDER : recibe
    PURCHASEORDER ||--|{ PURCHASEORDERITEM : contiene
    SUPPLIEROFFER |o--o{ PURCHASEORDERITEM : precio
    %% SupplierProduct referencia BusinessProduct (Catalog) por ID. La recepción (Receiving) y el stock (Inventory) referencian PurchaseOrderItem por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Alta proveedor]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[comparar ofertas]
    C -->|Inválido| E[Rechazar y auditar]
    D --> F[Confirmar cambio]
    F --> G[Publicar evento]
    G --> H([Fin])
    E --> H
```

### 16.3 Secuencia entre actor, dominio y dependencias

```mermaid
sequenceDiagram
    actor U as Actor autorizado
    participant API as Application API
    participant D as Procurement Domain
    participant X as Catalog / Inventory
    U->>API: Solicitar operación
    API->>D: Validar tenant, permiso y estado
    D->>D: Aplicar invariantes
    D->>X: Consultar contrato requerido
    X-->>D: Resultado
    D->>D: Persistir y auditar
    D-->>API: Resultado y evento
    API-->>U: Respuesta
```

### 16.4 Máquina de estados

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PENDING_APPROVAL
    PENDING_APPROVAL --> APPROVED
    PENDING_APPROVAL --> DRAFT : devuelta
    APPROVED --> ISSUED
    ISSUED --> PARTIALLY_RECEIVED
    ISSUED --> RECEIVED
    PARTIALLY_RECEIVED --> RECEIVED
    RECEIVED --> CLOSED
    PARTIALLY_RECEIVED --> CLOSED : cierre con saldo
    DRAFT --> CANCELLED
    PENDING_APPROVAL --> CANCELLED
    APPROVED --> CANCELLED
    ISSUED --> CANCELLED
    CLOSED --> [*]
    CANCELLED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Procurement — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Procurement", "Owner de capacidades y datos del dominio")
      System(neighbor, "Catalog / Inventory", "Dominios relacionados por contratos")
      System(platform, "Platform Services", "Identidad, tenant, auditoría y observabilidad")
    }
    System_Ext(external, "Sistemas externos", "Cuando aplique")
    Rel(actor, domain, "Solicita operaciones")
    Rel(domain, neighbor, "Comandos/eventos")
    Rel(domain, platform, "Valida contexto y audita")
    Rel(domain, external, "Adaptadores")
```

### 16.6 C4 — Contenedores lógicos

```mermaid
C4Container
    title Procurement — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Procurement domain", "Domain component", "Reglas y agregados")
      Container(store, "Persistencia del dominio", "Logical data store", "Estado del dominio")
      Container(events, "Event interface", "Logical messaging", "Eventos confiables")
    }
    Rel(actor, ui, "Interactúa")
    Rel(ui, api, "Contrato")
    Rel(api, domain, "Commands / queries")
    Rel(domain, store, "Read/write owner data")
    Rel(domain, events, "Publish/consume events")
```

### 16.7 Pendientes de validación

- Confirmar cardinalidades, opcionalidad, identificadores y ownership de relaciones.
- Validar comandos, eventos, actores, excepciones y límites transaccionales.
- Completar transiciones terminales, reintentos, compensaciones y reaperturas.
- Validar dependencias entre dominios; no implican escritura directa.
- Aprobar topología física, persistencia, mensajería y despliegue en arquitectura técnica posterior.


## 17. Modelo lógico de datos detallado (TO-BE conceptual)

> Entidades, atributos y tipos propuestos para diseño lógico. No representan schema físico ni implementación existente. El dominio administra únicamente sus agregados; los datos transaccionales fuente pertenecen a sus dominios propietarios.

### 17.1 ERD detallado con campos
```mermaid
erDiagram
SUPPLIER ||--o{ SUPPLIER_CATALOG_ITEM : offers
SUPPLIER ||--o{ PURCHASE_ORDER : receives
PURCHASE_ORDER ||--|{ PURCHASE_ORDER_ITEM : contains
SUPPLIER_CATALOG_ITEM ||--o{ PURCHASE_ORDER_ITEM : selected_as
SUPPLIER ||--o{ SUPPLIER_DOCUMENT : issues
PURCHASE_ORDER ||--o{ PURCHASE_RECEIPT_LINK : received_through
    SUPPLIER {
        UUID id PK
        UUID business_id FK
        VARCHAR(200) legal_name
        VARCHAR(40) tax_identifier
        VARCHAR(24) status
        VARCHAR(120) payment_terms
    }
    SUPPLIER_CATALOG_ITEM {
        UUID id PK
        UUID supplier_id FK
        VARCHAR(100) supplier_sku
        UUID product_ref
        VARCHAR(240) description
        DECIMAL(18,4) pack_size
        DECIMAL(19,4) unit_cost
    }
    PURCHASE_ORDER {
        UUID id PK
        UUID business_id FK
        UUID supplier_id FK
        VARCHAR(60) order_number
        VARCHAR(24) status
        CHAR(3) currency
        DECIMAL(19,4) total
        TIMESTAMP ordered_at
    }
    PURCHASE_ORDER_ITEM {
        UUID id PK
        UUID purchase_order_id FK
        UUID supplier_catalog_item_id FK
        DECIMAL(18,4) quantity_ordered
        DECIMAL(19,4) unit_cost_snapshot
        DECIMAL(19,4) line_total
    }
    SUPPLIER_DOCUMENT {
        UUID id PK
        UUID supplier_id FK
        VARCHAR(40) document_type
        VARCHAR(80) document_number
        DATE document_date
        VARCHAR(500) storage_ref
    }
    PURCHASE_RECEIPT_LINK {
        UUID id PK
        UUID purchase_order_id FK
        VARCHAR(140) receipt_ref
        TIMESTAMP received_at
        VARCHAR(24) status
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / regla |
|---|---|---|---|---|
| `SUPPLIER` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER` | `business_id` | `UUID` | FK | Scope de negocio/tenant; aplicar aislamiento y autorización. |
| `SUPPLIER` | `legal_name` | `VARCHAR(200)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER` | `tax_identifier` | `VARCHAR(40)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `SUPPLIER` | `payment_terms` | `VARCHAR(120)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_CATALOG_ITEM` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_CATALOG_ITEM` | `supplier_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `SUPPLIER_CATALOG_ITEM` | `supplier_sku` | `VARCHAR(100)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_CATALOG_ITEM` | `product_ref` | `UUID` | — | Referencia estable; no asumir ownership de entidad externa. |
| `SUPPLIER_CATALOG_ITEM` | `description` | `VARCHAR(240)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_CATALOG_ITEM` | `pack_size` | `DECIMAL(18,4)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_CATALOG_ITEM` | `unit_cost` | `DECIMAL(19,4)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER` | `business_id` | `UUID` | FK | Scope de negocio/tenant; aplicar aislamiento y autorización. |
| `PURCHASE_ORDER` | `supplier_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `PURCHASE_ORDER` | `order_number` | `VARCHAR(60)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `PURCHASE_ORDER` | `currency` | `CHAR(3)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER` | `total` | `DECIMAL(19,4)` | — | Valor numérico con unidad/moneda y precisión explícita. |
| `PURCHASE_ORDER` | `ordered_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `PURCHASE_ORDER_ITEM` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER_ITEM` | `purchase_order_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `PURCHASE_ORDER_ITEM` | `supplier_catalog_item_id` | `UUID` | FK | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `PURCHASE_ORDER_ITEM` | `quantity_ordered` | `DECIMAL(18,4)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER_ITEM` | `unit_cost_snapshot` | `DECIMAL(19,4)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_ORDER_ITEM` | `line_total` | `DECIMAL(19,4)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_DOCUMENT` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_DOCUMENT` | `supplier_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `SUPPLIER_DOCUMENT` | `document_type` | `VARCHAR(40)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_DOCUMENT` | `document_number` | `VARCHAR(80)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUPPLIER_DOCUMENT` | `document_date` | `DATE` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `SUPPLIER_DOCUMENT` | `storage_ref` | `VARCHAR(500)` | — | Referencia estable; no asumir ownership de entidad externa. |
| `PURCHASE_RECEIPT_LINK` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PURCHASE_RECEIPT_LINK` | `purchase_order_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `PURCHASE_RECEIPT_LINK` | `receipt_ref` | `VARCHAR(140)` | — | Referencia estable; no asumir ownership de entidad externa. |
| `PURCHASE_RECEIPT_LINK` | `received_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `PURCHASE_RECEIPT_LINK` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |

### 17.3 Integridad, seguridad y rendimiento

- Las definiciones de métricas y reportes deben versionarse; un resultado histórico debe identificar la versión aplicada.
- Consultas y snapshots deben respetar tenant, rol, permisos de campo y políticas de datos sensibles.
- Índices candidatos: tenant + report key/status, run timestamps, metric key + período y referencias de dashboard.
- Los snapshots analíticos deben registrar fuente, ventana temporal, unidad y frescura; no son registros transaccionales.
- Los importes y métricas numéricas deben conservar unidad/moneda y precisión; evitar agregaciones de monedas distintas sin conversión explícita.
- Configuración de plataforma y settings requieren scope explícito (global, tenant, negocio) y precedencia definida.
- Auditoría de administración debe ser append-only y proteger secretos y datos personales.