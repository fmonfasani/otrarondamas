# SSD-JOB-001 — Trabajo: vacantes y postulaciones

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-JOB-001 |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-JOB-01..08 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda como aprobadas D-RED-01, 04, 05, 08, 09, 13b |
| Fecha | 2026-12-21 |
| Módulo | N8 `jobs` (nuevo) |
| Se usa en | **Ambos**: Panel (ítem Red, tab Vacantes) y PWA de la persona (modo «busco trabajo») |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CRE-001, SSD-ATR-001 |
| Depende de | SSD-RED-000, SSD-PRF-001 (capacidad CANDIDATO), invitaciones al equipo (SPEC-IAM-001), Mensajería |
| Bloquea | SSD-REP-001 (reputación profesional, una de sus fuentes) |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-JOB-001-bpmn/`](SSD-JOB-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, directamente con las 40 secciones. **No hay código AS-IS del módulo**: vacantes y postulaciones son TO-BE. Se apoya en la capacidad CANDIDATO, las invitaciones al equipo y el chat del negocio, que sí existen |
| 0.2 | 2026-12-28 | El Owner aprueba D-JOB con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Le permite a un comercio **publicar una vacante** y a una persona **postularse** desde la App. Si el comercio la elige, le manda la **invitación al equipo de siempre**: Trabajo termina donde empieza el alta de personal.

Analogía: es el cartel de «Se busca vendedor» en la vidriera, pero con un buzón donde la gente deja su presentación, y una llave que el dueño le da a quien elige.

**No existe nada de vacantes ni postulaciones hoy.** Lo que sí existe:
- la capacidad `CANDIDATO` que la persona puede activar (`profile-rules.ts:49`), sin ninguna pantalla que la use;
- las invitaciones al equipo (`invitations/`), que al activarse reutilizan el `User` de la persona (D-IAM2-06 A);
- el chat del negocio con una persona de la Red (asociación `CREATOR`), que sirve de modelo.

Contratar = invitar al equipo (D-RED-09 A): Trabajo **no crea** `Membership` ni `Usuario`. La relación laboral formal queda fuera de Wapsell.

## 3. Contexto del negocio

Los comercios chicos buscan personal por carteles, grupos y conocidos. El plan maestro lo adelanta en paralelo (Etapa 1b) porque no toca dinero y suma valor a los comercios actuales.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-JOB-01 | El comercio publica una vacante en minutos | Formulario de 6 campos |
| O-JOB-02 | La persona se postula con su perfil de la Red | Sin cargar CV por separado |
| O-JOB-03 | Elegir a alguien termina en una invitación al equipo | `ApplicationAccepted` → `Invitacion` |
| O-JOB-04 | Ningún dato sensible del candidato queda expuesto | Sin DNI, CUIL ni fecha de nacimiento en la postulación |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Vacantes con rubro, zona, horario y rol | Contratos, recibos, altas en ARCA |
| Perfil de candidato (experiencia, disponibilidad) | Archivos de CV (D-RED-07: solo fotos) |
| Postulación, revisión, chat y elección | Evaluaciones, tests, entrevistas agendadas |
| Invitación al equipo al elegir | Búsqueda abierta de candidatos sin postulación (D-JOB-01) |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Dueño o administrador | Publica vacantes, revisa, elige | `JOBS_MANAGE` (PROPUESTO) |
| Encargado | Revisa postulaciones | `JOBS_VIEW` (PROPUESTO) |
| Persona con CANDIDATO activa | Arma su perfil de candidato, busca y se postula | Capacidad CANDIDATO (EXISTENTE el valor) |
| Plataforma | Modera vacantes denunciadas | Consola (SSD-RED-000 RED-V03) |

## 7. Contexto del dominio y DDD

Bounded context `jobs`. Agregados: **Vacante** (del negocio) y **Postulación** (compartida: la lee el negocio por RLS y la persona por puerto de persona). El **perfil de candidato** es de la persona.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  PRF[Perfiles y capacidades EXISTENTE] -->|CANDIDATO activa| JOB[Trabajo PROPUESTO]
  JOB -- ApplicationAccepted --> INV[Invitaciones EXISTENTE]
  INV --> TEAM[Membership y Usuario EXISTENTE]
  JOB -. abre chat .-> MSG[Mensajería EXISTENTE]
  JOB -- eventos --> REP[Reputación PROPUESTO]
  JOB -- eventos --> PI[Process Intelligence]
```

