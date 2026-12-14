# WAPSELL — SPEC-CUS-001
## Customers

| Campo | Valor |
|---|---|
| Identificador | `SPEC-CUS-001` |
| Dominio | Customers |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar identidad comercial de clientes y relación CRM con el negocio.

## 2. Alcance funcional

**Incluye:** Perfil, contactos, direcciones, etiquetas, actividad, tareas, historial referenciado, fidelización y consentimientos.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Alta/importación; deduplicar; vincular identidad; segmentar; registrar interacción/tarea; actualizar consentimiento; consultar historial.

## 4. Ownership y límites de contexto

**Owner:** Customers owns customer profile/CRM interactions; AR owns balances/debts; Messaging owns conversation history.

**Entidades conceptuales:** Customer, CustomerIdentity, CustomerAddress, CustomerLabel, CustomerActivity, CRMTask, Consent.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Cliente no es User ni Membership. CRM no es owner de conversaciones, pedidos, pagos ni cuentas por cobrar. Datos financieros se consultan desde AR.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** LEAD/PROSPECT → CUSTOMER → INACTIVE/ARCHIVED; identidad y consentimiento como dimensiones separadas..

**Eventos de dominio candidatos:** CUSTOMER_CREATED, CUSTOMER_MERGED, CUSTOMER_UPDATED, CONSENT_CHANGED, CRM_TASK_CREATED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos candidatos: CUSTOMER_VIEW, CUSTOMER_MANAGE, CUSTOMER_EXPORT, CONSENT_MANAGE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-CUS-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-CUS-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-CUS-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-CUS-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-CUS-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-CUS-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-CUS-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-CUS-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-CUS-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-CUS-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** SPEC-CUS-CRM-001; ADR-011, ADR-013.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0: catálogo de 20 dominios y plantilla de 18 secciones.
- Decision Register: `07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md`.
- AS-IS: `../05-ASIS/` y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: `../05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.
- Invariantes transversales: `../05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md`.
- Ownership: `../04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md`.
- Fuentes especializadas: SPEC-CUS-CRM-001; ADR-011, ADR-013.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    CUSTOMER ||--o{ CUSTOMERPROFILE : conceptual_association
    CUSTOMERPROFILE ||--o{ CUSTOMERADDRESS : conceptual_association
    CUSTOMERADDRESS ||--o{ CUSTOMERCONSENT : conceptual_association
    CUSTOMERCONSENT ||--o{ CUSTOMERSEGMENT : conceptual_association
    CUSTOMERSEGMENT ||--o{ CUSTOMERACCOUNTREFERENCE : conceptual_association
    CUSTOMERACCOUNTREFERENCE ||--o{ CUSTOMER : conceptual_association
    %% Candidate relationships; validate cardinality and ownership.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Registrar/identificar]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[actualizar perfil]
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
    participant D as Customers Domain
    participant X as Messaging / Sales / Orders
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
    [*] --> PROSPECT
    PROSPECT --> ACTIVE
    ACTIVE --> INACTIVE___BLOCKED
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Customers — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Customers", "Owner de capacidades y datos del dominio")
      System(neighbor, "Messaging / Sales / Orders", "Dominios relacionados por contratos")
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
    title Customers — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Customers domain", "Domain component", "Reglas y agregados")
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
CUSTOMER ||--o{ CUSTOMER_ADDRESS : has
CUSTOMER ||--o{ CUSTOMER_LABEL_ASSIGNMENT : tagged_by
CUSTOMER_LABEL ||--o{ CUSTOMER_LABEL_ASSIGNMENT : assigns
CUSTOMER ||--o{ CUSTOMER_INTERACTION : interacts
CUSTOMER ||--o{ CUSTOMER_CONSENT : grants
    CUSTOMER {
        UUID id PK
        UUID business_id FK
        VARCHAR(20) customer_type
        VARCHAR(180) display_name
        VARCHAR(254) email
        VARCHAR(40) phone
        VARCHAR(20) status
    }
    CUSTOMER_ADDRESS {
        UUID id PK
        UUID customer_id FK
        VARCHAR(60) label
        VARCHAR(180) street
        VARCHAR(100) city
        VARCHAR(20) postal_code
        BOOLEAN is_default
    }
    CUSTOMER_LABEL {
        UUID id PK
        UUID business_id FK
        VARCHAR(80) name
        VARCHAR(20) color
    }
    CUSTOMER_LABEL_ASSIGNMENT {
        UUID id PK
        UUID customer_id FK
        UUID label_id FK
        TIMESTAMP assigned_at
    }
    CUSTOMER_INTERACTION {
        UUID id PK
        UUID customer_id FK
        VARCHAR(40) channel
        VARCHAR(120) interaction_ref
        TIMESTAMP occurred_at
    }
    CUSTOMER_CONSENT {
        UUID id PK
        UUID customer_id FK
        VARCHAR(80) purpose
        VARCHAR(20) status
        TIMESTAMP captured_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición y validación |
|---|---|---|---|---|
| `CUSTOMER` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER` | `business_id` | `UUID` | FK | Tenant/negocio propietario; validar scope en servidor. |
| `CUSTOMER` | `customer_type` | `VARCHAR(20)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER` | `display_name` | `VARCHAR(180)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER` | `email` | `VARCHAR(254)` | — | Normalizar y validar formato; unicidad según política del negocio. |
| `CUSTOMER` | `phone` | `VARCHAR(40)` | — | Normalizar formato internacional y aplicar política de privacidad. |
| `CUSTOMER` | `status` | `VARCHAR(20)` | — | Enum controlado por transiciones permitidas. |
| `CUSTOMER_ADDRESS` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_ADDRESS` | `customer_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CUSTOMER_ADDRESS` | `label` | `VARCHAR(60)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_ADDRESS` | `street` | `VARCHAR(180)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_ADDRESS` | `city` | `VARCHAR(100)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_ADDRESS` | `postal_code` | `VARCHAR(20)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_ADDRESS` | `is_default` | `BOOLEAN` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_LABEL` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_LABEL` | `business_id` | `UUID` | FK | Tenant/negocio propietario; validar scope en servidor. |
| `CUSTOMER_LABEL` | `name` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_LABEL` | `color` | `VARCHAR(20)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_LABEL_ASSIGNMENT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_LABEL_ASSIGNMENT` | `customer_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CUSTOMER_LABEL_ASSIGNMENT` | `label_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CUSTOMER_LABEL_ASSIGNMENT` | `assigned_at` | `TIMESTAMP` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `CUSTOMER_INTERACTION` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_INTERACTION` | `customer_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CUSTOMER_INTERACTION` | `channel` | `VARCHAR(40)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_INTERACTION` | `interaction_ref` | `VARCHAR(120)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_INTERACTION` | `occurred_at` | `TIMESTAMP` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |
| `CUSTOMER_CONSENT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_CONSENT` | `customer_id` | `UUID` | FK | Referencia estable al registro relacionado; validar existencia y tenant cuando corresponda. |
| `CUSTOMER_CONSENT` | `purpose` | `VARCHAR(80)` | — | Atributo del agregado; definir obligatoriedad, límites y normalización en contrato. |
| `CUSTOMER_CONSENT` | `status` | `VARCHAR(20)` | — | Enum controlado por transiciones permitidas. |
| `CUSTOMER_CONSENT` | `captured_at` | `TIMESTAMP` | — | Timestamp; persistir en UTC y presentar en zona del negocio. |

### 17.3 Integridad, índices y retención

- Identificadores primarios estables; UUID es tipo lógico propuesto.
- Índices candidatos: tenant + estado, tenant + fecha, referencias de agregado y claves de búsqueda normalizadas.
- Unicidad y alcance (global o por negocio) deben declararse explícitamente antes del diseño físico.
- Snapshots preservan las condiciones aceptadas al momento de la operación y no se recalculan desde maestros actuales.
- Datos personales y consentimientos requieren minimización, control de acceso, retención y eliminación conforme a política aprobada.
- La persistencia debe respetar el ownership indicado en la sección 4; no implica crear tablas ni migraciones.