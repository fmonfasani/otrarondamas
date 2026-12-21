# SSD-BPM-001 — Workflow y BPM: diseñar, publicar y vigilar los procesos del negocio

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. **Este documento es solo documentación: no aprueba la spec del motor (D2), ni la enmienda de schema (D1), ni autoriza código, tablas, migraciones, merges ni despliegues.** El Owner pidió el 2026-12-15 no avanzar con el motor BPMN; esa indicación sigue vigente.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-BPM-001. El archivo conserva el nombre `SPEC-BPM-001_Workflow_BPM_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.2 (SSD integral, esqueleto `ssd-modulo`) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones nuevas D-BPM-01..08 **PENDIENTES** (§37.2). Heredadas como aprobadas: ADR-013 (contrato de eventos), ADR-014, `businessId` en las tablas del motor (Owner, 2026-12-13, D2 §2 #3). Sin aprobar: D1, D2 y el mapa F1 |
| Fecha | 2026-12-20 |
| Dominio | Workflow & BPM |
| Se usa en | **Plataforma** (EXISTENTE: inventario de procesos y modelador BPMN en Gestión de Desarrollo) y **Panel** (PROPUESTO: tareas pendientes y recorrido de un pedido) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | D2 (`DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`), D1 (`03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md`), F1 (`04-ASIS/15-PROCESS-PLATFORM-F1-MAPA-DE-PROCESOS-2026-12-13.md`), PI (event logs), IAM (permisos), TEN (`businessId`) |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-20 |
| BPMN | [`SSD-BPM-001-bpmn/`](SSD-BPM-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual (definición, versión, instancia, actividad, tarea, timer, decisión de gateway) |
| 0.2 | 2026-12-20 | Esqueleto `ssd-modulo`: AS-IS verificado (no hay motor; sí hay un repositorio de diseño BPMN en Gestión de Desarrollo; 11 servicios con `setInterval` propio; PI reconstruye procesos desde tablas), 6 vistas, Process Intelligence A–G, Mermaid, 2 BPMN y decisiones `D-BPM-01..08`. El detalle técnico del motor queda en D2, que este SSD cita y no repite |

## 2. Resumen ejecutivo

Workflow y BPM es el dominio que **dibuja los procesos del negocio, los publica como versión fija y, más adelante, los hace correr**: pedido a cobro, devoluciones, caja, compras.

Hoy existe la **mitad de diseño**: en Gestión de Desarrollo (consola de plataforma) hay un inventario de procesos con versiones BPMN 2.0 AS-IS y TO-BE, editadas con `bpmn-js`. **No existe la mitad de ejecución**: no hay motor, instancias, tareas ni outbox. Los plazos y reintentos corren en 11 `setInterval` sueltos.

Analogía: hoy Wapsell tiene los planos de la casa colgados en la oficina de obra, pero nadie los compara con lo que se construye. El motor sería el capataz que sigue los planos; antes de dejarlo mandar, D2 propone ponerlo a **mirar** (modo sombra) y anotar cada diferencia.

Este SSD ordena el dominio con el esqueleto común, verifica qué existe y deja 8 decisiones propuestas. La más importante: **nada se construye hasta que el Owner apruebe D2 y D1** (D-BPM-02).

## 3. Contexto del negocio

El Owner pidió el motor (2026-12-12) para **corregir los procesos que ya existen en el ERP** (D1, origen del pedido). La auditoría de procesos (F1) encontró desvíos concretos, por ejemplo un pedido que puede quedar cancelado sin reembolso si el proceso cae entre dos pasos (D2 §6.3, deducido). El 2026-12-15 el Owner frenó el trabajo del motor para terminar `businessId`.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| Los procesos solo existen en el código; nadie ve si el código sigue el diseño | Comparar cada pedido con su BPMN publicado (modo sombra) |
| Plazos y reintentos repartidos en 11 `setInterval` que corren en cada instancia | Un solo worker con lease, de a un temporizador por vez |
| Efectos externos (reembolsos de Mercado Pago) fuera de la transacción | Outbox en la misma transacción que el cambio de estado |
| Fallas terminales sin aviso (`ReembolsoPedido FALLIDO`) | Incidentes visibles |
| La validación del BPMN es por expresiones regulares | Validar contra un perfil ejecutable antes de publicar |

## 5. Alcance funcional y exclusiones

**Incluye:** inventario y versiones de procesos (EXISTENTE); publicación de una versión fija; activación por negocio en `OFF`, `SHADOW` u `ON`; instancias, tokens, tareas humanas, temporizadores, outbox, incidentes e historial (PROPUESTO, según D2).

**Excluye:** editar procesos propios de cada negocio (D2 §2 #8); gateways paralelos, subprocesos, mensajes y compensación BPMN (fuera del perfil, D2 §5); IA; cambiar las máquinas de estado de los dominios (la autoridad sigue en cada dominio, por ejemplo `NEXT_STATES` de pedidos).

## 6. Actores, roles y permisos

| Actor | Hace | Permiso |
|---|---|---|
| Admin de plataforma | Diseña, versiona y publica procesos; activa por negocio | `PlatformAdminGuard` (EXISTENTE, lista de emails); `PROCESS_DESIGN`, `PROCESS_PUBLISH` (PROPUESTOS, D-BPM-08) |
| Owner / Admin del negocio | Ve incidentes y el recorrido de sus pedidos; suspende o reanuda una instancia | `PROCESS_ADMIN` (PROPUESTO) |
| Personal del negocio | Resuelve tareas humanas | El permiso de la capacidad que la tarea ejecuta (D2 §7.2) |
| Worker del motor | Avanza tokens, dispara temporizadores, despacha el outbox | Identidad de sistema auditada, dentro de `forCompany(businessId)` |

## 7. Contexto del dominio y DDD

Workflow es dueño de **definiciones, versiones, activaciones, instancias, tokens, tareas, jobs, incidentes, historial y outbox**. Nunca es dueño de un pedido, una venta o una caja: los modifica **solo llamando a capacidades** de cada dominio (servicios existentes), nunca a Prisma (D2 §4, §6.2).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  DEV["Gestión de Desarrollo (diseño, EXISTENTE)"] -- "publicar versión TOBE" --> BPM["Workflow / BPM (ejecución, PROPUESTO)"]
  BPM -- "capacidades: comandos" --> ORD["Pedidos"]
  BPM -- "capacidades" --> SAL["Ventas"]
  BPM -- "capacidades" --> CASH["Caja"]
  BPM -- "capacidades" --> DEV2["Devoluciones"]
  BPM -- "outbox" --> INT["Integraciones (Mercado Pago, ARCA, mensajes)"]
  PI["Process Intelligence"] -- "event logs (modo sombra)" --> BPM
  BPM -. "historial e incidentes" .-> PI
```

