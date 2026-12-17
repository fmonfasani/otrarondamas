# SSD-PRF-001 — Perfiles de la Red y capacidades personales

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-PRF-001 (el archivo conserva el nombre `_v0.1`, como los demás SSD) |
| Versión | 0.3 (SSD integral, esqueleto `ssd-modulo`) — sucede a 0.2 |
| Estado | **DRAFT**. D-PRF-01..12 **APROBADAS** por el Owner (2026-12-17, opción recomendada; 07..12 en v0.3) (§37.2) |
| Fecha | 2026-12-17 |
| Módulo | N1 `network-profiles` (nuevo) |
| Se usa en | **App Cliente** (PWA, más adelante Android: la persona) y **Plataforma** (consola de Wapsell: moderación). El panel del negocio no cambia |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos de formato: SSD-CASH-001 y SSD-COL-001 |
| Depende de | SSD-RED-000 (reglas R-RED, decisiones aprobadas), SSD-IAM-002 (persona única, decisiones aprobadas) |
| Bloquea | SSD-CRE-001 (Creadores), SSD-JOB-001 (Trabajo), SSD-SOC-001 (Social) |
| Decisiones heredadas | D-RED-01 (Comunidad como área separada), D-RED-04 (privado por defecto), D-RED-05 (RLS por persona), D-RED-08 (18+), D-RED-11 (moderación de plataforma), D-RED-14 (outbox de D2 extendido), D-RED-16 (retención 13 meses), D-IAM2-04 (borrar la cuenta anonimiza) |
| AS-IS verificado | `origin/main` `0d165ee` (merge de #590), 2026-12-17 |
| BPMN | [`SSD-PRF-001-bpmn/`](SSD-PRF-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-17 | SSD compacto (17 secciones), decisiones D-PRF-01..06 aprobadas. Base de las tablas de #589 |
| 0.2 | 2026-12-17 | Evolución al esqueleto `ssd-modulo`: 40 secciones, AS-IS verificado tras #589, 7 vistas especificadas una por una, Process Intelligence, diagramas Mermaid, BPMN con DI y 6 decisiones nuevas `D-PRF-07..12`. Todo el contenido de 0.1 se conserva en la sección que le corresponde; las correcciones están marcadas |
| 0.3 | 2026-12-17 | El Owner aprueba D-PRF-07..12 con la opción sugerida (07 A, 08 B, 09 A, 10 A, 11 A, 12 A). Las secciones que dependían de ellas pasan de `PENDIENTE` a `PROPUESTO` con la opción elegida |

## 2. Resumen ejecutivo

Le da a cada persona de Wapsell **una cara pública opcional**: un **@alias**, una foto, una bio y una zona, además de las **capacidades** que habilita (creador, busco trabajo). Es la base de la que se cuelgan Creadores, Trabajo y Comunidad.

Analogía: es como la tarjeta de presentación de la persona. Al principio está guardada en el cajón (privada) y la persona decide cuándo la reparte. Las capacidades son como los sellos de la tarjeta («Hago contenido», «Busco trabajo»): se ponen y se sacan, pero la tarjeta es una sola.

Dónde está hoy:
- **Datos:** las tres tablas y la cerradura por persona ya existen (#589, `EXISTENTE`).
- **Servicio, API y pantallas:** no existen (`PROPUESTO`).
- **Tres huecos encontrados al verificar el código**, que pasan a decisión:
  1. `AuditLog` exige `businessId`, y un perfil no pertenece a ningún negocio (D-PRF-07).
  2. Borrar la cuenta hoy borra el `User`, y las tablas del perfil lo impiden con `Restrict` (D-PRF-09).
  3. Con la cerradura por persona, nadie puede ver si un alias lo usa o lo reserva otra persona (D-PRF-08).
- **Los tres quedaron resueltos** por el Owner el 2026-12-17: tabla `PersonAuditLog` (D-PRF-07 A), `AliasAvailabilityPort` (D-PRF-08 B) y borrado del perfil dentro de la transacción del borrado de cuenta (D-PRF-09 A).

## 3. Contexto del negocio

Wapsell es un solo producto con dos superficies. La Red agrega a la App Cliente lo que hace falta para que una persona sea algo más que compradora: creadora de contenido, candidata a un trabajo y, más adelante, miembro de una comunidad. Todas esas capacidades necesitan lo mismo: una identidad pública, elegida por la persona, separada de sus datos privados (email, teléfono, dirección).

Ley 25.326 de datos personales: el perfil nace privado, publicarlo requiere consentimiento explícito y borrarlo debe anonimizar (SSD-RED-000 §13).

## 4. Problema y objetivos

**Problema:** hoy una persona solo existe como `User` (staff) o `Comprador` (cliente). No hay forma de mostrarse ante otros ni de declarar «hago contenido» o «busco trabajo». Sin eso, CRE, JOB y SOC no tienen dónde apoyarse.

| ID | Objetivo | Medida |
|---|---|---|
| O-PRF-01 | Que una persona unida cree su perfil en menos de 2 minutos | Mediana desde la primera visita a PRF-V01 hasta `ProfileCreated` |
| O-PRF-02 | Que nada se publique sin consentimiento | 0 perfiles `PUBLICO` sin `publicadoAt` (control de conformidad, §28.E) |
| O-PRF-03 | Que ninguna respuesta pública filtre datos privados | Test de §34 en CI |
| O-PRF-04 | Que CRE, JOB y SOC lean capacidades sin tocar las tablas | Solo por `CapabilityPort` (§23) |

KPIs de producto (de v0.1): perfiles creados y publicados por semana; proporción publicados sobre creados; capacidades activas por tipo; suspensiones.

## 5. Alcance funcional y exclusiones

**Incluye:**
- crear, editar, publicar y ocultar el perfil;
- elegir el @alias y cambiarlo con límites;
- la foto, reutilizando la foto de perfil existente (D-PRF-05);
- activar y pausar las capacidades CREADOR y CANDIDATO;
- la vista pública del perfil;
- suspensión por la plataforma (moderación, D-RED-11);
- el borrado, que anonimiza;
- el aislamiento por persona (RLS `app.user_id`).

**Excluye** (cada cosa va en su SSD):
- servicios y portfolio del creador (CRE-001);
- curriculum (JOB-001);
- seguidores y publicaciones (SOC-001);
- reputación (REP-001);
- perfiles de comercios, porque la tienda ya existe (`Empresa.slug`);
- verificación de identidad con ARCA (D-PRF-02 la deja para quien cobre honorarios, más adelante);
- el botón «Denunciar» (D-RED-11): v0.1 no lo incluía y SSD-CRE-001 lo pone en la vidriera del creador. Si PRF-V05 también lo lleva queda **A verificar**; acá la plataforma suspende después de su revisión.

## 6. Actores, roles y permisos

| Actor | Puede | Permiso |
|---|---|---|
| Persona unida (`Comprador.userId` o staff) | Ver y editar su perfil, publicarlo u ocultarlo, activar capacidades | Ser la persona del token. No hay permiso canónico: es su propio dato |
| Persona **sin unir** (C3 de SSD-IAM-002) | Nada de esta Red: recibe `409 IDENTIDAD_SIN_UNIR` (BR-IAM2-004) | — |
| Cualquiera, incluso anónimo | Ver un perfil **público** y solo sus campos públicos | Ninguno |
| Plataforma | Buscar perfiles, suspender o reactivar un perfil o una capacidad, con motivo | `PLATFORM_MODERATE` (`PROPUESTO`; hoy existen `PLATFORM_BUSINESSES_VIEW`, `PLATFORM_BUSINESSES_MANAGE`, `PLATFORM_SUPPORT_ACCESS` y `PLATFORM_DESIGN_MANAGE`, `apps/api/src/authorization/canonical-permissions.ts:87-92`) |
| Sistema (borrado de cuenta) | Borrar el perfil y sus capacidades dentro de la transacción del borrado, dejando el alias reservado | D-PRF-09 A |

## 7. Contexto del dominio y DDD

- **Subdominio:** de soporte para la Red. No es el corazón del ERP, pero todo lo de la Red depende de él.
- **Lenguaje ubicuo:** perfil, alias, publicar, ocultar, capacidad, pausar, suspender, anonimizar.
- **Agregado raíz:** `NetworkProfile` (por persona, 0..1). `UserCapability` es un agregado aparte porque otros módulos (CRE, JOB) dependen de su estado y ese estado cambia sin tocar el perfil.
- **Invariantes:** un alias por persona, único en la plataforma; nada público sin consentimiento; nada personal en lo público.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  IAM["Identidad (IAM-001/002)<br/>User, Comprador.userId"] -->|"Conformist: persona del token"| PRF["network-profiles<br/>(PRF-001)"]
  PHOTO["profile-photo<br/>(EXISTENTE)"] -->|"Shared kernel: User.foto*"| PRF
  PRF -->|"Open host: CapabilityPort"| CRE["Creadores (CRE-001)"]
  PRF -->|"Open host: CapabilityPort"| JOB["Trabajo (JOB-001)"]
  PRF -->|"Published language: profiles.*"| SOC["Social (SOC-001)"]
  PRF -->|"PublicProfilePort"| EXP["Explorer"]
  PLT["Consola de plataforma"] -->|"Customer/Supplier: moderación"| PRF
  PRF -->|"Eventos (D-RED-14)"| PI["Process Intelligence"]
```

| Relación | Patrón | Estado |
|---|---|---|
| IAM → PRF | Conformist: PRF toma la persona del token y no la redefine | Token `EXISTENTE`; resolución de la persona del comprador `PROPUESTO` |
| profile-photo ↔ PRF | Shared kernel: una sola foto (D-PRF-05) | Servicio de fotos `EXISTENTE` |
| PRF → CRE / JOB | Open host service: `CapabilityPort.isActive(userId, tipo)`, de solo lectura | `PROPUESTO` |
| PRF → SOC / Explorer | Published language (eventos) + `PublicProfilePort` | `PROPUESTO` |
| Plataforma → PRF | Customer/Supplier: la consola llama a la API de moderación | `PROPUESTO` |

## 9. Dependencias con otros dominios

| Dominio | Qué necesita PRF | Estado |
|---|---|---|
| IAM-002 | Que la persona del comprador esté unida (`Comprador.userId`, `apps/api/prisma/schema.prisma:2627`) | Campo `EXISTENTE`; el resto de IAM-002 según su SSD |
| profile-photo | Foto del `User` (`apps/api/src/profile-photo/profile-photo.service.ts:74-108`) | `EXISTENTE` |
| Process Platform D2 | Outbox para eventos de persona (D-RED-14 A) | `PENDIENTE` de construir; mientras tanto, sin eventos (D-PRF-10 A) |
| Auditoría | Registro de cambios sin negocio | `PROPUESTO`: tabla `PersonAuditLog` (D-PRF-07 A) |
| Borrado de cuenta (`comprador.service.ts`) | Borrar perfil y capacidades antes de borrar el `User` | `PROPUESTO` (D-PRF-09 A) |
| Tiendas (`Empresa.slug`) | Lista de slugs para reservar alias (D-PRF-04) | Slug `EXISTENTE` |

## 10. Glosario

| Término | Definición |
|---|---|
| Persona | Un `User`. El comprador llega a ser persona cuando su `Comprador.userId` está unido (IAM-002) |
| Perfil de la Red | Fila `NetworkProfile` de la persona. Hay 0 o 1 |
| @alias | Nombre público único, en minúsculas, que forma la dirección `wapsell.com/@alias` (D-PRF-01) |
| Publicar / ocultar | Pasar la visibilidad a `PUBLICO` o `PRIVADO` |
| Capacidad | Sello que la persona activa: `CREADOR` o `CANDIDATO` |
| Pausar | Ocultar una capacidad sin perder sus datos |
| Suspender | Acción de la plataforma sobre un perfil o una capacidad, con motivo |
| Anonimizar | Vaciar los datos del perfil cuando se borra la cuenta (D-IAM2-04) |
| Reserva de alias | Período de 90 días en que un alias dejado sigue apartado (D-PRF-03) |

## 11. Procesos AS-IS

No existe ningún proceso de perfil. Lo que hay hoy, verificado en código:

| Hecho | Evidencia | Clasificación |
|---|---|---|
| `User` tiene nombre y foto (`fotoUrl`, `fotoKey`, `fotoPropia`, `fotoOrigenUrl`) | `apps/api/prisma/schema.prisma:1749` (`model User`) | EXISTENTE |
| La foto de perfil ya tiene servicio, subida y versiones | `apps/api/src/profile-photo/profile-photo.service.ts:74-108`; ruta `_customer.cuenta_.foto.tsx` | EXISTENTE |
| Las tres tablas de la Red existen con CHECKs y RLS por `app.user_id` | `apps/api/prisma/migrations/20261218040000_perfiles_red/migration.sql`; `schema.prisma:3436-3484` (#589) | EXISTENTE |
| El RLS de persona se habilita pero **no se fuerza** (sin `FORCE`), igual que las demás tablas: el rol dueño corre las migraciones, `wapsell_app` queda limitado y `wapsell_system` lo salta. **Corrige v0.1 §6**, que pedía `FORCE` | Comentario al inicio de la migración de #589 | EXISTENTE |
| Cliente limitado a una persona: `PersonScopedPrismaService.forPerson(userId)` hace `set_config('app.user_id', …, true)` por operación o una vez por transacción interactiva, y rechaza las transacciones por lote | `apps/api/src/prisma/person-context.ts:11-61`; `person-scoped-prisma.service.ts`; exportado en `prisma.module.ts` | EXISTENTE |
| RLS por negocio, el modelo que se copió: `set_config('app.business_id', id, true)` en cada transacción | `apps/api/src/prisma/business-context.ts:14`; `prisma/migrations/20261125010000_rls_por_negocio/` | EXISTENTE |
| Tests de aislamiento de las tablas: A no lee ni escribe a B; sin persona fijada no se ve nada; el alias es único aunque la otra fila no se vea; `Restrict` impide borrar un `User` con perfil | `apps/api/test/integration/p50-perfiles-red-rls.integration-spec.ts` | EXISTENTE |
| `wapsell_app` y `wapsell_system` tienen `SELECT/INSERT/UPDATE/DELETE` en todas las tablas | `apps/api/prisma/db-roles/grants.sql:7` | EXISTENTE |
| No hay servicio, controlador ni pantalla de perfiles | Búsqueda de `NetworkProfile` en `apps/api/src`: solo el comentario de `person-context.ts` | — |
| `AuditLog.businessId` es obligatorio | `schema.prisma:102-104` | EXISTENTE → conflicto, resuelto por D-PRF-07 A |
| Borrar la cuenta anonimiza los datos del comprador (`DELETED_CUSTOMER`) y borra su `User` si no trabaja en ningún negocio (BR-IAM2-009) | `apps/api/src/auth/comprador/comprador.service.ts:29` y `:848` (`tx.user.deleteMany`); ruta `cuenta_.eliminar.tsx` | EXISTENTE → conflicto con `Restrict`, resuelto por D-PRF-09 A |
| Las tiendas tienen dirección pública `Empresa.slug @unique` | `schema.prisma` (`model Empresa`); ruta `_customer.tienda_.$slug.tsx` | EXISTENTE |
| Lista de provincias en código; Georef solo geocodifica direcciones. **Corrige v0.1 §9.1**, que decía «zona (Georef existente)» | `apps/api/src/auth/signup-catalog.ts:30` (`PROVINCIAS`); `apps/api/src/negocio/georef.service.ts:41` (`find`) | EXISTENTE → D-PRF-12 A |
| El avatar del encabezado de la App Cliente lleva a «Mi cuenta» | `_customer.explorar.tsx:87`, `_customer.tiendas.tsx:110` | EXISTENTE |
| El limitador de uso del API cuenta por actor, no por IP, porque todo llega por el servidor de Remix | `apps/api/src/common/rate-limit/rate-limit.ts:13-21` | EXISTENTE → §33 |
| `PLATFORM_MODERATE` no existe | `canonical-permissions.ts:87-92` | PROPUESTO |
| El código de error `IDENTIDAD_SIN_UNIR` no existe todavía | Búsqueda en `apps/api/src` | PROPUESTO (lo define IAM-002) |
| PI reconstruye event logs desde tablas y `AuditLog` (`order-event-log.ts`, `cash-event-log.ts`, …) y los corre `process-check.cli.ts` | `apps/api/src/process-intelligence/`; `process-check.cli.ts:32-38` | EXISTENTE (patrón) |
| `ProcessOutbox` no existe | Búsqueda en `schema.prisma` | PENDIENTE (D2) |

## 12. Procesos TO-BE

```mermaid
flowchart TD
  A([Persona entra a «Mi perfil en la Red»]) --> B{¿Identidad unida?}
  B -- No --> B1[Tarjeta de IAM-002: unir la cuenta] --> Z1([Fin])
  B -- Sí --> C{¿Tiene perfil?}
  C -- No --> D[PRF-V02: crear perfil con @alias] --> E[Guardar PRIVADO]
  C -- Sí --> F[PRF-V01: ver su perfil]
  E --> F
  F --> G{¿Qué hace?}
  G -- Publicar --> H[PRF-V03: consentimiento] --> I[PUBLICO + publicadoAt]
  G -- Ocultar --> J[PRIVADO]
  G -- Capacidad --> K{¿18 o más?}
  K -- Sí --> L[Capacidad ACTIVA]
  K -- No --> M[403 EDAD_INSUFICIENTE]
  G -- Editar --> D
  I --> F
  J --> F
  L --> F
```

El BPMN conceptual del ciclo de vida, con los carriles Persona, Sistema y Plataforma, está en §40.

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Subprocesos | Estado |
|---|---|---|---|
| PR-PRF-01 | Crear perfil | Verificar identidad unida · Elegir alias · Guardar PRIVADO | PROPUESTO |
| PR-PRF-02 | Editar perfil | Cambiar alias (límite y reserva) · Nombre, bio, zona, fecha de nacimiento | PROPUESTO |
| PR-PRF-03 | Publicar y ocultar | Consentimiento · Registrar `publicadoAt` | PROPUESTO |
| PR-PRF-04 | Gestionar capacidades | Activar (18+) · Pausar · Reanudar | PROPUESTO |
| PR-PRF-05 | Ver perfil público | Resolver alias · Filtrar campos públicos · 404 indistinguible | PROPUESTO |
| PR-PRF-06 | Moderar | Buscar · Suspender con motivo · Reactivar | PROPUESTO |
| PR-PRF-07 | Anonimizar al borrar la cuenta | Dentro del borrado de IAM-002 (D-PRF-09 A) | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Escenario principal | Alternativos |
|---|---|---|---|---|
| UC-PRF-01 | Crear mi perfil | Persona | Elige `@juana.cocina`, nombre «Juana», bio; queda privado | Alias en uso → sugerencias; sin unir → tarjeta de IAM-002 |
| UC-PRF-02 | Publicar mi perfil | Persona | Marca el consentimiento y publica; recibe el link | Falta alias o nombre → `PERFIL_INCOMPLETO` |
| UC-PRF-03 | Ocultar mi perfil | Persona | Toca Ocultar; el link da 404 | — |
| UC-PRF-04 | Cambiar mi alias | Persona | Cambia a `@juanacocina`; el anterior queda reservado 90 días | Menos de 30 días desde el último cambio → `ALIAS_CAMBIO_RECIENTE` |
| UC-PRF-05 | Activar «Hago contenido» | Persona | Con fecha de nacimiento cargada y 18+, queda ACTIVA | Menor → `EDAD_INSUFICIENTE`; suspendida → `CAPACIDAD_SUSPENDIDA` |
| UC-PRF-06 | Pausar una capacidad | Persona | Se oculta en búsquedas; los datos de CRE y JOB quedan | — |
| UC-PRF-07 | Ver un perfil | Anónimo | Abre `/@juana.cocina` y ve los campos públicos | Privado, suspendido o inexistente → mismo 404 |
| UC-PRF-08 | Suspender un perfil | Plataforma | Busca el alias y suspende con motivo; la persona ve el motivo | Reactivar → vuelve a PRIVADO |
| UC-PRF-09 | Borrar la cuenta | Persona | El perfil y sus capacidades se borran y el alias queda reservado sin dueño | D-PRF-09 A |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios de aceptación |
|---|---|---|
| US-PRF-01 | Como persona, quiero un perfil privado para prepararlo antes de mostrarlo | Se crea con `visibilidad = PRIVADO`; nadie más lo ve (404) |
| US-PRF-02 | Como persona, quiero elegir mi @alias y saber al instante si está libre | Respuesta de disponibilidad en menos de 300 ms; mensaje por regla (formato, en uso, reservado) |
| US-PRF-03 | Como persona, quiero publicar mi perfil sabiendo qué se va a ver | El modal muestra los campos públicos de §20.3; sin el checkbox el botón queda deshabilitado |
| US-PRF-04 | Como persona, quiero activar «Hago contenido» | Solo con 18+; activarla no publica el perfil (BR-PRF-005) |
| US-PRF-05 | Como visitante, quiero ver el perfil de alguien sin registrarme | `/@alias` responde sin sesión y sin datos privados |
| US-PRF-06 | Como moderador, quiero suspender un perfil con motivo | Requiere `PLATFORM_MODERATE` y un motivo de 10 a 500 caracteres; queda registrado |
| US-PRF-07 | Como persona, quiero que al borrar mi cuenta no quede nada mío visible | Perfil anonimizado y 404 público en la misma transacción del borrado |

## 16. Reglas de negocio

| ID | Regla | Origen | Estado |
|---|---|---|---|
| BR-PRF-001 | El perfil nace **PRIVADO**. Publicarlo es un acto explícito con consentimiento («Tu perfil se va a ver en Wapsell»), que se registra con `publicadoAt` y en la auditoría (D-PRF-07) | D-RED-04 | Default `PRIVADO` EXISTENTE (migración); el acto PROPUESTO |
| BR-PRF-002 | Alias: 3 a 30 caracteres, `[a-z0-9._]`, sin empezar ni terminar en punto, sin `..`, guardado en minúsculas, único y sin estar reservado | D-PRF-03 | CHECK y único EXISTENTES; reservados PROPUESTO |
| BR-PRF-003 | El alias se puede cambiar como máximo cada 30 días; el anterior queda reservado 90 días para la misma persona | D-PRF-03 | PROPUESTO (columnas `aliasCambiadoAt` y tabla `AliasHistorial` EXISTENTES) |
| BR-PRF-004 | **18 años o más** para activar CREADOR o CANDIDATO, con la fecha de nacimiento declarada y la aceptación de términos | D-RED-08, D-PRF-02 A | PROPUESTO |
| BR-PRF-005 | Activar una capacidad **no publica** el perfil. Una capacidad activa con perfil privado no aparece en búsquedas | D-RED-04 | PROPUESTO |
| BR-PRF-006 | Un perfil SUSPENDIDO o una capacidad SUSPENDIDA solo lo reactiva la plataforma. La persona ve el motivo | D-RED-11 | PROPUESTO |
| BR-PRF-007 | Un perfil privado, suspendido o anonimizado devuelve **404** a terceros, con el mismo cuerpo que uno inexistente | R-RED-005 | PROPUESTO |
| BR-PRF-008 | Borrar la cuenta borra el perfil y sus capacidades en la misma transacción; el alias queda reservado 90 días en `AliasHistorial` sin `userId` (columna opcional nueva) y después se libera | D-IAM2-04, D-PRF-09 A | PROPUESTO |
| BR-PRF-009 | El perfil no expone email, teléfono, DNI, dirección, fecha de nacimiento ni `userId`, nunca | R-RED-009 | PROPUESTO |
| BR-PRF-010 | Pausar una capacidad la oculta en búsquedas sin perder sus datos (los de CRE y JOB) | — | PROPUESTO |
| BR-PRF-011 | Activar una capacidad exige tener perfil con la fecha de nacimiento cargada, porque la fecha vive en `NetworkProfile` | Modelo de #589 | PROPUESTO (nueva en v0.2) |
| BR-PRF-012 | Un alias no puede ser igual al `slug` de una tienda, salvo que la persona sea dueña de esa tienda | D-PRF-04 A | PROPUESTO (nueva en v0.2; antes era una nota) |
| BR-PRF-013 | Ningún endpoint de persona acepta `userId` del cliente: la persona sale del token | R-RED-008 | PROPUESTO (nueva en v0.2; antes era una nota) |

Alias reservados (lista en código, `PROPUESTO`): `wapsell`, `admin`, `soporte`, `tienda`, `panel`, `api`, `ayuda`, más los `slug` de tiendas existentes (BR-PRF-012).

## 17. Validaciones y excepciones

| Código | HTTP | Cuándo | Recuperación en pantalla |
|---|---|---|---|
| `IDENTIDAD_SIN_UNIR` | 409 | Comprador sin `userId` | Tarjeta de IAM-002 con «Unir mi cuenta» (`_customer.cuenta_.unir.tsx`, EXISTENTE) |
| `ALIAS_INVALIDO` | 400 | Falla BR-PRF-002 | Mensaje junto al campo con la regla que falló |
| `ALIAS_EN_USO` | 409 | Alias tomado o reservado por otra persona | Sugerir variantes (`@alias1`, `@alias.ok`) |
| `ALIAS_CAMBIO_RECIENTE` | 429 | Menos de 30 días desde `aliasCambiadoAt` | Muestra la fecha desde la que puede cambiarlo |
| `CONSENTIMIENTO_REQUERIDO` | 400 | `consentimiento` distinto de `true` | El modal no deja enviar sin el checkbox |
| `PERFIL_INCOMPLETO` | 409 | Publicar sin alias o sin nombre visible | Lleva a PRF-V02 con el campo marcado |
| `PERFIL_REQUERIDO` | 409 | Activar capacidad sin perfil o sin fecha de nacimiento (BR-PRF-011) | Lleva a PRF-V02 |
| `EDAD_INSUFICIENTE` | 403 | Menor de 18 (BR-PRF-004) | «Tenés que ser mayor de 18» |
| `CAPACIDAD_SUSPENDIDA` | 409 | La plataforma la suspendió | Muestra el motivo |
| `PERFIL_SUSPENDIDO` | 409 | Publicar o editar un perfil suspendido | Muestra el motivo |
| `RATE_LIMITED` | 429 | Límite de uso (§33) | «Probá de nuevo en un momento» |
| — | 404 | Perfil público no visible | «Este perfil no existe o no es público» |

Validaciones de campos: `nombreVisible` de 1 a 60 y `bio` hasta 280 (ambas con CHECK EXISTENTE), `zonaProvincia` de la lista `PROVINCIAS`, `fechaNacimiento` en el pasado y no anterior a 1900, motivo de moderación de 10 a 500.

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class NetworkProfile {
    +userId
    +alias
    +visibilidad
    +estado
    +crear(alias, nombre)
    +cambiarAlias(nuevo)
    +publicar(consentimiento)
    +ocultar()
    +suspender(motivo)
    +reactivar()
    +anonimizar()
  }
  class UserCapability {
    +tipo
    +estado
    +activar(edad)
    +pausar()
    +suspender(motivo)
  }
  class AliasHistorial {
    +alias
    +liberaAt
  }
  class CapabilityPort {
    <<interface>>
    +isActive(userId, tipo)
  }
  class PublicProfilePort {
    <<interface>>
    +byAlias(alias)
  }
  NetworkProfile "1" --> "0..*" AliasHistorial : deja
  NetworkProfile ..> UserCapability : misma persona
  CapabilityPort ..> UserCapability : lee
  PublicProfilePort ..> NetworkProfile : lee campos públicos
```

- `NetworkProfile` y `UserCapability` comparten la persona pero son agregados separados (§7).
- `AliasHistorial` no tiene vida propia: lo escriben `cambiarAlias` y `anonimizar`.

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño (R-RED-006) | Restricciones | Estado |
|---|---|---|---|
| `NetworkProfile` | **P** — persona | PK `userId`; `alias` único; CHECKs de formato, largos, `visibilidad` y `estado`; FK a `User` con `Restrict` | EXISTENTE (#589) |
| `UserCapability` | **P** | Único `(userId, tipo)`; CHECKs de `tipo` y `estado`; FK `Restrict` | EXISTENTE (#589) |
| `AliasHistorial` | **P** (la plataforma lo lee) | PK `alias`; CHECK de minúsculas; índice por `userId`; FK `Restrict`. Evita que alguien tome un alias recién liberado para hacerse pasar por otro | EXISTENTE (#589) |
| Auditoría de persona | **P** | Tabla `PersonAuditLog` (D-PRF-07 A) | PROPUESTO |

**Foto y nombre:** el perfil **no copia** la foto. Usa la del `User` (servicio existente, D-PRF-05). `nombreVisible` es aparte del `User.nombre`, porque el nombre real puede ser privado.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  User ||--o| NetworkProfile : "tiene (0..1)"
  User ||--o{ UserCapability : "habilita"
  User ||--o{ AliasHistorial : "reserva"
  NetworkProfile {
    text userId PK "FK User, onDelete Restrict"
    text alias UK "3-30, minúsculas"
    timestamp aliasCambiadoAt "nullable"
    text nombreVisible "1-60"
    text bio "0-280"
    text zonaProvincia "nullable"
    text zonaLocalidad "nullable"
    text visibilidad "PRIVADO o PUBLICO"
    text estado "ACTIVO, SUSPENDIDO o ANONIMIZADO"
    text suspensionMotivo "nullable"
    date fechaNacimiento "nullable, nunca pública"
    timestamp publicadoAt "nullable"
    timestamp createdAt
    timestamp updatedAt
  }
  UserCapability {
    text id PK "uuid"
    text userId FK "onDelete Restrict"
    text tipo "CREADOR o CANDIDATO"
    text estado "ACTIVA, PAUSADA o SUSPENDIDA"
    text motivo "nullable, solo plataforma"
    timestamp activadaAt
    timestamp updatedAt
  }
  AliasHistorial {
    text alias PK "minúsculas"
    text userId FK "onDelete Restrict"
    timestamp liberaAt "alta + 90 días"
    timestamp createdAt
  }
```

### 20.1 Diccionario: `NetworkProfile` (EXISTENTE)

| Campo | Tipo | Nulo | Default | Regla | Público |
|---|---|---|---|---|---|
| `userId` | text | No | — | PK, FK `User.id` | No |
| `alias` | text | No | — | BR-PRF-002, único | Sí |
| `aliasCambiadoAt` | timestamp | Sí | — | BR-PRF-003 | No |
| `nombreVisible` | text | No | — | 1-60 | Sí |
| `bio` | text | No | `''` | Hasta 280 | Sí |
| `zonaProvincia` | text | Sí | — | Lista `PROVINCIAS` (D-PRF-12 A) | Sí, si está |
| `zonaLocalidad` | text | Sí | — | Texto libre normalizado (D-PRF-12 A) | Sí, si está |
| `visibilidad` | text | No | `PRIVADO` | BR-PRF-001 | No |
| `estado` | text | No | `ACTIVO` | §21 | No |
| `suspensionMotivo` | text | Sí | — | Solo plataforma | No (solo la persona lo ve) |
| `fechaNacimiento` | date | Sí | — | BR-PRF-004 | **Nunca** |
| `publicadoAt` | timestamp | Sí | — | BR-PRF-001 | No |
| `createdAt` / `updatedAt` | timestamp | No | `now()` | — | Mes y año de `createdAt` |

### 20.2 Diccionario: `UserCapability` y `AliasHistorial` (EXISTENTES)

| Tabla.campo | Tipo | Regla |
|---|---|---|
| `UserCapability.tipo` | text | `CREADOR` · `CANDIDATO` |
| `UserCapability.estado` | text | `ACTIVA` · `PAUSADA` · `SUSPENDIDA` |
| `UserCapability.motivo` | text | Solo la plataforma lo escribe |
| `AliasHistorial.alias` | text | PK, minúsculas |
| `AliasHistorial.liberaAt` | timestamp | Fecha desde la que otra persona lo puede tomar |

### 20.3 Campos públicos (R-RED-009)

| Campo | Público | Notas |
|---|---|---|
| alias, nombreVisible, foto, bio | Sí | La foto sale del `User` (D-PRF-05) |
| zona (provincia y localidad) | Sí, si la persona la cargó | Nunca la dirección |
| capacidades activas | Sí, como insignia («Creador», «Busca trabajo») | Pausadas y suspendidas no |
| fecha de alta en la Red | Sí (mes y año) | |
| fecha de nacimiento, email, userId, motivo de suspensión | **No** | BR-PRF-009 |

## 21. Estados y transiciones

### 21.1 Perfil

```mermaid
stateDiagram-v2
  [*] --> Privado: crea perfil
  Privado --> Publico: publica (consentimiento)
  Publico --> Privado: oculta
  Privado --> Suspendido: plataforma
  Publico --> Suspendido: plataforma
  Suspendido --> Privado: plataforma reactiva
  Privado --> Anonimizado: borra cuenta
  Publico --> Anonimizado: borra cuenta
  Suspendido --> Anonimizado: borra cuenta
  Anonimizado --> [*]
```

Los estados del diagrama combinan dos columnas: `Privado` y `Publico` son `estado = ACTIVO` con su `visibilidad`; `Suspendido` y `Anonimizado` son valores de `estado`. Reactivar deja la visibilidad en `PRIVADO` para que la persona vuelva a publicar con consentimiento.

| Transición | Actor | Condición | Validaciones | Efectos | Evento | Auditoría (`PersonAuditLog`, D-PRF-07 A) |
|---|---|---|---|---|---|---|
| → Privado (crear) | Persona | Identidad unida, sin perfil | BR-PRF-002, 012 | Inserta la fila | `profiles.ProfileCreated` | `RED_PERFIL_CREADO` |
| Privado → Publico | Persona | `estado = ACTIVO` | Consentimiento, alias y nombre | `visibilidad`, `publicadoAt` | `profiles.ProfilePublished` | `RED_PERFIL_PUBLICADO` |
| Publico → Privado | Persona | `estado = ACTIVO` | — | `visibilidad` | `profiles.ProfileHidden` | `RED_PERFIL_OCULTADO` |
| → Suspendido | Plataforma | `PLATFORM_MODERATE` | Motivo de 10 a 500 | `estado`, `suspensionMotivo` | `profiles.ProfileSuspended` | `RED_PERFIL_SUSPENDIDO` |
| Suspendido → Privado | Plataforma | `PLATFORM_MODERATE` | — | `estado = ACTIVO`, `visibilidad = PRIVADO`, motivo nulo | `profiles.ProfileReinstated` | `RED_PERFIL_REACTIVADO` |
| → Anonimizado | Sistema (borrado de cuenta) | D-PRF-09 A: el perfil se borra y queda la reserva del alias | — | §36 | `profiles.ProfileAnonymized` | `RED_PERFIL_ANONIMIZADO` |

Cambios respecto de v0.1:
- La v0.1 emitía `ProfileHidden` con motivo para la suspensión. Esta versión separa `ProfileSuspended`, para que Process Mining distinga un acto de la persona de uno de la plataforma (§28).
- La v0.1 nombraba las acciones de auditoría `PERFIL_*` y `CAPACIDAD_*`. Esta versión usa `RED_<MODULO>_<HECHO>`, como pide SSD-RED-000 §14.

### 21.2 Capacidad

```mermaid
stateDiagram-v2
  [*] --> Activa: activa (18+)
  Activa --> Pausada: persona pausa
  Pausada --> Activa: persona reanuda
  Activa --> Suspendida: plataforma
  Pausada --> Suspendida: plataforma
  Suspendida --> Pausada: plataforma reactiva
```

| Transición | Actor | Validaciones | Evento | Auditoría |
|---|---|---|---|---|
| → Activa | Persona | BR-PRF-004, 011; no suspendida | `profiles.CapabilityActivated` | `RED_CAPACIDAD_ACTIVADA` |
| Activa → Pausada | Persona | — | `profiles.CapabilityPaused` | `RED_CAPACIDAD_PAUSADA` |
| Pausada → Activa | Persona | BR-PRF-004 otra vez | `profiles.CapabilityActivated` | `RED_CAPACIDAD_ACTIVADA` |
| → Suspendida | Plataforma | Motivo | `profiles.CapabilitySuspended` | `RED_CAPACIDAD_SUSPENDIDA` |
| Suspendida → Pausada | Plataforma | — | `profiles.CapabilityReinstated` | `RED_CAPACIDAD_REACTIVADA` |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Perfiles de la Red - Contexto
  Person(persona, "Persona", "Comprador unido o staff")
  Person(visitante, "Visitante", "Sin sesión")
  Person(moderador, "Moderador", "Staff de Wapsell")
  System(wapsell, "Wapsell", "API, App Cliente y consola")
  System_Ext(fotos, "Almacenamiento de fotos", "Servicio existente de fotos de perfil")
  Rel(persona, wapsell, "Crea, publica, activa capacidades")
  Rel(visitante, wapsell, "Ve /@alias")
  Rel(moderador, wapsell, "Suspende y reactiva")
  Rel(wapsell, fotos, "Lee la foto del User")
```

```mermaid
C4Container
  title Perfiles de la Red - Contenedores
  Person(persona, "Persona")
  Container(app, "App Cliente", "React Router (wapsell-remix), PWA", "Rutas _customer.*")
  Container(consola, "Consola de plataforma", "React Router", "Rutas _platform.*")
  Container(api, "API", "NestJS", "Módulo network-profiles")
  ContainerDb(db, "PostgreSQL", "RLS por app.user_id", "NetworkProfile, UserCapability, AliasHistorial")
  Rel(persona, app, "HTTPS")
  Rel(app, api, "JSON, token de persona")
  Rel(consola, api, "JSON, PLATFORM_MODERATE")
  Rel(api, db, "wapsell_app con forPerson; wapsell_system solo en los puertos del allowlist")
```

```mermaid
C4Component
  title network-profiles - Componentes
  Container_Boundary(mod, "apps/api/src/network-profiles") {
    Component(ctrl, "NetworkProfilesController", "NestJS", "/red/perfil, /red/capacidades, /red/alias")
    Component(pubctrl, "PublicProfileController", "NestJS", "/red/@/:alias, sin sesión")
    Component(modctrl, "ProfileModerationController", "NestJS", "/plataforma/red/perfiles")
    Component(svc, "NetworkProfilesService", "Reglas BR-PRF", "forPerson(userId)")
    Component(pubport, "PublicProfilePort", "Solo lectura", "Cliente de sistema, solo campos públicos")
    Component(aliasport, "AliasAvailabilityPort", "Solo lectura", "D-PRF-08 B")
    Component(capport, "CapabilityPort", "Solo lectura", "Para CRE y JOB")
  }
  Rel(ctrl, svc, "usa")
  Rel(pubctrl, pubport, "usa")
  Rel(modctrl, svc, "usa")
  Rel(svc, aliasport, "consulta")
```

## 23. Arquitectura backend

Estructura propuesta, siguiendo SSD-RED-000 §11.3 (`PROPUESTO`):

```
apps/api/src/network-profiles/
  network-profiles.module.ts        # importa PrismaModule y los puertos
  ports/capability.port.ts          # isActive(userId, tipo): CRE y JOB lo leen
  ports/public-profile.port.ts      # byAlias(alias): solo campos de §20.3
  ports/alias-availability.port.ts  # D-PRF-08 B
  dto/                              # class-validator; el alias se normaliza antes de validar
  network-profiles.controller.ts    # persona del token; nunca userId del cliente (BR-PRF-013)
  public-profile.controller.ts      # sin sesión, cacheable 60 s
  profile-moderation.controller.ts  # PLATFORM_MODERATE
  network-profiles.service.ts       # reglas; transacciones con PersonScopedPrismaService.forPerson()
apps/api/src/process-intelligence/profiles-event-log.ts  # PI (patrón EXISTENTE)
```

- **Resolución de la persona:** staff → `User.id` del token; comprador → `Comprador.userId`, y si es nulo, `409 IDENTIDAD_SIN_UNIR`.
- **Transacciones:** cada operación que cambia estado corre en una transacción interactiva de `forPerson`, que fija la persona una vez (`person-context.ts:34-53`). Las transacciones por lote las rechaza el cliente (`person-context.ts:40-44`).
- **Cliente de sistema:** solo `PublicProfilePort`, `AliasAvailabilityPort` (D-PRF-08 B) y el servicio de moderación, cada uno agregado a `system-client-allowlist.json` con justificación (R-RED-010). Esa lista «solo se achica» (ADR-DAT-019), así que cada agregado es una excepción que se justifica en su PR.
- **Chequeo de permiso** explícito en el controlador de moderación, en `shadow` y en `enforce` (patrón de pagos).

## 24. APIs, DTOs y contratos

Todas resuelven la persona del token (staff o comprador unido). Ninguna acepta `userId` del cliente. Estado de todas: `PROPUESTO`.

| Método y ruta | Permiso | Cuerpo y respuesta | Errores |
|---|---|---|---|
| `GET /red/perfil` | persona | → `ProfileDto` completo con capacidades, o `{ perfil: null }` | 409 `IDENTIDAD_SIN_UNIR` |
| `POST /red/perfil` | persona | `CreateProfileDto { alias, nombreVisible, bio?, zonaProvincia?, zonaLocalidad?, fechaNacimiento? }` → 201 `ProfileDto` | 400 `ALIAS_INVALIDO`, 409 `ALIAS_EN_USO`, 409 si ya tiene perfil |
| `PUT /red/perfil` | persona | `UpdateProfileDto` (todos opcionales) → `ProfileDto` | 400 `ALIAS_INVALIDO`, 409 `ALIAS_EN_USO`, 429 `ALIAS_CAMBIO_RECIENTE`, 409 `PERFIL_SUSPENDIDO` |
| `POST /red/perfil/publicar` | persona | `{ consentimiento: true }` → `ProfileDto` | 400 `CONSENTIMIENTO_REQUERIDO`, 409 `PERFIL_INCOMPLETO`, 409 `PERFIL_SUSPENDIDO` |
| `POST /red/perfil/ocultar` | persona | — → `ProfileDto` | — |
| `POST /red/capacidades/:tipo/activar` | persona | — → `CapabilityDto` | 403 `EDAD_INSUFICIENTE`, 409 `PERFIL_REQUERIDO`, 409 `CAPACIDAD_SUSPENDIDA` |
| `POST /red/capacidades/:tipo/pausar` | persona | — → `CapabilityDto` | — |
| `GET /red/alias/:alias/disponible` | persona | → `{ disponible: boolean, motivo?: 'FORMATO' \| 'EN_USO' \| 'RESERVADO' }` | 429 |
| `GET /red/@/:alias` | **público** | → `PublicProfileDto` (solo §20.3) | 404 indistinguible |
| `GET /plataforma/red/perfiles?alias=` | `PLATFORM_MODERATE` | → lista con alias, estado, visibilidad y capacidades | — |
| `POST /plataforma/red/perfiles/:userId/suspender` | `PLATFORM_MODERATE` | `{ motivo }` de 10 a 500 | — |
| `POST /plataforma/red/perfiles/:userId/reactivar` | `PLATFORM_MODERATE` | — | — |
| `POST /plataforma/red/capacidades/:userId/:tipo/suspender` y `/reactivar` | `PLATFORM_MODERATE` | `{ motivo }` | — |

Cambio respecto de v0.1: la v0.1 creaba el perfil con `PUT`. Esta versión separa `POST` (crear) de `PUT` (editar), para que `ProfileCreated` tenga un solo punto de origen. Las rutas de capacidades de la plataforma y el listado son nuevas.

```ts
// PROPUESTO
interface ProfileDto {
  alias: string; nombreVisible: string; bio: string;
  zonaProvincia: string | null; zonaLocalidad: string | null;
  visibilidad: 'PRIVADO' | 'PUBLICO'; estado: 'ACTIVO' | 'SUSPENDIDO';
  suspensionMotivo: string | null; fechaNacimientoCargada: boolean;
  aliasCambiableDesde: string | null; publicadoAt: string | null;
  capacidades: CapabilityDto[];
}
interface CapabilityDto { tipo: 'CREADOR' | 'CANDIDATO'; estado: 'ACTIVA' | 'PAUSADA' | 'SUSPENDIDA'; motivo: string | null }
interface PublicProfileDto {
  alias: string; nombreVisible: string; bio: string; fotoUrl: string | null;
  zona: { provincia: string; localidad: string | null } | null;
  insignias: Array<'CREADOR' | 'CANDIDATO'>; miembroDesde: string; // "2026-12"
}
```

`ProfileDto` devuelve `fechaNacimientoCargada` y no la fecha: la pantalla no la necesita después de cargarla.

## 25. Eventos de dominio e integración

Sobre canónico de SSD-RED-000 §9.1, con `tenant_id = null` y `owner_user_id = userId` (R-RED-021). El payload no lleva datos personales (R-RED-019): ni bio, ni zona, ni fecha de nacimiento.

| Evento | Versión | Payload | Consumidores | Estado |
|---|---|---|---|---|
| `profiles.ProfileCreated` | 1 | `{}` | PI | PROPUESTO |
| `profiles.ProfilePublished` | 1 | `{ alias }` | Explorer, Social, PI | PROPUESTO (en el catálogo de RED-000 §9) |
| `profiles.ProfileHidden` | 1 | `{}` | Explorer, Social, PI | PROPUESTO (en el catálogo de RED-000 §9) |
| `profiles.ProfileSuspended` | 1 | `{ by: 'PLATFORM' }` | Explorer, Social, CRE, PI | PROPUESTO (nuevo, §21.1) |
| `profiles.ProfileReinstated` | 1 | `{}` | PI | PROPUESTO (nuevo) |
| `profiles.ProfileAliasChanged` | 1 | `{ alias }` | Explorer, Social | PROPUESTO (nuevo: los consumidores guardan el alias para mostrarlo) |
| `profiles.ProfileAnonymized` | 1 | `{}` | Todos los módulos de la Red | PROPUESTO (nuevo) |
| `profiles.CapabilityActivated` | 1 | `{ tipo }` | CRE, JOB, PI | PROPUESTO (en el catálogo de RED-000 §9) |
| `profiles.CapabilityPaused` | 1 | `{ tipo }` | CRE, JOB, PI | PROPUESTO |
| `profiles.CapabilitySuspended` | 1 | `{ tipo, by: 'PLATFORM' }` | CRE, JOB, PI | PROPUESTO (en el catálogo de RED-000 §9) |
| `profiles.CapabilityReinstated` | 1 | `{ tipo }` | CRE, JOB, PI | PROPUESTO |

`entity_type` = `NetworkProfile` o `UserCapability`; `entity_id` = `userId` o `UserCapability.id`; `correlation_id` = `userId` (el caso es el perfil de la persona).

Transporte: D-RED-14 A (outbox de D2 extendido con `ownerUserId`). Como D2 todavía no existe, PRF se programa sin eventos y los emite cuando llegue D2 (D-PRF-10 A). Agregar los eventos nuevos al catálogo de RED-000 §9 va en el PR que cambie ese SSD, no en este.

## 26. Arquitectura frontend

- **Superficie:** App Cliente (`apps/wapsell-remix`, React Router 8.5.3, rutas `_customer.*`). Hoy «Mi perfil» usa `AuthShell` y `ProfilePhotoField` (`_customer.cuenta.tsx`).
- **Panel del negocio:** no cambia en este SSD. El ítem «Red» del panel (D-RED-13b) nace con CRE-001, y ahí aplica el skill `panel-layout`.
- **Consola de plataforma:** rutas `_platform.$lang.platform-admin.*` (patrón EXISTENTE).
- **Rutas propuestas** (`PROPUESTO`):

| Ruta | Vista |
|---|---|
| `_customer.cuenta_.red.tsx` | PRF-V01 Mi perfil de la Red |
| `_customer.cuenta_.red_.editar.tsx` | PRF-V02 Crear o editar |
| Modal dentro de PRF-V01 | PRF-V03 Publicar |
| `_customer.cuenta_.red_.capacidades.tsx` | PRF-V04 Capacidades |
| `wapsell.com/@alias` (D-PRF-01 A). El nombre del archivo de ruta que resuelve `@alias` en React Router queda **A verificar** al programar | PRF-V05 Perfil público |
| `_platform.$lang.platform-admin.red-perfiles.tsx` | PRF-V06 Red: perfiles |
| `_platform.$lang.platform-admin.red-perfiles_.$userId.tsx` | PRF-V07 Detalle de moderación |

- **Datos:** `loader` y `action` del servidor con la sesión del comprador (`app/services/buyer-session.server.ts`, EXISTENTE) o del staff.
- **Mensajes en vivo:** `aria-live="polite"` para la disponibilidad del alias y los resultados de guardar.

## 27. Especificación de vistas y navegación

Cambio respecto de v0.1: la vista de moderación se separa en dos (PRF-V06 listado y PRF-V07 detalle).

### 27.1 Mapa de navegación

```mermaid
flowchart LR
  AV["Avatar del encabezado"] --> CUENTA["Mi cuenta (_customer.cuenta)"]
  CUENTA --> V01["PRF-V01 Mi perfil de la Red"]
  V01 -->|sin perfil| V02["PRF-V02 Crear o editar"]
  V01 -->|Editar| V02
  V01 -->|Publicar| V03["PRF-V03 Modal de consentimiento"]
  V01 --> V04["PRF-V04 Capacidades"]
  V01 -->|Ver como lo ven| V05["PRF-V05 /@alias"]
  V03 -->|PERFIL_INCOMPLETO| V02
  V04 -->|PERFIL_REQUERIDO| V02
  CONSOLA["Consola de plataforma"] --> V06["PRF-V06 Red: perfiles"] --> V07["PRF-V07 Detalle de moderación"]
```

### 27.2 Flujo de navegación (publicar por primera vez)

```mermaid
sequenceDiagram
  actor P as Persona
  participant V01 as PRF-V01
  participant V02 as PRF-V02
  participant V03 as PRF-V03
  participant V05 as PRF-V05
  P->>V01: Abre «Mi perfil en la Red»
  V01-->>P: «Todavía no tenés perfil» y Crear
  P->>V02: Crear
  V02-->>V01: Guardado (PRIVADO)
  P->>V03: Publicar
  V03-->>V01: Público y link copiable
  P->>V05: Abre el link
```

### 27.3 User journey

```mermaid
journey
  title Juana arma su perfil para ofrecer contenido
  section Crear
    Entra a Mi perfil en la Red: 4: Juana
    Elige su alias y ve que está libre: 5: Juana
    Guarda en privado: 4: Juana
  section Mostrar
    Lee qué se va a ver y publica: 4: Juana
    Copia el link y lo comparte: 5: Juana
  section Ofrecer
    Activa Hago contenido: 4: Juana
```

### 27.4 Wireflow de las operaciones principales

```mermaid
flowchart TD
  subgraph S02["PRF-V02 Crear o editar"]
    A1["Campo @alias"] -->|deja de tipear 400 ms| A2{"GET /red/alias/:alias/disponible"}
    A2 -->|libre| A3["Está libre"]
    A2 -->|en uso o reservado| A4["No disponible y sugerencias"]
    A3 --> A5["Guardar"]
  end
  A5 -->|POST o PUT /red/perfil| B1["PRF-V01 con aviso Guardado"]
  B1 -->|Publicar| C1["PRF-V03 checkbox y Publicar"]
  C1 -->|POST /red/perfil/publicar| B2["PRF-V01 Público y Copiar link"]
  B1 -->|Capacidades| D1["PRF-V04 interruptores"]
  D1 -->|POST activar| D2{"¿18 o más?"}
  D2 -->|sí| D3["Interruptor encendido"]
  D2 -->|no| D4["Mensaje de edad"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinUnir: 409 IDENTIDAD_SIN_UNIR
  Cargando --> SinPerfil: perfil null
  Cargando --> Privado: visibilidad PRIVADO
  Cargando --> Publico: visibilidad PUBLICO
  Cargando --> Suspendido: estado SUSPENDIDO
  Cargando --> Error: falla del servidor o de red
  Error --> Cargando: Reintentar
  SinPerfil --> Privado: crea
  Privado --> Publico: publica
  Publico --> Privado: oculta
```

### PRF-V01 — Mi perfil de la Red (App Cliente)

- **Objetivo:** ver el perfil como lo ven los demás y decidir publicarlo, ocultarlo o editarlo.
- **Proceso:** PR-PRF-01, PR-PRF-03.
- **Actor y permisos:** persona unida.
- **Entrada:** avatar del encabezado (`_customer.explorar.tsx:87`, `_customer.tiendas.tsx:110`) → «Mi cuenta» → fila «Mi perfil en la Red». No se agrega una pestaña a la barra inferior (D-RED-01: área separada).
- **Layout:** encabezado «Mi perfil en la Red» con volver; tarjeta de vista previa (foto, nombre, @alias, bio, zona, insignias); debajo, la pastilla de estado (Privado o Público), el botón principal y la lista de acciones (Editar, Capacidades, Ver como lo ven).
- **Componentes:** `ProfilePhotoField` (EXISTENTE, acá solo lectura), pastilla de estado, botón principal, lista de acciones, botón «Copiar link». `CopyLink` existe en el panel (`components/panel/CopyLink.tsx`); si sirve para la App Cliente queda A verificar.
- **Datos:** `ProfileDto`.
- **Acciones:** Publicar (abre PRF-V03), Ocultar (con confirmación propia: «Tu perfil deja de verse. El link va a dar error.»), Editar, Capacidades, Copiar link, Ver como lo ven.
- **Validaciones:** ninguna propia.
- **Estados:** carga (esqueleto de la tarjeta); vacío (sin perfil: «Todavía no tenés perfil en la Red» y «Crear mi perfil»); sin unir (tarjeta de IAM-002); error (mensaje y Reintentar); suspendido (banner con el motivo, sin Publicar).
- **Habilitado o deshabilitado:** Publicar solo si `PRIVADO` y `ACTIVO`; Ocultar solo si `PUBLICO`; Copiar link solo si `PUBLICO`.
- **Endpoints:** `GET /red/perfil`, `POST /red/perfil/ocultar`.
- **Eventos de negocio:** `ProfileHidden` al ocultar.
- **Eventos de PI:** los de negocio; las visitas no se registran (D-PRF-11 A).
- **Responsive y accesibilidad:** una columna en móvil; la pastilla tiene texto, no solo color; el botón principal es el primero en el orden de tabulación después del encabezado.
- **Criterios de aceptación:** sin perfil muestra el vacío; un perfil suspendido no ofrece Publicar; ocultar pide confirmación y deja la pastilla en Privado.

Flujo de ocultar: toca Ocultar → confirma → `POST /red/perfil/ocultar` → BR (estado ACTIVO) → `visibilidad = PRIVADO` + auditoría + evento → 200 → pastilla «Privado», Copiar link desaparece → `ProfileHidden`.

### PRF-V02 — Crear o editar perfil (App Cliente)

- **Objetivo:** cargar o cambiar los datos del perfil.
- **Proceso:** PR-PRF-01, PR-PRF-02.
- **Actor y permisos:** persona unida.
- **Entrada:** PRF-V01 (Crear o Editar); desde PRF-V03 o PRF-V04 cuando falta un dato.
- **Layout:** formulario de una columna: @alias, nombre visible, bio con contador de 280, provincia, localidad, fecha de nacimiento con la nota «Solo la usamos para las capacidades. No se muestra.». Botón Guardar fijo abajo en móvil.
- **Campos:** los de §20.1 editables. La foto se cambia en «Mi cuenta» (D-PRF-05), con un link.
- **Validaciones del frontend:** BR-PRF-002 en vivo (formato), largos de §17, fecha en el pasado. La disponibilidad del alias se consulta 400 ms después de que la persona deja de tipear («@juana.cocina está libre»).
- **Acciones:** Guardar, Cancelar.
- **Estados:** carga; guardando (botón con spinner, campos deshabilitados); error por campo (mensaje del servidor junto al campo); éxito (vuelve a PRF-V01 con el aviso «Guardado»).
- **Habilitado o deshabilitado:** Guardar deshabilitado si hay errores de formato o el alias no está libre; el campo alias deshabilitado con «Podés cambiarlo desde el {fecha}» si `aliasCambiableDesde` está en el futuro.
- **Confirmaciones:** al cambiar un alias ya publicado: «Tu link anterior deja de funcionar. Tu alias viejo queda reservado para vos 90 días.»
- **Endpoints:** `GET /red/alias/:alias/disponible`, `POST /red/perfil` o `PUT /red/perfil`.
- **Eventos de negocio:** `ProfileCreated` o `ProfileAliasChanged`.
- **Responsive y accesibilidad:** `aria-describedby` del alias hacia su regla; mensaje de disponibilidad en `aria-live="polite"`; el contador de la bio se anuncia al llegar a 260.
- **Criterios de aceptación:** un alias con mayúsculas se guarda en minúsculas; un alias reservado por otra persona da «no disponible»; el formulario no se envía con errores.

Flujo de guardar: Guardar → validación de formato → `POST /red/perfil` → BR-PRF-002 y 012, reservas y unicidad → insert en la transacción `forPerson` + auditoría (evento cuando exista D2, D-PRF-10 A) → 201 → PRF-V01 con el aviso → `ProfileCreated`.

### PRF-V03 — Publicar perfil (modal en PRF-V01)

- **Objetivo:** obtener el consentimiento explícito (BR-PRF-001).
- **Proceso:** PR-PRF-03.
- **Actor y permisos:** persona unida.
- **Entrada:** botón Publicar de PRF-V01.
- **Layout:** título «¿Publicar tu perfil?»; lista de lo que se va a ver (de §20.3) y de lo que no; checkbox «Entiendo que mi perfil se va a ver en Wapsell»; botones Publicar y Cancelar. Modal propio de la página: no se usa `confirm()`.
- **Validaciones:** Publicar deshabilitado sin el checkbox.
- **Estados:** enviando (botón con spinner); error `PERFIL_INCOMPLETO` (cierra y lleva a PRF-V02 con el campo marcado); éxito (cierra, pastilla «Público», link a la vista y «Copiar link»).
- **Endpoint:** `POST /red/perfil/publicar` con `{ consentimiento: true }`.
- **Eventos de negocio:** `ProfilePublished`.
- **Accesibilidad:** foco atrapado en el modal; Escape cancela; al cerrar, el foco vuelve al botón Publicar.
- **Criterios de aceptación:** sin checkbox no se envía; el servidor también rechaza un `consentimiento` distinto de `true`.

Flujo: marcar el checkbox → Publicar → `POST /red/perfil/publicar` → BR-PRF-001 (alias y nombre presentes, estado ACTIVO) → `visibilidad = PUBLICO` y `publicadoAt` + auditoría + evento → 200 → la vista pasa a «Público» con el link copiable a `/@alias` → `ProfilePublished`.

### PRF-V04 — Capacidades (App Cliente)

- **Objetivo:** activar o pausar CREADOR y CANDIDATO.
- **Proceso:** PR-PRF-04.
- **Actor y permisos:** persona unida con perfil.
- **Entrada:** PRF-V01.
- **Layout:** dos tarjetas, «Hago contenido» y «Busco trabajo», cada una con qué implica, el interruptor (`role="switch"` y `aria-checked`) y, si está suspendida, el motivo.
- **Validaciones:** si falta la fecha de nacimiento, el interruptor abre PRF-V02 en vez de enviar.
- **Estados:** carga; enviando (interruptor deshabilitado); error `EDAD_INSUFICIENTE` («Tenés que ser mayor de 18»); `CAPACIDAD_SUSPENDIDA` (interruptor deshabilitado con el motivo); éxito (interruptor en su nuevo estado y, si el perfil es privado, el aviso «Activar no publica tu perfil»).
- **Endpoints:** `POST /red/capacidades/:tipo/activar`, `POST /red/capacidades/:tipo/pausar`.
- **Eventos de negocio:** `CapabilityActivated`, `CapabilityPaused`.
- **Criterios de aceptación:** activar con el perfil privado no lo publica; una capacidad suspendida no se puede tocar.

Flujo de activar: encender el interruptor → `POST /red/capacidades/CREADOR/activar` → BR-PRF-011 y 004 → upsert `ACTIVA` + auditoría + evento → 200 → interruptor encendido → `CapabilityActivated`.

### PRF-V05 — Perfil público (`/@alias`)

- **Objetivo:** mostrar el perfil a cualquiera.
- **Proceso:** PR-PRF-05.
- **Actor y permisos:** cualquiera, sin sesión.
- **Entrada:** link compartido, Explorer o Social.
- **Layout:** foto, nombre, @alias, bio, zona, insignias y «En Wapsell desde {mes año}». Más adelante, los bloques de CRE y SOC debajo.
- **Datos:** `PublicProfileDto`.
- **Estados:** carga; 404 amable «Este perfil no existe o no es público», igual para privado, suspendido, anonimizado o inexistente (BR-PRF-007).
- **Endpoint:** `GET /red/@/:alias` (cacheable 60 s).
- **Eventos:** ninguno de negocio; las visitas no se registran (D-PRF-11 A).
- **Indexación:** `noindex` mientras D-PRF-11 y las reglas de SOC no digan otra cosa (PROPUESTO).
- **Accesibilidad:** la foto lleva `alt` con el nombre visible; las insignias tienen texto.
- **Criterios de aceptación:** la respuesta no trae `fechaNacimiento`, `email` ni `userId`; después de ocultar el perfil, la próxima carga da 404 una vez vencido el cache.

### PRF-V06 — Red: perfiles (consola de plataforma)

- **Objetivo:** encontrar un perfil para moderarlo.
- **Proceso:** PR-PRF-06.
- **Actor y permisos:** staff con `PLATFORM_MODERATE`.
- **Entrada:** menú de la consola de plataforma.
- **Layout:** el de la consola existente; buscador por @alias; tabla con alias, estado, visibilidad, capacidades y la acción «Ver».
- **Estados:** vacío («Buscá un alias»); sin resultados; error.
- **Endpoint:** `GET /plataforma/red/perfiles?alias=`.
- **Criterios de aceptación:** sin el permiso, la ruta da 403 y el ítem no aparece en el menú.

### PRF-V07 — Detalle de moderación (consola de plataforma)

- **Objetivo:** suspender o reactivar un perfil o una capacidad.
- **Proceso:** PR-PRF-06.
- **Actor y permisos:** staff con `PLATFORM_MODERATE`.
- **Entrada:** «Ver» en PRF-V06.
- **Layout:** datos públicos del perfil, estado, capacidades con su estado y el historial de auditoría (`PersonAuditLog`, D-PRF-07 A); acciones Suspender y Reactivar, cada una con un modal que pide el motivo.
- **Validaciones:** motivo de 10 a 500 caracteres.
- **Endpoints:** `POST /plataforma/red/perfiles/:userId/suspender` y `/reactivar`; los de capacidades.
- **Eventos de negocio:** `ProfileSuspended`, `ProfileReinstated`, `CapabilitySuspended`, `CapabilityReinstated`.
- **Criterios de aceptación:** la acción queda en el historial con el actor y el motivo; la persona ve el motivo en PRF-V01.

Flujo de suspender: Suspender → motivo → `POST /plataforma/red/perfiles/:userId/suspender` → permiso y motivo → `estado = SUSPENDIDO` y `suspensionMotivo` + auditoría + evento → 200 → estado «Suspendido» en el detalle → `ProfileSuspended`.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura de eventos

Los de §25. Proceso `network-profiles.lifecycle`, caso = la persona (`userId`).

### 28.B Contrato canónico

| Campo | Valor |
|---|---|
| `tenant_id` | `null` (dato de persona) |
| `owner_user_id` | `userId` |
| `process_id` | `network-profiles.lifecycle` |
| `process_instance_id` | `userId` |
| `process_version` | 1 |
| `activity_id` | Nombre del evento (§25) |
| `event_id` | uuid v4 |
| `entity_type` / `entity_id` | `NetworkProfile` o `UserCapability`, con su id |
| `previous_state` / `current_state` | Estados de §21 |
| `occurred_at` / `recorded_at` | Hora del hecho / hora de escritura |
| `actor_id` | La persona, el moderador o `null` (sistema, en el borrado) |
| `correlation_id` | `userId` |
| `causation_id` | `event_id` que lo provocó (por ejemplo, la suspensión del perfil que pausa algo en CRE) |
| `result` | `OK`, o el código de §17 en los dos rechazos que se registran (`EDAD_INSUFICIENTE`, `CONSENTIMIENTO_REQUERIDO`), sin datos de la persona |
| `source` | `app-cliente` · `plataforma` · `sistema` |

Distinción: los eventos de dominio de §25 son los hechos; los eventos de proceso son esos mismos hechos leídos por PI; los logs técnicos (errores, latencias) van al logger y a la página Rendimiento, nunca al event log.

### 28.C Casos de análisis

- tiempo desde que se crea un perfil hasta que se publica;
- proporción de perfiles que se publican;
- capacidades activadas por semana, por tipo;
- suspensiones y su tiempo de resolución;
- intentos de activar rechazados por edad (volumen, nunca por persona);
- variantes del ciclo (por ejemplo, crear → publicar → ocultar → publicar);
- cambios de alias por mes.

### 28.D Data Mining

- **Anomalías:** picos de creación o de cambios de alias (posible abuso o suplantación).
- **Patrones:** relación entre completar la bio o la zona y publicar. Es correlación, no causalidad.
- **Nunca se arma un ranking de personas** (de v0.1). Los puntajes son de REP-001, con su propia decisión ética (antecedente D-CASH-20).

### 28.E Process Mining

- Se reconstruye el AS-IS desde los eventos, o desde la auditoría de persona mientras no exista D2 (D-PRF-10 A), y se compara con [`PRF-ciclo-perfil.bpmn`](SSD-PRF-001-bpmn/PRF-ciclo-perfil.bpmn).
- **Conformance:** perfiles públicos sin `ProfilePublished` previo, capacidades activas sin perfil y publicaciones de perfiles suspendidos deberían dar 0.
- **Cuellos de botella:** suspensiones con más de 3 días sin resolver.
- **Actividades omitidas:** `ProfilePublished` sin consentimiento registrado.

### 28.F Visualización

- En PRF-V01 la persona no ve métricas del proceso.
- En PRF-V07 el moderador ve el historial del caso.
- Los tableros (embudo crear → publicar, suspensiones) viven en el módulo PI.

### 28.G Gobierno de datos

- idempotencia por `event_id`;
- orden por `entity_id` (R-RED-017);
- eventos tardíos ordenados por `occurred_at`;
- retención de 13 meses (D-RED-16 A);
- reprocesamiento desde el outbox cuando exista (D-PRF-10 A);
- aislamiento: los eventos de persona solo los leen PI y los consumidores declarados;
- consistencia: el evento se escribe en la misma transacción que el hecho (R-RED-015);
- versionado: `event_version` según R-RED-020.

## 29. Seguridad y aislamiento multi-tenant

- **Cerradura por persona:** RLS `app.user_id` en las tres tablas (EXISTENTE). Sin persona fijada, `wapsell_app` no ve nada (test EXISTENTE).
- **Persona del token:** ningún endpoint acepta `userId` del cliente (BR-PRF-013). Test: la persona A no lee ni edita el perfil de la persona B, ni siquiera con el `userId` de B en la URL o en el cuerpo.
- **Lectura pública:** `PublicProfilePort` con el cliente de sistema, solo los campos de §20.3 y solo de perfiles `PUBLICO` y `ACTIVO`. No se abre una política RLS de lectura pública, porque RLS filtra filas y no columnas (R-RED-009).
- **Plataforma:** la moderación pasa por un servicio de plataforma en el allowlist, con auditoría.
- **Suplantación:** alias reservados y slugs de tiendas (BR-PRF-012); reserva de 90 días (BR-PRF-003).
- **Enumeración:** 404 indistinguible; límite de uso en la disponibilidad del alias.
- **Auditoría sin datos personales** en el detalle.

## 30. Integridad transaccional y concurrencia

- **Alias:** si dos personas piden el mismo alias a la vez, gana la primera escritura por el índice único (EXISTENTE); la segunda recibe `ALIAS_EN_USO`, traduciendo la violación de unicidad. El chequeo previo de disponibilidad es solo una ayuda.
- **Cambio de alias:** en una transacción: insertar el alias anterior en `AliasHistorial` con `liberaAt` a 90 días, y actualizar `alias` y `aliasCambiadoAt`. Si el alias nuevo tiene una reserva vencida en `AliasHistorial`, esa fila se borra en la misma transacción; como es de otra persona, D-PRF-08 B cubre la consulta; cómo se borra esa fila queda **A verificar** en el PR del servicio.
- **Capacidades:** `upsert` sobre el único `(userId, tipo)`.
- **Transiciones de estado:** `updateMany` con el estado esperado en el `where` (patrón de COL), para que dos acciones simultáneas no se pisen.
- **Moderación contra persona:** si la plataforma suspende mientras la persona publica, gana la suspensión: publicar exige `estado = ACTIVO` en el `where`.

## 31. Auditoría y trazabilidad

- Cada transición de §21 escribe un registro de auditoría con acción `RED_PERFIL_*` o `RED_CAPACIDAD_*` (SSD-RED-000 §14).
- **Conflicto:** `AuditLog.businessId` es obligatorio (`schema.prisma:102-104`) y un perfil no tiene negocio. La auditoría de persona va a una tabla nueva `PersonAuditLog`, tipo P (D-PRF-07 A).
- El detalle no lleva datos personales: valores anteriores y nuevos solo de `visibilidad`, `estado` y `tipo`; el alias solo en `RED_PERFIL_ALIAS_CAMBIADO`, porque es público.

## 32. Observabilidad y métricas

| Métrica | Tipo | Dónde |
|---|---|---|
| Latencia de `GET /red/@/:alias` | p95 | Página Rendimiento (EXISTENTE) |
| Latencia de la disponibilidad del alias | p95 | Ídem |
| Respuestas 429 por ruta | Contador | Logs estructurados |
| Errores 5xx del módulo | Contador | Logs estructurados |
| Atraso del outbox de persona | Segundos | Cuando exista D2 (NFR-RED-05) |

KPIs de producto: los de §4. Los logs no juntan nunca el alias con el email.

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-PRF-01 | Perfil público | p95 menor a 300 ms, cacheable 60 s (NFR-RED-03) |
| NFR-PRF-02 | Disponibilidad del alias | p95 menor a 300 ms; 30 consultas por minuto por persona, con el limitador existente (`common/rate-limit/rate-limit.ts`, por actor) |
| NFR-PRF-03 | Abuso del perfil público | El cache de 60 s es la defensa principal. El limitador existente cuenta por actor y no por IP, porque todo llega por el servidor de Remix (`rate-limit.ts:13-21`), y la ruta pública no tiene actor. **Corrige v0.1 §8**, que decía «limitado por IP». Cómo limitarla queda **A verificar** al programar |
| NFR-PRF-04 | Compatibilidad | Ningún contrato actual cambia; migraciones solo aditivas (NFR-RED-06) |
| NFR-PRF-05 | Datos personales | Ley 25.326: privado por defecto, consentimiento, anonimización |
| NFR-PRF-06 | Accesibilidad | WCAG 2.1 AA en PRF-V01 a V05 |

## 34. Testing y estrategia QA

| Nivel | Casos | Estado |
|---|---|---|
| Unit | Normalización y validación del alias; reservados y slugs; regla de 30 días; cálculo de edad | PROPUESTO |
| Integración RLS | A no lee ni escribe a B; sin persona no se ve nada; alias único aunque la otra fila no se vea; `Restrict` sobre `User` | **EXISTENTE** (`p50-perfiles-red-rls.integration-spec.ts`) |
| Integración del servicio (DB tipo CI, `shadow` + `enforce`) | CRUD propio; A no edita a B aunque mande el `userId` de B; publicar sin consentimiento → 400; vista pública solo con campos públicos; 404 indistinguible; menor de 18 → 403; suspensión por plataforma; comprador sin unir → 409; borrado de cuenta con perfil (D-PRF-09 A) | PROPUESTO |
| Concurrencia | Dos personas con el mismo alias a la vez: una recibe 201 y la otra `ALIAS_EN_USO` | PROPUESTO |
| PI | `profiles-event-log` reconstruye un caso; la conformidad da 0 en el caso feliz | PROPUESTO |
| Frontend (vitest) | PRF-V02 a V05: validaciones, estados y modal de consentimiento | PROPUESTO |
| E2E | Crear perfil, publicar, abrir `/@alias` sin sesión, ocultar y ver que vuelve a 404 | PROPUESTO |

## 35. Criterios UAT

- [ ] Una persona crea su perfil, lo publica y lo comparte; otra lo ve sin estar logueada.
- [ ] Al ocultarlo, el link deja de funcionar.
- [ ] Una persona menor de 18 no puede activar «Hago contenido».
- [ ] Activar «Hago contenido» con el perfil privado no lo publica.
- [ ] La plataforma suspende un perfil y la persona ve el motivo.
- [ ] Al borrar la cuenta, el link deja de funcionar y otra persona no puede tomar el alias durante 90 días.

## 36. Migración y compatibilidad

- **Hecho (#589):** migración aditiva con las 3 tablas, CHECKs, índices y RLS de persona. Los grants los cubre `grants.sql:7`.
- **Pendiente, según las decisiones aprobadas:**
  - D-PRF-07 A: migración aditiva con la tabla `PersonAuditLog` (tipo P, RLS por persona).
  - D-PRF-09 A: el borrado de cuenta hoy borra el `User` (`comprador.service.ts:848`). Con un perfil, la FK `Restrict` hace fallar ese borrado. Hace falta una migración pequeña (`userId` opcional en `AliasHistorial`) y cambiar el borrado de cuenta. **Esto va antes de programar la creación de perfiles.**
  - D-PRF-08 B: sin migración; se agrega `AliasAvailabilityPort` al allowlist del cliente de sistema.
- **Backfill:** no hay; nadie tiene perfil hasta que lo crea.
- **Rollback:** tablas nuevas sin dependencias del ERP; se quitan con una migración nueva. Los endpoints se apagan sacando el módulo.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Suplantación de un comercio o de otra persona | Reservados, slugs y reserva de 90 días |
| Menores que declaran una fecha falsa | D-PRF-02 A acepta el riesgo con términos; ARCA para quien cobre honorarios, más adelante |
| Filtrar datos privados en la vista pública | Puerto con columnas fijas y el test de §34 |
| Romper el borrado de cuenta con el primer perfil creado | D-PRF-09 A, programada antes de PR-PRF-01 |
| Eventos de persona sin transporte | D-PRF-10 A: sin eventos hasta D2; la auditoría de persona alimenta PI |

### 37.2 Decisiones

Aprobadas (Owner, 2026-12-17, opción recomendada):

| ID | Pregunta | Opciones | Elegida |
|---|---|---|---|
| D-PRF-01 | Dirección del perfil público | A) `wapsell.com/@alias` · B) `/red/alias` · C) `/u/alias` | **A** |
| D-PRF-02 | ¿Cómo se verifican los 18 años? | A) Fecha de nacimiento declarada + aceptación de términos (y verificación ARCA solo para quien cobre honorarios, más adelante) · B) DNI con ARCA para todos · C) Solo declaración «soy mayor» | **A** |
| D-PRF-03 | Cambio de alias | A) Cada 30 días, reserva de 90 · B) Libre · C) Nunca | **A** |
| D-PRF-04 | ¿Un alias puede ser igual al slug de una tienda? | A) No, salvo que la persona sea dueña de esa tienda · B) Sí · C) Nunca, ni el dueño | **A** |
| D-PRF-05 | ¿La foto del perfil es la misma de la cuenta? | A) Sí, una sola foto · B) Foto aparte para la Red | **A** |
| D-PRF-06 | ¿El perfil muestra la zona? | A) Opcional, provincia y localidad · B) Obligatoria · C) Nunca | **A** |

