# WAPSELL — SPEC-CHK-001
## Cart & Checkout

| Campo | Valor |
|---|---|
| Identificador | `SPEC-CHK-001` |
| Dominio | Cart & Checkout |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Gestionar intención de compra editable y convertirla en checkout confirmado con snapshot e idempotencia.

## 2. Alcance funcional

**Incluye:** Carritos por cliente/negocio, cantidades, cotización, promociones, validaciones, snapshot, idempotency key y expiración.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Crear/editar carrito; validar catálogo/precio; cotizar; solicitar reserva; confirmar checkout; expirar/cancelar.

## 4. Ownership y límites de contexto

**Owner:** Cart/Checkout es owner del carrito y del snapshot de checkout; no es owner de stock ni de saldos de pago.

**Entidades conceptuales:** Cart, CartItem, Checkout, CheckoutSnapshot, AppliedPromotion, CheckoutAttempt.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Cart/Checkout es owner del carrito editable; Orders del pedido confirmado; Catalog de los precios; Inventory de disponibilidad y reservas; Payments del estado de pago. El snapshot incluye las entradas tributarias por línea (ADR-006) que luego copia Billing.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** ACTIVE → CHECKOUT_PENDING → CONFIRMED/EXPIRED/ABANDONED; checkout attempts independientes.

