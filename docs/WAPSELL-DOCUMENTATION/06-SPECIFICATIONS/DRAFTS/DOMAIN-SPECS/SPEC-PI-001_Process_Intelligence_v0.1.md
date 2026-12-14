# WAPSELL — SPEC-PI-001
## Process Intelligence

| Campo | Valor |
|---|---|
| Identificador | `SPEC-PI-001` |
| Dominio | Process Intelligence |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Capturar eventos de proceso normalizados y producir métricas, diagnóstico y recomendaciones explicables.

## 2. Alcance funcional

**Incluye:** Cycle time, throughput, frecuencia, transiciones, retrabajo, fallas, SLA, predicción y drift.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Ingerir evento; validar esquema; correlacionar caso; calcular tiempos/transiciones; detectar desvíos; recomendar acción.

## 4. Ownership y límites de contexto

**Owner:** Process Intelligence es owner de modelos analíticos y hallazgos; los dominios fuente son owners de sus eventos de negocio y estados.

**Entidades conceptuales:** ProcessEvent, EventSchema, ProcessCase, ProcessMetric, BottleneckFinding, Recommendation.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Primero calidad del evento común; luego process mining/Markov/ML. No ejecutar acciones críticas automáticamente; recomendación con aprobación humana.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** RECEIVED → VALIDATED → CORRELATED → ANALYZED (o RECEIVED → REJECTED si el esquema es inválido); recommendation PROPOSED → APPROVED/REJECTED.

