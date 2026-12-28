# SSD-REP-001 — Reputación: comercial y profesional, separadas

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-REP-001 |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-REP-01..07 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda como aprobada **D-RED-12 A**: reputación comercial y profesional separadas, siempre con la cantidad de opiniones |
| Fecha | 2026-12-21 |
| Módulo | N7 `reputation` (nuevo) |
| Se usa en | **Ambos**: App (tienda, perfil y vidriera) y Panel (búsqueda de creadores; opinar al cerrar un acuerdo) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-COL-001, SSD-CRE-001 |
| Depende de | Valoraciones de pedidos EXISTENTES, SSD-COL-001 (acuerdos cerrados), SSD-CRE-001 (vidriera), SSD-RED-000 |
| Bloquea | SSD-BST-001 (Impulsa usa la reputación como requisito, no como ranking) |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-REP-001-bpmn/`](SSD-REP-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, con las 40 secciones. **La reputación comercial ya existe** (valoraciones de pedidos entregados con promedio y cantidad); la **profesional es TO-BE** y depende de Colaboraciones, que no está construida |
| 0.2 | 2026-12-28 | El Owner aprueba D-REP con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 C, 02 B, 03 A, 04 A, 05 A, 06 A, 07 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Muestra **qué opina la gente** de un comercio y de un creador, en dos carteles separados que nunca se mezclan:

- **Comercial**: lo que opinan los compradores de una tienda. **Ya existe**: estrellas de 1 a 5 al recibir un pedido, promedio, cantidad y últimos comentarios con el nombre recortado («Juana P.»).
- **Profesional**: lo que opinan los comercios de un creador al cerrar un acuerdo. **No existe**: es TO-BE y necesita Colaboraciones.

Analogía: son dos libros de visitas distintos. Uno en la puerta de la tienda, que firman los clientes. Otro en el estudio del creador, que firman los comercios con los que trabajó. Nadie suma las firmas de los dos libros.

Regla de oro (D-RED-12 A): siempre se muestra **cuántas opiniones** hay al lado del promedio. Y no hay puntaje calculado por Wapsell sobre personas: solo opiniones de personas y hechos contables (acuerdos cumplidos).

## 3. Contexto del negocio

Los comercios necesitan elegir creadores confiables y los compradores, tiendas confiables. La valoración de pedidos ya cumple el segundo caso para la tienda online; falta el primero.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-REP-01 | Ver la reputación comercial donde se elige una tienda | Promedio y cantidad en la tienda (EXISTE) y en Explorar |
| O-REP-02 | Ver la reputación profesional donde se elige un creador | Promedio, cantidad y acuerdos cumplidos en la vidriera |
| O-REP-03 | Que solo opine quien tuvo la experiencia | Pedido entregado; acuerdo cerrado |
| O-REP-04 | Nunca mezclar las dos | Tablas, pantallas y eventos separados |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Reputación comercial AS-IS y dónde más se muestra | Puntajes calculados por Wapsell (estilo «score») |
| Opinión del comercio al creador al cerrar un acuerdo | Rankings (Impulsa usa mérito con reglas propias) |
| Hechos contables: acuerdos cumplidos e incumplidos | Reputación de candidatos o empleados (D-REP-06) |
| Respuesta pública del opinado | Opiniones anónimas |
| Denuncia y moderación | — |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Comprador | Valora un pedido entregado | Sesión de comprador (EXISTENTE) |
| Comercio | Opina del creador al cerrar un acuerdo; responde valoraciones de su tienda | `CREATORS_MANAGE` para opinar; `REPUTATION_REPLY` para responder (PROPUESTO) |
| Creador | Responde opiniones sobre él | Capacidad CREADOR |
| Plataforma | Modera denuncias | Consola |

## 7. Contexto del dominio y DDD

Bounded context `reputation` con dos agregados separados: **Valoración comercial** (EXISTENTE como `ValoracionPedido`, del contexto de pedidos) y **Opinión profesional** (PROPUESTO). Reputación es una **capa anticorrupción**: lee cada fuente con su adaptador y no conoce sus tablas internas (SSD-RED-000 §8).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ORD[Pedidos: ValoracionPedido EXISTENTE] -->|adaptador| REPC[Reputación comercial]
  COL[Colaboraciones PROPUESTO] -- AgreementFulfilled y Breached --> REPP[Reputación profesional PROPUESTO]
  REPC --> TIENDA[Tienda EXISTENTE]
  REPC --> EXP[Explorar]
  REPP --> CRE[Vidriera del creador EXISTENTE]
  REPP --> BST[Impulsa]
  REPC x--x REPP
```

