# WAPSELL — SPEC-PLT-001
## Platform Administration

**Versión:** 0.1 · **Estado:** DRAFT — dirección TO-BE aprobada, pendiente de revisión/baseline · **Fecha:** 2026-12-14

> Define el objetivo del dominio, no evidencia de implementación. No autoriza código, schema, migraciones, contratos productivos, merges ni despliegues. Los nombres son conceptuales hasta reconciliar con AS-IS.

## 1. Propósito
Administrar la plataforma SaaS: tenants, planes, suscripciones, límites, provisioning, soporte y operaciones globales.

## 2. Alcance y capacidades
PlatformAccount, Plan, Subscription, Entitlement, UsageMeter, ProvisioningJob y SupportAccessGrant. Incluye ciclo de vida de tenants, asignación de planes, cuotas, aprovisionamiento y soporte operacional. Excluye la administración de datos comerciales internos de cada tenant.

## 3. Procesos principales
Solicitar a Business/Tenancy el alta de un Business; asignar plan; provisionar recursos; medir uso; aplicar límites; solicitar suspensión/reactivación a Business/Tenancy; conceder soporte temporal; finalizar tenant conforme a retención.

## 4. Actores
Platform Operator, Platform Administrator, Security/Support approver y procesos automatizados de provisioning/billing. La persona que solicita soporte no debe aprobar su propia elevación de acceso.

## 5. Ownership y límites
Platform Administration es owner de planes, suscripciones SaaS, entitlements, provisioning y grants de soporte. Business/Tenancy (SPEC-TEN-001) es owner del Business, de su ciclo de vida (PENDING → ACTIVE → SUSPENDED → CLOSED) y de su perfil; Platform lo modifica solo por comando. Identity & Access es owner de identidades y memberships. Integrations es owner de conectores externos. Candidato (DECISION REQUIRED): el comprobante de la suscripción SaaS lo emite Billing (SPEC-BIL-001) con el Business interno de Wapsell como emisor.

## 6. Reglas e invariantes
1. No existe acceso cross-tenant implícito para personal de plataforma.
2. Todo acceso de soporte debe tener motivo, alcance, aprobador, actor, inicio y expiración.
3. Planes y entitlements se aplican server-side; ocultar UI no es control de acceso.
4. Suspender tenant bloquea operaciones según política, sin borrar historial.
5. Provisioning es idempotente y reanudable.
6. Cambios de plan preservan historial y fecha efectiva.
7. Los límites deben ser observables y no truncar transacciones confirmadas.

## 7. Estados y eventos
ProvisioningJob: PENDING → RUNNING → COMPLETED/FAILED (reanudable). El estado del Business (tenant) no es de este dominio: lo gobierna SPEC-TEN-001 y Platform solo lo solicita por comando. Suscripción: PENDING → ACTIVE → PAST_DUE/SUSPENDED → CANCELLED/EXPIRED. Eventos: TENANT_PROVISIONED, PLAN_ASSIGNED, SUBSCRIPTION_INVOICE_DUE (consumido por Billing), ENTITLEMENT_CHANGED, USAGE_LIMIT_REACHED, SUPPORT_ACCESS_GRANTED, SUPPORT_ACCESS_REVOKED.

## 8. Datos y relaciones
Entidades conceptuales: PlatformAccount, Plan, Subscription, Entitlement, UsageMeter, ProvisioningJob y SupportAccessGrant. Definir después cardinalidades, cuotas, vigencias, retención, moneda y relación con facturación SaaS.

## 9. Contratos e integraciones
Contratos con Business/Tenancy (comandos de alta, suspensión y reactivación), Identity, Billing (SPEC-BIL-001, comprobante de la suscripción), Payments (cobro de la suscripción) e Integrations. Provisioning debe admitir retries e idempotency key. No se fijan endpoints ni payloads definitivos en esta versión.

## 10. Seguridad, permisos y auditoría
Permisos de plataforma aprobados ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md) §3, OR-B4-020): PLATFORM_BUSINESSES_VIEW, PLATFORM_BUSINESSES_MANAGE (alta, suspensión y configuración de un Business), PLATFORM_SUPPORT_ACCESS. Permiso nuevo propuesto, que requiere alta en ese catálogo (OR-B4-007): PLAN_MANAGE. PLATFORM_ADMIN, TENANT_PROVISION y SUPPORT_ACCESS_APPROVE de la versión anterior se reemplazan por los aprobados. MFA para operaciones privilegiadas; separación de funciones; secretos fuera de logs; auditoría inmutable de cambios de plan, suspensión y soporte.

## 11. Excepciones y recuperación
Provisioning parcial, límites alcanzados durante operación, pago de suscripción fallido, tenant suspendido con trabajos pendientes, acceso de soporte expirado y fallas de proveedor. Definir compensación y recuperación sin duplicar tenants ni entitlements.

