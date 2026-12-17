# Wapsell Red — Plan maestro de implementación por SSD (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-RED-01..16 **APROBADAS por el Owner 2026-12-17** (todas con la opción recomendada) |
| Fecha | 2026-12-17 |
| Base | `origin/main` en `f3323720` (+ #583 abierto) |
| Alcance | Análisis y plan. No modifica código, schema, base, contratos ni producción. |
| Decisiones | Las `D-RED-NN` de §9 fueron **aprobadas** el 2026-12-17 con la opción recomendada. |

Convención de evidencia: cada afirmación AS-IS cita ruta del repo. «Verificado» = visto en schema/código, no en otro documento.

---

## 0. Resumen ejecutivo

- **El ERP ya resuelve el 60–70 % de lo que Wapsell Red necesita para el comercio**: identidad global (`User`), comprador global (`Comprador`), tiendas, marketplace (`explorer/`), pedidos, ventas, pagos con Mercado Pago por negocio, mensajería en tiempo real, valoraciones de pedidos, fidelización, ofertas, push, Process Intelligence.
- **Lo que no existe en absoluto**: perfil público/social, grafo de seguidores, contenido publicable (posts/videos), creadores, campañas, atribución de ventas, liquidaciones a terceros, vacantes/postulaciones, sponsors y desafíos.
- **Cantidad de módulos**: 10 módulos nuevos, 11 ampliaciones de módulos existentes, 12 módulos reutilizados sin cambios de fondo, 4 postergados (§3).
- **SSD a elaborar**: 10 SSD nuevos + 6 adendas SSD de ampliación (§6).
- **La secuencia propuesta cambia en un punto**: Atribución no puede ir *después* de Creadores — sin atribución un creador no puede demostrar ni cobrar resultados. Se diseñan juntos (Etapa 1 = Creadores + Atribución) y Comunidad pasa a Etapa 2 (§5).
- **Hay dos bloqueos de negocio antes de programar nada de la Red**:
  1. **Comunidad fue rechazada por el Owner el 2026-12-09** (barra de la App Cliente, D01). Wapsell Red la reintroduce: requiere decisión explícita (D-RED-01).
  2. **Dinero de terceros**: hoy Wapsell solo *registra* cobros que entran a la cuenta de Mercado Pago de cada negocio (D-PAY-16). Pagar a creadores, propinas o premios implica custodiar o dividir dinero → cuestión legal/fiscal (D-RED-02).
- **Recomendación de los 3 primeros módulos** (§8): (1) Perfiles de la Red sobre la identidad existente, (2) Atribución de ventas, (3) Creadores (perfil, servicios, descubrimiento).

---

## ENTREGABLE 1 — AS-IS: diagnóstico del ERP

### 1.1 Plataforma técnica (verificado)

| Aspecto | Estado | Evidencia |
|---|---|---|
| Backend | NestJS monolito modular, ~50 carpetas de módulo | `apps/api/src/*` |
| Datos | Prisma 5.22 + PostgreSQL, **137 modelos**, RLS en tablas de negocio | `apps/api/prisma/schema.prisma` |
| Aislamiento | `CompanyScopedPrismaService.forCompany()` fija `app.business_id`; extensión que no soporta `groupBy`/upsert | `src/prisma/company-scope.extension.ts` |
| Autorización | Permisos canónicos + motor `shadow`/`enforce` | `src/authorization/`, `canonical-permissions.ts` |
| Eventos | **No hay bus de eventos en uso.** `src/kafka/` existe pero ningún módulo lo importa. PI reconstruye logs leyendo tablas | `src/kafka/`, `src/process-intelligence/` |
| Frontend | Remix: panel de negocio (`_business.*`, ~136 rutas), App Cliente (`_customer.*`), consola de plataforma (`_platform.*`) | `apps/wapsell-remix/app/routes/` |
| Archivos | Fotos de producto, adjuntos de chat, foto de perfil (almacenamiento propio en el servidor) | `ProductoFoto`, `Attachment`, `profile-photo/` |
| Infra | Un servidor Hetzner compartido, Docker Compose | memoria de topología |

### 1.2 Capacidades por área

Clasificación: **EXISTENTE** · **AMPLIAR** · **NUEVO** · **INTEGRAR** · **POSTERGAR**.

| Área | Qué hay hoy (verificado) | Para Wapsell Red |
|---|---|---|
| Identidad global | `User` (email, Google, foto) + `Membership` (User↔Empresa, rol, estado) | **AMPLIAR**: es el ancla de todo perfil de la Red |
| Comprador global | `Comprador` (cuenta del cliente final entre tiendas, `userId?` opcional), favoritos, direcciones, push | **AMPLIAR** + consolidar con `User` (D-RED-03) |
| Personal del negocio | `Usuario` (por negocio, rol, PIN de caja) + `Legajo` (DNI, CUIL, identidad ARCA) | **EXISTENTE** para el ERP; **INTEGRAR** con Trabajo |
| Cliente del negocio | `Cliente` (por negocio, `compradorId?`), cuenta corriente, etiquetas | **EXISTENTE** |
| Roles y permisos | `RolNegocio`, `RoleTemplate`, capacidades, OR-B4-060 | **AMPLIAR**: capacidades de creador/candidato/sponsor son del *usuario*, no del negocio |
| Catálogo | Productos, presentaciones, familias, fotos, catálogos base | **EXISTENTE** |
| Tienda / marketplace | `store/`, `explorer/` (búsqueda, mapa, ofertas entre tiendas, favoritos, «para vos») | **AMPLIAR**: descubrir creadores y contenido |
| Pedidos | `Pedido`, pedido único, N.º por negocio, tipo Uber, repartidores | **AMPLIAR**: llevar atribución |
| Ventas | `Venta`, `VentaItem`, contador diario, anulación | **AMPLIAR**: llevar atribución |
| Pagos | `Pago` canónico (D-PAY-03), MP OAuth por negocio, reembolsos, tarjeta en mostrador | **EXISTENTE**; **NUEVO** lo de pagos a terceros |
| Ofertas / fidelización | `Oferta`, `ReglaFidelizacion` (niveles) | **AMPLIAR**: cupón de creador, premios |
| Mensajería | Conversaciones DIRECT/GROUP, reacciones, encuestas, adjuntos, mensajes programados, tiempo real | **INTEGRAR**: chat creador↔comercio y candidato↔comercio |
| Notificaciones | In-app, push, email (Resend), SMS, preferencias | **EXISTENTE** |
| Reviews | `ValoracionPedido` (1 por pedido, estrellas+comentario), API #442 | **AMPLIAR** → reputación comercial |
| Reputación profesional | No existe | **NUEVO** |
| Social (posts, follows, feed) | No existe. `Reaction` es solo de mensajes de chat | **NUEVO** |
| Creadores / campañas | No existe | **NUEVO** |
| Atribución / conversiones | No existe. `AnalyticsEvent` guarda eventos sueltos por negocio | **NUEVO** |
| Comisiones de vendedores | No existe. Sí existe `PagoRepartidor` (liquidación por envíos) | **NUEVO** (patrón reutilizable) |
| Liquidaciones a terceros | No existe | **NUEVO** — bloqueado por D-RED-02 |
| Trabajo (vacantes) | No existe. `Invitacion` + `Membership` cubren alta de personal | **NUEVO** |
| BI / reportes | `reports/`, `analytics/`, página Rendimiento | **EXISTENTE** |
| Process Intelligence | Event logs de ventas, caja, pagos; CLI `process-check` | **EXISTENTE**, se extiende por dominio |
| IA / ML / recomendaciones | «Para vos» con reglas simples; asistente IA **rechazado por ahora** (P04, 2026-12-10) | **POSTERGAR** |

### 1.3 Deudas del AS-IS que afectan a la Red

1. **Tres identidades de persona**: `User`, `Comprador` y `Usuario` (más `Cliente` por negocio). La Red necesita **una sola persona pública**. Sin resolver esto, un creador que también compra y también trabaja en un comercio tendría tres perfiles.
2. **Sin outbox ni bus de eventos**: la atribución y los contadores sociales necesitan eventos confiables (`OrderPaid`, `SaleCompleted`). Hoy no hay mecanismo transaccional para emitirlos.
3. **Almacenamiento de medios en el mismo servidor** compartido: video no es viable sin CDN/objeto externo.
4. **Decisiones previas que chocan**: Comunidad rechazada (D01, 2026-12-09); asistente IA no por ahora (P04).

---

## ENTREGABLE 2 — Mapa de módulos

Se agrupan las responsabilidades candidatas por cohesión y consistencia de datos. Una «pantalla» o «funcionalidad» no es un módulo.

### 2.1 Módulos nuevos (10)

| # | Módulo (bounded context) | Absorbe los candidatos | Por qué es un módulo y no parte de otro |
|---|---|---|---|
| N1 | **Perfiles de la Red** (`network-profiles`) | Identidad global (vista pública), perfiles sociales, capacidades comprador/vendedor/creador/candidato, privacidad | Es la «persona pública»; cambia a otro ritmo que la autenticación |
| N2 | **Creadores** (`creators`) | Creator Profiles, Services, Portfolio, Discovery (índice) | Catálogo de oferta del creador; sin dinero ni contratos |
| N3 | **Colaboraciones** (`collaborations`) | Campaigns, Agreements, Deliverables, Budget | Ciclo de vida contractual con estados; agregado propio |
| N4 | **Atribución** (`attribution`) | Conversion Tracking, Sales Attribution | Regla «una venta, una atribución» exige un dueño único |
| N5 | **Liquidaciones de la Red** (`network-settlements`) | Creator Earnings, Commission Calculation (creadores), Settlements, Tips | Dinero hacia terceros no empleados; separado de comisiones laborales |
| N6 | **Social** (`social`) | Social Graph, Content Management, Feed, Interactions (comentarios, reacciones, fueguitos) | Mismo agregado de lectura (feed) y misma moderación |
| N7 | **Reputación** (`reputation`) | Reputation & Reviews (comercial y profesional, separadas) | Agrega señales de varios dominios; nunca las escribe |
| N8 | **Trabajo** (`jobs`) | Candidate Profiles, Job Postings, Applications, Employment Offers | Mercado laboral; termina donde empieza la `Membership` |
| N9 | **Comisiones de vendedores** (`seller-commissions`) | Seller Performance, Seller Commissions | Es del ERP (personal del negocio), regla: no mezclar con creadores |
| N10 | **Impulsa** (`boost`) | Sponsors, Sponsored Campaigns, Challenges, Rankings, Competitions, Reward Programs, Incentive Management | Mecánicas de juego con reglas, plazos y premios |

### 2.2 Módulos existentes a ampliar (11)

| Módulo | Ampliación |
|---|---|
| Identidad (`auth/`, `users/`, `membership/`) | Consolidar `Comprador`↔`User`; `User` como ancla de N1 |
| Autorización (`authorization/`) | Capacidades personales (creador, candidato, sponsor) además de roles por negocio |
| Explorer / marketplace (`explorer/`) | Buscar creadores, perfiles y contenido |
| Pedidos (`orders/`) | Recibir y conservar la atribución en el pedido |
| Ventas (`sales/`) | Ídem en ventas de mostrador (código de creador) |
| Ofertas (`offers/`) | Cupón/código propio de un creador o campaña |
| Fidelización (`loyalty/`) | Premios de Impulsa y desafíos |
| Valoraciones (`ValoracionPedido`) | Fuente de la reputación comercial |
| Mensajería (`messaging/`) | Conversaciones con asociación a campaña o postulación |
| Equipo / Legajo (`dossier/`, `invitations/`) | Alta de personal desde una postulación aceptada |
| Process Intelligence | Event logs de colaboraciones, atribución y trabajo |

### 2.3 Reutilizados sin cambios de fondo (12)

Catálogo, Inventario, Caja, Compras/Proveedores, Pagos (cobro), Devoluciones, Notificaciones, Email/SMS, Auditoría, Reportes, Rendimiento, Plataforma (admin).

### 2.4 Postergados (4)

| Candidato | Motivo |
|---|---|
| Communities (grupos) | La mensajería ya tiene grupos; abrir grupos públicos exige moderación madura |
| Group Buying | Toca precios, stock y pagos en simultáneo; alto riesgo, bajo valor inicial |
| AI Assistant / ML / Predictive | Decisión vigente P04 (no por ahora); requiere volumen de datos |
| Recommendation Engine | Requiere datos de Social y Atribución; empezar con reglas en Explorer |

### 2.5 Componentes internos (no son módulos)

Feed (lectura de N6), fueguitos (tipo de reacción de N6), portfolio (parte de N2), presupuesto y entregables (parte de N3), rankings y premios (parte de N10), tracking links y cupones (parte de N4), propinas (parte de N5), registros laborales (= `Membership` + `Legajo` existentes).

---

## ENTREGABLE 3 — Arquitectura TO-BE

### 3.1 Relación ERP ↔ Red

```mermaid
flowchart LR
  subgraph ERP["Wapsell ERP (existente)"]
    CAT[Catálogo] --- ORD[Pedidos]
    ORD --- SAL[Ventas]
    SAL --- PAY[Pagos]
    TEAM[Equipo / Legajo]
    MSG[Mensajería]
    REV[Valoraciones]
  end
  subgraph CORE["Núcleo compartido"]
    ID[Identidad User + Perfiles N1]
    AUTHZ[Autorización]
    OUT[Outbox de eventos]
  end
  subgraph RED["Wapsell Red (nuevo)"]
    CR[N2 Creadores] --> COL[N3 Colaboraciones]
    COL --> ATR[N4 Atribución]
    ATR --> SET[N5 Liquidaciones]
    SOC[N6 Social]
    REP[N7 Reputación]
    JOB[N8 Trabajo]
    BOO[N10 Impulsa]
  end
  ORD -- OrderPaid --> OUT
  SAL -- SaleCompleted --> OUT
  OUT --> ATR
  ATR -- AttributionRecorded --> SET
  REV --> REP
  COL --> REP
  JOB -- ApplicationAccepted --> TEAM
  SAL --> SCOM[N9 Comisiones vendedores]
  ID --> CR & SOC & JOB
  MSG --- COL & JOB
```

### 3.2 Reglas de arquitectura aplicadas

| Regla del encargo | Cómo se cumple |
|---|---|
| Monolito modular | Cada módulo nuevo es un `@Module` NestJS con su carpeta; sin microservicios |
| Prisma + PostgreSQL | Sí; tablas nuevas con RLS y claves compuestas `(businessId, id)` cuando son de un negocio |
| Aislamiento multi-tenant | Los datos de la Red tienen **dos tipos de dueño**: la persona (`userId`) o el negocio (`businessId`). Nueva política RLS por persona (D-RED-05) |
| No duplicar identidad | Todo perfil apunta a `User.id`; no hay tabla «Persona» nueva |
| Perfil social ≠ relación laboral | N1 es público; la relación laboral sigue en `Membership`/`Legajo` (privados del negocio) |
| Reputación comercial ≠ profesional | N7 guarda dos agregados distintos, con fuentes distintas |
| Remuneración de creadores ≠ comisiones laborales | N5 (terceros) y N9 (empleados) son módulos y tablas separados |
| Una venta, una atribución | Índice único `(businessId, origen, origenId)` en N4 |
| Integración con pedidos/ventas/pagos | Solo por eventos (outbox) y lectura; la Red **nunca** escribe en `Venta` ni `Pago` |
| Contratos claros | Cada SSD define API + eventos versionados |
| Compatibilidad | Todo es aditivo; las pantallas actuales no cambian salvo la entrada del código de creador |

### 3.3 Fundación técnica nueva (Etapa 0)

- **Outbox transaccional** (`ProcessOutbox`, alineado con la especificación D2 de Process Platform): el módulo que vende escribe el evento en la misma transacción; un despachador lo entrega a los suscriptores dentro del monolito. Sin Kafka por ahora.
- **Contrato de eventos v1**: `event_id`, `tenant_id`, `entity_type`, `entity_id`, `occurred_at`, `actor_id`, `correlation_id`, `version`, `payload`.
- **Almacenamiento de medios externo** (objeto + CDN) antes de aceptar video (D-RED-07).

---

## ENTREGABLE 4 — Dependencias y secuencia

### 4.1 Grafo

```mermaid
flowchart TD
  E0[Etapa 0: Identidad consolidada + Perfiles N1 + Outbox + contrato de eventos]
  E0 --> N2[N2 Creadores]
  E0 --> N4[N4 Atribución]
  E0 --> N6[N6 Social]
  E0 --> N8[N8 Trabajo]
  E0 --> N9[N9 Comisiones vendedores]
  N2 --> N3[N3 Colaboraciones]
  N4 --> N3
  N3 --> N5[N5 Liquidaciones]
  N4 --> N5
  N6 --> N7[N7 Reputación]
  N3 --> N7
  N8 --> N7
  N4 --> N10[N10 Impulsa]
  N6 --> N10
  N7 --> N10
  N5 --> N10
```

### 4.2 Análisis de la secuencia propuesta

| Hipótesis del encargo | Conclusión | Motivo |
|---|---|---|
| Etapa 0 primero | **Se mantiene** | Todo depende de la persona pública y de los eventos |
| Creadores (1) antes que Atribución (2) | **Se cambia: van juntas** | Una campaña sin medición no tiene cómo acordar ni pagar resultados; N3 depende de N4 |
| Comunidad (3) después de economía | **Se mantiene, con reparo** | Creadores pueden traer su audiencia externa (Instagram/TikTok) vía links y cupones; el feed propio no es requisito. Pero D-RED-01 debe cerrarse |
| Trabajo (4) | **Se adelanta en paralelo** | Solo depende de Etapa 0 y del alta de personal existente; no toca dinero |
| Impulsa (5) | **Se mantiene al final** | Necesita rankings (N7), atribución (N4), audiencia (N6) y premios (N5) |
| Inteligencia (6) | **Se reparte** | PI se extiende en cada etapa; ML/IA quedan postergados |
| Comisiones de vendedores | **Se adelanta (ERP)** | Valor inmediato para comercios actuales; independiente de la Red |

### 4.3 Paralelismo

| En paralelo | Requiere terminado antes |
|---|---|
| N2 Creadores ‖ N4 Atribución ‖ N8 Trabajo ‖ N9 Comisiones vendedores | Etapa 0 |
| N6 Social | Etapa 0 + D-RED-01 + D-RED-07 (medios) |
| N3 Colaboraciones | N2 y N4 |
| N5 Liquidaciones | N3, N4 y D-RED-02 (dinero) |
| N7 Reputación | Al menos dos fuentes: valoraciones (existe) + N3 o N8 |
| N10 Impulsa | N4, N5, N6, N7 |

---

## ENTREGABLE 5 — Roadmap

| Etapa | Contenido | Complejidad | Valor de negocio | Efecto de red | Cambios de BD |
|---|---|---|---|---|---|
| **0 — Fundación** | Consolidar `Comprador`→`User`; N1 Perfiles; outbox + eventos v1; capacidades personales | Alta | Bajo directo, habilitante | Crea el nodo «persona» único | Sí (perfil, outbox, capacidades) |
| **1 — Creadores y medición** | N2 Creadores, N4 Atribución (links + cupones), N3 Colaboraciones (sin pago en plataforma) | Alta | Alto: el comercio mide qué vende cada creador | **Lado doble**: creadores atraen compradores a comercios y comercios atraen creadores |
| **1b — ERP (paralelo)** | N9 Comisiones de vendedores; N8 Trabajo MVP (vacantes + postulaciones) | Media | Alto para comercios actuales | Trabajo suma candidatos como nodos |
| **2 — Economía** | N5 Liquidaciones (según D-RED-02), métricas de campaña, PI de colaboraciones | Alta + legal | Alto | Cierra el ciclo creador→venta→pago, retiene creadores |
| **3 — Comunidad** | N6 Social (perfil público, seguir, publicaciones con foto, feed, comentarios, fueguitos), moderación | Alta | Medio-alto | **Efecto de red directo**: contenido atrae usuarios sin comprar |
| **4 — Reputación** | N7 comercial + profesional | Media | Medio | Confianza entre desconocidos, baja fricción de contratar |
| **5 — Impulsa** | N10 sponsors, desafíos, rankings, premios | Alta + legal | Medio | Activa a la red existente; no la crea |
| **6 — Inteligencia** | PI ampliado, recomendaciones con reglas → luego ML | Variable | Crece con datos | Mejora el emparejamiento |

---

## ENTREGABLE 6 — Plan SSD

Se usa el esqueleto `ssd-modulo` (40 secciones, frontend vista por vista, PI, Mermaid y BPMN) más las 30 secciones pedidas en el encargo (están contenidas en las 40). Los SSD nuevos van en `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/` con prefijo propio.

| Orden | SSD | Tipo | Prefijo | Aprobación requerida antes de | Decisiones que bloquea |
|---|---|---|---|---|---|
| 1 | SSD-RED-000 Arquitectura de la Red y contrato de eventos | Nuevo (transversal) | RED | Todo lo demás | D-RED-01, 04, 05 |
| 2 | SSD-IAM-002 Identidad consolidada (`Comprador`→`User`) | Adenda de SPEC-IAM-001 | IAM | N1 | D-RED-03 |
| 3 | SSD-PRF-001 Perfiles de la Red | Nuevo | PRF | N2, N6, N8 | D-RED-04 |
| 4 | SSD-ATR-001 Atribución | Nuevo | ATR | N3, N5, N10 | D-RED-06 |
| 5 | SSD-ORD/SAL adenda: atribución en pedidos y ventas | Adenda SPEC-ORD-001 y SSD-SAL-001 | ORD/SAL | Programar N4 | — |
| 6 | SSD-CRE-001 Creadores | Nuevo | CRE | N3 | D-RED-08 |
| 7 | SSD-COL-001 Colaboraciones | Nuevo | COL | N5 | D-RED-02 (parcial) |
| 8 | SSD-SCM-001 Comisiones de vendedores | Nuevo (ERP) | SCM | — (paralelo) | D-RED-10 |
| 9 | SSD-JOB-001 Trabajo | Nuevo | JOB | — (paralelo) | D-RED-09 |
| 10 | SSD-STL-001 Liquidaciones de la Red | Nuevo | STL | N10 | **D-RED-02** |
| 11 | SSD-SOC-001 Social | Nuevo | SOC | N7, N10 | D-RED-01, 07, 11 |
| 12 | SSD-EXP adenda: descubrimiento en Explorer | Adenda | EXP | Pantallas de búsqueda | — |
| 13 | SSD-REP-001 Reputación | Nuevo | REP | N10 | D-RED-12 |
| 14 | SSD-BST-001 Impulsa | Nuevo | BST | — | D-RED-13 |
| 15 | SSD-PI adenda: event logs de la Red | Adenda SPEC-PI-001 | PI | — | — |
| 16 | SSD-OFF/LOY adenda: cupones de creador y premios | Adenda | OFF | N4/N10 | — |

**Regla de trabajo:** un SSD por PR de documentación; el siguiente de la misma cadena no se empieza a programar hasta que el anterior esté aprobado. Los de distinta cadena (Trabajo, Comisiones) avanzan en paralelo.

---

## ENTREGABLE 7 — Plan de desarrollo (épicas por módulo)

Cada módulo sigue la misma definición de listo/terminado:

- **Listo para programar (DoR)**: SSD aprobado por el Owner; decisiones bloqueantes cerradas; migración revisada; contratos API y eventos firmados; pantallas aprobadas.
- **Terminado (DoD)**: migración aplicada sin drift; RLS y claves compuestas con test; permisos con chequeo explícito en `shadow` y `enforce`; integración en DB tipo CI en ambos modos; vitest del panel; event log PI; auditoría; observabilidad (métricas de la ruta); manual actualizado; CI verde; deploy y verificación de solo lectura.

### Etapa 0 — Fundación

| Épica | Historias de usuario (resumen) | Tareas técnicas | Criterio de aceptación |
|---|---|---|---|
| E0.1 Identidad única | Como comprador, uso la misma cuenta para comprar, seguir y trabajar | Migración `Comprador.userId` obligatorio + backfill; login unificado | Ninguna persona con dos `User`; compras previas intactas |
| E0.2 Perfil de la Red | Como persona, tengo un perfil público con @alias, foto, bio y elijo qué se ve | `NetworkProfile(userId PK, alias único, visibilidad)` + API | Alias único; perfil privado no aparece en búsquedas |
| E0.3 Capacidades personales | Como persona, activo «creador» o «busco trabajo» | `UserCapability(userId, tipo, estado)` + guard | Sin capacidad no se accede a pantallas de creador |
| E0.4 Outbox | Como sistema, emito `OrderPaid`/`SaleCompleted`/`SaleVoided` sin perderlos | Tabla outbox + despachador + idempotencia | Un evento por hecho, reintento seguro |

### Etapa 1 — Creadores y medición

| Épica | Historias | Tareas técnicas | Aceptación |
|---|---|---|---|
| E1.1 Perfil de creador (N2) | Como creador publico redes, nicho, zona y servicios con tarifa | `Creator`, `CreatorService`, `CreatorPortfolioItem` | Servicios con precio en ARS; portfolio con links externos |
| E1.2 Descubrimiento (N2+Explorer) | Como comercio busco creadores por rubro y zona | Índice y filtros en `explorer` | Solo creadores con perfil público |
| E1.3 Links y cupones (N4) | Como creador tengo un link y un código por comercio | `AttributionCode` por `(businessId, creadorId)`; captura en tienda y mostrador | Código válido solo en su negocio |
| E1.4 Atribución (N4) | Como comercio veo qué ventas trajo cada creador | Suscriptor de `OrderPaid`/`SaleCompleted` → `AttributionRecord` único | Una venta = máximo una atribución; anulación la revierte |
| E1.5 Campañas (N3) | Como comercio propongo una campaña; el creador acepta; se acuerdan entregables | `Campaign`, `CampaignAgreement`, `Deliverable` con máquina de estados | Estados auditados; chat asociado |
| E1.6 Métricas (N3+N4) | Como comercio veo ventas, monto y conversión por campaña | Vista de lectura | Totales = suma de atribuciones |

### Etapa 1b — ERP en paralelo

| Épica | Historias | Aceptación |
|---|---|---|
| E1b.1 Comisiones de vendedores (N9) | Como dueño defino % por vendedor o familia; veo comisión por período | Se calcula sobre ventas cerradas; anulaciones restan; separado de N5 |
| E1b.2 Vacantes (N8) | Como comercio publico una vacante | Vacante con rubro, zona, horario, estado |
| E1b.3 Postulaciones (N8) | Como candidato me postulo con mi perfil | Una postulación por vacante y persona |
| E1b.4 Contratación (N8→Equipo) | Como dueño acepto y la persona recibe una invitación al equipo | Reutiliza `Invitacion`/`Membership`; no crea otra identidad |

### Etapa 2 — Economía (bloqueada por D-RED-02)

| Épica | Historias | Aceptación |
|---|---|---|
| E2.1 Honorarios | Como creador veo lo que me corresponde por campaña | Cálculo determinista desde N3+N4 |
| E2.2 Liquidación | Como comercio liquido honorarios del período | Según D-RED-02: registro manual, o split de Mercado Pago |
| E2.3 Propinas | Como comprador dejo una propina a un creador | Solo si D-RED-02 lo habilita |

### Etapas 3–5 (resumen; se detallan en su SSD)

- **N6 Social**: seguir/dejar de seguir; publicar foto con productos etiquetados; feed cronológico de seguidos; comentar; fueguito (1 por persona y publicación); denunciar; moderación.
- **N7 Reputación**: puntaje comercial del negocio (desde `ValoracionPedido`), profesional del creador (campañas cumplidas) y del candidato (referencias); nunca un puntaje único mezclado.
- **N10 Impulsa**: sponsor crea un desafío con reglas y plazo; ranking por ventas atribuidas o métricas sociales; premio entregado y auditado.

---

## ENTREGABLE 8 — Recomendación: los tres primeros módulos

1. **Perfiles de la Red sobre la identidad consolidada (Etapa 0)**. Es el único requisito de todos los demás. Además resuelve una deuda real de hoy: la misma persona existe como `User`, `Comprador` y `Usuario`.
2. **Atribución (N4)**. Es el corazón económico. Sin ella, creadores, comisiones, rankings y sponsors no tienen datos fiables. Se apoya en lo que ya existe: pedidos, ventas, ofertas y pagos. Le da al comercio algo que hoy no tiene: saber qué canal le vende.
3. **Creadores (N2)**. Crea el segundo lado del mercado y aprovecha audiencias que ya existen fuera de Wapsell, sin esperar a construir un feed propio.

En paralelo y sin riesgo para la Red: **Comisiones de vendedores (N9)**, que suma valor inmediato a los comercios que ya usan el ERP.

---

## 9. Decisiones (APROBADAS 2026-12-17, opción recomendada en todas)

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-RED-01 | Comunidad fue rechazada el 2026-12-09 (App Cliente). ¿Se reabre para Wapsell Red? | A) Sí, como área separada de la App Cliente · B) Sí, dentro de la App Cliente · C) No, la Red sin feed propio | **A** |
| D-RED-02 | ¿Wapsell mueve dinero hacia creadores, propinas o premios? | A) No: solo registra lo que el comercio paga por fuera · B) Split de Mercado Pago (marketplace) · C) Wapsell custodia y paga (requiere habilitación) | **A** para empezar; B después de consulta legal/fiscal |
| D-RED-03 | ¿Consolidar `Comprador` en `User`? | A) Sí, `Comprador.userId` obligatorio · B) Perfil sobre `Comprador` · C) Mantener ambos | **A** |
| D-RED-04 | Privacidad por defecto del perfil | A) Privado hasta que la persona lo publique · B) Público · C) Público solo para creadores | **A** (Ley 25.326) |
| D-RED-05 | Aislamiento de datos de persona (no de negocio) | A) RLS por `userId` · B) Solo chequeos en servicio · C) Esquema aparte | **A** |
| D-RED-06 | Modelo de atribución | A) Último código/link, ventana 7 días · B) Primer contacto · C) Repartido | **A** |
| D-RED-07 | Medios (video) | A) Solo fotos hasta tener almacenamiento externo · B) Video desde el inicio · C) Solo links a otras redes | **A** |
| D-RED-08 | Edad mínima para creadores y candidatos | A) 18 años · B) 16 con permiso · C) Sin límite | **A** |
| D-RED-09 | ¿Una contratación crea la relación laboral? | A) Solo invita al equipo (Membership); lo laboral sigue fuera · B) Registra empleo formal · C) Integración con ARCA | **A** |
| D-RED-10 | Base de comisión de vendedores | A) Venta cerrada neta de anulaciones · B) Cobrada · C) Margen | **A** |
| D-RED-11 | Moderación de contenido | A) Denuncia + revisión de plataforma · B) Automática · C) Ninguna | **A** |
| D-RED-12 | Reputación visible | A) Separada comercial/profesional, con cantidad de opiniones · B) Puntaje único · C) Oculta | **A** |
| D-RED-13 | Sorteos y premios de sponsors | A) Solo desafíos por mérito (sin azar) · B) Sorteos con autorización legal · C) Postergar | **A** |

---

## 10. Riesgos principales

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Servidor compartido sin CDN | Videos y feed saturan prod | D-RED-07 A; medir en la página Rendimiento |
| Dinero de terceros | Riesgo legal/fiscal | D-RED-02 A hasta tener dictamen |
| Contenido de usuarios | Responsabilidad sobre lo publicado | Moderación (D-RED-11), términos, denuncia |
| Identidad triple | Perfiles duplicados, fraude en atribución | E0.1 antes que todo |
| Atribución gameable (autocompras) | Pagos indebidos | Excluir compras del propio creador; PI de anomalías sobre procesos, nunca puntajes sobre personas |
| Alcance | La Red es varias plataformas en una | Etapas con salida a producción cada una; no empezar la siguiente sin la anterior en uso |

## 11. Limitaciones de este análisis

- Inventario hecho sobre schema, carpetas de módulos y rutas; no se leyó cada servicio en detalle. Puede haber capacidades parciales no detectadas (se marcan como «verificar» en cada SSD).
- No se consultó producción.
- Los SSD de cada módulo **no están escritos todavía**: este documento es el plan para escribirlos en orden.
