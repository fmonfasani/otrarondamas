# WAPSELL — SPEC-RPT-001
## Reporting & Analytics

| Campo | Valor |
|---|---|
| Identificador | `SPEC-RPT-001` |
| Dominio | Reporting & Analytics |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Proveer consultas, indicadores y modelos de lectura sobre datos de dominios, respetando semántica y permisos.

## 2. Alcance funcional

**Incluye:** Ventas, facturación (comprobantes autorizados, prefacturas abiertas, libro IVA ventas como vista de Billing), margen, inventario, compras, caja, deuda, fulfillment, atención, procesos y plataforma.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Definir métrica; construir proyección; consultar dashboard; exportar; auditar acceso; recalcular/reconciliar.

## 4. Ownership y límites de contexto

**Owner:** Cada dominio es owner de su dato; Reporting es owner de definiciones de métricas y proyecciones de lectura.

**Entidades conceptuales:** ReportDefinition, MetricDefinition, Dashboard, ReadModel, Aggregation, ExportJob.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Reporting no es owner de transacciones. Métricas deben referenciar definiciones y fuentes; diferenciar dato operacional, financiero y fiscal.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** SCHEDULED/REQUESTED → RUNNING → COMPLETED/FAILED; read models versionados.

**Eventos de dominio candidatos:** REPORT_GENERATED, EXPORT_REQUESTED, AGGREGATION_REFRESHED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): REPORTS_VIEW, AUDIT_VIEW_OWN, AUDIT_VIEW_ALL. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): REPORTS_EXPORT, METRIC_MANAGE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-RPT-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-RPT-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-RPT-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-RPT-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-RPT-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-RPT-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-RPT-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-RPT-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-RPT-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-RPT-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-013, ADR-015.

