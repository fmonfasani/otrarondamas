# SSD-PLT-001 — Plataforma: la administración de Wapsell sobre todos los negocios

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-PLT-001. El archivo conserva el nombre `SPEC-PLT-001_Platform_Administration_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-PLT-01..09 **APROBADAS** (§37.2): D-PLT-03 B el 2026-12-26 (planes modelados ya) y las demás con la opción sugerida el 2026-12-28; ninguna implementada todavía, salvo lo que ya hizo D-PLT-03. Heredadas como aprobadas: OR-B4-020, OR-B4-038 (primera etapa: solo lectura y agregados), OR-B4-039 (alta de negocios desde la plataforma), OR-B4-040 (salud, actividad, uso de funciones y auditoría de plataforma), OR-B4-042 (alta solo con MFA), OR-B4-060 C3 (Pedidos a Wapsell, Owner 2026-12-03), ADR-IDN-014 (negocio interno) |
| Fecha | 2026-12-19 |
| Dominio | Platform Administration |
| Se usa en | **Plataforma** (`/:lang/platform-admin/*`, 28 rutas) y, del lado del negocio, Pedidos a Wapsell |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | TEN (negocios), IAM (identidad, MFA, roles), auditoría, ORD (pedidos para métricas), sistema de diseño, Gestión de Desarrollo |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-PLT-001-bpmn/`](SSD-PLT-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 16 secciones cortas: planes, suscripciones, entitlements, provisioning y acceso de soporte |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (acceso por lista de emails, métricas y salud, alta con MFA, roles diseñados por negocio, sistema de diseño, Pedidos a Wapsell, Gestión de Desarrollo; no hay planes ni suscripciones), 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-PLT-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-PLT con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC): 01 A, 02 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Plataforma responde tres preguntas del equipo de Wapsell: **cómo están los negocios**, **qué necesitan de nosotros** y **cómo se crea o se ajusta un negocio** sin meterse en sus datos.

Analogía: es la administración del edificio. Ve qué departamentos tienen problemas, recibe los pedidos de los inquilinos y da de alta departamentos nuevos, pero no entra a leer la correspondencia de nadie.

Dónde está hoy (verificado en `26c3d9f`):
- **Acceso:** `PlatformAdminGuard` deja pasar solo a usuarios internos cuyo email está en `PLATFORM_ADMIN_EMAILS`; sin lista, nadie entra. No depende de roles de negocio. La MFA se exige solo para crear negocios.
- **Métricas y salud** (OR-B4-038, OR-B4-040): inicio con totales, salud de negocios por gravedad, actividad por mes, uso de funciones, rendimiento por ruta y auditoría de lo que hizo el equipo de Wapsell. Solo agregados, nunca datos personales de los clientes de los negocios.
- **Negocios:** lista, detalle (deja `PLATFORM_VIEW` en la auditoría del negocio), alta con MFA (`PLATFORM_CREATE`) y diseño de roles por negocio (`PLATFORM_ROL_DISENADO`, `PLATFORM_ROL_BAJA`).
- **Pedidos a Wapsell** (OR-B4-060 C3): el Owner pide un cambio de rol, un rol nuevo u otra cosa; la plataforma lo atiende (`ABIERTO`, `EN_CURSO`, `RESUELTO`, `RECHAZADO`).
- **Sistema de diseño:** registro de tokens, versiones, borrador, validación de contraste, publicación y restauración (`DesignTokenVersion`).
- **Gestión de Desarrollo:** tickets, proyectos, procesos, releases, roadmap, arquitectura y evolución de Wapsell, en 20 tablas `Dev*` sin RLS a las que el rol de la App no tiene acceso.
- **No existen** planes, suscripciones, límites de uso, aprovisionamiento ni acceso de soporte a los datos de un negocio.

## 3. Contexto del negocio

Wapsell es un equipo chico que administra pocos negocios (4 en producción según la auditoría del 2026-12-07). Necesita ver quién está trabado, crear negocios a mano para clientes asistidos y responder pedidos, sin la tentación de mirar datos de clientes ajenos. El cobro del servicio todavía no existe.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| Entrar a la plataforma no pide MFA | MFA para todo el acceso (D-PLT-01) |
| No se puede suspender un negocio | Comando a TEN desde el detalle del negocio (D-PLT-06, D-TEN-01) |
| No hay planes ni cobro del servicio | Plan único hasta que haya precios (D-PLT-03) |
| Soporte no puede ver lo que ve el Owner | Decidir si se abre acceso temporal (D-PLT-04) |
| Gestión de Desarrollo mezclada con la administración | Ubicarla como submódulo con su spec (D-PLT-05) |

## 5. Alcance funcional y exclusiones

**Incluye:** acceso del equipo de Wapsell; métricas, salud, actividad, adopción, rendimiento y auditoría de plataforma; alta y detalle de negocios; diseño de roles por negocio; Pedidos a Wapsell; sistema de diseño; Gestión de Desarrollo (como submódulo); planes y suscripciones (PROPUESTO).

**Excluye:** el negocio y sus ajustes (SPEC-TEN-001); identidades y membresías (SPEC-IAM-001); datos comerciales de cada negocio; la factura de la suscripción la emite Billing con el CUIT de Wapsell (SPEC-BIL-001).

## 6. Actores, roles y permisos

| Actor | Qué hace | Control | Estado |
|---|---|---|---|
| Administrador de Wapsell | Lee métricas y negocios; atiende pedidos; diseño; desarrollo | Email en `PLATFORM_ADMIN_EMAILS` (`PLATFORM_BUSINESSES_VIEW`) | EXISTENTE |
| Administrador con MFA | Crea negocios | Guard + MFA (`PLATFORM_BUSINESSES_MANAGE`) | EXISTENTE |
| Owner de un negocio | Hace Pedidos a Wapsell | `USERS_MANAGE` y el servicio verifica que sea Owner | EXISTENTE |
| Soporte | Ve datos de un negocio con permiso temporal | — | PROPUESTO (D-PLT-04) |

## 7. Contexto del dominio y DDD

Plataforma no es dueña de los negocios: los crea y los consulta a través de TEN e IAM. Es dueña de los **Pedidos a Wapsell**, del **sistema de diseño** publicado y, como submódulo, de la **Gestión de Desarrollo**. Sus métricas son proyecciones de lectura sobre todos los negocios.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  PLT["Plataforma"] -- "alta (createBusinessWithOwner)" --> TEN["Negocios"]
  PLT -- "roles diseñados" --> IAM["IAM"]
  PLT -- "lee agregados" --> ALL["Pedidos, ventas, clientes de todos"]
  PLT -- "PLATFORM_* en su auditoría" --> AUD["Auditoría del negocio"]
  OWN["Owner"] -- "Pedido a Wapsell" --> PLT
  PLT -- "tokens publicados" --> UI["Panel, App y plataforma"]
  PLT --- DEV["Gestión de Desarrollo"]
  PLT -. "suspender (PROPUESTO)" .-> TEN
  PLT -. "suscripción a facturar (PROPUESTO)" .-> BIL["Facturación"]
```

## 9. Dependencias con otros dominios

| Dominio | Relación | Estado |
|---|---|---|
| TEN | Alta y detalle de negocios | EXISTENTE |
| IAM | MFA del administrador; roles diseñados por negocio | EXISTENTE |
| Auditoría | Escribe `PLATFORM_*` en la auditoría de cada negocio; lee las propias | EXISTENTE |
| ORD, SAL, CUS | Conteos para métricas y salud | EXISTENTE |
| BIL, PAY | Factura y cobro de la suscripción | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| Plataforma | La administración de Wapsell sobre todos los negocios |
| Salud | Lista de negocios que necesitan atención, por gravedad (OR-B4-040) |
| Adopción | Qué funciones usa cada negocio |
| Pedido a Wapsell | Lo que un Owner le pide al equipo (cambio de rol, rol nuevo, otro) |
| Rol diseñado | Rol a medida que la plataforma arma para un negocio |
| Gestión de Desarrollo | Herramienta interna de Wapsell para su propia evolución |

## 11. Procesos AS-IS

| ID | Proceso | Pasos | Estado |
|---|---|---|---|
| P-PLT-01 | Mirar la plataforma | Entrar → inicio con totales → salud, actividad, uso, rendimiento | EXISTENTE |
| P-PLT-02 | Ver un negocio | Lista → detalle → queda `PLATFORM_VIEW` en la auditoría del negocio | EXISTENTE |
| P-PLT-03 | Crear un negocio | Estado de alta → con MFA → `POST businesses` → `PLATFORM_CREATE` | EXISTENTE |
| P-PLT-04 | Diseñar un rol | Detalle del negocio → roles → diseñar o dar de baja | EXISTENTE |
| P-PLT-05 | Atender un Pedido a Wapsell | El Owner pide → la plataforma lo ve → `EN_CURSO` → `RESUELTO` o `RECHAZADO` con respuesta → `PLATFORM_PEDIDO_ATENDIDO` | EXISTENTE |
| P-PLT-06 | Publicar el diseño | Cargar borrador → validar contraste → publicar → restaurar una versión | EXISTENTE |
| P-PLT-07 | Gestión de Desarrollo | Tickets, proyectos, procesos, releases, roadmap, arquitectura, evolución | EXISTENTE (spec propia) |

## 12. Procesos TO-BE

| ID | Proceso | Cambio | Decisión |
|---|---|---|---|
| P-PLT-08 | Suspender o reactivar | Desde el detalle, con motivo, comando a TEN | D-PLT-06 |
| P-PLT-09 | Asignar plan | Plan único gratis hasta tener precios | D-PLT-03 |
| P-PLT-10 | Acceso de soporte | Motivo, alcance, aprobación del Owner, expiración | D-PLT-04 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-PLT-01 | Métricas y salud | Administrador | Agregados | EXISTENTE |
| P-PLT-02 | Ver negocio | Administrador | Detalle y auditoría | EXISTENTE |
| P-PLT-03 | Alta | Administrador con MFA | Negocio | EXISTENTE |
| P-PLT-04 | Roles | Administrador | Rol del negocio | EXISTENTE |
| P-PLT-05 | Pedidos a Wapsell | Owner | Respuesta | EXISTENTE |
| P-PLT-06 | Diseño | Administrador | Tokens publicados | EXISTENTE |
| P-PLT-07 | Desarrollo | Equipo | Tickets y releases | EXISTENTE |
| P-PLT-08..10 | Suspender, plan, soporte | — | — | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos |
|---|---|---|---|---|
| CU-PLT-01 | Ver qué negocio necesita ayuda | Administrador | Salud ordenada por gravedad | Sin alertas |
| CU-PLT-02 | Dar de alta un cliente asistido | Administrador | Alta con MFA | Sin MFA: 423 |
| CU-PLT-03 | Pedir un rol nuevo | Owner | Pedido a Wapsell | Ya hay uno abierto (A verificar) |
| CU-PLT-04 | Cambiar el color de la marca de Wapsell | Administrador | Borrador, contraste, publicar | Contraste insuficiente: no publica |
| CU-PLT-05 | Entrar sin estar en la lista | Cualquiera | 403 | — |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-PLT-01 | Como Wapsell quiero ver qué negocios están trabados sin ver datos de sus clientes | Solo agregados (EXISTENTE) |
| HU-PLT-02 | Como Owner quiero saber cuándo Wapsell entró a mi negocio | `PLATFORM_VIEW` en mi auditoría, tema «Wapsell» (EXISTENTE) |
| HU-PLT-03 | Como Wapsell quiero que entrar a la plataforma pida MFA | D-PLT-01 |
| HU-PLT-04 | Como Wapsell quiero suspender un negocio con motivo | D-PLT-06 |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-PLT-001 | El acceso a la plataforma no depende de roles de negocio: lista de emails internos; sin lista, nadie entra | `platform-admin.guard.ts` | EXISTENTE |
| BR-PLT-002 | Crear negocios requiere MFA del administrador | OR-B4-042 | EXISTENTE |
| BR-PLT-003 | La plataforma ve agregados, nunca datos personales de los clientes de un negocio | OR-B4-038, OR-B4-040 | EXISTENTE |
| BR-PLT-004 | Cada vez que Wapsell abre, crea o cambia algo de un negocio queda en la auditoría de ese negocio | `PLATFORM_*` en el catálogo | EXISTENTE |
| BR-PLT-005 | El negocio interno de Wapsell queda fuera de métricas y del directorio | ADR-IDN-014 | EXISTENTE |
| BR-PLT-006 | Solo el Owner hace Pedidos a Wapsell | OR-B4-060 C3 | EXISTENTE |
| BR-PLT-007 | Las tablas de Gestión de Desarrollo son de plataforma: sin RLS y sin acceso del rol de la App | comentario del schema, `db-roles/grants.sql` | EXISTENTE |
| BR-PLT-008 | Un cliente ve su pedido de desarrollo solo como su Pedido a Wapsell (D-GD-2) | schema | EXISTENTE |
| BR-PLT-009 | No hay acceso de soporte a datos de un negocio sin motivo, alcance, aprobación y expiración | v0.1 regla 2 | PROPUESTO |

## 17. Validaciones y excepciones

| Situación | Respuesta | Estado |
|---|---|---|
| Usuario no interno o sin email | 403 «Se requiere una identidad interna de Wapsell» | EXISTENTE |
| Email fuera de la lista | 403 | EXISTENTE |
| Alta sin MFA | 423 con el motivo | EXISTENTE |
| No Owner hace un Pedido a Wapsell | Rechazo del servicio | EXISTENTE |
| Diseño con contraste insuficiente | No se valida el borrador | EXISTENTE (`design-contrast.ts`) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class PedidoWapsell {
    tipo
    asunto
    detalle
    estado
    respuesta
    atendidoPor
  }
  class DesignTokenVersion {
    numero
    tokens
    publicadaAt
  }
  class DevTicket {
    tipo
    estado
  }
  class Plan {
    nombre
    limites
  }
  class Suscripcion {
    estado
    desde
  }
  DevTicket "0..1" --> "0..1" PedidoWapsell : de un cliente
  Plan "1" --> "*" Suscripcion : PROPUESTO
```

`Plan` y `Suscripcion` son PROPUESTOS; el resto EXISTENTE.

## 19. Modelo de datos conceptual y lógico

- **EXISTENTE:** `PedidoWapsell` (con `businessId`), `DesignTokenVersion`, 20 tablas `Dev*` de Gestión de Desarrollo (sin `businessId`), y los `PLATFORM_*` en `AuditLog`.
- **PROPUESTO:** `Plan`, `Suscripcion`, `AccesoSoporte` (D-PLT-03, D-PLT-04). `Entitlement`, `UsageMeter` y `ProvisioningJob` de v0.1 quedan sin uso mientras haya un solo plan.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  EMPRESA ||--o{ PEDIDO_WAPSELL : pide
  PEDIDO_WAPSELL |o--o| DEV_TICKET : genera
  DEV_PROYECTO ||--o{ DEV_PROYECTO_PROCESO : abarca
  DEV_PROCESO ||--o{ DEV_PROCESO_VERSION : versiona
  DEV_RELEASE ||--o{ DEV_RELEASE_TICKET : incluye
```

| Entidad | Campo | Regla | Estado |
|---|---|---|---|
| `PedidoWapsell` | `tipo` | `CAMBIO_ROL`, `ROL_NUEVO`, `OTRO` (texto) | EXISTENTE |
| `PedidoWapsell` | `estado` | `ABIERTO`, `EN_CURSO`, `RESUELTO`, `RECHAZADO` (texto) | EXISTENTE |
| `PedidoWapsell` | `atendidoPor` | id y nombre como texto: no son del negocio | EXISTENTE |
| `DesignTokenVersion` | versión publicada | Se puede restaurar | EXISTENTE |

## 21. Estados y transiciones

### 21.1 Pedido a Wapsell (EXISTENTE)

```mermaid
stateDiagram-v2
  [*] --> ABIERTO: el Owner pide
  ABIERTO --> EN_CURSO: Wapsell lo toma
  EN_CURSO --> RESUELTO
  EN_CURSO --> RECHAZADO
  ABIERTO --> RECHAZADO
  RESUELTO --> [*]
  RECHAZADO --> [*]
```

### 21.2 Suscripción (D-PLT-03; cobro aprobado por OR-B4-074)

> **OR-B4-074 (Owner 2026-12-30):** el negocio paga su plan a Wapsell con débito mensual de Mercado Pago. Implementado:
> `SuscripcionWapsell` (PENDIENTE → ACTIVA → EN_MORA → CANCELADA) y `PagoSuscripcion`, en `apps/api/src/suscripcion/`. A los 7 días
> sin pagar se pausa la tienda (`Empresa.pausadaPorPagoAt`); vuelve a abrir con el próximo pago aprobado. El diagrama de abajo es
> la propuesta original.
>
> **OR-B4-075 (Owner 2026-12-30):** pagan solo los negocios que se registran desde entonces (`Empresa.cobroPlanDesde`); los que ya
> existían no pagan. El negocio nuevo carga primero una tarjeta de crédito o débito: hasta entonces el panel solo abre «Tu plan» y la
> tienda está cerrada. Con la tarjeta, 14 días gratis y el primer débito después. Al dar de baja, el plan sigue hasta el último día
> pagado y después se pausa la tienda.

```mermaid
stateDiagram-v2
  [*] --> ACTIVA: plan asignado
  ACTIVA --> EN_MORA: no pagó
  EN_MORA --> ACTIVA: pagó
  EN_MORA --> CANCELADA: vence el plazo
  ACTIVA --> CANCELADA: el Owner da de baja
  CANCELADA --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Plataforma — contexto
  Person(admin, "Equipo de Wapsell")
  Person(owner, "Owner de un negocio")
  System(sys, "Wapsell", "Plataforma, panel y API")
  Rel(admin, sys, "Administra")
  Rel(owner, sys, "Pedidos a Wapsell")
```

```mermaid
C4Container
  title Plataforma — contenedores
  Container(web, "Plataforma", "Remix", "28 rutas platform-admin")
  Container(api, "API", "NestJS", "platform-admin, pedidos-wapsell, design-system")
  ContainerDb(db, "PostgreSQL", "Prisma", "Todos los negocios, Dev*, DesignTokenVersion")
  Rel(web, api, "Bearer de usuario interno")
  Rel(api, db, "Cliente del sistema")
```

```mermaid
C4Component
  title Plataforma — componentes
  Container_Boundary(api, "API") {
    Component(g, "PlatformAdminGuard", "Guard", "Lista de emails")
    Component(c, "PlatformAdminController", "/platform-admin", "Métricas, negocios, diseño, pedidos")
    Component(i, "PlatformInsightsService", "Servicio", "Salud, actividad, adopción, auditoría")
    Component(r, "BusinessRolesDesignService", "Servicio", "Roles por negocio")
    Component(d, "Gestión de Desarrollo", "Controladores en desarrollo/", "Tickets a releases")
    Component(p, "PedidosWapsellController", "/pedidos-wapsell", "Lado del Owner")
  }
  Rel(c, g, "")
  Rel(c, i, "")
  Rel(c, r, "")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| Guard | `platform-admin/platform-admin.guard.ts` | EXISTENTE |
| Controlador y servicio | `platform-admin.controller.ts`, `platform-admin.service.ts` | EXISTENTE |
| Métricas | `platform-insights.service.ts` | EXISTENTE |
| Alta | `create-business.ts`, `business-creation-gate.ts` | EXISTENTE |
| Roles por negocio | `business-roles-design.service.ts` | EXISTENTE |
| Gestión de Desarrollo | `platform-admin/development/*` (6 controladores bajo `/platform-admin/desarrollo`) | EXISTENTE |
| Pedidos a Wapsell | `pedidos-wapsell/*` | EXISTENTE |
| Sistema de diseño | `design-system/*` | EXISTENTE |
| Planes y suscripciones | `Empresa.plan`, `negocio/planes.ts` | EXISTENTE (planes); suscripción y cobro PROPUESTOS |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE (todo con `PlatformAdminGuard`)

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/platform-admin/overview`, `/performance`, `/health`, `/activity`, `/adoption`, `/audit` | Métricas, salud, actividad, uso, rendimiento y auditoría de plataforma |
| GET | `/platform-admin/businesses`, `/businesses/:id`, `/businesses/creation-status` | Negocios |
| POST | `/platform-admin/businesses` | Alta (MFA) |
| GET, PUT, POST, DELETE | `/platform-admin/design-system/*` | Registro, versiones, borrador, validar, publicar, restaurar |
| GET, PATCH | `/platform-admin/pedidos`, `/pedidos/:id` | Atender Pedidos a Wapsell |
| varios | `/platform-admin/desarrollo/*` | Gestión de Desarrollo |
| GET, POST | `/pedidos-wapsell` | Lado del Owner (`USERS_MANAGE`) |

### 24.2 PROPUESTO

| Método | Ruta | Decisión |
|---|---|---|
| POST | `/platform-admin/businesses/:id/suspender`, `/reactivar` | D-PLT-06 |
| GET, PUT | `/platform-admin/businesses/:id/plan` | D-PLT-03 |
| POST | `/platform-admin/businesses/:id/acceso-soporte` | D-PLT-04 |

## 25. Eventos de dominio e integración

Hoy, auditoría: `PLATFORM_VIEW`, `PLATFORM_CREATE`, `PLATFORM_ROL_DISENADO`, `PLATFORM_ROL_BAJA`, `PLATFORM_PEDIDO_ATENDIDO`, `PEDIDO_WAPSELL_CREADO`. La publicación del diseño no aparece en el catálogo (A verificar si se audita). PROPUESTO: `PlanAssigned`, `SubscriptionInvoiceDue` (lo consume Billing), `SupportAccessGranted`, `BusinessSuspensionRequested`.

## 26. Arquitectura frontend

28 rutas `_platform.$lang.platform-admin.*`: inicio, actividad, auditoría, catálogos base y propuestas, desarrollo (14 rutas), diseño, negocios (lista, detalle, roles, nuevo), pedidos, rendimiento, salud y uso. Siguen el marco `panel-layout` en distinto grado (A verificar pantalla por pantalla).

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Plat["Plataforma"]
    V01["PLT-V01 Inicio y salud"]
    V02["PLT-V02 Negocios"]
    V03["PLT-V03 Pedidos a Wapsell"]
    V04["PLT-V04 Diseño"]
    DEV["Gestión de Desarrollo (spec propia)"]
  end
  V01 --> V02
  V02 --> V03
  V01 --> V04
  V01 --> DEV
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Entrar"] --> B{"¿Email en la lista?"}
  B -- No --> C["403"]
  B -- Sí --> D["PLT-V01 Inicio"]
  D --> E["Salud"] --> F["PLT-V02 Detalle del negocio"]
  F --> G["Roles"]
  F --> H["Pedidos del negocio"]
```

### 27.3 User journey

```mermaid
journey
  title Mañana del equipo de Wapsell
  section Mirar
    Abre Salud y ve dos negocios trabados: 4: Wapsell
  section Ayudar
    Responde un Pedido a Wapsell: 4: Wapsell
    Diseña un rol a medida: 3: Wapsell
  section Crecer
    Da de alta un cliente asistido con MFA: 4: Wapsell
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V02["PLT-V02 Negocios"]
    L["Lista"] --> D["Detalle"] --> R["Roles"]
  end
  D -- "GET /platform-admin/businesses/:id" --> API["API"]
  API -- "PLATFORM_VIEW" --> AUD["Auditoría del negocio"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Verificando
  Verificando --> SinAcceso: fuera de la lista
  Verificando --> Viendo
  Viendo --> CreandoNegocio: con MFA
  Viendo --> AltaBloqueada: sin MFA
```

### PLT-V01 — Inicio y salud

| Atributo | Especificación |
|---|---|
| KPIs | Negocios (y nuevos en 30 días), personas en equipos, clientes, pedidos |
| Bloques | Salud por gravedad, actividad por mes, uso de funciones, rendimiento |

### PLT-V02 — Negocios

| Atributo | Especificación |
|---|---|
| Contenido | Lista, detalle con métricas del negocio, roles, alta |
| Regla | Abrir el detalle deja `PLATFORM_VIEW` |

### PLT-V03 — Pedidos a Wapsell

| Atributo | Especificación |
|---|---|
| Contenido | Pedidos de todos los negocios con estado |
| Acciones | Tomar, resolver, rechazar con respuesta |

### PLT-V04 — Diseño

| Atributo | Especificación |
|---|---|
| Contenido | Tokens, borrador, contraste, versiones |
| Acciones | Validar, publicar, restaurar |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `PLT.PEDIDO_WAPSELL` (caso: pedido; de abierto a resuelto) y `PLT.ALTA_ASISTIDA`.

### 28.B Contrato canónico

`tenant_id` = negocio que pide; `actor_id` = administrador; `result` = `RESUELTO`, `RECHAZADO`; `source` = `api.platform-admin`.

### 28.C Análisis

- Tiempo de respuesta a Pedidos a Wapsell.
- Negocios que entran y salen de la lista de salud.

### 28.D Data Mining

Ninguno.

### 28.E Process Mining

Conformidad: ningún acceso de Wapsell a un negocio sin su `PLATFORM_VIEW`.

### 28.F Visualización

PLT-V01.

### 28.G Gobierno de datos

Solo agregados; el negocio interno fuera de métricas.

## 29. Seguridad y aislamiento multi-tenant

- La plataforma usa el cliente del sistema (cruza negocios a propósito, ADR-DAT-019).
- Acceso por lista de emails, sin MFA salvo para crear (D-PLT-01).
- Las tablas `Dev*` no las ve el rol de la App (`db-roles/grants.sql`).
- Toda lectura del detalle de un negocio queda en su auditoría.

## 30. Integridad transaccional y concurrencia

- El alta es una transacción idempotente (SSD-TEN-001).
- Diseño: una sola versión publicada; publicar y restaurar crean versión (A verificar si es transaccional).
- Pedidos a Wapsell: el estado es texto sin control de transiciones en la base (A verificar en el servicio).

## 31. Auditoría y trazabilidad

`PLATFORM_*` en la auditoría de cada negocio (tema «Wapsell»); la auditoría de plataforma (`/platform-admin/audit`) lista las acciones que empiezan con `PLATFORM_`. Gestión de Desarrollo tiene su propia actividad (`DevTicketActividad`, `DevEvento`).

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Rendimiento por ruta | EXISTENTE (`/platform-admin/performance`) |
| Salud de negocios | EXISTENTE |
| Accesos de Wapsell a negocios | EXISTENTE (auditoría) |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-PLT-01 | Acceso | Cerrado si falta la lista (EXISTENTE) |
| NFR-PLT-02 | Privacidad | Sin datos personales de clientes de los negocios |
| NFR-PLT-03 | MFA | Para todo el acceso (PROPUESTO) |

## 34. Testing y estrategia QA

| Prueba | Qué cubre | Estado |
|---|---|---|
| `business-roles-design.service.spec.ts`, `design-load-draft.spec.ts` | Roles y diseño | EXISTENTE |
| `design-system/*.spec.ts` | Contraste, borrador, presets, registro | EXISTENTE |
| `development/*.spec.ts` | Estados de tickets, evolución, arquitectura, seguimiento | EXISTENTE |
| Guard con y sin lista | — | A verificar |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-PLT-01 | Un usuario fuera de la lista recibe 403 en toda la plataforma |
| UAT-PLT-02 | Abrir el detalle de un negocio queda en su auditoría |
| UAT-PLT-03 | Sin MFA no se crea un negocio |
| UAT-PLT-04 | Un Vendedor no puede hacer un Pedido a Wapsell |
| UAT-PLT-05 | Ninguna métrica muestra nombres o contactos de clientes |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| MFA para todo (D-PLT-01) | No | Los administradores activan MFA antes |
| Plan y suscripción (D-PLT-03) | Sí, aditiva | Todos en el plan único |
| Acceso de soporte (D-PLT-04) | Sí, aditiva | Sin efecto si no se usa |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-PLT-01 | Una cuenta de administrador robada ve todos los negocios | D-PLT-01 |
| R-PLT-02 | La lista de emails vive en una variable de entorno: cambiarla requiere redeploy | D-PLT-02 |
| R-PLT-03 | Gestión de Desarrollo crece dentro de Plataforma sin spec en `docs/` | D-PLT-05 |
| R-PLT-04 | No hay cobro del servicio | D-PLT-03 |

### 37.2 Decisiones

Heredadas: OR-B4-020, 038, 039, 040, 042, 060 C3; ADR-IDN-014.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-PLT-01 | ¿Entrar a la plataforma pide MFA? | Sí, para todo `/platform-admin` | Solo para escribir | Como hoy (solo para crear negocios) | **A — APROBADA 2026-12-28** |
| D-PLT-02 | ¿Cómo se da acceso al equipo? | Como hoy, lista de emails, mientras el equipo sea chico | Roles de plataforma en la base (lectura, soporte, administración) | — | **A — APROBADA 2026-12-28** |
| D-PLT-03 | ¿Planes y suscripciones? | Un plan único gratis hasta tener precios; las tablas se crean cuando se cobre | Modelarlos ya | — | **A** · **APROBADA B** por el Owner el 2026-12-26 (ver abajo) |
| D-PLT-04 | ¿Soporte puede ver datos de un negocio? | No, como hoy, hasta que haga falta; si se abre, con motivo, alcance, aprobación del Owner y expiración | Abrir acceso temporal ya | — | **A — APROBADA 2026-12-28** |
| D-PLT-05 | ¿Dónde vive Gestión de Desarrollo? | Submódulo de Plataforma con su propia spec en `docs/` | Dominio aparte en el backlog | — | **A — APROBADA 2026-12-28** |
| D-PLT-06 | ¿Cómo se suspende un negocio? | Desde el detalle, con motivo y auditoría, como comando a TEN (D-TEN-01) | No se suspende | — | **A — APROBADA 2026-12-28** |
| D-PLT-07 | ¿Métricas al vuelo o guardadas? | Al vuelo, como hoy, mientras haya pocos negocios | Fotos diarias | — | **A — APROBADA 2026-12-28** |
| D-PLT-08 | ¿Quién factura la suscripción? | Billing con el CUIT de Wapsell desde el negocio interno | Un proveedor externo | — | **A — APROBADA 2026-12-28** |
| D-PLT-09 | ¿Se audita la publicación del diseño? | Sí, con una acción `PLATFORM_DISENO_PUBLICADO` en la auditoría de plataforma | No | — | **A — APROBADA 2026-12-28** |

**D-PLT-03, decisión del Owner del 2026-12-26** (chat de trabajo: «Quiero hacer 4 planes de wapsell… nombres bien LATAM», nombres y precios elegidos en la misma conversación). Cuatro planes; cada uno suma locales y servicios al anterior:

| Plan | Precio por mes (IVA incluido) | Locales | Equipo | Productos publicados | Grupos de chat | Suma |
|---|---|---|---|---|---|---|
| Negocio | $39.000 | 1 | 2 | 300 | 3 | Tienda, chat, pedidos, catálogo base, Mercado Pago |
| Cadena | $89.000 | Hasta 3 | 5 | 2.000 | 6 | Envíos y repartidores, mensajes programados, encuestas, reportes |
| Franquicia | $499.000 | Hasta 10 | 15 | Sin límite | 10 | Roles a medida, stock por local, campañas por email |
| Holding | A consultar | Sin límite | A medida | Sin límite | A medida | Soporte dedicado, integraciones |

- **Modelo:** columna `Empresa.plan` (enum `PlanWapsell`) y `Empresa.planDesde`; precios y límites en `apps/api/src/negocio/planes.ts`. La tabla `Suscripcion` queda para cuando se cobre (D-PLT-08 sigue PENDIENTE).
- **Quién lo cambia:** solo Wapsell, desde el detalle del negocio en la plataforma (`PATCH /platform-admin/businesses/:id/plan`, `PLATFORM_BUSINESSES_MANAGE`), auditado como `PLATFORM_PLAN_CAMBIADO` en el negocio. El negocio lo ve en Ajustes.
- **Negocios existentes:** pasan a Cadena sin cargo hasta que se cobre; los nuevos empiezan en Negocio. Sin prueba gratis por ahora.
- **«Locales»:** hoy cuenta las ubicaciones de stock (`Ubicacion`); vender desde varios locales no está construido.
- **Límites aplicados** (`apps/api/src/negocio/plan-limits.ts`). Al pasarse, la API responde 409 con «Tu plan X incluye hasta N …. Para sumar más, pedí un cambio de plan desde Pedidos a Wapsell.»
  - **Grupos de chat:** al crear un grupo, cuentan los grupos del negocio no borrados. Los chats directos no cuentan, ni los grupos que arman los clientes (Owner, 2026-12-26: hasta 3 por cliente y tienda, aparte; SPEC-MSG-001 §37.2).
  - **Equipo:** al invitar y al reenviar, cuentan las personas del equipo (salvo las dadas de baja) y las invitaciones vigentes. Al activar una invitación se vuelve a controlar: una invitación mandada antes de bajar de plan no lo supera.
  - **Productos publicados:** al crear, editar, publicar en bloque e importar desde Excel. En bloque se publican todos o ninguno; al importar, la fila que no entra queda con error.
  - **Locales:** no hay nada que frenar todavía. Cada negocio tiene una sola ubicación (la principal) y no existe una forma de crear otra.
  - Bajar de plan no saca nada: lo que ya existe queda; solo se frena lo nuevo.
  - Los clientes del chat podrán crear hasta 3 grupos, sin plan. Hoy solo el negocio crea grupos; es un trabajo aparte.

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-PLT-001 | OR-B4-020, 038 | Todos | `/platform-admin/*` | Todas | A verificar |
| BR-PLT-002 | OR-B4-042 | P-PLT-03 | `POST businesses` | PLT-V02 | `business-creation-gate` (A verificar) |
| BR-PLT-003, 005 | OR-B4-040, ADR-IDN-014 | P-PLT-01 | `/health`, `/activity`, `/adoption` | PLT-V01 | A verificar |
| BR-PLT-004 | catálogo `PLATFORM_*` | P-PLT-02, 04, 05 | varios | PLT-V02, V03 | `p15-1-auditoria` (A verificar) |
| BR-PLT-006 | OR-B4-060 C3 | P-PLT-05 | `/pedidos-wapsell` | PLT-V03 | A verificar |

## 39. Diagramas de secuencia

### 39.1 Ver un negocio

```mermaid
sequenceDiagram
  actor W as Administrador
  participant G as PlatformAdminGuard
  participant C as PlatformAdminController
  participant DB as PostgreSQL
  W->>G: GET /platform-admin/businesses/:id
  G->>G: email en la lista
  G->>C: pasa
  C->>DB: agregados del negocio
  C->>DB: PLATFORM_VIEW en su auditoría
  C-->>W: detalle
```

### 39.2 Pedido a Wapsell

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as PedidosWapsellService
  actor W as Administrador
  O->>P: pedir un rol nuevo
  P->>P: verifica que sea Owner
  P-->>W: aparece ABIERTO en la plataforma
  W->>P: EN_CURSO y después RESUELTO con respuesta
  P-->>O: ve la respuesta
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-PLT-001-bpmn/PLT-pedido-a-wapsell.bpmn`](SSD-PLT-001-bpmn/PLT-pedido-a-wapsell.bpmn) | P-PLT-05: Pedido a Wapsell | Owner, Sistema, Wapsell | AS-IS |
| [`SSD-PLT-001-bpmn/PLT-acceso-y-alta.bpmn`](SSD-PLT-001-bpmn/PLT-acceso-y-alta.bpmn) | P-PLT-02 y 03: acceso, detalle y alta | Wapsell, Sistema | AS-IS |
