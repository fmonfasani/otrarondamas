# SSD-SOC-001 — Social: seguir, publicar, comentar y fueguitos

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-SOC-001 |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-SOC-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda como aprobadas D-RED-01 (Comunidad como área separada), 04, 05, 07 (solo fotos), 08, 11 (denuncia + revisión de plataforma) |
| Fecha | 2026-12-21 |
| Módulo | N6 `social` (nuevo) |
| Se usa en | **App Cliente** (área Comunidad de la persona) y, si se aprueba D-SOC-02, **Panel** (ítem Red, tab Publicaciones). Moderación en la consola de plataforma |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-PRF-001, SSD-CRE-001 |
| Depende de | SSD-RED-000, SSD-PRF-001 (perfil público), pipeline de fotos EXISTENTE, catálogo publicado de cada tienda |
| Bloquea | SSD-REP-001 (fuente opcional), SSD-BST-001 (audiencia), adenda EXP (buscar contenido) |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-SOC-001-bpmn/`](SSD-SOC-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, con las 40 secciones. **No hay código AS-IS de Social**: seguir, publicar, comentar y fueguitos son TO-BE. La única «reacción» que existe es la de los mensajes del chat |
| 0.2 | 2026-12-28 | El Owner aprueba D-SOC con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 B, 09 B. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Es la parte de la Red donde las personas (y, si se aprueba, los comercios) **se siguen, publican fotos con productos etiquetados, comentan y dejan fueguitos**. El feed muestra lo de quienes seguís, en orden cronológico.

Analogía: es la cartelera del barrio. Cada uno pega su foto, los vecinos la miran, le dejan un comentario o una marca de «me gusta», y si alguien pega algo indebido, se avisa al encargado del edificio.

**No existe nada de Social hoy.** El 2026-12-09 el Owner rechazó la pestaña Comunidad en la barra de la App; el 2026-12-17 la reabrió como **área separada** (D-RED-01 A), así que este SSD no toca la barra inferior.

Lo que sí existe y se reutiliza: el perfil público con `@alias` y su URL que da 404 si es privado, el pipeline de fotos de producto (disco local, tipo y tamaño controlados), las reacciones del chat como modelo de datos, y la lista de cliente de sistema para lecturas públicas.

## 3. Contexto del negocio

El plan maestro pone Social en la Etapa 3 («efecto de red directo: el contenido atrae usuarios sin comprar»). Los creadores ya traen su audiencia por links externos; Social le da a esa audiencia un lugar propio dentro de Wapsell, conectado con las tiendas.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-SOC-01 | Seguir personas y comercios | Seguir y dejar de seguir en un toque |
| O-SOC-02 | Publicar fotos con productos etiquetados | Toque en la etiqueta → producto en la tienda |
| O-SOC-03 | Feed simple | Cronológico, de seguidos |
| O-SOC-04 | Moderación que funcione | Denuncia + revisión de plataforma (D-RED-11) |
| O-SOC-05 | Privacidad por defecto | Perfil privado no publica ni aparece |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Seguir y dejar de seguir | Video subido (D-RED-07) |
| Publicación con 1 a 4 fotos y texto | Historias que vencen, en vivo |
| Etiquetas de productos publicados | Mensajes privados entre personas (el chat es con negocios) |
| Comentarios y fueguitos | Algoritmo de recomendación (Explorer, más adelante) |
| Denuncias y moderación | Monetización de publicaciones (Impulsa) |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Persona con perfil PUBLICO | Sigue, publica, comenta, deja fueguitos, denuncia | Perfil publicado y 18 años (D-SOC-01) |
| Persona con perfil PRIVADO | Puede seguir y mirar; no publica ni comenta | — |
| Comercio | Publica desde el panel, si D-SOC-02 A | `SOCIAL_PUBLISH` (PROPUESTO) |
| Plataforma | Revisa denuncias, oculta, suspende | Consola (SSD-RED-000 RED-V03) |

## 7. Contexto del dominio y DDD

Bounded context `social`. Agregados: **Publicación** (con fotos, etiquetas, comentarios y fueguitos), **Seguimiento** y **Denuncia**. El feed es un **modelo de lectura**, no un agregado.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  PRF[Perfiles EXISTENTE] -->|perfil público| SOC[Social PROPUESTO]
  CAT[Catálogo publicado EXISTENTE] -. etiqueta productos .-> SOC
  PH[Pipeline de fotos EXISTENTE] -. sube fotos .-> SOC
  SOC -- PostPublished y PostRemoved --> EXP[Explorer adenda]
  SOC -- eventos --> REP[Reputación]
  SOC -- eventos --> BST[Impulsa]
  SOC -- denuncias --> PLT[Consola de plataforma]
```