| Relación | Patrón | Contrato |
|---|---|---|
| Perfiles → Trabajo | Cliente / proveedor | Puerto de lectura del perfil público y de la capacidad |
| Trabajo → Invitaciones | Cliente / proveedor | `InvitationPort.invite(businessId, email, rol)` sobre el servicio EXISTENTE |
| Trabajo → Mensajería | Cliente / proveedor | Asociación nueva `APPLICATION` (D-JOB-04) |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Perfiles | Alias, nombre visible, zona, capacidad CANDIDATO, regla de 18 años | EXISTENTE |
| Invitaciones | `Invitacion` (email, rol, token, vencimiento) y su activación | EXISTENTE |
| Mensajería | Chat del negocio con identidad de persona (`externalUserId`) | EXISTENTE para creadores |
| Catálogo de rubros | Rubros de la Red (`GET /red/rubros`) | EXISTENTE |
| Outbox | Eventos | PROPUESTO (D-RED-14, D-RED-17) |

## 10. Glosario

| Término | Significado |
|---|---|
| Vacante | Puesto que el comercio busca cubrir |
| Postulación | La persona se ofrece para una vacante |
| Perfil de candidato | Datos laborales de la persona: experiencia, rubros, disponibilidad |
| Elegir | El comercio acepta una postulación y manda la invitación |
| Incorporada | La persona activó la invitación y ya es parte del equipo |

## 11. Procesos AS-IS

No hay proceso de búsqueda de personal. Lo que existe (verificado en `a4a2ebd`):

