# WAPSELL — SPEC-TEN-001
## Business & Tenancy

| Campo | Valor |
|---|---|
| Identificador | `SPEC-TEN-001` |
| Dominio | Business & Tenancy |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar empresas/negocios como unidades tenant, su identidad, ciclo de vida y contexto de aislamiento.

## 2. Alcance funcional

**Incluye:** Provisionamiento, configuración regional y de moneda (la configuración fiscal del emisor es de Billing, SPEC-BIL-001), dominios, preferencias, estado y retención.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Alta/provisión; configuración; activación/suspensión; cambio de contexto; cierre/retención.

## 4. Ownership y límites de contexto

**Owner:** Business/Tenancy es owner del Business (el tenant), de su ciclo de vida y de su configuración propia; Platform Administration gobierna planes, entitlements y soporte, y solicita suspensiones o reactivaciones por comando a este dominio.

**Entidades conceptuales:** Business (también llamado tenant; `businessId` es la clave de aislamiento), BusinessProfile, BusinessSetting, BusinessDomain.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Cada operación tenant-scoped debe derivar tenant desde contexto confiable, nunca desde un identificador no autorizado enviado por cliente. Separar Business de Brand y Platform.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** PENDING → ACTIVE → SUSPENDED → CLOSED; reapertura sujeta a política.

**Eventos de dominio candidatos:** BUSINESS_CREATED, BUSINESS_ACTIVATED, BUSINESS_SUSPENDED, BUSINESS_CONTEXT_SELECTED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): BRAND_MANAGE (solo Owner). Suspender o reactivar un Business es una acción de plataforma: PLATFORM_BUSINESSES_MANAGE (fuera de los roles de Membership). Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): BUSINESS_VIEW, BUSINESS_SETTINGS_MANAGE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-TEN-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-TEN-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-TEN-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-TEN-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-TEN-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-TEN-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-TEN-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-TEN-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-TEN-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-TEN-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-001, ADR-013, ADR-015; OR-B4-020.