| Relación | Patrón | Contrato |
|---|---|---|
| Perfiles → Social | Cliente / proveedor | `PublicProfilePort` (columnas públicas) |
| Catálogo → Social | Puerto de lectura | Producto publicado: id, nombre, foto principal, link de la tienda |
| Social → Explorer, Reputación, Impulsa | Publicador | Eventos `social.*` del catálogo de SSD-RED-000 |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Perfiles | Alias, visibilidad, estado, edad | EXISTENTE |
| Fotos | Guardado en disco con `storageKey`, tipo y tamaño controlados | EXISTENTE para productos (`catalog/product-photos.service.ts`) |
| Catálogo | Productos publicados de cada tienda | EXISTENTE |
| Moderación | Consola de plataforma (PRF-V06/V07) | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| Publicación | Foto o fotos con texto opcional |
| Etiqueta | Marca sobre la foto que apunta a un producto publicado |
| Fueguito | Reacción única de una persona a una publicación |
| Feed | Lista de publicaciones de quienes seguís |
| Denuncia | Aviso a la plataforma de que algo viola las reglas |

## 11. Procesos AS-IS

No hay Social. Lo verificado en `a4a2ebd`:

| Hecho | Evidencia |
|---|---|
| No hay tablas de seguidores, publicaciones, comentarios ni denuncias | `schema.prisma` |
| `Reaction` existe solo para mensajes del chat, con persona de la Red desde `20261218080000` | `model Reaction`; migración `reacciones_persona_red` |
| El perfil público responde 404 si es privado | `public-profile.reader.ts`, R-RED-005 |
| `seguidoresDeclarados` es lo que el creador dice tener en redes externas, no seguidores en Wapsell | `CreatorProfile.seguidoresDeclarados Int?` |
| Las fotos de producto se guardan en disco con `storageKey` por negocio | `product-photos.service.ts:121-124` |
| Las fotos del portfolio del creador existen desde el 2027-01-02, sin ubicación | SSD-CRE-001 D-CRE-08; `CreatorPortfolioItem.fotoKey` |
| Comunidad: rechazada en la barra el 2026-12-09, reabierta como área separada el 2026-12-17 | Plan maestro §1; D-RED-01 A |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-SOC-01 | Seguir | La persona sigue a otra persona o a un comercio |
| P-SOC-02 | Publicar | Elige fotos, etiqueta productos, escribe y publica |
| P-SOC-03 | Interactuar | Comentar, dejar fueguito, compartir el link |
| P-SOC-04 | Denunciar y moderar | Cualquiera denuncia; la plataforma revisa y oculta o descarta |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-SOC-02 | Publicar con etiquetas | `SOC-publicar.bpmn` |
| P-SOC-04 | Denuncia y moderación | `SOC-denuncia-y-moderacion.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-SOC-01 | Seguir | Sigue; el contador sube | Seguido privado: no aparece en la búsqueda |
| CU-SOC-02 | Publicar | Publicación visible en el perfil y en el feed de seguidores | Perfil privado: se ofrece publicarlo |
| CU-SOC-03 | Etiquetar | Elige un producto de una tienda | Producto despublicado después: la etiqueta se oculta |
| CU-SOC-04 | Comentar | Comentario visible | El autor de la publicación lo borra |
| CU-SOC-05 | Fueguito | Uno por persona | Tocar otra vez lo quita |
| CU-SOC-06 | Denunciar | La plataforma recibe la denuncia | Denuncia repetida de la misma persona: se ignora |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-SOC-01 | Como persona quiero seguir a mis creadores y comercios | Veo sus publicaciones en mi feed |
| HU-SOC-02 | Como creadora quiero mostrar productos | Etiqueta que lleva a la tienda |
| HU-SOC-03 | Como persona quiero sacar lo que no me gusta | Denunciar en dos toques |
| HU-SOC-04 | Como plataforma quiero ocultar lo indebido | Ocultar con motivo, y avisar al autor |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-SOC-001 | Solo publica y comenta una persona con perfil PUBLICO, ACTIVO y 18 años (D-SOC-01) | PROPUESTO (D-SOC-01 A, aprobada 2026-12-28) |
| BR-SOC-002 | Una publicación lleva 1 a 4 fotos, cada una hasta 5 MB, JPEG, PNG o WebP; sin datos de ubicación (EXIF) | PROPUESTO |
| BR-SOC-003 | Texto hasta 1.000 caracteres; comentario hasta 300 | PROPUESTO |
| BR-SOC-004 | Una etiqueta solo apunta a un producto publicado; si se despublica, la etiqueta deja de mostrarse | PROPUESTO |
| BR-SOC-005 | Un fueguito por persona y publicación | PROPUESTO |
| BR-SOC-006 | Ocultar el perfil oculta sus publicaciones y comentarios en todas partes; no los borra | PROPUESTO |
| BR-SOC-007 | El autor borra sus publicaciones y comentarios, y los comentarios en sus publicaciones | PROPUESTO |
| BR-SOC-008 | Una persona denuncia cada cosa una sola vez | PROPUESTO |
| BR-SOC-009 | La plataforma oculta con motivo de 10 a 500 caracteres; el autor recibe el aviso | PROPUESTO (D-RED-11) |
| BR-SOC-010 | Las listas de seguidores no son públicas: solo los contadores (D-SOC-07) | PROPUESTO (D-SOC-07 A, aprobada 2026-12-28) |
| BR-SOC-011 | Límites: 20 publicaciones y 200 comentarios por persona por día | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Publicar con perfil privado | 409 `PERFIL_PRIVADO` |
| Foto de más de 5 MB o tipo no permitido | 400 |
| Etiqueta a producto no publicado | 400 `PRODUCTO_NO_DISPONIBLE` |
| Seguirse a sí mismo | 400 |
| Ver una publicación oculta | 404 |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Post {
    autor
    texto
    estado
    publicadoAt
  }
  class PostPhoto {
    storageKey
    orden
  }
  class PostTag {
    businessId
    productoId
    x
    y
  }
  class Comment {
    autorUserId
    texto
    estado
  }
  class Fire {
    userId
  }
  class Follow {
    seguidorUserId
    objetivo
  }
  class Report {
    denuncianteUserId
    objeto
    motivo
    estado
  }
  Post "1" o-- "1..4" PostPhoto
  Post "1" o-- "0..*" PostTag
  Post "1" o-- "0..*" Comment
  Post "1" o-- "0..*" Fire
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| `Follow` | P (del seguidor) | RLS `app.user_id`; contadores por lector público | PROPUESTO |
| `Post`, `PostPhoto`, `PostTag` | P (del autor); N si es de un comercio (D-SOC-02) | RLS del dueño; lectura pública por puerto | PROPUESTO |
| `Comment`, `Fire` | P (del autor) | Sugerido: política OR por autor o dueño de la publicación (D-SOC-09 B) | PROPUESTO (D-SOC-09 B, aprobada 2026-12-28) |
| `Report` | P (del denunciante) | RLS `app.user_id`; la plataforma lee por la consola | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  User ||--o{ Follow : "sigue"
  User ||--o{ Post : "publica"
  Empresa ||--o{ Post : "publica si D-SOC-02"
  Post ||--|{ PostPhoto : "fotos"
  Post ||--o{ PostTag : "etiquetas"
  Producto ||--o{ PostTag : "etiquetado"
  Post ||--o{ Comment : "comentarios"
  Post ||--o{ Fire : "fueguitos"
  User ||--o{ Report : "denuncia"
  Follow {
    string id PK
    string seguidorUserId FK
    string seguidoUserId
    string seguidoBusinessId
    datetime createdAt
  }
  Post {
    string id PK
    string autorUserId
    string autorBusinessId
    string texto
    string estado
    datetime publicadoAt
  }
  PostTag {
    string id PK
    string postId FK
    string businessId
    string productoId
    decimal x
    decimal y
  }
  Comment {
    string id PK
    string postId FK
    string autorUserId FK
    string texto
    string estado
  }
  Report {
    string id PK
    string denuncianteUserId FK
    string objetoTipo
    string objetoId
    string motivo
    string estado
  }
```