Aprobadas en v0.3 (Owner, 2026-12-17, las seis con la opción sugerida):

| ID | Pregunta | Opciones | Impacto | Elegida |
|---|---|---|---|---|
| D-PRF-07 | ¿Dónde se guarda la auditoría de persona, si `AuditLog.businessId` es obligatorio? | A) Tabla nueva `PersonAuditLog` (tipo P, RLS por persona; la plataforma la lee por su servicio del allowlist) · B) Volver opcional `AuditLog.businessId` y ajustar su RLS · C) Sin auditoría: solo los eventos | A: una tabla más y el ERP no cambia. B: toca la auditoría de todo el ERP y su RLS. C: sin outbox no queda registro | **A** |
| D-PRF-08 | ¿Cómo se sabe si un alias lo usa o lo reserva otra persona, si el RLS oculta sus filas? | A) Función SQL `SECURITY DEFINER` que devuelve solo verdadero o falso · B) `AliasAvailabilityPort` con el cliente de sistema, en el allowlist · C) Sin chequeo previo: solo el error de unicidad al guardar | A: no suma archivos al allowlist, pero agrega SQL a mantener. B: mismo patrón que `PublicProfilePort`. C: peor experiencia, y no ve las reservas, que no están en `NetworkProfile` | **B** |
| D-PRF-09 | Borrar la cuenta borra el `User`, y las tablas del perfil lo impiden (`Restrict`). ¿Qué pasa con el perfil? | A) En la transacción del borrado: borrar perfil y capacidades, y guardar la reserva del alias sin `userId` (columna opcional en `AliasHistorial`) · B) Si tiene perfil, el `User` queda como lápida vacía (cambia BR-IAM2-009) · C) Borrar todo y liberar el alias al instante | A: cumple D-IAM2-04 y la reserva contra suplantación; necesita una migración pequeña. B: deja un `User` vacío para siempre. C: alguien puede tomar el alias enseguida | **A** |
| D-PRF-10 | ¿Cómo salen los eventos de persona mientras no exista el outbox de D2? | A) Programar PRF sin eventos y reconstruir el event log desde la auditoría de persona (patrón actual de PI); emitir cuando llegue D2 · B) Esperar a D2 para programar PRF · C) Outbox propio de la Red | A: no frena la cadena; CRE y JOB leen `CapabilityPort` en vez de eventos. B: frena PRF, CRE, COL y JOB. C: contradice D-RED-14 | **A** |
| D-PRF-11 | ¿Se registran las visitas al perfil público? | A) No: solo métricas técnicas agregadas por ruta · B) Sí, como D-COL-12 B: actividad `VIEW` deduplicada, sin actor anónimo · C) Sí, y la persona ve un contador de visitas | A: nada sobre personas. B: alinea con COL pero registra interés sobre una persona. C: es un dato social que corresponde a SOC | **A** |
| D-PRF-12 | ¿De dónde sale la localidad de la zona? | A) Provincia de la lista `PROVINCIAS` existente y localidad en texto libre normalizado · B) Provincia y localidad de la API de Georef (nuevo uso del servicio) · C) Solo provincia | A: sin dependencias nuevas. B: datos limpios, pero suma llamadas externas. C: menos útil para buscar creadores cerca | **A** |