**Eventos de dominio candidatos:** CART_UPDATED, CHECKOUT_QUOTED, CHECKOUT_CONFIRMED, CHECKOUT_EXPIRED, CART_ABANDONED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): ORDERS_VIEW (staff). El carrito y el checkout del comprador se autorizan por sesión de Customer (`CUSTOMER_POLICY`, OR-B4-029/030), no por permisos de Membership. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-CHK-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-CHK-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-CHK-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-CHK-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-CHK-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-CHK-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-CHK-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-CHK-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-CHK-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-CHK-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-005, ADR-006, ADR-007; OR-B4-014, OR-B4-029, OR-B4-030.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-ORD-001 (`WAPSELL_SPEC-ORD-001`, Draft; no confundir con SPEC-ORD-001 de este pack); SRC-COM-001 (Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-CAT-002, INV-CAT-003, INV-CAT-004, INV-CAT-005, INV-CAT-006, INV-CAT-007, INV-CAT-008; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-005, ADR-006, ADR-007; OR-B4-014, OR-B4-029, OR-B4-030. Fuentes de referencia: SRC-ORD-001 (`WAPSELL_SPEC-ORD-001`, Draft; no confundir con SPEC-ORD-001 de este pack); SRC-COM-001 (Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    CART ||--|{ CARTITEM : contiene
    CART ||--o{ CHECKOUT : inicia
    CHECKOUT ||--o{ CHECKOUTATTEMPT : intenta
    CHECKOUT ||--o| CHECKOUTSNAPSHOT : congela
    CHECKOUTSNAPSHOT ||--o{ APPLIEDPROMOTION : aplica
    %% CartItem referencia BusinessProduct/ProductPresentation (Catalog) por ID; la reserva vive en Inventory y el pedido en Orders.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear/editar carrito]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Confirmar checkout con snapshot e idempotency key]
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
    participant D as Cart & Checkout Domain
    participant X as Catalog / Inventory / Orders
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
    [*] --> ACTIVE
    ACTIVE --> CHECKOUT_PENDING : iniciar checkout
    CHECKOUT_PENDING --> ACTIVE : validación fallida o edición
    CHECKOUT_PENDING --> CONFIRMED : snapshot + idempotency key
    CHECKOUT_PENDING --> EXPIRED
    ACTIVE --> ABANDONED
    CONFIRMED --> [*]
    EXPIRED --> [*]
    ABANDONED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Cart & Checkout — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Cart & Checkout", "Owner de capacidades y datos del dominio")
      System(neighbor, "Catalog / Inventory / Orders", "Dominios relacionados por contratos")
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
    title Cart & Checkout — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Cart & Checkout domain", "Domain component", "Reglas y agregados")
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
CART ||--o{ CART_ITEM : contains
CART ||--o{ CHECKOUT : submitted_as
CHECKOUT ||--o| CHECKOUT_SNAPSHOT : freezes
CHECKOUT ||--o{ CHECKOUT_ATTEMPT : attempts
CHECKOUT ||--o{ APPLIED_PROMOTION : applies
    CART {
        UUID id PK
        UUID business_id FK
        UUID customer_id
        VARCHAR(40) channel
        VARCHAR(24) status
        CHAR(3) currency
        TIMESTAMP expires_at
    }
    CART_ITEM {
        UUID id PK
        UUID cart_id FK
        UUID product_id
        UUID variant_id
        DECIMAL(18,4) quantity
        DECIMAL(19,4) unit_price_snapshot
    }
    CHECKOUT {
        UUID id PK
        UUID cart_id FK
        VARCHAR(120) idempotency_key
        VARCHAR(24) status
        DECIMAL(19,4) subtotal
        DECIMAL(19,4) total
        TIMESTAMP confirmed_at
    }
    CHECKOUT_SNAPSHOT {
        UUID id PK
        UUID checkout_id FK
        JSONB payload
        INTEGER schema_version
        TIMESTAMP created_at
    }
    CHECKOUT_ATTEMPT {
        UUID id PK
        UUID checkout_id FK
        INTEGER attempt_no
        VARCHAR(24) result
        VARCHAR(80) failure_code
    }
    APPLIED_PROMOTION {
        UUID id PK
        UUID checkout_id FK
        VARCHAR(120) promotion_ref
        DECIMAL(19,4) discount_amount
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición y validación |
|---|---|---|---|---|
| `CART` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CART` | `business_id` | `UUID` | FK | Tenant/negocio propietario; validar scope en servidor. |
| `CART` | `customer_id` | `UUID` | — | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CART` | `channel` | `VARCHAR(40)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CART` | `status` | `VARCHAR(24)` | — | Enum controlado por transiciones permitidas. |
| `CART` | `currency` | `CHAR(3)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CART` | `expires_at` | `TIMESTAMP` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `CART_ITEM` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CART_ITEM` | `cart_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CART_ITEM` | `product_id` | `UUID` | — | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CART_ITEM` | `variant_id` | `UUID` | — | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CART_ITEM` | `quantity` | `DECIMAL(18,4)` | — | Cantidad decimal según unidad de medida y precisión del producto. |
| `CART_ITEM` | `unit_price_snapshot` | `DECIMAL(19,4)` | — | Importe decimal con moneda y regla de redondeo explícitas. |
| `CHECKOUT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT` | `cart_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CHECKOUT` | `idempotency_key` | `VARCHAR(120)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT` | `status` | `VARCHAR(24)` | — | Enum controlado por transiciones permitidas. |
| `CHECKOUT` | `subtotal` | `DECIMAL(19,4)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT` | `total` | `DECIMAL(19,4)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT` | `confirmed_at` | `TIMESTAMP` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `CHECKOUT_SNAPSHOT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT_SNAPSHOT` | `checkout_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CHECKOUT_SNAPSHOT` | `payload` | `JSONB` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT_SNAPSHOT` | `schema_version` | `INTEGER` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT_SNAPSHOT` | `created_at` | `TIMESTAMP` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `CHECKOUT_ATTEMPT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT_ATTEMPT` | `checkout_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CHECKOUT_ATTEMPT` | `attempt_no` | `INTEGER` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `CHECKOUT_ATTEMPT` | `result` | `VARCHAR(24)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CHECKOUT_ATTEMPT` | `failure_code` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `APPLIED_PROMOTION` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `APPLIED_PROMOTION` | `checkout_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `APPLIED_PROMOTION` | `promotion_ref` | `VARCHAR(120)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `APPLIED_PROMOTION` | `discount_amount` | `DECIMAL(19,4)` | — | Importe decimal con moneda y regla de redondeo explícitas. |

### 17.3 Integridad, índices y retención

- Identificadores primarios estables; UUID es tipo lógico propuesto.
- Índices candidatos: tenant + estado, tenant + fecha, referencias de agregado y claves de búsqueda normalizadas.
- Unicidad y alcance (global o por negocio) deben declararse explícitamente antes del diseño físico.
- Snapshots preservan las condiciones aceptadas al momento de la operación y no se recalculan desde maestros actuales.
- Datos personales y consentimientos requieren minimización, control de acceso, retención y eliminación conforme a política aprobada.
- La persistencia debe respetar el ownership indicado en la sección 4; no implica crear tablas ni migraciones.