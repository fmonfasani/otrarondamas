# SSD-BST-001 — Impulsa: desafíos por mérito con sponsors

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-BST-001 |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-BST-01..08 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda como aprobadas **D-RED-13 A** (solo desafíos por mérito, sin azar) y D-RED-02 A (Wapsell no mueve dinero) |
| Fecha | 2026-12-21 |
| Módulo | N10 `boost` (nuevo) |
| Se usa en | **Ambos**: Panel (ítem Red, tab Impulsa, para el sponsor) y PWA del creador (desafíos) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-ATR-001, SSD-STL-001 |
| Depende de | SSD-ATR-001 (métrica), SSD-STL-001 (premios en dinero, D-STL-06), SSD-REP-001 (requisito opcional), SSD-PRF-001, adenda OFF/LOY (premios en cupón) |
| Bloquea | Nada: es la última etapa del plan |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-BST-001-bpmn/`](SSD-BST-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, con las 40 secciones. **No hay código AS-IS**: ni Impulsa ni sus fuentes (Atribución, Liquidaciones) están construidas. Todo es TO-BE. El plan maestro lo marca «Alta + legal»: este SSD deja el aspecto legal como decisión (D-BST-05) |
| 0.2 | 2026-12-28 | El Owner aprueba D-BST con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Permite que un comercio o una marca (el **sponsor**) arme un **desafío** para creadores: «el que más venda de mis productos en marzo gana $50.000 en productos». Gana quien logra el mejor resultado medible, nunca por sorteo.

Analogía: es el concurso de vidrieras del barrio, pero con reglas escritas antes, un tablero que se actualiza solo y un jurado que es la planilla de ventas, no la simpatía.

**No existe nada de esto hoy.** Impulsa es la última etapa del plan maestro: activa una Red que ya existe; no la crea. Usa:
- Atribución para medir (ventas netas atribuidas, sin autocompras);
- Liquidaciones para registrar premios en dinero que el sponsor paga por fuera (D-RED-02 A);
- cupones de Ofertas para premios en descuento (adenda OFF/LOY).

## 3. Contexto del negocio

Las marcas quieren mover un producto y los creadores quieren motivos para recomendar. Un desafío por mérito, con bases claras, junta las dos cosas sin que Wapsell maneje dinero ni organice sorteos.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-BST-01 | El sponsor arma un desafío con bases claras | Plantilla de bases aceptada |
| O-BST-02 | El resultado sale de datos verificables | Métrica = ventas netas atribuidas |
| O-BST-03 | Nadie gana por azar | Sin sorteos (D-RED-13 A) |
| O-BST-04 | Los premios quedan registrados | Línea PREMIO en Liquidaciones o cupón emitido |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Desafíos con métrica, período, requisitos y premios | Sorteos, rifas o premios al azar (D-RED-13 A) |
| Inscripción de creadores | Votación del público como métrica (D-BST-02) |
| Tablero de posiciones | Pago de premios por Wapsell (D-RED-02 A) |
| Cierre con período de revisión | Premios a compradores |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Sponsor (comercio habilitado) | Crea y publica desafíos, entrega premios | Capacidad de negocio SPONSOR otorgada por plataforma (D-BST-01) + `BOOST_MANAGE` |
| Creador | Se inscribe, ve su posición, recibe el premio | Capacidad CREADOR |
| Plataforma | Habilita sponsors, revisa bases antes de publicar | Consola |

## 7. Contexto del dominio y DDD

Bounded context `boost`. Agregado: **Desafío**, con sus **inscripciones**, su **tablero** (modelo de lectura) y sus **premios**.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ATR[Atribución PROPUESTO] -- AttributionRecorded y Reversed --> BST[Impulsa PROPUESTO]
  REP[Reputación PROPUESTO] -. requisito opcional .-> BST
  PRF[Perfiles y capacidades EXISTENTE] -. CREADOR activa .-> BST
  BST -- PrizeAwarded --> STL[Liquidaciones PROPUESTO]
  BST -- cupón premio --> OFF[Ofertas, adenda OFF y LOY]
  BST -- revisión de bases --> PLT[Consola de plataforma]
```

