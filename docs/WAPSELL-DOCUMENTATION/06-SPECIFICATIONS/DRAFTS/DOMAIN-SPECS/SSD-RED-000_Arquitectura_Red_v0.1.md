# SSD-RED-000 — Arquitectura de Wapsell Red y contrato de integración con el ERP (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones aprobadas 2026-12-17; el documento queda en revisión |
| Fecha | 2026-12-17 |
| Tipo | SSD transversal (no es un módulo: fija las reglas que todos los módulos de la Red deben cumplir) |
| Origen | Plan maestro `09-TRANSFORMATION/WAPSELL-RED-PLAN-MAESTRO-SSD-v0.1.md`, entregable 6, orden 1 |
| Base de código | `origin/main` `f3323720` |
| Bloquea | SSD-IAM-002, SSD-PRF-001, SSD-ATR-001, SSD-CRE-001 y todos los SSD de la Red |
| Decisiones | D-RED-01 a D-RED-16 (§17), **APROBADAS por el Owner 2026-12-17** (opción recomendada) |

Clasificación de cada elemento: `EXISTENTE` (verificado en el repo) · `PROPUESTO` · `PENDIENTE` (requiere decisión) · `DEPRECADO`.

---

## 1. Resumen ejecutivo

Wapsell Red se construye **dentro del mismo monolito NestJS y la misma base**. No es un sistema aparte. Este SSD fija cinco cosas que todos los módulos de la Red deben respetar:

1. **Una sola persona**: todo actor de la Red es un `User`, y no se crean identidades nuevas.
2. **Tres tipos de dueño de datos**: del negocio, de la persona, o compartidos entre los dos. Cada tipo tiene su propia regla de aislamiento.
3. **Fronteras entre módulos**: la Red lee del ERP por puertos de solo lectura y se entera de lo que pasa por eventos. Nunca escribe en `Venta`, `Pago`, `Pedido` ni `Caja`.
4. **Contrato de eventos v1**: el sobre canónico, el catálogo inicial y su transporte (un outbox en la misma transacción).
5. **Tres superficies de frontend**: el panel del negocio, la App de la persona y la consola de plataforma, con sus reglas de navegación.

## 2. Contexto y problema

- El ERP es mono-negocio por diseño: casi todas las tablas llevan `businessId` y RLS por `app.business_id` (`EXISTENTE`, `prisma/migrations/20261125010000_rls_por_negocio/`).
- La Red es **entre negocios y personas**. Un creador trabaja con varios comercios; un candidato se postula a varios; un seguidor sigue a personas y comercios. El modelo «todo pertenece a un negocio» no alcanza.
- Hoy los datos de persona (`User`, `Comprador`, `CompradorFavorito`) **no tienen RLS**. Se protegen en el servicio y con el cliente de sistema, a través de una lista de accesos permitidos (`EXISTENTE`, `src/prisma/system-client-allowlist.json`, entrada `auth/comprador/comprador.service.ts`).
- No hay bus de eventos en uso: `src/kafka/` existe pero ningún módulo lo importa (`EXISTENTE`). Process Intelligence reconstruye sus logs leyendo tablas (`EXISTENTE`, `src/process-intelligence/`).
- Sí existe el diseño del `ProcessOutbox`, por negocio y con `idempotencyKey` único, en la spec D2 de Process Platform (`PENDIENTE` de aprobación, `06-SPECIFICATIONS/DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md` §3 y §6.3). Ventas (D-SAL-11) y Caja (D-CASH-13) ya decidieron publicar por ese outbox cuando exista.

## 3. Objetivos y no-objetivos

**Objetivos**
- O1. Que ningún módulo de la Red invente su propia identidad, su propio aislamiento o su propio transporte de eventos.
- O2. Que la Red no pueda romper el ERP: sus fallas no frenan una venta ni un cobro.
- O3. Que toda conversión atribuida, honorario o premio sea reconstruible a partir de eventos auditables.
- O4. Que la Red pueda lanzarse por etapas, cada una útil por sí misma.

**No-objetivos (este SSD no define)**
- Reglas de negocio de cada módulo: van en su SSD (CRE, ATR, SOC…).
- Microservicios, Kafka o colas externas.
- Movimiento de dinero hacia terceros (D-RED-02).