## 12. Reportes e indicadores
Tenants activos/suspendidos, uso por plan, consumo de cuotas, fallas de provisioning, duración de soporte elevado, suscripciones vencidas y costo por tenant. Definir fórmula, ventana, frescura y retención.

## 13. Criterios UAT
- UAT-PLT-001: provisionar tenant genera un tenant único ante reintentos.
- UAT-PLT-002: aplicar plan habilita solo entitlements contratados.
- UAT-PLT-003: superar cuota aplica política y registra evento.
- UAT-PLT-004: suspender tenant bloquea acciones configuradas sin borrar datos.
- UAT-PLT-005: soporte requiere aprobación, alcance y expiración.
- UAT-PLT-006: acceso expirado queda denegado.
- UAT-PLT-007: operador plataforma no puede consultar datos de tenant sin grant.
- UAT-PLT-008: cambio de plan conserva historial y vigencia.
- UAT-PLT-009: fallo de provisioning se reanuda sin duplicación.
- UAT-PLT-010: toda acción privilegiada queda auditada.

## 14. Decisiones relacionadas y OPEN
Aplicables: ADR-001, ADR-014 y ADR-015; OR-B4-020. OPEN: catálogo de planes, límites por métrica, precio y periodicidad de la suscripción SaaS (su comprobante lo emite Billing), grace periods, política de suspensión, retención/borrado, soporte break-glass, residencia de datos, objetivos de disponibilidad y proceso de baja.

