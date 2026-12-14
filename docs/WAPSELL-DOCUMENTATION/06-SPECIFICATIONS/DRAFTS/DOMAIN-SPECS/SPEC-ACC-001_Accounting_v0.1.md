# WAPSELL — SPEC-ACC-001
## Accounting

| Campo | Valor |
|---|---|
| Identificador | `SPEC-ACC-001` |
| Dominio | Accounting |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar contabilidad general: plan de cuentas, períodos, asientos, mayor, reglas de contabilización y cierre.

## 2. Alcance funcional

**Incluye:** Plan de cuentas, diarios, subdiarios, asientos, conciliación, períodos y reportes contables.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Configurar cuentas; recibir evento (incluido `FISCAL_DOCUMENT_AUTHORIZED` de Billing); validar regla; generar asiento; reversar; cerrar/reabrir período; consultar mayor.

## 4. Ownership y límites de contexto

**Owner:** Accounting es owner del plan de cuentas, los asientos, los períodos y las reglas de imputación; los dominios fuente son owners de los hechos operativos que originan cada asiento.

**Entidades conceptuales:** ChartOfAccounts, Account, AccountingPeriod, JournalEntry, JournalLine, PostingRule, LedgerBalance.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Dominio separado de Cash y Sales. Eventos operativos alimentan asientos. Hay un único plan de cuentas por Business: no se admite un segundo plan ni un mayor paralelo (ADR-015); las vistas de gestión se resuelven con dimensiones sobre el mismo mayor. Los comprobantes fiscales autorizados se contabilizan al consumir `FISCAL_DOCUMENT_AUTHORIZED` de Billing. Reglas legales/fiscales argentinas requieren validación profesional y normativa.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DRAFT → VALIDATED → POSTED → REVERSED; Period OPEN → CLOSING → CLOSED.

