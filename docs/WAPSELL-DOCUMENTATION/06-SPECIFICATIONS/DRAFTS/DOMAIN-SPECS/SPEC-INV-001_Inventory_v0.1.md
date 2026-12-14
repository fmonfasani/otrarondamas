# WAPSELL — SPEC-INV-001
## Inventory

| Campo | Valor |
|---|---|
| Identificador | `SPEC-INV-001` |
| Dominio | Inventory |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar existencias físicas, reservas, bloqueos, lotes, ubicaciones y movimientos con trazabilidad.

## 2. Alcance funcional

**Incluye:** Stock por producto/presentación/lote/ubicación; disponibilidad, mínimos, vencimientos, conteos y diferencias.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Recepción; reserva/liberación; picking; despacho; devolución; ajuste; conteo; transferencia; conciliación.

## 4. Ownership y límites de contexto

**Owner:** Inventory es owner de stock y reservas; otros dominios emiten comandos/consumen eventos.

**Entidades conceptuales:** StockItem, StockBalance, StockMovement, StockReservation, Lot, Warehouse, Location, StockCount.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Inventory es único owner de balances y movimientos. Separar físico, reservado, bloqueado y disponible. Nunca modificar stock desde otros dominios directamente.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** Reservation ACTIVE → RELEASED/CONSUMED/EXPIRED; lotes OPEN → DEPLETED/EXPIRED/BLOCKED.

