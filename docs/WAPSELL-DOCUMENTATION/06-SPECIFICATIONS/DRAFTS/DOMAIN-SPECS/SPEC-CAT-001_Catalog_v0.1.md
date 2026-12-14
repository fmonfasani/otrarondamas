# WAPSELL — SPEC-CAT-001
## Catalog

| Campo | Valor |
|---|---|
| Identificador | `SPEC-CAT-001` |
| Dominio | Catalog |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Gobernar identidad de producto, catálogo comercial por negocio, presentaciones, categorías y condiciones de precio/publicación.

## 2. Alcance funcional

**Incluye:** Búsqueda, categorías, atributos, GTIN/SKU, variantes/presentaciones, unidades, precios por canal/segmento si se aprueba y categoría tributaria (alícuota de IVA) por producto, requerida por Billing (ADR-015).

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Crear/adoptar producto; mantener atributos; gestionar presentaciones/unidades; publicar/despublicar; actualizar precio; mapear proveedor.

## 4. Ownership y límites de contexto

**Owner:** Catalog es owner de producto, presentación, categoría y precio comercial; Supplier Catalog referencia ofertas de proveedores.

**Entidades conceptuales:** ProductMaster, BusinessProduct, ProductPresentation, Category, Brand, PriceRule, ProductSupplierReference.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Separar identidad maestra global de producto comercial tenant-scoped. Catálogo es owner de datos descriptivos y precio comercial publicado; Inventory es owner de existencias y Procurement de compra. Todo BusinessProduct vendible tiene categoría tributaria; Billing la copia al comprobante y no la redefine.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DRAFT → ACTIVE → INACTIVE/ARCHIVED; publicación independiente del ciclo de vida maestro.