| Hecho | Evidencia |
|---|---|
| La capacidad CANDIDATO se puede activar, con 18 años o más | `CAPABILITY_TYPES = ['CREADOR', 'CANDIDATO']` (`profile-rules.ts:49`); `network-profiles.service.ts` (`activate`) |
| Ninguna pantalla ni módulo usa CANDIDATO | Solo aparece en `profile-rules.ts` y en los tipos |
| El alta de personal es por invitación con email, rol, token y vencimiento | `model Invitacion`; `invitations.controller.ts` (`POST /invitaciones`, `/anular`, `/reenviar`, `/activar`) |
| Activar la invitación reutiliza el `User` de la persona | `invitations.service.ts` (`claimStaffUser`, comentario «a buyer who joins a team keeps their one User») |
| Activar la invitación **exige contraseña** | `invitations.service.ts`: «for now activation requires a password» |
| El rol de la invitación es el enum `RolUsuario` (OWNER, ASISTENTE_LOCAL, PROVEEDOR, REPARTIDOR, ADMIN, VENDEDOR, GESTOR_DE_STOCK) | `schema.prisma`, `enum RolUsuario` |
| El chat del negocio admite una persona de la Red con asociación `CREATOR` | `enum MessagingAssociationType`; `messaging/creator-chat.service.ts` |
| El legajo del personal guarda DNI, CUIL y teléfono | `model Legajo` |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-JOB-01 | Publicar vacante | El comercio completa puesto, rubro, zona, horario y rol, y la publica |
| P-JOB-02 | Postularse | La persona con CANDIDATO busca, abre la vacante y se postula con un mensaje corto |
| P-JOB-03 | Revisar y elegir | El comercio ve las postulaciones, chatea y elige o rechaza |
| P-JOB-04 | Incorporar | Elegir manda la invitación EXISTENTE al email de la persona; al activarla, la postulación queda INCORPORADA |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-JOB-01, 02 | Publicar y postularse | `JOB-publicar-y-postularse.bpmn` |
| P-JOB-03, 04 | Elegir e incorporar | `JOB-elegir-e-incorporar.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-JOB-01 | Publicar vacante | Queda PUBLICADA 30 días | Se pausa o se cierra antes |
| CU-JOB-02 | Postularse | Postulación ENVIADA | Sin CANDIDATO: se ofrece activarla; ya postulada: 409 |
| CU-JOB-03 | Chatear | Se abre un chat con la persona | — |
| CU-JOB-04 | Elegir | Invitación enviada; postulación ACEPTADA | La persona ya es del equipo: 409 |
| CU-JOB-05 | Activar | La persona activa la invitación; INCORPORADA | La invitación vence: ACEPTADA sin incorporar, el comercio la reenvía |
| CU-JOB-06 | Retirarse | La persona retira su postulación | — |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-JOB-01 | Como comercio quiero publicar una vacante | Aparece en la búsqueda de la App con su zona y rubro |
| HU-JOB-02 | Como persona quiero postularme sin cargar un CV | Se envía mi perfil de candidato |
| HU-JOB-03 | Como comercio quiero sumar a la persona que elegí | Le llega la invitación de siempre |
| HU-JOB-04 | Como persona quiero que mis datos personales no se vean | El comercio no ve DNI, CUIL ni fecha de nacimiento |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-JOB-001 | Solo una persona con CANDIDATO ACTIVA se postula (18 años, D-RED-08) | PROPUESTO |
| BR-JOB-002 | Una postulación por persona y vacante | PROPUESTO |
| BR-JOB-003 | La vacante vence a los 30 días si no se renueva (D-JOB-06) | PROPUESTO (D-JOB-06 A, aprobada 2026-12-28) |
| BR-JOB-004 | El comercio ve el perfil de candidato y el perfil público; nunca DNI, CUIL, teléfono ni fecha de nacimiento | PROPUESTO |
| BR-JOB-005 | Elegir manda una `Invitacion` al email del `User` con el rol de la vacante; Trabajo nunca crea `Membership` ni `Usuario` (D-RED-09, R-RED-012) | PROPUESTO |
| BR-JOB-006 | Al cerrar una vacante, las postulaciones abiertas pasan a VENCIDA y se avisa a cada persona | PROPUESTO |
| BR-JOB-007 | Límites: 20 postulaciones abiertas por persona y 10 vacantes publicadas por negocio (D-JOB-07) | PROPUESTO (D-JOB-07 A, aprobada 2026-12-28) |
| BR-JOB-008 | Pausar la capacidad CANDIDATO oculta el perfil de candidato pero no retira las postulaciones | PROPUESTO |
| BR-JOB-009 | Una persona bloqueada por el comercio, o que bloqueó al comercio, no ve ni se postula a sus vacantes | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Postularse sin CANDIDATO | 409 `CAPACIDAD_REQUERIDA` |
| Postularse dos veces | 409 `YA_POSTULADO` |
| Vacante cerrada | 409 `VACANTE_CERRADA` |
| Elegir a alguien que ya es del equipo | 409 `YA_ES_DEL_EQUIPO` |
| Persona pide una postulación ajena | 404 |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class JobPosting {
    puesto
    rubro
    zona
    horario
    rol
    estado
    venceAt
  }
  class Application {
    userId
    mensaje
    estado
    invitacionId
  }
  class CandidateProfile {
    userId
    experiencia
    disponibilidad
    rubros
  }
  JobPosting "1" o-- "0..*" Application
  CandidateProfile "1" -- "0..*" Application : se postula con
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| `JobPosting` | N | RLS `app.business_id`; lectura pública de columnas públicas | PROPUESTO |
| `Application` | C | RLS por negocio; la persona la lee por puerto de persona filtrado por `userId` | PROPUESTO |
| `CandidateProfile` | P | RLS `app.user_id` | PROPUESTO |
| `CandidateExperience` | P | RLS `app.user_id` | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ JobPosting : "publica"
  JobPosting ||--o{ Application : "recibe"
  User ||--o{ Application : "se postula"
  User ||--o| CandidateProfile : "tiene"
  CandidateProfile ||--o{ CandidateExperience : "incluye"
  Application }o--o| Invitacion : "al elegir"
  JobPosting {
    string businessId
    string id PK
    string puesto
    string rubroId
    string zonaProvincia
    string zonaLocalidad
    string horario
    string rol
    string estado
    datetime venceAt
  }
  Application {
    string businessId
    string id PK
    string jobPostingId FK
    string userId FK
    string mensaje
    string estado
    string invitacionId
  }
  CandidateProfile {
    string userId PK
    string disponibilidad
    string resumen
  }
  CandidateExperience {
    string id PK
    string userId FK
    string puesto
    string lugar
    int anios
  }
```

