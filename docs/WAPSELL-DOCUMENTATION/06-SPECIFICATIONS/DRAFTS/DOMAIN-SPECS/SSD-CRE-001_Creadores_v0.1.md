# SSD-CRE-001 — Creadores: perfil profesional, servicios, portfolio y descubrimiento (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-CRE-01..07 **APROBADAS por el Owner 2026-12-17** (opción recomendada) |
| Fecha | 2026-12-17 |
| Módulo | N2 `creators` (nuevo) |
| Depende de | SSD-PRF-001 (perfil + capacidad CREADOR), SSD-ATR-001 (códigos) |
| Bloquea | SSD-COL-001 (campañas) |
| Decisiones que aplica | D-RED-02 (sin dinero), D-RED-07 (solo fotos), D-RED-08 (18+), D-RED-12 (reputación separada), D-RED-13b (ítem «Red»), D-PRF-* |

---

## 1. Resumen

Convierte el perfil de una persona con la capacidad **CREADOR** en una **vidriera profesional**. Incluye:

- redes sociales y audiencia declarada;
- rubros;
- **servicios con tarifa**: «Reel de 30 s, $ 40.000»;
- un **portfolio** con fotos y links a trabajos.

Los comercios **encuentran** creadores por rubro y zona, les **proponen un código** (SSD-ATR-001) y los **contactan**.

Analogía: es la carpeta de presentación de un fotógrafo, con su lista de precios. El comercio la hojea, elige y lo llama. El contrato (campaña) y la cobranza van en otros SSD.

## 2. Alcance

**Incluye:**
- perfil de creador: redes, rubros y audiencia declarada;
- servicios y tarifas, en ARS e informativas;
- portfolio, con fotos y links;
- descubrimiento con filtros, en el panel del comercio y en la Red pública;
- contactar (D-CRE-03);
- proponer un código (reutiliza ATR);
- métricas propias del creador (resultados de ATR);
- moderación.

**Excluye:**
- campañas, acuerdos y entregables (COL-001);
- pagos y honorarios (STL-001, D-RED-02);
- verificación de audiencia con las APIs de Instagram o TikTok (D-CRE-05);
- video (D-RED-07);
- reputación (REP-001);
- publicaciones sociales (SOC-001).

## 3. Actores

| Actor | Puede |
|---|---|
| Creador (persona con CREADOR activa, 18+, perfil unido) | Editar su vidriera, servicios y portfolio; publicarla u ocultarla; recibir contactos y propuestas de código |
| Comercio (OWNER, ADMIN) | Buscar creadores, ver su vidriera, contactar, proponer un código, guardar favoritos |
| Comercio (VENDEDOR) | Ver creadores (solo lectura) |
| Cualquiera | Ver la vidriera pública de un creador publicado |
| Plataforma | Moderar (ocultar servicios o fotos, suspender la capacidad) |

## 4. AS-IS (verificado)

| Hecho | Evidencia |
|---|---|
| No existe nada de creadores | búsqueda en el schema y en `src/` |
| Mensajería: participantes = personal (`Membership`, `userId`) o cliente del negocio (`Cliente`, `customerId`). **No hay participante «persona externa»** | `model ConversationParticipant` |
| Asociaciones de conversación: CUSTOMER, ORDER, SALE, PRODUCT, PURCHASE | `enum MessagingAssociationType` |
| Fotos: subida, versiones y almacenamiento propio (producto, perfil, adjuntos) | `ProductoFoto`, `profile-photo/`, `Attachment` |
| Zonas con Georef y mapa existentes | Marketplace PWA / mapa (`_customer.mapa.tsx`, `_customer.zona.tsx`) |
| Rubros: existen familias y subfamilias del catálogo **por negocio**; no hay una taxonomía de rubros de plataforma | `Familia`, `CatalogoBase` |
| Explorer: búsqueda, favoritos y «para vos» de tiendas y productos | `src/explorer/` |

## 5. Modelo de datos (PROPUESTO)

