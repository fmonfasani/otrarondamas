# WAPSELL — SPEC-ORD-001
## Orders

| Campo | Valor |
|---|---|
| Identificador | `SPEC-ORD-001` |
| Dominio | Orders |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Administrar pedido comercial confirmado, ítems históricos, ciclo de vida y coordinación con pagos/inventario/fulfillment.

## 2. Alcance funcional

**Incluye:** Canales, snapshots, estados, modificaciones, parciales, cancelaciones, expiración y trazabilidad.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Crear desde checkout/POS/API; confirmar; modificar con autorización; cancelar; consultar; cerrar; resolver excepciones.

## 4. Ownership y límites de contexto

**Owner:** Orders es owner del ciclo de vida del pedido; los demás dominios se referencian por ID y eventos.

**Entidades conceptuales:** Order, OrderItem, OrderTransition, OrderAdjustment, OrderAddressSnapshot.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Orders es owner del pedido y del snapshot de ítems aceptados. Fulfillment es owner de la ejecución; Payments del pago; Inventory de la reserva; Sales de la venta reconocida. CONFIRMADO es el límite de confirmación comercial y CANCELADO es terminal (R8-ORD-002 B1, F1).
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** vocabulario AS-IS como punto de partida (R8-ORD-002 A1, OR-B4-013; `EstadoPedido`, VERIFICADO POR CÓDIGO): RECIBIDO → CONFIRMADO → EN_PREPARACION → LISTO → ASIGNADO → EN_CAMINO → ENTREGADO / PARCIALMENTE_ENTREGADO / ENTREGA_FALLIDA; RECIBIDO → REQUIERE_MODIFICACION o RECHAZADO; CANCELADO terminal. EN_PREPARACION…EN_CAMINO reflejan eventos de Fulfillment (ADR-008) y ENTREGADO significa ejecución completa, no venta, pago ni caja (R8-ORD-002 K1). Los nombres en inglés de la versión anterior (DRAFT, PENDING_CONFIRMATION, CONFIRMED, IN_PROGRESS, FULFILLMENT_PENDING, COMPLETED) se retiran por contradecir esa decisión.

**Eventos de dominio candidatos:** ORDER_CREATED, ORDER_CONFIRMED, ORDER_AMENDED, ORDER_CANCELLED, ORDER_COMPLETED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): ORDERS_VIEW, ORDERS_MANAGE (crear y modificar), ORDER_CONFIRM, ORDER_CANCEL. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-ORD-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-ORD-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-ORD-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-ORD-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-ORD-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-ORD-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-ORD-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-ORD-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-ORD-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-ORD-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-005, ADR-006, ADR-007, ADR-008, ADR-009, ADR-013; R8-ORD-002; OR-B4-013.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-ORD-001 (`WAPSELL_SPEC-ORD-001`, Draft; documento fuente anterior, no este SPEC-ORD-001); SRC-COM-001 (Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-ORD-001, INV-ORD-002, INV-ORD-003, INV-PAY-003; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-005, ADR-006, ADR-007, ADR-008, ADR-009, ADR-013; R8-ORD-002; OR-B4-013. Fuentes de referencia: SRC-ORD-001 (`WAPSELL_SPEC-ORD-001`, Draft; documento fuente anterior, no este SPEC-ORD-001); SRC-COM-001 (Draft).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    ORDER ||--|{ ORDERITEM : contiene
    ORDER ||--o{ ORDERTRANSITION : historial
    ORDER ||--o{ ORDERADJUSTMENT : ajusta
    ORDERADJUSTMENT }o--o| ORDERITEM : afecta
    ORDER ||--|| ORDERADDRESSSNAPSHOT : entrega_en
    %% Order referencia Customer, CheckoutSnapshot, Payment, Fulfillment y Sale por ID.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear desde checkout/POS/API]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[confirmar]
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
    participant D as Orders Domain
    participant X as Checkout / Payments / Inventory / Fulfillment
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
    [*] --> RECIBIDO
    RECIBIDO --> CONFIRMADO : confirmación comercial
    RECIBIDO --> RECHAZADO
    RECIBIDO --> REQUIERE_MODIFICACION
    REQUIERE_MODIFICACION --> CONFIRMADO : cliente acepta
    REQUIERE_MODIFICACION --> CANCELADO : cliente rechaza o vence
    CONFIRMADO --> EN_PREPARACION
    EN_PREPARACION --> LISTO
    LISTO --> ASIGNADO
    ASIGNADO --> EN_CAMINO
    LISTO --> ENTREGADO : retiro en local
    EN_CAMINO --> ENTREGADO
    EN_CAMINO --> PARCIALMENTE_ENTREGADO
    EN_CAMINO --> ENTREGA_FALLIDA
    ENTREGA_FALLIDA --> EN_CAMINO : reintento
    CONFIRMADO --> CANCELADO
    EN_PREPARACION --> CANCELADO
    ENTREGADO --> [*]
    PARCIALMENTE_ENTREGADO --> [*]
    CANCELADO --> [*]
    RECHAZADO --> [*]
    note right of EN_PREPARACION : EN_PREPARACION a EN_CAMINO se reflejan desde eventos de Fulfillment (ADR-008)
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Orders — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Orders", "Owner de capacidades y datos del dominio")
      System(neighbor, "Checkout / Payments / Inventory / Fulfillment", "Dominios relacionados por contratos")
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
    title Orders — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Orders domain", "Domain component", "Reglas y agregados")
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