## 4. Actores

| Actor | Qué es | Identidad | Estado |
|---|---|---|---|
| Persona | Cualquier humano registrado | `User` | `EXISTENTE` |
| Comprador | Persona que compra en tiendas | `Comprador` (con `userId?`) → `User` | `EXISTENTE`; consolidación `PENDIENTE` (D-RED-03) |
| Personal del negocio | Persona con acceso a un negocio | `Membership` (User↔Empresa) + `Usuario` (por negocio) | `EXISTENTE` |
| Comercio | El negocio como actor de la Red | `Empresa` | `EXISTENTE` |
| Creador | Persona con la capacidad «creador» activa | `User` + `UserCapability(CREADOR)` | `PROPUESTO` |
| Candidato | Persona con la capacidad «busco trabajo» activa | `User` + `UserCapability(CANDIDATO)` | `PROPUESTO` |
| Sponsor | Comercio o marca que financia desafíos | `Empresa` + capacidad de negocio | `PROPUESTO` (Etapa 5) |
| Plataforma | Staff de Wapsell (moderación, soporte) | Negocio interno + `PLATFORM_*` | `EXISTENTE` |

**Regla R-RED-001:** «Creador», «candidato» y «sponsor» son **capacidades**, no tipos de cuenta. Una misma persona puede comprar, crear contenido y trabajar en un comercio a la vez, con un solo login.

## 5. Modelo de identidad

```mermaid
erDiagram
  User ||--o| Comprador : "es (D-RED-03: obligatorio)"
  User ||--o{ Membership : "trabaja en"
  Membership }o--|| Empresa : "negocio"
  User ||--o| NetworkProfile : "perfil público (PROPUESTO)"
  User ||--o{ UserCapability : "capacidades (PROPUESTO)"
  Comprador ||--o{ Cliente : "es cliente de cada negocio"
  Cliente }o--|| Empresa : ""
  User {
    string id PK
    string email UK
    string nombre
    string fotoUrl
  }
  NetworkProfile {
    string userId PK "FK User"
    string alias UK "@alias, minúsculas"
    string bio
    string visibilidad "PRIVADO|PUBLICO (D-RED-04)"
    datetime publicadoAt
  }
  UserCapability {
    string id PK
    string userId FK
    string tipo "CREADOR|CANDIDATO"
    string estado "ACTIVA|SUSPENDIDA|BAJA"
    datetime activadaAt
  }
```

Reglas:
- **R-RED-002:** todo registro de la Red que nombra a una persona apunta a `User.id`. No puede apuntar a `Comprador.id`, `Usuario.id` ni `Cliente.id`.
- **R-RED-003:** `Cliente` y `Usuario` siguen siendo **vistas por negocio** de la persona. La Red nunca los crea; los crea el ERP cuando hay una compra o un alta.
- **R-RED-004:** el `@alias` es único en toda la plataforma, sin distinguir mayúsculas.
- **R-RED-005:** un perfil privado no aparece en búsquedas, feeds ni rankings, y su URL devuelve 404, no 403, para no revelar que existe.

## 6. Propiedad de los datos y aislamiento

| Tipo de dueño | Ejemplos | Clave | Aislamiento propuesto |
|---|---|---|---|
| **N — Negocio** | Campaña de un comercio, vacante, código de atribución, registro de atribución, comisión de vendedor | `(businessId, id)` | **RLS por `app.business_id`**, como el ERP (`EXISTENTE`) |
| **P — Persona** | Perfil, capacidades, servicios y portfolio del creador, seguidos, publicaciones, postulaciones propias | `(userId, id)` | **PENDIENTE (D-RED-05)**: A) RLS por `app.user_id` · B) chequeo en servicio, como el `Comprador` de hoy |
| **C — Compartido** | Acuerdo de campaña (comercio + creador), postulación vista por el comercio, conversación de campaña | `(businessId, id)` + `userId` | El negocio lo lee por RLS; la persona lo lee por un **puerto de persona** que filtra por `userId` |