```mermaid
erDiagram
  User ||--o| CreatorProfile : "capacidad CREADOR"
  CreatorProfile ||--o{ CreatorSocialLink : "redes"
  CreatorProfile ||--o{ CreatorService : "servicios"
  CreatorProfile ||--o{ CreatorPortfolioItem : "portfolio"
  CreatorProfile }o--o{ Rubro : "nichos (máx. 3)"
  Empresa ||--o{ CreatorBookmark : "favoritos del comercio"
  CreatorProfile {
    string userId PK "FK User (= NetworkProfile.userId)"
    string titular "0-80, ej. «Gastronomía en Rosario»"
    string presentacion "0-1000"
    string estado "BORRADOR|PUBLICADO|OCULTO|SUSPENDIDO"
    boolean aceptaPropuestas "default true"
    datetime publicadoAt
    datetime updatedAt
  }
  CreatorSocialLink {
    string id PK
    string userId FK
    string red "INSTAGRAM|TIKTOK|YOUTUBE|FACEBOOK|X|OTRA"
    string url "https, dominio de la red"
    int seguidoresDeclarados "0-1e9, declarado"
    datetime declaradoAt
  }
  CreatorService {
    string id PK
    string userId FK
    string titulo "3-80"
    string descripcion "0-500"
    string formato "POST|REEL|HISTORIA|VIDEO_LARGO|EVENTO|RESENA|OTRO"
    decimal precioDesde "18,2, ARS, >0, nullable = a convenir"
    string moneda "ARS (CHECK)"
    int plazoDias "1-90, nullable"
    boolean activo
    int orden
  }
  CreatorPortfolioItem {
    string id PK
    string userId FK
    string tipo "FOTO|LINK"
    string fotoKey "si FOTO"
    string url "si LINK"
    string titulo "0-80"
    string marcaMencionada "0-80, opcional"
    int orden
  }
  Rubro {
    string id PK
    string nombre UK "taxonomía de plataforma (D-CRE-02)"
  }
  CreatorBookmark {
    string businessId PK
    string creadorUserId PK
    datetime createdAt
  }
```

| Tabla | Dueño | Notas |
|---|---|---|
| `CreatorProfile`, `CreatorSocialLink`, `CreatorService`, `CreatorPortfolioItem`, `CreatorRubro` | **P**: persona (RLS `app.user_id`) | Lectura pública por un puerto que solo entrega lo publicado (R-RED-009) |
| `Rubro` | Plataforma (catálogo global, sin RLS, solo lectura para la app) | Lo administra la consola |
| `CreatorBookmark` | **N**: negocio (RLS `app.business_id`) | Único `(businessId, creadorUserId)` |

Límites (CHECK + servicio): hasta 6 redes, 3 rubros, 12 servicios activos y 24 ítems de portfolio.

## 6. Reglas de negocio

| ID | Regla |
|---|---|
| BR-CRE-001 | Solo una persona con **CREADOR ACTIVA** (SSD-PRF-001, 18+) tiene vidriera. Si pausa o le suspenden la capacidad → la vidriera queda **OCULTA** automáticamente |
| BR-CRE-002 | La vidriera se publica solo si el **perfil de la Red está publicado** y la vidriera tiene al menos: titular, 1 rubro, 1 red y 1 servicio |
| BR-CRE-003 | Los seguidores son **declarados** por el creador y se muestran como «declarados», con la fecha. Wapsell no los certifica (D-CRE-05) |
| BR-CRE-004 | Las tarifas son **informativas** («desde $ X» o «a convenir»), en ARS. No generan cobro ni compromiso; el precio real se acuerda en la campaña (COL-001) |
| BR-CRE-005 | Portfolio: **solo fotos** (jpg, png o webp, ≤ 5 MB, con el mismo pipeline de fotos existente) **o links** https. Video, solo como link a una red (D-RED-07) |
| BR-CRE-006 | Links de redes y portfolio: solo `https://` y, para las redes, solo dominios conocidos (lista en código). Sin acortadores (D-CRE-06) |
| BR-CRE-007 | `marcaMencionada` es texto libre: el creador declara con qué marcas trabajó. No implica aval de esa marca |
| BR-CRE-008 | `aceptaPropuestas = false` → la vidriera se ve, pero los botones «Contactar» y «Proponer código» quedan deshabilitados, con el aviso «No está tomando propuestas» |
| BR-CRE-009 | Un comercio **no puede** contactar ni proponer a un creador que lo bloqueó (D-CRE-07) |
| BR-CRE-010 | El descubrimiento solo muestra vidrieras **PUBLICADAS** de personas con perfil público, capacidad activa y no suspendidas |
| BR-CRE-011 | Orden por defecto del descubrimiento: coincidencia de rubro, luego zona y luego la vidriera actualizada más recientemente. **Sin** «ranking de calidad» hasta REP-001; nada de puntajes de personas |
| BR-CRE-012 | Los favoritos (`CreatorBookmark`) son privados del comercio; el creador no sabe quién lo guardó |

