# SSD-TEN-001 — Negocios: el negocio como unidad aislada, su alta y sus ajustes

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-TEN-001. El archivo conserva el nombre `SPEC-TEN-001_Business_Tenancy_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.5 (decisiones aprobadas) — sucede a 0.4 |
| Estado | **DRAFT**. Decisiones nuevas D-TEN-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: OR-B4-009, OR-B4-042 y OR-B4-044 (alta de negocios desde la plataforma solo con MFA), OR-B4-045 (alta pública de un negocio propio), OR-B4-046 regla 3 (ocultar sin stock), OR-B4-051 regla 1 (descuentos por medio de pago), OR-B4-054 (envío y retiro), ADR-IDN-014 (negocio interno de Wapsell), ADR-DAT-019 (cliente del sistema), `businessId` siempre (Owner, 2026-12-13) |
| Fecha | 2026-12-28 |
| Dominio | Business & Tenancy |
| Se usa en | **Panel** (Ajustes, Tu marca) y, por debajo, en toda la API (contexto del negocio) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | IAM (usuario, membresía y rol), PLT (alta desde la plataforma), ORG (equipo), Integraciones (Georef para la ubicación, ARCA para el CUIT) |
| Baseline de código revisado | `main` `999c05ebf85f65129096743c8739bee048629e4f`, 2026-12-28 (post merge PR #728; reconciliación selectiva, no certifica todas las secciones) |
| BPMN | [`SSD-TEN-001-bpmn/`](SSD-TEN-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual (Business, BusinessProfile, BusinessSetting, BusinessDomain) y ciclo PENDING → ACTIVE → SUSPENDED → CLOSED |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (`Empresa` sin estado de ciclo de vida general, `configuracion` en JSON con claves de varios dominios, alta pública y desde la plataforma, contexto por la única membresía activa, Ajustes y Tu marca), 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-TEN-01..09` |
| 0.3 | 2026-12-28 | Reconciliación contra main `529a2ce`: se documentan los campos de suspensión por moderación OR-B4-065, el límite de BusinessContext V1 y la coexistencia del selector legacy basado en UserEmpresa. No modifica código ni schema |
| 0.4 | 2026-12-28 | Se actualiza la referencia de baseline al merge de PR #728 (`999c05e`); la evidencia de código sigue sin cambios en este merge documental. No modifica código ni schema |
| 0.5 | 2026-12-28 | El Owner aprueba D-TEN con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC): 01 A, 02 A, 03 B, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Negocios responde tres preguntas: **qué es un negocio en Wapsell**, **cómo nace** y **de qué negocio es cada pedido que llega a la API**.

Analogía: el negocio es el departamento de un edificio. Tiene su llave (el `businessId`), su portero que no deja pasar a nadie de otro piso (RLS) y su placa en la puerta (nombre, dirección, marca).

Dónde está hoy (reconciliación documental contra `main` `999c05ebf85f65129096743c8739bee048629e4f`, 2026-12-28):
- **La tabla es `Empresa`**: `nombre` y `slug` únicos, `handle` único opcional, `configuracion` JSON, `interno`, `pedidosPausadosHasta` y campos del CUIT. Tiene además `suspendidaAt` y `suspensionMotivo` por OR-B4-065: suspensión de moderación que detiene tienda/productos/nuevos pedidos, pero no equivale al estado general de ciclo de vida `ACTIVO/SUSPENDIDO/CERRADO`, que sigue PROPUESTO.
- **Alta:** pública con email o Google (OR-B4-045, hasta 20 por hora en total) o desde la plataforma por un administrador con MFA (OR-B4-042, 423 sin MFA). Las dos usan `createBusinessWithOwner`: negocio, caja, usuario Owner con legajo aprobado, `User`, membresía Owner activa.
- **Contexto:** el `BusinessContextService` nuevo resuelve `User` → `Membership` y falla cerrado si no hay una activa o hay más de una. El módulo declara que esta vía se consume en nuevas superficies; el ERP legacy mantiene `AuthenticatedUser/empresaId`. Además, `AuthService.switchBusiness` sigue usando `Usuario.UserEmpresa`; no confundir ambos caminos.
- **Ajustes** (`/negocio`, `/negocio/precios`, `/negocio/ubicacion`, `/negocio/envios`, `/negocio/marca`): contacto, horario como texto, ocultar sin stock, aparecer en el explorador, descuentos por medio de pago, ubicación con Georef, envío y retiro, paleta, logo y pie de comprobantes.
- **Restos sin uso:** `BusinessMiddleware` busca el negocio por `handle` en `businesses/:handle/api/*`, pero no hay rutas ahí; `/tenants/my-empresas` no lo llama la App.

## 3. Contexto del negocio