Relación: con cada dominio, Workflow es **cliente** de un registro de capacidades (servicio abierto que publica cada dominio). Con Gestión de Desarrollo, **conformista**: copia el XML al publicar porque `wapsell_app` no lee las tablas de plataforma (D2 §3.2).

## 9. Dependencias con otros dominios

| Dominio | Qué aporta | Estado |
|---|---|---|
| Gestión de Desarrollo | `DevProceso`, `DevProcesoVersion`, modelador | EXISTENTE |
| Pedidos, Ventas, Caja, Devoluciones, Compras | Capacidades sobre métodos actuales (D2 §6.2) | EXISTENTES los métodos; PROPUESTO el registro |
| Process Intelligence | `order-event-log.ts`, `cash-event-log.ts`, `OrderIntegrityService` (INV-1, 2, 3, 4, 7) | EXISTENTE |
| IAM | `hasCanonicalPermission` | EXISTENTE |
| Tenancy | `businessId` y RLS; la fase 1 del motor espera la fase 2 del renombre (D2 §3.1) | EN CURSO |

## 10. Glosario

| Término | Significado |
|---|---|
| Definición | Un proceso con nombre estable (por ejemplo PR-01 Pedido a cobro) |
| Versión | Un BPMN fijo; una vez publicado no cambia (hash) |
| Activación | Para un negocio y una definición: `OFF`, `SHADOW` o `ON` |
| Modo sombra | El ERP corre como hoy y el motor solo compara lo ocurrido con el BPMN |
| Token | La marca de por dónde va una instancia |
| Capacidad | Un método de un dominio que el motor puede llamar, con permiso, idempotencia y errores declarados |
| Incidente | Un paso que agotó sus reintentos o un desvío detectado en sombra |
| Perfil 0.1 / 0.2 | Los elementos BPMN que el motor acepta (D2 §5) |

## 11. Procesos AS-IS

| Hecho | Evidencia |
|---|---|
| No hay motor: no existen `ProcessDefinition`, `ProcessInstance`, `ProcessOutbox` ni ningún módulo de ejecución | búsqueda en `apps/api/src` y `prisma/schema.prisma` |
| Sí hay repositorio de diseño: `DevProceso` (código, dominio, actores, madurez de `RELEVADO` a `AUTOMATIZADO`) y `DevProcesoVersion` (XML inmutable `ASIS` o `TOBE`, con hash) | `schema.prisma:3223-3262` («documentation and tracking only») |
| API de procesos en la consola de plataforma, con `PlatformAdminGuard` | `platform-admin/development/architecture.controller.ts:36-37,47-130` |
| La validación del XML es por expresiones regulares (rechaza DOCTYPE y entidades) | `architecture.service.ts:29` (`assertBpmn`) |
| Modelador `bpmn-js` 18.33.1 en la consola | `apps/wapsell-remix/package.json:25`; `components/platform/BpmnModeler.tsx`; rutas `platform-admin.desarrollo_.procesos*`, `versiones.$id` |
| 11 servicios con `setInterval` propio; uno (`analytics/event-tracking`) está en un módulo que no se importa | `grep setInterval apps/api/src`; inventario en D2 §6.4 |
| No hay `SKIP LOCKED` en el código | búsqueda vacía |
| PI reconstruye procesos leyendo tablas; `process-check.cli.ts` no lo corre ningún script ni CI | `src/process-intelligence/`; SSD-PI-001 |
| Hay 11 archivos BPMN en `docs/` (AS-IS de PR-01 y TO-BE conceptuales de los SSD); el AS-IS de PR-01 está desactualizado | `find docs -name '*.bpmn'`; F1 §1 |
| D1, D2 y F1 están en borrador, sin aprobar | encabezados de cada documento |

