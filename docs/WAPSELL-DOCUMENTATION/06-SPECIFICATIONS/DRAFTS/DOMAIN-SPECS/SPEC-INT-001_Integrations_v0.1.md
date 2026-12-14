# WAPSELL — SPEC-INT-001
## Integrations

| Campo | Valor |
|---|---|
| Identificador | `SPEC-INT-001` |
| Dominio | Integrations |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar conectores, credenciales, mapeos, webhooks, sincronización, retries y conciliación técnica con sistemas externos.

## 2. Alcance funcional

**Incluye:** Mercado Pago, Stripe, ARCA (WSAA y WSFEv1 para Billing: autenticación, delegación, sincronización de parámetros y salud del servicio), email, OAuth, catálogos externos, logística, importaciones/exportaciones; reintentos, límites de tasa y salud de conectores.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Configurar conector; autenticar; recibir webhook; validar; transformar; encolar; reintentar; conciliar; desactivar.

## 4. Ownership y límites de contexto

**Owner:** Integrations es owner de conexiones, referencias a credenciales y entrega de mensajes; los dominios de negocio son owners de las entidades resultantes.

**Entidades conceptuales:** IntegrationConnection, CredentialReference, WebhookEndpoint, IntegrationMessage, SyncJob, MappingProfile.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Integrations es owner del transporte, la configuración y el ciclo de entrega; los adaptadores de dominio traducen hechos externos en comandos de dominio. Los secretos nunca se guardan en texto plano ni en logs. El adaptador ARCA transporta pedidos de autorización; el comprobante, su numeración y su estado son de Billing.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DISCONNECTED → CONFIGURED → ACTIVE → DEGRADED/SUSPENDED; message PENDING → PROCESSED/FAILED/DEAD_LETTER.

**Eventos de dominio candidatos:** INTEGRATION_CONNECTED, WEBHOOK_RECEIVED, MESSAGE_DELIVERED, SYNC_FAILED, RECONCILIATION_REQUIRED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): PAYMENTS_CONFIGURE (conectar la cuenta de cobro, solo Owner, OR-B4-033). Los webhooks entrantes se autorizan con `PROVIDER_WEBHOOK` (firma del proveedor), no con permisos de Membership. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): INTEGRATION_VIEW, INTEGRATION_CONFIGURE, SECRET_ROTATE, WEBHOOK_REPLAY. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-INT-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-INT-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-INT-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-INT-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-INT-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-INT-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-INT-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-INT-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-INT-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-INT-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-007, ADR-013, ADR-015; OR-B4-016, OR-B4-032, OR-B4-033.