### 6.1 Estados de la vidriera

```mermaid
stateDiagram-v2
  [*] --> Borrador: activa CREADOR
  Borrador --> Publicado: publica (BR-CRE-002)
  Publicado --> Oculto: creador oculta / capacidad pausada
  Oculto --> Publicado: creador publica
  Publicado --> Suspendido: plataforma
  Oculto --> Suspendido: plataforma
  Suspendido --> Oculto: plataforma reactiva
```

| Transición | Evento | AuditLog |
|---|---|---|
| → Publicado | `creators.ShowcasePublished` | `CREADOR_VIDRIERA_PUBLICADA` |
| → Oculto | `creators.ShowcaseHidden` | `CREADOR_VIDRIERA_OCULTA` |
| → Suspendido | `creators.ShowcaseSuspended` | `CREADOR_VIDRIERA_SUSPENDIDA` |
| Contacto iniciado | `creators.CreatorContacted` | `CREADOR_CONTACTADO` |

## 7. Contactar al creador (D-CRE-03)

La mensajería no admite hoy a una persona que no sea personal ni cliente (§4). Opciones:

| Opción | Cómo | Impacto |
|---|---|---|
| **A (recomendada)** | Participante nuevo `externalUserId` (persona) en `ConversationParticipant`, con la asociación nueva `CREATOR` | Migración en mensajería (columna + CHECK de que haya exactamente un tipo + RLS). El creador ve sus conversaciones con comercios en la App |
| B | Crear un `Cliente` del negocio para el creador | Mezcla clientes con proveedores de servicios, ensucia reportes y la cuenta corriente |
| C | Sin chat: «Contactar» muestra las redes del creador | Sin trazabilidad; el comercio sale de Wapsell |

Con A:
- el chat se abre desde la vidriera («Contactar»);
- la primera vez crea la conversación DIRECT, asociada `CREATOR` = creadorUserId;
- **una conversación por par comercio y creador**;
- adjuntos, avisos y tiempo real se reutilizan tal cual.

## 8. APIs y contratos (PROPUESTO)

### 8.1 Creador (persona)

| Método y ruta | Descripción | Errores |
|---|---|---|
| `GET /red/creador/vidriera` | Vidriera propia completa | 409 `IDENTIDAD_SIN_UNIR`, 403 `CAPACIDAD_INACTIVA` |
| `PUT /red/creador/vidriera` | `{ titular, presentacion, rubroIds[≤3], aceptaPropuestas }` | 400 por validación |
| `PUT /red/creador/redes` | Lista completa `[{ red, url, seguidoresDeclarados }]` (≤ 6) | 400 `URL_NO_PERMITIDA` |
| `POST/PUT/DELETE /red/creador/servicios[/:id]` | CRUD de servicios | 409 `LIMITE_SERVICIOS` |
| `POST /red/creador/portfolio` (multipart o link) · `DELETE /:id` · `PUT /orden` | Portfolio | 413, 415, 409 `LIMITE_PORTFOLIO` |
| `POST /red/creador/vidriera/{publicar,ocultar}` | Estado | 409 `VIDRIERA_INCOMPLETA` (con lo que falta), 409 `PERFIL_NO_PUBLICO` |
| `POST /red/creador/bloqueos/:businessId` · `DELETE` | Bloquear o desbloquear un comercio | — |

### 8.2 Comercio (panel)

| Método y ruta | Permiso | Descripción |
|---|---|---|
| `GET /red/creadores?rubro&provincia&localidad&red&q&page` | `CREATORS_VIEW` (OWNER, ADMIN, VENDEDOR) | Descubrimiento. Devuelve alias, nombre, foto, titular, rubros, zona, redes con seguidores declarados, rango de precios y si tiene código con este comercio |
| `GET /red/creadores/:alias` | `CREATORS_VIEW` | Vidriera completa pública + datos propios del comercio (favorito, código, conversación) |
| `POST/DELETE /red/creadores/:alias/favorito` | `CREATORS_MANAGE` (OWNER, ADMIN) | Favoritos |
| `POST /red/creadores/:alias/contactar` | `CREATORS_MANAGE` | Abre o reutiliza la conversación → `{ conversationId }`. 409 `NO_ACEPTA_PROPUESTAS`, 404 (incluye bloqueado: no se revela el bloqueo) |

Proponer un código reutiliza `POST /red/atribucion/codigos` (SSD-ATR-001).

### 8.3 Público