**Eventos de dominio candidatos:** JOURNAL_ENTRY_DRAFTED, JOURNAL_ENTRY_POSTED, JOURNAL_ENTRY_REVERSED, PERIOD_CLOSED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Ningún permiso del catálogo canónico aprobado cubre todavía este dominio. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): ACCOUNTING_VIEW, ACCOUNTING_CONFIGURE, JOURNAL_POST, PERIOD_CLOSE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-ACC-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-ACC-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-ACC-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-ACC-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-ACC-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-ACC-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-ACC-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-ACC-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-ACC-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-ACC-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-009, ADR-010, ADR-011, ADR-012, ADR-015.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft); WPS-SPEC-FIN-001 (`CANONICAL/08-ACCOUNTING-FINANCE-CONTROLLING-AND-VALUATION-SPEC.md`, Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-ACC-001, INV-ACC-002; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-009, ADR-010, ADR-011, ADR-012, ADR-015. Fuentes de referencia: SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft); WPS-SPEC-FIN-001 (`CANONICAL/08-ACCOUNTING-FINANCE-CONTROLLING-AND-VALUATION-SPEC.md`, Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    CHARTOFACCOUNTS ||--|{ ACCOUNT : contiene
    ACCOUNTINGPERIOD ||--o{ JOURNALENTRY : agrupa
    JOURNALENTRY ||--|{ JOURNALLINE : compone
    ACCOUNT ||--o{ JOURNALLINE : imputa
    POSTINGRULE ||--o{ JOURNALENTRY : genera
    ACCOUNT ||--o{ LEDGERBALANCE : acumula
    ACCOUNTINGPERIOD ||--o{ LEDGERBALANCE : corta
    %% Un único ChartOfAccounts por Business (ADR-015): no existe un segundo plan ni un mayor paralelo.
    %% JournalEntry referencia por ID el hecho fuente (Sale, Payment, CashMovement, FiscalDocument); no hay FK cross-domain.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Recibir evento de hecho fuente]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Generar asiento balanceado]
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
    participant D as Accounting Domain
    participant X as Dominios fuente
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
    state "Asiento (JournalEntry)" as JE {
      [*] --> DRAFT
      DRAFT --> VALIDATED
      VALIDATED --> POSTED
      POSTED --> REVERSED : asiento de reversa
      REVERSED --> [*]
    }
    state "Período (AccountingPeriod)" as AP {
      [*] --> OPEN
      OPEN --> CLOSING
      CLOSING --> CLOSED
      CLOSED --> OPEN : reapertura autorizada
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Accounting — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Accounting", "Owner de capacidades y datos del dominio")
      System(neighbor, "Dominios fuente", "Dominios relacionados por contratos")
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
    title Accounting — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Accounting domain", "Domain component", "Reglas y agregados")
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
CHART_OF_ACCOUNTS ||--o{ ACCOUNT : contains
ACCOUNTING_PERIOD ||--o{ JOURNAL_ENTRY : bounds
JOURNAL_ENTRY ||--|{ JOURNAL_LINE : contains
ACCOUNT ||--o{ JOURNAL_LINE : posts_to
CHART_OF_ACCOUNTS ||--o{ ACCOUNT : groups
POSTING_RULE ||--o{ JOURNAL_ENTRY : generates
    CHART_OF_ACCOUNTS {
        UUID id PK
        UUID business_id FK
        VARCHAR(30) code
        VARCHAR(160) name
        VARCHAR(20) status
    }
    ACCOUNT {
        UUID id PK
        UUID chart_id FK
        UUID parent_id FK
        VARCHAR(30) code
        VARCHAR(30) type
        CHAR(3) currency
    }
    ACCOUNTING_PERIOD {
        UUID id PK
        UUID business_id FK
        DATE starts_at
        DATE ends_at
        VARCHAR(20) status
    }
    JOURNAL_ENTRY {
        UUID id PK
        UUID business_id FK
        UUID period_id FK
        VARCHAR(40) source_domain
        VARCHAR(100) source_ref
        VARCHAR(20) status
        TIMESTAMP posted_at
    }
    JOURNAL_LINE {
        UUID id PK
        UUID entry_id FK
        UUID account_id FK
        DECIMAL(19,4) debit
        DECIMAL(19,4) credit
        CHAR(3) currency
    }
    POSTING_RULE {
        UUID id PK
        UUID business_id FK
        VARCHAR(100) event_type
        INTEGER version
        BOOLEAN active
    }
```

### 17.2 Diccionario de entidades y campos

| Entidad | Campo | Tipo lógico | Clave | Regla / significado |
|---|---|---|---|---|
| `CHART_OF_ACCOUNTS` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CHART_OF_ACCOUNTS` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `CHART_OF_ACCOUNTS` | `code` | `VARCHAR(30)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CHART_OF_ACCOUNTS` | `name` | `VARCHAR(160)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CHART_OF_ACCOUNTS` | `status` | `VARCHAR(20)` | — | Estado controlado por transiciones explícitas. |
| `ACCOUNT` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACCOUNT` | `chart_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `ACCOUNT` | `parent_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `ACCOUNT` | `code` | `VARCHAR(30)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACCOUNT` | `type` | `VARCHAR(30)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACCOUNT` | `currency` | `CHAR(3)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACCOUNTING_PERIOD` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `ACCOUNTING_PERIOD` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `ACCOUNTING_PERIOD` | `starts_at` | `DATE` | — | Marca temporal; definir zona horaria y política UTC. |
| `ACCOUNTING_PERIOD` | `ends_at` | `DATE` | — | Marca temporal; definir zona horaria y política UTC. |
| `ACCOUNTING_PERIOD` | `status` | `VARCHAR(20)` | — | Estado controlado por transiciones explícitas. |
| `JOURNAL_ENTRY` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `JOURNAL_ENTRY` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `JOURNAL_ENTRY` | `period_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `JOURNAL_ENTRY` | `source_domain` | `VARCHAR(40)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `JOURNAL_ENTRY` | `source_ref` | `VARCHAR(100)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `JOURNAL_ENTRY` | `status` | `VARCHAR(20)` | — | Estado controlado por transiciones explícitas. |
| `JOURNAL_ENTRY` | `posted_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `JOURNAL_LINE` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `JOURNAL_LINE` | `entry_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `JOURNAL_LINE` | `account_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `JOURNAL_LINE` | `debit` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `JOURNAL_LINE` | `credit` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `JOURNAL_LINE` | `currency` | `CHAR(3)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `POSTING_RULE` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `POSTING_RULE` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `POSTING_RULE` | `event_type` | `VARCHAR(100)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `POSTING_RULE` | `version` | `INTEGER` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `POSTING_RULE` | `active` | `BOOLEAN` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |

### 17.3 Restricciones de integridad y persistencia

- Toda clave primaria debe ser estable y no reutilizable; tipo UUID es una propuesta lógica, no una afirmación sobre la implementación actual.
- Las claves foráneas internas deben permanecer dentro del mismo contexto de negocio cuando la entidad sea tenant-scoped; usar claves compuestas o validación equivalente según el modelo aprobado.
- Definir índices para claves de búsqueda, filtros por tenant, estados y fechas de consulta; no crear índices sin patrón de acceso documentado.
- Los importes requieren moneda explícita y reglas de redondeo; no usar tipos de punto flotante binario para dinero.
- Los registros confirmados deben preservar historial; corregir mediante reversa/compensación cuando corresponda.
- Los campos de auditoría mínimos (`created_at`, `updated_at`, `created_by`, `updated_by`, `version`) se incorporarán según estándar de persistencia aprobado, sin duplicar mecanismos existentes.
- Las relaciones con dominios externos son referencias contractuales; no implican FK física ni escritura directa.