Reglas:
- **R-RED-006:** cada tabla nueva declara su tipo (N, P o C) en el comentario `///` de Prisma y en su SSD.
- **R-RED-007:** las tablas N y C llevan clave compuesta `(businessId, id)` y FKs compuestas con `onDelete: Restrict` (ADR-DAT-020, `EXISTENTE`).
- **R-RED-008:** un endpoint de persona **nunca** recibe `businessId` del cliente para decidir permisos. Lo deriva del recurso y verifica la pertenencia (reglas de seguridad del repo).
- **R-RED-009:** lo que es público (perfil público, publicación pública) se sirve por un **puerto de lectura pública** que solo expone las columnas marcadas como públicas. Nunca se sirve la fila completa.
- **R-RED-010:** el cliente de sistema que salta RLS solo se usa desde archivos agregados a `system-client-allowlist.json`, con justificación en el PR (`EXISTENTE`, el test `system-client-allowlist.spec` lo controla).

## 7. Mapa de contextos y fronteras

```mermaid
flowchart LR
  subgraph ERP[ERP — existente]
    ORD[orders] ; SAL[sales] ; PAY[payments] ; OFF[offers] ; MSG[messaging] ; TEAM[membership/dossier/invitations] ; REV[ValoracionPedido]
  end
  subgraph CORE[Núcleo]
    IAM[auth/users + network-profiles]
    AUTHZ[authorization]
    OUT[(ProcessOutbox)]
  end
  subgraph RED[Wapsell Red]
    CRE[creators] ; COL[collaborations] ; ATR[attribution] ; STL[network-settlements] ; SOC[social] ; REP[reputation] ; JOB[jobs] ; BST[boost]
  end
  SCM[seller-commissions — ERP]
  SAL -- SaleCompleted/SaleVoided --> OUT
  ORD -- OrderPaid/OrderCancelled --> OUT
  OUT --> ATR & SCM
  ATR -- AttributionRecorded/Reversed --> OUT
  OUT --> STL & COL & BST
  CRE -->|lee| IAM
  JOB -- ApplicationAccepted --> OUT --> TEAM
  REV -. lectura .-> REP
  COL & JOB -. abre conversación .-> MSG
  ATR -. valida código .-> OFF
```

| Relación | Patrón DDD | Contrato |
|---|---|---|
| ERP → Atribución | Publicador / suscriptor | Eventos `SaleCompleted`, `OrderPaid` (§9) |
| Atribución → ERP (precio) | Conformista | Atribución **no** cambia precios. Si un código de creador da descuento, lo aplica `offers` como cualquier oferta |
| Red → Mensajería | Cliente / proveedor | `MessagingPort.openConversation(businessId, participants, association)`, que reutiliza las asociaciones existentes |
| Trabajo → Equipo | Cliente / proveedor | `ApplicationAccepted` dispara una `Invitacion` existente; Trabajo no crea `Membership` |
| Reputación ← todos | Capa anticorrupción | Reputación lee de cada fuente con su propio adaptador y no conoce sus tablas |

**Reglas de frontera:**
- **R-RED-011:** un módulo de la Red **no importa servicios ni repositorios Prisma** de un módulo del ERP. Usa un puerto exportado (`*Port`, interfaz en `src/<modulo>/ports/`) o un evento.
- **R-RED-012:** la Red **no escribe** en `Venta`, `VentaItem`, `Pago`, `Pedido`, `PedidoItem`, `MovimientoCaja` ni `Membership`.
- **R-RED-013:** la única excepción de escritura en el ERP es **capturar el código de atribución** en el momento de la compra, dentro de la transacción de la venta o el pedido. Se guarda en una tabla de Atribución, no en `Venta`. Lo define SSD-ORD/SAL adenda (`PENDIENTE`, D-RED-15).
- **R-RED-014:** una falla de la Red no puede hacer fallar una venta o un cobro: los suscriptores corren **después** del commit, desde el outbox.

## 8. Transporte de eventos

| Opción | Descripción | Estado |
|---|---|---|
| A | Usar el `ProcessOutbox` de la spec D2 (tabla por negocio, `idempotencyKey` único, worker con `SKIP LOCKED`) | **Recomendada**. Alineada con D-SAL-11 y D-CASH-13 |
| B | Outbox propio de la Red | Duplica infraestructura; contradice D-CASH-13 («no habrá un outbox propio») |
| C | Kafka (`src/kafka/`) | Infraestructura nueva en un servidor compartido; no justificada al volumen actual |

