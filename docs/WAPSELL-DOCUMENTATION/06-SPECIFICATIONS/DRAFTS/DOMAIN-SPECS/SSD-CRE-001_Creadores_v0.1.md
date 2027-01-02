# SSD-CRE-001 — Creadores: vidriera profesional, servicios, portfolio, descubrimiento y contacto

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CRE-001 (el archivo conserva el nombre `_v0.1`, como los demás SSD) |
| Versión | 0.4 (decisiones aprobadas) — sucede a 0.3 |
| Estado | **DRAFT**. D-CRE-01..07 **APROBADAS** por el Owner (2026-12-17, opción recomendada; D-CRE-05 pasa a B para Instagram el 2026-12-23). D-CRE-08..13 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); implementada D-CRE-08 (fotos del portfolio), las demás todavía no |
| Fecha | 2026-12-23 |
| Módulo | N2 `creators` (código en `apps/api/src/network-profiles/` y `apps/api/src/messaging/creator-chat.*`) |
| Se usa en | **Panel del negocio** (Red › Creadores), **App Cliente** (Mi vidriera, Mis chats con negocios) y **Red pública** (`/@alias`). La consola de plataforma todavía no tiene pantallas de este módulo |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos de formato: SSD-CASH-001, SSD-PRF-001 y SSD-COL-001 |
| Depende de | SSD-PRF-001 (perfil + capacidad CREADOR), SSD-IAM-002 (persona única), SSD-ATR-001 (códigos; no implementado) |
| Bloquea | SSD-COL-001 (campañas) |
| Decisiones heredadas | D-RED-02 (sin dinero), D-RED-07 (solo fotos), D-RED-08 (18+), D-RED-11 (moderación de plataforma), D-RED-12 (reputación separada), D-RED-13b (ítem «Red»), D-RED-14 (outbox de D2 extendido), D-PRF-07 (`PersonAuditLog`), D-CASH-20 (alertas sobre procesos, nunca sobre personas) |
| AS-IS verificado | `origin/main` `b4c55d9` (merge de #611), 2026-12-19 |
| BPMN | [`SSD-CRE-001-bpmn/`](SSD-CRE-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-17 | SSD compacto (18 secciones). Decisiones D-CRE-01..07 aprobadas. Base de los PRs #595–#606 |
| 0.2 | 2026-12-19 | Evolución al esqueleto `ssd-modulo`: 40 secciones, AS-IS verificado después de #595–#606 (tablas, API, App, panel, chat del creador y reacciones), 9 vistas especificadas una por una, Process Intelligence, diagramas Mermaid, BPMN con DI y 6 decisiones nuevas `D-CRE-08..13`. Todo el contenido de 0.1 se conserva en la sección que le corresponde; las diferencias entre 0.1 y el código están marcadas |
| 0.3 | 2026-12-23 | «Conectar mi Instagram» (OR-B4-061): D-CRE-05 pasa a **B solo para Instagram**. Tabla `CreatorInstagram`, BR-CRE-003 y BR-CRE-019..021, §17, §24.1, §24.4 y CRE-V01, V03 y V05. Las demás redes siguen declaradas |
| 0.4 | 2026-12-28 | El Owner aprueba D-CRE con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 08 A, 09 A, 10 A, 11 A, 12 A, 13 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |
| 0.5 | 2027-01-02 | Fotos en el portfolio (D-CRE-08 A): verificado que las fotos de perfil se guardaban tal como llegaban; ahora la foto del portfolio y la de perfil que sube la persona se vuelven a dibujar sin ubicación ni datos de la cámara (`clean-photo.ts`). BR-CRE-005, §24.3, §29 y §36 |

## 2. Resumen ejecutivo

Convierte el perfil de una persona con la capacidad **CREADOR** en una **vidriera profesional**: redes sociales con audiencia declarada, rubros, **servicios con tarifa** («Reel de 30 s, desde $ 40.000») y un **portfolio** de trabajos. Los comercios **encuentran** creadores por rubro y zona, los guardan en favoritos y los **contactan** por el chat de Wapsell. Proponer un código (SSD-ATR-001) y la campaña (SSD-COL-001) quedan en otros documentos.

Analogía: es la carpeta de presentación de un fotógrafo, con su lista de precios. El comercio la hojea, elige y lo llama. El contrato (campaña) y la cobranza van en otros SSD.

Dónde está hoy (verificado en `b4c55d9`):
- **Datos:** las 8 tablas, la carga de 15 rubros y las cerraduras por persona y por negocio existen (#595, `EXISTENTE`).
- **API del creador** (vidriera, redes, servicios, portfolio por link, bloqueos) y **perfil público** con el bloque `creador` (#596, `EXISTENTE`).
- **App Cliente:** pantalla «Mi vidriera» (#597) y chat del creador con los negocios (#602, #604, #606), `EXISTENTE`.
- **Panel:** Red › Creadores y Favoritos con el marco `panel-layout` (#598, #599) y «Contactar» (#601, #605), `EXISTENTE`.
- **Lo que falta:** auditoría y eventos de proceso, moderación en la consola, los KPIs que dependen de Atribución y la integración con SSD-ATR-001. Cada hueco queda como decisión (§37.2) o como incremento `PROPUESTO` (§36).

## 3. Contexto del negocio

Wapsell es un solo producto con dos superficies. La Red suma a la App Cliente lo que una persona necesita para ser algo más que compradora. Este módulo resuelve el encuentro entre dos lados: comercios chicos que quieren que alguien recomiende su negocio y personas que hacen contenido y quieren trabajar con comercios de su zona.

El dinero no pasa por Wapsell en esta etapa (D-RED-02): las tarifas son informativas y el acuerdo económico se arregla en la campaña (COL-001) o por fuera.

## 4. Problema y objetivos

**Problema:** un comercio que quiere un creador hoy lo busca en Instagram, sin saber si trabaja con comercios, cuánto cobra ni si está en su zona. El creador no tiene dónde mostrar su oferta a comercios.

| ID | Objetivo | Medida |
|---|---|---|
| O-CRE-01 | Que un creador arme y publique su vidriera en menos de 10 minutos | Mediana desde la primera visita a CRE-V03 hasta `ShowcasePublished` |
| O-CRE-02 | Que un comercio encuentre un creador de su rubro y zona en menos de 3 búsquedas | Búsquedas por sesión hasta el primer `ShowcaseViewed` |
| O-CRE-03 | Que el contacto quede dentro de Wapsell | Conversaciones `CREATOR` abiertas / vidrieras vistas |
| O-CRE-04 | Que ningún comercio vea datos privados ni bloqueos | Pruebas p53, p54 y p56 en CI (§34) |

KPIs de producto (de v0.1): creadores con vidriera publicada; comercios que contactaron al menos a un creador; conversión de contacto a código aceptado; tiempo hasta la primera venta atribuida.

## 5. Alcance funcional y exclusiones

**Incluye:**
- vidriera del creador: titular, presentación, rubros, Instagram conectado, las demás redes con audiencia declarada y si toma propuestas;
- servicios y tarifas en ARS, informativas;
- portfolio con links y fotos (`EXISTENTE`, D-CRE-08 A);
- publicar y ocultar la vidriera;
- descubrimiento con filtros en el panel del comercio;
- favoritos del comercio;
- contactar por el chat de Wapsell (D-CRE-03) y el chat del lado del creador;
- bloquear comercios (D-CRE-07);
- vidriera dentro del perfil público `/@alias`;
- moderación (`PROPUESTO`, D-CRE-12 A, aprobada 2026-12-28).

**Excluye:**
- proponer, aceptar y medir códigos (SSD-ATR-001): el botón «Proponer código» espera a ese módulo;
- campañas, acuerdos y entregables (COL-001);
- pagos y honorarios (STL-001, D-RED-02);
- verificación de audiencia en TikTok y las demás redes (D-CRE-05); Instagram se conecta desde la v0.3;
- video subido a Wapsell (D-RED-07): solo como link;
- reputación (REP-001) y publicaciones sociales (SOC-001).

## 6. Actores, roles y permisos

| Actor | Puede | Permiso o condición | Estado |
|---|---|---|---|
| Creador (persona con CREADOR ACTIVA, 18+, perfil unido) | Editar su vidriera, servicios y portfolio; publicarla u ocultarla; bloquear comercios; chatear con los negocios que lo contactaron | Sesión de comprador unida a su `User` (`CompradorService.personOf`); `UserCapability` CREADOR `ACTIVA` | EXISTENTE |
| Creador con la capacidad pausada | Ver sus chats abiertos; no edita la vidriera (403) | `UserCapability` CREADOR `PAUSADA` | EXISTENTE |
| Comercio OWNER y ADMIN | Buscar, ver vidrieras, guardar favoritos y contactar | `CREATORS_VIEW` y `CREATORS_MANAGE` (`canonical-permissions.ts:63-64`) | EXISTENTE |
| Comercio VENDEDOR | Buscar y ver vidrieras, solo lectura | `CREATORS_VIEW` (`canonical-permissions.ts:146`) | EXISTENTE |
| Otros roles (GESTOR_DE_STOCK, REPARTIDOR) | Nada | Sin permiso | EXISTENTE |
| Cualquiera | Ver la vidriera publicada en `/@alias` | Perfil PUBLICO, vidriera PUBLICADA, capacidad ACTIVA | EXISTENTE |
| Plataforma (soporte) | Moderar: ocultar servicios o fotos, suspender la vidriera | Consola de plataforma | PROPUESTO (D-CRE-12 A, aprobada 2026-12-28) |

Nota de v0.1: el catálogo de roles describe `CREATORS_MANAGE` como «Guardar creadores en favoritos» (`role-catalog.ts:86`); en el código también habilita «Contactar» (`creator-discovery.controller.ts:79`). Corresponde ampliar la descripción en el catálogo cuando se toque ese archivo.

## 7. Contexto del dominio y DDD

Creadores es un **subdominio de soporte** de la Red. Su lenguaje es el de una vidriera: se arma, se publica, se oculta, se mira y se contacta. No tiene dinero ni stock. Se apoya en el perfil de la persona (PRF) y en el chat de cada negocio (Mensajería), sin duplicarlos.

Dos dueños de datos conviven en el módulo:
- **la persona** es dueña de la vidriera, sus redes, servicios, portfolio, rubros y bloqueos (tipo P, RLS por `app.user_id`);
- **el negocio** es dueño de sus favoritos (tipo N, RLS por `app.business_id`).

Un negocio nunca lee las tablas P: lo hace por puertos de solo lectura que entregan solo lo publicado (`CreatorDirectoryReader`, `PublicProfileReader`).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  PRF["Perfiles de la Red (PRF)<br/>perfil, alias, capacidades"]
  CRE["Creadores (CRE)<br/>vidriera, servicios, portfolio, favoritos, bloqueos"]
  MSG["Mensajería (MSG)<br/>chat del negocio"]
  IAM["Identidad (IAM-002)<br/>persona única"]
  ATR["Atribución (ATR)<br/>códigos (no implementado)"]
  COL["Colaboraciones (COL)<br/>campañas"]
  PI["Process Intelligence (PI)"]
  IAM -->|"persona unida (Customer/Supplier)"| CRE
  PRF -->|"CapabilityPort, alias público (Customer/Supplier)"| CRE
  CRE -->|"openCreatorConversation (Customer/Supplier)"| MSG
  CRE -.->|"proponer código (PROPUESTO)"| ATR
  CRE -.->|"vidriera como origen de la campaña (PROPUESTO)"| COL
  CRE -.->|"eventos de proceso (PROPUESTO)"| PI
```

| Relación | Tipo | Estado |
|---|---|---|
| PRF → CRE | Customer/Supplier: CRE lee perfil, alias y capacidad; PRF oculta la vidriera al pausar la capacidad (`hideShowcaseOnPause`, `network-profiles.service.ts:228`) | EXISTENTE |
| CRE → MSG | Customer/Supplier: CRE pide a Mensajería que abra o reutilice la conversación (`MessagingService.openCreatorConversation`) | EXISTENTE |
| CRE → ATR | Customer/Supplier | PROPUESTO (ATR no tiene tablas ni API) |
| CRE → PI | Publisher: eventos por el outbox de D2 | PROPUESTO (D-CRE-09) |

## 9. Dependencias con otros dominios

| Dominio | Qué usa CRE | Estado |
|---|---|---|
| PRF-001 | `NetworkProfile` (alias, visibilidad, zona), `UserCapability` (CREADOR) | EXISTENTE |
| IAM-002 | La sesión del comprador unida a su `User` | EXISTENTE |
| MSG-001 | `ConversationParticipant.externalUserId`, asociación `CREATOR`, índice único por par comercio–creador, reacciones, estrellas, encuestas y adjuntos de la persona de la Red (#600, #603) | EXISTENTE |
| Autorización | `CREATORS_VIEW`, `CREATORS_MANAGE` | EXISTENTE |
| ATR-001 | Proponer código, ventas atribuidas para los KPIs | PENDIENTE (módulo no implementado) |
| COL-001 | Campañas | PENDIENTE |
| PI-001 / Process Platform D2 | Outbox de eventos | PENDIENTE (D2 no implementado) |
| Fotos (pipeline de producto y perfil) | Fotos del portfolio | EXISTENTE (D-CRE-08 A) |

## 10. Glosario

| Término | Significado |
|---|---|
| Vidriera | `CreatorProfile`: la portada profesional del creador |
| Servicio | `CreatorService`: lo que ofrece, con formato, «desde $» o «a convenir» y plazo |
| Trabajo (portfolio) | `CreatorPortfolioItem`: un link o una foto de algo que hizo |
| Rubro | `Rubro`: lista corta de plataforma (15 valores, D-CRE-02 A) |
| Red (social) | `CreatorSocialLink`: Instagram, TikTok, YouTube, Facebook, X u otra |
| Seguidores declarados | Número que escribe el creador; Wapsell no lo verifica (D-CRE-05) |
| Instagram conectado | `CreatorInstagram`: la cuenta profesional que el creador conecta. Sus datos los da Instagram y nadie los escribe |
| Toma propuestas | `aceptaPropuestas`: si es falso, el comercio ve la vidriera pero no puede contactar |
| Favorito | `CreatorBookmark`: creador guardado por un negocio; el creador no se entera |
| Bloqueo | `TiendaBloqueada` (OR-B4-065; reemplaza a `CreatorBlock`): el comercio no ve la vidriera (404) ni puede escribirle al creador |
| Persona de la Red | Un `User` que participa en el chat de un negocio sin ser empleado ni cliente (`externalUserId`) |

## 11. Procesos AS-IS

Verificado en `b4c55d9`.

**P-CRE-01 Armar y publicar la vidriera (App Cliente).**
1. La persona activa la capacidad CREADOR en su perfil (PRF).
2. Entra a «Mi vidriera» (`_customer.cuenta_.red_.vidriera.tsx`). La primera lectura crea la vidriera en BORRADOR (`creators.service.ts:52`).
3. Completa datos, redes, servicios y trabajos. Cada bloque es un formulario con su `intent` (`datos`, `redes`, `servicio`, `servicio-activo`, `servicio-borrar`, `trabajo`, `trabajo-borrar`).
4. Toca «Publicar». La API exige perfil PUBLICO y ACTIVO (409 `PERFIL_NO_PUBLICO`) y el checklist completo (409 `VIDRIERA_INCOMPLETA` con `faltan`) (`creators.service.ts:324-348`, `creator-rules.ts:97`).
5. La vidriera pasa a PUBLICADA con `publicadoAt`. No se registra auditoría ni evento.

**P-CRE-02 Encontrar un creador (panel).**
1. OWNER, ADMIN o VENDEDOR abre Red › Creadores (`_business.panel.creadores.tsx`).
2. Filtra por búsqueda, rubro y red; el loader llama `GET /red/creadores` (20 por página).
3. El lector filtra vidrieras PUBLICADAS de perfiles PUBLICOS y ACTIVOS con CREADOR ACTIVA, sin bloqueo del comercio, y ordena por la vidriera actualizada más recientemente (`creator-directory.reader.ts:30-37`, `:85`).
4. Al elegir una fila se muestra el detalle con redes, servicios y trabajos.

**P-CRE-03 Contactar (panel → chat).**
1. OWNER o ADMIN toca «Contactar» (acción `contactar`).
2. `POST /red/creadores/:alias/contactar`: 404 si está oculto, bloqueado o no existe; 409 `NO_ACEPTA_PROPUESTAS`; 429 `LIMITE_CONTACTOS` después de 20 creadores nuevos en 24 h (`messaging.service.ts:65-66`, `:520`).
3. Mensajería crea o reutiliza la conversación DIRECT asociada `CREATOR` (índice único por par).
4. El panel redirige a `/panel/mensajes?c=<id>`.

**P-CRE-04 Responder desde la App.** El creador ve sus chats en «Mis chats con negocios» (`_customer.cuenta_.red_.chats.tsx`), lee, responde, adjunta, reacciona, destaca, fija, archiva y silencia. No hay tiempo real: la pantalla consulta cada pocos segundos (#604).

**P-CRE-05 Guardar en favoritos.** OWNER o ADMIN toca la estrella; se crea o borra la fila `CreatorBookmark` del negocio. La tab Favoritos reutiliza la misma pantalla con el filtro.

**P-CRE-06 Pausar la capacidad.** Al pausar CREADOR, la vidriera PUBLICADA pasa a OCULTA en la misma transacción. Reactivar no la republica.

**P-CRE-07 Bloquear un comercio.** «Bloquear» en la conversación abre `/bloquear`; se deshace ahí mismo o en «Tiendas bloqueadas» de la cuenta. Es el mismo bloqueo del comprador (OR-B4-065): lo que el comercio escribe mientras tanto no le llega nunca al creador, y el comercio no se entera.

## 12. Procesos TO-BE

| Proceso | Cambio respecto del AS-IS | Estado |
|---|---|---|
| P-CRE-01 | Cada cambio de estado deja `PersonAuditLog` y un evento de proceso por el outbox | PROPUESTO (D-CRE-09) |
| P-CRE-01 | El portfolio acepta fotos, con el pipeline existente y sin EXIF de ubicación | EXISTENTE (D-CRE-08 A) |
| P-CRE-02 | KPIs sobre el total y no sobre la página; KPIs de Atribución cuando exista | PROPUESTO (D-CRE-10 A, aprobada 2026-12-28) |
| P-CRE-03 | Contactar deja `AuditLog` del negocio (`CREADOR_CONTACTADO`) y evento `CreatorContacted` | PROPUESTO (D-CRE-09) |
| P-CRE-07 | «Bloquear» desde el chat y lista de tiendas bloqueadas en la cuenta | EXISTENTE (OR-B4-065) |
| P-CRE-08 Moderar | Denuncia desde la vidriera, cola en la consola y suspensión con motivo | PROPUESTO (D-CRE-12 A, aprobada 2026-12-28) |
| P-CRE-09 Proponer código | Desde el detalle del creador, abre el drawer ATR-V02 precargado | PROPUESTO (depende de ATR-001) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Subprocesos | Actor | BPMN |
|---|---|---|---|---|
| P-CRE-01 | Armar y publicar la vidriera | Editar datos · Editar redes · ABM de servicios · ABM de trabajos · Publicar · Ocultar | Creador | `CRE-vidriera.bpmn` |
| P-CRE-02 | Encontrar un creador | Filtrar · Ver detalle | Comercio | `CRE-encontrar-contactar.bpmn` |
| P-CRE-03 | Contactar | Validar visibilidad · Validar propuestas · Límite diario · Abrir o reutilizar chat | Comercio, sistema | `CRE-encontrar-contactar.bpmn` |
| P-CRE-04 | Responder desde la App | Leer · Enviar · Adjuntar · Reaccionar | Creador | — (Mensajería) |
| P-CRE-05 | Favoritos | Guardar · Quitar | Comercio | — |
| P-CRE-06 | Pausar la capacidad | Ocultar vidriera | Creador, sistema | `CRE-vidriera.bpmn` |
| P-CRE-07 | Bloquear | Bloquear · Desbloquear | Creador | — |
| P-CRE-08 | Moderar | Denunciar · Revisar · Suspender · Reactivar | Plataforma | `CRE-vidriera.bpmn` (carril Plataforma) |

## 14. Casos de uso y escenarios

| ID | Caso | Escenario principal | Alternativos y excepciones |
|---|---|---|---|
| UC-CRE-01 | Publicar la vidriera | El creador completa titular, 1 rubro, 1 red y 1 servicio, y publica | Perfil privado → 409 `PERFIL_NO_PUBLICO`; falta algo → 409 `VIDRIERA_INCOMPLETA` con `faltan`; suspendida → 409 `VIDRIERA_SUSPENDIDA`; sin capacidad → 403 `CAPACIDAD_INACTIVA` |
| UC-CRE-02 | Cargar redes | Reemplaza la lista completa (≤ 6) | Link fuera de la red o acortador → 400 `URL_NO_PERMITIDA`; repetido → 400 `RED_REPETIDA` |
| UC-CRE-03 | ABM de servicios | Agrega «Reel 30 s, desde $ 40.000, 7 días» | Más de 12 activos → 409 `LIMITE_SERVICIOS`; sin título o formato → 400 `SERVICIO_INCOMPLETO` |
| UC-CRE-04 | ABM de trabajos | Agrega un link https | Acortador → 400; más de 24 → 409 `LIMITE_PORTFOLIO`; orden inválido → 400 `ORDEN_INVALIDO` |
| UC-CRE-05 | Buscar creadores | El comercio filtra Gastronomía, Instagram | Sin resultados → estado vacío |
| UC-CRE-06 | Contactar | Abre el chat y lo lleva a Mensajes | No toma propuestas → 409; bloqueado u oculto → 404; más de 20 nuevos por día → 429 `LIMITE_CONTACTOS`; dos personas a la vez → una sola conversación |
| UC-CRE-07 | Guardar favorito | Estrella en el detalle | Repetido → idempotente |
| UC-CRE-08 | Pausar la capacidad | La vidriera publicada queda oculta | Borrador o suspendida → no cambia |
| UC-CRE-09 | Bloquear un comercio | El comercio deja de verlo (404) | Comercio inexistente → 404 |
| UC-CRE-10 | Ver la vidriera pública | `/@alias` muestra la sección Creador | Vidriera no publicada o capacidad no activa → sin sección |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-CRE-01 | Como creador quiero ver qué me falta para publicar, para no adivinar | Dado un borrador sin rubro, cuando abro Mi vidriera, entonces veo «Falta: rubro» y el botón Publicar deshabilitado o con el aviso |
| HU-CRE-02 | Como creador quiero ocultar mi vidriera sin borrar nada | Dado una vidriera publicada, cuando toco Ocultar, entonces desaparece del descubrimiento y de `/@alias` y conservo los datos |
| HU-CRE-03 | Como comercio quiero filtrar por rubro y red | Dado 3 creadores de gastronomía y 2 de moda, cuando filtro Gastronomía, entonces veo 3 |
| HU-CRE-04 | Como comercio quiero contactar sin salir de Wapsell | Dado un creador que toma propuestas, cuando toco Contactar, entonces se abre el chat en Mensajes |
| HU-CRE-05 | Como creador quiero que un comercio no me vea | Dado que bloqueé al comercio X, cuando X busca mi alias, entonces recibe 404 |
| HU-CRE-06 | Como comercio quiero guardar creadores para después | Dado que guardé a @ana, cuando abro Favoritos, entonces la veo; otro comercio no ve mis favoritos |
| HU-CRE-07 | Como creador quiero responder desde el celular | Dado un chat abierto por un comercio, cuando escribo, entonces el negocio lo ve en su bandeja como «Creador · @alias» |

## 16. Reglas de negocio

Las reglas BR-CRE-001..012 vienen de v0.1. Se agrega el estado de implementación.

| ID | Regla | Evidencia AS-IS | Estado |
|---|---|---|---|
| BR-CRE-001 | Solo una persona con **CREADOR ACTIVA** (18+) tiene vidriera. Si pausa o le suspenden la capacidad, la vidriera queda **OCULTA** | `creators.service.ts:52-70`, `:379-390`; `network-profiles.service.ts:228` | EXISTENTE (pausa); suspensión de la capacidad PENDIENTE con D-CRE-12 |
| BR-CRE-002 | Se publica solo con el **perfil publicado y activo** y con titular, 1 rubro, 1 red y 1 servicio activo | `creators.service.ts:324-348`; `creator-rules.ts:97-104` | EXISTENTE |
| BR-CRE-003 | Los seguidores son **declarados** y se muestran con la fecha. Los del Instagram conectado los da Instagram y se muestran como tales (`verificadoAt`) | `CreatorSocialLink.declaradoAt`, `.verificadoAt`; `public-profile.reader.ts` | EXISTENTE |
| BR-CRE-004 | Las tarifas son **informativas** («desde $ X» o «a convenir»), en ARS. No generan cobro ni compromiso | `CreatorService.precioDesde` nullable, `moneda` ARS; no hay endpoint de cobro | EXISTENTE |
| BR-CRE-005 | Portfolio: **solo fotos** (jpg, png o webp, ≤ 5 MB) **o links** https. Video, solo como link | `creators.service.ts` (`addPortfolioLink`, `addPortfolioPhoto`) | EXISTENTE |
| BR-CRE-006 | Links de redes: https y dominio de esa red; portfolio: cualquier https. Sin acortadores | `creator-rules.ts:24-87` | EXISTENTE |
| BR-CRE-007 | `marcaMencionada` es declarativa y no implica aval de la marca | `CreatorPortfolioItem.marcaMencionada` | EXISTENTE |
| BR-CRE-008 | `aceptaPropuestas = false` → «Contactar» deshabilitado y 409 `NO_ACEPTA_PROPUESTAS` | `creator-discovery.service.ts:80-85`; panel #605 | EXISTENTE |
| BR-CRE-009 | Un comercio bloqueado no puede contactar ni ver al creador (404) | `creator-directory.reader.ts:33` | EXISTENTE |
| BR-CRE-010 | El descubrimiento muestra solo vidrieras PUBLICADAS de perfiles PUBLICOS y ACTIVOS con CREADOR ACTIVA | `creator-directory.reader.ts:30-37` | EXISTENTE |
| BR-CRE-011 | Orden del descubrimiento sin puntaje de personas | v0.1 decía «coincidencia de rubro, zona y reciente». El código filtra por rubro y zona y ordena por `updatedAt desc` (`creator-directory.reader.ts:85`) | EXISTENTE con diferencia (D-CRE-13) |
| BR-CRE-012 | Los favoritos son privados del comercio | RLS `negocio` en `CreatorBookmark`; p54 | EXISTENTE |
| BR-CRE-013 | Un comercio contacta como máximo **20 creadores nuevos en 24 h**; reabrir un chat existente no cuenta (D-CRE-04 A) | `messaging.service.ts:65-66`, `:520` | EXISTENTE |
| BR-CRE-014 | **Una sola conversación activa** por par comercio–creador, aunque dos personas toquen «Contactar» a la vez | Índice único parcial de #600 | EXISTENTE |
| BR-CRE-015 | El creador nunca recibe ids de los miembros del equipo; el negocio habla como «el negocio» | #602, #604 | EXISTENTE |
| BR-CRE-016 | La asociación `CREATOR` no se crea a mano: solo la crea «Contactar» | #601 | EXISTENTE |
| BR-CRE-017 | Límites: hasta 6 redes, 3 rubros, 12 servicios activos y 24 trabajos | `creator-rules.ts:6-9` | EXISTENTE |
| BR-CRE-018 | Una vidriera SUSPENDIDA no se edita (409 `VIDRIERA_SUSPENDIDA`) | `creators.service.ts:72-80` | EXISTENTE (no hay forma de suspender hasta D-CRE-12) |
| BR-CRE-019 | Una cuenta de Instagram es de **una sola persona**. La conectada reemplaza a la escrita, va aparte de las 6 redes y no se edita a mano | `CreatorInstagram.instagramId` único; `creators.service.ts` (`putNetworks`) | EXISTENTE |
| BR-CRE-020 | El Instagram conectado se vuelve a leer **una vez por día** y su permiso (60 días) se renueva a la mitad. Si Instagram lo corta, quedan los últimos datos y se pide conectarlo de nuevo | `creator-instagram.service.ts` (`readDue`, `readAgain`) | EXISTENTE |
| BR-CRE-021 | Desconectar borra **todo** lo que dio Instagram, foto incluida, aunque la vidriera esté suspendida. Lo mismo pasa si la persona quita a Wapsell desde Instagram o borra su cuenta | `creator-instagram.service.ts` (`disconnect`, `forget`); `comprador.service.ts` | EXISTENTE |

## 17. Validaciones y excepciones

| Código | HTTP | Cuándo | Mensaje al usuario | Dónde |
|---|---|---|---|---|
| `IDENTIDAD_SIN_UNIR` | 409 | La sesión de comprador no está unida a un `User` | El de PRF-001 | `CompradorService.personOf` |
| `CAPACIDAD_INACTIVA` | 403 | Sin CREADOR ACTIVA | «Activá la función de creador…» | `creators.service.ts:59-66` |
| `VIDRIERA_SUSPENDIDA` | 409 | Edita una vidriera suspendida | «Tu vidriera está suspendida. Escribinos a soporte.» | `creators.service.ts:74-77` |
| `RUBRO_INVALIDO` | 400 | Rubro fuera de la lista | «Elegí rubros de la lista.» | `creators.service.ts:141` |
| `URL_NO_PERMITIDA` | 400 | Link fuera de dominio o acortador | — | `creators.service.ts:171` |
| `RED_REPETIDA` | 400 | Mismo link dos veces | «Hay un link repetido.» | `creators.service.ts:176` |
| `SERVICIO_INCOMPLETO` | 400 | Falta título o formato | «Poné un título y un formato.» | `creators.service.ts:206` |
| `LIMITE_SERVICIOS` | 409 | Más de 12 activos | «Podés tener hasta 12 servicios activos.» | `creators.service.ts:230` |
| `LIMITE_PORTFOLIO` | 409 | Más de 24 trabajos | «Podés mostrar hasta 24 trabajos.» | `creators.service.ts:277` |
| `ORDEN_INVALIDO` | 400 | El orden no trae todos los ids una vez | «Mandá todos los trabajos, una vez.» | `creators.service.ts:313` |
| `PERFIL_NO_PUBLICO` | 409 | Publica con el perfil privado o inactivo | — | `creators.service.ts:330` |
| `VIDRIERA_INCOMPLETA` | 409 | Falta algo del checklist; devuelve `faltan` | — | `creators.service.ts:337` |
| (sin código) | 404 | Creador oculto, bloqueado o inexistente | «Este creador no existe o no está visible.» | `creator-discovery.service.ts:58` |
| `NO_ACEPTA_PROPUESTAS` | 409 | No toma propuestas | «Este creador no está tomando propuestas por ahora.» | `creator-discovery.service.ts:81` |
| `INSTAGRAM_EN_USO` | 409 | Esa cuenta de Instagram ya es de otra persona | «Ese Instagram ya está conectado a otra cuenta de Wapsell.» | `creator-instagram.service.ts` |
| `INSTAGRAM_VENCIDO` | 409 | Instagram cortó el permiso | «Instagram nos pide que lo conectes de nuevo.» | ídem |
| `INSTAGRAM_SIN_CONECTAR` | 404 | Actualiza sin tenerlo conectado | «No conectaste tu Instagram.» | ídem |
| `INSTAGRAM_FALLO` | 502 | Instagram no contesta o contesta otra cosa | «No pudimos leer tu Instagram. Probá de nuevo en un rato.» | ídem |
| `ESPERA` | 429 | Más de 10 intentos por hora | «Probaste muchas veces. Esperá una hora.» | ídem |
| `LIMITE_CONTACTOS` | 429 | Más de 20 creadores nuevos en 24 h | «Podés contactar hasta 20 creadores nuevos por día.» | `messaging.service.ts:520-525` |
| (sin código) | 403 | Contacta alguien que no es del equipo | «Solo el equipo del negocio contacta creadores.» | `messaging.service.ts:499` |

El filtro global de errores conserva `faltan` solo si es una lista de códigos en mayúsculas (#596).

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class CreatorProfile {
    <<Aggregate Root>>
    +userId
    +titular
    +presentacion
    +estado
    +aceptaPropuestas
    +publicadoAt
    +publicar()
    +ocultar()
    +suspender()
  }
  class CreatorSocialLink {
    +red
    +url
    +seguidoresDeclarados
    +declaradoAt
    +verificadoAt
  }
  class CreatorInstagram {
    +usuario
    +seguidores
    +seguidos
    +publicaciones
    +tokenVenceAt
    +conectar()
    +desconectar()
  }
  class CreatorService {
    +titulo
    +formato
    +precioDesde
    +plazoDias
    +activo
    +orden
  }
  class CreatorPortfolioItem {
    +tipo
    +url
    +fotoKey
    +titulo
    +marcaMencionada
    +orden
  }
  class CreatorRubro
  class CreatorBlock {
    +comercioId
  }
  class CreatorBookmark {
    <<Aggregate Root (negocio)>>
    +businessId
    +creadorUserId
  }
  class Rubro {
    <<Catálogo de plataforma>>
    +id
    +nombre
  }
  CreatorProfile "1" *-- "0..7" CreatorSocialLink : "6 declaradas + Instagram"
  CreatorProfile "1" *-- "0..1" CreatorInstagram
  CreatorProfile "1" *-- "0..*" CreatorService
  CreatorProfile "1" *-- "0..24" CreatorPortfolioItem
  CreatorProfile "1" *-- "0..3" CreatorRubro
  CreatorProfile "1" *-- "0..*" CreatorBlock
  CreatorRubro "*" --> "1" Rubro
  CreatorBookmark "*" --> "1" CreatorProfile
```

| Agregado | Raíz | Invariantes | Dueño |
|---|---|---|---|
| Vidriera | `CreatorProfile` | BR-CRE-001, 002, 017 a 021 | Persona (P) |
| Favorito | `CreatorBookmark` | Único por `(businessId, creadorUserId)` | Negocio (N) |
| Rubro | `Rubro` | Nombre único; lo administra la plataforma | Plataforma |

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo | Cerradura | Estado | Migración |
|---|---|---|---|---|
| `CreatorProfile` | P | RLS `persona` por `app.user_id` | EXISTENTE | `20261218050000_creadores_red` |
| `CreatorSocialLink` | P | RLS `persona` | EXISTENTE | ídem |
| `CreatorInstagram` y `CreatorSocialLink.verificadoAt` | P | RLS `persona` | EXISTENTE | `20261223180000_creador_instagram` |
| `CreatorService` | P | RLS `persona` | EXISTENTE | `20261218050000_creadores_red` |
| `CreatorPortfolioItem` | P | RLS `persona` | EXISTENTE | ídem |
| `CreatorRubro` | P | RLS `persona` | EXISTENTE | ídem |
| `CreatorBlock` | P (la columna es `comercioId`, no `businessId`) | RLS `persona` | REEMPLAZADO por `TiendaBloqueada` (OR-B4-065); sin uso | ídem |
| `CreatorBookmark` | N | RLS `negocio` por `app.business_id` | EXISTENTE | ídem |
| `Rubro` | Plataforma | Sin RLS, solo lectura para la app | EXISTENTE (15 filas cargadas) | ídem |
| `ConversationParticipant.externalUserId` y columnas hermanas | N (filas del negocio) | RLS del negocio, sin cambios | EXISTENTE | `20261218070000/070100_mensajeria_persona_red`, `20261218080000_reacciones_persona_red` |
| `PersonAuditLog` | P | RLS `persona` | PROPUESTO (D-PRF-07 A aprobada, sin implementar) | — |

La migración `20261218050000` tiene 19 CHECK que repiten en la base `https://`, largos y enumerados. La lista de dominios y los conteos viven solo en `creator-rules.ts`.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  User ||--o| CreatorProfile : "capacidad CREADOR"
  CreatorProfile ||--o{ CreatorSocialLink : "redes"
  CreatorProfile ||--o| CreatorInstagram : "conectado"
  CreatorProfile ||--o{ CreatorService : "servicios"
  CreatorProfile ||--o{ CreatorPortfolioItem : "portfolio"
  CreatorProfile ||--o{ CreatorRubro : "rubros"
  Rubro ||--o{ CreatorRubro : "clasifica"
  Comprador ||--o{ TiendaBloqueada : "bloquea"
  Empresa ||--o{ TiendaBloqueada : "bloqueado"
  Empresa ||--o{ CreatorBookmark : "favoritos"
  CreatorProfile ||--o{ CreatorBookmark : "guardado"
  User ||--o{ ConversationParticipant : "externalUserId"
  CreatorProfile {
    string userId PK "FK User, Restrict"
    string titular "0-80, default vacío"
    string presentacion "0-1000"
    string estado "BORRADOR PUBLICADO OCULTO SUSPENDIDO"
    boolean aceptaPropuestas "default true"
    datetime publicadoAt "nullable"
    datetime createdAt
    datetime updatedAt
  }
  CreatorSocialLink {
    string id PK "uuid"
    string userId FK
    string red "INSTAGRAM TIKTOK YOUTUBE FACEBOOK X OTRA"
    string url "https"
    int seguidoresDeclarados "nullable"
    datetime declaradoAt
    datetime verificadoAt "nullable, lo dio Instagram"
  }
  CreatorInstagram {
    string userId PK "FK CreatorProfile, Restrict"
    string instagramId UK
    string appUserId UK "nullable, el id de Meta para esta app"
    string usuario
    string nombre "0-100"
    string biografia "0-500"
    string web "https, nullable"
    string tipo
    int seguidores "nullable"
    int seguidos "nullable"
    int publicaciones "nullable"
    string fotoKey "nullable"
    string tokenCifrado "AES-256-GCM"
    datetime tokenVenceAt
    datetime conectadoAt
    datetime actualizadoAt
  }
  CreatorService {
    string id PK
    string userId FK
    string titulo
    string descripcion
    string formato "POST REEL HISTORIA VIDEO_LARGO EVENTO RESENA OTRO"
    decimal precioDesde "18,2 nullable"
    string moneda "ARS"
    int plazoDias "nullable"
    boolean activo
    int orden
  }
  CreatorPortfolioItem {
    string id PK
    string userId FK
    string tipo "FOTO LINK"
    string fotoKey "nullable"
    string url "nullable"
    string titulo
    string marcaMencionada "nullable"
    int orden
  }
  Rubro {
    string id PK
    string nombre UK
    boolean activo
    int orden
  }
  CreatorRubro {
    string userId PK
    string rubroId PK
  }
  CreatorBlock {
    string userId PK
    string comercioId PK
    datetime createdAt
  }
  CreatorBookmark {
    string businessId PK
    string creadorUserId PK
    datetime createdAt
  }
```

### 20.1 Diccionario (EXISTENTE, `schema.prisma:3565-3686`)

| Tabla.campo | Tipo | Regla | Nota |
|---|---|---|---|
| `CreatorProfile.estado` | text | BORRADOR · PUBLICADO · OCULTO · SUSPENDIDO (CHECK) | §21 |
| `CreatorProfile.titular` | text | 0-80 | Requerido para publicar |
| `CreatorProfile.presentacion` | text | 0-1000 | — |
| `CreatorSocialLink` | — | Único `(userId, red, url)` | BR-CRE-006 |
| `CreatorInstagram.tokenCifrado` | text | AES-256-GCM con clave propia, derivada del secreto de la API | Nunca sale de la API |
| `CreatorInstagram.usuario` | text | `^[A-Za-z0-9._]{1,30}$` (CHECK) | Arma el link |
| `CreatorService.precioDesde` | decimal(18,2) | > 0 o null («a convenir») | BR-CRE-004 |
| `CreatorService.moneda` | text | ARS | — |
| `CreatorPortfolioItem.tipo` | text | FOTO · LINK | FOTO guarda `fotoKey`; LINK guarda `url` |
| `Rubro.id` | text | slug | 15 filas: gastronomía, moda, belleza, hogar, tecnología, mascotas, deportes, infantil, salud y otras |
| `CreatorBookmark` | — | PK compuesta | Privado del negocio |
| `CreatorBlock` | — | PK compuesta | La columna se llama `comercioId` para no activar la RLS de negocio |

### 20.2 Campos que ve un negocio

Por `CreatorDirectoryReader` y `PublicProfileReader`: alias, nombre visible, foto del perfil, titular, presentación, rubros, zona, redes con seguidores declarados y fecha, la tarjeta del Instagram conectado (usuario, nombre, foto, biografía, web, tipo y los tres números), servicios activos con «desde $», trabajos, si toma propuestas y si es favorito. **Nunca:** ids de persona, email, teléfono, fecha de nacimiento, bloqueos, claves de fotos, ids ni permisos de Meta, ni qué otros comercios lo guardaron o contactaron.

## 21. Estados y transiciones

### 21.1 Vidriera

```mermaid
stateDiagram-v2
  [*] --> BORRADOR: primera lectura con CREADOR ACTIVA
  BORRADOR --> PUBLICADO: publicar (BR-CRE-002)
  OCULTO --> PUBLICADO: publicar (BR-CRE-002)
  PUBLICADO --> OCULTO: ocultar
  PUBLICADO --> OCULTO: capacidad pausada (BR-CRE-001)
  PUBLICADO --> SUSPENDIDO: plataforma (D-CRE-12)
  OCULTO --> SUSPENDIDO: plataforma (D-CRE-12)
  BORRADOR --> SUSPENDIDO: plataforma (D-CRE-12)
  SUSPENDIDO --> OCULTO: plataforma reactiva (D-CRE-12)
```

| Transición | Actor | Condición | Efecto | Evento (PROPUESTO) | Auditoría (PROPUESTO) | Estado |
|---|---|---|---|---|---|---|
| → BORRADOR | Sistema | Primera lectura con CREADOR ACTIVA | Crea la fila | `CreatorShowcaseCreated` | `CREADOR_VIDRIERA_CREADA` | EXISTENTE (sin evento ni auditoría) |
| → PUBLICADO | Creador | BR-CRE-002 | `publicadoAt = now` | `CreatorShowcasePublished` | `CREADOR_VIDRIERA_PUBLICADA` | EXISTENTE (sin evento ni auditoría) |
| PUBLICADO → OCULTO | Creador | — | Sale del descubrimiento y de `/@alias` | `CreatorShowcaseHidden` (`motivo: CREADOR`) | `CREADOR_VIDRIERA_OCULTA` | EXISTENTE (sin evento ni auditoría) |
| PUBLICADO → OCULTO | Sistema | Capacidad pausada | Ídem, en la misma transacción | `CreatorShowcaseHidden` (`motivo: CAPACIDAD_PAUSADA`) | ídem | EXISTENTE (sin evento ni auditoría) |
| → SUSPENDIDO | Plataforma | Denuncia revisada | No se edita ni se ve | `CreatorShowcaseSuspended` | `CREADOR_VIDRIERA_SUSPENDIDA` | PROPUESTO (D-CRE-12 A, aprobada 2026-12-28) |
| SUSPENDIDO → OCULTO | Plataforma | Reactivación | La persona decide si republica | `CreatorShowcaseReinstated` | `CREADOR_VIDRIERA_REACTIVADA` | PROPUESTO (D-CRE-12 A, aprobada 2026-12-28) |

### 21.2 Conversación con un creador (Mensajería)

La conversación usa los estados de Mensajería. CRE solo agrega la regla de unicidad (BR-CRE-014) y la asociación `CREATOR`. El creador puede archivarla o silenciarla desde la App; eso no la cierra para el negocio.

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Creadores — contexto
  Person(creador, "Creador", "Persona con la capacidad CREADOR")
  Person(comercio, "Comercio", "OWNER, ADMIN o VENDEDOR")
  Person(visitante, "Visitante", "Cualquiera")
  System(wapsell, "Wapsell", "App Cliente, panel del negocio y API")
  System_Ext(redes, "Redes sociales", "Instagram, TikTok, YouTube y otras; solo links")
  Rel(creador, wapsell, "Arma su vidriera y chatea")
  Rel(comercio, wapsell, "Busca, guarda y contacta")
  Rel(visitante, wapsell, "Ve /@alias")
  Rel(wapsell, redes, "Muestra links con noopener noreferrer nofollow")
```

```mermaid
C4Container
  title Creadores — contenedores
  Person(creador, "Creador")
  Person(comercio, "Comercio")
  Container(app, "App Cliente", "Remix PWA", "Mi vidriera, Mis chats con negocios, /@alias")
  Container(panel, "Panel del negocio", "Remix PWA", "Red › Creadores, Favoritos, Mensajes")
  Container(api, "API", "NestJS", "network-profiles, messaging")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Tablas P y N, chat del negocio")
  Rel(creador, app, "Usa")
  Rel(comercio, panel, "Usa")
  Rel(app, api, "REST, sesión de comprador unida")
  Rel(panel, api, "REST, sesión del equipo")
  Rel(api, db, "SQL con app.user_id o app.business_id")
```

```mermaid
C4Component
  title Creadores — componentes de la API
  Container_Boundary(api, "API") {
    Component(cc, "CreatorsController", "/red/creador/*, /red/rubros", "Lado del creador")
    Component(cs, "CreatorsService", "Servicio", "Vidriera, redes, servicios, portfolio, bloqueos; lock por persona")
    Component(dc, "CreatorDiscoveryController", "/red/creadores/*", "Lado del comercio")
    Component(ds, "CreatorDiscoveryService", "Servicio", "Búsqueda, detalle, favoritos, contactar")
    Component(dr, "CreatorDirectoryReader", "Puerto de lectura", "Solo lo publicado y no bloqueado")
    Component(pr, "PublicProfileReader", "Puerto de lectura", "Perfil público + bloque creador")
    Component(ms, "MessagingService", "Mensajería", "openCreatorConversation, límite diario")
    Component(ccc, "CreatorChatController", "/red/chats/*", "Chat del creador")
  }
  Rel(cc, cs, "usa")
  Rel(dc, ds, "usa")
  Rel(ds, dr, "lee")
  Rel(ds, pr, "lee")
  Rel(ds, ms, "contactar")
  Rel(ccc, ms, "mensajes del creador")
```

## 23. Arquitectura backend

| Componente | Archivo | Responsabilidad | Estado |
|---|---|---|---|
| `CreatorsController` | `network-profiles/creators.controller.ts` | Rutas del creador. Rutas `@Public` con bearer de comprador; la persona sale de `CompradorService.personOf`, nunca del pedido | EXISTENTE |
| `CreatorsService` | `network-profiles/creators.service.ts` | Reglas BR-CRE-001, 002, 005, 006, 017, 018 dentro del lock de la persona (`app.user_id`) | EXISTENTE |
| `creator-rules.ts` | `network-profiles/creator-rules.ts` | Reglas puras: dominios, acortadores, límites, checklist (con unit tests en `creator-rules.spec.ts`) | EXISTENTE |
| `CreatorDiscoveryController` | `network-profiles/creator-discovery.controller.ts` | Rutas del panel con `@CanonicalPermission`; el negocio sale de la Membership activa (`BusinessContextService`) | EXISTENTE |
| `CreatorDiscoveryService` | `network-profiles/creator-discovery.service.ts` | Búsqueda, detalle, favoritos (con `CompanyScopedPrismaService`) y contactar | EXISTENTE |
| `CreatorDirectoryReader` | `network-profiles/creator-directory.reader.ts` | Puerto de lectura: un solo filtro para BR-CRE-010 y D-CRE-07 | EXISTENTE |
| `PublicProfileReader` | `network-profiles/public-profile.reader.ts` | Perfil público con el bloque `creador` | EXISTENTE |
| `hideShowcaseOnPause` | `creators.service.ts:382` | Oculta la vidriera en la transacción que pausa la capacidad | EXISTENTE |
| `MessagingService.openCreatorConversation` | `messaging/messaging.service.ts:492` | Abre o reutiliza el chat, aplica el límite diario | EXISTENTE |
| `CreatorChatController` / `CreatorChatService` | `messaging/creator-chat.*` | Chat de la persona de la Red, con `RateLimit` por IP | EXISTENTE |
| `CreatorAuditWriter` | — | Escribe `PersonAuditLog` (vidriera) y `AuditLog` (contactar, favorito) | PROPUESTO (D-CRE-09) |
| `CreatorEventPublisher` | — | Publica eventos en el `ProcessOutbox` de D2 dentro de la misma transacción | PROPUESTO (D-CRE-09) |
| Portfolio con fotos | — | `ProfilePhotoService.addWork` guarda la foto; `cleanPhoto` la vuelve a dibujar en JPEG de hasta 2000 px, sin EXIF | EXISTENTE (D-CRE-08 A) |

Ningún id de persona sale de `CreatorDiscoveryService`: los negocios hablan de creadores por alias (`creator-discovery.service.ts:14-19`).

## 24. APIs, DTOs y contratos

### 24.1 Creador (App Cliente) — EXISTENTE

| Método y ruta | DTO / respuesta | Errores |
|---|---|---|
| `GET /red/rubros` | Lista de rubros activos | 409 `IDENTIDAD_SIN_UNIR` |
| `GET /red/creador/vidriera` | Vidriera completa + `faltan` | 403 `CAPACIDAD_INACTIVA` |
| `PUT /red/creador/vidriera` | `UpdateShowcaseDto { titular? ≤80, presentacion? ≤1000, rubroIds? ≤3, aceptaPropuestas? }` | 400 `RUBRO_INVALIDO`, 409 `VIDRIERA_SUSPENDIDA` |
| `POST /red/creador/vidriera/publicar` | Vidriera | 409 `PERFIL_NO_PUBLICO`, 409 `VIDRIERA_INCOMPLETA` (`faltan`) |
| `POST /red/creador/vidriera/ocultar` | Vidriera | — |
| `PUT /red/creador/redes` | `PutSocialLinksDto { redes: SocialLinkDto[] ≤6 }`; `SocialLinkDto { red ∈ REDES, url ≤500, seguidoresDeclarados? 0..1e9 }`. Con Instagram conectado, uno escrito a mano se ignora | 400 `URL_NO_PERMITIDA`, 400 `RED_REPETIDA` |
| `GET /red/creador/instagram/enlace?state=` | `{ url }` de la pantalla de Instagram; `state` de 16 a 64 caracteres | 400, 403 `CAPACIDAD_INACTIVA`, 503 sin configurar |
| `POST /red/creador/instagram` | `{ code }` → vidriera | 409 `INSTAGRAM_EN_USO`, 429 `ESPERA`, 502 `INSTAGRAM_FALLO` |
| `POST /red/creador/instagram/actualizar` | Vidriera | 404 `INSTAGRAM_SIN_CONECTAR`, 409 `INSTAGRAM_VENCIDO`, 429, 502 |
| `DELETE /red/creador/instagram` | `{ conectado: false }`; funciona también con la vidriera suspendida o el modo creador en pausa | — |
| `GET /red/creador/instagram/foto` | La foto, para su dueño | 404 |
| `POST /red/creador/servicios` | `CreatorServiceDto { titulo 3-80, descripcion ≤500, formato ∈ FORMATOS, precioDesde 0.01..9.999.999.999 o null, plazoDias 1-90 o null, activo? }` | 400 `SERVICIO_INCOMPLETO`, 409 `LIMITE_SERVICIOS` |
| `PUT /red/creador/servicios/:id` · `DELETE` | Ídem | 404 |
| `POST /red/creador/portfolio` | `PortfolioLinkDto { url ≤500, titulo? ≤80, marcaMencionada? ≤80 }` | 400 `URL_NO_PERMITIDA`, 409 `LIMITE_PORTFOLIO` |
| `POST /red/creador/portfolio/foto` (multipart) | `archivo` (jpg, png o webp, ≤ 5 MB), `titulo? ≤80`, `marcaMencionada? ≤80` | 400 foto ausente, inválida o pesada; 409 `LIMITE_PORTFOLIO` |
| `GET /red/creador/portfolio/foto/:version` | — | 404 |
| `PUT /red/creador/portfolio/orden` | `PortfolioOrderDto { ids ≤24 }` | 400 `ORDEN_INVALIDO` |
| `DELETE /red/creador/portfolio/:id` | — | 404 |
| `PUT /auth/comprador/bloqueos/:slug` · `DELETE` · `GET` | — | 404 si el comercio no existe (OR-B4-065; reemplaza a `/red/creador/bloqueos/:businessId`) |

### 24.2 Comercio (panel) — EXISTENTE

| Método y ruta | Permiso | Respuesta |
|---|---|---|
| `GET /red/creadores?rubro&provincia&localidad&red&q&favoritos&page` | `CREATORS_VIEW` | `{ total, pagina, porPagina: 20, creadores[] }`; cada fila con alias, nombre, foto, titular, rubros, zona, redes, rango de precios, `aceptaPropuestas` y `favorito`. `page` se acota a 1..500 y los textos a 40-80 caracteres |
| `GET /red/creadores/:alias` | `CREATORS_VIEW` | Perfil público + `creador` + `favorito`; 404 si no es visible |
| `POST /red/creadores/:alias/favorito` · `DELETE` | `CREATORS_MANAGE` | `{ favorito }`; agregar es idempotente; quitar funciona aunque el creador ya no sea visible |
| `POST /red/creadores/:alias/contactar` | `CREATORS_MANAGE` | `{ conversationId, nueva }`; 404, 409 `NO_ACEPTA_PROPUESTAS`, 429 `LIMITE_CONTACTOS` |

v0.1 decía que el descubrimiento devolvía «si tiene código con este comercio». No está implementado porque ATR no existe; queda `PROPUESTO` con ATR-001.

### 24.3 Chat del creador (App Cliente) — EXISTENTE

`GET /red/chats` · `GET|POST /red/chats/:id/mensajes` · `POST /red/chats/:id/leido` · `GET /red/chats/destacados` · `PUT|DELETE /red/chats/:id/mensajes/:messageId/destacado` · `PUT /red/chats/:id/preferencias` · `GET /red/chats/:id/encuestas` · `PUT /red/chats/:id/encuestas/:pollId/voto` · `POST /red/chats/:id/adjuntos` · `GET /red/chats/:id/adjuntos/:attachmentId` · `PUT|DELETE /red/chats/:id/mensajes/:messageId/reaccion`. El contrato detallado pertenece a SSD/SPEC-MSG-001; CRE solo exige BR-CRE-015.

### 24.4 Público — EXISTENTE

`GET /red/@/:alias` suma `creador: { titular, presentacion, aceptaPropuestas, rubros[], redes[], instagram, servicios[], portfolio[] } | null`. Es `null` salvo vidriera PUBLICADA y capacidad ACTIVA. Nunca expone ids, bloqueos ni claves de fotos.

`GET /red/@/:alias/portfolio/foto/:version`: una foto del portfolio, con la misma regla de visibilidad y sin cachés compartidos. `version` es el campo `foto` de cada trabajo.

`GET /red/@/:alias/instagram/foto`: la foto del Instagram conectado, con la misma regla de visibilidad y sin cachés compartidos.

`POST /red/instagram/baja`: aviso firmado de Meta (`signed_request`) cuando alguien quita a Wapsell desde Instagram o pide borrar sus datos. Borra y contesta `{ url, confirmation_code }`; la página es `/instagram/borrado?codigo=`. Sin la firma de Meta, 400.

### 24.5 PROPUESTO

| Método y ruta | Para qué | Depende de |
|---|---|---|
| `GET /auth/comprador/bloqueos` | Lista de tiendas bloqueadas (nombre, logo, fecha). EXISTENTE | OR-B4-065 |
| `POST /red/creadores/:alias/denuncia` | Denunciar una vidriera | D-CRE-12 |
| `GET /platform/red/creadores?estado` · `POST /platform/red/creadores/:userId/{suspender,reactivar}` | Moderación | D-CRE-12 |
| `GET /red/creadores/kpis` | KPIs sobre el total del descubrimiento | D-CRE-10 |

## 25. Eventos de dominio e integración

Hoy el módulo no emite eventos ni escribe auditoría (búsqueda de `AuditLog`, `PersonAuditLog` y `ProcessOutbox` en `network-profiles/` y `creator-chat.service.ts`: sin resultados). El catálogo queda `PROPUESTO` (D-CRE-09).

| Evento | Cuándo | Payload mínimo | Dueño del caso | Auditoría |
|---|---|---|---|---|
| `CreatorShowcaseCreated` | Primera lectura con CREADOR ACTIVA | userId | Persona | `PersonAuditLog` |
| `CreatorShowcaseUpdated` | Cambia datos, redes, servicios o portfolio | userId, bloque cambiado | Persona | — (solo evento, para no inflar la auditoría) |
| `CreatorShowcasePublished` | → PUBLICADO | userId, publicadoAt | Persona | `PersonAuditLog` |
| `CreatorShowcaseHidden` | → OCULTO | userId, motivo (CREADOR, CAPACIDAD_PAUSADA) | Persona | `PersonAuditLog` |
| `CreatorShowcaseSuspended` / `Reinstated` | Moderación | userId, motivo | Persona | `PersonAuditLog` |
| `CreatorSearched` | Búsqueda con filtros (agregada por hora y negocio) | businessId, filtros, cantidad de resultados | Negocio | — |
| `CreatorShowcaseViewed` | El comercio abre el detalle | businessId, alias | Par negocio–creador | — |
| `CreatorBookmarked` / `Unbookmarked` | Favorito | businessId, alias | Negocio | `AuditLog` del negocio |
| `CreatorContacted` | Contactar con `nueva = true` | businessId, creatorUserId, conversationId | Par negocio–creador | `AuditLog` `CREADOR_CONTACTADO` |
| `CreatorContactRejected` | 409 o 429 | businessId, motivo | Negocio | — |
| `CreatorBusinessBlocked` / `Unblocked` | Bloqueo | userId, comercioId | Persona | `PersonAuditLog` (nunca visible para el negocio) |

Los nombres siguen el formato `Creator<Entidad><Hecho>`. v0.1 usaba `creators.ShowcasePublished`; se unifica con el resto de los SSD.

## 26. Arquitectura frontend

| Superficie | Rutas | Patrón | Estado |
|---|---|---|---|
| Panel | `_business.panel.creadores.tsx` (366 líneas), `_business.panel.creadores_.favoritos.tsx` (reexporta la principal) | Marco `panel-layout`: `handle.pageHeader`, `PageHeader`, `KpiCards`, `FilterBar`, tabla con `<thead>`, `Pagination`, detalle a la derecha con `.ws-columns` | EXISTENTE |
| Panel | `_business.panel.mensajes.tsx` | Chat; reconoce `kind: 'CREATOR'` (#605) | EXISTENTE |
| App Cliente | `_customer.cuenta_.red_.vidriera.tsx` (435 líneas) | Una página con secciones y formularios por `intent` | EXISTENTE |
| App Cliente | `_customer.cuenta_.red_.chats*.tsx` | Lista y conversación; consulta periódica, sin tiempo real | EXISTENTE |
| Red pública | `[@].$alias.tsx` | Componente `VidrieraCreador` | EXISTENTE |
| Consola | — | Moderación | PROPUESTO (D-CRE-12 A, aprobada 2026-12-28) |

El panel cumple el marco salvo el contenedor común 7/5 (`ws-workspace`), que la Ola 0 del roadmap deja preparado en otra rama (D-UI-01 A). Al aplicarse, Creadores lo adopta en el PR de normalización.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel del negocio"]
    RED["Ítem Red"] --> V01["CRE-V01 Creadores"]
    RED --> V02["CRE-V02 Favoritos"]
    V01 --> MSGP["Mensajes ?c=id"]
    V02 --> MSGP
  end
  subgraph App["App Cliente"]
    CTA["Cuenta › Red"] --> V03["CRE-V03 Mi vidriera"]
    CTA --> V07["CRE-V07 Mis chats con negocios"]
    V07 --> V08["CRE-V08 Conversación"]
    V03 --> V06b["CRE-V06 Tiendas bloqueadas"]
  end
  subgraph Publico["Red pública"]
    V05["CRE-V05 /@alias sección Creador"]
  end
  subgraph Consola["Consola de plataforma"]
    V09["CRE-V09 Moderación (PENDIENTE)"]
  end
  V03 -. "ver cómo se ve" .-> V05
  V01 -. "ver su vidriera" .-> V05
```

### 27.2 Flujo de navegación (encontrar y contactar)

```mermaid
flowchart LR
  A["Panel › Red › Creadores"] --> B["Filtrar rubro y red"]
  B --> C{"¿Hay resultados?"}
  C -- No --> D["Vacío: probá con otra zona o rubro"]
  C -- Sí --> E["Elegir fila"]
  E --> F["Detalle a la derecha"]
  F --> G{"¿Toma propuestas?"}
  G -- No --> H["Contactar deshabilitado con aviso"]
  G -- Sí --> I["Contactar"]
  I --> J{"Respuesta"}
  J -- "200" --> K["Mensajes ?c=conversationId"]
  J -- "409 o 429" --> L["Mensaje de error en el detalle"]
  J -- "404" --> M["El creador ya no está visible"]
```

### 27.3 User journey

```mermaid
journey
  title Del creador que publica al comercio que contacta
  section Creador
    Activa la capacidad CREADOR: 4: Creador
    Completa datos, redes y servicios: 3: Creador
    Publica la vidriera: 5: Creador
  section Comercio
    Busca creadores de su rubro: 4: Comercio
    Compara vidrieras: 4: Comercio
    Guarda dos en favoritos: 4: Comercio
    Contacta a uno: 5: Comercio
  section Conversación
    El creador responde desde la App: 5: Creador
    Arreglan la propuesta: 4: Comercio, Creador
```

### 27.4 Wireflow de las operaciones principales

```mermaid
flowchart LR
  subgraph W1["CRE-V03 Mi vidriera"]
    S1["Estado y checklist"] --> S2["Quién sos"] --> S3["Mis redes"] --> S4["Qué ofrezco"] --> S5["Trabajos que hice"]
  end
  subgraph W2["CRE-V01 Creadores"]
    K["KPIs"] --> FB["Filtros"] --> T["Tabla 7 col"] --> DT["Detalle 5 col"]
  end
  S1 -- "Publicar" --> P["POST publicar"] --> S1
  DT -- "Contactar" --> CT["POST contactar"] --> MS["Mensajes"]
  DT -- "Estrella" --> FV["POST o DELETE favorito"] --> DT
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Lista: resultados
  Cargando --> Vacio: 0 resultados
  Cargando --> Error: falla la API
  Lista --> Detalle: elige fila
  Detalle --> Enviando: Contactar o Estrella
  Enviando --> Detalle: error 409 o 429
  Enviando --> Redirige: 200 Contactar
  Error --> Cargando: reintentar
  Vacio --> Cargando: cambia filtros
```

### CRE-V01 — Creadores (panel)

| Atributo | Especificación |
|---|---|
| Objetivo | Encontrar creadores y contactarlos |
| Proceso | P-CRE-02, P-CRE-03, P-CRE-05 |
| Actor y permiso | OWNER, ADMIN, VENDEDOR (`CREATORS_VIEW`); acciones con `CREATORS_MANAGE` |
| Entrada | Ítem «Red» del menú (`AppShell.tsx`) → `/panel/creadores` |
| Layout | Header global; `PageHeader` con eyebrow «Red», título «Creadores» y descripción; tabs Creadores · Favoritos; 4 KPIs; `FilterBar`; tabla a la izquierda y detalle a la derecha (`.ws-columns`, ≈61/39 en ≥ 1100 px); `Pagination` «Mostrando X–Y de N» |
| KPIs AS-IS | Creadores encontrados (total), Guardados en favoritos (total, link a Favoritos), Toman propuestas (en esta página), Con precio publicado (en esta página) (`_business.panel.creadores.tsx:217-220`) |
| KPIs v0.1 | Con código activo, propuestas pendientes, favoritos y ventas atribuidas del mes. Dependen de ATR (D-CRE-10) |
| Filtros | Búsqueda (alias, nombre, titular), Rubro (15), Red (6). Provincia y localidad existen en la API y no en la pantalla (D-CRE-10) |
| Tabla | Foto, nombre y @alias, titular, rubros, zona, redes con seguidores (los que da Instagram llevan una marca; los demás son declarados), «desde $» |
| Detalle | Nombre, titular, presentación, redes, servicios, trabajos; botones Contactar y ☆ Favorito; link «Ver su vidriera» |
| Acciones | Contactar (`intent=contactar`), Guardar o Quitar favorito (`intent=guardar|quitar`) |
| Validaciones | Botones solo con `CREATORS_MANAGE`; Contactar deshabilitado si no toma propuestas |
| Estados | Cargando; vacío «No encontramos creadores con esos filtros.»; error de API visible en el detalle; éxito de Contactar → redirige |
| Mensajes | Los de la API (`NO_ACEPTA_PROPUESTAS`, `LIMITE_CONTACTOS`) |
| Endpoints | `GET /red/creadores`, `GET /red/creadores/:alias`, `POST|DELETE …/favorito`, `POST …/contactar` |
| Eventos de negocio | `CreatorContacted`, `CreatorBookmarked` (PROPUESTOS) |
| Eventos PI | `CreatorSearched`, `CreatorShowcaseViewed` (PROPUESTOS) |
| Responsive y accesibilidad | Detalle debajo de la lista en pantallas chicas; filtros con `<label>`; botones deshabilitados con `aria-disabled` y explicación visible |
| Criterios de aceptación | (1) VENDEDOR ve la lista y no ve botones; (2) un creador que no toma propuestas muestra el aviso; (3) Contactar lleva a Mensajes con la conversación; (4) 429 muestra el mensaje del límite |

Flujo «Contactar»: clic en Contactar → el botón queda pendiente → `POST /red/creadores/:alias/contactar` → BR-CRE-009, 008, 013, 014 → Mensajería crea o reutiliza la conversación → `{ conversationId, nueva }` → redirige a `/panel/mensajes?c=…` → `CreatorContacted` si `nueva` (PROPUESTO).

### CRE-V02 — Favoritos (panel)

| Atributo | Especificación |
|---|---|
| Objetivo | Volver a los creadores guardados |
| Proceso | P-CRE-05 |
| Actor | Ídem CRE-V01 |
| Entrada | Tab Favoritos o el KPI «Guardados en favoritos» → `/panel/creadores/favoritos` |
| Layout | La misma pantalla que CRE-V01, con `favoritos=1` (el archivo reexporta la principal) |
| Estados | Vacío: «Todavía no guardaste creadores.» |
| Endpoints | `GET /red/creadores?favoritos=1` |
| Criterios | Un favorito de otro comercio nunca aparece; quitar funciona aunque el creador ya no sea visible |

### CRE-V03 — Mi vidriera (App Cliente)

| Atributo | Especificación |
|---|---|
| Objetivo | Armar, publicar y ocultar la vidriera |
| Proceso | P-CRE-01 |
| Actor | Creador con CREADOR ACTIVA |
| Entrada | Cuenta › Red › «Armar mi vidriera de creador» (`_customer.cuenta_.red.tsx:294`) → `/cuenta/red/vidriera` |
| Layout | Título «Mi vidriera»; sección Publicación (estado, lo que falta, Publicar u Ocultar, interruptor «Tomo propuestas»); sección «Mi Instagram» (conectar, o la tarjeta con Actualizar ahora y Desconectar); secciones «Quién sos como creador», «Mis redes», «Qué ofrezco», «Trabajos que hice» |
| Campos | Titular (≤80), presentación (≤1000), rubros (chips, máximo 3), redes (link y seguidores por red), servicios (título, formato, descripción, «desde $» o «a convenir», plazo), trabajos (link, título, marca) |
| Acciones | `datos`, `redes`, `servicio`, `servicio-activo`, `servicio-borrar`, `trabajo`, `trabajo-borrar`, `instagram-actualizar`, `instagram-desconectar`, `publicar`, `ocultar`; conectar es un link a `/cuenta/red/instagram`, que va a Instagram y vuelve |
| Validaciones | Longitudes en el formulario; dominios y límites en la API |
| Estados | «Mi Instagram» aparece con `INSTAGRAM_CONNECT_ENABLED=1` o si ya está conectado; con el permiso cortado ofrece conectarlo de nuevo. Sin capacidad → aviso y link a activarla; suspendida → aviso de soporte y solo Desconectar; éxito de publicar → «Tu vidriera ya se ve en tu perfil.»; ocultar → «Ocultamos tu vidriera.» |
| Endpoints | §24.1 |
| Eventos | `CreatorShowcasePublished`, `CreatorShowcaseHidden`, `CreatorShowcaseUpdated` (PROPUESTOS) |
| Accesibilidad | Cada sección con `aria-labelledby`; campos de redes con `aria-label` por red |
| Criterios | (1) Con algo faltante, Publicar muestra qué falta; (2) un link de acortador da el error junto al campo; (3) al ocultar, `/@alias` deja de mostrar la sección |

v0.1 separaba «Mi vidriera», «Editar vidriera», «Servicios» y «Portfolio» en CRE-V03..V06. El código los reúne en una sola página; se conserva la numeración V03 para la página y V04-V05 quedan **retiradas** (`DEPRECADO` como pantallas separadas). V06 se reasigna a Bloqueados.

### CRE-V05 — Sección Creador en `/@alias` (Red pública)

| Atributo | Especificación |
|---|---|
| Objetivo | Mostrar la vidriera a cualquiera |
| Entrada | `/@alias` (`[@].$alias.tsx`, componente `VidrieraCreador`) |
| Contenido | Titular, presentación, rubros, tarjeta del Instagram conectado, las demás redes con «declarados» y fecha, servicios con «desde $», trabajos |
| Estados | Sin vidriera publicada → la sección no aparece |
| Links | `rel="noopener noreferrer nofollow"` |
| Pendiente | v0.1 pedía el botón «Soy un comercio, quiero contactarlo» que lleve al panel o al alta de negocio. No está implementado (`PROPUESTO`) |

### CRE-V06 — Tiendas bloqueadas (App Cliente) — EXISTENTE (OR-B4-065)

| Atributo | Especificación |
|---|---|
| Objetivo | Ver y deshacer bloqueos |
| Entrada | «Tiendas bloqueadas» en la cuenta (`/cuenta/bloqueadas`), la misma lista del comprador, y «Bloquear» en CRE-V08 |
| Contenido | Nombre del comercio, fecha, Desbloquear |
| Endpoints | `GET /auth/comprador/bloqueos`, `GET|PUT|DELETE /auth/comprador/bloqueos/:slug` (EXISTENTE) |
| Criterios | El comercio bloqueado no recibe aviso; desbloquear lo vuelve a habilitar al instante |

### CRE-V07 — Mis chats con negocios (App Cliente)

| Atributo | Especificación |
|---|---|
| Objetivo | Ver las conversaciones abiertas por comercios |
| Entrada | «Mis chats con negocios» en Cuenta › Red, si la persona tiene CREADOR (activa o pausada) |
| Contenido | Fijados primero, sin leer, búsqueda por negocio; pestañas Todos, No leídos, Archivados, Destacados |
| Estados | Vacío: todavía ningún comercio te escribió; sin tiempo real (consulta periódica) |
| Endpoints | `GET /red/chats`, `GET /red/chats/destacados` |

### CRE-V08 — Conversación con un negocio (App Cliente)

| Atributo | Especificación |
|---|---|
| Objetivo | Responder al comercio |
| Contenido | Mensajes; el negocio habla como «el negocio»; enviar texto con clave de reintento; ⭐; encuestas; adjuntos; reacciones; fijar, archivar, silenciar (8 h, 1 semana, siempre) |
| Endpoints | §24.3 |
| Criterios | BR-CRE-015; un chat de otra persona → 404 |

### CRE-V09 — Moderación de vidrieras (consola) — PROPUESTO (D-CRE-12 A, aprobada 2026-12-28)

| Atributo | Especificación |
|---|---|
| Objetivo | Revisar denuncias y suspender o reactivar |
| Layout | Reutiliza la lista y el detalle de moderación de PRF (PRF-V06, PRF-V07) con un filtro «Creadores» |
| Acciones | Ocultar un servicio o trabajo, suspender la vidriera con motivo, reactivar |
| Eventos | `CreatorShowcaseSuspended`, `CreatorShowcaseReinstated` |

### CRE-V10 — Proponer código (drawer en CRE-V01) — PROPUESTO (ATR-001)

Abre ATR-V02 precargado con el creador. Espera a que exista Atribución.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura de eventos

El catálogo de §25 es la fuente. Hoy no se captura nada (D-CRE-09). Dos procesos se modelan como casos:

| Proceso PI | Caso (`process_instance_id`) | Actividades |
|---|---|---|
| `CRE.VIDRIERA` | `userId` del creador + número de ciclo (cada BORRADOR → PUBLICADO abre un ciclo) | Created, Updated, Published, Hidden, Suspended, Reinstated |
| `CRE.ENCUENTRO` | Par `(businessId, creatorUserId)` | ShowcaseViewed, Bookmarked, Contacted, ContactRejected; más adelante CodeProposed y CodeAccepted (ATR) y CampaignProposed (COL) |

`CreatorSearched` no tiene caso individual: se agrega por negocio y hora para medir demanda sin guardar cada consulta.

### 28.B Contrato canónico

| Campo | Valor en CRE |
|---|---|
| `tenant_id` | `businessId` en `CRE.ENCUENTRO`; `null` en `CRE.VIDRIERA` (dueño persona, D-RED-14) |
| `process_id` | `CRE.VIDRIERA` o `CRE.ENCUENTRO` |
| `process_instance_id` | §28.A |
| `process_version` | `1` |
| `activity_id` | Nombre del evento sin prefijo (`ShowcasePublished`) |
| `event_id` | uuid v7 generado al escribir el outbox |
| `entity_type` | `CreatorProfile`, `CreatorBookmark` o `Conversation` |
| `entity_id` | userId del creador, par o conversationId |
| `previous_state` / `current_state` | Estado de la vidriera (§21.1) o `null` |
| `occurred_at` | Momento de la transacción de negocio |
| `recorded_at` | Momento de escritura en el outbox |
| `actor_id` | userId del creador o de la persona del equipo; `SYSTEM` en la pausa automática |
| `correlation_id` | Id del pedido HTTP |
| `causation_id` | En `ShowcaseHidden` por pausa: el `event_id` de la pausa de capacidad (PRF) |
| `result` | `OK` o el código de rechazo (`NO_ACEPTA_PROPUESTAS`, `LIMITE_CONTACTOS`) |
| `source` | `api.network-profiles` o `api.messaging` |

Se distinguen: **eventos de dominio** (§25), **eventos de proceso** (este contrato, en el outbox), **logs técnicos** (Nest logger, sin datos personales) y **métricas de infraestructura** (latencias, §32).

### 28.C Casos de análisis

- Duración de BORRADOR a primera publicación y de cada ciclo publicado.
- Frecuencia: vidrieras publicadas por semana, búsquedas por negocio, contactos por día.
- Excepciones: `VIDRIERA_INCOMPLETA` por ítem faltante; `NO_ACEPTA_PROPUESTAS`; `LIMITE_CONTACTOS`, y cuánto tarda en resolverse (el creador vuelve a tomar propuestas, el negocio vuelve otro día).
- Reversiones: publicar → ocultar → publicar; favoritos que se quitan.
- Patrones por negocio, rubro y zona (nunca por persona del equipo).
- Variantes: ¿el comercio contacta directo o guarda primero?
- Cumplimiento: 0 vidrieras PUBLICADAS con perfil privado; 0 contactos a creadores bloqueados.
- Anomalías: picos de contactos de un negocio cerca del límite.
- Propias del dominio: embudo descubrir → ver → contactar → código → primera venta atribuida; rubros y zonas con más demanda (búsquedas) que oferta (vidrieras publicadas).

### 28.D Data Mining

| Caso | Uso | Cuidado |
|---|---|---|
| Detección de anomalías | Negocios que contactan masivamente (posible spam) | Alerta sobre el proceso del negocio, no sobre una persona (D-CASH-20) |
| Patrones recurrentes | Combinaciones rubro + red que terminan en contacto | Correlación, no causa |
| Clustering | Tipos de comercio según cómo buscan | Sin datos personales |
| Asociación | Tener precio publicado y recibir contactos | No se presenta como causa |
| Predicción de riesgo | Vidrieras que se ocultan al poco tiempo | Sin puntaje de personas: **no se rankea a creadores** (BR-CRE-011). Cualquier modelo sobre personas es decisión ética y legal pendiente |
| Predicción de tiempos | Tiempo hasta el primer contacto | Requiere al menos 3 meses de eventos |
| Retrabajo | Vidrieras que se editan muchas veces antes de publicar | Señal de UX, no de la persona |

### 28.E Process Mining

- **Discovery:** reconstruir `CRE.VIDRIERA` y `CRE.ENCUENTRO` desde el outbox.
- **Variantes:** caminos más frecuentes del encuentro.
- **Performance:** tiempos entre ver, guardar y contactar.
- **Conformance** contra los BPMN de §40: publicar sin el checklist completo, contactar a un creador que no toma propuestas o bloqueado.
- **Actividades omitidas:** ciclos sin `Published` (borradores abandonados).
- **Transiciones inesperadas:** `SUSPENDIDO → PUBLICADO` sin reactivación.
- **Cuellos de botella:** el ítem del checklist que más frena la publicación.

### 28.F Visualización

| Dónde | Qué |
|---|---|
| CRE-V01 (panel) | Solo KPIs operativos del negocio (§27, D-CRE-10) |
| CRE-V03 (App) | Lo que falta para publicar; más adelante, cuántos comercios vieron la vidriera (agregado, sin nombres) |
| Módulo PI | Embudos, variantes, conformidad y demanda por rubro y zona. CRE no es dueño de los modelos analíticos |

### 28.G Gobierno de datos

| Tema | Regla |
|---|---|
| Idempotencia | `event_id` único; Contactar solo emite con `nueva = true` |
| Orden y correlación | Por `process_instance_id` y `occurred_at`; `causation_id` en la pausa |
| Duplicados | Descartados por `event_id` en el consumidor |
| Eventos tardíos | Aceptados hasta 7 días; después se marcan |
| Retención | 13 meses (D-RED-16) |
| Calidad | Completitud de los campos del contrato verificada en tests |
| Multi-tenant | `CRE.ENCUENTRO` con `tenant_id`; `CRE.VIDRIERA` sin negocio y bajo la cerradura de persona |
| Auditoría | `PersonAuditLog` y `AuditLog` separados del outbox |
| Versionado | `process_version` y versión del payload |
| Reprocesamiento | Desde el outbox, sin efectos de negocio |
| Consistencia | El evento se escribe en la **misma transacción** que el cambio (outbox D2). Mientras D2 no exista, no se emite nada (D-CRE-09) |

## 29. Seguridad y aislamiento multi-tenant

- RLS de persona en las 6 tablas P y de negocio en `CreatorBookmark` (`20261218050000`, políticas `persona` y `negocio`). Probado por p52 en `shadow` y `enforce`.
- El negocio lee al creador solo por los puertos de lectura (R-RED-009).
- El negocio sale de la Membership activa y la persona de la sesión de comprador unida; ninguno viene del pedido.
- Un comercio nunca ve: email, teléfono, fecha de nacimiento, bloqueos (le aparece 404), ni qué otros comercios trabajan con el creador.
- Las filas del chat siguen siendo del negocio; la API verifica que la persona sea participante antes de operar (#600, #602).
- Links: lista blanca y `rel="noopener noreferrer nofollow"`.
- Instagram: permiso mínimo (`instagram_business_basic`, solo leer), token cifrado que no sale de la API, un valor al azar en el navegador para que nadie conecte su cuenta en la vidriera de otro, y 10 intentos por hora por persona.
- Frenos: 20 creadores nuevos por día por negocio (D-CRE-04); `RateLimit` por IP en las rutas `@Public` del chat del creador (#602).
- Fotos: se vuelven a dibujar en el servidor antes de guardarse, así no queda ubicación ni datos de la cámara (D-CRE-08). Al borrar el trabajo o la cuenta se borra el archivo.
- Moderación: pendiente (D-CRE-12).

## 30. Integridad transaccional y concurrencia

| Caso | Cómo se protege | Estado |
|---|---|---|
| Dos «Contactar» a la vez | Índice único parcial por par comercio–creador; las dos personas reciben la misma conversación | EXISTENTE |
| Pausar la capacidad con la vidriera publicada | Mismo lock y misma transacción (`hideShowcaseOnPause`) | EXISTENTE |
| Reemplazar la lista de redes | Transacción: borra y vuelve a crear (`creators.service.ts:178`) | EXISTENTE |
| Reordenar el portfolio | Transacción; exige todos los ids una vez | EXISTENTE |
| Publicar dos veces | `updateMany` con `estado in (BORRADOR, OCULTO)`: la segunda no cambia nada | EXISTENTE |
| Límite de 12 servicios con dos altas simultáneas | Conteo y alta no están en la misma transacción serializable: dos altas a la vez podrían dejar 13 | Riesgo R-CRE-04 (§37.1) |
| Evento y cambio de estado | Outbox en la misma transacción | PROPUESTO (D-CRE-09) |

## 31. Auditoría y trazabilidad

Hoy no hay auditoría de este módulo. Propuesta (D-CRE-09):

| Acción | Dónde | Código |
|---|---|---|
| Crear, publicar, ocultar, suspender, reactivar la vidriera | `PersonAuditLog` (D-PRF-07 A) | `CREADOR_VIDRIERA_*` |
| Bloquear o desbloquear un comercio | `PersonAuditLog` | `CREADOR_BLOQUEO`, `CREADOR_DESBLOQUEO` |
| Contactar | `AuditLog` del negocio | `CREADOR_CONTACTADO` |
| Guardar o quitar favorito | `AuditLog` del negocio | `CREADOR_FAVORITO_*` |
| Moderación | `PersonAuditLog` + registro de la consola | `CREADOR_VIDRIERA_SUSPENDIDA`, `…_REACTIVADA` |

La auditoría del negocio nunca guarda el bloqueo ni datos privados del creador.

## 32. Observabilidad y métricas

| Métrica | Tipo | Umbral |
|---|---|---|
| `cre_discovery_latency_ms` | Histograma por ruta | p95 < 400 ms con 10.000 vidrieras |
| `cre_contact_total{result}` | Contador | — |
| `cre_contact_limit_hits_total` | Contador | Alerta si un negocio llega 3 días seguidos |
| `cre_publish_rejected_total{faltan}` | Contador | — |
| `cre_showcase_published` | Gauge | — |
| Errores 5xx de `/red/creador*` y `/red/creadores*` | Contador | < 0,5 % |

Los logs no llevan email, teléfono ni contenido de mensajes.

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-CRE-01 | Descubrimiento p95 < 400 ms con 10.000 vidrieras: índices por rubro y zona, paginación de 20 | A verificar: no hay medición; `CreatorRubro` no tiene índice por `rubroId` solo |
| RNF-CRE-02 | Vidriera pública cacheable 60 s | PROPUESTO |
| RNF-CRE-03 | Fotos: 24 × 5 MB por creador, con el almacenamiento actual; medir en Rendimiento antes de abrir al público | PENDIENTE de medir |
| RNF-CRE-04 | Accesibilidad AA en CRE-V01, V03, V05, V07, V08 | Parcial: labels y `aria-label` presentes; sin auditoría |
| RNF-CRE-05 | Chat del creador sin tiempo real: consulta periódica | EXISTENTE; tiempo real PROPUESTO cuando Mensajería lo permita para la persona de la Red |

## 34. Testing y estrategia QA

| Nivel | Casos | Estado |
|---|---|---|
| Unit | Lista blanca por red, acortadores, límites, checklist (`creator-rules.spec.ts`) | EXISTENTE |
| Integración p52 | RLS persona y negocio en las tablas de creadores | EXISTENTE |
| Integración p53 | API del creador (7 casos) | EXISTENTE |
| Integración p54 | Descubrimiento: no muestra borradores, ocultas, suspendidas ni perfiles privados; bloqueado → 404; favoritos privados | EXISTENTE |
| Integración p55 | Persona de la Red en el chat, reacciones | EXISTENTE |
| Integración p56 | Contactar: conversación única, 409, 404, 429 | EXISTENTE |
| Integración p57 | Chat del creador desde la App | EXISTENTE |
| Unit y integración p59 | Instagram conectado: `instagram.client.spec.ts`; conectar, una cuenta por persona, lectura diaria, permiso cortado, desconectar, aviso de Meta y borrado de cuenta | EXISTENTE |
| Frontend | `tests/creator-chat.test.ts`, `tests/creadores-contactar.test.ts`, `tests/instagram-connect.test.tsx` | EXISTENTE |
| Frontend CRE-V01 y V03 | Estados, filtros, botones deshabilitados, checklist | PROPUESTO |
| Integración auditoría y outbox | Cada transición deja su fila y su evento en la misma transacción | PROPUESTO (D-CRE-09) |
| Concurrencia | Dos altas de servicio simultáneas no pasan el límite | PROPUESTO (R-CRE-04) |
| E2E | Un creador publica; un comercio lo encuentra, lo contacta y el creador responde | PROPUESTO (los PRs #604 y #605 dicen «no se probó en navegador») |

Todas las pruebas de integración corren en `shadow` y en `enforce`.

## 35. Criterios UAT

- [ ] Un creador arma su vidriera en menos de 10 minutos y la publica.
- [ ] Un comercio encuentra creadores gastronómicos y los contacta.
- [ ] El creador recibe el mensaje en la App y responde.
- [ ] Un creador que oculta su vidriera desaparece del descubrimiento al instante.
- [ ] Un VENDEDOR ve creadores pero no puede contactar ni guardar.
- [ ] Un comercio bloqueado no encuentra al creador ni recibe aviso.
- [ ] Un comercio que llega a 20 contactos nuevos ve el mensaje del límite.

## 36. Migración y compatibilidad

Entregado (v0.1 §14, todo aditivo y sin backfill):

| PR | Qué | Estado |
|---|---|---|
| #595 | Tablas P y N, `Rubro` con 15 filas, RLS | Mergeado |
| #596, #597 | API y App de la vidriera | Mergeados |
| #598, #599 | Descubrimiento y panel | Mergeados |
| #600–#606 | Chat con el creador (base, contactar, API y App del creador, reacciones, botón del panel) | Mergeados |

Pendiente, en PRs chicos y separados:

1. Auditoría y eventos (D-CRE-09): depende de `PersonAuditLog` (D-PRF-07) y del outbox de D2.
2. Fotos del portfolio (D-CRE-08): **hecho** (2027-01-02). No necesita migración: la tabla ya admitía `FOTO`.
3. Bloqueados en la App (D-CRE-11): hecho con OR-B4-065.
4. KPIs del panel y filtros de zona (D-CRE-10).
5. Moderación en la consola (D-CRE-12).
6. Integración con ATR cuando exista.

Compatibilidad: ningún cambio pendiente modifica contratos existentes; solo suma campos o rutas. Las vistas V04 y V05 de v0.1 quedan retiradas como pantallas separadas (están dentro de V03).

Nota documental: el código y los PRs #600–#606 llaman «D-CRE-03 B (chat completo para el creador)» a la solución implementada. En la tabla de v0.1, la opción **A** era «participante persona externa en el chat» y la **B** era «crear un `Cliente`». Lo implementado coincide con la descripción de A, más el chat completo del lado del creador, que el Owner decidió el 2026-12-17 según el cuerpo del PR #600. Este documento registra lo implementado y deja la etiqueta a confirmar por el Owner (§37.1, R-CRE-06). La reacción del creador con columna propia en `Reaction` fue decisión del Owner del 2026-12-18 (cuerpo del PR #603).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R-CRE-01 | Spam de comercios a creadores | Creadores abandonan | Límite diario (EXISTENTE), bloqueo (EXISTENTE), moderación (D-CRE-12) |
| R-CRE-02 | Seguidores declarados falsos | Comercios engañados | Rótulo «declarado» con fecha y, en Instagram, los números que da Instagram (EXISTENTE) |
| R-CRE-03 | Fotos con ubicación en el EXIF | Exposición del domicilio | Mitigado: `cleanPhoto` las quita, con prueba (D-CRE-08) |
| R-CRE-04 | Carrera en el límite de servicios | 13 servicios activos | Conteo dentro de transacción o CHECK diferido |
| R-CRE-05 | Sin auditoría ni eventos | No se puede reconstruir qué pasó | D-CRE-09 |
| R-CRE-06 | La etiqueta de D-CRE-03 no coincide entre v0.1 y el código | Confusión al leer decisiones | Confirmar con el Owner y unificar en el Decision Register |
| R-CRE-07 | KPIs del panel calculados sobre la página | Números que cambian al paginar | D-CRE-10 |
| R-CRE-08 | Nada probado en navegador (#604, #605) | Errores de pantalla en producción | E2E de §34 |

### 37.2 Decisiones

D-CRE-01..07: **APROBADAS** por el Owner el 2026-12-17, opción recomendada (tabla de v0.1, conservada).

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-CRE-01 | ¿Las tarifas son públicas? | A) Sí, «desde $» o «a convenir» · B) Solo para comercios logueados · C) Sin tarifas | **A** |
| D-CRE-02 | Taxonomía de rubros | A) Lista corta de plataforma (≈15), administrable · B) Rubros libres · C) Reutilizar las familias del catálogo | **A** |
| D-CRE-03 | ¿Cómo se contacta a un creador? | A) Chat de Wapsell con un participante «persona externa» (migración de mensajería) · B) Crear un Cliente · C) Solo sus redes | **A** (ver la nota de §36) |
| D-CRE-04 | Límite de contactos nuevos por comercio | A) 20 por día · B) Sin límite · C) 5 por día | **A** |
| D-CRE-05 | ¿Se verifican los seguidores? | A) No: declarados y rotulados · B) APIs de las redes · C) Revisión manual | **A**; **B para Instagram** desde el 2026-12-23 (OR-B4-061) |
| D-CRE-06 | ¿Qué links se aceptan? | A) https de una lista de dominios, sin acortadores · B) Cualquier link · C) Solo redes | **A** |
| D-CRE-07 | ¿El creador puede bloquear comercios? | A) Sí, y el comercio no se entera (404) · B) No | **A** |

D-CRE-08..13: **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso.

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-CRE-08 | ¿Cómo entran las fotos al portfolio? | Reusar el pipeline de fotos de producto y perfil, verificar que quite el EXIF de ubicación (y agregarlo si falta) y recién entonces habilitar la subida | Dejar el portfolio solo con links de forma permanente | Habilitar fotos ya con el pipeline actual, sin verificar el EXIF | **A — APROBADA 2026-12-28** |
| D-CRE-09 | ¿Cómo se registra lo que pasa en el módulo? | `PersonAuditLog` para la vidriera y los bloqueos, `AuditLog` del negocio para contactar y favoritos, y eventos por el outbox de D2 cuando exista | Solo `AuditLog` del negocio (contactar y favoritos); la vidriera sin auditoría | Nada hasta que exista D2 | **A — APROBADA 2026-12-28** |
| D-CRE-10 | ¿Qué KPIs muestra Red › Creadores? | Mantener los 4 actuales pero calculados sobre el total, no sobre la página, y sumar los filtros de provincia y localidad que ya acepta la API; los de Atribución entran cuando exista ATR | Mostrar ya los KPIs de Atribución en 0 hasta que exista | Dejarlo como está | **A — APROBADA 2026-12-28** |
| D-CRE-11 | ¿Dónde se ven y se deshacen los bloqueos? | Sección «Comercios bloqueados» en Mi vidriera y «Bloquear este comercio» en la conversación | Solo desde la conversación | Sin pantalla: solo la API | **A — APROBADA 2026-12-28** |
| D-CRE-12 | ¿Cuándo entra la moderación? | Antes de abrir la Red al público: denuncia desde la vidriera y cola en la consola, reutilizando la moderación de PRF | Ahora mismo, antes de cualquier otro incremento | Más adelante, con soporte suspendiendo a mano por pedido | **A — APROBADA 2026-12-28** |
| D-CRE-13 | ¿Cómo se ordena el descubrimiento? | Como hoy: rubro y zona filtran, y la vidriera actualizada más reciente va primero; el SSD se ajusta al código | Implementar el orden de v0.1: primero coincidencia de rubro, después zona, después reciente | Orden alfabético por alias | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Entidad | Endpoint | Vista | Test |
|---|---|---|---|---|---|---|
| BR-CRE-001 | D-RED-08, BR-PRF-004/010 | P-CRE-01, 06 | `CreatorProfile`, `UserCapability` | `/red/creador/*` | CRE-V03 | p53 (capacidad pausada → oculta) |
| BR-CRE-002 | v0.1 | P-CRE-01 | `CreatorProfile` | `POST …/publicar` | CRE-V03 | `creator-rules.spec.ts`, p53 |
| BR-CRE-004 | D-RED-02 | P-CRE-01 | `CreatorService` | `POST …/servicios` | CRE-V03 | No hay endpoint de cobro |
| BR-CRE-005 | D-RED-07 | P-CRE-01 | `CreatorPortfolioItem` | `POST …/portfolio` | CRE-V03 | p53 (links y fotos), `clean-photo.spec` |
| BR-CRE-006 | D-CRE-06 | P-CRE-01 | `CreatorSocialLink` | `PUT …/redes` | CRE-V03 | `creator-rules.spec.ts` |
| BR-CRE-008 | v0.1 | P-CRE-03 | `CreatorProfile` | `POST …/contactar` | CRE-V01 | p56 |
| BR-CRE-009 | D-CRE-07 | P-CRE-02, 03 | `TiendaBloqueada` | `GET|POST /red/creadores*` | CRE-V01 | p54, p56 |
| BR-CRE-010/011 | R-RED-005/009, D-CASH-20 | P-CRE-02 | `CreatorProfile` | `GET /red/creadores` | CRE-V01 | p54 |
| BR-CRE-012 | v0.1 | P-CRE-05 | `CreatorBookmark` | `…/favorito` | CRE-V02 | p52, p54 |
| BR-CRE-013 | D-CRE-04 | P-CRE-03 | `ConversationAssociation` | `POST …/contactar` | CRE-V01 | p56 |
| BR-CRE-014 | D-CRE-03 | P-CRE-03 | `ConversationAssociation` | `POST …/contactar` | CRE-V01 | p56 |
| BR-CRE-015 | #602 | P-CRE-04 | `ConversationParticipant` | `/red/chats/*` | CRE-V07, V08 | p57 |
| BR-CRE-003, 019 a 021 | D-CRE-05 B, OR-B4-061 | P-CRE-01 | `CreatorInstagram`, `CreatorSocialLink` | `/red/creador/instagram*`, `POST /red/instagram/baja` | CRE-V01, V03, V05 | `instagram.client.spec.ts`, p59, `instagram-connect.test.tsx` |

## 39. Diagramas de secuencia

### 39.1 Publicar la vidriera

```mermaid
sequenceDiagram
  actor C as Creador
  participant App as App Cliente
  participant API as CreatorsController
  participant S as CreatorsService
  participant DB as PostgreSQL (RLS persona)
  C->>App: Toca Publicar
  App->>API: POST /red/creador/vidriera/publicar
  API->>S: publish(userId)
  S->>DB: lee perfil (visibilidad, estado)
  alt perfil privado o inactivo
    S-->>App: 409 PERFIL_NO_PUBLICO
  else checklist incompleto
    S-->>App: 409 VIDRIERA_INCOMPLETA con faltan
  else listo
    S->>DB: updateMany estado PUBLICADO, publicadoAt
    Note over S,DB: PROPUESTO: PersonAuditLog y outbox en la misma transacción
    S-->>App: 200 vidriera
    App-->>C: Tu vidriera ya se ve en tu perfil
  end
```

### 39.2 Contactar

```mermaid
sequenceDiagram
  actor U as Persona del equipo
  participant P as Panel
  participant DC as CreatorDiscoveryController
  participant DS as CreatorDiscoveryService
  participant R as CreatorDirectoryReader
  participant M as MessagingService
  participant DB as PostgreSQL
  U->>P: Toca Contactar
  P->>DC: POST /red/creadores/:alias/contactar
  DC->>DS: contact(user, businessId, alias)
  DS->>R: visible(businessId, alias)
  alt oculto, bloqueado o inexistente
    DS-->>P: 404
  else no toma propuestas
    DS-->>P: 409 NO_ACEPTA_PROPUESTAS
  else visible
    DS->>M: openCreatorConversation(user, creatorUserId)
    M->>DB: busca la conversación CREATOR del par
    alt ya existe
      M-->>DS: conversationId, nueva false
    else más de 20 nuevos en 24 h
      M-->>DS: 429 LIMITE_CONTACTOS
    else nueva
      M->>DB: crea DIRECT y asociación CREATOR (índice único)
      M-->>DS: conversationId, nueva true
    end
    DS-->>P: 200
    P-->>U: Redirige a Mensajes
  end
```

### 39.3 Pausar la capacidad

```mermaid
sequenceDiagram
  actor C as Creador
  participant NP as NetworkProfilesService
  participant DB as PostgreSQL
  C->>NP: Pausa CREADOR
  NP->>DB: BEGIN, lock persona
  NP->>DB: UserCapability CREADOR a PAUSADA
  NP->>DB: hideShowcaseOnPause: PUBLICADO a OCULTO
  NP->>DB: COMMIT
  NP-->>C: Capacidad pausada, vidriera oculta
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-CRE-001-bpmn/CRE-vidriera.bpmn`](SSD-CRE-001-bpmn/CRE-vidriera.bpmn) | P-CRE-01, P-CRE-06 y P-CRE-08: armar, publicar, ocultar, pausa y moderación | Creador, Sistema, Plataforma | Conceptual, no ejecutable |
| [`SSD-CRE-001-bpmn/CRE-encontrar-contactar.bpmn`](SSD-CRE-001-bpmn/CRE-encontrar-contactar.bpmn) | P-CRE-02, P-CRE-03 y P-CRE-05: buscar, guardar y contactar | Comercio, Sistema, Creador | Conceptual, no ejecutable |

Los dos archivos tienen diagram interchange (`bpmndi`) y abren en un visor BPMN 2.0. Las tareas marcadas «PENDIENTE» en su nombre dependen de D-CRE-08..13.
