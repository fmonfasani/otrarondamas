# SSD-RED-000 — Arquitectura de Wapsell Red y contrato de integración con el ERP

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-RED-000. El archivo conserva el nombre `SSD-RED-000_Arquitectura_Red_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. D-RED-01..16 **APROBADAS por el Owner el 2026-12-17** (sin cambios en esta versión). Nueva D-RED-17 **APROBADA** por el Owner el 2026-12-28 (opción A, §37.2); todavía no implementada |
| Fecha | 2026-12-21 |
| Tipo | SSD transversal: no es un módulo de negocio, fija las reglas que todos los módulos de la Red deben cumplir |
| Se usa en | **Transversal**: Panel (ítem Red), PWA de la persona (Mi cuenta → Red) y consola de plataforma |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-ATR-001, SSD-PRF-001 |
| Origen | Plan maestro `09-TRANSFORMATION/WAPSELL-RED-PLAN-MAESTRO-SSD-v0.1.md`, entregable 6, orden 1 |
| Depende de | Spec D2 de Process Platform (outbox y worker, DRAFT no aprobada), SSD-IAM-001 (identidad) |
| Bloquea | SSD-IAM-002, SSD-PRF-001, SSD-CRE-001, SSD-ATR-001, SSD-COL-001 y todos los SSD de la Red |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-RED-000-bpmn/`](SSD-RED-000-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-17 | SSD transversal de 21 secciones (#584): identidad, dueños de datos, fronteras, contrato de eventos, superficies y D-RED-01..16, aprobadas ese día |
| 0.2 | 2026-12-21 | Esqueleto `ssd-modulo`: AS-IS reverificado (perfiles, capacidades y vidriera de creador ya existen con RLS por persona; el chat del negocio ya admite a la persona de la Red; el outbox sigue sin existir; la consolidación del comprador está casi terminada y le falta el CHECK), vistas transversales, Process Intelligence A–G, Mermaid, 2 BPMN, el catálogo de eventos completado con los de SSD-PRF-001 §25 y una decisión nueva, D-RED-17. Las reglas R-RED-001..021 y las decisiones aprobadas no cambian |
| 0.3 | 2026-12-28 | El Owner aprueba D-RED con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 17 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Wapsell Red se construye **dentro del mismo monolito NestJS y la misma base**. No es un sistema aparte. Este SSD fija cinco cosas que todos los módulos de la Red deben respetar:

1. **Una sola persona**: todo actor de la Red es un `User`. No se crean identidades nuevas.
2. **Tres tipos de dueño de datos**: del negocio (N), de la persona (P) o compartidos (C). Cada tipo tiene su regla de aislamiento.
3. **Fronteras entre módulos**: la Red lee del ERP por puertos de solo lectura y se entera de lo que pasa por eventos. Nunca escribe en `Venta`, `Pago`, `Pedido` ni `Caja`.
4. **Contrato de eventos v1**: el sobre canónico, el catálogo inicial y el transporte (outbox en la misma transacción).
5. **Tres superficies**: el panel del negocio, la App de la persona y la consola de plataforma.

Analogía: es el reglamento del edificio. No dice cómo decora cada inquilino su departamento, pero sí por dónde pasan los caños, quién tiene la llave de cada puerta y cómo se avisa una pérdida de agua.

Desde la versión 0.1 se construyó una parte: el perfil de la Red, las capacidades, la vidriera del creador y el chat con el comercio ya existen, y el RLS por persona (D-RED-05) está activo en esas tablas. Falta lo que más pesa: **el outbox**, el último paso de la consolidación del comprador (el CHECK de D-RED-03, SSD-IAM-002 PR 4) y la auditoría de los cambios de la persona (`PersonAuditLog`, aprobada en D-PRF-07 A y sin construir). Como el motor BPMN está en pausa y el outbox es parte de D2, esta versión pregunta qué hace la Red mientras tanto (D-RED-17).

## 3. Contexto del negocio

- El ERP es mono-negocio por diseño: casi todas las tablas llevan `businessId` y RLS por `app.business_id` (EXISTENTE, `prisma/migrations/20261125010000_rls_por_negocio/`).
- La Red es **entre negocios y personas**. Un creador trabaja con varios comercios, un candidato se postula a varios y un seguidor sigue a personas y comercios. El modelo «todo pertenece a un negocio» no alcanza.
- El plan maestro ordena la Red en etapas (0 a 5) y diez módulos N1..N10. Este SSD es la base común de todos.

## 4. Problema y objetivos

**Problema:** sin reglas comunes, cada módulo de la Red inventaría su identidad, su aislamiento y su forma de enterarse de las ventas, y una falla de la Red podría frenar una venta.

**Objetivos**
- O1. Ningún módulo de la Red inventa su propia identidad, aislamiento o transporte de eventos.
- O2. La Red no puede romper el ERP: sus fallas no frenan una venta ni un cobro.
- O3. Toda conversión atribuida, honorario o premio es reconstruible a partir de eventos auditables.
- O4. La Red se lanza por etapas, cada una útil por sí misma.

**No-objetivos:** reglas de negocio de cada módulo (van en su SSD), microservicios o colas externas, y movimiento de dinero hacia terceros (D-RED-02).

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Modelo de identidad y capacidades | Reglas de creadores, campañas, atribución, social, trabajo (cada SSD) |
| Tipos de dueño N, P, C y su aislamiento | Pagos a terceros (D-RED-02) |
| Fronteras ERP ↔ Red y puertos | Kafka o colas externas |
| Sobre y catálogo inicial de eventos | Motor BPMN (fuera de alcance por pedido del Owner) |
| Superficies de frontend y su ubicación | Diseño visual de cada vista (cada SSD) |
| Auditoría y PI comunes | |

## 6. Actores, roles y permisos

| Actor | Qué es | Identidad | Estado |
|---|---|---|---|
| Persona | Cualquier humano registrado | `User` | EXISTENTE |
| Comprador | Persona que compra en tiendas | `Comprador` (`userId` opcional en el esquema) → `User` | EXISTENTE. D-RED-03 en curso: los compradores nuevos nacen unidos y los viejos se unen al entrar o con prueba (#585, #586); falta el CHECK (SSD-IAM-002 PR 4) |
| Personal del negocio | Persona con acceso a un negocio | `Membership` + `Usuario` | EXISTENTE |
| Comercio | El negocio como actor de la Red | `Empresa` | EXISTENTE |
| Creador | Persona con la capacidad CREADOR activa | `User` + `UserCapability(CREADOR)` | EXISTENTE (`schema.prisma:3537`) |
| Candidato | Persona con la capacidad CANDIDATO activa | `User` + `UserCapability(CANDIDATO)` | EXISTENTE el valor; sin módulo Trabajo |
| Sponsor | Comercio o marca que financia desafíos | `Empresa` + capacidad de negocio | PROPUESTO (Etapa 5) |
| Plataforma | Staff de Wapsell | Negocio interno + `PLATFORM_*` | EXISTENTE |

Permisos: `CREATORS_VIEW` (Owner, Admin, Encargado de local, Vendedor) y `CREATORS_MANAGE` (Owner, Admin) son EXISTENTES (`migrations/20261218060000_permisos_creadores`). Los demás (`CAMPAIGNS_*`, `JOBS_*`, `NETWORK_*`) son PROPUESTOS y los define cada SSD.

**R-RED-001:** «Creador», «candidato» y «sponsor» son **capacidades**, no tipos de cuenta. Una persona puede comprar, crear contenido y trabajar en un comercio a la vez, con un solo login.

## 7. Contexto del dominio y DDD

La Red es un conjunto de bounded contexts nuevos que conviven con los del ERP. Este SSD no define un agregado de negocio propio: define el **núcleo compartido** (identidad de persona, tipo de dueño, sobre de evento, outbox) que cada contexto de la Red usa como *shared kernel* mínimo. Todo lo demás se integra por puertos (cliente/proveedor) o eventos (publicador/suscriptor).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph ERP[ERP existente]
    ORD[orders]
    SAL[sales]
    PAY[payments]
    OFF[offers]
    MSG[messaging]
    TEAM[membership e invitations]
    REV[ValoracionPedido]
  end
  subgraph CORE[Núcleo]
    IAM[auth, users y network-profiles]
    OUT[(Outbox D2, no existe)]
  end
  subgraph RED[Wapsell Red]
    CRE[creators]
    COL[collaborations]
    ATR[attribution]
    STL[network-settlements]
    SOC[social]
    REP[reputation]
    JOB[jobs]
    BST[boost]
  end
  SCM[seller-commissions ERP]
  SAL -- SaleCompleted y SaleVoided --> OUT
  ORD -- OrderPaid y OrderCancelled --> OUT
  OUT --> ATR
  OUT --> SCM
  ATR -- AttributionRecorded --> OUT
  OUT --> STL
  OUT --> COL
  OUT --> BST
  CRE -->|lee| IAM
  JOB -- ApplicationAccepted --> OUT
  OUT --> TEAM
  REV -. lectura .-> REP
  COL -. abre conversación .-> MSG
  CRE -. chat EXISTENTE .-> MSG
  ATR -. valida código .-> OFF
```

| Relación | Patrón DDD | Contrato |
|---|---|---|
| ERP → Atribución | Publicador / suscriptor | `SaleCompleted`, `OrderPaid` (§25) |
| Atribución → ERP (precio) | Conformista | Atribución **no** cambia precios: un descuento por código lo aplica `offers` |
| Red → Mensajería | Cliente / proveedor | EXISTENTE para creadores: asociación `CREATOR` y `externalUserId` (`migrations/20261218070000_mensajeria_persona_red`) |
| Trabajo → Equipo | Cliente / proveedor | `ApplicationAccepted` dispara una `Invitacion` existente; Trabajo no crea `Membership` |
| Reputación ← todos | Capa anticorrupción | Lee de cada fuente con su propio adaptador |

## 9. Dependencias con otros dominios

| Dominio | Qué toma la Red | Estado |
|---|---|---|
| IAM (SPEC-IAM-001, que absorbe SSD-IAM-002) | `User`, login, consolidación del comprador | EXISTENTE; falta el CHECK de D-RED-03 |
| Ventas y Pedidos | Hechos de venta, por evento | Eventos PROPUESTOS |
| Ofertas | Validación de cupones de creador | PROPUESTO (adenda OFF/LOY) |
| Mensajería | Chat negocio ↔ persona | EXISTENTE para creadores |
| Equipo | Invitación al contratar | EXISTENTE la invitación; Trabajo PROPUESTO |
| Process Platform D2 | Outbox y worker | DRAFT no aprobada |
| Process Intelligence | Event logs | EXISTENTE el patrón |

## 10. Glosario

| Término | Significado |
|---|---|
| Persona | `User`: el humano detrás de cualquier rol |
| Capacidad | Modo que la persona activa (CREADOR, CANDIDATO) |
| Tipo de dueño | N (negocio), P (persona), C (compartido) |
| Puerto | Interfaz de solo lectura que un módulo expone a otro |
| Outbox | Tabla donde el evento se escribe en la misma transacción que el hecho |
| Sobre | Formato común de todo evento (§25) |
| Puerto de lectura pública | Lector que solo expone columnas públicas |

## 11. Procesos AS-IS

Lo que la Red ya hace hoy (verificado en `a4a2ebd`):

| Proceso | Cómo funciona hoy | Evidencia |
|---|---|---|
| Crear y publicar el perfil | La persona arma su perfil (`@alias`, nombre visible, bio, zona), privado por defecto, y lo publica u oculta | `network-profiles.controller.ts` (`GET/PUT /red/perfil`, `POST /red/perfil/publicar` y `/ocultar`) |
| Activar una capacidad | `POST /red/capacidades/:tipo/activar` y `/pausar` | mismo controlador; `UserCapability` con `@@unique([userId, tipo])` |
| Reservar alias | El alias que se deja queda reservado 90 días | `AliasHistorial` (`schema.prisma`, D-PRF-03) |
| Vidriera del creador | Servicios, portfolio, redes, rubros; publicar u ocultar; bloquear comercios | `creators.controller.ts` (`/red/creador/*`) |
| Descubrir creadores | El comercio lista, ve el perfil, contacta y guarda favoritos | `creator-discovery.controller.ts` (`/red/creadores`) |
| Chat comercio ↔ creador | La persona participa en el chat del negocio con identidad propia | `messaging/creator-chat.service.ts`, columnas `externalUserId` |
| Aislamiento por persona | RLS `USING ("userId" = current_setting('app.user_id', true))` en NetworkProfile, UserCapability, AliasHistorial y las tablas Creator* | `migrations/20261218040000_perfiles_red`, `20261218050000_creadores_red` |
| Lectura pública | Lectores del cliente de sistema en la lista permitida | `system-client-allowlist.json` (`creator-directory.reader.ts`, `public-profile.reader.ts`) |

Lo que **no** existe: outbox o eventos publicados (ningún módulo importa `src/kafka/`; no hay tabla de outbox), `AttributionCapture`, el CHECK que vuelve obligatorio `Comprador.userId` para los activos (el campo sigue `String? @unique`; la Red responde `409 IDENTIDAD_SIN_UNIR` a un comprador sin unir, `comprador.service.ts:516`), auditoría de cambios de persona (`AuditLog.businessId` es obligatorio; `PersonAuditLog` está aprobada en D-PRF-07 A y no existe) y consola de moderación de la Red en plataforma (especificada en SSD-PRF-001 como PRF-V06 y PRF-V07, sin construir).

## 12. Procesos TO-BE

| Proceso | TO-BE | Estado |
|---|---|---|
| Evento del ERP a la Red | El hecho del ERP escribe su evento en el outbox en la misma transacción; el worker lo entrega a los suscriptores después del commit | PROPUESTO (D-RED-14); mientras no exista, D-RED-17 |
| Alta de un módulo de la Red | Todo SSD nuevo declara tipo de dueño por tabla, eventos que produce y consume, y su test de aislamiento | PROPUESTO (gobierno) |
| Auditoría de persona | Los cambios de la persona se auditan en `PersonAuditLog`, con RLS por persona | PROPUESTO (D-PRF-07 A, aprobada) |
| Moderación | Denuncia + revisión de plataforma en la consola (PRF-V06 y PRF-V07 de SSD-PRF-001) | PROPUESTO (D-RED-11, aprobada) |
| Consolidación del comprador | `Comprador.userId` obligatorio para los activos | APROBADA (D-RED-03); alta unida y unión hechas, falta el CHECK (D-IAM-04 en SPEC-IAM-001) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Tipo | BPMN |
|---|---|---|---|
| P-RED-01 | Persona publica su perfil y activa una capacidad | AS-IS | `RED-capacidad-y-publicacion.bpmn` |
| P-RED-02 | Evento del ERP llega a la Red por el outbox | TO-BE | `RED-evento-erp-a-red.bpmn` |
| P-RED-03 | Alta de un módulo nuevo de la Red | TO-BE (gobierno) | — (lista de control, §34) |

## 14. Casos de uso y escenarios

| ID | Caso | Escenario principal | Alternativas |
|---|---|---|---|
| CU-RED-01 | Publicar perfil | La persona completa el perfil, confirma el consentimiento y lo publica | Sin consentimiento: `CONSENTIMIENTO_REQUERIDO`; sin perfil activo: `PERFIL_INCOMPLETO`; alias tomado |
| CU-RED-02 | Activar CREADOR | La persona activa la capacidad y arma su vidriera | Menor de 18 o sin fecha de nacimiento: `EDAD_INSUFICIENTE` (D-RED-08); capacidad suspendida: `CAPACIDAD_SUSPENDIDA` |
| CU-RED-03 | Venta que llega a la Red | Una venta cerrada genera `SaleCompleted` y Atribución lo procesa | Worker caído: el evento espera; la venta ya respondió |
| CU-RED-04 | Ocultar perfil | La persona lo oculta y su URL responde 404 | — |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-RED-01 | Como persona quiero un solo login para comprar y crear contenido | Mismo `User` en tienda y Red (D-RED-03) |
| HU-RED-02 | Como comercio quiero que la Red nunca frene mis ventas | Con la Red apagada, la venta responde igual (NFR-RED-01) |
| HU-RED-03 | Como persona quiero que mi perfil sea privado hasta que yo lo publique | Perfil nuevo en PRIVADO; URL 404 |
| HU-RED-04 | Como auditor quiero reconstruir cada honorario desde eventos | Cada honorario apunta a `event_id` de origen |

## 16. Reglas de negocio

Reglas aprobadas en v0.1 (sin cambios):

| ID | Regla | Estado |
|---|---|---|
| R-RED-001 | Creador, candidato y sponsor son capacidades | EXISTENTE (`UserCapability`) |
| R-RED-002 | Todo registro de la Red que nombra a una persona apunta a `User.id` | EXISTENTE en las tablas construidas |
| R-RED-003 | `Cliente` y `Usuario` son vistas por negocio; la Red nunca los crea | PROPUESTO como regla de revisión |
| R-RED-004 | `@alias` único en la plataforma sin distinguir mayúsculas | EXISTENTE (CHECK de minúsculas, `@unique`) |
| R-RED-005 | Perfil privado: no aparece en búsquedas y su URL da 404 | EXISTENTE (D-RED-04; `public-profile.reader.ts`) |
| R-RED-006 | Cada tabla nueva declara su tipo de dueño en `///` y en su SSD | EXISTENTE en tablas de PRF/CRE («Owner type P») |
| R-RED-007 | Tablas N y C: clave `(businessId, id)` y FKs compuestas `Restrict` | PROPUESTO para las tablas futuras |
| R-RED-008 | Un endpoint de persona nunca recibe `businessId` para autorizar | EXISTENTE (las rutas de bloqueo derivan la pertenencia) — verificar por SSD |
| R-RED-009 | Lo público sale por un puerto de lectura pública con columnas públicas | EXISTENTE (`public-profile.reader.ts`) |
| R-RED-010 | El cliente de sistema solo desde archivos de la lista permitida | EXISTENTE (`system-client-allowlist.spec`) |
| R-RED-011 | La Red no importa servicios ni repositorios del ERP: usa puertos o eventos | PROPUESTO como regla de revisión |
| R-RED-012 | La Red no escribe en `Venta`, `Pago`, `Pedido`, `MovimientoCaja` ni `Membership` | PROPUESTO |
| R-RED-013 | Única excepción: capturar el código de atribución en la transacción de la compra, en tabla propia | PROPUESTO (D-RED-15) |
| R-RED-014 | Los suscriptores corren después del commit | PROPUESTO |
| R-RED-015 | El evento se escribe en la misma transacción que el hecho | PROPUESTO |
| R-RED-016 | Entrega al menos una vez; suscriptor idempotente por `event_id` | PROPUESTO |
| R-RED-017 | Orden garantizado solo por entidad | PROPUESTO |
| R-RED-018 | Retención mínima de 13 meses | APROBADA (D-RED-16) |
| R-RED-019 | El `payload` no lleva datos personales ni secretos | PROPUESTO |
| R-RED-020 | `event_version` sube cuando cambia el significado de un campo | PROPUESTO |
| R-RED-021 | `tenant_id` u `owner_user_id`: al menos uno obligatorio | PROPUESTO |

Reglas nuevas de esta versión:

| ID | Regla | Estado |
|---|---|---|
| R-RED-022 | Un mensaje o reacción de la persona en el chat de un negocio sigue siendo dato del negocio (tipo C): RLS por negocio y chequeo de participante en la API | EXISTENTE (`20261218070000`, `20261218080000`) |
| R-RED-023 | Ningún cambio relevante de una tabla P queda sin rastro: se audita en `PersonAuditLog`. Extiende a toda la Red la decisión D-PRF-07 A | PROPUESTO (aprobada en PRF, sin construir) |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Endpoint de persona sin `app.user_id` | La política RLS no devuelve filas (falla cerrado) |
| Evento sin `tenant_id` ni `owner_user_id` | El publicador lo rechaza (R-RED-021) |
| Evento con campo personal en `payload` | El validador de sobre lo rechaza (R-RED-019) |
| Suscriptor recibe un `event_id` ya procesado | Lo ignora (R-RED-016) |
| Perfil privado pedido por URL | 404 (R-RED-005) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class User {
    id
    email
  }
  class NetworkProfile {
    userId
    alias
    visibilidad
    estado
  }
  class UserCapability {
    id
    tipo
    estado
  }
  class Comprador {
    id
    userId opcional
  }
  class EventEnvelope {
    event_id
    event_type
    tenant_id
    owner_user_id
    payload
  }
  User "1" -- "0..1" NetworkProfile
  User "1" -- "0..*" UserCapability
  User "1" -- "0..1" Comprador
  EventEnvelope ..> User : owner_user_id
```

El agregado de persona es `User` con su `NetworkProfile` y sus `UserCapability` (EXISTENTES). `EventEnvelope` es un objeto valor del contrato (PROPUESTO).

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| NetworkProfile, UserCapability, AliasHistorial | P | RLS `app.user_id` | EXISTENTE |
| CreatorProfile, CreatorSocialLink, CreatorService, CreatorPortfolioItem, CreatorRubro, CreatorBlock | P | RLS `app.user_id` | EXISTENTE |
| CreatorBookmark | N | RLS `app.business_id` | EXISTENTE |
| Conversation* con `externalUserId` | C | RLS `app.business_id` + chequeo de participante | EXISTENTE |
| ProcessOutbox (D2) | N, extendido a P (D-RED-14) | RLS por negocio; eventos de persona PENDIENTES | PROPUESTO |
| PersonAuditLog | P | RLS `app.user_id` | PROPUESTO (D-PRF-07 A) |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  User ||--o| Comprador : "es (D-RED-03, falta el CHECK)"
  User ||--o{ Membership : "trabaja en"
  Membership }o--|| Empresa : "negocio"
  User ||--o| NetworkProfile : "perfil EXISTENTE"
  User ||--o{ UserCapability : "capacidades EXISTENTE"
  User ||--o{ AliasHistorial : "alias reservados"
  Empresa ||--o{ ProcessOutbox : "eventos PROPUESTO"
  User ||--o{ PersonAuditLog : "auditoría PROPUESTO"
  NetworkProfile {
    string userId PK
    string alias UK
    string visibilidad
    string estado
    date fechaNacimiento
  }
  UserCapability {
    string id PK
    string userId FK
    string tipo
    string estado
  }
  ProcessOutbox {
    string businessId
    string id PK
    string ownerUserId
    string idempotencyKey UK
  }
  PersonAuditLog {
    string id PK
    string userId FK
    string accion
  }
```

| Campo | Tabla | Significado | Estado |
|---|---|---|---|
| `alias` | NetworkProfile | 3-30 de `[a-z0-9._]`, único | EXISTENTE |
| `visibilidad` | NetworkProfile | PRIVADO o PUBLICO | EXISTENTE |
| `estado` | NetworkProfile | ACTIVO, SUSPENDIDO, ANONIMIZADO | EXISTENTE |
| `fechaNacimiento` | NetworkProfile | Para la regla de 18 años, nunca pública | EXISTENTE |
| `tipo` / `estado` | UserCapability | CREADOR o CANDIDATO / ACTIVA, PAUSADA, SUSPENDIDA | EXISTENTE |
| `ownerUserId` | ProcessOutbox | Dueño persona del evento (D-RED-14) | PROPUESTO |

## 21. Estados y transiciones

### 21.1 Perfil de la Red (EXISTENTE)

Combina `visibilidad` (PRIVADO, PUBLICO) y `estado` (ACTIVO, SUSPENDIDO, ANONIMIZADO). La suspensión la escribe solo la plataforma y hoy no tiene pantalla (PRF-V06 y PRF-V07, sin construir).

```mermaid
stateDiagram-v2
  [*] --> PRIVADO
  PRIVADO --> PUBLICO : publicar
  PUBLICO --> PRIVADO : ocultar
  PRIVADO --> SUSPENDIDO : plataforma
  PUBLICO --> SUSPENDIDO : plataforma
  SUSPENDIDO --> PRIVADO : plataforma levanta, sin pantalla hoy
  PRIVADO --> ANONIMIZADO : baja de la persona
```

### 21.2 Evento en el outbox (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE : escrito en la transacción
  PENDIENTE --> EN_PROCESO : worker lo toma
  EN_PROCESO --> ENTREGADO : todos los suscriptores ok
  EN_PROCESO --> PENDIENTE : falla y reintento
  EN_PROCESO --> FALLIDO : supera reintentos
  FALLIDO --> PENDIENTE : reproceso manual
  ENTREGADO --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(persona, "Persona", "Compra, crea contenido, busca trabajo")
  Person(staff, "Personal del comercio", "Opera el ERP y contrata creadores")
  System(wapsell, "Wapsell ERP y Red", "Monolito NestJS y Remix")
  System_Ext(mp, "Mercado Pago", "Cobros por negocio")
  System_Ext(redes, "Redes externas", "Solo links")
  Rel(persona, wapsell, "App de la persona")
  Rel(staff, wapsell, "Panel del negocio")
  Rel(wapsell, mp, "Cobros")
  Rel(persona, redes, "Comparte links")
```

```mermaid
C4Container
  Person(persona, "Persona")
  Person(staff, "Comercio")
  Container(remix, "wapsell-remix", "Remix", "Panel, App de la persona, consola")
  Container(api, "api", "NestJS", "ERP y módulos de la Red")
  Container(worker, "worker", "NestJS", "Despacha el outbox, PROPUESTO")
  ContainerDb(pg, "PostgreSQL", "RLS por negocio y por persona")
  Rel(persona, remix, "HTTPS")
  Rel(staff, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
  Rel(worker, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "api") {
    Component(ctrl, "Controlador del módulo", "NestJS", "Chequeo de permiso o capacidad")
    Component(svc, "Servicio", "NestJS", "Reglas y transacciones")
    Component(port, "Puertos", "Interfaces", "Lectura de otros módulos")
    Component(sub, "Suscriptor", "NestJS", "Idempotente por event_id")
    Component(pub, "Lector público", "Cliente de sistema", "Solo columnas públicas")
  }
  Rel(ctrl, svc, "usa")
  Rel(svc, port, "lee")
  Rel(sub, svc, "aplica eventos")
  Rel(ctrl, pub, "perfil público")
```

## 23. Arquitectura backend

Estructura que todo módulo de la Red respeta (EXISTENTE en `src/network-profiles/`, salvo puertos y suscriptor):

```
apps/api/src/<modulo>/
  <modulo>.module.ts          # importa PrismaModule y puertos
  ports/                      # interfaces de solo lectura (PROPUESTO)
  dto/                        # class-validator; nunca businessId para autorizar
  <modulo>.controller.ts      # permiso canónico o capacidad
  <modulo>.service.ts         # forCompany() o PersonScopedPrismaService.forPerson()
  <modulo>.subscriber.ts      # idempotente por event_id (PROPUESTO)
  <modulo>-event-log.ts       # PI
```

El acceso de persona es `PersonScopedPrismaService.forPerson(userId)` (EXISTENTE, `src/prisma/person-scoped-prisma.service.ts`), que fija `app.user_id` con `set_config(..., true)` (`src/prisma/person-context.ts`).

## 24. APIs, DTOs y contratos

| Ruta | Quién | Estado |
|---|---|---|
| `GET/PUT /red/perfil`, `POST /red/perfil/publicar`, `/ocultar` | Persona | EXISTENTE |
| `POST /red/capacidades/:tipo/activar`, `/pausar` | Persona | EXISTENTE |
| `GET /red/alias/:alias/disponible`, `GET /red/@/:alias` | Persona / público | EXISTENTE |
| `/red/creador/*` (vidriera, servicios, portfolio, redes, bloqueos) | Persona creadora | EXISTENTE |
| `/red/creadores`, `/:alias`, `/contactar`, `/favorito` | Comercio (`CREATORS_*`) | EXISTENTE |
| Rutas de moderación de plataforma | Plataforma | PROPUESTO (SSD-PRF-001 §24) |

Contrato de puerto (PROPUESTO): cada módulo expone `*Port` en `src/<modulo>/ports/` con métodos de solo lectura y tipos propios, nunca modelos Prisma.

## 25. Eventos de dominio e integración

Sobre canónico v1 (aprobado, sin cambios):

```json
{
  "event_id": "uuid v4",
  "event_type": "sales.SaleCompleted",
  "event_version": 1,
  "tenant_id": "businessId | null si es de persona",
  "owner_user_id": "userId | null si es de negocio",
  "entity_type": "Venta",
  "entity_id": "uuid",
  "occurred_at": "ISO-8601",
  "recorded_at": "ISO-8601",
  "actor_id": "userId | null",
  "correlation_id": "uuid del caso",
  "causation_id": "event_id | null",
  "source": "api | webhook | worker",
  "payload": { "...": "solo IDs, montos, estados y fechas" }
}
```

| Evento | Productor | Consumidores | Etapa | Estado |
|---|---|---|---|---|
| `sales.SaleCompleted` / `SaleVoided` | sales | Atribución, Comisiones, PI | 1 | PROPUESTO |
| `orders.OrderPaid` / `OrderCancelled` | orders | Atribución, PI | 1 | PROPUESTO |
| `returns.ReturnCompleted` | devoluciones | Atribución, Comisiones | 1 | PROPUESTO |
| `profiles.ProfilePublished` / `ProfileHidden` | network-profiles | Explorer, Social | 0 | PROPUESTO (el hecho EXISTE, el evento no) |
| `profiles.CapabilityActivated` / `Suspended` | network-profiles | Creadores, Trabajo | 0 | PROPUESTO (ídem) |
| `profiles.ProfileCreated`, `ProfileSuspended`, `ProfileReinstated`, `ProfileAliasChanged`, `ProfileAnonymized` | network-profiles | PI, Explorer, Social, todos (el de anonimizado) | 0 | PROPUESTO (definidos en SSD-PRF-001 §25, se suman acá como pidió ese SSD) |
| `profiles.CapabilityPaused` / `CapabilityReinstated` | network-profiles | Creadores, Trabajo, PI | 0 | PROPUESTO (SSD-PRF-001 §25) |
| `CreatorShowcase*`, `CreatorContacted`, `CreatorBusinessBlocked` | creators | PI | 0 | PROPUESTO (detalle en SSD-CRE-001 §25) |
| `attribution.AttributionRecorded` / `Reversed` | attribution | Colaboraciones, Liquidaciones, Impulsa, PI | 1 | PROPUESTO |
| `collaborations.*` | collaborations | Liquidaciones, Reputación, PI | 1 | PROPUESTO |
| `jobs.ApplicationAccepted` | jobs | Equipo, Reputación | 1b | PROPUESTO |
| `social.PostPublished` / `PostRemoved` | social | Feed, Moderación, Reputación | 3 | PROPUESTO |

## 26. Arquitectura frontend

| Superficie | Rutas | Quién | Estado |
|---|---|---|---|
| Panel del negocio | `_business.panel.creadores*`; ítem «Red» del `AppShell` (`components/panel/AppShell.tsx`, clave `red`) | Personal del comercio | EXISTENTE (tabs Creadores y Favoritos); cumple `panel-layout` |
| App de la persona | `_customer.cuenta_.red*` (perfil, vidriera, chats) | Persona | EXISTENTE; se entra desde Mi cuenta, sin tocar la barra inferior (D-RED-01 A: área separada) |
| Consola de plataforma | `_platform.$lang.platform-admin.*` | Staff | EXISTENTE la consola; la sección de la Red (`red-perfiles`, PRF-V06 y PRF-V07) está especificada y sin construir |

## 27. Especificación de vistas y navegación

Este SSD no define pantallas de negocio: define dónde vive cada superficie. Las vistas son las puertas de entrada.

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  P[Panel del negocio] --> R[Ítem Red]
  R --> R1[Tab Creadores EXISTENTE]
  R --> R2[Tab Favoritos EXISTENTE]
  R --> R3[Tabs futuras de cada SSD]
  A[App de la persona] --> C[Mi cuenta]
  C --> CR[Red: perfil EXISTENTE]
  CR --> CV[Vidriera EXISTENTE]
  CR --> CC[Chats EXISTENTE]
  K[Consola de plataforma] --> KR[Red: perfiles PROPUESTO]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[Mi cuenta] --> B[Red]
  B --> C{¿Perfil publicado?}
  C -- No --> D[Completar y publicar]
  C -- Sí --> E[Activar capacidad]
  E --> F[Vidriera del creador]
  D --> E
```

### 27.3 User journey

```mermaid
journey
  title Persona que empieza en la Red
  section Perfil
    Abre Mi cuenta y entra a Red: 4: Persona
    Elige alias y completa datos: 3: Persona
    Publica el perfil: 4: Persona
  section Capacidad
    Activa el modo creador: 4: Persona
    Arma la vidriera: 3: Persona
  section Comercio
    Un comercio lo encuentra y lo contacta: 5: Persona, Comercio
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[RED-V02 Mi Red: perfil y capacidades] -->|Activar creador| W2[Vidriera]
  W2 -->|Publicar| W1
  W3[RED-V01 Panel Red: Creadores] -->|Ver perfil| W4[Perfil del creador]
  W4 -->|Contactar| W5[Chat del negocio]
  W6[RED-V03 Consola Red] -->|Suspender| W7[Confirmación con motivo]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinPerfil : no hay perfil
  Cargando --> Privado : perfil privado
  Cargando --> Publicado : perfil público
  Cargando --> Suspendido : plataforma suspendió
  Cargando --> Error : falla
  Error --> Cargando : reintentar
```

### RED-V01 — Ítem Red del panel (EXISTENTE)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.creadores`, `_business.panel.creadores_.favoritos` |
| Permiso | `CREATORS_VIEW` (ver), `CREATORS_MANAGE` (gestionar) |
| Contenido | Tabs internas; cada SSD agrega la suya (D-RED-13b) |

### RED-V02 — Mi Red en la App de la persona (EXISTENTE)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red`, `_customer.cuenta_.red_.vidriera`, `_customer.cuenta_.red_.chats*` |
| Contenido | Perfil, publicación, capacidades, vidriera, chats con comercios |

### RED-V03 — Red en la consola de plataforma (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_platform.$lang.platform-admin.red-perfiles` y `red-perfiles_.$userId` (definidas en SSD-PRF-001, PRF-V06 y PRF-V07) |
| Contenido | Perfiles y capacidades suspendidos, motivo obligatorio de 10 a 500 caracteres. Cada SSD de la Red que modere algo (publicaciones, vidrieras) suma su tab acá |
| Estados | Lista vacía, con resultados, detalle, confirmación |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
Hoy PI reconstruye sus logs desde tablas (EXISTENTE, `src/process-intelligence/`). Para la Red, la captura será el outbox (PROPUESTO).

### 28.B Contrato canónico
El sobre de §25 es el contrato canónico: `correlation_id` es el caso, `event_type` la actividad y `occurred_at` el tiempo.

### 28.C Análisis
Cada módulo suma su bandera a `process-check.cli.ts` (patrón EXISTENTE: `--sales-log`, `--cash-log`, `--payments-log`).

### 28.D Data Mining
Solo sobre procesos y agregados por negocio. Nunca puntajes sobre personas (antecedente D-CASH-20).

### 28.E Process Mining
Variantes del caso «venta atribuida → honorario → pago registrado» cuando existan los módulos.

### 28.F Visualización
Atraso del outbox en la página Rendimiento (EXISTENTE la página).

### 28.G Gobierno de datos
Sin datos personales en eventos (R-RED-019); retención de 13 meses (D-RED-16).

## 29. Seguridad y aislamiento multi-tenant

- Autenticación: la de hoy (JWT de staff y de comprador). Con D-RED-03 converge en un solo token de persona.
- Autorización: permisos canónicos con chequeo explícito en el controlador; capacidades con guard de capacidad.
- Aislamiento: N por `app.business_id`, P por `app.user_id` (EXISTENTE en las tablas construidas), C por negocio + puerto de persona.
- Cada SSD incluye un test de «otro negocio u otra persona no ve esto», en `shadow` y en `enforce`.
- Datos personales (Ley 25.326): perfil privado por defecto, consentimiento al publicar, borrado que anonimiza (estado `ANONIMIZADO` EXISTENTE).

## 30. Integridad transaccional y concurrencia

- El evento se escribe en la misma transacción del hecho (R-RED-015).
- El worker toma eventos con `SKIP LOCKED` (D2). Hoy ningún job del repo usa `SKIP LOCKED` (verificado en SPEC-BPM-001).
- Orden por entidad, no global (R-RED-017).
- Alias: unicidad por índice único; la carrera la resuelve la base.

## 31. Auditoría y trazabilidad

- Cambios de negocio: `AuditLog` con acción `RED_<MODULO>_<HECHO>` (EXISTENTE la tabla).
- Cambios de la persona: `AuditLog.businessId` es obligatorio, así que no se pueden auditar ahí. La solución ya está aprobada: `PersonAuditLog` (D-PRF-07 A). **Hallazgo:** no está construida y hoy `src/network-profiles/` no escribe auditoría de ningún tipo (publicar, activar capacidad, bloquear un comercio). R-RED-023 la vuelve obligatoria para todo módulo P.

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Latencia por ruta `/red/*` en Rendimiento | EXISTENTE (colector general) |
| Atraso del outbox (edad del evento pendiente más viejo) | PROPUESTO |
| Eventos fallidos | PROPUESTO |
| Perfiles publicados / capacidades activas | PROPUESTO |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-RED-01 | Una venta o un cobro no esperan a la Red | 0 llamadas síncronas a la Red en esos caminos |
| NFR-RED-02 | Latencia del evento hasta la atribución | p95 < 60 s |
| NFR-RED-03 | Perfil público | p95 < 300 ms, cacheable |
| NFR-RED-04 | Medios | Solo fotos (D-RED-07) |
| NFR-RED-05 | Observabilidad | Métricas por ruta + atraso del outbox |
| NFR-RED-06 | Compatibilidad | Migraciones solo aditivas |

## 34. Testing y estrategia QA

- Test de aislamiento por tabla nueva: otro negocio y otra persona no ven la fila (EXISTENTE el patrón en `test/integration/`, p. ej. `p54-creadores-descubrimiento.integration-spec.ts`).
- Test «venta sin Red»: con los suscriptores apagados la venta responde igual.
- Test de idempotencia del suscriptor y de orden por entidad.
- Validador de sobre en el publicador.
- Lista de control para todo SSD nuevo de la Red: tipo de dueño por tabla, eventos que produce y consume, puertos, test de aislamiento, auditoría.

## 35. Criterios UAT

- [ ] Una persona publica su perfil y su URL responde; lo oculta y responde 404.
- [ ] Una persona menor de 18, o sin fecha de nacimiento, no puede activar una capacidad.
- [ ] Con la Red apagada, una venta se cierra igual.
- [ ] Un evento repetido no duplica una atribución.

## 36. Migración y compatibilidad

1. Etapa 0a: consolidar `Comprador.userId` (D-RED-03). **Casi construida:** alta nueva unida (#585) y unión de cuentas con prueba (#586); el backfill se omitió porque la medición en prod dio C2 = 0. Falta el CHECK (SSD-IAM-002 PR 4), que espera volver a medir (D-IAM-04).
2. Etapa 0b: `NetworkProfile` y `UserCapability`. **Construida** (`20261218040000_perfiles_red`), junto con las tablas de creador (`20261218050000_creadores_red`).
3. Etapa 0c: outbox según D-RED-14. Los productores emiten en sombra dos semanas. **Sin construir.**
4. Etapa 1: primeros consumidores (Atribución, Comisiones de vendedores).
- Rollback: migraciones aditivas y consumidores apagables con una bandera.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| D2 no se aprueba y bloquea la Red | D-RED-17 |
| Consolidar identidades rompe logins | Migración en sombra + verificación en prod + rollback |
| La Red crece más rápido que el servidor | NFR-RED-04/05; medir antes de cada etapa |
| Cambios de la persona sin rastro | Construir `PersonAuditLog` (D-PRF-07 A) antes de cualquier módulo P nuevo |
| Mezclar reglas de creadores y empleados | N5 y N9 separados |

### 37.2 Decisiones

Aprobadas el 2026-12-17 (sin cambios):

| ID | Decisión |
|---|---|
| D-RED-01 | Comunidad se reabre como área separada de la App Cliente |
| D-RED-02 | Wapsell no mueve dinero de terceros: solo registra |
| D-RED-03 | `Comprador` se consolida en `User` (`userId` obligatorio) |
| D-RED-04 | Perfil privado por defecto |
| D-RED-05 | Datos de persona con RLS por `app.user_id` |
| D-RED-06 | Atribución: último código, ventana de 7 días |
| D-RED-07 | Solo fotos hasta tener almacenamiento externo |
| D-RED-08 | Creadores y candidatos: 18 años o más |
| D-RED-09 | Contratar = invitar al equipo |
| D-RED-10 | Comisión de vendedores sobre venta cerrada neta de anulaciones |
| D-RED-11 | Moderación: denuncia + revisión de plataforma |
| D-RED-12 | Reputación separada comercial y profesional |
| D-RED-13 | Sponsors: solo desafíos por mérito |
| D-RED-13b | Panel: ítem nuevo «Red» con tabs internas |
| D-RED-14 | Eventos por el `ProcessOutbox` de D2, extendido con `ownerUserId` |
| D-RED-15 | Código de atribución en `AttributionCapture` |
| D-RED-16 | Retención de eventos: 13 meses |

Nueva, **APROBADA** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC):

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-RED-17 | ¿Qué hace la Red mientras no exista el outbox de D2? El motor BPMN está en pausa desde el 2026-12-15 y D-BPM-02 sugiere no construir nada de D2 hasta aprobar D2, D1 y la fase 2 de `businessId` | A) Cada módulo de la Red lee sus hechos desde las tablas del ERP con un lector propio (el plan B de SSD-ATR-001 §36, como hace PI hoy) y pasa al outbox cuando exista · B) Construir solo el outbox y el worker de D2 como incremento propio, como excepción a la pausa · C) Esperar a D2 y no construir la Etapa 1 | **A — APROBADA 2026-12-28**: respeta la pausa del motor y no bloquea la Etapa 1. Cada lector entra en la lista del cliente de sistema con justificación (R-RED-010) |

Nota: en la versión 0.1 este SSD proponía D-RED-14 C como plan B. D-RED-17 lo reemplaza con una regla común para todos los módulos, sin cambiar D-RED-14 A, que sigue siendo el destino.

## 38. Matriz de trazabilidad

| Regla | Afecta a | Verificación |
|---|---|---|
| R-RED-001..005 | SSD-IAM-002, SSD-PRF-001 | Tests de perfil y capacidades (EXISTENTES) |
| R-RED-006..010 | Todos los SSD | Revisión de migración + test de aislamiento |
| R-RED-011..014 | ATR, COL, JOB, SCM | Revisión de imports + test «venta sin Red» |
| R-RED-015..018 | Outbox | Idempotencia y orden por entidad |
| R-RED-019..021 | Productores | Validador de sobre |
| R-RED-022 | CRE, Mensajería | Test de participante (EXISTENTE en mensajería) |
| R-RED-023 | Todos los módulos P | Revisión: cada servicio P escribe `PersonAuditLog` |

## 39. Diagramas de secuencia

### 39.1 Venta atribuida a un creador (PROPUESTO)

```mermaid
sequenceDiagram
  autonumber
  actor C as Comprador
  participant T as Tienda
  participant O as orders y sales
  participant DB as Postgres
  participant OB as Outbox
  participant W as Worker
  participant A as attribution
  C->>T: abre el link con código
  C->>T: confirma la compra
  T->>O: crea pedido o venta con el código
  O->>DB: BEGIN
  O->>DB: crea la venta
  O->>DB: AttributionCapture
  O->>OB: SaleCompleted en la misma transacción
  O->>DB: COMMIT
  O-->>T: 201 sin esperar a la Red
  W->>OB: toma el evento
  W->>A: SaleCompleted
  A->>OB: AttributionRecorded
```

### 39.2 Publicar perfil (EXISTENTE)

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant UI as App de la persona
  participant API as network-profiles
  participant DB as Postgres
  P->>UI: Publicar
  UI->>API: POST /red/perfil/publicar
  API->>DB: set_config app.user_id
  API->>API: exige consentimiento
  API->>DB: actualiza solo si el perfil está ACTIVO
  API->>DB: visibilidad PUBLICO
  API-->>UI: perfil publicado
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`RED-capacidad-y-publicacion.bpmn`](SSD-RED-000-bpmn/RED-capacidad-y-publicacion.bpmn) | Persona publica su perfil y activa una capacidad | AS-IS |
| [`RED-evento-erp-a-red.bpmn`](SSD-RED-000-bpmn/RED-evento-erp-a-red.bpmn) | Evento del ERP llega a la Red por el outbox | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