| Método y ruta | Descripción |
|---|---|
| `GET /red/@/:alias` | El perfil (PRF-001) suma un bloque `creador` si la vidriera está publicada: titular, rubros, redes, servicios activos y portfolio |

Paginación: 20 por página. Búsqueda `q` sobre alias, nombre y titular (con el mismo normalizador que Explorer, `explorer-search.ts`).

## 9. Frontend

### 9.1 Panel del negocio: ítem **«Red»** → tab **Creadores** (cumple el skill `panel-layout`)

| ID | Vista | Estructura |
|---|---|---|
| CRE-V01 | **Creadores** (principal) | Encabezado «RED · Creadores», con la descripción «Encontrá creadores para que recomienden tu negocio». **KPIs (4)**: creadores con código activo, propuestas pendientes de aceptar, favoritos y ventas atribuidas del mes (de ATR). **Filtros**: búsqueda, rubro, provincia y localidad, red. **Listado (7 col)**: tarjetas o filas con foto, @alias, titular, rubros, zona, redes con seguidores declarados y «desde $». **Detalle (5 col)**: vidriera del seleccionado, con servicios, portfolio en miniaturas y las acciones **Contactar**, **Proponer código** (drawer ATR-V02 precargado) y ☆ Favorito |
| CRE-V02 | **Favoritos** (tab interna o filtro) | La misma estructura, filtrada por favoritos |

Tabs del ítem «Red» (D-RED-13b): **Creadores · Campañas** (COL) **· Atribución** (ATR) **· Vacantes** (JOB). Solo se muestran las que ya existen.

Estados:
- vacío del descubrimiento: «No encontramos creadores con esos filtros. Probá con otra zona o rubro»;
- sin conexión: el error estándar;
- creador que no acepta propuestas: botones deshabilitados con tooltip.

### 9.2 App de la persona: modo creador

| ID | Vista | Contenido |
|---|---|---|
| CRE-V03 | **Mi vidriera** | Vista previa y estado (Borrador, Publicada, Oculta); checklist de lo que falta para publicar; botones Publicar u Ocultar; interruptor «Tomo propuestas» |
| CRE-V04 | **Editar vidriera** | Titular, presentación, rubros (chips, máximo 3), redes (red, URL y seguidores, con «declarado por vos») |
| CRE-V05 | **Servicios** | Lista ordenable; alta y edición: título, formato, descripción, «desde $» o «a convenir», plazo |
| CRE-V06 | **Portfolio** | Grilla; agregar foto (pipeline existente) o link; ordenar; borrar |
| CRE-V07 | **Comercios** | Conversaciones con comercios (si D-CRE-03 = A), códigos (ATR-V04) y bloqueados |

### 9.3 Red pública

`/@alias` (PRF-V05) muestra la sección «Creador»: redes, servicios con «desde $» y portfolio. El botón «Soy un comercio, quiero contactarlo» lleva al panel, o al alta de negocio si no tiene uno.

### 9.4 Flujo «encontrar y contactar»

Panel → Red → Creadores → filtro de rubro «Gastronomía» y zona «Rosario» → `GET /red/creadores` → seleccionar → detalle → «Contactar» → `POST …/contactar` → se abre el chat con `conversationId` → evento `CreatorContacted` → en paralelo, «Proponer código» → ATR → el creador acepta → el código queda ACTIVO.

Accesibilidad: tarjetas como `<article>` con encabezado; filtros con `<label>`; miniaturas con `alt` (el título del ítem); botones deshabilitados con `aria-disabled` y una explicación visible.

## 10. Seguridad y moderación

- RLS de persona en las tablas P; puerto público solo con lo PUBLICADO (R-RED-009).
- Un comercio nunca ve: email, teléfono, fecha de nacimiento, bloqueos (le aparece como 404), ni qué otros comercios trabajan con el creador.
- Moderación (D-RED-11): denuncia desde la vidriera («Denunciar»), revisión en la consola y suspensión con motivo.
- Links: lista blanca de dominios y `rel="noopener noreferrer nofollow"` al mostrarlos.
- Fotos: el mismo pipeline y los mismos límites que las fotos de producto; sin metadatos EXIF de ubicación (verificar que el pipeline los quite; si no, agregarlo).
- Límite de uso: contactar, 20 por día por comercio (D-CRE-04).

## 11. Process Intelligence

Caso = par (comercio, creador). Actividades: CreatorDiscovered (búsqueda con resultado, agregada), ShowcaseViewed, CreatorBookmarked, CreatorContacted, CodeProposed, CodeAccepted y, cuando haya campaña, CampaignProposed.

