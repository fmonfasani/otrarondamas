# WAPSELL — SPEC-ORG-001
## Organization

| Campo | Valor |
|---|---|
| Identificador | `SPEC-ORG-001` |
| Dominio | Organization |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Gestionar estructura organizativa, colaboradores, equipos, asignaciones y responsabilidades operativas dentro del negocio.

## 2. Alcance funcional

**Incluye:** Equipos, puestos, legajos, documentos, asignaciones, cobertura y transferencia de pendientes.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Invitar colaborador; incorporar; asignar equipo/rol; transferir tareas; suspender/baja; consultar legajo.

## 4. Ownership y límites de contexto

**Owner:** Organization es owner de equipos, legajos y asignaciones; IAM es owner de Membership/roles/permisos.

**Entidades conceptuales:** Team, TeamMembership, StaffProfile, StaffDocument, WorkAssignment.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Membership define participación y autorización; Organization organiza el trabajo. No duplicar roles ni permisos como fuente paralela. La invitación la emite IAM (Invitation); el estado INVITED del legajo refleja esa invitación y no crea una segunda.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** INVITED → ACTIVE → SUSPENDED → OFFBOARDED; Assignment OPEN → ACCEPTED → TRANSFERRED/COMPLETED.

**Eventos de dominio candidatos:** TEAM_CREATED, STAFF_ONBOARDED, STAFF_ASSIGNED, WORK_TRANSFERRED, STAFF_OFFBOARDED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): USERS_VIEW, USERS_MANAGE (legajo del colaborador, OR-B4-027). Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): TEAM_MANAGE, WORK_TRANSFER. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-ORG-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-ORG-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-ORG-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-ORG-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-ORG-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-ORG-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-ORG-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-ORG-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-ORG-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-ORG-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-001, ADR-014; OR-B4-006, OR-B4-027.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-TEAM-001 (`WAPSELL_SPEC-TEAM-001`, Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-SEC-002, INV-SEC-004; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-001, ADR-014; OR-B4-006, OR-B4-027. Fuentes de referencia: SRC-TEAM-001 (`WAPSELL_SPEC-TEAM-001`, Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    TEAM ||--o{ TEAMMEMBERSHIP : integra
    STAFFPROFILE ||--o{ TEAMMEMBERSHIP : pertenece
    STAFFPROFILE ||--o{ STAFFDOCUMENT : legajo
    STAFFPROFILE ||--o{ WORKASSIGNMENT : recibe
    TEAM |o--o{ WORKASSIGNMENT : cola
    %% StaffProfile referencia la Membership de IAM por ID. TeamMembership es pertenencia a un equipo, no autorización.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Invitar colaborador]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[incorporar]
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
    participant D as Organization Domain
    participant X as IAM / Workflow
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
    state "Colaborador (StaffProfile)" as STAFF {
      [*] --> INVITED
      INVITED --> ACTIVE
      ACTIVE --> SUSPENDED
      SUSPENDED --> ACTIVE : reactivar
      ACTIVE --> OFFBOARDED
      SUSPENDED --> OFFBOARDED
      OFFBOARDED --> [*]
    }
    state "Asignación (WorkAssignment)" as WA {
      [*] --> OPEN
      OPEN --> ACCEPTED
      ACCEPTED --> TRANSFERRED
      ACCEPTED --> COMPLETED
      TRANSFERRED --> [*]
      COMPLETED --> [*]
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Organization — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Organization", "Owner de capacidades y datos del dominio")
      System(neighbor, "IAM / Workflow", "Dominios relacionados por contratos")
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
    title Organization — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Organization domain", "Domain component", "Reglas y agregados")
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

> Las entidades y atributos siguientes son una propuesta de diseño lógico. No son schema físico ni evidencia de implementación. Los datos de otros dominios se consumen mediante referencias/eventos, respetando su ownership.

### 17.1 ERD con campos y claves
```mermaid
erDiagram
BUSINESS ||--o{ BUSINESS_UNIT : organizes
BUSINESS_UNIT ||--o{ BUSINESS_UNIT : parent_of
BUSINESS ||--o{ BUSINESS_LOCATION : operates
BUSINESS_LOCATION ||--o{ BUSINESS_ADDRESS : located_at
BUSINESS ||--o{ BUSINESS_SETTING : configures
BUSINESS ||--o| BUSINESS_BRANDING : presents
    BUSINESS {
        UUID id PK
        VARCHAR(200) legal_name
        VARCHAR(160) display_name
        VARCHAR(40) tax_identifier
        VARCHAR(24) status
        TIMESTAMP created_at
    }
    BUSINESS_UNIT {
        UUID id PK
        UUID business_id FK
        UUID parent_id FK
        VARCHAR(40) code
        VARCHAR(140) name
        VARCHAR(40) unit_type
    }
    BUSINESS_LOCATION {
        UUID id PK
        UUID business_id FK
        UUID unit_id FK
        VARCHAR(140) name
        VARCHAR(64) timezone
        VARCHAR(24) status
    }
    BUSINESS_ADDRESS {
        UUID id PK
        UUID business_id FK
        UUID location_id FK
        CHAR(2) country_code
        VARCHAR(100) region
        VARCHAR(100) city
        VARCHAR(20) postal_code
    }
    BUSINESS_SETTING {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) setting_key
        JSONB value
        TIMESTAMP updated_at
    }
    BUSINESS_BRANDING {
        UUID id PK
        UUID business_id FK
        VARCHAR(500) logo_ref
        VARCHAR(20) primary_color
        VARCHAR(80) public_handle
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Descripción / regla |
|---|---|---|---|---|
| `BUSINESS` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS` | `legal_name` | `VARCHAR(200)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS` | `display_name` | `VARCHAR(160)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS` | `tax_identifier` | `VARCHAR(40)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `BUSINESS` | `created_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `BUSINESS_UNIT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_UNIT` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `BUSINESS_UNIT` | `parent_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `BUSINESS_UNIT` | `code` | `VARCHAR(40)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_UNIT` | `name` | `VARCHAR(140)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_UNIT` | `unit_type` | `VARCHAR(40)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_LOCATION` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_LOCATION` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `BUSINESS_LOCATION` | `unit_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `BUSINESS_LOCATION` | `name` | `VARCHAR(140)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_LOCATION` | `timezone` | `VARCHAR(64)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_LOCATION` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `BUSINESS_ADDRESS` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_ADDRESS` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `BUSINESS_ADDRESS` | `location_id` | `UUID` | FK | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `BUSINESS_ADDRESS` | `country_code` | `CHAR(2)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_ADDRESS` | `region` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_ADDRESS` | `city` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_ADDRESS` | `postal_code` | `VARCHAR(20)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_SETTING` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_SETTING` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `BUSINESS_SETTING` | `setting_key` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_SETTING` | `value` | `JSONB` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `BUSINESS_SETTING` | `updated_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `BUSINESS_BRANDING` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_BRANDING` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `BUSINESS_BRANDING` | `logo_ref` | `VARCHAR(500)` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `BUSINESS_BRANDING` | `primary_color` | `VARCHAR(20)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `BUSINESS_BRANDING` | `public_handle` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |

### 17.3 Integridad y consulta

- Aplicar aislamiento por business_id en consultas, comandos, exportaciones y agregaciones.
- Definir índices por tenant + claves de negocio + períodos temporales; particionamiento solo mediante decisión técnica posterior.
- Valores monetarios requieren moneda, precisión, redondeo y conciliación explícitos.
- Eventos de Process Intelligence deben ser append-only, correlacionables, versionados y deduplicables; preservar event time y ingestion time.
- Métricas deben registrar definición, ventana, unidad, fuente, versión de cálculo y tratamiento de datos incompletos.
- La información personal o financiera debe minimizarse y enmascararse en vistas analíticas cuando no sea necesaria.
- No convertir proyecciones analíticas en fuente de verdad transaccional.