| Campo | Significado |
|---|---|
| `seguidoUserId` / `seguidoBusinessId` | Exactamente uno de los dos (CHECK) |
| `estado` (publicación) | PUBLICADA, OCULTA_POR_AUTOR, OCULTA_POR_PLATAFORMA, BORRADA |
| `x`, `y` | Posición de la etiqueta en la foto, de 0 a 1 |
| `motivo` (denuncia) | SPAM, ODIO, VIOLENCIA, DESNUDEZ, ENGAÑO, OTRO |

## 21. Estados y transiciones

### 21.1 Publicación (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> PUBLICADA
  PUBLICADA --> OCULTA_POR_AUTOR : el autor la oculta
  OCULTA_POR_AUTOR --> PUBLICADA : la vuelve a mostrar
  PUBLICADA --> OCULTA_POR_PLATAFORMA : moderación
  OCULTA_POR_PLATAFORMA --> PUBLICADA : la plataforma revierte
  PUBLICADA --> BORRADA : el autor la borra
  OCULTA_POR_AUTOR --> BORRADA : el autor la borra
```

### 21.2 Denuncia (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> ABIERTA
  ABIERTA --> PROCEDENTE : la plataforma oculta
  ABIERTA --> DESCARTADA : la plataforma no ve infracción
  PROCEDENTE --> [*]
  DESCARTADA --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(p, "Persona", "Sigue y publica")
  Person(plat, "Plataforma", "Modera")
  System(wapsell, "Wapsell", "Red y tiendas")
  Rel(p, wapsell, "App, área Comunidad")
  Rel(plat, wapsell, "Consola")
```