**Eventos de dominio candidatos:** PRODUCT_CREATED, PRODUCT_ADOPTED, PRODUCT_UPDATED, PRICE_CHANGED, PRODUCT_PUBLISHED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): CATALOG_VIEW, CATALOG_MANAGE, PRICING_CHANGE. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): CATALOG_PUBLISH. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-CAT-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-CAT-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-CAT-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-CAT-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-CAT-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-CAT-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-CAT-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-CAT-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-CAT-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-CAT-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-004, ADR-006, ADR-015; OR-B4-011, OR-B4-028.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-CAI-001 (`WAPSELL_SPEC_CAI_001`, Draft; CAI-001/002/003 son secciones de esa fuente, no decisiones aprobadas).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-CAT-001, INV-PROC-008; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-004, ADR-006, ADR-015; OR-B4-011, OR-B4-028. Fuentes de referencia: SRC-CAI-001 (`WAPSELL_SPEC_CAI_001`, Draft; CAI-001/002/003 son secciones de esa fuente, no decisiones aprobadas).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    PRODUCTMASTER ||--o{ BUSINESSPRODUCT : adopta
    BRAND ||--o{ PRODUCTMASTER : marca
    CATEGORY ||--o{ BUSINESSPRODUCT : clasifica
    CATEGORY |o--o{ CATEGORY : subcategoria
    BUSINESSPRODUCT ||--|{ PRODUCTPRESENTATION : presenta
    PRODUCTPRESENTATION ||--o{ PRICERULE : precio
    PRODUCTPRESENTATION ||--o{ PRODUCTSUPPLIERREFERENCE : proveedor
    %% Supplier y SupplierProduct (Procurement) se referencian por ID. Brand es la marca del producto, no la marca del Business (BRAND_MANAGE).
    %% BusinessProduct lleva la categoría tributaria (alícuota de IVA) que consume Billing (ADR-015).
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear/adoptar producto]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Mantener atributos y presentaciones]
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
    participant D as Catalog Domain
    participant X as Procurement / Inventory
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
    DRAFT --> ACTIVE
    ACTIVE --> INACTIVE
    INACTIVE --> ACTIVE : reactivar
    ACTIVE --> ARCHIVED
    INACTIVE --> ARCHIVED
    ARCHIVED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Catalog — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Catalog", "Owner de capacidades y datos del dominio")
      System(neighbor, "Procurement / Inventory", "Dominios relacionados por contratos")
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
    title Catalog — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Catalog domain", "Domain component", "Reglas y agregados")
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

> Ampliación de los diagramas anteriores. Entidades, atributos y tipos son propuestas lógicas, no schema físico ni evidencia de implementación. Referencias a otros dominios se resuelven mediante contratos y no conceden ownership de sus datos.

### 17.1 ERD con atributos, claves y relaciones
```mermaid
erDiagram
PRODUCT ||--o{ PRODUCT_VARIANT : has
PRODUCT ||--o{ PRODUCT_IDENTIFIER : identified_by
PRODUCT }o--o{ CATEGORY : classified_in
BRAND ||--o{ PRODUCT : brands
PRODUCT ||--o{ PRICE_LIST_ITEM : priced_in
    PRODUCT {
        UUID id PK
        UUID business_id FK
        VARCHAR(80) sku
        VARCHAR(200) name
        TEXT description
        UUID brand_id FK
        VARCHAR(20) status
    }
    PRODUCT_VARIANT {
        UUID id PK
        UUID product_id FK
        VARCHAR(80) variant_code
        JSONB attributes
        VARCHAR(20) status
    }
    CATEGORY {
        UUID id PK
        UUID business_id FK
        UUID parent_id FK
        VARCHAR(120) name
        VARCHAR(140) slug
    }
    BRAND {
        UUID id PK
        VARCHAR(120) name
        VARCHAR(140) normalized_name
    }
    PRODUCT_IDENTIFIER {
        UUID id PK
        UUID product_id FK
        VARCHAR(30) scheme
        VARCHAR(120) value
    }
    PRICE_LIST_ITEM {
        UUID id PK
        UUID product_id FK
        UUID price_list_id
        DECIMAL(19,4) price
        CHAR(3) currency
        TIMESTAMP valid_from
        TIMESTAMP valid_to
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición y validación |
|---|---|---|---|---|
| `PRODUCT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT` | `business_id` | `UUID` | FK | Tenant/negocio propietario; validar scope en servidor. |
| `PRODUCT` | `sku` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT` | `name` | `VARCHAR(200)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT` | `description` | `TEXT` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT` | `brand_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `PRODUCT` | `status` | `VARCHAR(20)` | — | Enum controlado por transiciones permitidas. |
| `PRODUCT_VARIANT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT_VARIANT` | `product_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `PRODUCT_VARIANT` | `variant_code` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT_VARIANT` | `attributes` | `JSONB` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `PRODUCT_VARIANT` | `status` | `VARCHAR(20)` | — | Enum controlado por transiciones permitidas. |
| `CATEGORY` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CATEGORY` | `business_id` | `UUID` | FK | Tenant/negocio propietario; validar scope en servidor. |
| `CATEGORY` | `parent_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CATEGORY` | `name` | `VARCHAR(120)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CATEGORY` | `slug` | `VARCHAR(140)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `BRAND` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `BRAND` | `name` | `VARCHAR(120)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `BRAND` | `normalized_name` | `VARCHAR(140)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT_IDENTIFIER` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT_IDENTIFIER` | `product_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `PRODUCT_IDENTIFIER` | `scheme` | `VARCHAR(30)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRODUCT_IDENTIFIER` | `value` | `VARCHAR(120)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRICE_LIST_ITEM` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRICE_LIST_ITEM` | `product_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `PRICE_LIST_ITEM` | `price_list_id` | `UUID` | — | Importe decimal con moneda y regla de redondeo explícitas. |
| `PRICE_LIST_ITEM` | `price` | `DECIMAL(19,4)` | — | Importe decimal con moneda y regla de redondeo explícitas. |
| `PRICE_LIST_ITEM` | `currency` | `CHAR(3)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRICE_LIST_ITEM` | `valid_from` | `TIMESTAMP` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `PRICE_LIST_ITEM` | `valid_to` | `TIMESTAMP` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |

### 17.3 Integridad, índices y retención

- Identificadores primarios estables; UUID es tipo lógico propuesto.
- Índices candidatos: tenant + estado, tenant + fecha, referencias de agregado y claves de búsqueda normalizadas.
- Unicidad y alcance (global o por negocio) deben declararse explícitamente antes del diseño físico.
- Snapshots preservan las condiciones aceptadas al momento de la operación y no se recalculan desde maestros actuales.
- Datos personales y consentimientos requieren minimización, control de acceso, retención y eliminación conforme a política aprobada.
- La persistencia debe respetar el ownership indicado en la sección 4; no implica crear tablas ni migraciones.