| Campo | Significado |
|---|---|
| `rol` | Rol del equipo que tendrá la invitación (`RolUsuario` EXISTENTE) |
| `mensaje` | Hasta 500 caracteres, sin teléfonos ni emails (se valida) |
| `disponibilidad` | Mañana, tarde, noche, fines de semana (lista) |
| `lugar` | Texto libre corto; no se valida contra comercios reales |

## 21. Estados y transiciones

### 21.1 Vacante (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> BORRADOR
  BORRADOR --> PUBLICADA : publicar
  PUBLICADA --> PAUSADA : pausar
  PAUSADA --> PUBLICADA : reanudar
  PUBLICADA --> CERRADA : cerrar o vence
  PAUSADA --> CERRADA : cerrar
  PUBLICADA --> CUBIERTA : alguien incorporado y el comercio la da por cubierta
  CERRADA --> [*]
  CUBIERTA --> [*]
```

### 21.2 Postulación (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> ENVIADA
  ENVIADA --> VISTA : el comercio la abre
  VISTA --> ACEPTADA : elegir, se manda la invitación
  ENVIADA --> RECHAZADA : rechazar
  VISTA --> RECHAZADA : rechazar
  ENVIADA --> RETIRADA : la persona la retira
  VISTA --> RETIRADA : la persona la retira
  ENVIADA --> VENCIDA : la vacante se cierra
  VISTA --> VENCIDA : la vacante se cierra
  ACEPTADA --> INCORPORADA : la persona activa la invitación
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(cand, "Persona candidata", "Busca trabajo")
  Person(shop, "Comercio", "Publica vacantes")
  System(wapsell, "Wapsell", "ERP y Red")
  System_Ext(mail, "Email", "Invitación al equipo")
  Rel(cand, wapsell, "App")
  Rel(shop, wapsell, "Panel")
  Rel(wapsell, mail, "Envía la invitación")
```

```mermaid
C4Container
  Person(cand, "Persona")
  Person(shop, "Comercio")
  Container(remix, "wapsell-remix", "Remix", "Panel y App")
  Container(api, "api", "NestJS", "jobs, invitations, messaging")
  ContainerDb(pg, "PostgreSQL", "RLS por negocio y por persona")
  Rel(cand, remix, "HTTPS")
  Rel(shop, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "jobs") {
    Component(bctrl, "JobsController", "NestJS", "Panel: JOBS_VIEW y JOBS_MANAGE")
    Component(pctrl, "CandidateController", "NestJS", "App: capacidad CANDIDATO")
    Component(svc, "JobsService", "NestJS", "Reglas")
    Component(inv, "InvitationPort", "Interfaz", "Usa invitations EXISTENTE")
    Component(pub, "Lector público de vacantes", "Cliente de sistema", "Solo columnas públicas")
  }
  Rel(bctrl, svc, "usa")
  Rel(pctrl, svc, "usa")
  Rel(svc, inv, "elige")
  Rel(pctrl, pub, "busca")
```

## 23. Arquitectura backend

```
apps/api/src/jobs/                      (PROPUESTO)
  jobs.module.ts
  jobs.controller.ts                    # /red/vacantes (panel)
  candidate.controller.ts               # /red/trabajo (persona)
  jobs.service.ts                       # forCompany() y forPerson()
  public-jobs.reader.ts                 # entra en system-client-allowlist (R-RED-010)
  ports/invitation.port.ts              # adaptador sobre InvitationsService
  jobs-event-log.ts
```

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Descripción |
|---|---|---|
| `GET/POST /red/vacantes`, `PUT /red/vacantes/:id` | `JOBS_MANAGE` | Alta y edición |
| `POST /red/vacantes/:id/{publicar,pausar,reanudar,cerrar,cubierta}` | `JOBS_MANAGE` | Estados |
| `GET /red/vacantes/:id/postulaciones` | `JOBS_VIEW` | Lista con perfil de candidato |
| `POST /red/postulaciones/:id/{rechazar,elegir}` | `JOBS_MANAGE` | `elegir` crea la invitación |
| `POST /red/postulaciones/:id/chat` | `JOBS_VIEW` | Abre o retoma el chat |
| `GET/PUT /red/trabajo/perfil` | Persona con CANDIDATO | Perfil de candidato |
| `GET /red/trabajo/vacantes?rubro&provincia&localidad&page` | Persona con CANDIDATO | Búsqueda |
| `POST /red/trabajo/vacantes/:businessId/:id/postular` | Persona con CANDIDATO | Verifica pertenencia; nunca autoriza por el `businessId` del cliente (R-RED-008) |
| `GET /red/trabajo/postulaciones`, `POST .../:id/retirar` | Persona | Las propias |