```mermaid
C4Container
  Person(p, "Persona")
  Container(remix, "wapsell-remix", "Remix", "App y consola")
  Container(api, "api", "NestJS", "social")
  ContainerDb(pg, "PostgreSQL", "RLS por persona")
  Container(disk, "Disco de fotos", "Archivos locales", "Mismo esquema que las fotos de producto")
  Rel(p, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
  Rel(api, disk, "Escribe y sirve fotos")
```

```mermaid
C4Component
  Container_Boundary(api, "social") {
    Component(ctrl, "SocialController", "NestJS", "Persona")
    Component(svc, "SocialService", "NestJS", "Reglas")
    Component(feed, "FeedReader", "Cliente de sistema", "Feed y contadores públicos")
    Component(photos, "PostPhotos", "NestJS", "Reusa el pipeline de fotos")
    Component(mod, "ModerationController", "NestJS", "Plataforma")
  }
  Rel(ctrl, svc, "usa")
  Rel(ctrl, feed, "lee")
  Rel(svc, photos, "sube")
  Rel(mod, svc, "oculta")
```

## 23. Arquitectura backend

```
apps/api/src/social/                    (PROPUESTO)
  social.module.ts
  social.controller.ts                  # /red/social/*
  moderation.controller.ts              # /platform/red/social/* (PlatformAdminGuard)
  social.service.ts                     # forPerson()
  feed.reader.ts                        # entra en system-client-allowlist (R-RED-010)
  post-photos.service.ts                # adapta el pipeline de product-photos
  social-event-log.ts
```

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Descripción |
|---|---|---|
| `POST/DELETE /red/social/seguir/@/:alias` y `/comercio/:slug` | Persona | Seguir y dejar de seguir |
| `GET /red/social/feed?cursor` | Persona | Cronológico, de seguidos |
| `POST /red/social/publicaciones` (multipart) | Persona con perfil público | Fotos, texto, etiquetas |
| `GET /red/social/@/:alias/publicaciones` | Público | Del perfil; 404 si el perfil es privado |
| `POST /red/social/publicaciones/:id/{ocultar,mostrar,borrar}` | Autor | Estados |
| `POST/DELETE /red/social/publicaciones/:id/fueguito` | Persona | Alterna |
| `POST /red/social/publicaciones/:id/comentarios`, `DELETE .../comentarios/:cid` | Persona; autor de la publicación | Comentarios |
| `POST /red/social/denuncias` | Persona | `{ objetoTipo, objetoId, motivo, detalle? }` |
| `GET /platform/red/social/denuncias`, `POST .../:id/{procedente,descartar}` | Plataforma | Moderación |

