# SSD-PRF-001 — Perfiles de la Red y capacidades personales (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-PRF-01..06 **APROBADAS por el Owner 2026-12-17** (opción recomendada) |
| Fecha | 2026-12-17 |
| Módulo | N1 `network-profiles` (nuevo) |
| Depende de | SSD-RED-000 (aprobado en decisiones), SSD-IAM-002 (decisiones aprobadas) |
| Bloquea | SSD-CRE-001 (Creadores), SSD-JOB-001 (Trabajo), SSD-SOC-001 (Social) |
| Decisiones que aplica | D-RED-04 (privado por defecto), D-RED-05 (RLS por persona), D-RED-08 (18+), D-RED-01 (Comunidad como área separada), D-IAM2-04 (borrado anonimiza) |

---

## 1. Resumen

Le da a cada persona de Wapsell **una cara pública opcional**: un **@alias**, una foto, una bio y una zona, además de las **capacidades** que habilita (creador, busco trabajo). Es la base de la que se cuelgan Creadores, Trabajo y Comunidad.

Analogía: es como la tarjeta de presentación de la persona. Al principio está guardada en el cajón (privada) y la persona decide cuándo la reparte. Las capacidades son como los sellos de la tarjeta («Hago contenido», «Busco trabajo»): se ponen y se sacan, pero la tarjeta es una sola.

## 2. Alcance

**Incluye:**
- crear, editar, publicar y ocultar el perfil;
- elegir el @alias y cambiarlo con límites;
- la foto, reutilizando la foto de perfil existente;
- activar y desactivar las capacidades CREADOR y CANDIDATO;
- la vista pública del perfil;
- suspensión por la plataforma (moderación, D-RED-11);
- el borrado, que anonimiza;
- el aislamiento por persona (RLS `app.user_id`).

**Excluye** (cada cosa va en su SSD):
- servicios y portfolio del creador (CRE-001);
- curriculum (JOB-001);
- seguidores y publicaciones (SOC-001);
- reputación (REP-001);
- perfiles de comercios, porque la tienda ya existe (`Empresa.slug`).

## 3. Actores y permisos

| Actor | Puede |
|---|---|
| Persona unida (`Comprador.userId` o staff) | Ver y editar su perfil, publicarlo u ocultarlo, activar capacidades |
| Persona **sin unir** (C3 de SSD-IAM-002) | Nada de esta Red: recibe `409 IDENTIDAD_SIN_UNIR` (BR-IAM2-004) |
| Cualquiera, incluso anónimo | Ver un perfil **público** y solo sus campos públicos |
| Plataforma (`PLATFORM_MODERATE`, permiso nuevo) | Suspender o reactivar un perfil o una capacidad, con motivo |

## 4. AS-IS (verificado)

