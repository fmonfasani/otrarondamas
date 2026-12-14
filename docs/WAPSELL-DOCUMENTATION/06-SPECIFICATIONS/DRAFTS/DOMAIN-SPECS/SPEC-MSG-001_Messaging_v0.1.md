# WAPSELL — SPEC-MSG-001
## Messaging

| Campo | Valor |
|---|---|
| Identificador | `SPEC-MSG-001` |
| Dominio | Messaging |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar conversaciones, participantes, mensajes, inbox, asignación y referencias comerciales.

## 2. Alcance funcional

**Incluye:** Realtime, historial, inbox, búsqueda, adjuntos, notas internas, etiquetas, asignación, handoff y contexto comercial.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Abrir conversación; enviar/recibir; asignar; transferir; handoff; resolver/reabrir; adjuntar; vincular referencia.

## 4. Ownership y límites de contexto

**Owner:** Messaging es owner de conversaciones, mensajes, participantes, notas internas y etiquetas de conversación; Notifications (capacidad compartida, ADR-014) es owner de las notificaciones salientes; los dominios de negocio son owners de sus registros comerciales.

**Entidades conceptuales:** Conversation, Message, Participant, Assignment, Attachment, InternalNote, ConversationTag, ConversationEvent.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. La conversación es interfaz de interacción, no fuente de verdad de pedido, pago, stock o venta. Assistant Runtime no es dueño de mensajes de dominio.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** NEW → OPEN → ASSIGNED/WAITING → RESOLVED → CLOSED/ARCHIVED; transporte de mensaje separado.

