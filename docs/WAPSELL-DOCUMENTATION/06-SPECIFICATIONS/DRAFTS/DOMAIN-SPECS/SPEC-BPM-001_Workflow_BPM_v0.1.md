# WAPSELL — SPEC-BPM-001
## Workflow & BPM

| Campo | Valor |
|---|---|
| Identificador | `SPEC-BPM-001` |
| Dominio | Workflow & BPM |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Modelar y coordinar procesos de negocio, versiones, tareas y reglas de orquestación sin reemplazar invariantes de dominio.

## 2. Alcance funcional

**Incluye:** Modelado BPMN, versionado, tareas humanas, timers, gateways, errores, compensación, SLA y trazabilidad.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Diseñar/versionar proceso; iniciar instancia; ejecutar tarea; evaluar gateway; suspender/reanudar; compensar; migrar versión.

## 4. Ownership y límites de contexto

**Owner:** Workflow es owner de definiciones e instancias de proceso; los dominios son owners de sus agregados de negocio y de los comandos que los modifican.

**Entidades conceptuales:** ProcessDefinition, ProcessVersion, ProcessInstance, ActivityInstance, Task, Timer, GatewayDecision.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. BPMN 2.0 es objetivo progresivo. No se autoriza introducir motor ni tablas bajo el plan de modernización vigente sin enmienda específica. Los dominios conservan validación transaccional.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DRAFT → PUBLISHED → RETIRED; instancia RUNNING ⇄ WAITING; RUNNING/WAITING → SUSPENDED → RUNNING (reanudar); RUNNING → COMPLETED/FAILED/CANCELLED; SUSPENDED → CANCELLED.

**Eventos de dominio candidatos:** PROCESS_STARTED, ACTIVITY_COMPLETED, TASK_ASSIGNED, PROCESS_SUSPENDED, PROCESS_RESUMED, PROCESS_COMPLETED, PROCESS_FAILED, PROCESS_CANCELLED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Ningún permiso del catálogo canónico aprobado cubre todavía este dominio. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): PROCESS_DESIGN, PROCESS_PUBLISH, TASK_EXECUTE, PROCESS_ADMIN. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-BPM-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-BPM-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-BPM-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-BPM-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-BPM-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-BPM-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-BPM-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-BPM-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-BPM-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-BPM-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-013, ADR-014.