| Hecho | Evidencia |
|---|---|
| `User` tiene nombre y foto (`fotoUrl`, `fotoKey`, `fotoPropia`, `fotoOrigenUrl`) | `prisma/schema.prisma`, `model User` |
| La foto de perfil ya tiene servicio, subida y versiones | `src/profile-photo/profile-photo.service.ts`, `_customer.cuenta_.foto.tsx` |
| No existe perfil público, alias ni capacidades personales | búsqueda en el schema |
| RLS por negocio: `set_config('app.business_id', id, true)` en cada transacción; políticas `USING (businessId = current_setting('app.business_id', true))` | `src/prisma/business-context.ts:14`; `prisma/migrations/20261125010000_rls_por_negocio/` |
| Las tiendas tienen dirección pública `Empresa.slug @unique` | `schema.prisma:664`; ruta `_customer.tienda_.$slug.tsx` |
| Borrar la cuenta anonimiza (PR #416) | `comprador.service.ts` (`DELETED_CUSTOMER`) |

## 5. Modelo de datos (PROPUESTO)

```mermaid
erDiagram
  User ||--o| NetworkProfile : "tiene (0..1)"
  User ||--o{ UserCapability : "habilita"
  NetworkProfile {
    string userId PK "FK User, onDelete Restrict"
    string alias UK "3-30, [a-z0-9._], minúsculas"
    datetime aliasCambiadoAt "límite de cambios"
    string nombreVisible "1-60"
    string bio "0-280"
    string zonaProvincia "Georef, opcional"
    string zonaLocalidad "Georef, opcional"
    string visibilidad "PRIVADO|PUBLICO (default PRIVADO)"
    string estado "ACTIVO|SUSPENDIDO|ANONIMIZADO"
    string suspensionMotivo "nullable"
    date fechaNacimiento "D-PRF-02"
    datetime publicadoAt "nullable"
    datetime createdAt
    datetime updatedAt
  }
  UserCapability {
    string id PK
    string userId FK "onDelete Restrict"
    string tipo "CREADOR|CANDIDATO"
    string estado "ACTIVA|PAUSADA|SUSPENDIDA"
    string motivo "nullable, solo plataforma"
    datetime activadaAt
    datetime updatedAt
  }
  AliasHistorial {
    string alias PK "reservado 90 días (D-PRF-03)"
    string userId FK
    datetime liberaAt
  }
```

| Tabla | Tipo de dueño (R-RED-006) | Restricciones |
|---|---|---|
| `NetworkProfile` | **P** — persona | PK `userId`; `alias` único; CHECK `visibilidad IN (...)`, CHECK `estado IN (...)`, CHECK formato del alias |
| `UserCapability` | **P** | Único `(userId, tipo)`; CHECK de `tipo` y `estado` |
| `AliasHistorial` | **P** (la plataforma lo lee) | Evita que alguien tome un alias recién liberado para hacerse pasar por otro |

**Foto y nombre:** el perfil **no copia** la foto. Usa la del `User` (servicio existente). `nombreVisible` es aparte del `User.nombre`, porque el nombre real puede ser privado.

**Alias reservados** (lista en código):
- rutas y palabras del sistema: `wapsell`, `admin`, `soporte`, `tienda`, `panel`, `api`, `ayuda`;
- los `slug` de tiendas existentes, para que un alias no imite a un comercio (D-PRF-04).

## 6. Aislamiento por persona (D-RED-05)

Copia del mecanismo por negocio:

```sql
-- PROPUESTO (migración de este módulo)
ALTER TABLE "NetworkProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NetworkProfile" FORCE ROW LEVEL SECURITY;
CREATE POLICY persona ON "NetworkProfile"
  USING ("userId" = current_setting('app.user_id', true))
  WITH CHECK ("userId" = current_setting('app.user_id', true));
-- igual en UserCapability y AliasHistorial
```

- **`PersonScopedPrismaService.forPerson(userId)`** (nuevo, en `src/prisma/`): igual que `forCompany`. Hace `set_config('app.user_id', userId, true)` por transacción.
- **Lectura pública**: un **puerto de solo lectura** (`PublicProfilePort`) que corre con el cliente de sistema. Se agrega a `system-client-allowlist.json` con justificación y **solo selecciona los campos públicos** (§7.2) de perfiles `PUBLICO` y `ACTIVO` (R-RED-009). No se abre una política RLS de lectura pública, porque RLS filtra filas y no columnas.
- **Plataforma**: la moderación pasa por un servicio de plataforma, también en el allowlist, con `AuditLog`.

## 7. Reglas de negocio

| ID | Regla |
|---|---|
| BR-PRF-001 | El perfil nace **PRIVADO** (D-RED-04). Publicarlo es un acto explícito con consentimiento («Tu perfil se va a ver en Wapsell»), que se registra con `publicadoAt` y en el `AuditLog` |
| BR-PRF-002 | Alias: 3 a 30 caracteres, `[a-z0-9._]`, sin empezar ni terminar en punto, sin `..`, guardado en minúsculas, único y sin estar reservado |
| BR-PRF-003 | El alias se puede cambiar como máximo cada 30 días; el anterior queda reservado 90 días para la misma persona (D-PRF-03) |
| BR-PRF-004 | **18 años o más** para activar CREADOR o CANDIDATO (D-RED-08). Ver D-PRF-02 para la forma de verificarlo |
| BR-PRF-005 | Activar una capacidad **no publica** el perfil. Una capacidad activa con perfil privado no aparece en búsquedas |
| BR-PRF-006 | Un perfil SUSPENDIDO o una capacidad SUSPENDIDA solo lo reactiva la plataforma. La persona ve el motivo |
| BR-PRF-007 | Un perfil privado, suspendido o anonimizado devuelve **404** a terceros (R-RED-005) |
| BR-PRF-008 | Borrar la cuenta (D-IAM2-04) deja el perfil en `ANONIMIZADO`: alias liberado tras la reserva, bio, zona y nombre vacíos, capacidades en baja |
| BR-PRF-009 | El perfil no expone email, teléfono, DNI, dirección ni fecha de nacimiento, nunca |
| BR-PRF-010 | Pausar una capacidad la oculta en búsquedas sin perder sus datos (los de CRE y JOB) |

### 7.1 Estados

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

| Transición | Actor | Evento (SSD-RED-000 §9) | AuditLog |
|---|---|---|---|
| → Publico | Persona | `profiles.ProfilePublished` | `PERFIL_PUBLICADO` |
| Publico → Privado | Persona | `profiles.ProfileHidden` | `PERFIL_OCULTADO` |
| → Suspendido | Plataforma | `profiles.ProfileHidden` (motivo: suspensión) | `PERFIL_SUSPENDIDO` |
| Capacidad activada / pausada / suspendida | Persona / Plataforma | `profiles.CapabilityActivated` / `Suspended` | `CAPACIDAD_*` |

### 7.2 Campos públicos

| Campo | Público | Notas |
|---|---|---|
| alias, nombreVisible, foto, bio | Sí | |
| zona (provincia y localidad) | Sí, si la persona la cargó | Nunca la dirección |
| capacidades activas | Sí, como insignia («Creador», «Busca trabajo») | |
| fecha de alta en la Red | Sí (mes y año) | |
| fecha de nacimiento, email, userId | **No** | |

## 8. APIs y contratos (PROPUESTO)

Todas resuelven la persona del token (staff o comprador unido). Ninguna acepta `userId` del cliente.

| Método y ruta | Permiso | Cuerpo y respuesta | Errores |
|---|---|---|---|
| `GET /red/perfil` | persona | → perfil propio completo + capacidades | 409 `IDENTIDAD_SIN_UNIR` |
| `PUT /red/perfil` | persona | `{ alias?, nombreVisible?, bio?, zonaProvincia?, zonaLocalidad?, fechaNacimiento? }` | 400 `ALIAS_INVALIDO`, 409 `ALIAS_EN_USO`, 429 `ALIAS_CAMBIO_RECIENTE` |
| `POST /red/perfil/publicar` | persona | `{ consentimiento: true }` | 400 `CONSENTIMIENTO_REQUERIDO`, 409 `PERFIL_INCOMPLETO` (sin alias o sin nombre) |
| `POST /red/perfil/ocultar` | persona | — | — |
| `POST /red/capacidades/:tipo/activar` | persona | — | 403 `EDAD_INSUFICIENTE`, 409 `CAPACIDAD_SUSPENDIDA` |
| `POST /red/capacidades/:tipo/pausar` | persona | — | — |
| `GET /red/alias/:alias/disponible` | persona | → `{ disponible: boolean }` | 429 por límite de uso |
| `GET /red/@/:alias` | **público** | → solo los campos de §7.2 | 404 (privado, suspendido, inexistente: todos iguales) |
| `POST /plataforma/red/perfiles/:userId/suspender` | `PLATFORM_MODERATE` | `{ motivo 10-500 }` | — |
| `POST /plataforma/red/perfiles/:userId/reactivar` | `PLATFORM_MODERATE` | — | — |

- DTOs con `class-validator`; el alias se normaliza antes de validarlo.
- Límites de uso: disponibilidad de alias, 30 por minuto por persona; perfil público, cacheable 60 s y limitado por IP.
- Chequeo explícito de permiso en el controlador, en `shadow` y en `enforce` (patrón de pagos).

## 9. Frontend

### 9.1 App de la persona (superficie Red, D-RED-01: área separada)

| ID | Vista | Entrada | Contenido y acciones | Estados |
|---|---|---|---|---|
| PRF-V01 | **Mi perfil de la Red** | Header → avatar → «Mi perfil en la Red» | Vista previa tal como la ven los demás; estado (Privado o Público) con botón Publicar/Ocultar; insignias de capacidades | Sin perfil → PRF-V02; sin unir → tarjeta de SSD-IAM-002 |
| PRF-V02 | **Crear o editar perfil** | PRF-V01 | Alias con verificación en vivo («@juana.cocina está libre»), nombre visible, bio con contador de 280, zona (Georef existente), fecha de nacimiento (solo para capacidades) | Validación en línea; «Guardado» |
| PRF-V03 | **Publicar perfil** (modal) | Botón Publicar | Texto de consentimiento + checkbox + «Publicar» | Deshabilitado sin checkbox; error `PERFIL_INCOMPLETO` lleva a PRF-V02 |
| PRF-V04 | **Capacidades** | PRF-V01 | Dos tarjetas: «Hago contenido» y «Busco trabajo», cada una con un interruptor Activar o Pausar y qué implica | `EDAD_INSUFICIENTE`: «Tenés que ser mayor de 18» |
| PRF-V05 | **Perfil público** | `/@alias` | Foto, nombre, @alias, bio, zona, insignias. Más adelante, los bloques de CRE y SOC | 404 amable: «Este perfil no existe o no es público» |

Flujo principal: tocar «Publicar» → validación (alias y nombre presentes) → `POST /red/perfil/publicar` → BR-PRF-001 → guardar `publicadoAt` + AuditLog + evento → 200 → la vista pasa a «Público» con un link copiable a `/@alias`.

### 9.2 Consola de plataforma

| ID | Vista | Contenido |
|---|---|---|
| PRF-V06 | Red → Perfiles | Buscar por @alias; estado; suspender o reactivar con motivo; historial del AuditLog |

### 9.3 Panel del negocio

No cambia en este SSD. El ítem «Red» del panel (D-RED-13b) nace con CRE-001.

Accesibilidad: el alias con `aria-describedby` hacia su regla; mensajes en `aria-live="polite"`; interruptores con `role="switch"` y `aria-checked`.

## 10. Process Intelligence

Event log `network-profiles` con las actividades ProfileCreated, ProfilePublished, ProfileHidden, ProfileSuspended, CapabilityActivated, CapabilityPaused y CapabilitySuspended.

Análisis:
- tiempo desde que se crea un perfil hasta que se publica;
- proporción de perfiles que se publican;
- capacidades activadas por semana;
- suspensiones y su tiempo de resolución.

Nunca se arma un ranking de personas.

## 11. Seguridad

- Test de aislamiento: la persona A no lee ni edita el perfil de la persona B, ni siquiera con el `userId` de B en la URL o en el cuerpo.
- Test de que la vista pública no filtra campos privados: la respuesta no contiene `fechaNacimiento`, `email` ni `userId`.
- Test de 404 indistinguible: privado, suspendido e inexistente devuelven el mismo cuerpo.
- Suplantación: alias reservados y slugs de tiendas (D-PRF-04).
- AuditLog sin datos personales en el detalle.

## 12. Migración

- Migración aditiva: 3 tablas, CHECKs, índices y RLS de persona (`app.user_id`), más los grants para `wapsell_app` (patrón de `prisma/db-roles/grants.sql`).
- No hay backfill: nadie tiene perfil hasta que lo crea.
- Rollback: tablas nuevas y sin dependencias del ERP; se pueden quitar con una migración nueva.

## 13. Testing

| Nivel | Casos |
|---|---|
| Unit | Normalización y validación del alias; reservados; regla de 30 días; cálculo de edad |
| Integración (DB tipo CI, `shadow` + `enforce`) | CRUD propio; RLS de persona (A no ve B); publicar sin consentimiento → 400; vista pública solo con campos públicos; 404 indistinguible; menor de 18 → 403; suspensión por plataforma; borrado anonimiza; comprador sin unir → 409 |
| Frontend (vitest) | PRF-V02 a V05: validaciones, estados y modal de consentimiento |
| E2E | Crear perfil, publicar, abrir `/@alias` sin sesión y ocultar, que vuelve a 404 |

## 14. UAT

- [ ] Una persona crea su perfil, lo publica y lo comparte; otra lo ve sin estar logueada.
- [ ] Al ocultarlo, el link deja de funcionar.
- [ ] Una persona menor de 18 no puede activar «Hago contenido».
- [ ] La plataforma suspende un perfil y la persona ve el motivo.

## 15. KPIs

- Perfiles creados y publicados por semana.
- Proporción publicados sobre creados.
- Capacidades activas por tipo.
- Suspensiones.

## 16. Decisiones (APROBADAS 2026-12-17, opción recomendada)

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-PRF-01 | Dirección del perfil público | A) `wapsell.com/@alias` · B) `/red/alias` · C) `/u/alias` | **A** |
| D-PRF-02 | ¿Cómo se verifican los 18 años? | A) Fecha de nacimiento declarada + aceptación de términos (y verificación ARCA solo para quien cobre honorarios, más adelante) · B) DNI con ARCA para todos · C) Solo declaración «soy mayor» | **A** |
| D-PRF-03 | Cambio de alias | A) Cada 30 días, reserva de 90 · B) Libre · C) Nunca | **A** |
| D-PRF-04 | ¿Un alias puede ser igual al slug de una tienda? | A) No, salvo que la persona sea dueña de esa tienda · B) Sí · C) Nunca, ni el dueño | **A** |
| D-PRF-05 | ¿La foto del perfil es la misma de la cuenta? | A) Sí, una sola foto · B) Foto aparte para la Red | **A** |
| D-PRF-06 | ¿El perfil muestra la zona? | A) Opcional, provincia y localidad · B) Obligatoria · C) Nunca | **A** |

## 17. Trazabilidad

| Regla | Origen | Test |
|---|---|---|
| BR-PRF-001 | D-RED-04 | Publicar sin consentimiento → 400 |
| BR-PRF-004 | D-RED-08 | Menor de 18 → 403 |
| §6 RLS persona | D-RED-05, R-RED-006..010 | A no ve B |
| BR-PRF-007/009 | R-RED-005/009 | 404 indistinguible; sin campos privados |
| BR-PRF-008 | D-IAM2-04 | Borrado anonimiza |