**Eventos de dominio candidatos:** MESSAGE_PERSISTED, MESSAGE_DELIVERED, CONVERSATION_ASSIGNED, HANDOFF_REQUESTED, CONVERSATION_RESOLVED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): MESSAGING_USE (incluye notas internas), MESSAGING_MANAGE (leer todas las conversaciones y administrarlas, OR-B4-027). Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-MSG-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-MSG-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-MSG-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-MSG-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-MSG-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-MSG-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-MSG-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-MSG-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-MSG-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-MSG-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-013, ADR-014; OR-B4-018, OR-B4-031.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-MSG-001 (`WAPSELL_SPEC-MSG-001`, Draft; documento fuente anterior, no este SPEC-MSG-001).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-MSG-001, INV-MSG-002; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-013, ADR-014; OR-B4-018, OR-B4-031. Fuentes de referencia: SRC-MSG-001 (`WAPSELL_SPEC-MSG-001`, Draft; documento fuente anterior, no este SPEC-MSG-001).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    CONVERSATION ||--|{ PARTICIPANT : participa
    CONVERSATION ||--o{ MESSAGE : contiene
    MESSAGE ||--o{ ATTACHMENT : adjunta
    CONVERSATION ||--o{ ASSIGNMENT : asigna
    CONVERSATION ||--o{ INTERNALNOTE : anota
    CONVERSATION }o--o{ CONVERSATIONTAG : etiqueta
    CONVERSATION ||--o{ CONVERSATIONEVENT : registra
    %% Referencias comerciales (Customer, Order, Cart) por ID; asociarlas no transfiere ownership (INV-MSG-001).
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Abrir conversación]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[enviar/recibir]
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
    participant D as Messaging Domain
    participant X as Customers / Orders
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
    [*] --> NEW
    NEW --> OPEN
    OPEN --> ASSIGNED
    OPEN --> WAITING
    ASSIGNED --> WAITING
    WAITING --> ASSIGNED
    ASSIGNED --> RESOLVED
    WAITING --> RESOLVED
    RESOLVED --> OPEN : reabrir
    RESOLVED --> CLOSED
    CLOSED --> ARCHIVED
    ARCHIVED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Messaging — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Messaging", "Owner de capacidades y datos del dominio")
      System(neighbor, "Customers / Orders", "Dominios relacionados por contratos")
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
    title Messaging — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Messaging domain", "Domain component", "Reglas y agregados")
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
CONVERSATION ||--o{ CONVERSATION_PARTICIPANT : includes
CONVERSATION ||--o{ MESSAGE : contains
CONVERSATION_PARTICIPANT ||--o{ MESSAGE : sends
MESSAGE ||--o{ MESSAGE_ATTACHMENT : attaches
MESSAGE ||--o{ MESSAGE_RECEIPT : receives
CONVERSATION ||--o{ CONVERSATION_ASSIGNMENT : assignment_history
    CONVERSATION {
        UUID id PK
        UUID business_id FK
        UUID customer_ref
        VARCHAR(30) channel
        VARCHAR(24) status
        UUID assigned_membership_id
        TIMESTAMP last_message_at
    }
    CONVERSATION_PARTICIPANT {
        UUID id PK
        UUID conversation_id FK
        VARCHAR(24) participant_type
        UUID participant_ref
        TIMESTAMP joined_at
        TIMESTAMP left_at
    }
    MESSAGE {
        UUID id PK
        UUID conversation_id FK
        UUID sender_participant_id FK
        BIGINT sequence_no
        VARCHAR(24) message_type
        TEXT body
        TIMESTAMP created_at
    }
    MESSAGE_ATTACHMENT {
        UUID id PK
        UUID message_id FK
        VARCHAR(500) storage_ref
        VARCHAR(120) mime_type
        BIGINT size_bytes
    }
    MESSAGE_RECEIPT {
        UUID id PK
        UUID message_id FK
        UUID participant_id FK
        VARCHAR(20) receipt_type
        TIMESTAMP occurred_at
    }
    CONVERSATION_ASSIGNMENT {
        UUID id PK
        UUID conversation_id FK
        UUID assigned_to
        UUID assigned_by
        VARCHAR(255) reason
        TIMESTAMP assigned_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Descripción y regla |
|---|---|---|---|---|
| `CONVERSATION` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION` | `business_id` | `UUID` | FK | Tenant propietario; obligatorio en agregados multi-tenant. |
| `CONVERSATION` | `customer_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `CONVERSATION` | `channel` | `VARCHAR(30)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION` | `status` | `VARCHAR(24)` | — | Enum con transiciones válidas definidas por el ciclo de vida. |
| `CONVERSATION` | `assigned_membership_id` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `CONVERSATION` | `last_message_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `CONVERSATION_PARTICIPANT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION_PARTICIPANT` | `conversation_id` | `UUID` | FK | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `CONVERSATION_PARTICIPANT` | `participant_type` | `VARCHAR(24)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION_PARTICIPANT` | `participant_ref` | `UUID` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `CONVERSATION_PARTICIPANT` | `joined_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `CONVERSATION_PARTICIPANT` | `left_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `MESSAGE` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE` | `conversation_id` | `UUID` | FK | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `MESSAGE` | `sender_participant_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `MESSAGE` | `sequence_no` | `BIGINT` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE` | `message_type` | `VARCHAR(24)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE` | `body` | `TEXT` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE` | `created_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `MESSAGE_ATTACHMENT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE_ATTACHMENT` | `message_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `MESSAGE_ATTACHMENT` | `storage_ref` | `VARCHAR(500)` | — | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `MESSAGE_ATTACHMENT` | `mime_type` | `VARCHAR(120)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE_ATTACHMENT` | `size_bytes` | `BIGINT` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE_RECEIPT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE_RECEIPT` | `message_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `MESSAGE_RECEIPT` | `participant_id` | `UUID` | FK | Referencia estable; validar pertenencia y autorización sin asumir FK cross-domain. |
| `MESSAGE_RECEIPT` | `receipt_type` | `VARCHAR(20)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `MESSAGE_RECEIPT` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `CONVERSATION_ASSIGNMENT` | `id` | `UUID` | PK | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION_ASSIGNMENT` | `conversation_id` | `UUID` | FK | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |
| `CONVERSATION_ASSIGNMENT` | `assigned_to` | `UUID` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION_ASSIGNMENT` | `assigned_by` | `UUID` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION_ASSIGNMENT` | `reason` | `VARCHAR(255)` | — | Atributo del agregado; validar formato, longitud, obligatoriedad y política de retención. |
| `CONVERSATION_ASSIGNMENT` | `assigned_at` | `TIMESTAMP` | — | Timestamp UTC para ordenamiento, auditoría y reconstrucción temporal. |

### 17.3 Restricciones e índices candidatos

- Aislamiento tenant en cada consulta y comando; claves e índices deben incluir tenant cuando corresponda.
- Índices candidatos: (business_id, status, created_at), claves de agregado, secuencia de mensajes y referencias de origen.
- Aplicar restricciones de unicidad para número de pedido, secuencia de mensaje y deduplicación dentro del ámbito correcto.
- Para inventario, distinguir stock físico, reservado y disponible; no permitir actualizaciones silenciosas de saldo sin movimiento auditable.
- Para mensajería, preservar orden estable, idempotencia, recibos y autorización por participante; adjuntos mediante referencias a storage.
- Para pedidos, snapshots inmutables después de confirmación y cambios mediante historial/ajustes explícitos.
- Los nombres y tipos físicos definitivos requieren diseño técnico y aprobación independiente.