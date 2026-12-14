# WAPSELL — SPEC-PLT-001
## Platform Administration

**Versión:** 0.1 · **Estado:** DRAFT — dirección TO-BE aprobada, pendiente de revisión/baseline · **Fecha:** 2026-12-14

> Define el objetivo del dominio, no evidencia de implementación. No autoriza código, schema, migraciones, contratos productivos, merges ni despliegues. Los nombres son conceptuales hasta reconciliar con AS-IS.

## 1. Propósito
Administrar la plataforma SaaS: tenants, planes, suscripciones, límites, provisioning, soporte y operaciones globales.

## 2. Alcance y capacidades
PlatformAccount, Plan, Subscription, Entitlement, UsageMeter, ProvisioningJob y SupportAccessGrant. Incluye ciclo de vida de tenants, asignación de planes, cuotas, aprovisionamiento y soporte operacional. Excluye la administración de datos comerciales internos de cada tenant.

## 3. Procesos principales
Crear tenant; asignar plan; provisionar recursos; medir uso; aplicar límites; suspender/reactivar; conceder soporte temporal; finalizar tenant conforme a retención.

## 4. Actores
Platform Operator, Platform Administrator, Security/Support approver y procesos automatizados de provisioning/billing. La persona que solicita soporte no debe aprobar su propia elevación de acceso.

## 5. Ownership y límites
Platform Administration owns planes, entitlements, provisioning y grants de soporte. Business owns perfil y operaciones tenant. Identity & Access owns identidades y memberships. Integrations owns conectores externos.

## 6. Reglas e invariantes
1. No existe acceso cross-tenant implícito para personal de plataforma.
2. Todo acceso de soporte debe tener motivo, alcance, aprobador, actor, inicio y expiración.
3. Planes y entitlements se aplican server-side; ocultar UI no es control de acceso.
4. Suspender tenant bloquea operaciones según política, sin borrar historial.
5. Provisioning es idempotente y reanudable.
6. Cambios de plan preservan historial y fecha efectiva.
7. Los límites deben ser observables y no truncar transacciones confirmadas.

## 7. Estados y eventos
Tenant: PROVISIONING → ACTIVE → SUSPENDED → TERMINATED. Suscripción: PENDING → ACTIVE → PAST_DUE/SUSPENDED → CANCELLED/EXPIRED. Eventos: TENANT_PROVISIONED, PLAN_ASSIGNED, ENTITLEMENT_CHANGED, USAGE_LIMIT_REACHED, SUPPORT_ACCESS_GRANTED, SUPPORT_ACCESS_REVOKED.

## 8. Datos y relaciones
Entidades conceptuales: PlatformAccount, Plan, Subscription, Entitlement, UsageMeter, ProvisioningJob y SupportAccessGrant. Definir después cardinalidades, cuotas, vigencias, retención, moneda y relación con facturación SaaS.

## 9. Contratos e integraciones
Contratos con Business/Tenancy, Identity, Billing/Payments e Integrations. Provisioning debe admitir retries e idempotency key. No se fijan endpoints ni payloads definitivos en esta versión.

## 10. Seguridad, permisos y auditoría
Permisos candidatos: PLATFORM_ADMIN, PLAN_MANAGE, TENANT_PROVISION, SUPPORT_ACCESS_APPROVE. MFA para operaciones privilegiadas; separación de funciones; secretos fuera de logs; auditoría inmutable de cambios de plan, suspensión y soporte.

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
Aplicables: ADR-001 y ADR-014. OPEN: catálogo de planes, límites por métrica, facturación SaaS, grace periods, política de suspensión, retención/borrado, soporte break-glass, residencia de datos, objetivos de disponibilidad y proceso de baja.

## 15. Trazabilidad y aprobación
Plan Maestro v1.0; Decision Register `07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md`; mapa de dominios, matriz de ownership y AS-IS de plataforma/tenancy. Mantener como DRAFT hasta revisión funcional, cierre de OPEN y aprobación explícita. Implementación requiere análisis de impacto, contratos, seguridad, tests y autorización específica.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    PLATFORMPLAN ||--o{ ENTITLEMENT : conceptual_association
    ENTITLEMENT ||--o{ TENANTPROVISIONING : conceptual_association
    TENANTPROVISIONING ||--o{ USAGERECORD : conceptual_association
    USAGERECORD ||--o{ SUPPORTACCESSGRANT : conceptual_association
    SUPPORTACCESSGRANT ||--o{ SUBSCRIPTION : conceptual_association
    SUBSCRIPTION ||--o{ PLATFORMPLAN : conceptual_association
    %% Candidate relationships; validate cardinality and ownership.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear tenant]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[asignar plan]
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
    [*] --> PROVISIONING
    PROVISIONING --> ACTIVE
    ACTIVE --> SUSPENDED
    SUSPENDED --> TERMINATED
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
