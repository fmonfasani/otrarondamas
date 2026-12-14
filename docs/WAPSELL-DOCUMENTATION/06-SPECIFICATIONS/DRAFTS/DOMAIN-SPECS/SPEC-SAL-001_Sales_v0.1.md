# WAPSELL — SPEC-SAL-001
## Sales

| Campo | Valor |
|---|---|
| Identificador | `SPEC-SAL-001` |
| Dominio | Sales |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Registrar la operación comercial reconocida, sus líneas, descuentos y documentos comerciales no fiscales. Los comprobantes fiscales son de Billing (SPEC-BIL-001).

## 2. Alcance funcional

**Incluye:** Ventas POS/online/mayorista, líneas snapshot, descuentos, devoluciones, documentos comerciales no fiscales y consultas.

**Excluye:** comprobantes fiscales, CAE y numeración fiscal (Billing, SPEC-BIL-001); capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Reconocer venta por entrega/retiro confirmado según política operativa; registrar POS; devolver/anular mediante compensación; consultar.

## 4. Ownership y límites de contexto

**Owner:** Sales es owner de los registros de venta; Orders del pedido; Payments de los cobros; Billing (SPEC-BIL-001) de los comprobantes fiscales; Accounting de los asientos.

**Entidades conceptuales:** Sale, SaleItem, SaleAdjustment, SaleDocument, SaleReturnReference.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Sale no es Order ni Payment. Regla operativa objetivo: reconocer al confirmar entrega/retiro (ADR-009); tratamiento fiscal/contable requiere validación normativa. Toda venta reconocida termina con un comprobante fiscal autorizado emitido por Billing; no existe venta reconocida sin comprobante ni un registro paralelo de ventas no informadas (ADR-015).
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** PENDING_RECOGNITION → RECOGNIZED → ADJUSTED/VOIDED/PARTIALLY_RETURNED/RETURNED. Vocabulario AS-IS de partida: CONFIRMADA ≈ RECOGNIZED, ANULADA ≈ VOIDED (`EstadoVenta`, VERIFICADO POR CÓDIGO; R8-ORD-002 G1). El momento de reconocimiento difiere entre ADR-009 y R8-ORD-002 C1 (CON-015, DECISION REQUIRED).