Todo PROPUESTO.

## 25. Eventos de dominio e integración

| Evento | Payload | Consumidores |
|---|---|---|
| `social.PostPublished` / `PostRemoved` | postId, autor, etiquetas (businessId, productoId) | Explorer, Reputación, Impulsa, PI (en el catálogo de SSD-RED-000) |
| `social.Followed` / `Unfollowed` | seguidor, seguido | Explorer, Impulsa |
| `social.CommentAdded`, `social.FireAdded` | postId | Avisos, PI |
| `social.ReportOpened` / `ReportResolved` | reportId, resultado | PI |

`owner_user_id` = autor; sin texto de publicaciones ni comentarios en el payload (R-RED-019).

## 26. Arquitectura frontend

| Superficie | Ubicación | Estado |
|---|---|---|
| App | Mi cuenta → Red → **Comunidad** (feed, publicar, perfil); sin pestaña en la barra (D-RED-01 A) | PROPUESTO |
| Perfil público `/@alias` | Suma la grilla de publicaciones al perfil EXISTENTE | PROPUESTO |
| Panel | Ítem Red, tab **Publicaciones**, si D-SOC-02 A | PROPUESTO |
| Consola | Tab de denuncias en la sección Red (RED-V03) | PROPUESTO |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  A[App: Mi cuenta, Red] --> V1[SOC-V01 Feed]
  V1 --> V2[SOC-V02 Publicación]
  V1 --> V3[SOC-V03 Nueva publicación]
  P[Perfil público] --> V4[SOC-V04 Grilla del perfil]
  V4 --> V2
  K[Consola: Red] --> V5[SOC-V05 Denuncias]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[SOC-V03 Elegir fotos] --> B[Etiquetar productos]
  B --> C[Escribir texto]
  C --> D{¿Perfil público?}
  D -- No --> E[Publicar el perfil]
  D -- Sí --> F[Publicar]
  E --> F
  F --> G[SOC-V02 Publicación]
```

### 27.3 User journey

```mermaid
journey
  title Creadora que muestra un producto
  section Publicar
    Saca la foto en la tienda: 4: Creadora
    Etiqueta el producto: 4: Creadora
    Publica: 5: Creadora
  section Comunidad
    Sus seguidores lo ven en el feed: 5: Seguidor
    Tocan la etiqueta y van a la tienda: 4: Seguidor
    Dejan fueguitos y comentarios: 5: Seguidor
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[SOC-V01 Feed] -->|Tocar foto| W2[SOC-V02 Publicación con comentarios]
  W2 -->|Tocar etiqueta| W3[Producto en la tienda EXISTENTE]
  W2 -->|Denunciar| W4[Hoja de motivos]
  W1 -->|Más| W5[SOC-V03 Nueva publicación]
  W6[SOC-V05 Denuncias] -->|Procedente| W7[Motivo y aviso al autor]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinSeguidos : no sigue a nadie
  Cargando --> FeedVacio : seguidos sin publicaciones
  Cargando --> ConPublicaciones
  Cargando --> Error
  SinSeguidos --> Cargando : sigue a alguien sugerido
  Error --> Cargando : reintentar
```

### SOC-V01 — Feed (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.comunidad` |
| Contenido | Tarjetas: alias, fotos, texto, etiquetas, fueguitos, comentarios |
| Estados | Sin seguidos (sugerencias de creadores y tiendas que ya compró), vacío, con datos, error |

### SOC-V02 — Publicación (PROPUESTO, App y público)