| Relación | Patrón | Contrato |
|---|---|---|
| Atribución → Impulsa | Suscriptor | Ventas netas atribuidas por creador, en el negocio del sponsor y el período |
| Impulsa → Liquidaciones | Publicador | `boost.PrizeAwarded` con monto (D-STL-06 A) |
| Impulsa → Ofertas | Cliente / proveedor | Emisión de cupón de premio (adenda OFF/LOY) |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Atribución | Ventas netas por creador | PROPUESTO |
| Liquidaciones | Registro del premio en dinero | PROPUESTO |
| Ofertas | Cupón de premio | EXISTENTE el módulo de ofertas; cupón PROPUESTO |
| Perfiles | Capacidad CREADOR, 18 años | EXISTENTE |
| Reputación | Mínimo de opiniones como requisito | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| Sponsor | Comercio habilitado para crear desafíos |
| Desafío | Competencia con métrica, período, bases y premios |
| Inscripción | El creador acepta las bases y participa |
| Tablero | Posiciones calculadas con la métrica |
| Revisión | Días después del cierre para que impacten devoluciones |

## 11. Procesos AS-IS

No hay proceso. Verificado en `a4a2ebd`:

| Hecho | Evidencia |
|---|---|
| No hay tablas de sponsors, desafíos, inscripciones ni premios | `schema.prisma` |
| No hay capacidad de negocio SPONSOR | `UserCapability` es de persona y solo tiene CREADOR y CANDIDATO (`profile-rules.ts:49`) |
| Existen ofertas y reglas de fidelización del negocio | `src/offers/`, `src/loyalty/` |
| Atribución y Liquidaciones están documentadas y sin construir | SSD-ATR-001, SSD-STL-001 |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-BST-01 | Habilitar sponsor | La plataforma habilita a un comercio |
| P-BST-02 | Crear y publicar | El sponsor arma el desafío; la plataforma revisa las bases; se publica |
| P-BST-03 | Inscribirse | El creador acepta las bases |
| P-BST-04 | Competir | El tablero se actualiza con las ventas atribuidas |
| P-BST-05 | Cerrar y premiar | Al terminar, revisión; después, ganadores y premios registrados |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-BST-02, 03 | Publicar e inscribirse | `BST-publicar-e-inscribirse.bpmn` |
| P-BST-04, 05 | Competir, cerrar y premiar | `BST-cierre-y-premios.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-BST-01 | Crear desafío | Borrador con métrica, período, premios y bases | Bases rechazadas por plataforma: vuelve a borrador con motivo |
| CU-BST-02 | Inscribirse | El creador acepta y aparece en el tablero | Sin código de atribución con el sponsor: se le propone uno |
| CU-BST-03 | Ver posición | Posición propia y los primeros 10 por alias | — |
| CU-BST-04 | Cerrar | Termina el período, 14 días de revisión, ganadores | Empate: gana quien llegó antes |
| CU-BST-05 | Premio en dinero | Línea PREMIO en Liquidaciones | — |
| CU-BST-06 | Premio en cupón | Cupón del sponsor a nombre del creador | — |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-BST-01 | Como marca quiero premiar a quien más venda | Ganador según ventas netas atribuidas |
| HU-BST-02 | Como creador quiero saber cómo voy | Tablero con mi posición |
| HU-BST-03 | Como creador quiero reglas claras antes de entrar | Bases visibles y aceptadas al inscribirme |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-BST-001 | Solo desafíos por mérito: el resultado sale de una métrica, nunca del azar (D-RED-13 A) | PROPUESTO (decisión aprobada) |
| BR-BST-002 | La métrica del MVP es la venta neta atribuida en el negocio del sponsor durante el período (D-BST-02) | PROPUESTO (D-BST-02 A, aprobada 2026-12-28) |
| BR-BST-003 | Las autocompras no cuentan (BR-ATR-008) | PROPUESTO |
| BR-BST-004 | Las bases no cambian una vez publicado el desafío | PROPUESTO |
| BR-BST-005 | Los resultados quedan firmes 14 días después del cierre, para absorber anulaciones y devoluciones (D-BST-07) | PROPUESTO (D-BST-07 A, aprobada 2026-12-28) |
| BR-BST-006 | Empate: gana quien alcanzó primero el valor final | PROPUESTO |
| BR-BST-007 | Solo participa un creador inscripto, con CREADOR ACTIVA y 18 años | PROPUESTO |
| BR-BST-008 | El premio en dinero se registra en Liquidaciones y lo paga el sponsor por fuera (D-RED-02 A, D-STL-06) | PROPUESTO |
| BR-BST-009 | Un desafío dura entre 7 y 90 días | PROPUESTO |
| BR-BST-010 | Un creador que el sponsor bloqueó, o que bloqueó al sponsor, no puede inscribirse | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Publicar sin bases aceptadas por plataforma | 409 `BASES_SIN_REVISAR` |
| Inscribirse fuera de plazo | 409 `INSCRIPCION_CERRADA` |
| Cambiar premios tras publicar | 409 `DESAFIO_PUBLICADO` |
| Negocio sin habilitación de sponsor | 403 |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Challenge {
    titulo
    metrica
    desde
    hasta
    estado
    basesVersion
  }
  class ChallengePrize {
    puesto
    tipo
    monto
    descripcion
  }
  class ChallengeEntry {
    creatorUserId
    aceptoBasesAt
    valor
    alcanzadoAt
  }
  Challenge "1" o-- "1..*" ChallengePrize
  Challenge "1" o-- "0..*" ChallengeEntry
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| `SponsorStatus` | N | RLS por negocio; escribe solo la plataforma | PROPUESTO |
| `Challenge`, `ChallengePrize` | N | RLS por negocio; lectura pública de los publicados | PROPUESTO |
| `ChallengeEntry` | C | Política OR negocio o creador (D-COL-11 A) | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o| SponsorStatus : "habilitado"
  Empresa ||--o{ Challenge : "organiza"
  Challenge ||--|{ ChallengePrize : "premios"
  Challenge ||--o{ ChallengeEntry : "inscriptos"
  User ||--o{ ChallengeEntry : "participa"
  Challenge {
    string businessId
    string id PK
    string titulo
    string metrica
    date desde
    date hasta
    string estado
    int basesVersion
  }
  ChallengePrize {
    string businessId
    string id PK
    string challengeId FK
    int puesto
    string tipo
    decimal monto
    string descripcion
  }
  ChallengeEntry {
    string businessId
    string id PK
    string challengeId FK
    string creatorUserId FK
    datetime aceptoBasesAt
    decimal valor
    datetime alcanzadoAt
    int posicionFinal
  }
  SponsorStatus {
    string businessId PK
    string estado
    datetime habilitadoAt
  }
```