**Fuentes de referencia (no son decisiones aprobadas):** `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md` (evidencia AS-IS).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-SEC-001, INV-SEC-003; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-001, ADR-013, ADR-015; OR-B4-020. Fuentes de referencia: `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md` (evidencia AS-IS).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    BUSINESS ||--|| BUSINESSPROFILE : describe
    BUSINESS ||--o{ BUSINESSSETTING : configura
    BUSINESS ||--o{ BUSINESSDOMAIN : publica
    %% Tenant es el rol técnico del Business (businessId), no una entidad separada.
    %% El perfil fiscal del emisor (CUIT, condición IVA, puntos de venta) es de Billing y referencia Business por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Alta/provisión]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[configuración]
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
    participant D as Business & Tenancy Domain
    participant X as Platform Administration / IAM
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
    [*] --> PENDING
    PENDING --> ACTIVE
    ACTIVE --> SUSPENDED : solicitud de Platform o del Owner
    SUSPENDED --> ACTIVE : reactivar
    ACTIVE --> CLOSED
    SUSPENDED --> CLOSED
    CLOSED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Business & Tenancy — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Business & Tenancy", "Owner de capacidades y datos del dominio")
      System(neighbor, "Platform Administration / IAM", "Dominios relacionados por contratos")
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
    title Business & Tenancy — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Business & Tenancy domain", "Domain component", "Reglas y agregados")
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

> Propuesta de modelo lógico. No representa tablas actuales ni autoriza cambios físicos. Los campos de tenant, negocio y cuenta deben alinearse con la identidad/tenancy aprobada; no se deben crear identidades duplicadas por conveniencia.

### 17.1 ERD detallado con campos, tipos y claves
```mermaid
erDiagram
TENANT ||--o{ TENANT_CONFIGURATION : configures
TENANT ||--o{ TENANT_DOMAIN : resolves
TENANT ||--o{ TENANT_FEATURE : enables
TENANT ||--o{ TENANT_QUOTA : limits
TENANT ||--o{ TENANT_LIFECYCLE_EVENT : records
    TENANT {
        UUID id PK
        VARCHAR(80) key
        VARCHAR(160) display_name
        VARCHAR(24) status
        TIMESTAMP created_at
    }
    TENANT_CONFIGURATION {
        UUID id PK
        UUID tenant_id FK
        VARCHAR(100) config_key
        JSONB config_value
        INTEGER version
    }
    TENANT_DOMAIN {
        UUID id PK
        UUID tenant_id FK
        VARCHAR(255) hostname
        VARCHAR(24) verification_status
        TIMESTAMP verified_at
    }
    TENANT_FEATURE {
        UUID id PK
        UUID tenant_id FK
        VARCHAR(100) feature_key
        BOOLEAN enabled
        TIMESTAMP effective_from
        TIMESTAMP effective_to
    }
    TENANT_QUOTA {
        UUID id PK
        UUID tenant_id FK
        VARCHAR(80) resource_key
        DECIMAL(20,4) limit_value
        VARCHAR(24) period
    }
    TENANT_LIFECYCLE_EVENT {
        UUID id PK
        UUID tenant_id FK
        VARCHAR(80) event_type
        UUID actor_ref
        TIMESTAMP occurred_at
        VARCHAR(255) reason
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / validación |
|---|---|---|---|---|
| `TENANT` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT` | `key` | `VARCHAR(80)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT` | `display_name` | `VARCHAR(160)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT` | `status` | `VARCHAR(24)` | — | Estado gobernado por lifecycle y transiciones explícitas. |
| `TENANT` | `created_at` | `TIMESTAMP` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `TENANT_CONFIGURATION` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_CONFIGURATION` | `tenant_id` | `UUID` | FK | Identificador del tenant; validar aislamiento en toda lectura y escritura. |
| `TENANT_CONFIGURATION` | `config_key` | `VARCHAR(100)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_CONFIGURATION` | `config_value` | `JSONB` | — | Configuración estructurada y versionada; validar schema y scope. |
| `TENANT_CONFIGURATION` | `version` | `INTEGER` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_DOMAIN` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_DOMAIN` | `tenant_id` | `UUID` | FK | Identificador del tenant; validar aislamiento en toda lectura y escritura. |
| `TENANT_DOMAIN` | `hostname` | `VARCHAR(255)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_DOMAIN` | `verification_status` | `VARCHAR(24)` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `TENANT_DOMAIN` | `verified_at` | `TIMESTAMP` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `TENANT_FEATURE` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_FEATURE` | `tenant_id` | `UUID` | FK | Identificador del tenant; validar aislamiento en toda lectura y escritura. |
| `TENANT_FEATURE` | `feature_key` | `VARCHAR(100)` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `TENANT_FEATURE` | `enabled` | `BOOLEAN` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_FEATURE` | `effective_from` | `TIMESTAMP` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_FEATURE` | `effective_to` | `TIMESTAMP` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_QUOTA` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_QUOTA` | `tenant_id` | `UUID` | FK | Identificador del tenant; validar aislamiento en toda lectura y escritura. |
| `TENANT_QUOTA` | `resource_key` | `VARCHAR(80)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_QUOTA` | `limit_value` | `DECIMAL(20,4)` | — | Valor decimal con moneda/unidad y precisión explícita. |
| `TENANT_QUOTA` | `period` | `VARCHAR(24)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_LIFECYCLE_EVENT` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_LIFECYCLE_EVENT` | `tenant_id` | `UUID` | FK | Identificador del tenant; validar aislamiento en toda lectura y escritura. |
| `TENANT_LIFECYCLE_EVENT` | `event_type` | `VARCHAR(80)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `TENANT_LIFECYCLE_EVENT` | `actor_ref` | `UUID` | — | Referencia estable; validar integridad y autorización. |
| `TENANT_LIFECYCLE_EVENT` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `TENANT_LIFECYCLE_EVENT` | `reason` | `VARCHAR(255)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |

### 17.3 Reglas de integridad, índices y aislamiento

- Toda entidad tenant-scoped debe incluir tenant scope explícito o derivarlo de una relación validada; nunca confiar en el tenant enviado por el cliente sin verificar membership/contexto.
- Definir unicidad de claves públicas, hostnames, números de operación y códigos dentro del ámbito correcto.
- Índices candidatos: tenant_id + status, tenant_id + key, hostname normalizado y fechas de lifecycle.
- Las operaciones sensibles (suspensión, reactivación, cambio de plan, devolución, anulación) requieren actor, motivo, timestamp y audit trail.
- Los snapshots comerciales deben conservar precios, descripciones y condiciones aceptadas al momento de la operación.
- Las referencias cross-domain no deben crear dependencias físicas entre bounded contexts sin decisión arquitectónica.