| Campo | Valor |
|---|---|
| Ruta | `_customer.red.p.$postId` (pública si el autor es público) |
| Contenido | Fotos con etiquetas, texto, comentarios, fueguito, denunciar, compartir |

### SOC-V03 — Nueva publicación (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Pasos | Fotos (1 a 4) → etiquetas (buscador de productos publicados) → texto → publicar |
| Validaciones | BR-SOC-001..004 |

### SOC-V04 — Grilla del perfil (PROPUESTO)

| Campo | Valor |
|---|---|
| Ubicación | Perfil público `/@alias` (EXISTENTE) |
| Contenido | Grilla de publicaciones, contadores de seguidores y seguidos, botón Seguir |

### SOC-V05 — Denuncias (PROPUESTO, consola)

| Campo | Valor |
|---|---|
| Ruta | `_platform.$lang.platform-admin.red-social` |
| Contenido | Lista por cantidad de denuncias, detalle, Procedente con motivo, Descartar |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
`social-event-log.ts` con los eventos de §25.

### 28.B Contrato canónico
Caso = publicación; actividades = publicada, comentada, denunciada, ocultada.

### 28.C Análisis
Tiempo de la denuncia a la resolución; publicaciones con etiquetas que llevan a la tienda.

### 28.D Data Mining
Agregados por rubro y día; sin perfiles de interés por persona.

### 28.E Process Mining
Variantes de moderación: descartada, procedente, revertida.

### 28.F Visualización
Bandera `--social-log` en `process-check.cli.ts`.

### 28.G Gobierno de datos
Fotos sin EXIF; publicaciones borradas se eliminan del disco a los 30 días.

## 29. Seguridad y aislamiento multi-tenant

- Tablas P con RLS por persona; lecturas públicas solo por el lector de la lista permitida.
- Nada de un perfil privado sale por el lector público.
- Moderación detrás de `PlatformAdminGuard` (EXISTENTE).
- Test: otra persona no puede borrar ni editar; perfil privado no aparece; `shadow` y `enforce`.

## 30. Integridad transaccional y concurrencia

- `@@unique([postId, userId])` en `Fire`; `@@unique([seguidorUserId, seguidoUserId])` y `([seguidorUserId, seguidoBusinessId])` en `Follow`.
- Subir fotos: primero el archivo, después la fila; si la fila falla, se borra el archivo (patrón de `product-photos.service.ts`).
- Contadores calculados al leer o cacheados con recálculo periódico; nunca sumados en caliente sin base.

## 31. Auditoría y trazabilidad

- Persona: `PersonAuditLog` para publicar, borrar y denunciar (R-RED-023).
- Plataforma: acciones de moderación con motivo.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Publicaciones por día, denuncias abiertas | Producto y moderación |
| Disco usado por fotos sociales | Capacidad (NFR-RED-04) |
| Latencia del feed | NFR |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-SOC-01 | Feed | p95 < 400 ms, página de 20 |
| NFR-SOC-02 | Fotos | Hasta 5 MB, comprimidas al guardar |
| NFR-SOC-03 | Disco | Alarma al 70 % del espacio |
| NFR-SOC-04 | Moderación | Denuncia revisada en 48 h hábiles |

## 34. Testing y estrategia QA

- Unitarios de reglas BR-SOC-001..011.
- Integración: publicar con etiquetas; despublicar el producto oculta la etiqueta; ocultar el perfil oculta todo.
- Aislamiento por persona y lector público.
- Subida de fotos: tipo, tamaño, sin EXIF.

## 35. Criterios UAT

- [ ] Una persona sigue a una creadora y ve su publicación en el feed.
- [ ] Tocar una etiqueta abre el producto en la tienda.
- [ ] Un perfil privado no puede publicar.
- [ ] Una denuncia procedente oculta la publicación y avisa al autor.

## 36. Migración y compatibilidad

- Migración aditiva con 7 tablas y RLS.
- Carpeta de fotos nueva junto a la de productos.
- La barra de la App no cambia.
- Rollback: apagar rutas, borrar tablas y carpeta.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Contenido indebido | Denuncia, revisión y límites diarios |
| Disco del servidor compartido | NFR-SOC-03, solo fotos, compresión |
| Choque con el rechazo de Comunidad | Área separada, sin pestaña (D-RED-01 A) |
| Menores | 18 años para publicar (D-SOC-01) |