**Eventos de dominio candidatos:** SALE_RECOGNIZED, SALE_ADJUSTED, SALE_VOIDED, SALE_RETURNED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): SALES_VIEW, SALES_CREATE, SALES_CANCEL, REFUNDS_MANAGE, RETURNS_VIEW. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): SALES_ADJUST. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-SAL-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-SAL-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-SAL-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-SAL-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-SAL-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-SAL-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-SAL-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-SAL-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-SAL-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-SAL-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-009, ADR-011, ADR-012, ADR-015; R8-ORD-002 (G1, H1, I1, J1; C1 en conflicto con ADR-009, ver CON-015); OR-B4-034.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-SALE-001, INV-SALE-002, INV-SALE-003, INV-ORD-003, INV-AR-002; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-009, ADR-011, ADR-012, ADR-015; R8-ORD-002 (G1, H1, I1, J1; C1 en conflicto con ADR-009, ver CON-015); OR-B4-034. Fuentes de referencia: SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    SALE ||--|{ SALEITEM : contiene
    SALE ||--o{ SALEADJUSTMENT : ajusta
    SALEADJUSTMENT }o--o| SALEITEM : afecta
    SALE ||--o{ SALEDOCUMENT : documenta
    SALE ||--o{ SALERETURNREFERENCE : devuelve
    SALERETURNREFERENCE }o--|| SALEITEM : referencia
    %% SaleDocument es documento comercial no fiscal (remito, presupuesto). El comprobante fiscal es FiscalDocument de Billing y referencia Sale por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Recibir entrega/retiro confirmado o venta POS]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Reconocer venta y fijar snapshot]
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
    participant D as Sales Domain
    participant X as Orders / Fulfillment / Billing / Accounting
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
    [*] --> PENDING_RECOGNITION
    PENDING_RECOGNITION --> RECOGNIZED : entrega o retiro confirmado, o venta POS
    RECOGNIZED --> ADJUSTED
    RECOGNIZED --> PARTIALLY_RETURNED
    PARTIALLY_RETURNED --> RETURNED
    RECOGNIZED --> RETURNED
    RECOGNIZED --> VOIDED
    ADJUSTED --> PARTIALLY_RETURNED
    VOIDED --> [*]
    RETURNED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Sales — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Sales", "Owner de capacidades y datos del dominio")
      System(neighbor, "Orders / Fulfillment / Billing / Accounting", "Dominios relacionados por contratos")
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
    title Sales — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Sales domain", "Domain component", "Reglas y agregados")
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
SALE ||--|{ SALE_ITEM : contains
SALE ||--o{ SALE_ADJUSTMENT : adjusts
SALE ||--o{ SALE_RETURN : returned_by
SALE_RETURN ||--|{ SALE_RETURN_ITEM : contains
SALE_ITEM ||--o{ SALE_RETURN_ITEM : returned_item
SALE ||--o{ SALE_STATUS_HISTORY : records
    SALE {
        UUID id PK
        UUID business_id FK
        VARCHAR(60) sale_number
        UUID customer_ref
        UUID source_order_ref
        VARCHAR(24) status
        CHAR(3) currency
        DECIMAL(19,4) gross_total
        DECIMAL(19,4) net_total
        TIMESTAMP recognized_at
    }
    SALE_ITEM {
        UUID id PK
        UUID sale_id FK
        UUID product_ref
        VARCHAR(80) sku_snapshot
        VARCHAR(200) description_snapshot
        DECIMAL(18,4) quantity
        DECIMAL(19,4) unit_price
        DECIMAL(19,4) line_total
    }
    SALE_ADJUSTMENT {
        UUID id PK
        UUID sale_id FK
        VARCHAR(30) adjustment_type
        DECIMAL(19,4) amount
        VARCHAR(255) reason
        UUID approved_by
    }
    SALE_RETURN {
        UUID id PK
        UUID sale_id FK
        VARCHAR(60) return_number
        VARCHAR(255) reason
        VARCHAR(24) status
        TIMESTAMP requested_at
    }
    SALE_RETURN_ITEM {
        UUID id PK
        UUID return_id FK
        UUID sale_item_id FK
        DECIMAL(18,4) quantity
        DECIMAL(19,4) refund_amount
    }
    SALE_STATUS_HISTORY {
        UUID id PK
        UUID sale_id FK
        VARCHAR(24) from_status
        VARCHAR(24) to_status
        UUID actor_ref
        TIMESTAMP occurred_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / validación |
|---|---|---|---|---|
| `SALE` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE` | `business_id` | `UUID` | FK | Contexto de negocio, distinto de identidad global cuando el modelo lo establezca. |
| `SALE` | `sale_number` | `VARCHAR(60)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE` | `customer_ref` | `UUID` | — | Referencia estable; validar integridad y autorización. |
| `SALE` | `source_order_ref` | `UUID` | — | Referencia estable; validar integridad y autorización. |
| `SALE` | `status` | `VARCHAR(24)` | — | Estado gobernado por lifecycle y transiciones explícitas. |
| `SALE` | `currency` | `CHAR(3)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE` | `gross_total` | `DECIMAL(19,4)` | — | Valor decimal con moneda/unidad y precisión explícita. |
| `SALE` | `net_total` | `DECIMAL(19,4)` | — | Valor decimal con moneda/unidad y precisión explícita. |
| `SALE` | `recognized_at` | `TIMESTAMP` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `SALE_ITEM` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ITEM` | `sale_id` | `UUID` | FK | Referencia estable; validar integridad y autorización. |
| `SALE_ITEM` | `product_ref` | `UUID` | — | Referencia estable; validar integridad y autorización. |
| `SALE_ITEM` | `sku_snapshot` | `VARCHAR(80)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ITEM` | `description_snapshot` | `VARCHAR(200)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ITEM` | `quantity` | `DECIMAL(18,4)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ITEM` | `unit_price` | `DECIMAL(19,4)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ITEM` | `line_total` | `DECIMAL(19,4)` | — | Valor decimal con moneda/unidad y precisión explícita. |
| `SALE_ADJUSTMENT` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ADJUSTMENT` | `sale_id` | `UUID` | FK | Referencia estable; validar integridad y autorización. |
| `SALE_ADJUSTMENT` | `adjustment_type` | `VARCHAR(30)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ADJUSTMENT` | `amount` | `DECIMAL(19,4)` | — | Valor decimal con moneda/unidad y precisión explícita. |
| `SALE_ADJUSTMENT` | `reason` | `VARCHAR(255)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_ADJUSTMENT` | `approved_by` | `UUID` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_RETURN` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_RETURN` | `sale_id` | `UUID` | FK | Referencia estable; validar integridad y autorización. |
| `SALE_RETURN` | `return_number` | `VARCHAR(60)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_RETURN` | `reason` | `VARCHAR(255)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_RETURN` | `status` | `VARCHAR(24)` | — | Estado gobernado por lifecycle y transiciones explícitas. |
| `SALE_RETURN` | `requested_at` | `TIMESTAMP` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `SALE_RETURN_ITEM` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_RETURN_ITEM` | `return_id` | `UUID` | FK | Referencia estable; validar integridad y autorización. |
| `SALE_RETURN_ITEM` | `sale_item_id` | `UUID` | FK | Referencia estable; validar integridad y autorización. |
| `SALE_RETURN_ITEM` | `quantity` | `DECIMAL(18,4)` | — | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_RETURN_ITEM` | `refund_amount` | `DECIMAL(19,4)` | — | Valor decimal con moneda/unidad y precisión explícita. |
| `SALE_STATUS_HISTORY` | `id` | `UUID` | PK | Atributo propio; definir formato, unicidad, longitud y retención. |
| `SALE_STATUS_HISTORY` | `sale_id` | `UUID` | FK | Referencia estable; validar integridad y autorización. |
| `SALE_STATUS_HISTORY` | `from_status` | `VARCHAR(24)` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `SALE_STATUS_HISTORY` | `to_status` | `VARCHAR(24)` | — | Timestamp UTC; preservar momento y actor del cambio. |
| `SALE_STATUS_HISTORY` | `actor_ref` | `UUID` | — | Referencia estable; validar integridad y autorización. |
| `SALE_STATUS_HISTORY` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC; preservar momento y actor del cambio. |

### 17.3 Reglas de integridad, índices y aislamiento

- Toda entidad tenant-scoped debe incluir tenant scope explícito o derivarlo de una relación validada; nunca confiar en el tenant enviado por el cliente sin verificar membership/contexto.
- Definir unicidad de claves públicas, hostnames, números de operación y códigos dentro del ámbito correcto.
- Índices candidatos: tenant_id + status, tenant_id + key, hostname normalizado y fechas de lifecycle.
- Las operaciones sensibles (suspensión, reactivación, cambio de plan, devolución, anulación) requieren actor, motivo, timestamp y audit trail.
- Los snapshots comerciales deben conservar precios, descripciones y condiciones aceptadas al momento de la operación.
- Las referencias cross-domain no deben crear dependencias físicas entre bounded contexts sin decisión arquitectónica.