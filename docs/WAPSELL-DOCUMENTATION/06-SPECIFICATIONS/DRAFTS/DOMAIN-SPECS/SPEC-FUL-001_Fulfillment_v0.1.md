# WAPSELL — SPEC-FUL-001
## Fulfillment

| Campo | Valor |
|---|---|
| Identificador | `SPEC-FUL-001` |
| Dominio | Fulfillment |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Ejecutar preparación, picking, empaquetado, despacho, asignación logística y entrega/retiro.

## 2. Alcance funcional

**Incluye:** Picking parcial, sustituciones, faltantes, direcciones snapshot, geolocalización, prueba de entrega, código y motivos de falla.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Aceptar orden; preparar; informar faltantes; empaquetar; despachar; rastrear; entregar/retiro; fallar/reintentar.

## 4. Ownership y límites de contexto

**Owner:** Fulfillment es owner de la preparación y la entrega; Inventory es owner de los movimientos de stock; Sales consume el evento de entrega o retiro confirmado.

**Entidades conceptuales:** Fulfillment, FulfillmentItem, PickingTask, Package, Delivery, DriverAssignment, ProofOfDelivery.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Orders es owner del pedido comercial; Fulfillment de la ejecución y la evidencia de entrega; Inventory registra los movimientos físicos de stock. La entrega confirmada y el retiro confirmado son los dos hechos que habilitan el reconocimiento de la venta (ADR-009).
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** PENDING → ACCEPTED → PICKING → PACKED → DISPATCHED → DELIVERED, o PACKED → PICKED_UP (retiro en local); ramas EXCEPTION (faltante), DELIVERY_FAILED (con reintento) y CANCELLED. Vocabulario AS-IS reflejado en el pedido: EN_PREPARACION, LISTO, ASIGNADO, EN_CAMINO, ENTREGADO, PARCIALMENTE_ENTREGADO, ENTREGA_FALLIDA (`EstadoPedido`, VERIFICADO POR CÓDIGO).

**Eventos de dominio candidatos:** FULFILLMENT_ACCEPTED, PICKING_STARTED, PACKAGE_READY, DELIVERY_DISPATCHED, DELIVERY_CONFIRMED, PICKUP_CONFIRMED, DELIVERY_FAILED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): ORDERS_VIEW, ORDERS_MANAGE. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): FULFILLMENT_EXECUTE (preparar, empacar, despachar), DELIVERY_CONFIRM, DRIVER_ASSIGN. REPARTIDOR no es rol de Membership (OR-B4-006): la confirmación por el repartidor se autoriza con el código de entrega de un solo uso (INV-FUL-002), DECISION REQUIRED. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-FUL-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-FUL-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-FUL-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-FUL-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-FUL-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-FUL-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-FUL-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-FUL-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-FUL-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-FUL-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-005, ADR-008, ADR-009; R8-ORD-002 (D1, E1, K1).