| Campo | Significado |
|---|---|
| `metrica` | VENTAS_NETAS_ATRIBUIDAS en el MVP |
| `tipo` (premio) | DINERO, PRODUCTO, CUPON |
| `estado` (desafío) | BORRADOR, EN_REVISION, PUBLICADO, EN_CURSO, EN_VERIFICACION, CERRADO, CANCELADO |

## 21. Estados y transiciones

### 21.1 Desafío (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> BORRADOR
  BORRADOR --> EN_REVISION : enviar a plataforma
  EN_REVISION --> BORRADOR : bases rechazadas
  EN_REVISION --> PUBLICADO : bases aprobadas
  PUBLICADO --> EN_CURSO : llega desde
  EN_CURSO --> EN_VERIFICACION : llega hasta
  EN_VERIFICACION --> CERRADO : pasan 14 días
  PUBLICADO --> CANCELADO : el sponsor cancela antes de empezar
```

### 21.2 Inscripción (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> INSCRIPTO : acepta las bases
  INSCRIPTO --> RETIRADO : se retira antes de que termine
  INSCRIPTO --> GANADOR : posición con premio
  INSCRIPTO --> PARTICIPANTE : sin premio
  GANADOR --> PREMIO_REGISTRADO : premio registrado
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(sp, "Sponsor", "Arma desafíos")
  Person(cre, "Creador", "Compite")
  Person(plat, "Plataforma", "Revisa bases")
  System(wapsell, "Wapsell", "Impulsa")
  Rel(sp, wapsell, "Panel")
  Rel(cre, wapsell, "App")
  Rel(plat, wapsell, "Consola")
```