**Fuentes de referencia (no son decisiones aprobadas):** Plan Maestro §9 (fuente externa, no versionada en este repositorio); Process Platform D2/D3 (`DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`, `DRAFTS/02-*`).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-EVT-001, INV-EVT-002, INV-PI-001; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-013, ADR-014. Fuentes de referencia: Plan Maestro §9 (fuente externa, no versionada en este repositorio); Process Platform D2/D3 (`DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`, `DRAFTS/02-*`).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    PROCESSDEFINITION ||--|{ PROCESSVERSION : versiona
    PROCESSVERSION ||--o{ PROCESSINSTANCE : instancia
    PROCESSINSTANCE ||--|{ ACTIVITYINSTANCE : ejecuta
    ACTIVITYINSTANCE |o--o| TASK : tarea_humana
    ACTIVITYINSTANCE |o--o{ TIMER : programa
    ACTIVITYINSTANCE |o--o{ GATEWAYDECISION : decide
    %% Las instancias referencian agregados de dominio por ID y los modifican solo por comandos del dominio owner.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Diseñar/versionar proceso]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[iniciar instancia]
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
    participant D as Workflow & BPM Domain
    participant X as Servicios de dominio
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
    state "Definición (ProcessVersion)" as DEF {
      [*] --> DRAFT
      DRAFT --> PUBLISHED
      PUBLISHED --> RETIRED
      RETIRED --> [*]
    }
    state "Instancia (ProcessInstance)" as INST {
      [*] --> RUNNING
      RUNNING --> WAITING : espera tarea o timer
      WAITING --> RUNNING
      RUNNING --> SUSPENDED : suspender
      WAITING --> SUSPENDED : suspender
      SUSPENDED --> RUNNING : reanudar
      RUNNING --> COMPLETED
      RUNNING --> FAILED
      RUNNING --> CANCELLED
      SUSPENDED --> CANCELLED
      COMPLETED --> [*]
      FAILED --> [*]
      CANCELLED --> [*]
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Workflow & BPM — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Workflow & BPM", "Owner de capacidades y datos del dominio")
      System(neighbor, "Servicios de dominio", "Dominios relacionados por contratos")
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
    title Workflow & BPM — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Workflow & BPM domain", "Domain component", "Reglas y agregados")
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

> Este anexo amplía el ERD resumido de la sección 16.1. Los nombres y tipos son propuestas lógicas para análisis; no describen el schema Prisma actual ni autorizan DDL/migraciones. Los campos `business_id` representan el contexto tenant cuando aplique; su forma definitiva depende de las decisiones de identidad/tenancy vigentes.

### 17.1 ERD con atributos, claves y relaciones
```mermaid
erDiagram
PROCESS_DEFINITION ||--|{ PROCESS_VERSION : versions
PROCESS_VERSION ||--o{ PROCESS_INSTANCE : instantiates
PROCESS_INSTANCE ||--o{ ACTIVITY_INSTANCE : executes
ACTIVITY_INSTANCE ||--o| USER_TASK : may_create
PROCESS_INSTANCE ||--o{ PROCESS_EVENT : records
    PROCESS_DEFINITION {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) key
        VARCHAR(160) name
        VARCHAR(20) status
    }
    PROCESS_VERSION {
        UUID id PK
        UUID definition_id FK
        INTEGER version
        TEXT bpmn_xml
        TIMESTAMP published_at
    }
    PROCESS_INSTANCE {
        UUID id PK
        UUID business_id FK
        UUID version_id FK
        VARCHAR(120) business_ref
        VARCHAR(24) status
        TIMESTAMP started_at
        TIMESTAMP ended_at
    }
    ACTIVITY_INSTANCE {
        UUID id PK
        UUID instance_id FK
        VARCHAR(120) activity_key
        VARCHAR(24) status
        TIMESTAMP started_at
        TIMESTAMP ended_at
    }
    USER_TASK {
        UUID id PK
        UUID activity_id FK
        UUID assignee_membership_id
        TIMESTAMP due_at
        VARCHAR(24) status
    }
    PROCESS_EVENT {
        UUID id PK
        UUID instance_id FK
        VARCHAR(100) event_type
        TIMESTAMP occurred_at
        UUID correlation_id
    }
```

### 17.2 Diccionario de entidades y campos

| Entidad | Campo | Tipo lógico | Clave | Regla / significado |
|---|---|---|---|---|
| `PROCESS_DEFINITION` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_DEFINITION` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `PROCESS_DEFINITION` | `key` | `VARCHAR(100)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_DEFINITION` | `name` | `VARCHAR(160)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_DEFINITION` | `status` | `VARCHAR(20)` | — | Estado controlado por transiciones explícitas. |
| `PROCESS_VERSION` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_VERSION` | `definition_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `PROCESS_VERSION` | `version` | `INTEGER` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_VERSION` | `bpmn_xml` | `TEXT` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_VERSION` | `published_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `PROCESS_INSTANCE` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_INSTANCE` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `PROCESS_INSTANCE` | `version_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `PROCESS_INSTANCE` | `business_ref` | `VARCHAR(120)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_INSTANCE` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones explícitas. |
| `PROCESS_INSTANCE` | `started_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `PROCESS_INSTANCE` | `ended_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `ACTIVITY_INSTANCE` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACTIVITY_INSTANCE` | `instance_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `ACTIVITY_INSTANCE` | `activity_key` | `VARCHAR(120)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACTIVITY_INSTANCE` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones explícitas. |
| `ACTIVITY_INSTANCE` | `started_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `ACTIVITY_INSTANCE` | `ended_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `USER_TASK` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `USER_TASK` | `activity_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `USER_TASK` | `assignee_membership_id` | `UUID` | — | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `USER_TASK` | `due_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `USER_TASK` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones explícitas. |
| `PROCESS_EVENT` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_EVENT` | `instance_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `PROCESS_EVENT` | `event_type` | `VARCHAR(100)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `PROCESS_EVENT` | `occurred_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `PROCESS_EVENT` | `correlation_id` | `UUID` | — | Referencia estable al agregado relacionado; integridad y ownership por contrato. |

### 17.3 Restricciones de integridad y persistencia

- Toda clave primaria debe ser estable y no reutilizable; tipo UUID es una propuesta lógica, no una afirmación sobre la implementación actual.
- Las claves foráneas internas deben permanecer dentro del mismo contexto de negocio cuando la entidad sea tenant-scoped; usar claves compuestas o validación equivalente según el modelo aprobado.
- Definir índices para claves de búsqueda, filtros por tenant, estados y fechas de consulta; no crear índices sin patrón de acceso documentado.
- Los importes requieren moneda explícita y reglas de redondeo; no usar tipos de punto flotante binario para dinero.
- Los registros confirmados deben preservar historial; corregir mediante reversa/compensación cuando corresponda.
- Los campos de auditoría mínimos (`created_at`, `updated_at`, `created_by`, `updated_by`, `version`) se incorporarán según estándar de persistencia aprobado, sin duplicar mecanismos existentes.
- Las relaciones con dominios externos son referencias contractuales; no implican FK física ni escritura directa.