Wapsell es multi-negocio desde la base: cada almacén ve solo lo suyo. El Owner abre su negocio solo (alta pública) y lo configura en Ajustes: cómo lo encuentran, cómo entrega y cómo se ve su marca. La plataforma de Wapsell administra los negocios desde arriba (SPEC-PLT-001).

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| No se puede suspender ni cerrar un negocio | Estado de ciclo de vida comandado por la plataforma (D-TEN-01) |
| `configuracion` es un JSON sin esquema ni versión | Validar por clave con versión (D-TEN-04) |
| El horario es texto: la tienda no sabe si está abierta | Horario estructurado opcional (D-TEN-05) |
| Restos de identificadores y rutas viejas | Retirar `handle`, el middleware y `my-empresas` (D-TEN-06, D-TEN-07) |
| Una persona no puede tener dos negocios | Decidir cuándo (D-TEN-03) |

## 5. Alcance funcional y exclusiones

**Incluye:** el negocio y su identidad; alta; contexto del negocio en los flujos que consumen `BusinessContextService` (no afirmar que toda la API legacy ya migró); ajustes del negocio (contacto, tienda, precios por medio de pago, ubicación, envíos, marca); pausa de pedidos online (la escribe Pedidos sobre `Empresa`).

**Excluye:** planes, soporte y métricas de la plataforma (SPEC-PLT-001); equipo e invitaciones (SPEC-ORG-001); usuarios, membresías y roles (SPEC-IAM-001); perfil fiscal del emisor (SPEC-BIL-001); CUIT (lo usa BIL; sus reglas viven en `arca/`); catálogo y precios de lista (SPEC-CAT-001).

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso | Estado |
|---|---|---|---|
| Persona nueva | Registra su negocio y queda como Owner | Público, con verificación de email o Google | EXISTENTE (OR-B4-045) |
| Administrador de Wapsell con MFA | Crea un negocio | Guard de plataforma + MFA | EXISTENTE (OR-B4-042) |
| Owner | Cambia identidad, ubicación, envíos y marca | `BRAND_MANAGE` | EXISTENTE |
| Owner o Admin | Cambia descuentos por medio de pago | `PRICING_CHANGE` | EXISTENTE |
| Cualquier miembro | Ve los ajustes (con `puedeEditar` en falso) | Autenticado con membresía | EXISTENTE |
| Plataforma | Suspende o cierra | Comando a este dominio | PROPUESTO (D-TEN-01) |

## 7. Contexto del dominio y DDD

Agregado **Negocio** (`Empresa`): identidad (nombre, slug, CUIT), banderas (`interno`), pausa de pedidos y ajustes como objetos de valor guardados en `configuracion`. Este dominio escribe `negocio`, `tienda`, `precios`, `ubicacion`, `envios` y `marca`; otros dominios escriben ahí también: `mercadoPago` (tokens cifrados, INT), `ventas` (tope de descuento, SAL), `devoluciones` (plazo), `respuestasRapidas` y `mensajesAutomaticos` (MSG). El `businessId` es la llave de aislamiento de todo el producto.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  IAM["IAM (usuario, membresía, rol)"] -- "membresía activa" --> TEN["Negocios"]
  PLT["Plataforma"] -- "alta con MFA; suspender (PROPUESTO)" --> TEN
  SIGN["Alta pública"] -- "createBusinessWithOwner" --> TEN
  TEN -- "businessId y rol" --> ALL["Todos los dominios"]
  TEN -- "contacto, envío, marca" --> STORE["Tienda y comprobantes"]
  GEO["Georef (INT)"] -- "dirección y coordenadas" --> TEN
  ORD["Pedidos"] -- "pedidosPausadosHasta" --> TEN