```mermaid
C4Container
  Container(remix, "wapsell-remix", "Remix", "Panel, App y consola")
  Container(api, "api", "NestJS", "boost")
  Container(worker, "worker", "NestJS", "Tablero y cierre")
  ContainerDb(pg, "PostgreSQL", "RLS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
  Rel(worker, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "boost") {
    Component(sctrl, "SponsorChallengesController", "NestJS", "Panel")
    Component(cctrl, "CreatorChallengesController", "NestJS", "App")
    Component(score, "Tablero", "NestJS", "Suma ventas netas por inscripción")
    Component(close, "Cierre", "NestJS", "Revisión, ganadores y premios")
  }
  Rel(score, close, "valores finales")
```

## 23. Arquitectura backend

```
apps/api/src/boost/                     (PROPUESTO)
  boost.module.ts
  sponsor-challenges.controller.ts      # /red/impulsa (panel)
  creator-challenges.controller.ts      # /red/creador/desafios (persona)
  platform-boost.controller.ts          # revisión de bases y sponsors (PlatformAdminGuard)
  leaderboard.subscriber.ts             # AttributionRecorded y Reversed
  challenge-closer.ts                   # job diario
  boost-event-log.ts
```

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Descripción |
|---|---|---|
| `GET/POST /red/impulsa/desafios`, `PUT .../:id` | `BOOST_MANAGE` + sponsor habilitado | Borradores |
| `POST /red/impulsa/desafios/:id/{enviar,cancelar}` | Ídem | Estados |
| `GET /red/impulsa/desafios/:id/tablero` | `BOOST_MANAGE` | Todas las posiciones |
| `GET /red/creador/desafios?estado` | Creador | Disponibles y propios |
| `POST /red/creador/desafios/:businessId/:id/inscribirse` | Creador | `{ aceptoBasesVersion }` |
| `GET /red/creador/desafios/:businessId/:id/tablero` | Inscripto | Su posición y los primeros 10 |
| `POST /platform/red/impulsa/{sponsors/:businessId/habilitar, desafios/:id/aprobar, rechazar}` | Plataforma | Revisión |

Todo PROPUESTO.

## 25. Eventos de dominio e integración

Consume: `attribution.AttributionRecorded`, `attribution.AttributionReversed`.

Produce:

| Evento | Payload | Consumidores |
|---|---|---|
| `boost.ChallengePublished` | challengeId, desde, hasta | Explorar, avisos |
| `boost.EntryCreated` | challengeId, creatorUserId | PI |
| `boost.ChallengeClosed` | challengeId, ganadores (ids y puestos) | PI |
| `boost.PrizeAwarded` | challengeId, creatorUserId, tipo, monto | Liquidaciones (dinero), Ofertas (cupón), PI |

## 26. Arquitectura frontend

| Superficie | Ubicación | Estado |
|---|---|---|
| Panel del sponsor | Ítem Red, tab **Impulsa** | PROPUESTO |
| App del creador | Mi cuenta → Red → **Desafíos** | PROPUESTO |
| Consola | Sección Red, tab Impulsa (revisión de bases y sponsors) | PROPUESTO |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  R[Panel: ítem Red] --> V1[BST-V01 Mis desafíos]
  V1 --> V2[BST-V02 Nuevo desafío]
  V1 --> V3[BST-V03 Tablero del sponsor]
  A[App: Mi cuenta, Red] --> V4[BST-V04 Desafíos]
  V4 --> V5[BST-V05 Detalle y mi posición]
  K[Consola: Red] --> V6[BST-V06 Revisión de bases]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[BST-V02 Métrica, período, premios] --> B[Bases de la plantilla]
  B --> C[Enviar a revisión]
  C --> D{¿Aprobado?}
  D -- No --> A
  D -- Sí --> E[Publicado]
