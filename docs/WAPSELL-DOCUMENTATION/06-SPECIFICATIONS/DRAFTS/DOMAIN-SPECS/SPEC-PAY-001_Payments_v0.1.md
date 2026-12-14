# WAPSELL — SPEC-PAY-001
## Payments

| Campo | Valor |
|---|---|
| Identificador | `SPEC-PAY-001` |
| Dominio | Payments |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar intentos, pagos, autorizaciones, capturas, reembolsos, contracargos y conciliación con proveedores.

## 2. Alcance funcional

**Incluye:** MP/Stripe y futuros proveedores; webhooks, reintentos, idempotencia, refunds, chargebacks, settlement y conciliación.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Crear intent; autorizar/capturar; recibir webhook; consultar; reembolsar; conciliar; resolver discrepancias.

## 4. Ownership y límites de contexto

**Owner:** Payments es owner del ciclo de vida financiero del pago; los adaptadores de proveedor (Integrations) son owners del transporte; Cash y Accounting consumen eventos.

**Entidades conceptuales:** Payment, PaymentIntent, PaymentAttempt, ProviderTransaction, Refund, Chargeback, Settlement.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Payment es fuente canónica; PaymentIntent representa intención/intento. Pago legacy queda en compatibilidad. Aprobación de gateway no implica liquidación ni efectivo. El pago parcial es válido y el sobrepago se rechaza por defecto (R8-PAY-002 D1, E1); el ciclo del pago es independiente del de la venta (C1).
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** PaymentIntent CREATED → REQUIRES_ACTION → AUTHORIZED → CAPTURED/FAILED/CANCELLED. Payment conserva el vocabulario AS-IS como punto de partida (R8-PAY-002 A1; `EstadoPago`, VERIFICADO POR CÓDIGO): PENDIENTE → EN_PROCESO → APROBADO/RECHAZADO; CANCELADO; REEMBOLSADO_PARCIAL/REEMBOLSADO_TOTAL. El reembolso es un hecho separado (Refund).