Análisis:
- embudo de descubrir → contactar → código → primera venta atribuida;
- tiempos entre etapas;
- rubros y zonas con más demanda que oferta.

**Sin** ranking de creadores.

## 12. KPIs

- Creadores con vidriera publicada.
- Comercios que contactaron al menos a un creador.
- Conversión de contacto a código aceptado.
- Tiempo hasta la primera venta atribuida.

## 13. Requisitos no funcionales

- Descubrimiento p95 < 400 ms con 10.000 vidrieras: índices por rubro y zona, y paginación.
- Vidriera pública cacheable 60 s.
- Las fotos del portfolio pasan por el mismo almacenamiento actual. Volumen máximo: 24 × 5 MB por creador; se mide en la página Rendimiento antes de abrir al público.

## 14. Migración y entrega

1. **PR A**: tablas P y N + `Rubro` (con la carga inicial que se decida en D-CRE-02) + RLS + puerto público.
2. **PR B**: endpoints del creador + App (CRE-V03 a V06).
3. **PR C**: descubrimiento + panel (ítem «Red», tab Creadores) + favoritos.
4. **PR D**: contacto (D-CRE-03 A: migración de mensajería) + CRE-V07.

Todo es aditivo y sin backfill.

## 15. Testing

| Nivel | Casos |
|---|---|
| Unit | Lista blanca de URLs; límites; checklist de publicación; orden del descubrimiento |
| Integración (ambos modos) | RLS persona (A no edita la vidriera de B); el descubrimiento no muestra borradores, ocultas, suspendidas ni perfiles privados; capacidad pausada → oculta; bloqueado → 404; `aceptaPropuestas=false` → 409; conversación única por par; los favoritos no se ven entre comercios |
| Frontend (vitest) | CRE-V01 a V07: estados, filtros y botones deshabilitados |
| E2E | Un creador publica; un comercio lo encuentra, lo contacta, le propone un código, el creador acepta y la tab Atribución lo muestra |

## 16. UAT

- [ ] Un creador arma su vidriera en menos de 10 minutos y la publica.
- [ ] Un comercio de Rosario encuentra creadores gastronómicos de Rosario y los contacta.
- [ ] El creador recibe el mensaje en la App y responde.
- [ ] Un creador que oculta su vidriera desaparece del descubrimiento al instante.

## 17. Decisiones (APROBADAS 2026-12-17, opción recomendada)

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-CRE-01 | ¿Las tarifas son públicas? | A) Sí, «desde $» o «a convenir» · B) Solo para comercios logueados · C) Sin tarifas | **A** |
| D-CRE-02 | Taxonomía de rubros | A) Lista corta de plataforma (≈15: gastronomía, moda, belleza, hogar, tecnología, mascotas, deportes, infantil, salud, autos, viajes, arte, educación, humor, local/barrio), administrable · B) Rubros libres · C) Reutilizar las familias del catálogo | **A** |
| D-CRE-03 | ¿Cómo se contacta a un creador? | A) Chat de Wapsell con un participante «persona externa» (migración de mensajería) · B) Crear un Cliente · C) Solo sus redes | **A** |
| D-CRE-04 | Límite de contactos nuevos por comercio | A) 20 por día · B) Sin límite · C) 5 por día | **A** |
| D-CRE-05 | ¿Se verifican los seguidores? | A) No: declarados y rotulados como tales · B) Conectar con las APIs de las redes · C) Revisión manual | **A** (B a futuro) |
| D-CRE-06 | ¿Qué links se aceptan? | A) https de una lista de dominios (redes conocidas + cualquier https en el portfolio), sin acortadores · B) Cualquier link · C) Solo redes | **A** |
| D-CRE-07 | ¿El creador puede bloquear comercios? | A) Sí, y el comercio no se entera (ve 404) · B) No | **A** |

## 18. Trazabilidad

| Regla | Origen | Test |
|---|---|---|
| BR-CRE-001 | D-RED-08, SSD-PRF-001 BR-PRF-004/010 | Capacidad pausada → oculta |
| BR-CRE-004 | D-RED-02 | No hay endpoint de cobro |
| BR-CRE-005 | D-RED-07 | Video → 415 |
| BR-CRE-010/011 | R-RED-005/009, D-CASH-20 | El descubrimiento filtra estados; sin puntaje |
| §7 | D-CRE-03 | Conversación única por par |