## 15. Trazabilidad y aprobación
Plan Maestro v1.0 (fuente externa, no versionada en este repositorio); Decision Register [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md); [mapa de dominios](../../00-ARQUITECTURA-DOCUMENTAL/02-DOMAIN-MAP/WAPSELL-DOMAIN-MAP.md), [matriz de ownership](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md) y AS-IS de plataforma/tenancy. Invariantes aplicables: INV-SEC-001, INV-SEC-004 ([matriz](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md)). Mantener como DRAFT hasta revisión funcional, cierre de OPEN y aprobación explícita. Implementación requiere análisis de impacto, contratos, seguridad, tests y autorización específica.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    PLATFORMACCOUNT ||--o{ SUBSCRIPTION : contrata
    PLAN ||--o{ SUBSCRIPTION : define
    PLAN ||--|{ ENTITLEMENT : habilita
    SUBSCRIPTION ||--o{ USAGEMETER : mide
    PLATFORMACCOUNT ||--o{ PROVISIONINGJOB : provisiona
    PLATFORMACCOUNT ||--o{ SUPPORTACCESSGRANT : soporte
    %% PlatformAccount referencia el Business (SPEC-TEN-001) por businessId; no duplica su ciclo de vida.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Solicitar alta de Business a Tenancy]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Asignar plan y entitlements]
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
    participant D as Platform Administration Domain
    participant X as Business / IAM / Integrations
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
    state "Suscripción" as SUB {
      [*] --> PENDING
      PENDING --> ACTIVE
      ACTIVE --> PAST_DUE
      PAST_DUE --> ACTIVE : pago regularizado
      PAST_DUE --> SUSPENDED
      SUSPENDED --> ACTIVE : reactivar
      ACTIVE --> CANCELLED
      SUSPENDED --> CANCELLED
      ACTIVE --> EXPIRED
      CANCELLED --> [*]
      EXPIRED --> [*]
    }
    state "ProvisioningJob" as PJ {
      [*] --> P_PENDING
      P_PENDING --> RUNNING
      RUNNING --> COMPLETED
      RUNNING --> FAILED
      FAILED --> RUNNING : reanudar
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Platform Administration — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Platform Administration", "Owner de capacidades y datos del dominio")
      System(neighbor, "Business / IAM / Integrations", "Dominios relacionados por contratos")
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
    title Platform Administration — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Platform Administration domain", "Domain component", "Reglas y agregados")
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
PLATFORM_ACCOUNT ||--o{ SUBSCRIPTION : subscribes
SUBSCRIPTION ||--o{ BILLING_INVOICE : invoices
PLATFORM_ACCOUNT ||--o{ USAGE_METER : measures
PLATFORM_ACCOUNT ||--o{ PLATFORM_SETTING : configures
PLATFORM_ACCOUNT ||--o{ ADMIN_AUDIT_LOG : audits
    PLATFORM_ACCOUNT {
        UUID id PK
        UUID owner_user_ref
        VARCHAR(60) plan_code
        VARCHAR(24) status
        TIMESTAMP created_at
    }
    SUBSCRIPTION {
        UUID id PK
        UUID platform_account_id FK
        VARCHAR(60) plan_code
        VARCHAR(24) status
        TIMESTAMP starts_at
        TIMESTAMP ends_at
    }
    USAGE_METER {
        UUID id PK
        UUID platform_account_id FK
        VARCHAR(80) metric_key
        TIMESTAMP period_start
        TIMESTAMP period_end
        DECIMAL(20,6) quantity
    }
    BILLING_INVOICE {
        UUID id PK
        UUID subscription_id FK
        VARCHAR(60) invoice_number
        CHAR(3) currency
        DECIMAL(19,4) total
        VARCHAR(24) status
    }
    PLATFORM_SETTING {
        UUID id PK
        VARCHAR(30) scope
        VARCHAR(120) scope_ref
        VARCHAR(100) key
        JSONB value
    }
    ADMIN_AUDIT_LOG {
        UUID id PK
        UUID actor_ref
        VARCHAR(100) action
        VARCHAR(80) resource_type
        VARCHAR(140) resource_ref
        TIMESTAMP occurred_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / regla |
|---|---|---|---|---|
| `PLATFORM_ACCOUNT` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PLATFORM_ACCOUNT` | `owner_user_ref` | `UUID` | — | Referencia estable; no asumir ownership de entidad externa. |
| `PLATFORM_ACCOUNT` | `plan_code` | `VARCHAR(60)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PLATFORM_ACCOUNT` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `PLATFORM_ACCOUNT` | `created_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `SUBSCRIPTION` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUBSCRIPTION` | `platform_account_id` | `UUID` | FK | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `SUBSCRIPTION` | `plan_code` | `VARCHAR(60)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `SUBSCRIPTION` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `SUBSCRIPTION` | `starts_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `SUBSCRIPTION` | `ends_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `USAGE_METER` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `USAGE_METER` | `platform_account_id` | `UUID` | FK | Fecha/hora; definir UTC, zona y período contable/analítico. |
| `USAGE_METER` | `metric_key` | `VARCHAR(80)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `USAGE_METER` | `period_start` | `TIMESTAMP` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `USAGE_METER` | `period_end` | `TIMESTAMP` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `USAGE_METER` | `quantity` | `DECIMAL(20,6)` | — | Valor numérico con unidad/moneda y precisión explícita. |
| `BILLING_INVOICE` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `BILLING_INVOICE` | `subscription_id` | `UUID` | FK | Referencia estable; no asumir ownership de entidad externa. |
| `BILLING_INVOICE` | `invoice_number` | `VARCHAR(60)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `BILLING_INVOICE` | `currency` | `CHAR(3)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `BILLING_INVOICE` | `total` | `DECIMAL(19,4)` | — | Valor numérico con unidad/moneda y precisión explícita. |
| `BILLING_INVOICE` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `PLATFORM_SETTING` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PLATFORM_SETTING` | `scope` | `VARCHAR(30)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PLATFORM_SETTING` | `scope_ref` | `VARCHAR(120)` | — | Referencia estable; no asumir ownership de entidad externa. |
| `PLATFORM_SETTING` | `key` | `VARCHAR(100)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `PLATFORM_SETTING` | `value` | `JSONB` | — | Valor numérico con unidad/moneda y precisión explícita. |
| `ADMIN_AUDIT_LOG` | `id` | `UUID` | PK | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ADMIN_AUDIT_LOG` | `actor_ref` | `UUID` | — | Referencia estable; no asumir ownership de entidad externa. |
| `ADMIN_AUDIT_LOG` | `action` | `VARCHAR(100)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ADMIN_AUDIT_LOG` | `resource_type` | `VARCHAR(80)` | — | Atributo propio; definir validación, unicidad, retención y clasificación. |
| `ADMIN_AUDIT_LOG` | `resource_ref` | `VARCHAR(140)` | — | Referencia estable; no asumir ownership de entidad externa. |
| `ADMIN_AUDIT_LOG` | `occurred_at` | `TIMESTAMP` | — | Fecha/hora; definir UTC, zona y período contable/analítico. |

### 17.3 Integridad, seguridad y rendimiento

- Las definiciones de métricas y reportes deben versionarse; un resultado histórico debe identificar la versión aplicada.
- Consultas y snapshots deben respetar tenant, rol, permisos de campo y políticas de datos sensibles.
- Índices candidatos: tenant + report key/status, run timestamps, metric key + período y referencias de dashboard.
- Los snapshots analíticos deben registrar fuente, ventana temporal, unidad y frescura; no son registros transaccionales.
- Los importes y métricas numéricas deben conservar unidad/moneda y precisión; evitar agregaciones de monedas distintas sin conversión explícita.
- Configuración de plataforma y settings requieren scope explícito (global, tenant, negocio) y precedencia definida.
- Auditoría de administración debe ser append-only y proteger secretos y datos personales.