Todo PROPUESTO.

## 25. Eventos de dominio e integración

| Evento | Productor | Consumidores |
|---|---|---|
| `jobs.JobPosted` / `JobClosed` | jobs | PI, Explorer |
| `jobs.ApplicationSubmitted` / `Withdrawn` / `Rejected` | jobs | PI, avisos |
| `jobs.ApplicationAccepted` | jobs | Invitaciones (en la misma transacción, por puerto), Reputación, PI (en el catálogo de SSD-RED-000) |
| `jobs.ApplicantJoined` | jobs, al detectar la invitación usada | Reputación, PI |

Payload sin datos personales: ids de vacante, postulación, negocio y persona.

## 26. Arquitectura frontend

| Superficie | Ubicación | Estado |
|---|---|---|
| Panel | Ítem **Red** (EXISTENTE), tab nueva **Vacantes** (D-RED-13b ya lo preveía) | PROPUESTO |
| App de la persona | Mi cuenta → Red → **Trabajo**, visible con CANDIDATO activa (D-RED-01: área separada) | PROPUESTO |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  R[Panel: ítem Red] --> V1[JOB-V01 Vacantes]
  V1 --> V2[JOB-V02 Nueva o editar vacante]
  V1 --> V3[JOB-V03 Postulaciones de una vacante]
  A[App: Mi cuenta, Red] --> V4[JOB-V04 Buscar trabajo]
  V4 --> V5[JOB-V05 Detalle de vacante]
  A --> V6[JOB-V06 Mis postulaciones]
  A --> V7[JOB-V07 Mi perfil de candidato]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[JOB-V04 Buscar] --> B[JOB-V05 Detalle]
  B --> C{¿Perfil de candidato completo?}
  C -- No --> D[JOB-V07 Completar]
  C -- Sí --> E[Postularse]
  D --> E
  E --> F[JOB-V06 Mis postulaciones]
```

### 27.3 User journey

```mermaid
journey
  title Persona que consigue trabajo
  section Preparar
    Activa busco trabajo: 4: Persona
    Completa su experiencia: 3: Persona
  section Buscar
    Encuentra una vacante cerca: 4: Persona
    Se postula: 4: Persona
  section Comercio
    El comercio la ve y le escribe: 5: Persona, Comercio
    La eligen y le llega la invitación: 5: Persona, Comercio
    Activa la invitación: 4: Persona
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[JOB-V01 Vacantes: KPIs y lista] -->|Nueva| W2[JOB-V02 Formulario]
  W1 -->|Ver postulaciones| W3[JOB-V03 Lista y detalle]
  W3 -->|Chatear| W4[Chat del negocio]
  W3 -->|Elegir| W5[Confirmar rol e invitar]
  W6[JOB-V04 Buscar] -->|Abrir| W7[JOB-V05 Detalle]
  W7 -->|Postularme| W8[Confirmación]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinCapacidad : CANDIDATO inactiva
  Cargando --> SinResultados : nada en la zona
  Cargando --> ConResultados
  Cargando --> Error
  SinCapacidad --> Cargando : la activa
  Error --> Cargando : reintentar
```

### JOB-V01 — Vacantes (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.vacantes` |
| Permiso | `JOBS_VIEW` |
| KPIs | Publicadas, postulaciones nuevas, en conversación, incorporados en el mes |
| Lista | Puesto, estado, postulaciones, vence |
| Estados | Vacío (llamado a publicar), con datos, error |

### JOB-V02 — Nueva o editar vacante (PROPUESTO)

| Campo | Valor |
|---|---|
| Campos | Puesto, rubro, provincia y localidad, horario, rol del equipo, descripción (hasta 1.000) |
| Acciones | Guardar borrador, Publicar |

### JOB-V03 — Postulaciones de una vacante (PROPUESTO)