### 37.2 Decisiones

Heredadas y aprobadas: D-RED-01 A, 04, 05, **07 A** (solo fotos), 08, **11 A**.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-SOC-01 | ¿Desde qué edad se publica y comenta? | A) 18 años, como creadores y candidatos · B) 13 años | **A — APROBADA 2026-12-28** (no hay protecciones para menores) |
| D-SOC-02 | ¿Los comercios publican? | A) Sí, desde el panel con `SOCIAL_PUBLISH` · B) Solo personas | **A — APROBADA 2026-12-28** (el plan prevé seguir comercios) |
| D-SOC-03 | ¿Orden del feed? | A) Cronológico de seguidos · B) Algorítmico | **A — APROBADA 2026-12-28** |
| D-SOC-04 | ¿Qué se etiqueta? | A) Productos publicados de cualquier tienda; sin atribución salvo código del creador · B) Solo productos de tiendas con acuerdo | **A — APROBADA 2026-12-28** |
| D-SOC-05 | ¿Dónde se guardan las fotos? | A) Mismo disco y pipeline que las fotos de producto, con límites · B) Esperar almacenamiento externo | **A — APROBADA 2026-12-28** con NFR-SOC-03 |
| D-SOC-06 | ¿Comentarios en el MVP? | A) Sí, con borrado por el autor de la publicación · B) No | **A — APROBADA 2026-12-28** |
| D-SOC-07 | ¿Listas de seguidores públicas? | A) Solo contadores · B) Listas completas | **A — APROBADA 2026-12-28** |
| D-SOC-08 | ¿Ocultar automático por denuncias? | A) Oculta solo a la 3.ª denuncia de personas distintas, hasta la revisión · B) Solo manual | **B — APROBADA 2026-12-28**: A se puede usar para tapar a alguien |
| D-SOC-09 | Comentarios y fueguitos son de su autor, pero el dueño de la publicación los borra: ¿cómo con RLS? | A) Tablas P del autor; el borrado del dueño va por el servicio con el cliente de sistema en la lista permitida · B) Política OR por autor o dueño de la publicación | **B — APROBADA 2026-12-28**: se ve en la base y no depende de la lista |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-SOC-01 | BR-SOC-010 | P-SOC-01 | SOC-V01, V04 | Seguir |
| O-SOC-02 | BR-SOC-002..004 | P-SOC-02 | SOC-V02, V03 | Etiquetas |
| O-SOC-03 | — | — | SOC-V01 | Feed |
| O-SOC-04 | BR-SOC-008, 009 | P-SOC-04 | SOC-V05 | Moderación |
| O-SOC-05 | BR-SOC-001, 006 | — | Todas | Perfil privado |

## 39. Diagramas de secuencia

### 39.1 Publicar

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant UI as App
  participant API as social
  participant FS as Disco
  participant DB as Postgres
  P->>UI: Publicar con 2 fotos y una etiqueta
  UI->>API: POST publicaciones
  API->>DB: verifica perfil público y edad
  API->>FS: guarda fotos sin EXIF
  API->>DB: Post, PostPhoto y PostTag
  API->>DB: PersonAuditLog
  API-->>UI: publicación
```

### 39.2 Denunciar y moderar

```mermaid
sequenceDiagram
  autonumber
  actor A as Persona
  participant API as social
  participant DB as Postgres
  actor M as Plataforma
  A->>API: POST denuncias
  API->>DB: Report ABIERTA, única por persona y objeto
  M->>API: POST procedente con motivo
  API->>DB: Post OCULTA_POR_PLATAFORMA y Report PROCEDENTE
  API-->>A: aviso al autor
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`SOC-publicar.bpmn`](SSD-SOC-001-bpmn/SOC-publicar.bpmn) | Publicar con productos etiquetados | TO-BE |
| [`SOC-denuncia-y-moderacion.bpmn`](SSD-SOC-001-bpmn/SOC-denuncia-y-moderacion.bpmn) | Denuncia y revisión de plataforma | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