## 12. Procesos TO-BE

| ID | Proceso | Resultado | Fuente |
|---|---|---|---|
| P-BPM-01 | Diseñar y versionar (EXISTENTE) | Versión `ASIS` o `TOBE` en Gestión de Desarrollo | — |
| P-BPM-02 | Publicar | `ProcessVersion` con hash completo, validada contra el perfil | D2 §4 |
| P-BPM-03 | Activar por negocio | `OFF` → `SHADOW` → `ON` y vuelta a `SHADOW` sin deploy | D2 §8 |
| P-BPM-04 | Correr una instancia | Tokens que avanzan llamando capacidades, en la misma transacción | D2 §6.1 |
| P-BPM-05 | Temporizar y reintentar | Jobs con lease; incidente al agotar intentos | D2 §6.4, §6.5 |
| P-BPM-06 | Comparar en sombra | Un incidente `DESVIO` por cada diferencia | D2 §8 |

## 13. Catálogo de procesos y subprocesos

| Proceso | Subprocesos | BPMN |
|---|---|---|
| P-BPM-01, 02, 03 | Validar perfil, publicar, activar en sombra, pasar a `ON`, volver a sombra | `BPM-publicar-y-activar.bpmn` |
| P-BPM-04, 05, 06 | Reclamar job, ejecutar capacidad, registrar historial, reintentar, abrir incidente | `BPM-avance-e-incidente.bpmn` |
| Procesos de negocio a orquestar | PR-01 a PR-16 del mapa F1; orden propuesto PR-01 + PR-09, PR-02, PR-03 y PR-05, PR-04 y PR-13 | F1 §4 |

## 14. Casos de uso y escenarios

