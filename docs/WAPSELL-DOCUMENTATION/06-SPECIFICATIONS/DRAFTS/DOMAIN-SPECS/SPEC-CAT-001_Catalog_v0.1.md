# WAPSELL — SPEC-CAT-001
## Catalog

| Campo | Valor |
|---|---|
| Identificador | `SPEC-CAT-001` |
| Dominio | Catalog |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Gobernar identidad de producto, catálogo comercial por negocio, presentaciones, categorías y condiciones de precio/publicación.

## 2. Alcance funcional

**Incluye:** Búsqueda, categorías, atributos, GTIN/SKU, variantes/presentaciones, unidades y precios por canal/segmento si se aprueba.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Crear/adoptar producto; mantener atributos; gestionar presentaciones/unidades; publicar/despublicar; actualizar precio; mapear proveedor.

## 4. Ownership y límites de contexto

**Owner:** Catalog es owner de producto, presentación, categoría y precio comercial; Supplier Catalog referencia ofertas de proveedores.

**Entidades conceptuales:** ProductMaster, BusinessProduct, ProductPresentation, Category, Brand, PriceRule, ProductSupplierReference.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Separar identidad maestra global de producto comercial tenant-scoped. Catálogo es owner de datos descriptivos y precio comercial publicado; Inventory es owner de existencias y Procurement de compra.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** DRAFT → ACTIVE → INACTIVE/ARCHIVED; publicación independiente del ciclo de vida maestro..

**Eventos de dominio candidatos:** PRODUCT_CREATED, PRODUCT_ADOPTED, PRODUCT_UPDATED, PRICE_CHANGED, PRODUCT_PUBLISHED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos candidatos: CATALOG_VIEW, PRODUCT_MANAGE, PRICE_MANAGE, CATALOG_PUBLISH. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-CAT-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-CAT-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-CAT-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-CAT-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-CAT-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-CAT-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-CAT-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-CAT-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-CAT-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-CAT-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** CAI-001/002/003; ADR-004, ADR-006.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0: catálogo de 20 dominios y plantilla de 18 secciones.
- Decision Register: `07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md`.
- AS-IS: `../05-ASIS/` y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: `../05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.
- Invariantes transversales: `../05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md`.
- Ownership: `../04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md`.
- Fuentes especializadas: CAI-001/002/003; ADR-004, ADR-006.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

### 16.1 ERD conceptual

```mermaid
erDiagram
    PRODUCT ||--o{ PRODUCTVARIANT : conceptual_association
    PRODUCTVARIANT ||--o{ PRESENTATION : conceptual_association
    PRESENTATION ||--o{ CATEGORY : conceptual_association
    CATEGORY ||--o{ BRAND : conceptual_association
    BRAND ||--o{ PRODUCTIDENTIFIER : conceptual_association
    PRODUCTIDENTIFIER ||--o{ PRICELIST : conceptual_association
    PRICELIST ||--o{ PRODUCTMEDIA : conceptual_association
    PRODUCTMEDIA ||--o{ PRODUCT : conceptual_association
    %% Candidate relationships; validate cardinality and ownership.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Crear/normalizar producto]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[clasificar]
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
    participant D as Catalog Domain
    participant X as Procurement / Inventory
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
    [*] --> DRAFT
    DRAFT --> REVIEW
    REVIEW --> ACTIVE
    ACTIVE --> INACTIVE
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Catalog — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Catalog", "Owner de capacidades y datos del dominio")
      System(neighbor, "Procurement / Inventory", "Dominios relacionados por contratos")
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
    title Catalog — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Catalog domain", "Domain component", "Reglas y agregados")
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