**Eventos de dominio candidatos:** STOCK_RECEIVED, STOCK_RESERVED, STOCK_RELEASED, STOCK_MOVED, STOCK_ADJUSTED, STOCK_COUNTED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): INVENTORY_VIEW, INVENTORY_MOVE, INVENTORY_ADJUST, RETURNS_RECEIVE. Reservar y liberar son efectos de sistema disparados por Orders/Checkout, no permisos de usuario. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): STOCK_COUNT (o cubrir conteos con INVENTORY_ADJUST; DECISION REQUIRED). Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-INV-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-INV-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-INV-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-INV-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-INV-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-INV-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-INV-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-INV-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-INV-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-INV-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-002, ADR-003, ADR-004, ADR-005, ADR-013; OR-B4-012, OR-B4-015.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-CAI-001 (`WAPSELL_SPEC_CAI_001`, Draft); `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-PROC-003, INV-PROC-004, INV-PROC-005, INV-PROC-006, INV-PROC-007, INV-CAT-004, INV-CAT-008; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-002, ADR-003, ADR-004, ADR-005, ADR-013; OR-B4-012, OR-B4-015. Fuentes de referencia: SRC-CAI-001 (`WAPSELL_SPEC_CAI_001`, Draft); `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    WAREHOUSE ||--|{ LOCATION : contiene
    STOCKITEM ||--o{ LOT : lote
    STOCKITEM ||--o{ STOCKBALANCE : saldo
    LOCATION ||--o{ STOCKBALANCE : ubica
    STOCKITEM ||--o{ STOCKMOVEMENT : mueve
    LOCATION ||--o{ STOCKMOVEMENT : origen_destino
    LOT |o--o{ STOCKMOVEMENT : traza
    STOCKITEM ||--o{ STOCKRESERVATION : reserva
    LOCATION ||--o{ STOCKCOUNT : cuenta
    %% StockItem referencia ProductPresentation (Catalog) por ID; las reservas referencian Order/Checkout por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Recibir comando de movimiento o reserva]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Registrar movimiento o reserva]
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
    participant D as Inventory Domain
    participant X as Procurement / Orders / Fulfillment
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
    state "Reserva" as RES {
      [*] --> ACTIVE
      ACTIVE --> RELEASED
      ACTIVE --> CONSUMED
      ACTIVE --> EXPIRED
      RELEASED --> [*]
      CONSUMED --> [*]
      EXPIRED --> [*]
    }
    state "Lote" as LOTE {
      [*] --> L_OPEN
      L_OPEN --> DEPLETED
      L_OPEN --> L_EXPIRED
      L_OPEN --> BLOCKED
      BLOCKED --> L_OPEN : desbloquear
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Inventory — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Inventory", "Owner de capacidades y datos del dominio")
      System(neighbor, "Procurement / Orders / Fulfillment", "Dominios relacionados por contratos")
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
    title Inventory — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Inventory domain", "Domain component", "Reglas y agregados")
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
WAREHOUSE ||--o{ STOCK_ITEM : stores
WAREHOUSE ||--o{ STOCK_MOVEMENT : records
WAREHOUSE ||--o{ STOCK_RESERVATION : reserves
WAREHOUSE ||--o{ STOCK_COUNT : counted_in
STOCK_TRANSFER }o--|| WAREHOUSE : moves_between
STOCK_ITEM ||--o{ STOCK_MOVEMENT : changes_by
    WAREHOUSE {
        UUID id PK
        UUID business_id FK
        VARCHAR(40) code
        VARCHAR(120) name
        VARCHAR(20) status
    }
    STOCK_ITEM {
        UUID id PK
        UUID business_id FK
        UUID product_ref
        UUID warehouse_id FK
        DECIMAL(18,4) on_hand
        DECIMAL(18,4) reserved
        VARCHAR(24) unit_code
    }
    STOCK_MOVEMENT {
        UUID id PK
        UUID business_id FK
        UUID warehouse_id FK
        UUID product_ref
        VARCHAR(30) movement_type
        DECIMAL(18,4) quantity
        VARCHAR(120) source_ref
        TIMESTAMP occurred_at
    }
    STOCK_RESERVATION {
        UUID id PK
        UUID business_id FK
        UUID product_ref
        UUID warehouse_id FK
        DECIMAL(18,4) quantity
        VARCHAR(24) status
        TIMESTAMP expires_at
    }
    STOCK_TRANSFER {
        UUID id PK
        UUID source_warehouse_id FK
        UUID destination_warehouse_id FK
        VARCHAR(24) status
        TIMESTAMP dispatched_at
        TIMESTAMP received_at
    }
    STOCK_COUNT {
        UUID id PK
        UUID warehouse_id FK
        VARCHAR(24) status
        UUID counted_by
        TIMESTAMP closed_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Descripción y regla |
|---|---|---|---|---|
| `WAREHOUSE` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `WAREHOUSE` | `business_id` | `UUID` | FK | Tenant propietario; obligatorio en agregados multi-tenant. |
| `WAREHOUSE` | `code` | `VARCHAR(40)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `WAREHOUSE` | `name` | `VARCHAR(120)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `WAREHOUSE` | `status` | `VARCHAR(20)` | — | Enum con transiciones válidas definidas por el ciclo de vida. |
| `STOCK_ITEM` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_ITEM` | `business_id` | `UUID` | FK | Tenant propietario; obligatorio en agregados multi-tenant. |
| `STOCK_ITEM` | `product_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_ITEM` | `warehouse_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_ITEM` | `on_hand` | `DECIMAL(18,4)` | — | Cantidad decimal según unidad de medida; validar precisión y no negatividad según regla. |
| `STOCK_ITEM` | `reserved` | `DECIMAL(18,4)` | — | Cantidad decimal según unidad de medida; validar precisión y no negatividad según regla. |
| `STOCK_ITEM` | `unit_code` | `VARCHAR(24)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_MOVEMENT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_MOVEMENT` | `business_id` | `UUID` | FK | Tenant propietario; obligatorio en agregados multi-tenant. |
| `STOCK_MOVEMENT` | `warehouse_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_MOVEMENT` | `product_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_MOVEMENT` | `movement_type` | `VARCHAR(30)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_MOVEMENT` | `quantity` | `DECIMAL(18,4)` | — | Cantidad decimal según unidad de medida; validar precisión y no negatividad según regla. |
| `STOCK_MOVEMENT` | `source_ref` | `VARCHAR(120)` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_MOVEMENT` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `STOCK_RESERVATION` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_RESERVATION` | `business_id` | `UUID` | FK | Tenant propietario; obligatorio en agregados multi-tenant. |
| `STOCK_RESERVATION` | `product_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_RESERVATION` | `warehouse_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_RESERVATION` | `quantity` | `DECIMAL(18,4)` | — | Cantidad decimal según unidad de medida; validar precisión y no negatividad según regla. |
| `STOCK_RESERVATION` | `status` | `VARCHAR(24)` | — | Enum con transiciones válidas definidas por el ciclo de vida. |
| `STOCK_RESERVATION` | `expires_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `STOCK_TRANSFER` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_TRANSFER` | `source_warehouse_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_TRANSFER` | `destination_warehouse_id` | `UUID` | FK | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `STOCK_TRANSFER` | `status` | `VARCHAR(24)` | — | Enum con transiciones válidas definidas por el ciclo de vida. |
| `STOCK_TRANSFER` | `dispatched_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `STOCK_TRANSFER` | `received_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `STOCK_COUNT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_COUNT` | `warehouse_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `STOCK_COUNT` | `status` | `VARCHAR(24)` | — | Enum con transiciones válidas definidas por el ciclo de vida. |
| `STOCK_COUNT` | `counted_by` | `UUID` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `STOCK_COUNT` | `closed_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |

### 17.3 Restricciones e índices candidatos

- Aislamiento tenant en cada consulta y comando; claves e índices deben incluir tenant cuando corresponda.
- Índices candidatos: (business_id, status, created_at), claves de agregado, secuencia de mensajes y referencias de origen.
- Aplicar restricciones de unicidad para número de pedido, secuencia de mensaje y deduplicación dentro del ámbito correcto.
- Para inventario, distinguir stock físico, reservado y disponible; no permitir actualizaciones silenciosas de saldo sin movimiento auditable.
- Para mensajería, preservar orden estable, idempotencia, recibos y autorización por participante; adjuntos mediante referencias a storage.
- Para pedidos, snapshots inmutables después de confirmación y cambios mediante historial/ajustes explícitos.
- Los nombres y tipos físicos definitivos requieren diseño técnico y aprobación independiente.