**Fuentes de referencia (no son decisiones aprobadas):** SRC-ORD-001 (`WAPSELL_SPEC-ORD-001`, Draft); SRC-COM-001 (Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-FUL-001, INV-FUL-002, INV-ORD-003; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-005, ADR-008, ADR-009; R8-ORD-002 (D1, E1, K1). Fuentes de referencia: SRC-ORD-001 (`WAPSELL_SPEC-ORD-001`, Draft); SRC-COM-001 (Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    FULFILLMENT ||--|{ FULFILLMENTITEM : contiene
    FULFILLMENT ||--o{ PICKINGTASK : prepara
    FULFILLMENT ||--o{ PACKAGE : empaca
    FULFILLMENT ||--o{ DELIVERY : entrega
    DELIVERY ||--o| DRIVERASSIGNMENT : asigna
    DELIVERY ||--o| PROOFOFDELIVERY : evidencia
    %% Fulfillment referencia Order (Orders) y los movimientos de stock (Inventory) por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Aceptar orden]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[Preparar y registrar faltantes]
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
    participant D as Fulfillment Domain
    participant X as Orders / Inventory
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
    PENDING --> ACCEPTED
    ACCEPTED --> PICKING
    PICKING --> PACKED
    PACKED --> DISPATCHED : envío
    PACKED --> PICKED_UP : retiro en local
    DISPATCHED --> DELIVERED
    DISPATCHED --> DELIVERY_FAILED
    DELIVERY_FAILED --> DISPATCHED : reintento
    PENDING --> CANCELLED
    ACCEPTED --> CANCELLED
    PICKING --> EXCEPTION : faltante
    EXCEPTION --> PICKING : sustitución aceptada
    EXCEPTION --> CANCELLED
    DELIVERED --> [*]
    PICKED_UP --> [*]
    CANCELLED --> [*]
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Fulfillment — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Fulfillment", "Owner de capacidades y datos del dominio")
      System(neighbor, "Orders / Inventory", "Dominios relacionados por contratos")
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
    title Fulfillment — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Fulfillment domain", "Domain component", "Reglas y agregados")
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
FULFILLMENT ||--|{ FULFILLMENT_ITEM : prepares
FULFILLMENT ||--o{ PICKING_TASK : assigns
FULFILLMENT ||--o{ SHIPMENT : dispatches
SHIPMENT ||--o{ DELIVERY_ATTEMPT : attempts
DELIVERY_ATTEMPT ||--o{ DELIVERY_PROOF : evidences
    FULFILLMENT {
        UUID id PK
        UUID business_id FK
        VARCHAR(120) order_ref
        VARCHAR(24) status
        VARCHAR(20) priority
        TIMESTAMP created_at
    }
    FULFILLMENT_ITEM {
        UUID id PK
        UUID fulfillment_id FK
        VARCHAR(120) order_item_ref
        DECIMAL(18,4) quantity_to_prepare
        DECIMAL(18,4) quantity_prepared
        VARCHAR(24) status
    }
    PICKING_TASK {
        UUID id PK
        UUID fulfillment_id FK
        UUID assigned_membership_id
        VARCHAR(24) status
        TIMESTAMP started_at
        TIMESTAMP completed_at
    }
    SHIPMENT {
        UUID id PK
        UUID fulfillment_id FK
        VARCHAR(120) carrier_ref
        VARCHAR(120) tracking_code
        VARCHAR(24) status
        TIMESTAMP dispatched_at
    }
    DELIVERY_ATTEMPT {
        UUID id PK
        UUID shipment_id FK
        INTEGER attempt_no
        VARCHAR(40) result
        VARCHAR(160) proof_ref
        TIMESTAMP occurred_at
    }
    DELIVERY_PROOF {
        UUID id PK
        UUID attempt_id FK
        VARCHAR(40) proof_type
        VARCHAR(500) storage_ref
        TIMESTAMP verified_at
    }
```

### 17.2 Diccionario de datos

| Entidad | Campo | Tipo lógico | Clave | Definición / validación |
|---|---|---|---|---|
| `FULFILLMENT` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT` | `business_id` | `UUID` | FK | Contexto de negocio/tenant, validado en cada operación. |
| `FULFILLMENT` | `order_ref` | `VARCHAR(120)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `FULFILLMENT` | `priority` | `VARCHAR(20)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT` | `created_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `FULFILLMENT_ITEM` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT_ITEM` | `fulfillment_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `FULFILLMENT_ITEM` | `order_item_ref` | `VARCHAR(120)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT_ITEM` | `quantity_to_prepare` | `DECIMAL(18,4)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT_ITEM` | `quantity_prepared` | `DECIMAL(18,4)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `FULFILLMENT_ITEM` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `PICKING_TASK` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `PICKING_TASK` | `fulfillment_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `PICKING_TASK` | `assigned_membership_id` | `UUID` | — | Referencia estable; validar existencia, autorización y alcance. |
| `PICKING_TASK` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `PICKING_TASK` | `started_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `PICKING_TASK` | `completed_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `SHIPMENT` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `SHIPMENT` | `fulfillment_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `SHIPMENT` | `carrier_ref` | `VARCHAR(120)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `SHIPMENT` | `tracking_code` | `VARCHAR(120)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `SHIPMENT` | `status` | `VARCHAR(24)` | — | Estado controlado por máquina de estados y transiciones autorizadas. |
| `SHIPMENT` | `dispatched_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `DELIVERY_ATTEMPT` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `DELIVERY_ATTEMPT` | `shipment_id` | `UUID` | FK | Referencia estable; validar existencia, autorización y alcance. |
| `DELIVERY_ATTEMPT` | `attempt_no` | `INTEGER` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `DELIVERY_ATTEMPT` | `result` | `VARCHAR(40)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `DELIVERY_ATTEMPT` | `proof_ref` | `VARCHAR(160)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `DELIVERY_ATTEMPT` | `occurred_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |
| `DELIVERY_PROOF` | `id` | `UUID` | PK | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `DELIVERY_PROOF` | `attempt_id` | `UUID` | FK | Timestamp UTC; conservar actor y correlación para auditoría. |
| `DELIVERY_PROOF` | `proof_type` | `VARCHAR(40)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `DELIVERY_PROOF` | `storage_ref` | `VARCHAR(500)` | — | Dato propio del agregado; validar formato, longitud y unicidad según proveedor/dominio. |
| `DELIVERY_PROOF` | `verified_at` | `TIMESTAMP` | — | Timestamp UTC; conservar actor y correlación para auditoría. |

### 17.3 Reglas de integridad y seguridad

- Definir unicidad por proveedor y ámbito de negocio para identificadores externos; evitar colisiones entre tenants.
- Los tokens, contraseñas, claves API y firmas se gestionan mediante referencias a almacenamiento de secretos.
- Aplicar idempotencia a callbacks, webhooks y sincronizaciones; conservar huella del evento recibido.
- Los webhooks deben verificar firma, timestamp, replay window y estado de la conexión.
- Los índices deben cubrir business/connection + status + created_at, referencias externas y claves de deduplicación.
- Retención y borrado deben considerar obligaciones contractuales, privacidad y trazabilidad.
- Las referencias a dominios operativos no autorizan a Integrations a modificar sus agregados directamente.