**Eventos de dominio candidatos:** PAYMENT_INTENT_CREATED, PAYMENT_AUTHORIZED, PAYMENT_CAPTURED, PAYMENT_FAILED, REFUND_ISSUED, SETTLEMENT_RECONCILED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): PAYMENTS_VIEW, PAYMENTS_REGISTER (registrar y cancelar pagos pendientes, OR-B4-025), PAYMENTS_REFUND, PAYMENTS_CONFIGURE (solo Owner, OR-B4-033). Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): PAYMENTS_RECONCILE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-PAY-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-PAY-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-PAY-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-PAY-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-PAY-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-PAY-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-PAY-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-PAY-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-PAY-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-PAY-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-007, ADR-010, ADR-013; R8-PAY-002, R8-PAY-003; OR-B4-016, OR-B4-025, OR-B4-032, OR-B4-033.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-PAY-001, INV-PAY-002, INV-PAY-003, INV-PAY-004, INV-CASH-003, INV-PROC-009; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-007, ADR-010, ADR-013; R8-PAY-002, R8-PAY-003; OR-B4-016, OR-B4-025, OR-B4-032, OR-B4-033. Fuentes de referencia: SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    PAYMENTINTENT ||--o{ PAYMENTATTEMPT : intenta
    PAYMENTINTENT |o--o{ PAYMENT : resulta
    PAYMENTATTEMPT ||--o| PROVIDERTRANSACTION : registra
    PAYMENT ||--o{ REFUND : reembolsa
    PAYMENT ||--o{ CHARGEBACK : disputa
    SETTLEMENT ||--o{ PAYMENT : liquida
    %% Payment referencia Order y Sale por ID; un pedido admite pagos parciales y rechaza sobrepago (R8-PAY-002 D1, E1).
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear intent]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[autorizar/capturar]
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
    participant D as Payments Domain
    participant X as Integrations / Cash / Accounting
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
    state "PaymentIntent (ADR-007)" as PI {
      [*] --> CREATED
      CREATED --> REQUIRES_ACTION
      REQUIRES_ACTION --> AUTHORIZED
      CREATED --> AUTHORIZED
      AUTHORIZED --> CAPTURED
      REQUIRES_ACTION --> FAILED
      AUTHORIZED --> FAILED
      CREATED --> CANCELLED
      REQUIRES_ACTION --> CANCELLED
    }
    state "Payment (vocabulario AS-IS, R8-PAY-002 A1)" as PAY {
      [*] --> PENDIENTE
      PENDIENTE --> EN_PROCESO
      PENDIENTE --> APROBADO : pago manual controlado
      EN_PROCESO --> APROBADO
      EN_PROCESO --> RECHAZADO
      PENDIENTE --> CANCELADO
      APROBADO --> REEMBOLSADO_PARCIAL
      APROBADO --> REEMBOLSADO_TOTAL
      REEMBOLSADO_PARCIAL --> REEMBOLSADO_TOTAL
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Payments — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Payments", "Owner de capacidades y datos del dominio")
      System(neighbor, "Integrations / Cash / Accounting", "Dominios relacionados por contratos")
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
    title Payments — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Payments domain", "Domain component", "Reglas y agregados")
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
PAYMENT ||--o{ PAYMENT_TRANSACTION : processes
PAYMENT ||--o{ PAYMENT_ALLOCATION : allocates
PAYMENT ||--o{ REFUND : refunds
SETTLEMENT ||--o{ PAYMENT_RECONCILIATION_ITEM : reconciles
    PAYMENT {
        UUID id PK
        UUID business_id FK
        UUID payer_ref
        CHAR(3) currency
        DECIMAL(19,4) amount
        VARCHAR(24) status
        TIMESTAMP created_at
    }
    PAYMENT_TRANSACTION {
        UUID id PK
        UUID payment_id FK
        VARCHAR(60) provider_code
        VARCHAR(160) provider_transaction_ref
        VARCHAR(30) operation
        VARCHAR(24) status
        TIMESTAMP processed_at
    }
    PAYMENT_ALLOCATION {
        UUID id PK
        UUID payment_id FK
        VARCHAR(140) obligation_ref
        DECIMAL(19,4) allocated_amount
        VARCHAR(24) status
    }
    REFUND {
        UUID id PK
        UUID payment_id FK
        DECIMAL(19,4) amount
        VARCHAR(255) reason
        VARCHAR(24) status
        TIMESTAMP requested_at
    }
    SETTLEMENT {
        UUID id PK
        UUID business_id FK
        VARCHAR(60) provider_code
        VARCHAR(160) external_batch_ref
        DECIMAL(19,4) gross_amount
        DECIMAL(19,4) net_amount
        VARCHAR(24) status
    }
    PAYMENT_RECONCILIATION_ITEM {
        UUID id PK
        UUID settlement_id FK
        VARCHAR(160) transaction_ref
        DECIMAL(19,4) expected_amount
        DECIMAL(19,4) settled_amount
        DECIMAL(19,4) difference
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Descripción / regla |
|---|---|---|---|---|
| `PAYMENT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PAYMENT` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `PAYMENT` | `payer_ref` | `UUID` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PAYMENT` | `currency` | `CHAR(3)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PAYMENT` | `amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `PAYMENT` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `PAYMENT` | `created_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `PAYMENT_TRANSACTION` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PAYMENT_TRANSACTION` | `payment_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PAYMENT_TRANSACTION` | `provider_code` | `VARCHAR(60)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PAYMENT_TRANSACTION` | `provider_transaction_ref` | `VARCHAR(160)` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PAYMENT_TRANSACTION` | `operation` | `VARCHAR(30)` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `PAYMENT_TRANSACTION` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `PAYMENT_TRANSACTION` | `processed_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `PAYMENT_ALLOCATION` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PAYMENT_ALLOCATION` | `payment_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PAYMENT_ALLOCATION` | `obligation_ref` | `VARCHAR(140)` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `PAYMENT_ALLOCATION` | `allocated_amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `PAYMENT_ALLOCATION` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `REFUND` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `REFUND` | `payment_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `REFUND` | `amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `REFUND` | `reason` | `VARCHAR(255)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `REFUND` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `REFUND` | `requested_at` | `TIMESTAMP` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `SETTLEMENT` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `SETTLEMENT` | `business_id` | `UUID` | FK | Identificador del tenant/negocio; validar autorización y alcance. |
| `SETTLEMENT` | `provider_code` | `VARCHAR(60)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `SETTLEMENT` | `external_batch_ref` | `VARCHAR(160)` | — | Timestamp UTC; conservar zona de negocio para presentación y análisis. |
| `SETTLEMENT` | `gross_amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `SETTLEMENT` | `net_amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `SETTLEMENT` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones documentadas. |
| `PAYMENT_RECONCILIATION_ITEM` | `id` | `UUID` | PK | Atributo del agregado; definir obligatoriedad, normalización y retención. |
| `PAYMENT_RECONCILIATION_ITEM` | `settlement_id` | `UUID` | FK | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PAYMENT_RECONCILIATION_ITEM` | `transaction_ref` | `VARCHAR(160)` | — | Referencia estable; puede ser externa al dominio y no implica FK física. |
| `PAYMENT_RECONCILIATION_ITEM` | `expected_amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `PAYMENT_RECONCILIATION_ITEM` | `settled_amount` | `DECIMAL(19,4)` | — | Valor numérico con unidad, moneda o semántica explícita. |
| `PAYMENT_RECONCILIATION_ITEM` | `difference` | `DECIMAL(19,4)` | — | Atributo del agregado; definir obligatoriedad, normalización y retención. |

### 17.3 Integridad y consulta

- Aplicar aislamiento por business_id en consultas, comandos, exportaciones y agregaciones.
- Definir índices por tenant + claves de negocio + períodos temporales; particionamiento solo mediante decisión técnica posterior.
- Valores monetarios requieren moneda, precisión, redondeo y conciliación explícitos.
- Eventos de Process Intelligence deben ser append-only, correlacionables, versionados y deduplicables; preservar event time y ingestion time.
- Métricas deben registrar definición, ventana, unidad, fuente, versión de cálculo y tratamiento de datos incompletos.
- La información personal o financiera debe minimizarse y enmascararse en vistas analíticas cuando no sea necesaria.
- No convertir proyecciones analíticas en fuente de verdad transaccional.