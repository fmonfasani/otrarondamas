# WAPSELL — SPEC-ORD-001
## Orders

| Campo | Valor |
|---|---|
| Identificador | `SPEC-ORD-001` |
| Dominio | Orders |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar pedido comercial confirmado, ítems históricos, ciclo de vida y coordinación con pagos/inventario/fulfillment.

## 2. Alcance funcional

**Incluye:** Canales, snapshots, estados, modificaciones, parciales, cancelaciones, expiración y trazabilidad.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Crear desde checkout/POS/API; confirmar; modificar con autorización; cancelar; consultar; cerrar; resolver excepciones.

## 4. Ownership y límites de contexto

**Owner:** Orders owns order lifecycle; other domains are referenced by IDs and events.

**Entidades conceptuales:** Order, OrderItem, OrderTransition, OrderAdjustment, OrderAddressSnapshot.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Orders owns order and accepted item snapshot. Fulfillment owns execution; Payments owns payment; Inventory owns reservation; Sales owns recognized sale.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DRAFT → PENDING_CONFIRMATION → CONFIRMED → IN_PROGRESS → FULFILLMENT_PENDING → COMPLETED; cancellation/exception paths..

**Eventos de dominio candidatos:** ORDER_CREATED, ORDER_CONFIRMED, ORDER_AMENDED, ORDER_CANCELLED, ORDER_COMPLETED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos candidatos: ORDER_VIEW, ORDER_CREATE, ORDER_CONFIRM, ORDER_AMEND, ORDER_CANCEL. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-ORD-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-ORD-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-ORD-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-ORD-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-ORD-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-ORD-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-ORD-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-ORD-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-ORD-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-ORD-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** SPEC-ORD-001; SPEC-COM-001; ADR-005..009, ADR-013.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0: catálogo de 20 dominios y plantilla de 18 secciones.
- Decision Register: `07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md`.
- AS-IS: `../05-ASIS/` y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: `../05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.
- Invariantes transversales: `../05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md`.
- Ownership: `../04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md`.
- Fuentes especializadas: SPEC-ORD-001; SPEC-COM-001; ADR-005..009, ADR-013.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    ORDER ||--o{ ORDERITEM : conceptual_association
    ORDERITEM ||--o{ ORDERTRANSITION : conceptual_association
    ORDERTRANSITION ||--o{ ORDERADJUSTMENT : conceptual_association
    ORDERADJUSTMENT ||--o{ ORDERADDRESSSNAPSHOT : conceptual_association
    ORDERADDRESSSNAPSHOT ||--o{ ORDER : conceptual_association
    %% Candidate relationships; validate cardinality and ownership.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear desde checkout/POS/API]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[confirmar]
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
    participant D as Orders Domain
    participant X as Checkout / Payments / Inventory / Fulfillment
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
    DRAFT --> PENDING_CONFIRMATION
    PENDING_CONFIRMATION --> CONFIRMED
    CONFIRMED --> IN_PROGRESS
    IN_PROGRESS --> FULFILLMENT_PENDING
    FULFILLMENT_PENDING --> COMPLETED
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Orders — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Orders", "Owner de capacidades y datos del dominio")
      System(neighbor, "Checkout / Payments / Inventory / Fulfillment", "Dominios relacionados por contratos")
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
    title Orders — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Orders domain", "Domain component", "Reglas y agregados")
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

> Este modelo amplía el ERD anterior con atributos, tipos y claves lógicas. Es una propuesta TO-BE, no una representación del schema Prisma ni una autorización de persistencia. Las referencias externas se mantienen por contrato y tenant scope.

### 17.1 ERD detallado
```mermaid
erDiagram
ORDER ||--|{ ORDER_ITEM : contains
ORDER ||--o{ ORDER_STATUS_HISTORY : records
ORDER ||--o{ ORDER_ADJUSTMENT : adjusts
ORDER ||--o{ ORDER_ADDRESS_SNAPSHOT : snapshots
ORDER ||--o{ ORDER_EVENT_OUTBOX : emits
    ORDER {
        UUID id PK
        UUID business_id FK
        UUID customer_ref
        VARCHAR(40) order_number
        VARCHAR(30) channel
        VARCHAR(24) status
        CHAR(3) currency
        DECIMAL(19,4) subtotal
        DECIMAL(19,4) total
        TIMESTAMP confirmed_at
    }
    ORDER_ITEM {
        UUID id PK
        UUID order_id FK
        UUID product_ref
        VARCHAR(80) sku_snapshot
        VARCHAR(200) name_snapshot
        DECIMAL(18,4) quantity
        DECIMAL(19,4) unit_price_snapshot
        DECIMAL(19,4) line_total
    }
    ORDER_STATUS_HISTORY {
        UUID id PK
        UUID order_id FK
        VARCHAR(24) from_status
        VARCHAR(24) to_status
        VARCHAR(255) reason
        UUID actor_ref
        TIMESTAMP occurred_at
    }
    ORDER_ADJUSTMENT {
        UUID id PK
        UUID order_id FK
        VARCHAR(30) adjustment_type
        DECIMAL(19,4) amount
        VARCHAR(255) reason
    }
    ORDER_ADDRESS_SNAPSHOT {
        UUID id PK
        UUID order_id FK
        VARCHAR(20) address_type
        JSONB payload
    }
    ORDER_EVENT_OUTBOX {
        UUID id PK
        UUID order_id FK
        VARCHAR(100) event_type
        JSONB payload
        TIMESTAMP published_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Descripción y regla |
|---|---|---|---|---|
| `ORDER` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER` | `business_id` | `UUID` | FK | Tenant propietario; obligatorio en agregados multi-tenant. |
| `ORDER` | `customer_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER` | `order_number` | `VARCHAR(40)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER` | `channel` | `VARCHAR(30)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER` | `status` | `VARCHAR(24)` | — | Enum con transiciones válidas definidas por el ciclo de vida. |
| `ORDER` | `currency` | `CHAR(3)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER` | `subtotal` | `DECIMAL(19,4)` | — | Importe decimal; moneda, impuestos y redondeo definidos por contrato. |
| `ORDER` | `total` | `DECIMAL(19,4)` | — | Importe decimal; moneda, impuestos y redondeo definidos por contrato. |
| `ORDER` | `confirmed_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `ORDER_ITEM` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_ITEM` | `order_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_ITEM` | `product_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_ITEM` | `sku_snapshot` | `VARCHAR(80)` | — | Snapshot JSON versionado; conservar la semántica histórica y validar schema_version. |
| `ORDER_ITEM` | `name_snapshot` | `VARCHAR(200)` | — | Snapshot JSON versionado; conservar la semántica histórica y validar schema_version. |
| `ORDER_ITEM` | `quantity` | `DECIMAL(18,4)` | — | Cantidad decimal según unidad de medida; validar precisión y no negatividad según regla. |
| `ORDER_ITEM` | `unit_price_snapshot` | `DECIMAL(19,4)` | — | Importe decimal; moneda, impuestos y redondeo definidos por contrato. |
| `ORDER_ITEM` | `line_total` | `DECIMAL(19,4)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_STATUS_HISTORY` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_STATUS_HISTORY` | `order_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_STATUS_HISTORY` | `from_status` | `VARCHAR(24)` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `ORDER_STATUS_HISTORY` | `to_status` | `VARCHAR(24)` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `ORDER_STATUS_HISTORY` | `reason` | `VARCHAR(255)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_STATUS_HISTORY` | `actor_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_STATUS_HISTORY` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `ORDER_ADJUSTMENT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_ADJUSTMENT` | `order_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_ADJUSTMENT` | `adjustment_type` | `VARCHAR(30)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_ADJUSTMENT` | `amount` | `DECIMAL(19,4)` | — | Importe decimal; moneda, impuestos y redondeo definidos por contrato. |
| `ORDER_ADJUSTMENT` | `reason` | `VARCHAR(255)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_ADDRESS_SNAPSHOT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_ADDRESS_SNAPSHOT` | `order_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_ADDRESS_SNAPSHOT` | `address_type` | `VARCHAR(20)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_ADDRESS_SNAPSHOT` | `payload` | `JSONB` | — | Snapshot JSON versionado; conservar la semántica histórica y validar schema_version. |
| `ORDER_EVENT_OUTBOX` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_EVENT_OUTBOX` | `order_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `ORDER_EVENT_OUTBOX` | `event_type` | `VARCHAR(100)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `ORDER_EVENT_OUTBOX` | `payload` | `JSONB` | — | Snapshot JSON versionado; conservar la semántica histórica y validar schema_version. |
| `ORDER_EVENT_OUTBOX` | `published_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |

### 17.3 Restricciones e índices candidatos

- Aislamiento tenant en cada consulta y comando; claves e índices deben incluir tenant cuando corresponda.
- Índices candidatos: (business_id, status, created_at), claves de agregado, secuencia de mensajes y referencias de origen.
- Aplicar restricciones de unicidad para número de pedido, secuencia de mensaje y deduplicación dentro del ámbito correcto.
- Para inventario, distinguir stock físico, reservado y disponible; no permitir actualizaciones silenciosas de saldo sin movimiento auditable.
- Para mensajería, preservar orden estable, idempotencia, recibos y autorización por participante; adjuntos mediante referencias a storage.
- Para pedidos, snapshots inmutables después de confirmación y cambios mediante historial/ajustes explícitos.
- Los nombres y tipos físicos definitivos requieren diseño técnico y aprobación independiente.