| Relación | Patrón | Contrato |
|---|---|---|
| Pedidos → comercial | Capa anticorrupción | `OrderRatingsService.summary` (EXISTENTE) |
| Colaboraciones → profesional | Publicador / suscriptor | `collaborations.AgreementFulfilled`, `AgreementBreached`, `AgreementCancelled` |
| Comercial ↔ profesional | Ninguna | D-RED-12 A |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Pedidos | `ValoracionPedido`, resumen público | EXISTENTE |
| Colaboraciones | Acuerdos cerrados y quién incumplió | PROPUESTO |
| Creadores | Vidriera donde se muestra | EXISTENTE |
| Explorar | Tarjetas de tiendas | EXISTENTE |

## 10. Glosario

| Término | Significado |
|---|---|
| Valoración comercial | Estrellas de un comprador a un pedido entregado |
| Opinión profesional | Estrellas de un comercio a un creador al cerrar un acuerdo |
| Hechos | Cantidad de acuerdos cumplidos e incumplidos, sin cálculo |
| Respuesta | Texto público del opinado, una vez |

## 11. Procesos AS-IS

Verificado en `a4a2ebd`:

| Hecho | Evidencia |
|---|---|
| El comprador valora un pedido con 1 a 5 estrellas y comentario opcional, solo si está ENTREGADO | `order-ratings.service.ts` (`rate`, chequeo `order.estado !== 'ENTREGADO'`) |
| Una valoración por pedido | `ValoracionPedido @@unique([businessId, pedidoId])` |
| Resumen público de la tienda: promedio con un decimal, cantidad y últimos comentarios | `GET /:businessSlug/tienda/valoraciones` (`order-ratings.controller.ts:43`), `summary` |
| El nombre se muestra recortado | `publicName` («Juana Pérez» → «Juana P.») |
| El promedio se muestra desde la primera valoración | `summary`: `promedio` cuando `cantidad > 0` |
| Se valora desde el detalle del pedido en la tienda | `_customer.tienda_.$slug_.pedido.$id.tsx` |
| Solo pedidos de la tienda online: una venta de mostrador no se puede valorar | `ValoracionPedido` cuelga de `Pedido` |
| No hay respuesta del comercio ni denuncia de valoraciones | Sin campos ni rutas |
| No hay reputación profesional | Sin tablas; Colaboraciones sin construir |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-REP-01 | Valorar un pedido | AS-IS, sin cambios |
| P-REP-02 | Opinar de un creador | Al cerrar un acuerdo (cumplido o incumplido), el comercio puede dejar estrellas y comentario |
| P-REP-03 | Responder | El opinado responde una vez, en público |
| P-REP-04 | Denunciar | Cualquiera denuncia; la plataforma revisa (D-RED-11) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-REP-02 | Opinar de un creador al cerrar el acuerdo | `REP-opinion-profesional.bpmn` |
| P-REP-03, 04 | Responder y denunciar | `REP-respuesta-y-denuncia.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-REP-01 | Comprador valora | AS-IS | Pedido no entregado: rechazado (AS-IS) |
| CU-REP-02 | Comercio opina de un creador | Opinión visible en la vidriera | Acuerdo cancelado antes de empezar: no se opina |
| CU-REP-03 | Ver la vidriera | Estrellas, cantidad y acuerdos cumplidos | Menos de 3 opiniones: «Pocas opiniones todavía» (D-REP-03) |
| CU-REP-04 | Creador responde | Respuesta debajo de la opinión | Ya respondió: 409 |
| CU-REP-05 | Denunciar una opinión | La plataforma revisa | — |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-REP-01 | Como comercio quiero saber si un creador cumple | Veo acuerdos cumplidos, incumplidos y opiniones de otros comercios |
| HU-REP-02 | Como creador quiero responder una opinión injusta | Una respuesta pública |
| HU-REP-03 | Como comprador quiero saber si una tienda es buena | Promedio con la cantidad al lado |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-REP-001 | Comercial y profesional nunca se suman ni se muestran como un solo número (D-RED-12 A) | PROPUESTO (decisión aprobada) |
| BR-REP-002 | Todo promedio va con la cantidad de opiniones | EXISTENTE en la tienda; PROPUESTO en el resto |
| BR-REP-003 | Solo opina quien tuvo la experiencia: pedido ENTREGADO o acuerdo cerrado | EXISTENTE (pedido); PROPUESTO (acuerdo) |
| BR-REP-004 | Una opinión profesional por acuerdo, de 1 a 5 estrellas, comentario hasta 500 | PROPUESTO |
| BR-REP-005 | El plazo para opinar es de 30 días desde el cierre del acuerdo | PROPUESTO |
| BR-REP-006 | Los hechos (acuerdos cumplidos e incumplidos) se cuentan, no se califican | PROPUESTO |
| BR-REP-007 | El opinado responde una sola vez; la respuesta se puede editar 24 horas | PROPUESTO (D-REP-04) |
| BR-REP-008 | Una opinión solo se quita por moderación de plataforma | PROPUESTO |
| BR-REP-009 | El promedio profesional se muestra desde 3 opiniones (D-REP-03) | PROPUESTO (D-REP-03 A, aprobada 2026-12-28) |
| BR-REP-010 | Wapsell no calcula puntajes sobre personas (antecedente D-CASH-20) | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Opinar un acuerdo no cerrado | 409 `ACUERDO_ABIERTO` |
| Opinar dos veces | 409 `YA_OPINASTE` |
| Opinar fuera de plazo | 409 `PLAZO_VENCIDO` |
| Responder dos veces | 409 `YA_RESPONDISTE` |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class ValoracionPedido {
    pedidoId
    estrellas
    comentario
  }
  class ProfessionalReview {
    agreementId
    creatorUserId
    estrellas
    comentario
    respuesta
    estado
  }
  class ProfessionalFacts {
    creatorUserId
    cumplidos
    incumplidos
  }
  ProfessionalReview ..> ProfessionalFacts : misma persona, sin sumar
```