**Bloqueo:** la opción A depende de que se apruebe y construya D2, o al menos su parte de outbox y worker. Como D2 es por negocio (`(businessId, id)`), los eventos de **persona**, por ejemplo `ProfilePublished`, no encajan → **D-RED-14**.

Garantías exigidas, cualquiera sea la opción:
- **R-RED-015:** el evento se escribe **en la misma transacción** que el hecho que lo produce.
- **R-RED-016:** entrega **al menos una vez**. Cada suscriptor es idempotente por `event_id` y guarda los eventos que ya procesó.
- **R-RED-017:** el orden solo se garantiza **por entidad** (`entity_id`), no globalmente. Un evento que llega tarde se aplica comparando `occurred_at` y la versión de la entidad.
- **R-RED-018:** los eventos se conservan como mínimo 13 meses (un año fiscal más un margen) para poder reprocesar. **PENDIENTE** confirmar plazo (D-RED-16).

## 9. Contrato de eventos v1

### 9.1 Sobre canónico

```json
{
  "event_id": "uuid v4",
  "event_type": "sales.SaleCompleted",
  "event_version": 1,
  "tenant_id": "businessId | null si es de persona",
  "owner_user_id": "userId | null si es de negocio",
  "entity_type": "Venta",
  "entity_id": "uuid",
  "occurred_at": "2026-12-17T14:32:00.000Z",
  "recorded_at": "2026-12-17T14:32:00.120Z",
  "actor_id": "userId | null (sistema)",
  "correlation_id": "uuid del caso (p. ej. el pedido)",
  "causation_id": "event_id que lo provocó | null",
  "source": "api | webhook | worker",
  "payload": { "...": "solo IDs y montos; nunca email, teléfono, DNI ni tokens" }
}
```

- **R-RED-019:** el `payload` lleva IDs, montos, estados y fechas. **Nunca** datos personales (email, teléfono, DNI, dirección) ni secretos.
- **R-RED-020:** `event_version` sube cuando cambia el significado de un campo. Agregar un campo opcional no sube la versión. Cada suscriptor declara qué versiones acepta.
- **R-RED-021:** `tenant_id` u `owner_user_id`: al menos uno de los dos es obligatorio.

### 9.2 Catálogo inicial

| Evento | Productor | Consumidores | Etapa | Estado del productor |
|---|---|---|---|---|
| `sales.SaleCompleted` | `sales` | Atribución, Comisiones de vendedores, PI | 1 | Venta `EXISTENTE`; evento `PROPUESTO` |
| `sales.SaleVoided` | `sales` | Atribución, Comisiones | 1 | ídem |
| `orders.OrderPaid` | `orders` / `payments` | Atribución, PI | 1 | ídem |
| `orders.OrderCancelled` | `orders` | Atribución | 1 | ídem |
| `returns.ReturnCompleted` | `devoluciones` | Atribución (reversión parcial), Comisiones | 1 | ídem |
| `profiles.ProfilePublished` / `ProfileHidden` | `network-profiles` | Explorer, Social | 0 | `PROPUESTO` |
| `profiles.CapabilityActivated` / `Suspended` | `network-profiles` | Creadores, Trabajo | 0 | `PROPUESTO` |
| `attribution.AttributionRecorded` | `attribution` | Colaboraciones, Liquidaciones, Impulsa, PI | 1 | `PROPUESTO` |
| `attribution.AttributionReversed` | `attribution` | ídem | 1 | `PROPUESTO` |
| `collaborations.AgreementAccepted` / `DeliverableApproved` / `CampaignClosed` | `collaborations` | Liquidaciones, Reputación, PI | 1 | `PROPUESTO` |
| `jobs.ApplicationAccepted` | `jobs` | Equipo (invitación), Reputación | 1b | `PROPUESTO` |
| `social.PostPublished` / `PostRemoved` | `social` | Feed, Moderación, Reputación | 3 | `PROPUESTO` |

El detalle de payloads va en el SSD de cada productor.