## 38. Matriz de trazabilidad

| Requisito | Regla | Entidad | Endpoint | Vista | Evento | Test |
|---|---|---|---|---|---|---|
| O-PRF-01 Crear | BR-PRF-002, 012, 013 | NetworkProfile | `POST /red/perfil` | V01, V02 | ProfileCreated | Integración CRUD |
| O-PRF-02 Consentimiento | BR-PRF-001 | NetworkProfile | `POST /red/perfil/publicar` | V03 | ProfilePublished | Publicar sin consentimiento → 400 |
| O-PRF-03 Sin filtrar | BR-PRF-007, 009 | NetworkProfile | `GET /red/@/:alias` | V05 | — | Campos públicos y 404 indistinguible |
| Alias | BR-PRF-002, 003, 012 | NetworkProfile, AliasHistorial | `PUT /red/perfil`, disponibilidad | V02 | ProfileAliasChanged | Unit y concurrencia |
| 18+ | BR-PRF-004, 011 | UserCapability | activar | V04 | CapabilityActivated | Menor de 18 → 403 |
| O-PRF-04 Capacidades | BR-PRF-005, 010 | UserCapability | `CapabilityPort` | V04 | Capability* | Integración del puerto |
| Moderación | BR-PRF-006 | ambas | `/plataforma/red/*` | V06, V07 | ProfileSuspended | Permiso y motivo |
| Borrado | BR-PRF-008 | ambas | borrado de cuenta | — | ProfileAnonymized | Integración D-PRF-09 A |
| Aislamiento | D-RED-05, R-RED-006..010 | las 3 tablas | todos | todas | — | **EXISTENTE** p50: A no ve a B |