`ValoracionPedido` es EXISTENTE. `ProfessionalReview` y `ProfessionalFacts` son PROPUESTOS; los hechos son una lectura, no una tabla.

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| `ValoracionPedido` | N | RLS por negocio | EXISTENTE |
| `ValoracionPedido.respuesta`, `respuestaAt` (columnas nuevas) | N | Ídem | PROPUESTO (D-REP-04) |
| `ProfessionalReview` | C | Política OR negocio o creador (D-COL-11 A); lectura pública por puerto | PROPUESTO |
| `ReviewReport` | P (del denunciante) | RLS por persona | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Pedido ||--o| ValoracionPedido : "valorado"
  Cliente ||--o{ ValoracionPedido : "valora"
  Empresa ||--o{ ProfessionalReview : "opina"
  User ||--o{ ProfessionalReview : "recibe"
  ProfessionalReview ||--o{ ReviewReport : "denunciada"
  ValoracionPedido {
    string businessId
    string id PK
    string pedidoId UK
    int estrellas
    string comentario
    string respuesta
  }
  ProfessionalReview {
    string businessId
    string id PK
    string agreementId UK
    string creatorUserId FK
    int estrellas
    string comentario
    string respuesta
    string estado
  }
  ReviewReport {
    string id PK
    string denuncianteUserId FK
    string reviewTipo
    string reviewId
    string motivo
    string estado
  }
```

| Campo | Significado |
|---|---|
| `estado` (profesional) | VISIBLE u OCULTA_POR_PLATAFORMA |
| `reviewTipo` | COMERCIAL o PROFESIONAL |

## 21. Estados y transiciones

### 21.1 Opinión profesional (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> HABILITADA : acuerdo cerrado
  HABILITADA --> VISIBLE : el comercio opina
  HABILITADA --> VENCIDA : pasan 30 días
  VISIBLE --> RESPONDIDA : el creador responde
  VISIBLE --> OCULTA : moderación
  RESPONDIDA --> OCULTA : moderación
```

### 21.2 Valoración comercial (EXISTENTE, con respuesta PROPUESTA)

```mermaid
stateDiagram-v2
  [*] --> PEDIDO_ENTREGADO
  PEDIDO_ENTREGADO --> VALORADA : el comprador valora
  VALORADA --> RESPONDIDA : el comercio responde, PROPUESTO
  VALORADA --> OCULTA : moderación, PROPUESTO
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(buyer, "Comprador", "Valora pedidos")
  Person(shop, "Comercio", "Opina de creadores")
  Person(cre, "Creador", "Responde")
  System(wapsell, "Wapsell", "Reputación")
  Rel(buyer, wapsell, "App")
  Rel(shop, wapsell, "Panel")
  Rel(cre, wapsell, "App")
```

```mermaid
C4Container
  Container(remix, "wapsell-remix", "Remix", "App y panel")
  Container(api, "api", "NestJS", "orders y reputation")
  ContainerDb(pg, "PostgreSQL", "RLS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "reputation") {
    Component(com, "Adaptador comercial", "NestJS", "Lee OrderRatingsService EXISTENTE")
    Component(pro, "ProfessionalReviewsService", "NestJS", "Opiniones y respuestas")
    Component(facts, "Lector de hechos", "NestJS", "Cuenta acuerdos de COL")
    Component(pub, "Lector público", "Cliente de sistema", "Resumen por creador")
  }
  Rel(pub, pro, "resume")
  Rel(pub, facts, "cuenta")
```

## 23. Arquitectura backend

```
apps/api/src/orders/order-ratings.*     (EXISTENTE; suma la respuesta del comercio si D-REP-04 A)
apps/api/src/reputation/                (PROPUESTO)
  reputation.module.ts
  professional-reviews.controller.ts    # panel y persona
  professional-reviews.service.ts
  public-reputation.reader.ts           # lista permitida del cliente de sistema
  reputation.subscriber.ts              # COL: habilita la opinión al cierre
```

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Estado |
|---|---|---|
| `GET /:slug/tienda/valoraciones` | Público | EXISTENTE |
| `GET/POST /:slug/tienda/mis-pedidos/:id/valoracion` | Comprador | EXISTENTE |
| `POST /valoraciones/:id/respuesta` | `REPUTATION_REPLY` | PROPUESTO |
| `POST /red/acuerdos/:agreementId/opinion` | `CREATORS_MANAGE` | PROPUESTO: `{ estrellas, comentario? }` |
| `POST /red/creador/opiniones/:businessId/:id/respuesta` | Creador dueño | PROPUESTO |
| `GET /red/@/:alias/reputacion` | Público | PROPUESTO: `{ promedio?, cantidad, cumplidos, incumplidos, recientes[] }` |
| `POST /red/opiniones/denuncias` | Persona | PROPUESTO |

## 25. Eventos de dominio e integración

Consume: `collaborations.AgreementFulfilled`, `AgreementBreached`, `AgreementCancelled`.

Produce:

| Evento | Payload | Consumidores |
|---|---|---|
| `reputation.ProfessionalReviewed` | reviewId, creatorUserId, estrellas | Impulsa (requisito), PI |
| `reputation.ReviewReplied` | reviewId | PI |
| `reputation.ReviewHidden` | reviewId, tipo | PI |

## 26. Arquitectura frontend

| Superficie | Ubicación | Estado |
|---|---|---|
| Tienda | Bloque de valoraciones | EXISTENTE |
| Explorar | Estrellas y cantidad en la tarjeta de tienda | PROPUESTO |
| Vidriera del creador (panel y perfil público) | Bloque profesional: estrellas, cantidad, cumplidos | PROPUESTO |
| Panel, cierre de acuerdo | Formulario de opinión | PROPUESTO (en la vista de acuerdo de COL) |
| App del creador | Mis opiniones, con responder | PROPUESTO |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  T[Tienda EXISTENTE] --> V1[REP-V01 Valoraciones de la tienda EXISTENTE]
  P[Panel: acuerdo cerrado] --> V2[REP-V02 Opinar del creador]
  CV[Vidriera del creador] --> V3[REP-V03 Reputación profesional]
  A[App: Mi cuenta, Red] --> V4[REP-V04 Mis opiniones]
  PV[Panel: Reportes o Clientes] --> V5[REP-V05 Responder valoraciones]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[Acuerdo CUMPLIDO] --> B[Aviso: contanos cómo te fue]
  B --> C[REP-V02 Estrellas y comentario]
  C --> D[Opinión visible en la vidriera]
  D --> E[El creador responde desde REP-V04]
```

### 27.3 User journey

```mermaid
journey
  title Comercio que elige un creador
  section Buscar
    Abre la vidriera: 4: Comercio
    Ve 12 opiniones y 10 acuerdos cumplidos: 5: Comercio
  section Trabajar
    Cierra un acuerdo cumplido: 4: Comercio
    Deja su opinión: 4: Comercio
  section Creador
    Lee la opinión y responde: 4: Creador
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[REP-V03 Bloque profesional] -->|Ver todas| W2[Lista de opiniones]
  W2 -->|Denunciar| W3[Hoja de motivos]
  W4[REP-V02 Formulario] -->|Enviar| W1
  W5[REP-V04 Mis opiniones] -->|Responder| W6[Campo de respuesta]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinOpiniones
  Cargando --> PocasOpiniones : menos de 3
  Cargando --> ConPromedio : 3 o más
  Cargando --> Error
  Error --> Cargando : reintentar
```

### REP-V01 — Valoraciones de la tienda (EXISTENTE)

| Campo | Valor |
|---|---|
| Ubicación | Tienda de la App |
| Contenido | Promedio, cantidad, últimos comentarios con «Nombre I.» |
| Cambio propuesto | Mostrar la respuesta del comercio debajo (D-REP-04) |

### REP-V02 — Opinar del creador (PROPUESTO, Panel)

| Campo | Valor |
|---|---|
| Ubicación | Detalle del acuerdo cerrado (vista de SSD-COL-001) |
| Campos | Estrellas 1 a 5, comentario hasta 500 |
| Estados | Habilitada, enviada, vencida |

### REP-V03 — Reputación profesional (PROPUESTO)

| Campo | Valor |
|---|---|
| Ubicación | Vidriera del creador en el panel y perfil público |
| Contenido | «4,6 · 12 opiniones · 10 acuerdos cumplidos, 1 incumplido»; con menos de 3: «Pocas opiniones todavía» |

### REP-V04 — Mis opiniones (PROPUESTO, App del creador)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.opiniones` |
| Contenido | Opiniones recibidas, botón Responder |

### REP-V05 — Responder valoraciones (PROPUESTO, Panel)

| Campo | Valor |
|---|---|
| Ubicación | Lista de valoraciones de la tienda en el panel (D-REP-04) |
| Permiso | `REPUTATION_REPLY` |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
Eventos de §25 y las valoraciones existentes.

### 28.B Contrato canónico
Caso = acuerdo (profesional) o pedido (comercial).

### 28.C Análisis
Tiempo entre el cierre y la opinión; tasa de opinión.

### 28.D Data Mining
Agregados por rubro; nunca un puntaje propio de Wapsell.

### 28.E Process Mining
Variantes: opinión con respuesta, opinión ocultada.

### 28.F Visualización
Bandera `--reputation-log` en `process-check.cli.ts`.

### 28.G Gobierno de datos
Nombres recortados en público (patrón `publicName`); el comercio que opina se muestra con su nombre comercial.

## 29. Seguridad y aislamiento multi-tenant

- Valoraciones por negocio (EXISTENTE); opiniones profesionales con política OR.
- Lectura pública por puerto con columnas públicas.
- Test: un comercio sin acuerdo cerrado no puede opinar de ese creador.

## 30. Integridad transaccional y concurrencia

- `@@unique([businessId, agreementId])` en `ProfessionalReview`.
- La respuesta se guarda con `updateMany` condicionado a `respuesta IS NULL`.

## 31. Auditoría y trazabilidad

- `AuditLog` del negocio al opinar y responder.
- `PersonAuditLog` del creador al responder y denunciar.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Opiniones por semana | Producto |
| Denuncias abiertas | Moderación |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-REP-01 | Resumen público | p95 < 200 ms, cacheable 60 s como Explorar |
| NFR-REP-02 | Compatibilidad | La valoración de pedidos no cambia su contrato |

## 34. Testing y estrategia QA

- No regresión de `order-ratings.service.spec.ts`.
- Integración: acuerdo cumplido habilita opinión; plazo de 30 días; una sola respuesta.
- Separación: ningún endpoint devuelve un número que mezcle las dos.

## 35. Criterios UAT

- [ ] La vidriera muestra estrellas profesionales con la cantidad al lado.
- [ ] Con 2 opiniones dice «Pocas opiniones todavía».
- [ ] La tienda sigue mostrando sus valoraciones como hoy.
- [ ] El creador responde una vez.

## 36. Migración y compatibilidad

- Columnas nuevas opcionales en `ValoracionPedido` (si D-REP-04 A).
- Tablas nuevas para lo profesional; se construye después de COL.
- Rollback: borrar columnas nuevas y tablas.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Opiniones de venganza | Solo con acuerdo cerrado, respuesta y denuncia |
| Confundir las dos reputaciones | Bloques separados con títulos distintos |
| Puntaje opaco | No se calcula ninguno (BR-REP-010) |

### 37.2 Decisiones

Heredada y aprobada: **D-RED-12 A**.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-REP-01 | ¿Qué forma la reputación profesional? | A) Solo opiniones de comercios · B) Solo hechos automáticos (cumplidos, a tiempo) · C) Opiniones y hechos, mostrados por separado, sin combinarlos | **C — APROBADA 2026-12-28** |
| D-REP-02 | ¿El creador opina del comercio? | A) Sí, al cerrar el acuerdo, visible para otros creadores · B) No en esta etapa | **B — APROBADA 2026-12-28** |
| D-REP-03 | ¿Desde cuántas opiniones se muestra el promedio profesional? | A) Desde 3 · B) Desde 1 | **A — APROBADA 2026-12-28**; la tienda queda como hoy (desde 1) |
| D-REP-04 | ¿El opinado puede responder? | A) Sí, una vez y en público, también el comercio a sus valoraciones · B) No | **A — APROBADA 2026-12-28** |
| D-REP-05 | ¿Se muestra la reputación comercial en Explorar? | A) Sí, estrellas y cantidad en la tarjeta · B) Solo en la tienda | **A — APROBADA 2026-12-28** |
| D-REP-06 | ¿Reputación de candidatos de Trabajo? | A) No en esta etapa · B) El comercio opina a los 30 días del ingreso | **A — APROBADA 2026-12-28**: una relación laboral es delicada |
| D-REP-07 | ¿Las ventas de mostrador se pueden valorar? | A) No: solo pedidos, como hoy · B) Sí, con un link en el comprobante | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-REP-01 | BR-REP-002, 003 | P-REP-01 | REP-V01 | No regresión |
| O-REP-02 | BR-REP-004..006, 009 | P-REP-02 | REP-V02, V03 | Opinión |
| O-REP-03 | BR-REP-003, 005 | P-REP-02 | REP-V02 | Plazo |
| O-REP-04 | BR-REP-001, 010 | — | Todas | Separación |

## 39. Diagramas de secuencia

### 39.1 Opinar de un creador

```mermaid
sequenceDiagram
  autonumber
  participant COL as Colaboraciones
  participant R as reputation
  participant DB as Postgres
  actor C as Comercio
  COL->>R: AgreementFulfilled
  R->>DB: habilita la opinión por 30 días
  R-->>C: aviso
  C->>R: POST opinion con estrellas
  R->>DB: ProfessionalReview única por acuerdo
  R->>DB: AuditLog
```

### 39.2 Valorar un pedido (EXISTENTE)

```mermaid
sequenceDiagram
  autonumber
  actor B as Comprador
  participant API as order-ratings
  participant DB as Postgres
  B->>API: POST valoracion con estrellas
  API->>DB: verifica pedido ENTREGADO
  API->>DB: ValoracionPedido única por pedido
  API-->>B: gracias
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`REP-opinion-profesional.bpmn`](SSD-REP-001-bpmn/REP-opinion-profesional.bpmn) | Opinión del comercio al cerrar un acuerdo | TO-BE |
| [`REP-respuesta-y-denuncia.bpmn`](SSD-REP-001-bpmn/REP-respuesta-y-denuncia.bpmn) | Respuesta y denuncia | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