## 10. Flujo de referencia: venta atribuida a un creador

```mermaid
sequenceDiagram
  autonumber
  actor C as Comprador
  participant T as Tienda (App)
  participant O as orders/sales
  participant DB as Postgres
  participant OB as ProcessOutbox
  participant W as Worker
  participant A as attribution
  C->>T: abre link del creador (?ref=CODIGO)
  T->>T: guarda el código (cookie 1ª parte, ventana D-RED-06)
  C->>T: confirma la compra
  T->>O: POST pedido / venta + código
  O->>DB: BEGIN
  O->>DB: crea Venta / Pedido (sin tocar sus columnas actuales)
  O->>DB: AttributionCapture(código, businessId, ventaId) [R-RED-013]
  O->>OB: SaleCompleted (misma transacción) [R-RED-015]
  O->>DB: COMMIT
  O-->>T: 201 (la venta no espera a la Red) [R-RED-014]
  W->>OB: toma el evento (SKIP LOCKED)
  W->>A: SaleCompleted
  A->>DB: AttributionRecord único por (businessId, origen, origenId)
  A->>OB: AttributionRecorded
```

## 11. Arquitectura C4

### 11.1 Contexto

```mermaid
C4Context
  Person(persona, "Persona", "Compra, crea contenido, busca trabajo")
  Person(staff, "Personal del comercio", "Opera el ERP y contrata creadores")
  System(wapsell, "Wapsell (ERP + Red)", "Monolito NestJS + Remix")
  System_Ext(mp, "Mercado Pago", "Cobros por negocio (OAuth)")
  System_Ext(redes, "Redes externas", "Instagram, TikTok: solo links")
  System_Ext(arca, "ARCA", "Identidad y CUIT")
  Rel(persona, wapsell, "App de la persona")
  Rel(staff, wapsell, "Panel del negocio")
  Rel(wapsell, mp, "Cobros")
  Rel(persona, redes, "Comparte links con código")
  Rel(wapsell, arca, "Verificación")
```

### 11.2 Contenedores

```mermaid
C4Container
  Person(persona, "Persona")
  Person(staff, "Comercio")
  Container(remix, "wapsell-remix", "Remix SSR", "Panel, App de la persona, consola de plataforma")
  Container(api, "api", "NestJS monolito modular", "ERP + módulos de la Red")
  Container(worker, "worker", "NestJS (mismo código)", "Despacha el outbox y los jobs (D2)")
  ContainerDb(pg, "PostgreSQL", "RLS por negocio (+ persona, D-RED-05)")
  Container(media, "Almacenamiento de medios", "Objeto + CDN", "PENDIENTE D-RED-07")
  Rel(persona, remix, "HTTPS")
  Rel(staff, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
  Rel(worker, pg, "Prisma, SKIP LOCKED")
  Rel(api, media, "URLs firmadas")
```

### 11.3 Estructura de un módulo de la Red (componentes)

```
apps/api/src/<modulo>/
  <modulo>.module.ts          # importa solo PrismaModule, BusinessContextModule y puertos
  ports/                      # interfaces que expone a otros módulos (solo lectura)
  dto/                        # class-validator; nunca businessId del cliente para autorizar
  <modulo>.controller.ts      # chequeo explícito hasCanonicalPermission (shadow + enforce)
  <modulo>.service.ts         # reglas; transacciones con forCompany() o puerto de persona
  <modulo>.subscriber.ts      # consume eventos; idempotente por event_id
  <modulo>-event-log.ts       # PI: event log reconstruible (patrón existente)
```

## 12. Superficies de frontend

| Superficie | Rutas | Quién | Reglas |
|---|---|---|---|
| **Panel del negocio** | `_business.panel.*` (`EXISTENTE`) | Personal del comercio | Cumple el skill `panel-layout`: encabezado → tabs → KPIs → filtros → listado + detalle |
| **App de la persona** | `_customer.*` (`EXISTENTE`, hoy solo comprador) | Comprador, creador, candidato | Barra decidida en D01 (Inicio · Compras · Tiendas · Chat · Carrito). Agregar Red **cambia esa decisión** → D-RED-01 |
| **Consola de plataforma** | `_platform.*` (`EXISTENTE`) | Staff de Wapsell | Moderación, denuncias, suspensión de capacidades |