```

### 27.3 User journey

```mermaid
journey
  title Creador en un desafío
  section Entrar
    Ve el desafío de una marca: 4: Creador
    Lee las bases y se inscribe: 4: Creador
  section Competir
    Comparte su link: 3: Creador
    Mira su posición cada día: 5: Creador
  section Cierre
    Espera la revisión: 2: Creador
    Gana y ve su premio registrado: 5: Creador
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[BST-V01 Lista con estados] -->|Nuevo| W2[BST-V02 Formulario en pasos]
  W1 -->|Abrir| W3[BST-V03 Tablero completo]
  W4[BST-V04 Disponibles y míos] -->|Abrir| W5[BST-V05 Bases, premios y posición]
  W5 -->|Inscribirme| W6[Aceptar bases]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> NoSponsor : negocio no habilitado
  Cargando --> SinDesafios
  Cargando --> ConDesafios
  Cargando --> Error
  Error --> Cargando : reintentar
```

### BST-V01 — Mis desafíos (PROPUESTO, Panel)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.impulsa` |
| Estados | No habilitado («Pedí ser sponsor»), vacío, con desafíos |
| Lista | Título, estado, período, inscriptos, premios |

### BST-V02 — Nuevo desafío (PROPUESTO, Panel)

| Campo | Valor |
|---|---|
| Pasos | Título y descripción → métrica y período → premios por puesto → bases (plantilla) → enviar |

### BST-V03 — Tablero del sponsor (PROPUESTO, Panel)

| Campo | Valor |
|---|---|
| Contenido | Posición, alias, valor (ventas netas), fecha en que lo alcanzó |

### BST-V04 — Desafíos (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.desafios` |
| Tabs | Disponibles, Mis desafíos |

### BST-V05 — Detalle y mi posición (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Contenido | Bases, premios, período, mi posición, los primeros 10 por alias |
| Acciones | Inscribirme (acepta la versión de bases), Retirarme |

### BST-V06 — Revisión de bases (PROPUESTO, Consola)

| Campo | Valor |
|---|---|
| Ruta | `_platform.$lang.platform-admin.red-impulsa` |
| Acciones | Habilitar sponsor, Aprobar o Rechazar bases con motivo |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
`boost-event-log.ts` con los eventos de §25.

### 28.B Contrato canónico
Caso = desafío; actividades = publicado, inscripción, cierre, premio registrado.

### 28.C Análisis
Ventas atribuidas durante el desafío frente al mismo período anterior (efecto del desafío, por negocio).

### 28.D Data Mining
Agregados por sponsor; nada por persona fuera del tablero.

### 28.E Process Mining
Variantes: desafío cerrado con premios registrados frente a cancelado.

### 28.F Visualización
Bandera `--boost-log` en `process-check.cli.ts`.

### 28.G Gobierno de datos
El tablero muestra alias, nunca nombre ni datos de compradores.

## 29. Seguridad y aislamiento multi-tenant

- Desafíos por negocio; inscripciones con política OR.
- Habilitar sponsors y aprobar bases solo con `PlatformAdminGuard`.
- Test: un creador no ve el tablero completo de un desafío donde no está inscripto.

## 30. Integridad transaccional y concurrencia

- `@@unique([businessId, challengeId, creatorUserId])` en `ChallengeEntry`.
- El cierre es idempotente: recalcula desde las atribuciones y fija `posicionFinal` una vez.
- Las atribuciones revertidas durante la revisión restan antes de fijar ganadores.

## 31. Auditoría y trazabilidad

- `AuditLog` del negocio al publicar, cancelar y registrar premios.
- `PersonAuditLog` del creador al inscribirse y retirarse.
- Plataforma: aprobación de bases con motivo.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Desafíos activos e inscriptos | Producto |
| Atraso del tablero | Alerta |
| Premios registrados sin entregar a 30 días | Aviso al sponsor |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-BST-01 | Tablero actualizado | p95 < 10 minutos tras la atribución |
| NFR-BST-02 | Sin dinero | 0 integraciones de pago |

## 34. Testing y estrategia QA

- Unitarios: tablero, empate por fecha, reversiones en la revisión.
- Integración: publicar requiere aprobación; inscripción con versión de bases; cierre registra premios en Liquidaciones.
- Autocompra no suma.

## 35. Criterios UAT

- [ ] Un desafío no se publica sin la aprobación de la plataforma.
- [ ] El tablero ordena por ventas netas atribuidas y desempata por fecha.
- [ ] Una devolución durante la revisión baja el valor del creador.
- [ ] El premio en dinero aparece en Liquidaciones como línea PREMIO.

