# WAPSELL — SPEC-IAM-001
## Identity & Access

| Campo | Valor |
|---|---|
| Identificador | `SPEC-IAM-001` |
| Dominio | Identity & Access |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Identidad global, autenticación, sesiones, membresías y autorización contextual.

## 2. Alcance funcional

**Incluye:** Login multi-provider; MFA/políticas de sesión según riesgo; recuperación; invitaciones; selección tenant; autorización por recurso; revocación de sesiones.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Registrar/autenticar usuario; aceptar invitación; seleccionar negocio; suspender/reactivar membresía; evaluar autorización.

## 4. Ownership y límites de contexto

**Owner:** User, Membership, Role, Permission, Invitation; Identity es owner. Business es owner del tenant.

**Entidades conceptuales:** User, IdentityProvider, Session, Membership, Role, Permission, Invitation.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. La identidad global no equivale al cliente comercial. La autorización de negocio requiere Membership activa y contexto tenant explícito. Legacy Usuario/rol se mantiene solo durante transición controlada.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** ANONYMOUS → AUTHENTICATED → SESSION_ACTIVE; Invitation PENDING → ACCEPTED/EXPIRED/REVOKED; Membership ACTIVE ⇄ SUSPENDED → INACTIVE (OR-B4-008; `MembershipStatus`, VERIFICADO POR CÓDIGO). El estado pendiente vive en la invitación, no en la Membership.