## 39. Diagramas de secuencia

Publicar:

```mermaid
sequenceDiagram
  participant App as App Cliente
  participant API as network-profiles
  participant DB as PostgreSQL
  App->>API: POST /red/perfil/publicar con consentimiento
  API->>API: persona del token (Comprador.userId)
  API->>DB: BEGIN (forPerson fija app.user_id)
  API->>DB: updateMany NetworkProfile donde estado ACTIVO y visibilidad PRIVADO
  API->>DB: auditoría RED_PERFIL_PUBLICADO (PersonAuditLog, D-PRF-07 A)
  API->>DB: evento ProfilePublished (cuando exista D2, D-PRF-10 A)
  API->>DB: COMMIT
  API-->>App: 200 ProfileDto
```

Cambiar alias:

```mermaid
sequenceDiagram
  participant App as App Cliente
  participant API as network-profiles
  participant AV as AliasAvailabilityPort
  participant DB as PostgreSQL
  App->>API: PUT /red/perfil con alias nuevo
  API->>API: normalizar y validar BR-PRF-002
  API->>AV: ¿libre? (reservados, slugs, otras personas)
  AV-->>API: libre
  API->>DB: BEGIN (forPerson)
  API->>DB: ¿aliasCambiadoAt hace menos de 30 días?
  API->>DB: insertar AliasHistorial con el alias viejo y liberaAt a 90 días
  API->>DB: actualizar alias y aliasCambiadoAt
  API->>DB: COMMIT (si choca el único, ALIAS_EN_USO)
  API-->>App: 200
```