**Fuentes de referencia (no son decisiones aprobadas):** `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/ASIS-TECHNICAL-INVENTORY.md` (evidencia AS-IS).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-PAY-002, INV-EVT-001, INV-EVT-002; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-007, ADR-013, ADR-015; OR-B4-016, OR-B4-032, OR-B4-033. Fuentes de referencia: `../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/ASIS-TECHNICAL-INVENTORY.md` (evidencia AS-IS).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    INTEGRATIONCONNECTION ||--o{ CREDENTIALREFERENCE : usa
    INTEGRATIONCONNECTION ||--o{ WEBHOOKENDPOINT : expone
    INTEGRATIONCONNECTION ||--o{ INTEGRATIONMESSAGE : transporta
    INTEGRATIONCONNECTION ||--o{ SYNCJOB : sincroniza
    INTEGRATIONCONNECTION ||--o| MAPPINGPROFILE : traduce
    WEBHOOKENDPOINT ||--o{ INTEGRATIONMESSAGE : recibe
    %% Los secretos viven en un almacén de secretos; CredentialReference guarda solo la referencia.
    %% Conexión ARCA (WSAA + WSFEv1) para Billing; Settlement y conciliación de pagos son de Payments.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Configurar conector]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[autenticar]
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
    participant D as Integrations Domain
    participant X as Proveedores externos / Adaptadores de dominio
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
    state "Conexión" as CON {
      [*] --> DISCONNECTED
      DISCONNECTED --> CONFIGURED
      CONFIGURED --> ACTIVE
      ACTIVE --> DEGRADED
      DEGRADED --> ACTIVE : recuperada
      ACTIVE --> SUSPENDED
      DEGRADED --> SUSPENDED
      SUSPENDED --> CONFIGURED : reconfigurar
    }
    state "Mensaje" as MSG {
      [*] --> PENDING
      PENDING --> PROCESSED
      PENDING --> FAILED
      FAILED --> PENDING : reintento
      FAILED --> DEAD_LETTER
      PROCESSED --> [*]
      DEAD_LETTER --> [*]
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Integrations — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Integrations", "Owner de capacidades y datos del dominio")
      System(neighbor, "Proveedores externos / Adaptadores de dominio", "Dominios relacionados por contratos")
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
    title Integrations — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Integrations domain", "Domain component", "Reglas y agregados")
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
INTEGRATION_CONNECTION ||--o{ EXTERNAL_ACCOUNT : links
INTEGRATION_CONNECTION ||--o{ WEBHOOK_ENDPOINT : exposes
WEBHOOK_ENDPOINT ||--o{ WEBHOOK_DELIVERY : delivers
INTEGRATION_CONNECTION ||--o{ SYNC_JOB : schedules
INTEGRATION_CONNECTION ||--o{ EXTERNAL_MAPPING : maps
    INTEGRATION_CONNECTION {
        UUID id PK
        UUID business_id FK
        VARCHAR(80) provider_code
        VARCHAR(24) status
        VARCHAR(255) config_ref
        TIMESTAMP created_at
    }
    EXTERNAL_ACCOUNT {
        UUID id PK
        UUID connection_id FK
        VARCHAR(160) external_tenant_ref
        VARCHAR(160) external_account_ref
    }
    WEBHOOK_ENDPOINT {
        UUID id PK
        UUID connection_id FK
        VARCHAR(500) url
        VARCHAR(255) secret_ref
        VARCHAR(24) status
    }
    WEBHOOK_DELIVERY {
        UUID id PK
        UUID endpoint_id FK
        UUID event_id
        INTEGER attempt_count
        VARCHAR(24) status
        TIMESTAMP next_attempt_at
    }
    SYNC_JOB {
        UUID id PK
        UUID connection_id FK
        VARCHAR(20) direction
        TEXT cursor
        VARCHAR(24) status
        TIMESTAMP started_at
    }
    EXTERNAL_MAPPING {
        UUID id PK
        UUID connection_id FK
        VARCHAR(80) local_type
        UUID local_id
        VARCHAR(180) external_id
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / validación |
|---|---|---|---|---|
| `INTEGRATION_CONNECTION` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `INTEGRATION_CONNECTION` | `business_id` | `UUID` | FK | Contexto de negocio/tenant, validado en cada operación. |
| `INTEGRATION_CONNECTION` | `provider_code` | `VARCHAR(80)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `INTEGRATION_CONNECTION` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `INTEGRATION_CONNECTION` | `config_ref` | `VARCHAR(255)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `INTEGRATION_CONNECTION` | `created_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `EXTERNAL_ACCOUNT` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `EXTERNAL_ACCOUNT` | `connection_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `EXTERNAL_ACCOUNT` | `external_tenant_ref` | `VARCHAR(160)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `EXTERNAL_ACCOUNT` | `external_account_ref` | `VARCHAR(160)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `WEBHOOK_ENDPOINT` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `WEBHOOK_ENDPOINT` | `connection_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `WEBHOOK_ENDPOINT` | `url` | `VARCHAR(500)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `WEBHOOK_ENDPOINT` | `secret_ref` | `VARCHAR(255)` | — | Referencia a vault/secret manager; nunca persistir secreto en texto plano. |
| `WEBHOOK_ENDPOINT` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `WEBHOOK_DELIVERY` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `WEBHOOK_DELIVERY` | `endpoint_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `WEBHOOK_DELIVERY` | `event_id` | `UUID` | — | Referencia estable; validar existencia, autorización y alcance. |
| `WEBHOOK_DELIVERY` | `attempt_count` | `INTEGER` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `WEBHOOK_DELIVERY` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `WEBHOOK_DELIVERY` | `next_attempt_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `SYNC_JOB` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `SYNC_JOB` | `connection_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `SYNC_JOB` | `direction` | `VARCHAR(20)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `SYNC_JOB` | `cursor` | `TEXT` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `SYNC_JOB` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `SYNC_JOB` | `started_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `EXTERNAL_MAPPING` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `EXTERNAL_MAPPING` | `connection_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `EXTERNAL_MAPPING` | `local_type` | `VARCHAR(80)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `EXTERNAL_MAPPING` | `local_id` | `UUID` | — | Referencia estable; validar existencia, autorización y alcance. |
| `EXTERNAL_MAPPING` | `external_id` | `VARCHAR(180)` | — | Referencia estable; validar existencia, autorización y alcance. |

### 17.3 Reglas de integridad y seguridad

- Definir unicidad por proveedor y ámbito de negocio para identificadores externos; evitar colisiones entre tenants.
- Los tokens, contraseñas, claves API y firmas se gestionan mediante referencias a almacenamiento de secretos.
- Aplicar idempotencia a callbacks, webhooks y sincronizaciones; conservar huella del evento recibido.
- Los webhooks deben verificar firma, timestamp, replay window y estado de la conexión.
- Los índices deben cubrir business/connection + status + created_at, referencias externas y claves de deduplicación.
- Retención y borrado deben considerar obligaciones contractuales, privacidad y trazabilidad.
- Las referencias a dominios operativos no autorizan a Integrations a modificar sus agregados directamente.