**Propuesta de ubicación en el panel (PENDIENTE, D-RED-13b):** un ítem nuevo de la sidebar, **«Red»**, con las tabs *Creadores · Campañas · Atribución · Vacantes*. Cumple la regla 8 del marco (las tabs son secciones internas) y deja intactos los ítems actuales.

**Propuesta para la App de la persona (PENDIENTE, D-RED-01):** el modo «creador» y el modo «busco trabajo» se activan desde el **perfil** (header), sin agregar pestañas a la barra hasta que Comunidad se apruebe.

## 13. Seguridad y privacidad

- **Autenticación**: la misma de hoy (JWT de staff y de comprador). Con D-RED-03 converge en un solo token de persona.
- **Autorización**: permisos canónicos nuevos (`NETWORK_*`, `CREATORS_*`, `CAMPAIGNS_*`, `JOBS_*`) con chequeo explícito en el controlador, igual que pagos. Las capacidades personales se validan con un guard de capacidad.
- **Aislamiento**: el de §6. Cada SSD debe incluir un test de «otro negocio / otra persona no ve esto», en `shadow` y en `enforce`.
- **Datos personales** (Ley 25.326): perfil privado por defecto (D-RED-04), consentimiento explícito al publicar, borrado que anonimiza (patrón del PR #416, `EXISTENTE`), sin datos personales en eventos (R-RED-019).
- **Abuso**: autocompra del creador, códigos filtrados, spam. Cada SSD define sus límites de uso y PI detecta anomalías **sobre procesos, nunca puntajes sobre personas** (antecedente D-CASH-20).

## 14. Auditoría y Process Intelligence

- Cada cambio de estado relevante escribe `AuditLog` (`EXISTENTE`) con acción `RED_<MODULO>_<HECHO>`.
- Cada módulo agrega su event log a `src/process-intelligence/` y su bandera a `process-check.cli.ts` (patrón `EXISTENTE`: `--sales-log`, `--cash-log`, `--payments-log`).
- Cuando exista el outbox, PI deja de reconstruir desde tablas y lee los eventos (D-SAL-11 C).

## 15. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-RED-01 | Una venta o un cobro no esperan a la Red | 0 llamadas síncronas a módulos de la Red en esos caminos |
| NFR-RED-02 | Latencia del evento hasta la atribución | p95 < 60 s |
| NFR-RED-03 | Perfil público | p95 < 300 ms, cacheable |
| NFR-RED-04 | Medios | Nada de video en el servidor actual (D-RED-07) |
| NFR-RED-05 | Observabilidad | Métricas por ruta en la página Rendimiento (`EXISTENTE`) + atraso del outbox |
| NFR-RED-06 | Compatibilidad | Ningún contrato actual cambia de forma incompatible; las migraciones solo agregan |

## 16. Estrategia de migración

1. **Etapa 0a**: consolidar `Comprador.userId` (D-RED-03). Backfill de compradores sin `User`, unicidad por email y prueba de no duplicados en prod (solo lectura) antes de migrar.
2. **Etapa 0b**: `NetworkProfile` y `UserCapability`, aditivas. Ningún perfil se publica solo.
3. **Etapa 0c**: outbox según D-RED-14. Los productores emiten **en sombra**: escriben el evento y nadie lo consume, durante dos semanas, comparando contra las tablas.
4. **Etapa 1**: los primeros consumidores (Atribución, Comisiones de vendedores).
- Cada paso tiene su rollback: las migraciones son aditivas y los consumidores se apagan con una bandera de configuración, sin borrar tablas.

## 17. Decisiones (APROBADAS 2026-12-17)

Las D-RED-01 a D-RED-13 del plan maestro (§9 de ese documento) aplican acá sin cambios. Este SSD agrega:

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-RED-13b | ¿Dónde viven las pantallas de la Red en el panel? | A) Ítem nuevo «Red» con tabs internas · B) Repartidas en ítems existentes (Clientes, Ofertas, Equipo) · C) App separada para comercios | **A** |
| D-RED-14 | Transporte de eventos (incluidos los de persona) | A) `ProcessOutbox` de D2, extendido con `ownerUserId` y `businessId` opcional · B) Outbox propio de la Red · C) Esperar a D2 sin extensión y postergar los eventos de persona | **A**. Requiere aprobar D2 o su parte de outbox y worker |
| D-RED-15 | Dónde se captura el código de atribución en la compra | A) Tabla `AttributionCapture` escrita en la transacción de la venta o el pedido · B) Columna nueva en `Venta`/`Pedido` · C) Solo después, desde el evento | **A** |
| D-RED-16 | Retención de eventos | A) 13 meses · B) 24 meses · C) Sin límite | **A** |