```

Negocios es el **núcleo compartido** del aislamiento: todos los dominios son conformistas con su `businessId`.

## 9. Dependencias con otros dominios

| Dominio | Relación | Estado |
|---|---|---|
| IAM | `MembershipService` da las membresías; el rol sale de la membresía | EXISTENTE |
| PLT | Alta desde la plataforma; detalle y lista de negocios | EXISTENTE |
| ORD | Escribe `pedidosPausadosHasta` (Pedidos en vivo) y lo lee al abrir pedidos | EXISTENTE |
| CHK, Explorer | Leen `configuracion.tienda` (`ocultarSinStock`, `enExplorador`) y `envios` | EXISTENTE |
| CASH | El alta crea la caja | EXISTENTE |
| BIL | Leerá el CUIT validado y el perfil fiscal | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| Negocio, Business, Empresa | El mismo concepto: la tabla se llama `Empresa` y se está renombrando |
| `businessId` | Llave de aislamiento; antes `empresaId` |
| Slug | Dirección pública de la tienda (3 a 40 caracteres, minúsculas, números y guiones) |
| Negocio interno | El de Wapsell (ADR-IDN-014): oculto al público, al directorio y a las métricas; la base no deja borrarlo |
| Membresía | Vínculo usuario–negocio con rol y estado |
| Pausa de pedidos | Hasta una hora, la tienda no toma pedidos online |

## 11. Procesos AS-IS

| ID | Proceso | Pasos | Estado |
|---|---|---|---|
| P-TEN-01 | Alta pública | Formulario → con email: link de un uso por 7 días; con Google: identidad verificada → nombre libre y slug libre → `createBusinessWithOwner` en una transacción → el Owner activa MFA en el primer ingreso | EXISTENTE (OR-B4-045) |
| P-TEN-02 | Alta desde la plataforma | Administrador con MFA → `POST /platform-admin/businesses` → `createBusinessWithOwner` (idempotente por slug) | EXISTENTE (OR-B4-042) |
| P-TEN-03 | Resolver el contexto | Usuario autenticado → su `User` → membresías activas → una sola → `businessId`, rol y membresía | EXISTENTE |
| P-TEN-04 | Cambiar los ajustes | Owner → `PATCH /negocio`, `/precios`, `/ubicacion`, `/envios`, `/marca` → en transacción, con auditoría (`NEGOCIO_UBICACION`, `NEGOCIO_ENVIOS`, `NEGOCIO_MARCA`, `NEGOCIO_LOGO`, `NEGOCIO_DESCUENTOS_MEDIO_PAGO`) | EXISTENTE |
| P-TEN-05 | Pausar pedidos | Pedidos en vivo → `pedidosPausadosHasta` → la tienda rechaza con la hora (`PEDIDOS_PAUSADOS`, `PEDIDOS_REANUDADOS`) | EXISTENTE |

## 12. Procesos TO-BE

| ID | Proceso | Cambio | Decisión |
|---|---|---|---|
| P-TEN-06 | Suspender y reactivar | La plataforma manda; el negocio queda en solo lectura y la tienda sin pedidos | D-TEN-01 |
| P-TEN-07 | Cerrar | Solo lectura por el plazo legal y después anonimización | D-TEN-02 |
| P-TEN-08 | Elegir negocio | Selector cuando una persona tenga dos | D-TEN-03 |
| P-TEN-09 | Horario de atención | Por día, opcional; la tienda avisa que está cerrada | D-TEN-05 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-TEN-01 | Alta pública | Persona | Negocio con Owner | EXISTENTE |
| P-TEN-02 | Alta desde la plataforma | Administrador | Negocio con Owner | EXISTENTE |
| P-TEN-03 | Resolver contexto | Cada pedido a la API | `businessId` y rol | EXISTENTE |
| P-TEN-04.1 | Contacto y tienda | Owner | `configuracion.negocio`, `tienda` | EXISTENTE |
| P-TEN-04.2 | Descuentos por medio | Owner o Admin | `configuracion.precios` | EXISTENTE |
| P-TEN-04.3 | Ubicación | Owner | `configuracion.ubicacion` con Georef | EXISTENTE |
| P-TEN-04.4 | Envíos | Owner | `configuracion.envios` | EXISTENTE |
| P-TEN-04.5 | Marca | Owner | `configuracion.marca` y logo | EXISTENTE |
| P-TEN-05 | Pausa de pedidos | Equipo | `pedidosPausadosHasta` | EXISTENTE |
| P-TEN-06, 07, 08, 09 | Suspender, cerrar, elegir, horario | — | — | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos |
|---|---|---|---|---|
| CU-TEN-01 | Abrir mi negocio | Persona | Registra, recibe el link, crea y activa MFA | Nombre o email ya usados: rechazo; más de 20 altas por hora: 429 |
| CU-TEN-02 | Poner la dirección | Owner | Busca en Georef y elige | Sin resultados: carga manual (A verificar) |
| CU-TEN-03 | Configurar el envío | Owner | Radio y tarifa (OR-B4-054) | Sin ubicación: no hay envío |
| CU-TEN-04 | Cambiar la marca | Owner | Paleta, logo generado o subido (hasta 2 MB), pie | Archivo grande: rechazo |
| CU-TEN-05 | Trabajar en mi negocio | Miembro | La API sabe su negocio sin que lo elija | Dos membresías activas: falla |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-TEN-01 | Como persona quiero abrir mi negocio sin esperar a nadie | Alta pública con email verificado o Google (EXISTENTE) |
| HU-TEN-02 | Como Owner quiero que nadie de otro negocio vea mis datos | El negocio sale de la membresía y RLS lo aplica (EXISTENTE) |
| HU-TEN-03 | Como Owner quiero que mi tienda diga cuándo estoy cerrado | Horario por día opcional (D-TEN-05) |
| HU-TEN-04 | Como Wapsell quiero suspender un negocio que no paga o abusa | Estado `SUSPENDIDO` comandado por la plataforma (D-TEN-01) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-TEN-001 | El negocio sale del contexto confiable (membresía activa), nunca de un id que mande el cliente | `business-context.service.ts` | EXISTENTE |
| BR-TEN-002 | Sin membresía activa, contexto denegado; con varias, también (fuera de V1) | ídem | EXISTENTE |
| BR-TEN-003 | Nombre y slug son únicos; el slug va de 3 a 40 caracteres en minúsculas, números y guiones | schema, `SLUG_PATTERN` | EXISTENTE |
| BR-TEN-004 | Un negocio nace con su caja y un Owner con legajo aprobado y membresía activa, en una sola transacción | `create-business.ts` | EXISTENTE |
| BR-TEN-005 | Desde la plataforma, solo un administrador con MFA crea negocios; el script no crea un segundo negocio en producción | OR-B4-042 | EXISTENTE |
| BR-TEN-006 | El alta pública no suma a nadie a un negocio existente; el equipo entra por invitación | OR-B4-045 | EXISTENTE |
| BR-TEN-007 | La identidad, la ubicación, los envíos y la marca los cambia el Owner (`BRAND_MANAGE`); los descuentos por medio, quien tenga `PRICING_CHANGE` | controladores de `negocio/` | EXISTENTE |
| BR-TEN-008 | Los descuentos por medio de pago van de 0 a 50 % con dos decimales | `UpdatePricingDto` | EXISTENTE |
| BR-TEN-009 | El negocio interno de Wapsell no aparece al público ni en métricas y no se puede borrar | ADR-IDN-014 | EXISTENTE |
| BR-TEN-010 | Por defecto la tienda aparece en el explorador | `negocio.service.ts` (`enExplorador !== false`) | EXISTENTE |
| BR-TEN-011 | Con pedidos pausados, la tienda rechaza pedidos online hasta la hora indicada | ORD, CHK | EXISTENTE |

## 17. Validaciones y excepciones

| Situación | Respuesta | Estado |
|---|---|---|
| Nombre de 1 o más de 120 caracteres | 400 | EXISTENTE |
| Rol sin `BRAND_MANAGE` cambia ajustes | 403 | EXISTENTE |
| Alta desde la plataforma sin MFA | 423 con el motivo | EXISTENTE |
| Más de 20 altas públicas en una hora | 429 «Hay muchos registros en este momento.» | EXISTENTE |
| Dos membresías activas | 403 «se requiere selección explícita de Business (fuera de V1)» | EXISTENTE |
| Logo de más de 2 MB | Rechazo | EXISTENTE |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Negocio {
    id
    nombre
    slug
    handle
    interno
    pedidosPausadosHasta
    cuit
    cuitEstado
  }
  class Contacto {
    telefono
    direccion
    horario
    descripcion
  }
  class AjustesTienda {
    ocultarSinStock
    enExplorador
  }
  class DescuentosPorMedio {
    descuentoEfectivo
    descuentoTransferencia
  }
  class Ubicacion
  class Envios
  class Marca {
    paleta
    logo
    pie
    logoEnComprobantes
    contactoEnComprobantes
  }
  Negocio *-- Contacto : configuracion.negocio
  Negocio *-- AjustesTienda : configuracion.tienda
  Negocio *-- DescuentosPorMedio : configuracion.precios
  Negocio *-- Ubicacion : configuracion.ubicacion
  Negocio *-- Envios : configuracion.envios
  Negocio *-- Marca : configuracion.marca
```