**Eventos de dominio candidatos:** IDENTITY_CREATED, SESSION_ESTABLISHED, MEMBERSHIP_ACTIVATED, MEMBERSHIP_SUSPENDED, MEMBERSHIP_DEACTIVATED, INVITATION_ACCEPTED, ACCESS_DENIED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): USERS_VIEW, USERS_MANAGE (invitar, suspender y reactivar Memberships; solo un Owner actúa sobre una Membership Owner, OR-B4-027). Autenticarse no es un permiso. No existe asignación de permisos por Membership: la matriz Role→Permission es fija (AUTH-04). Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-IAM-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-IAM-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-IAM-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-IAM-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-IAM-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-IAM-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-IAM-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-IAM-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-IAM-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-IAM-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-001; AUTH-01…AUTH-12 / R8-AUTH-001; OR-B4-006, OR-B4-008, OR-B4-009, OR-B4-024, OR-B4-027.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-TEAM-001 (`WAPSELL_SPEC-TEAM-001`, Draft); `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/TENANT-ISOLATION-AND-AUTHORIZATION-AUDIT.md` (evidencia AS-IS); `../../SPECIALIZED/05-AUTHORIZATION-SPEC.md`.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-SEC-001, INV-SEC-002, INV-SEC-003, INV-SEC-004, INV-AR-001; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-001; AUTH-01…AUTH-12 / R8-AUTH-001; OR-B4-006, OR-B4-008, OR-B4-009, OR-B4-024, OR-B4-027. Fuentes de referencia: SRC-TEAM-001 (`WAPSELL_SPEC-TEAM-001`, Draft); `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/TENANT-ISOLATION-AND-AUTHORIZATION-AUDIT.md` (evidencia AS-IS); `../../SPECIALIZED/05-AUTHORIZATION-SPEC.md`.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    USER ||--o{ SESSION : inicia
    USER }o--o{ IDENTITYPROVIDER : vincula
    USER ||--o{ MEMBERSHIP : participa
    ROLE ||--o{ MEMBERSHIP : asigna
    ROLE }o--o{ PERMISSION : matriz_fija
    INVITATION |o--o| MEMBERSHIP : origina
    %% Membership referencia Business (Tenancy) por businessId. Matriz Role-Permission fija (AUTH-04): sin grants ni denegaciones por Membership.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Registrar/autenticar usuario]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Seleccionar negocio y validar Membership]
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
    participant D as Identity & Access Domain
    participant X as Business / Organization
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
    state "Invitación" as INV {
      [*] --> PENDING
      PENDING --> ACCEPTED
      PENDING --> EXPIRED
      PENDING --> REVOKED
    }
    state "Membership (OR-B4-008)" as MEM {
      [*] --> ACTIVE : invitación aceptada
      ACTIVE --> SUSPENDED
      SUSPENDED --> ACTIVE : reactivar
      ACTIVE --> INACTIVE : baja
      SUSPENDED --> INACTIVE : baja
      INACTIVE --> [*]
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Identity & Access — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Identity & Access", "Owner de capacidades y datos del dominio")
      System(neighbor, "Business / Organization", "Dominios relacionados por contratos")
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
    title Identity & Access — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Identity & Access domain", "Domain component", "Reglas y agregados")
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

> Modelo lógico propuesto para completar la especificación. No representa schema físico ni implementación verificada. Los campos de credenciales, secretos y datos personales deben almacenar referencias seguras, nunca secretos en claro.

### 17.1 ERD detallado
```mermaid
erDiagram
USER_IDENTITY ||--o{ AUTH_CREDENTIAL : authenticates_with
USER_IDENTITY ||--o{ BUSINESS_MEMBERSHIP : joins
ROLE ||--o{ ROLE_PERMISSION : grants
PERMISSION ||--o{ ROLE_PERMISSION : assigned_to
USER_IDENTITY ||--o{ ACCESS_SESSION : opens
    USER_IDENTITY {
        UUID id PK
        VARCHAR(254) email_normalized
        VARCHAR(20) phone_e164
        VARCHAR(24) status
        TIMESTAMP created_at
    }
    AUTH_CREDENTIAL {
        UUID id PK
        UUID user_id FK
        VARCHAR(40) provider
        VARCHAR(255) provider_subject
        VARCHAR(255) secret_ref
        TIMESTAMP last_authenticated_at
    }
    BUSINESS_MEMBERSHIP {
        UUID id PK
        UUID user_id FK
        UUID business_id
        VARCHAR(50) role_code
        VARCHAR(24) status
        TIMESTAMP joined_at
    }
    ROLE {
        UUID id PK
        VARCHAR(50) code
        VARCHAR(100) name
        VARCHAR(24) scope
    }
    PERMISSION {
        UUID id PK
        VARCHAR(80) code
        VARCHAR(255) description
    }
    ROLE_PERMISSION {
        UUID role_id PK, FK
        UUID permission_id PK, FK
    }
    ACCESS_SESSION {
        UUID id PK
        UUID user_id FK
        TIMESTAMP issued_at
        TIMESTAMP expires_at
        TIMESTAMP revoked_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / validación |
|---|---|---|---|---|
| `USER_IDENTITY` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `USER_IDENTITY` | `email_normalized` | `VARCHAR(254)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `USER_IDENTITY` | `phone_e164` | `VARCHAR(20)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `USER_IDENTITY` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `USER_IDENTITY` | `created_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `AUTH_CREDENTIAL` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `AUTH_CREDENTIAL` | `user_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `AUTH_CREDENTIAL` | `provider` | `VARCHAR(40)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `AUTH_CREDENTIAL` | `provider_subject` | `VARCHAR(255)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `AUTH_CREDENTIAL` | `secret_ref` | `VARCHAR(255)` | — | Referencia a vault/secret manager; nunca persistir secreto en texto plano. |
| `AUTH_CREDENTIAL` | `last_authenticated_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `BUSINESS_MEMBERSHIP` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `BUSINESS_MEMBERSHIP` | `user_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `BUSINESS_MEMBERSHIP` | `business_id` | `UUID` | — | Contexto de negocio/tenant, validado en cada operación. |
| `BUSINESS_MEMBERSHIP` | `role_code` | `VARCHAR(50)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `BUSINESS_MEMBERSHIP` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `BUSINESS_MEMBERSHIP` | `joined_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `ROLE` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `ROLE` | `code` | `VARCHAR(50)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `ROLE` | `name` | `VARCHAR(100)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `ROLE` | `scope` | `VARCHAR(24)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `PERMISSION` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `PERMISSION` | `code` | `VARCHAR(80)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `PERMISSION` | `description` | `VARCHAR(255)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `ROLE_PERMISSION` | `role_id` | `UUID` | PK, FK | Referencia estable; validar existencia, autorización y alcance. |
| `ROLE_PERMISSION` | `permission_id` | `UUID` | PK, FK | Referencia estable; validar existencia, autorización y alcance. |
| `ACCESS_SESSION` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `ACCESS_SESSION` | `user_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `ACCESS_SESSION` | `issued_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `ACCESS_SESSION` | `expires_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `ACCESS_SESSION` | `revoked_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |

### 17.3 Reglas de integridad y seguridad

- Definir unicidad por proveedor y ámbito de negocio para identificadores externos; evitar colisiones entre tenants.
- Los tokens, contraseñas, claves API y firmas se gestionan mediante referencias a almacenamiento de secretos.
- Aplicar idempotencia a callbacks, webhooks y sincronizaciones; conservar huella del evento recibido.
- Los webhooks deben verificar firma, timestamp, replay window y estado de la conexión.
- Los índices deben cubrir business/connection + status + created_at, referencias externas y claves de deduplicación.
- Retención y borrado deben considerar obligaciones contractuales, privacidad y trazabilidad.
- Las referencias a dominios operativos no autorizan a Integrations a modificar sus agregados directamente.