| ID | Escenario | Resultado esperado |
|---|---|---|
| CU-BPM-01 | El admin de plataforma sube una versión TO-BE de PR-01 | Nueva `DevProcesoVersion` (EXISTENTE) |
| CU-BPM-02 | La publica con un gateway paralelo | Rechazo: fuera del perfil |
| CU-BPM-03 | Activa PR-01 en sombra para un negocio piloto | Cada pedido se compara; los desvíos aparecen como incidentes |
| CU-BPM-04 | Un reembolso de Mercado Pago falla 5 veces | Incidente visible, no un estado terminal mudo |
| CU-BPM-05 | El servidor cae a mitad de un paso | Al volver, el job con lease vencido se retoma sin duplicar efectos |
| CU-BPM-06 | Se publica una versión nueva con instancias en curso | Las instancias terminan con la versión con la que arrancaron |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-BPM-01 | Como Owner de Wapsell, quiero ver dónde el código se aparta del proceso diseñado | En sombra, cada desvío tiene pedido, paso esperado y paso real |
| HU-BPM-02 | Como dueño de un negocio, quiero enterarme cuando un reembolso no salió | Aparece un incidente con el pedido y el motivo |
| HU-BPM-03 | Como encargado, quiero ver qué tareas me esperan | Lista de tareas por permiso, con vencimiento |
| HU-BPM-04 | Como admin de plataforma, quiero apagar el motor sin deploy | Pasar de `ON` a `SHADOW` en la activación |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-BPM-001 | Una versión publicada no cambia; se identifica por SHA-256 completo | PROPUESTO (D2 §3.3) |
| BR-BPM-002 | Solo se publica un BPMN dentro del perfil 0.1 o 0.2 | PROPUESTO (D2 §5) |
| BR-BPM-003 | La autoridad sobre los estados sigue en cada dominio; el motor orquesta, no reemplaza | PROPUESTO (D2 §2 #6) |
| BR-BPM-004 | El motor modifica datos del ERP solo por capacidades; nunca por Prisma ni por tablas de otro dominio | PROPUESTO (D2 §4) |
| BR-BPM-005 | Una capacidad local y el avance del token van en la misma transacción | PROPUESTO (D2 §6.1) |
| BR-BPM-006 | Todo efecto externo sale por el outbox, en la misma transacción que el cambio de estado | PROPUESTO (D2 §6.3) |
| BR-BPM-007 | No hay dos instancias activas del mismo proceso para la misma entidad | PROPUESTO (D2 §3.4) |
| BR-BPM-008 | En `SHADOW` el motor no escribe nada en el ERP | PROPUESTO (D2 §8) |
| BR-BPM-009 | Las variables no guardan datos de pago, documentos ni contraseñas; solo ids | PROPUESTO (D2 §3.6) |
| BR-BPM-010 | La empresa sale siempre del contexto del servidor, nunca del cliente | EXISTENTE en el ERP; PROPUESTO para el motor (D2 §7.1) |
| BR-BPM-011 | Nada del motor se construye antes de que el Owner apruebe D2 y D1 | PENDIENTE (D-BPM-02) |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| XML con DOCTYPE o entidades | Rechazo (EXISTENTE, `assertBpmn`) |
| Elemento fuera del perfil | Rechazo al publicar (PROPUESTO) |
| Capacidad sin permiso para el actor | Error tipado; la tarea sigue pendiente |
| Error reintentable | Reintento con espera exponencial |
| Reintentos agotados | `ProcessIncident` |
| Job con lease vencido | Lo retoma otro worker; la capacidad es idempotente |
| Desvío en sombra | Incidente `DESVIO`; el ERP no se toca |
| Negocio suspendido | Sus instancias quedan suspendidas (PENDIENTE de TEN, D-TEN) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class ProcessDefinition {
    +key
    +nombre
  }
  class ProcessVersion {
    +version
    +hash
    +publicar()
  }
  class ProcessActivation {
    +modo
    +cambiarModo()
  }
  class ProcessInstance {
    +businessKeyType
    +businessKeyId
    +estado
    +suspender()
    +reanudar()
  }
  class ProcessToken {
    +elemento
    +rev
    +avanzar()
  }
  class ProcessIncident {
    +tipo
    +resolver()
  }
  ProcessDefinition "1" --> "*" ProcessVersion
  ProcessDefinition "1" --> "*" ProcessActivation
  ProcessVersion "1" --> "*" ProcessInstance
  ProcessInstance "1" --> "*" ProcessToken
  ProcessInstance "1" --> "*" ProcessIncident
```

Agregados: **Definición** (con versiones), **Activación** y **Instancia** (con tokens, tareas, jobs e incidentes). Historial y outbox son registros de la instancia.

## 19. Modelo de datos conceptual y lógico

El modelo lógico es el de D2 §3 (10 tablas, todas con `businessId` y RLS; las definiciones con `businessId NULL` son plantillas de Wapsell). Este SSD no lo repite ni lo cambia. Las entidades `GatewayDecision` y `Timer` de la v0.1 quedan cubiertas por `ProcessHistory` y `ProcessJob`. El diccionario de la v0.1 (snake_case) se reemplaza por el de D2.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  DevProceso ||--o{ DevProcesoVersion : "diseño (EXISTENTE)"
  DevProcesoVersion |o..o{ ProcessVersion : "se copia al publicar"
  ProcessDefinition ||--|{ ProcessVersion : "versiona"
  ProcessDefinition ||--o{ ProcessActivation : "por negocio"
  ProcessVersion ||--o{ ProcessInstance : "instancia"
  ProcessInstance ||--o{ ProcessToken : "avanza"
  ProcessInstance ||--o{ ProcessTask : "tareas humanas"
  ProcessInstance ||--o{ ProcessJob : "timers y reintentos"
  ProcessInstance ||--o{ ProcessIncident : "incidentes"
  ProcessInstance ||--o{ ProcessHistory : "historial"
  ProcessInstance ||--o{ ProcessOutbox : "efectos externos"
  DevProcesoVersion {
    string id PK
    int version
    string tipo "ASIS|TOBE"
    string bpmnXml
    string hash "16 caracteres"
  }
  ProcessVersion {
    string id PK
    string definitionId FK
    int version
    string hash "SHA-256 completo"
    string devProcesoVersionId "sin FK entre planos"
  }
  ProcessInstance {
    string businessId PK
    string id PK
    string versionId FK
    string businessKeyType "PEDIDO|DEVOLUCION|COMPRA|CAJA"
    string businessKeyId
    string estado
  }
```

| Tabla | Estado | Clave y restricción (D2 §3) |
|---|---|---|
| `DevProceso`, `DevProcesoVersion` | EXISTENTE | `codigo` único; `(procesoId, version)` único |
| `ProcessDefinition` | PROPUESTO | `(businessId, key)` único |
| `ProcessVersion` | PROPUESTO | `(definitionId, version)` y `hash` únicos; inmutable desde `PUBLISHED` |
| `ProcessActivation` | PROPUESTO | `(businessId, definitionId)` |
| `ProcessInstance` | PROPUESTO | Único parcial `(businessId, versionId, businessKeyType, businessKeyId)` mientras está activa |
| `ProcessToken`, `ProcessTask`, `ProcessJob`, `ProcessIncident` | PROPUESTO | `(businessId, id)`; `rev` para compare-and-set en el token; lease en el job |
| `ProcessHistory` | PROPUESTO | Solo inserción |
| `ProcessOutbox` | PROPUESTO | `idempotencyKey` único |

## 21. Estados y transiciones

### 21.1 Versión y activación (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> Borrador: versión TOBE en Gestión de Desarrollo
  Borrador --> Publicada: pasa el perfil
  Publicada --> Retirada
  state "Activación por negocio" as Act {
    [*] --> OFF
    OFF --> SHADOW
    SHADOW --> ON
    ON --> SHADOW: sin deploy
    SHADOW --> OFF
  }
  Retirada --> [*]
```

### 21.2 Instancia (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> RUNNING
  RUNNING --> WAITING: espera tarea o timer
  WAITING --> RUNNING
  RUNNING --> SUSPENDED: suspender
  WAITING --> SUSPENDED: suspender
  SUSPENDED --> RUNNING: reanudar
  RUNNING --> COMPLETED
  RUNNING --> FAILED: incidente sin resolver
  RUNNING --> CANCELLED
  SUSPENDED --> CANCELLED
  COMPLETED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Workflow y BPM — contexto
  Person(padm, "Admin de plataforma")
  Person(owner, "Dueño del negocio")
  System(sys, "Wapsell", "Consola, panel y API")
  System_Ext(mp, "Mercado Pago", "Reembolsos y pagos")
  System_Ext(arca, "ARCA", "CUIT")
  Rel(padm, sys, "Diseña, publica y activa")
  Rel(owner, sys, "Ve tareas e incidentes (PROPUESTO)")
  Rel(sys, mp, "Por el outbox (PROPUESTO)")
  Rel(sys, arca, "Por el outbox (PROPUESTO)")
```

```mermaid
C4Container
  title Workflow y BPM — contenedores
  Container(consola, "Consola de plataforma", "Remix + bpmn-js", "Procesos y versiones (EXISTENTE)")
  Container(panel, "Panel", "Remix", "Tareas y recorrido (PROPUESTO)")
  Container(api, "API", "NestJS", "development (EXISTENTE) y process-engine (PROPUESTO)")
  Container(worker, "Worker", "NestJS", "Jobs con lease (PROPUESTO)")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Tablas Dev* y Process*")
  Rel(consola, api, "Bearer de plataforma")
  Rel(panel, api, "Bearer")
  Rel(api, db, "")
  Rel(worker, db, "SKIP LOCKED")
```

```mermaid
C4Component
  title Workflow y BPM — componentes (PROPUESTO salvo indicación)
  Container_Boundary(api, "API") {
    Component(arch, "ArchitectureService", "Servicio", "Procesos y versiones de diseño (EXISTENTE)")
    Component(pub, "Publisher", "Servicio", "Valida perfil y copia el XML")
    Component(rt, "Runtime", "Servicio", "Avanza tokens")
    Component(reg, "CapabilityRegistry", "Registro", "Métodos de cada dominio")
    Component(sh, "ShadowComparer", "Servicio", "Event log contra BPMN")
  }
  Rel(pub, arch, "lee la versión TOBE")
  Rel(rt, reg, "llama capacidades")
  Rel(sh, rt, "")
```

## 23. Arquitectura backend

| Pieza | Ubicación | Estado |
|---|---|---|
| Procesos de diseño | `apps/api/src/platform-admin/development/` | EXISTENTE |
| Motor | `apps/api/src/process-engine/` (módulo nuevo) | PROPUESTO (D2 §4) |
| Worker | Un proceso que reclama `ProcessJob` con `FOR UPDATE SKIP LOCKED` | PROPUESTO |
| Ejecución por negocio | `forCompany(businessId)` y `set_config('app.business_id')` | EXISTENTE el mecanismo |
| Parser BPMN y lenguaje de condiciones | Sin elegir | PENDIENTE (D2 §11.3) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

`/platform-admin/desarrollo/procesos` (listar, crear, ver, editar), `/procesos/:id/versiones` (subir versión), `/versiones/:id`, vínculos con componentes y proyectos. Todo detrás de `PlatformAdminGuard`.

### 24.2 PROPUESTO

| Método y ruta | Permiso | Descripción |
|---|---|---|
| `POST /platform-admin/procesos/versiones/:id/publicar` | `PROCESS_PUBLISH` | Valida el perfil y crea la `ProcessVersion` |
| `PUT /platform-admin/procesos/:definitionId/activacion/:businessId` | `PROCESS_PUBLISH` | `{ modo: OFF \| SHADOW \| ON }` |
| `GET /procesos/incidentes` | `PROCESS_ADMIN` | Incidentes del negocio |
| `POST /procesos/instancias/:id/{suspender,reanudar}` | `PROCESS_ADMIN` | Con motivo |
| `GET /procesos/tareas` | Por permiso de la capacidad | Tareas del usuario |
| `POST /procesos/tareas/:id/completar` | Permiso de la capacidad | Con `idempotencyKey` |
| `GET /pedidos/:id/recorrido` | `ORDERS_VIEW` | Historial del proceso de un pedido |

Cada capacidad declara código, versión, esquemas, permiso, idempotencia, si es local o externa, errores y compensación (D2 §6.2).

## 25. Eventos de dominio e integración

| Evento | Cuándo | Estado |
|---|---|---|
| `process.ProcessStarted`, `ProcessCompleted`, `ProcessFailed`, `ProcessCancelled` | Cambios de la instancia | PROPUESTO |
| `process.TaskAssigned`, `TaskCompleted` | Tareas humanas | PROPUESTO |
| `process.IncidentOpened`, `IncidentResolved` | Incidentes y desvíos | PROPUESTO |

Se publican por `ProcessOutbox` (ADR-013), que también usarán Ventas (D-SAL-11), Caja (D-CASH-13) y la Red (D-RED-14). Hoy no se publica ningún evento.

## 26. Arquitectura frontend

| Superficie | Ruta | Estado |
|---|---|---|
| Consola · Desarrollo · Procesos | `_platform.$lang.platform-admin.desarrollo_.procesos.tsx`, `procesos_.$id.tsx`, `versiones.$id.tsx` (con `BpmnModeler`) | EXISTENTE |
| Consola · Activación e incidentes | Rutas nuevas bajo `platform-admin/procesos` | PROPUESTO |
| Panel · Tareas | `_business.panel.tareas.tsx` | PROPUESTO (D-BPM-06) |
| Panel · Recorrido del pedido | Sección dentro del detalle del pedido | PROPUESTO |

Las vistas del panel cumplen el skill `panel-layout`.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Consola["Consola · Desarrollo"]
    V01["BPM-V01 Procesos (EXISTENTE)"]
    V02["BPM-V02 Proceso y versiones (EXISTENTE)"]
    V03["BPM-V03 Activación por negocio"]
    V04["BPM-V04 Incidentes y desvíos"]
  end
  subgraph Panel["Panel del negocio"]
    V05["BPM-V05 Tareas"]
    V06["BPM-V06 Recorrido del pedido"]
  end
  V01 --> V02
  V02 -- "Publicar" --> V03
  V03 --> V04
  V04 -. "pedido" .-> V06
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["BPM-V02 versión TOBE"] --> B{"¿Pasa el perfil?"}
  B -- No --> C["Errores en línea"]
  B -- Sí --> D["BPM-V03 activar en SHADOW"]
  D --> E["BPM-V04 revisar desvíos"]
  E --> F{"¿Sin desvíos?"}
  F -- No --> G["Corregir el ERP o el BPMN"]
  F -- Sí --> H["Pasar a ON en un negocio piloto"]
```

### 27.3 User journey

```mermaid
journey
  title De los planos al proceso que corre
  section Diseñar
    Sube la versión TO-BE: 4: Admin de plataforma
    Publica: 3: Admin de plataforma
  section Mirar
    Activa en sombra: 4: Admin de plataforma
    Revisa desvíos: 3: Admin de plataforma
  section Correr
    Pasa a ON en un piloto: 4: Admin de plataforma
    Resuelve una tarea: 4: Encargado
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V03["BPM-V03 Activación"]
    N["Negocio"] --> P["Proceso y versión"] --> M["OFF, SHADOW u ON"]
  end
  subgraph V04["BPM-V04 Incidentes"]
    K["KPIs: abiertos, desvíos, reintentos"] --> L["Listado"] --> D["Detalle: paso esperado y real"]
  end
  M -- "PUT .../activacion" --> API["API"]
  D -- "Reintentar o resolver" --> API
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinMotor: motor no habilitado
  Cargando --> ConDatos
  Cargando --> Error
  SinMotor --> [*]
  ConDatos --> Exito: acción hecha
  Exito --> ConDatos
  Error --> Cargando: reintentar
```

### BPM-V01 — Procesos (EXISTENTE)

| Atributo | Especificación |
|---|---|
| Ruta | Consola · Desarrollo · Procesos |
| Contenido | Código, nombre, dominio, madurez (`RELEVADO` a `AUTOMATIZADO`) |
| Acciones | Crear proceso |

### BPM-V02 — Proceso y versiones (EXISTENTE)

| Atributo | Especificación |
|---|---|
| Contenido | Datos del proceso, versiones `ASIS` y `TOBE`, modelador `bpmn-js`, componentes y proyectos vinculados |
| Cambio PROPUESTO | Botón «Publicar» en una versión `TOBE`, con el resultado de la validación del perfil |

### BPM-V03 — Activación por negocio (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Por negocio y proceso: versión activa y modo |
| Acciones | Cambiar de modo con confirmación; volver a `SHADOW` sin deploy |

### BPM-V04 — Incidentes y desvíos (PROPUESTO)

| Atributo | Especificación |
|---|---|
| KPIs | Incidentes abiertos, desvíos de sombra, reintentos en curso |
| Listado | Tipo, proceso, entidad (N.º de pedido), desde cuándo |
| Detalle | Paso esperado, paso real, intentos, último error; Reintentar o Resolver con motivo |

### BPM-V05 — Tareas (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Ruta | Panel · Tareas |
| Contenido | Tareas que el usuario puede resolver por permiso, con vencimiento |
| Estados | Vacío «No tenés tareas pendientes» |

### BPM-V06 — Recorrido del pedido (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Ubicación | Detalle del pedido |
| Contenido | Pasos con fecha y actor; incidente si lo hay |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

`ProcessHistory` es el registro del proceso (append-only). Mientras no exista, PI sigue reconstruyendo desde tablas (`order-event-log.ts`, `cash-event-log.ts`, `sales`, `payments`).

### 28.B Contrato canónico

`case_id` = id de la instancia (o de la entidad de negocio en sombra), `activity` = id del elemento BPMN, `timestamp`, `actor`, `capability`, `versionHash`, `businessId`.

### 28.C Análisis

- Cantidad de desvíos por proceso y por tipo de paso.
- Tiempo por actividad y por tarea humana.
- Incidentes por capacidad y tasa de reintentos exitosos.

### 28.D Data Mining

Agrupar desvíos por causa para ordenar las correcciones del mapa F1. Sin puntajes de personas (D-CASH-20).

### 28.E Process Mining

Descubrir el proceso real desde el event log y compararlo con el BPMN publicado (conformance): es justamente el modo sombra.

### 28.F Visualización

BPM-V04 en la consola; en el panel, BPM-V06 por pedido.

### 28.G Gobierno de datos

Variables sin datos sensibles (BR-BPM-009). Retención del historial igual que `AuditLog` (5 años, OR-B4-041), con la limpieza agendada por el worker (hoy nadie la agenda).

## 29. Seguridad y aislamiento multi-tenant

- Toda tabla del motor con `businessId` y RLS; las plantillas (`businessId NULL`) son de solo lectura para la app.
- El worker reclama con el rol de sistema y ejecuta cada job dentro de `forCompany(businessId)`.
- Las tareas se asignan por permiso, no por persona.
- La consola de plataforma hoy se protege por lista de emails sin MFA (ver SSD-PLT-001, D-PLT): publicar y activar procesos debería pedir lo mismo que se decida ahí.

## 30. Integridad transaccional y concurrencia

- Avance del token por compare-and-set sobre `rev` o `SELECT … FOR UPDATE`, igual que el ERP hace con `updateMany where estado` (D2 §6.1).
- Capacidad local y avance en la misma transacción; las firmas que hoy abren su propia transacción se adaptan en la fase 2 de D2.
- Jobs con lease y `SKIP LOCKED`; dos workers nunca ejecutan el mismo job.

## 31. Auditoría y trazabilidad

`ProcessHistory` guarda el id del evento de `AuditLog` cuando la capacidad lo genera; no se duplica la auditoría de las entidades. Publicar, activar, suspender y resolver incidentes se auditan como acciones de plataforma o del negocio.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Jobs vencidos sin reclamar | Worker caído |
| Incidentes abiertos por proceso | Salud del proceso |
| Desvíos de sombra por día | Avance de las correcciones |
| Latencia de despacho del outbox | Efectos externos atrasados |

## 33. Requisitos no funcionales

- Volver de `ON` a `SHADOW` en segundos y sin deploy.
- Un paso del motor no agrega más que una transacción corta a la operación que orquesta.
- Una caída del worker no frena el ERP en `OFF` ni en `SHADOW`.

## 34. Testing y estrategia QA

Los 8 criterios de D2 §9: perfil, inmutabilidad, aislamiento, privilegios sobre el historial, concurrencia de workers, caída a mitad de paso, PR-01 en sombra (cero desvíos en caminos felices y uno por cada defecto conocido) y `order-integrity` en verde con el motor en `ON`.

## 35. Criterios UAT

1. Un BPMN fuera del perfil no se publica y el admin ve por qué.
2. En sombra, el ERP de un negocio piloto funciona igual que antes.
3. Cada desvío conocido de PR-01 aparece una vez en BPM-V04.
4. Un reembolso que falla queda como incidente visible.
5. Volver a sombra no corta pedidos en curso.

## 36. Migración y compatibilidad

Las fases son las de D2 §10, cada una en su PR y con aprobación del Owner:

| Fase | Entregable | Necesita |
|---|---|---|
| 0 | D2, D1 y F1 aprobadas | Owner |
| 1 | Tablas del motor, publicación y validador de perfil | Fase 0 y la fase 2 del renombre `businessId` |
| 2 | Runtime 0.1, capacidades de PR-01, worker y outbox, todo en sombra | Fase 1 |
| 3 | Perfil 0.2: reemplazo del plazo de pedidos y del vencimiento del checkout | Fase 2 |
| 4 | PR-01 en `ON` para un piloto | Fase 3 y desvíos corregidos |
| 5 | PR-02, PR-03, PR-05… | Por proceso |

Cada `setInterval` se apaga en el mismo PR que lo reemplaza. Hoy no se migra nada (D-BPM-02).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-BPM-01 | Construir un motor antes de que el ERP tenga `businessId` completo | Fase 1 después de la fase 2 del renombre |
| R-BPM-02 | El motor y el dominio pelean por los estados | BR-BPM-003: la autoridad sigue en el dominio |
| R-BPM-03 | Dos fuentes de BPMN (archivos en `docs/` y `DevProcesoVersion`) | D-BPM-07 |
| R-BPM-04 | Un worker caído deja plazos sin vencer | Monitoreo de jobs vencidos (§32) |
| R-BPM-05 | Duplicar la spec del motor en dos documentos | D-BPM-01: D2 es la fuente técnica |

### 37.2 Decisiones

Heredadas: ADR-013, ADR-014; `businessId` en las tablas del motor (Owner, 2026-12-13). D1, D2 y F1 **no** están aprobadas y este SSD no las aprueba.

Nuevas, **PENDIENTES**:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-BPM-01 | ¿Qué documento manda sobre el motor? | Este SSD describe el dominio y D2 queda como la spec técnica del motor, citada sin copiarla | Unir D2 dentro de este SSD | Retirar SPEC-BPM-001 y quedarse con D2 | **A** |
| D-BPM-02 | ¿Cuándo se empieza a construir? | Solo después de aprobar D2 y D1 y de terminar la fase 2 del renombre `businessId`; hasta entonces, nada | Empezar ya por el worker de jobs | — | **A** (respeta la pausa del 2026-12-15) |
| D-BPM-03 | ¿Primer proceso a orquestar? | PR-01 Pedido a cobro con PR-09 Checkout, en sombra | PR-03 Caja | — | **A** (orden del mapa F1) |
| D-BPM-04 | ¿Dónde ve el negocio sus procesos en el MVP? | Solo tareas e incidentes de sus pedidos; diseñar y activar queda en la consola | También editar sus propios procesos | Nada en el panel | **A** |
| D-BPM-05 | ¿Qué pasa con los 11 `setInterval`? | Pasarlos al worker de a uno, apagando cada uno en el mismo PR | Dejarlos como están | — | **A** |
| D-BPM-06 | ¿Cómo se asignan las tareas humanas? | Por permiso, con una bandeja «Tareas» en el panel | A una persona fija | — | **A** |
| D-BPM-07 | ¿Cuál es la fuente de los BPMN? | `DevProcesoVersion` es la fuente; los archivos de `docs/` son TO-BE conceptuales que se cargan como versión `TOBE` cuando se elige un proceso | Los archivos de `docs/` son la fuente y la consola los importa | — | **A** |
| D-BPM-08 | ¿Qué permisos? | `PROCESS_DESIGN` y `PROCESS_PUBLISH` (plataforma), `PROCESS_ADMIN` (negocio); las tareas usan el permiso de su capacidad | Los 4 de la v0.1, con `TASK_EXECUTE` aparte | — | **A** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-BPM-001/002 | D2 §3.3, §5 | P-BPM-02 | `.../publicar` | BPM-V02 | D2 §9 #1, #2 |
| BR-BPM-003/004 | D2 §2 #6, §4 | P-BPM-04 | registro de capacidades | — | `order-integrity` en verde |
| BR-BPM-005/006 | D2 §6.1, §6.3 | P-BPM-04, 05 | — | BPM-V04 | D2 §9 #6 |
| BR-BPM-007 | D2 §3.4 | P-BPM-04 | — | — | Único parcial |
| BR-BPM-008 | D2 §8 | P-BPM-06 | `.../activacion` | BPM-V03, V04 | D2 §9 #7 |
| BR-BPM-011 | Owner 2026-12-15 | — | — | — | — |

## 39. Diagramas de secuencia

### 39.1 Publicar y activar en sombra

```mermaid
sequenceDiagram
  actor A as Admin de plataforma
  participant C as Consola
  participant API as API
  participant DB as PostgreSQL
  A->>C: Publicar versión TOBE de PR-01
  C->>API: POST publicar
  API->>API: valida el perfil 0.1 o 0.2
  API->>DB: ProcessVersion con hash completo
  A->>C: activar SHADOW para el negocio piloto
  C->>API: PUT activacion
  API->>DB: ProcessActivation en SHADOW
```

### 39.2 Un paso con reintento e incidente

```mermaid
sequenceDiagram
  participant W as Worker
  participant DB as PostgreSQL
  participant CAP as Capacidad
  participant MP as Mercado Pago
  W->>DB: reclama job con SKIP LOCKED y lease
  W->>CAP: ejecutar con idempotencyKey
  CAP->>MP: reembolso por el outbox
  alt responde bien
    W->>DB: historial y siguiente token
  else error reintentable
    W->>DB: nuevo intento con espera
  else intentos agotados
    W->>DB: ProcessIncident
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-BPM-001-bpmn/BPM-publicar-y-activar.bpmn`](SSD-BPM-001-bpmn/BPM-publicar-y-activar.bpmn) | P-BPM-01, 02, 03 y 06: de la versión TO-BE al modo `ON` | Admin de plataforma, Sistema | TO-BE conceptual |
| [`SSD-BPM-001-bpmn/BPM-avance-e-incidente.bpmn`](SSD-BPM-001-bpmn/BPM-avance-e-incidente.bpmn) | P-BPM-04 y 05: paso, reintento e incidente | Sistema, Negocio | TO-BE conceptual |

Complementarios: estados en §21, C4 en §22, vistas en §27 y secuencias en §39. El detalle técnico del motor está en D2.