| Campo | Valor |
|---|---|
| Lista | Alias, nombre visible, zona, disponibilidad, estado, fecha |
| Detalle | Perfil de candidato, mensaje, acciones Chatear, Elegir, Rechazar |
| Elegir | Muestra el rol que tendrá la invitación y a qué email va (el del `User`, enmascarado) |

### JOB-V04 — Buscar trabajo (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.trabajo` |
| Filtros | Rubro, provincia, localidad |
| Estados | Sin capacidad (botón «Activar busco trabajo»), sin resultados, con resultados |

### JOB-V05 — Detalle de vacante (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Contenido | Comercio, puesto, horario, zona, descripción, botón Postularme con mensaje opcional |

### JOB-V06 — Mis postulaciones (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Lista | Comercio, puesto, estado, acciones Retirar y Abrir chat |

### JOB-V07 — Mi perfil de candidato (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Campos | Resumen (hasta 280), disponibilidad, rubros, experiencias (puesto, lugar, años) |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
`jobs-event-log.ts` con los eventos de §25.

### 28.B Contrato canónico
Caso = postulación; actividades = enviada, vista, chat abierto, aceptada, incorporada, rechazada.

### 28.C Análisis
Tiempo desde la postulación hasta la primera vista y hasta la incorporación.

### 28.D Data Mining
Agregados por rubro y zona. Nunca puntajes de candidatos.

### 28.E Process Mining
Variantes: aceptada e incorporada frente a aceptada con invitación vencida (detecta el problema de la contraseña, §11).

### 28.F Visualización
Bandera `--jobs-log` en `process-check.cli.ts`.

### 28.G Gobierno de datos
Postulaciones rechazadas o vencidas se anonimizan a los 12 meses (D-JOB-08).

## 29. Seguridad y aislamiento multi-tenant

- `JobPosting` por negocio; `CandidateProfile` por persona; `Application` compartida.
- El lector público de vacantes solo expone columnas públicas (R-RED-009).
- Test: otro negocio no ve las postulaciones; otra persona no ve la postulación ajena; `shadow` y `enforce`.
- El email de la invitación sale del `User`, nunca del cuerpo de la petición.

## 30. Integridad transaccional y concurrencia

- `@@unique([businessId, jobPostingId, userId])` en `Application`.
- Elegir crea la invitación y pasa la postulación a ACEPTADA en la misma transacción.
- Cerrar la vacante y vencer las postulaciones van en la misma transacción.

## 31. Auditoría y trazabilidad

- Negocio: `AuditLog` (`VACANTE_PUBLICADA`, `VACANTE_CERRADA`, `POSTULACION_ELEGIDA`, `POSTULACION_RECHAZADA`).
- Persona: `PersonAuditLog` (D-PRF-07 A, R-RED-023) para postularse y retirarse.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Postulaciones por vacante | Producto |
| Invitaciones elegidas sin activar a 7 días | Detecta el freno de la contraseña |
| Latencia de la búsqueda | NFR |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-JOB-01 | Búsqueda de vacantes | p95 < 400 ms |
| NFR-JOB-02 | Sin archivos | Solo texto (D-RED-07) |
| NFR-JOB-03 | Compatibilidad | Las invitaciones existentes no cambian |

## 34. Testing y estrategia QA

- Unitarios de reglas (BR-JOB-001..009).
- Integración: postular, elegir → `Invitacion` creada con el email del `User`; activar → INCORPORADA.
- Aislamiento por negocio y persona.
- No regresión de `invitations.*.spec`.

## 35. Criterios UAT

- [ ] Una persona sin CANDIDATO no puede postularse y ve cómo activarla.
- [ ] Elegir a una persona le manda la invitación al equipo con el rol de la vacante.
- [ ] El comercio no ve DNI, CUIL, teléfono ni fecha de nacimiento.
- [ ] Al cerrar la vacante, las demás postulaciones quedan vencidas y se avisa.

## 36. Migración y compatibilidad

- Migración aditiva: 4 tablas, RLS y permisos `JOBS_*` con backfill a los roles.
- Valor nuevo `APPLICATION` en `MessagingAssociationType` (como `CREATOR`), si se aprueba D-JOB-04.
- Rollback: apagar rutas y borrar tablas; el valor del enum queda sin uso.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| La invitación exige contraseña y la persona entra con Google | D-JOB-05 |
| Spam de vacantes o postulaciones | Límites (D-JOB-07) y moderación |
| Datos personales en el mensaje | Validación de teléfonos y emails |
| Discriminación en vacantes | Moderación por denuncia (D-RED-11) y texto de ayuda |