## 19. Modelo de datos conceptual y lógico

- **EXISTENTE:** `Empresa` (`id`, `nombre` único, `handle` único opcional, `slug` único, `configuracion` JSON, `interno`, `pedidosPausadosHasta`, campos del CUIT, `suspendidaAt` y `suspensionMotivo` de OR-B4-065, fechas). La suspensión por moderación no es el ciclo de vida general del Business. Las tablas de los dominios cuelgan por `businessId`; algunas conservan `empresaId` heredado (fase 6 del renombre, pendiente y con aprobación del Owner).
- **PROPUESTO:** `estado` y fechas de suspensión y cierre (D-TEN-01, D-TEN-02); horario estructurado (D-TEN-05); versión del esquema de `configuracion` (D-TEN-04).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  EMPRESA ||--o{ MEMBERSHIP : tiene
  EMPRESA ||--o| CAJA : tiene
  EMPRESA ||--o{ USUARIO : emplea
  EMPRESA ||--o{ PRODUCTO : vende
  EMPRESA ||--o{ PEDIDO : recibe
  EMPRESA ||--o{ AUDIT_LOG : registra
```

| Campo | Tipo | Regla | Estado |
|---|---|---|---|
| `nombre` | texto único | 2 a 120 caracteres al editar | EXISTENTE |
| `slug` | texto único | Dirección de la tienda | EXISTENTE |
| `handle` | texto único opcional | Solo lo lee el middleware sin rutas | DEPRECADO propuesto (D-TEN-06) |
| `configuracion` | JSON | Claves de varios dominios; sin esquema | EXISTENTE (D-TEN-04) |
| `interno` | booleano | ADR-IDN-014 | EXISTENTE |
| `pedidosPausadosHasta` | fecha | Pausa de pedidos online | EXISTENTE |
| `suspendidaAt` | fecha nullable | Suspensión por moderación OR-B4-065; detiene tienda/productos/nuevos pedidos | EXISTENTE |
| `suspensionMotivo` | texto nullable | Motivo de suspensión por moderación; no expone quién reportó | EXISTENTE |
| `estado` | enum | `ACTIVO`, `SUSPENDIDO`, `CERRADO` (ciclo de vida general) | PROPUESTO |

## 21. Estados y transiciones

### 21.1 Negocio (ciclo de vida general PROPUESTO, D-TEN-01 y D-TEN-02; existe suspensión por moderación OR-B4-065)

```mermaid
stateDiagram-v2
  [*] --> ACTIVO: alta
  ACTIVO --> SUSPENDIDO: la plataforma suspende
  SUSPENDIDO --> ACTIVO: la plataforma reactiva
  ACTIVO --> CERRADO: el Owner o la plataforma cierra
  SUSPENDIDO --> CERRADO
  CERRADO --> [*]: anonimizado al vencer la retención
```

### 21.2 Toma de pedidos online (EXISTENTE)

```mermaid
stateDiagram-v2
  [*] --> TomaPedidos
  TomaPedidos --> Pausado: el equipo pausa hasta una hora
  Pausado --> TomaPedidos: llega la hora o se reanuda
  TomaPedidos --> SinPedidosOnline: 90 días sin CUIT validado
  SinPedidosOnline --> TomaPedidos: CUIT validado
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Negocios — contexto
  Person(persona, "Persona que abre su negocio")
  Person(owner, "Owner")
  Person(admin, "Administrador de Wapsell")
  System(sys, "Wapsell", "Panel, plataforma y API")
  System_Ext(geo, "Georef", "Direcciones")
  System_Ext(google, "Google", "Ingreso")
  Rel(persona, sys, "Alta pública")
  Rel(owner, sys, "Ajustes")
  Rel(admin, sys, "Alta con MFA")
  Rel(sys, geo, "Buscar dirección")
  Rel(sys, google, "Identidad")
```

```mermaid
C4Container
  title Negocios — contenedores
  Container(panel, "Panel", "Remix", "Ajustes, Tu marca")
  Container(api, "API", "NestJS", "negocio, business-context, auth/signup, platform-admin")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Empresa y todo lo que cuelga")
  ContainerDb(files, "Archivos", "Volumen", "Logos")
  Rel(panel, api, "Bearer")
  Rel(api, db, "Por negocio")
  Rel(api, files, "Logo")
```

```mermaid
C4Component
  title Negocios — componentes
  Container_Boundary(api, "API") {
    Component(ctx, "BusinessContextService", "Servicio", "Membresía activa a businessId y rol")
    Component(nc, "NegocioController y NegocioService", "/negocio", "Contacto, tienda, precios, marca")
    Component(uc, "UbicacionController", "/negocio/ubicacion", "Georef")
    Component(ec, "EnviosController", "/negocio/envios", "Envío y retiro")
    Component(cb, "createBusinessWithOwner", "Función", "Alta en una transacción")
    Component(mw, "BusinessMiddleware", "Middleware", "Sin rutas (D-TEN-06)")
  }
  Rel(nc, ctx, "")
  Rel(uc, ctx, "")
  Rel(ec, ctx, "")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| Contexto del negocio | `business-context/*` (servicio, guard, decorador) | EXISTENTE |
| Ajustes | `negocio/negocio.controller.ts`, `negocio.service.ts` (452 líneas), `pricing-settings.ts`, `team-context.ts` | EXISTENTE |
| Ubicación | `negocio/ubicacion*.ts`, `georef.service.ts` | EXISTENTE |
| Envíos | `negocio/envios.controller.ts`, `envio.ts` | EXISTENTE |
| Marca | `negocio/marca*.ts` | EXISTENTE |
| Alta | `platform-admin/create-business.ts`, `business-creation-gate.ts`, `auth/signup.service.ts` | EXISTENTE |
| `BusinessMiddleware` | `business/*` (`businesses/:handle/api/*`, sin controladores) | DEPRECADO propuesto (D-TEN-06) |
| `TenantsController` | `tenants/*` (`/tenants/my-empresas`, sin uso en la App) | DEPRECADO propuesto (D-TEN-07) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

| Método | Ruta | Permiso | Qué hace |
|---|---|---|---|
| GET | `/negocio` | Miembro | Datos y `puedeEditar`, `puedeEditarPrecios` |
| PATCH | `/negocio` | `BRAND_MANAGE` | `nombre`, `telefono`, `direccion`, `horario`, `descripcion`, `ocultarSinStock`, `enExplorador` |
| PATCH | `/negocio/precios` | `PRICING_CHANGE` | `descuentoEfectivo`, `descuentoTransferencia` |
| GET, POST, PUT, DELETE | `/negocio/ubicacion`, `/buscar` | Miembro / `BRAND_MANAGE` | Ubicación con Georef |
| GET, PUT | `/negocio/envios` | Miembro / `BRAND_MANAGE` | Envío y retiro |
| GET, PATCH, POST, DELETE | `/negocio/marca`, `/logo`, `/portada` | Miembro / `BRAND_MANAGE` | Marca, logo, portada de Inicio (Owner, 2026-12-29) y estilo de las publicaciones (OR-B4-072) |
| GET, POST | `/negocio/marca/logo-ia` | `BRAND_MANAGE` | Logos dibujados con IA, según el plan (OR-B4-069) |
| POST | `/negocio/marca/portada-ia` | `BRAND_MANAGE` | Portadas dibujadas con IA, con los mismos pedidos (OR-B4-070) |
| GET | `/tenants/my-empresas` | Autenticado | Lista de negocios del usuario (sin uso) |
| POST | `/platform-admin/businesses` | Plataforma + MFA | Alta |
| — | Alta pública (`auth/signup`) | Público | Email o Google |

### 24.2 PROPUESTO

| Método | Ruta | Para qué | Decisión |
|---|---|---|---|
| POST | `/platform-admin/businesses/:id/suspender`, `/reactivar`, `/cerrar` | Ciclo de vida | D-TEN-01, D-TEN-02 |
| GET, PUT | `/negocio/horario` | Horario por día | D-TEN-05 |

## 25. Eventos de dominio e integración

Hoy no se publican eventos; los cambios quedan en auditoría (`NEGOCIO_REGISTRADO`, `NEGOCIO_UBICACION`, `NEGOCIO_ENVIOS`, `NEGOCIO_MARCA`, `NEGOCIO_LOGO`, `NEGOCIO_DESCUENTOS_MEDIO_PAGO`, `PEDIDOS_PAUSADOS`, `PEDIDOS_REANUDADOS`). PROPUESTO (D-TEN-09): `BusinessCreated`, `BusinessSuspended`, `BusinessReactivated`, `BusinessClosed`, `BusinessSettingsChanged` por el outbox de D2.

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.ajustes.tsx` (538 líneas) | Negocio, precios por medio, ubicación, envíos y ajustes de otros módulos (devoluciones, respuestas rápidas, etiquetas, automáticos, tope de descuento) | EXISTENTE; formulario según D-UI-05 |
| `_business.panel.marca.tsx` (273) | Tu marca | EXISTENTE; formulario según D-UI-05 |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel · Ajustes"]
    V01["TEN-V01 Ajustes del negocio"]
    V02["TEN-V02 Tu marca"]
  end
  subgraph Pub["Público"]
    V03["TEN-V03 Abrí tu negocio"]
  end
  subgraph Plat["Plataforma"]
    V04["TEN-V04 Estado del negocio (PROPUESTO)"]
  end
  V03 -- "alta" --> V01
  V01 <--> V02
  V04 -. "suspender o cerrar" .-> V01
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Abrí tu negocio"] --> B{"¿Email o Google?"}
  B -- Email --> C["Link de un uso"] --> D["Crear"]
  B -- Google --> D
  D --> E["Activar MFA"] --> F["Panel"]
  F --> G["TEN-V01 Ajustes"]
```

### 27.3 User journey

```mermaid
journey
  title Abrir y preparar el negocio
  section Abrir
    Registra el negocio: 4: Persona
    Activa la verificación en dos pasos: 3: Owner
  section Preparar
    Pone la dirección: 4: Owner
    Configura el envío: 3: Owner
    Elige la paleta y el logo: 5: Owner
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["TEN-V01 Ajustes"]
    N["Negocio"] --> P["Precios por medio"] --> U["Ubicación"] --> E["Envíos"]
  end
  N -- "PATCH /negocio" --> API["API"]
  U -- "POST /negocio/ubicacion/buscar" --> API
  E -- "PUT /negocio/envios" --> API
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Viendo
  Viendo --> SoloLectura: sin BRAND_MANAGE
  Viendo --> Editando: Owner
  Editando --> Guardado
  Editando --> ConError: validación
```

### TEN-V01 — Ajustes del negocio

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/ajustes` |
| Bloques | Negocio, descuentos por medio, ubicación, envíos y ajustes de otros dominios |
| Permiso | Ver: miembro; editar: `BRAND_MANAGE` o `PRICING_CHANGE` |
| Marco | Formulario (D-UI-05): encabezado del módulo, tabs y tarjetas de 12 columnas, sin KPIs |

### TEN-V02 — Tu marca

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/marca` |
| Contenido | Paleta, logo generado o subido, pie y qué sale en los comprobantes |
| Permiso | `BRAND_MANAGE` |

### TEN-V03 — Abrí tu negocio (alta pública)

| Atributo | Especificación |
|---|---|
| Contenido | Nombre del negocio y email, o Google |
| Reglas | Link de un uso por 7 días; MFA en el primer ingreso |

### TEN-V04 — Estado del negocio (PROPUESTO, Plataforma)

| Atributo | Especificación |
|---|---|
| Contenido | Estado, motivo y fecha; suspender, reactivar, cerrar |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `TEN.ALTA` (caso: negocio; de registro a primer pedido) y `TEN.PREPARACION` (de alta a tienda lista: ubicación, envío y catálogo).

### 28.B Contrato canónico

`tenant_id` = negocio; `actor_id` = Owner; `result` = `CREADO`, `MFA_ACTIVADO`, `UBICACION_CARGADA`, `ENVIO_CONFIGURADO`; `source` = `api.signup`, `api.negocio`.

### 28.C Análisis

- Tiempo desde el alta hasta la primera venta.
- Pasos de preparación que más se abandonan.

### 28.D Data Mining

Ninguno propio.

### 28.E Process Mining

Conformidad: ningún negocio sin Owner con membresía activa; ningún negocio con pedidos online sin ubicación cuando ofrece envío.

### 28.F Visualización

Plataforma → Salud y Uso (SPEC-PLT-001).

### 28.G Gobierno de datos

El negocio interno queda fuera de toda métrica (ADR-IDN-014).

## 29. Seguridad y aislamiento multi-tenant

- RLS por `businessId` en la base y cliente con RLS por negocio (`forCompany`) para el código de un negocio; el cliente del sistema solo en los archivos de la lista (ADR-DAT-019).
- El contexto sale de la membresía, nunca del cliente (BR-TEN-001).
- `BusinessMiddleware` usa el cliente del sistema para buscar por `handle` en rutas que no existen (D-TEN-06).
- La base no deja borrar el negocio interno ni sus cuentas (ADR-IDN-014).

## 30. Integridad transaccional y concurrencia

- El alta crea negocio, caja, usuario, `User`, membresía y vínculo en una sola transacción e idempotente por slug y email.
- Cada ajuste se guarda con su auditoría en la misma transacción.
- Cada guardado lee el JSON entero de `configuracion` y lo vuelve a escribir entero dentro de una transacción (`negocio.service.ts`, `update`): dos ediciones simultáneas de claves distintas pueden pisarse (D-TEN-04).

## 31. Auditoría y trazabilidad

Acciones auditadas: `NEGOCIO_REGISTRADO`, `NEGOCIO_UBICACION`, `NEGOCIO_ENVIOS`, `NEGOCIO_MARCA`, `NEGOCIO_LOGO`, `NEGOCIO_DESCUENTOS_MEDIO_PAGO`, `PEDIDOS_PAUSADOS`, `PEDIDOS_REANUDADOS`, `CUIT_CARGADO`, `CUIT_VERIFICADO`. El cambio de contacto (`PATCH /negocio`) se audita con la acción genérica `UPDATE`, que no está en el catálogo de OR-B4-041.

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Altas por día | EXISTENTE en Plataforma (negocios nuevos en 30 días) |
| Negocios que necesitan atención | EXISTENTE (Plataforma → Salud, OR-B4-040) |
| Negocios suspendidos | PROPUESTO |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-TEN-01 | Aislamiento | Ninguna consulta de negocio sin `businessId` (RLS) |
| NFR-TEN-02 | Alta | Menos de 3 minutos de punta a punta (PROPUESTO) |
| NFR-TEN-03 | Límite de altas públicas | 20 por hora (EXISTENTE, en memoria del proceso) |
| NFR-TEN-04 | Región | Argentina y pesos fijos (D-TEN-08) |

## 34. Testing y estrategia QA

| Prueba | Qué cubre | Estado |
|---|---|---|
| `business-context.guard.spec.ts` | Contexto | EXISTENTE |
| `negocio/envio.spec.ts`, `marca.spec.ts`, `ubicacion.spec.ts` | Envío, marca, ubicación | EXISTENTE |
| `prisma/company-scope.extension.spec.ts`, `system-client-allowlist.spec.ts` | Aislamiento y lista del cliente del sistema | EXISTENTE |
| Alta pública e integración de plataforma | `auth/*.spec`, `platform-admin/*.spec` | EXISTENTE (A verificar cobertura del alta) |
| Suspensión y cierre | — | PROPUESTO |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-TEN-01 | Un negocio nuevo tiene caja y un Owner con membresía activa |
| UAT-TEN-02 | Un Vendedor ve los ajustes pero no puede guardarlos |
| UAT-TEN-03 | Sin MFA, la plataforma no crea negocios |
| UAT-TEN-04 | Un usuario de un negocio no lee datos de otro |
| UAT-TEN-05 | Con pedidos pausados, la tienda informa la hora |
| UAT-TEN-06 | Un negocio suspendido no toma pedidos y su panel queda en solo lectura (PROPUESTO) |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| `estado` (D-TEN-01) | Sí, con valor `ACTIVO` para todos | Sin efecto hasta que alguien suspenda |
| Quitar `handle` y el middleware (D-TEN-06) | Sí (columna) | Verificar que nadie lo use |
| Horario estructurado (D-TEN-05) | No (dentro de `configuracion`) o sí (tabla) | El texto actual se conserva como nota |
| Fase 6 del renombre (quitar `empresaId`) | Sí | Solo con el sí del Owner y backup (memoria del canal, 2026-12-15) |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-TEN-01 | No hay forma de frenar un negocio que abusa | D-TEN-01 |
| R-TEN-02 | `configuracion` lo escriben varios dominios (negocio, ventas, devoluciones, mensajería, Mercado Pago) leyendo y reescribiendo el JSON entero: un guardado puede pisar la clave de otro dominio | D-TEN-04 |
| R-TEN-03 | Dos identificadores públicos (`slug`, `handle`) confunden | D-TEN-06 |
| R-TEN-04 | El límite de 20 altas por hora vive en memoria: se reinicia con el proceso y no se comparte entre réplicas | Llevarlo a la base o a Redis cuando haya más de una réplica |

### 37.2 Decisiones

Heredadas: OR-B4-009, 042, 044, 045, 046, 051, 054; ADR-IDN-014; ADR-DAT-019; `businessId` siempre.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-TEN-01 | ¿El negocio tiene estado de ciclo de vida? | Sí: `ACTIVO`, `SUSPENDIDO`, `CERRADO`, comandado por la plataforma; suspendido = panel en solo lectura y tienda sin pedidos | Derivarlo de las membresías | Como hoy, sin estado | **A — APROBADA 2026-12-28** |
| D-TEN-02 | ¿Qué pasa al cerrar? | Solo lectura durante la retención legal y después anonimizar | Borrar | No se cierra | **A — APROBADA 2026-12-28** (plazo a confirmar con el contador) |
| D-TEN-03 | ¿Una persona puede tener dos negocios? | Sí, con selector y el negocio en la sesión | No en V1, como hoy | — | **B — APROBADA 2026-12-28** (por ahora) |
| D-TEN-04 | ¿Cómo se ordena `configuracion`? | JSON con esquema validado por clave, número de versión y escritura solo de la clave que cambia | Columnas o tablas propias | Como hoy | **A — APROBADA 2026-12-28** |
| D-TEN-05 | ¿Horario de atención estructurado? | Opcional por día y franja; la tienda avisa que está cerrada y no abre el checkout | Texto libre como hoy | — | **A — APROBADA 2026-12-28** |
| D-TEN-06 | ¿Qué hacemos con `handle` y `BusinessMiddleware`? | Retirarlos: el slug es el único identificador público | Usar `handle` para algo | Dejarlos | **A — APROBADA 2026-12-28** |
| D-TEN-07 | ¿Y `/tenants/my-empresas`? | Retirarlo; si D-TEN-03 pasa a A, el selector lo reemplaza | Dejarlo | — | **A — APROBADA 2026-12-28** |
| D-TEN-08 | ¿Zona horaria y moneda por negocio? | No por ahora: Argentina y pesos fijos, escrito como invariante | Campos por negocio con Argentina y pesos por defecto | — | **A — APROBADA 2026-12-28** |
| D-TEN-09 | ¿Eventos del negocio? | `BusinessCreated`, `Suspended`, `Reactivated`, `Closed`, `SettingsChanged` por el outbox de D2 | Solo auditoría, como hoy | — | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-TEN-001, 002 | ADR de contexto, ADR-DAT-019 | P-TEN-03 | Todos | Todas | `business-context.guard.spec` |
| BR-TEN-003..006 | OR-B4-042, 045 | P-TEN-01, 02 | `signup`, `/platform-admin/businesses` | TEN-V03 | `auth/*`, `platform-admin/*` |
| BR-TEN-007, 008 | OR-B4-051 | P-TEN-04 | `/negocio/*` | TEN-V01, V02 | specs de `negocio/` |
| BR-TEN-009 | ADR-IDN-014 | — | — | — | A verificar |
| BR-TEN-011 | Fase 3 | P-TEN-05 | `orders` | — | A verificar |

## 39. Diagramas de secuencia

### 39.1 Alta pública

```mermaid
sequenceDiagram
  actor P as Persona
  participant A as App
  participant S as SignupService
  participant DB as PostgreSQL
  P->>A: nombre del negocio y email
  A->>S: registrar
  S->>S: límite por hora y nombre libre
  S-->>P: mail con link de un uso
  P->>A: abre el link
  A->>S: crear
  S->>DB: createBusinessWithOwner en una transacción
  S-->>P: ingreso y alta de MFA
```

### 39.2 Resolver el contexto en cada pedido

```mermaid
sequenceDiagram
  participant C as Controlador
  participant X as BusinessContextService
  participant M as MembershipService
  C->>X: resolveForAuthenticatedUser
  X->>M: User y membresías
  M-->>X: membresías
  X->>X: exactamente una activa
  X-->>C: businessId, rol y membresía
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-TEN-001-bpmn/TEN-alta-del-negocio.bpmn`](SSD-TEN-001-bpmn/TEN-alta-del-negocio.bpmn) | P-TEN-01 y 02: alta pública y desde la plataforma | Persona, Administrador, Sistema | AS-IS |
| [`SSD-TEN-001-bpmn/TEN-ciclo-de-vida.bpmn`](SSD-TEN-001-bpmn/TEN-ciclo-de-vida.bpmn) | P-TEN-06 y 07: suspender, reactivar y cerrar | Plataforma, Sistema, Owner | TO-BE conceptual |