## 36. Migración y compatibilidad

- Migración aditiva (4 tablas) y permisos `BOOST_*`.
- Orden: después de ATR y STL.
- Rollback: apagar rutas y borrar tablas.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Que se lea como sorteo o juego de azar | Solo mérito, bases revisadas (D-RED-13 A, D-BST-05) |
| Fraude con compras propias o de conocidos | Autocompra excluida y 14 días de revisión |
| Premios no entregados | Registro en Liquidaciones con confirmación del creador |
| Requisitos legales de concursos | D-BST-05: plantilla de bases y revisión antes de programar |

### 37.2 Decisiones

Heredadas y aprobadas: **D-RED-13 A**, **D-RED-02 A**.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-BST-01 | ¿Quién puede ser sponsor? | A) Comercios que la plataforma habilita · B) Cualquier comercio | **A — APROBADA 2026-12-28** |
| D-BST-02 | ¿Qué métricas hay en el MVP? | A) Solo ventas netas atribuidas en el negocio del sponsor · B) También métricas sociales (fueguitos, seguidores) | **A — APROBADA 2026-12-28**: las sociales se inflan fácil |
| D-BST-03 | ¿Quién ve el tablero? | A) Inscriptos: su posición y los primeros 10 por alias; el sponsor, todo · B) Público | **A — APROBADA 2026-12-28** |
| D-BST-04 | ¿Qué premios? | A) Dinero (registrado en Liquidaciones), producto o cupón · B) Solo producto o cupón | **A — APROBADA 2026-12-28**, con D-RED-02 A |
| D-BST-05 | ¿Cómo se cubre lo legal? | A) Plantilla de bases revisada por un asesor antes de programar, aceptación por versión y revisión de plataforma por desafío · B) Texto libre del sponsor | **A — APROBADA 2026-12-28**; necesita consulta legal antes de la Etapa 5 |
| D-BST-06 | ¿Cómo se desempata? | A) Quien llegó primero al valor final · B) Se reparte el premio | **A — APROBADA 2026-12-28** |
| D-BST-07 | ¿Cuándo quedan firmes los resultados? | A) 14 días después del cierre · B) Al cierre | **A — APROBADA 2026-12-28** |
| D-BST-08 | ¿Cómo se participa? | A) Inscripción explícita · B) Automática para todos los creadores con código | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-BST-01 | BR-BST-004, 009 | P-BST-02 | BST-V02, V06 | Revisión de bases |
| O-BST-02 | BR-BST-002, 003, 005 | P-BST-04, 05 | BST-V03, V05 | Tablero |
| O-BST-03 | BR-BST-001, 006 | P-BST-05 | — | Empate |
| O-BST-04 | BR-BST-008 | P-BST-05 | — | Premio en Liquidaciones |

## 39. Diagramas de secuencia

### 39.1 Publicar e inscribirse

```mermaid
sequenceDiagram
  autonumber
  actor S as Sponsor
  participant API as boost
  actor P as Plataforma
  actor C as Creador
  S->>API: enviar desafío
  API-->>P: en revisión
  P->>API: aprobar bases
  API->>API: PUBLICADO
  C->>API: inscribirse con la versión de bases
  API->>API: ChallengeEntry INSCRIPTO
```

### 39.2 Cierre y premios

```mermaid
sequenceDiagram
  autonumber
  participant J as Cierre diario
  participant DB as Postgres
  participant STL as Liquidaciones
  J->>DB: desafío en EN_VERIFICACION con 14 días cumplidos
  J->>DB: recalcula valores netos y desempata por fecha
  J->>DB: posiciones finales y CERRADO
  J->>STL: PrizeAwarded para premios en dinero
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`BST-publicar-e-inscribirse.bpmn`](SSD-BST-001-bpmn/BST-publicar-e-inscribirse.bpmn) | Publicar el desafío e inscribirse | TO-BE |
| [`BST-cierre-y-premios.bpmn`](SSD-BST-001-bpmn/BST-cierre-y-premios.bpmn) | Competir, cerrar y registrar premios | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