**Fuentes de referencia (no son decisiones aprobadas):** `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/ASIS-TECHNICAL-INVENTORY.md` (evidencia AS-IS).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-EVT-001, INV-SEC-001; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-013, ADR-015. Fuentes de referencia: `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/ASIS-TECHNICAL-INVENTORY.md` (evidencia AS-IS).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    METRICDEFINITION }o--o{ REPORTDEFINITION : compone
    REPORTDEFINITION }o--o{ DASHBOARD : publica
    READMODEL ||--o{ AGGREGATION : agrega
    METRICDEFINITION }o--|| READMODEL : lee
    REPORTDEFINITION ||--o{ EXPORTJOB : exporta
    %% Los ReadModel se alimentan de eventos de los dominios owners; no escriben datos transaccionales.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Definir métrica]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[construir proyección]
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
    participant D as Reporting & Analytics Domain
    participant X as Dominios owners de datos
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
    [*] --> SCHEDULED
    [*] --> REQUESTED
    SCHEDULED --> RUNNING
    REQUESTED --> RUNNING
    RUNNING --> COMPLETED
    RUNNING --> FAILED
    FAILED --> REQUESTED : reintento
    COMPLETED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Reporting & Analytics — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Reporting & Analytics", "Owner de capacidades y datos del dominio")
      System(neighbor, "Dominios owners de datos", "Dominios relacionados por contratos")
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
    title Reporting & Analytics — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Reporting & Analytics domain", "Domain component", "Reglas y agregados")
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
REPORT_DEFINITION ||--o{ REPORT_RUN : runs
DASHBOARD ||--o{ DASHBOARD_WIDGET : contains
METRIC_DEFINITION ||--o{ ANALYTIC_SNAPSHOT : materializes
    REPORT_DEFINITION {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) key
        VARCHAR(160) name
        INTEGER definition_version
        VARCHAR(24) status
    }
    REPORT_RUN {
        UUID id PK
        UUID definition_id FK
        UUID requested_by
        JSONB parameters
        VARCHAR(24) status
        TIMESTAMP started_at
        TIMESTAMP completed_at
    }
    DASHBOARD {
        UUID id PK
        UUID business_id FK
        VARCHAR(160) name
        VARCHAR(24) visibility
        UUID owner_ref
    }
    DASHBOARD_WIDGET {
        UUID id PK
        UUID dashboard_id FK
        UUID report_ref
        JSONB position
        VARCHAR(40) visualization
    }
    METRIC_DEFINITION {
        UUID id PK
        VARCHAR(100) metric_key
        INTEGER formula_version
        VARCHAR(40) unit
        VARCHAR(60) source_domain
        TEXT definition
    }
    ANALYTIC_SNAPSHOT {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) metric_key
        VARCHAR(120) dimension_key
        TIMESTAMP period_start
        TIMESTAMP period_end
        DECIMAL(20,6) value
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / regla |
|---|---|---|---|---|
| `REPORT_DEFINITION` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `REPORT_DEFINITION` | `business_id` | `UUID` | FK | Scope de negocio/tenant; aplicar aislamiento y autorización. |
| `REPORT_DEFINITION` | `key` | `VARCHAR(100)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `REPORT_DEFINITION` | `name` | `VARCHAR(160)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `REPORT_DEFINITION` | `definition_version` | `INTEGER` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `REPORT_DEFINITION` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `REPORT_RUN` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `REPORT_RUN` | `definition_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `REPORT_RUN` | `requested_by` | `UUID` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `REPORT_RUN` | `parameters` | `JSONB` | — | Definición estructurada/versionada; validar esquema y permisos. |
| `REPORT_RUN` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `REPORT_RUN` | `started_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `REPORT_RUN` | `completed_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `DASHBOARD` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `DASHBOARD` | `business_id` | `UUID` | FK | Scope de negocio/tenant; aplicar aislamiento y autorización. |
| `DASHBOARD` | `name` | `VARCHAR(160)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `DASHBOARD` | `visibility` | `VARCHAR(24)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `DASHBOARD` | `owner_ref` | `UUID` | — | Referencia estable; no asumir ownership de entidad externa. |
| `DASHBOARD_WIDGET` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `DASHBOARD_WIDGET` | `dashboard_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `DASHBOARD_WIDGET` | `report_ref` | `UUID` | — | Referencia estable; no asumir ownership de entidad externa. |
| `DASHBOARD_WIDGET` | `position` | `JSONB` | — | Definición estructurada/versionada; validar esquema y permisos. |
| `DASHBOARD_WIDGET` | `visualization` | `VARCHAR(40)` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `METRIC_DEFINITION` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `METRIC_DEFINITION` | `metric_key` | `VARCHAR(100)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `METRIC_DEFINITION` | `formula_version` | `INTEGER` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `METRIC_DEFINITION` | `unit` | `VARCHAR(40)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `METRIC_DEFINITION` | `source_domain` | `VARCHAR(60)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `METRIC_DEFINITION` | `definition` | `TEXT` | — | Definición estructurada/versionada; validar esquema y permisos. |
| `ANALYTIC_SNAPSHOT` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ANALYTIC_SNAPSHOT` | `business_id` | `UUID` | FK | Scope de negocio/tenant; aplicar aislamiento y autorización. |
| `ANALYTIC_SNAPSHOT` | `metric_key` | `VARCHAR(100)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ANALYTIC_SNAPSHOT` | `dimension_key` | `VARCHAR(120)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ANALYTIC_SNAPSHOT` | `period_start` | `TIMESTAMP` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ANALYTIC_SNAPSHOT` | `period_end` | `TIMESTAMP` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ANALYTIC_SNAPSHOT` | `value` | `DECIMAL(20,6)` | — | Valor numérico con unidad/moneda y precisión explícita. |

### 17.3 Integridad, seguridad y rendimiento

- Las definiciones de métricas y reportes deben versionarse; un resultado histórico debe identificar la versión aplicada.
- Consultas y snapshots deben respetar tenant, rol, permisos de campo y políticas de datos sensibles.
- Índices candidatos: tenant + report key/status, run timestamps, metric key + período y referencias de dashboard.
- Los snapshots analíticos deben registrar fuente, ventana temporal, unidad y frescura; no son registros transaccionales.
- Los importes y métricas numéricas deben conservar unidad/moneda y precisión; evitar agregaciones de monedas distintas sin conversión explícita.
- Configuración de plataforma y settings requieren scope explícito (global, tenant, negocio) y precedencia definida.
- Auditoría de administración debe ser append-only y proteger secretos y datos personales.