Ver perfil público:

```mermaid
sequenceDiagram
  actor V as Visitante
  participant API as PublicProfileController
  participant P as PublicProfilePort
  participant DB as PostgreSQL
  V->>API: GET /red/@/juana.cocina
  API->>P: byAlias(juana.cocina)
  P->>DB: columnas públicas donde alias coincide, PUBLICO y ACTIVO
  alt encontrado
    P-->>API: PublicProfile
    API-->>V: 200 (cache 60 s)
  else no encontrado
    API-->>V: 404 (siempre el mismo cuerpo)
  end
```

## 40. BPMN 2.0 y diagramas complementarios

- [`SSD-PRF-001-bpmn/PRF-ciclo-perfil.bpmn`](SSD-PRF-001-bpmn/PRF-ciclo-perfil.bpmn): ciclo de vida del perfil con tres carriles (Persona en la App Cliente, Sistema en la API y Plataforma en la consola). Cubre crear, publicar, activar capacidades, borrar la cuenta y moderar. Es un **modelo conceptual**, no ejecutable, y trae diagram interchange (`bpmndi`) para abrirlo en un visor BPMN.
- No hay BPMN AS-IS: el proceso no existe hoy (§11).
- Diagramas complementarios en este documento: contexto (§8), flujo TO-BE (§12), clases (§18), ERD (§20), estados (§21 y §27.5), C4 (§22), navegación, journey y wireflow (§27), secuencias (§27.2 y §39).