## 18. Criterios de aceptación de este SSD

- [ ] El Owner aprueba o cambia D-RED-01 a D-RED-16.
- [ ] Toda tabla nueva de los SSD siguientes declara su tipo de dueño (§6).
- [ ] Ningún SSD siguiente escribe en tablas del ERP fuera de R-RED-013.
- [ ] Todo evento de los SSD siguientes usa el sobre de §9.1.
- [ ] El plan de etapas (§16) se refleja en el roadmap del plan maestro.

## 19. Riesgos

| Riesgo | Mitigación |
|---|---|
| D2 no se aprueba pronto y bloquea la Red | D-RED-14 C como plan B: Etapa 1 lee desde tablas (como PI hoy) sin eventos de persona |
| Consolidar identidades rompe logins de compradores | Migración en sombra + verificación de solo lectura en prod + rollback |
| La Red crece más rápido que el servidor compartido | NFR-RED-04/05; medir antes de cada etapa |
| Mezclar reglas de creadores con las de empleados | N5 y N9 separados (plan maestro §3.2) |

## 20. Trazabilidad

| Regla | Afecta a | Verificación |
|---|---|---|
| R-RED-001..005 | SSD-IAM-002, SSD-PRF-001 | Tests de perfil y capacidades |
| R-RED-006..010 | Todos los SSD | Revisión de la migración + test de aislamiento |
| R-RED-011..014 | ATR, COL, JOB, SCM | Revisión de imports + test «venta sin Red» |
| R-RED-015..018 | Outbox (D2/D-RED-14) | Test de idempotencia y de orden por entidad |
| R-RED-019..021 | Todos los productores | Validador de sobre en el publicador |

## 21. Decisiones tomadas (Owner, 2026-12-17)

| ID | Decisión |
|---|---|
| D-RED-01 | Comunidad se reabre como **área separada** de la App Cliente (reemplaza el rechazo del 2026-12-09 solo para Wapsell Red) |
| D-RED-02 | Wapsell **no mueve dinero** de terceros: solo registra lo que el comercio paga por fuera; split de MP se evalúa después de consulta legal/fiscal |
| D-RED-03 | `Comprador` se consolida en `User` (`Comprador.userId` obligatorio) |
| D-RED-04 | Perfil **privado por defecto** hasta que la persona lo publique |
| D-RED-05 | Datos de persona con **RLS por `app.user_id`** |
| D-RED-06 | Atribución: **último código/link, ventana de 7 días** |
| D-RED-07 | **Solo fotos** hasta tener almacenamiento externo |
| D-RED-08 | Creadores y candidatos: **18 años o más** |
| D-RED-09 | Contratar = invitar al equipo (Membership); la relación laboral formal queda fuera |
| D-RED-10 | Comisión de vendedores sobre **venta cerrada neta de anulaciones** |
| D-RED-11 | Moderación: **denuncia + revisión de plataforma** |
| D-RED-12 | Reputación **separada** comercial/profesional, con cantidad de opiniones |
| D-RED-13 | Sponsors: **solo desafíos por mérito**, sin azar |
| D-RED-13b | Panel: ítem nuevo **«Red»** con tabs internas |
| D-RED-14 | Eventos por el **`ProcessOutbox` de D2**, extendido con `ownerUserId` y `businessId` opcional (requiere aprobar D2 o su parte de outbox/worker) |
| D-RED-15 | Código de atribución en tabla **`AttributionCapture`** escrita en la transacción de la venta/pedido |
| D-RED-16 | Retención de eventos: **13 meses** |