**Eventos de dominio candidatos:** PROCESS_EVENT_ACCEPTED, PROCESS_CASE_CORRELATED, BOTTLENECK_DETECTED, RECOMMENDATION_CREATED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): REPORTS_VIEW. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): PROCESS_INTELLIGENCE_VIEW, PROCESS_ANALYZE, RECOMMENDATION_APPROVE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-PI-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-PI-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-PI-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-PI-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-PI-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-PI-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-PI-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-PI-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-PI-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-PI-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-013, ADR-014.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-PI-001, INV-EVT-001, INV-EVT-002; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-013, ADR-014.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    EVENTSCHEMA ||--o{ PROCESSEVENT : valida
    PROCESSCASE ||--|{ PROCESSEVENT : agrupa
    PROCESSCASE ||--o{ PROCESSMETRIC : mide
    PROCESSMETRIC ||--o{ BOTTLENECKFINDING : detecta
    BOTTLENECKFINDING ||--o{ RECOMMENDATION : propone
    %% ProcessEvent usa el envelope común de ADR-013 y referencia la instancia BPM y el agregado fuente por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Ingerir evento]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[validar esquema]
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
    participant D as Process Intelligence Domain
    participant X as Dominios emisores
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
    state "Evento" as EV {
      [*] --> RECEIVED
      RECEIVED --> VALIDATED
      RECEIVED --> REJECTED : esquema inválido
      VALIDATED --> CORRELATED
      CORRELATED --> ANALYZED
      ANALYZED --> [*]
    }
    state "Recomendación" as REC {
      [*] --> PROPOSED
      PROPOSED --> APPROVED
      PROPOSED --> R_REJECTED
      APPROVED --> [*]
      R_REJECTED --> [*]
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Process Intelligence — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Process Intelligence", "Owner de capacidades y datos del dominio")
      System(neighbor, "Dominios emisores", "Dominios relacionados por contratos")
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
    title Process Intelligence — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Process Intelligence domain", "Domain component", "Reglas y agregados")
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
PROCESS_EVENT ||--o{ EVENT_ATTRIBUTE : has
PROCESS_CASE ||--o{ PROCESS_EVENT : consists_of
PROCESS_VARIANT ||--o{ PROCESS_CASE : classifies
PROCESS_METRIC }o--|| PROCESS_CASE : measures
PROCESS_CASE ||--o{ ANOMALY_FINDING : may_have
    PROCESS_EVENT {
        UUID id PK
        UUID business_id FK
        VARCHAR(140) process_instance_ref
        VARCHAR(80) entity_type
        VARCHAR(140) entity_id
        VARCHAR(100) event_type
        TIMESTAMP occurred_at
    }
    EVENT_ATTRIBUTE {
        UUID id PK
        UUID event_id FK
        VARCHAR(100) attribute_key
        VARCHAR(24) value_type
        TEXT value_text
    }
    PROCESS_CASE {
        UUID id PK
        UUID business_id FK
        VARCHAR(140) case_key
        VARCHAR(100) process_key
        TIMESTAMP started_at
        TIMESTAMP ended_at
        VARCHAR(40) outcome
    }
    PROCESS_VARIANT {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) process_key
        VARCHAR(128) variant_hash
        JSONB activity_sequence
        BIGINT sample_count
    }
    PROCESS_METRIC {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) process_key
        VARCHAR(100) metric_key
        DECIMAL(20,6) value
        TIMESTAMP window_start
        TIMESTAMP window_end
    }
    ANOMALY_FINDING {
        UUID id PK
        UUID business_id FK
        VARCHAR(140) case_ref
        VARCHAR(60) finding_type
        VARCHAR(20) severity
        TIMESTAMP detected_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Descripción / regla |
|---|---|---|---|---|
| `PROCESS_EVENT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_EVENT` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `PROCESS_EVENT` | `process_instance_ref` | `VARCHAR(140)` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PROCESS_EVENT` | `entity_type` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_EVENT` | `entity_id` | `VARCHAR(140)` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PROCESS_EVENT` | `event_type` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_EVENT` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `EVENT_ATTRIBUTE` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `EVENT_ATTRIBUTE` | `event_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `EVENT_ATTRIBUTE` | `attribute_key` | `VARCHAR(100)` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `EVENT_ATTRIBUTE` | `value_type` | `VARCHAR(24)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `EVENT_ATTRIBUTE` | `value_text` | `TEXT` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_CASE` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_CASE` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `PROCESS_CASE` | `case_key` | `VARCHAR(140)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_CASE` | `process_key` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_CASE` | `started_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `PROCESS_CASE` | `ended_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `PROCESS_CASE` | `outcome` | `VARCHAR(40)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_VARIANT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_VARIANT` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `PROCESS_VARIANT` | `process_key` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_VARIANT` | `variant_hash` | `VARCHAR(128)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_VARIANT` | `activity_sequence` | `JSONB` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_VARIANT` | `sample_count` | `BIGINT` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_METRIC` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_METRIC` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `PROCESS_METRIC` | `process_key` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_METRIC` | `metric_key` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_METRIC` | `value` | `DECIMAL(20,6)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `PROCESS_METRIC` | `window_start` | `TIMESTAMP` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PROCESS_METRIC` | `window_end` | `TIMESTAMP` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `ANOMALY_FINDING` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `ANOMALY_FINDING` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `ANOMALY_FINDING` | `case_ref` | `VARCHAR(140)` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `ANOMALY_FINDING` | `finding_type` | `VARCHAR(60)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `ANOMALY_FINDING` | `severity` | `VARCHAR(20)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `ANOMALY_FINDING` | `detected_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |

### 17.3 Integridad y consulta

- Aplicar aislamiento por business_id en consultas, comandos, exportaciones y agregaciones.
- Definir índices por tenant + claves de negocio + períodos temporales; particionamiento solo mediante decisión técnica posterior.
- Valores monetarios requieren moneda, precisión, redondeo y conciliación explícitos.
- Eventos de Process Intelligence deben ser append-only, correlacionables, versionados y deduplicables; preservar event time y ingestion time.
- Métricas deben registrar definición, ventana, unidad, fuente, versión de cálculo y tratamiento de datos incompletos.
- La información personal o financiera debe minimizarse y enmascararse en vistas analíticas cuando no sea necesaria.
- No convertir proyecciones analíticas en fuente de verdad transaccional.