### 37.2 Decisiones

Heredadas y aprobadas: D-RED-01, 04, 05, 08, **09 A** (contratar = invitar), 13b (tab en el ítem Red).

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-JOB-01 | ¿Quién ve el perfil de candidato? | A) Solo los comercios donde la persona se postuló · B) Cualquier comercio puede buscar candidatos · C) A, más una opción «visible para comercios» que la persona prende | **A — APROBADA 2026-12-28** para el MVP |
| D-JOB-02 | ¿Qué datos lleva el perfil de candidato? | A) Solo laborales (resumen, disponibilidad, rubros, experiencias) · B) También archivo de CV | **A — APROBADA 2026-12-28** (D-RED-07: solo fotos) |
| D-JOB-03 | ¿Cómo se ve la vacante en la App? | A) Búsqueda por rubro y zona en Mi cuenta → Red → Trabajo · B) Solo por link que comparte el comercio | **A — APROBADA 2026-12-28** |
| D-JOB-04 | ¿Chat con el candidato? | A) Chat del negocio con asociación nueva `APPLICATION`, como `CREATOR` · B) Sin chat, solo email | **A — APROBADA 2026-12-28** |
| D-JOB-05 | La invitación exige contraseña: ¿qué pasa con quien entra solo con Google? | A) Activar la invitación desde la sesión de la persona, sin pedir contraseña, porque el `User` ya está probado · B) Seguir pidiendo contraseña · C) Mandar a crear contraseña antes | **A — APROBADA 2026-12-28**; toca `invitations/` y requiere su propio PR |
| D-JOB-06 | ¿Las vacantes vencen? | A) A los 30 días si no se renuevan · B) Solo cierre manual | **A — APROBADA 2026-12-28** |
| D-JOB-07 | ¿Límites? | A) 20 postulaciones abiertas por persona y 10 vacantes publicadas por negocio · B) Sin límites | **A — APROBADA 2026-12-28** |
| D-JOB-08 | ¿Cuánto se guardan las postulaciones rechazadas o vencidas? | A) Se anonimizan a los 12 meses · B) Para siempre | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-JOB-01 | BR-JOB-003, 007 | P-JOB-01 | JOB-V01, V02 | Publicar y vencer |
| O-JOB-02 | BR-JOB-001, 002, 009 | P-JOB-02 | JOB-V04..V07 | Postular |
| O-JOB-03 | BR-JOB-005, 006 | P-JOB-03, 04 | JOB-V03 | Elegir → invitación |
| O-JOB-04 | BR-JOB-004 | — | JOB-V03 | Columnas expuestas |

## 39. Diagramas de secuencia

### 39.1 Postularse

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant UI as App
  participant API as jobs
  participant DB as Postgres
  P->>UI: Postularme
  UI->>API: POST postular
  API->>DB: verifica CANDIDATO activa y vacante PUBLICADA
  API->>DB: crea Application ENVIADA
  API->>DB: PersonAuditLog
  API-->>UI: postulación enviada
```

### 39.2 Elegir e incorporar

```mermaid
sequenceDiagram
  autonumber
  actor D as Comercio
  participant API as jobs
  participant INV as invitations
  participant DB as Postgres
  actor P as Persona
  D->>API: POST elegir
  API->>DB: BEGIN
  API->>INV: invita al email del User con el rol de la vacante
  API->>DB: Application ACEPTADA con invitacionId
  API->>DB: COMMIT
  INV-->>P: email con el link
  P->>INV: activa la invitación
  INV->>DB: Membership y Usuario
  API->>DB: Application INCORPORADA al ver la invitación usada
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`JOB-publicar-y-postularse.bpmn`](SSD-JOB-001-bpmn/JOB-publicar-y-postularse.bpmn) | Publicar la vacante y postularse | TO-BE |
| [`JOB-elegir-e-incorporar.bpmn`](SSD-JOB-001-bpmn/JOB-elegir-e-incorporar.bpmn) | Elegir y sumar al equipo | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
