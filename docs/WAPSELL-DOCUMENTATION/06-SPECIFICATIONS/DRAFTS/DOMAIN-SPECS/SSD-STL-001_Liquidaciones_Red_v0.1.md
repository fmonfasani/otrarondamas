# SSD-STL-001 — Liquidaciones de la Red: lo que cada comercio le debe a cada creador

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-STL-001 |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-STL-01..08 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda como aprobada **D-RED-02 A**: Wapsell no mueve dinero de terceros, solo registra |
| Fecha | 2026-12-21 |
| Módulo | N5 `network-settlements` (nuevo) |
| Se usa en | **Ambos**: Panel (ítem Red, tab Liquidaciones) y PWA de la persona (modo creador, Mis cobros) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-COL-001, SSD-ATR-001 |
| Depende de | SSD-COL-001 (acuerdos y honorarios), SSD-ATR-001 (ventas atribuidas), SSD-BST-001 (premios, si D-STL-06 A), SSD-RED-000 |
| Bloquea | SSD-REP-001 (cumplimiento de pagos como señal, opcional) |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-STL-001-bpmn/`](SSD-STL-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, con las 40 secciones. **No hay código AS-IS**: ni este módulo ni sus dos fuentes (Colaboraciones y Atribución) están construidos. Todo es TO-BE. El backlog lo daba por bloqueado por D-RED-02; esa decisión ya está tomada (A), así que este SSD diseña la versión «solo registra» |
| 0.2 | 2026-12-28 | El Owner aprueba D-STL con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 B, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Lleva la **cuenta corriente entre un comercio y un creador**: cuánto se acordó pagar, cuánto salió por ventas atribuidas, qué marcó pagado el comercio y qué confirmó el creador que recibió.

Analogía: es la libreta de fiado al revés. El comercio anota lo que le debe al creador; cuando le paga por transferencia, lo tacha, y el creador firma al lado que lo recibió.

**Wapsell no cobra, no paga y no guarda plata de nadie** (D-RED-02 A). No hay transferencias, ni split de Mercado Pago, ni saldos a retirar. Propinas quedan fuera porque necesitarían mover dinero.

**No existe nada de este módulo hoy**, y tampoco sus fuentes: Colaboraciones (SSD-COL-001) y Atribución (SSD-ATR-001) están documentadas y sin construir. STL es el último eslabón de esa cadena.

## 3. Contexto del negocio

En la Red, el comercio acuerda con el creador un honorario fijo, un porcentaje de lo que venda, una mezcla o «a convenir» (`honorarioTipo` de SSD-COL-001). Sin STL, cada parte lleva su cuenta por WhatsApp y las diferencias terminan en discusiones.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-STL-01 | Cada parte ve el mismo número | Una sola liquidación por par y mes |
| O-STL-02 | Los porcentajes se calculan solos desde las ventas atribuidas | Base = monto neto atribuido de ATR |
| O-STL-03 | El pago queda registrado con doble confirmación | Comercio marca pagado; creador confirma |
| O-STL-04 | Wapsell nunca toca dinero | 0 integraciones de pago en el módulo |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Líneas de honorario fijo al cumplirse un acuerdo | Transferir dinero, retener, dividir cobros |
| Líneas por porcentaje sobre ventas atribuidas | Propinas de compradores (necesitan mover dinero) |
| Liquidación mensual por par comercio–creador | Facturación del creador (solo se anota el número, D-STL-05) |
| Marca «pagado» del comercio y «recibido» del creador | Arbitraje de la plataforma (D-STL-04) |
| Premios de Impulsa adeudados por un sponsor (D-STL-06) | Comisiones de vendedores (N9, empleados) |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Dueño o administrador | Revisa, ajusta a mano con motivo, marca pagado | `SETTLEMENTS_MANAGE` (PROPUESTO) |
| Encargado | Mira | `SETTLEMENTS_VIEW` (PROPUESTO) |
| Creador | Mira sus liquidaciones, confirma recibido o informa no recibido | Capacidad CREADOR |
| Sistema | Arma líneas desde eventos de COL, ATR y BST | — |

## 7. Contexto del dominio y DDD

Bounded context `network-settlements`. Agregado: **Liquidación** de un par comercio–creador para un mes, con sus **líneas**. Es una tabla compartida (tipo C): la lee el negocio por RLS y el creador por la política OR de D-COL-11 A.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  COL[Colaboraciones PROPUESTO] -- AgreementFulfilled --> STL[Liquidaciones PROPUESTO]
  ATR[Atribución PROPUESTO] -- AttributionRecorded y Reversed --> STL
  BST[Impulsa PROPUESTO] -- PrizeAwarded --> STL
  STL -- SettlementPaid y Confirmed --> REP[Reputación PROPUESTO]
  STL -. abre conversación .-> MSG[Mensajería EXISTENTE]
  STL x--x PAY[Pagos y Mercado Pago EXISTENTE]
  STL x--x SCM[Comisiones de vendedores]
```

| Relación | Patrón | Contrato |
|---|---|---|
| COL, ATR, BST → STL | Publicador / suscriptor (o lectores desde tablas, D-RED-17) | Eventos del catálogo de SSD-RED-000 |
| STL ↔ Pagos | **Sin relación** | D-RED-02 A |
| STL ↔ Comisiones de vendedores | Separados | Plan maestro §3.2 |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Colaboraciones | Acuerdo aceptado: honorario tipo, monto, porcentaje, ventana | PROPUESTO (SSD-COL-001) |
| Atribución | Ventas atribuidas y reversiones por código del creador, monto neto | PROPUESTO (SSD-ATR-001) |
| Impulsa | Premios asignados | PROPUESTO (SSD-BST-001) |
| Perfiles | Alias y capacidad CREADOR | EXISTENTE |
| Mensajería | Chat del acuerdo o del par | EXISTENTE (asociación `CREATOR`) |

## 10. Glosario

| Término | Significado |
|---|---|
| Liquidación | Cuenta de un par comercio–creador en un mes |
| Línea | Un concepto: honorario fijo, porcentaje del período, ajuste, premio |
| Pagado | El comercio dice que pagó por fuera, con fecha y referencia |
| Recibido | El creador confirma que le llegó |
| No recibido | El creador dice que no le llegó; queda en disputa |

## 11. Procesos AS-IS

No hay proceso. Verificado en `a4a2ebd`:

| Hecho | Evidencia |
|---|---|
| No existen tablas de acuerdos, atribuciones ni liquidaciones | `schema.prisma` no tiene `CollaborationAgreement`, `AttributionRecord` ni `Settlement*` |
| Los pagos que registra Wapsell son solo cobros del negocio | `model Pago` (venta, pedido o deuda del negocio) y D-PAY-16 |
| El chat comercio–creador sí existe | `messaging/creator-chat.service.ts`, asociación `CREATOR` |
| La capacidad CREADOR existe | `UserCapability` |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-STL-01 | Armar líneas | Cada acuerdo cumplido suma su fijo; cada atribución suma su porcentaje; cada reversión resta |
| P-STL-02 | Cerrar el mes | El primer día del mes la liquidación del mes anterior pasa a A_PAGAR |
| P-STL-03 | Pagar y confirmar | El comercio paga por fuera y marca pagado; el creador confirma recibido o informa no recibido |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-STL-01, 02 | Armar y cerrar la liquidación | `STL-armado-y-cierre.bpmn` |
| P-STL-03 | Pagar y confirmar | `STL-pago-y-confirmacion.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-STL-01 | Acuerdo fijo cumplido | Línea por el monto acordado en el mes del cumplimiento | Acuerdo «a convenir»: línea sin monto que el comercio completa |
| CU-STL-02 | Acuerdo por venta | Línea por el porcentaje del monto neto atribuido del mes | Reversión de un mes ya cerrado: línea negativa en el mes abierto |
| CU-STL-03 | Pagar | Comercio marca pagado con referencia | Monto pagado distinto: queda la diferencia como saldo |
| CU-STL-04 | Confirmar | Creador confirma; PAGADA_CONFIRMADA | No recibido: EN_DISPUTA y se abre el chat |
| CU-STL-05 | Ajuste manual | El comercio agrega una línea con motivo | El creador la ve antes de confirmar |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-STL-01 | Como comercio quiero saber cuánto le debo a cada creador | Total por par y mes, con detalle por línea |
| HU-STL-02 | Como creador quiero ver lo mismo que ve el comercio | Mismos números en las dos superficies |
| HU-STL-03 | Como creador quiero confirmar que me pagaron | Marca con fecha |
| HU-STL-04 | Como comercio quiero que Wapsell no me pida dinero | Ningún flujo de cobro |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-STL-001 | Wapsell no mueve dinero: ninguna acción crea `Pago`, cobro de Mercado Pago ni `MovimientoCaja` (D-RED-02 A) | PROPUESTO (decisión aprobada) |
| BR-STL-002 | Una liquidación por par comercio–creador y mes (D-STL-01) | PROPUESTO (D-STL-01 B, aprobada 2026-12-28) |
| BR-STL-003 | El honorario fijo entra en el mes en que el acuerdo se cumple (`AgreementFulfilled`) | PROPUESTO |
| BR-STL-004 | El porcentaje se aplica sobre el monto neto atribuido (ventas − reversiones) dentro de la ventana del acuerdo (D-STL-02) | PROPUESTO (D-STL-02 A, aprobada 2026-12-28) |
| BR-STL-005 | Un mes cerrado no cambia: las reversiones tardías entran como línea negativa en el mes abierto | PROPUESTO |
| BR-STL-006 | Cada línea es única por su origen (`event_id` o clave de origen) | PROPUESTO |
| BR-STL-007 | Un ajuste manual exige motivo de 10 a 300 caracteres y queda visible para el creador | PROPUESTO |
| BR-STL-008 | El creador ve fecha y monto por día; nunca datos del comprador (BR-ATR-013) | PROPUESTO |
| BR-STL-009 | Marcar pagado exige fecha y monto; la referencia es texto libre, sin datos bancarios | PROPUESTO |
| BR-STL-010 | Una liquidación EN_DISPUTA no se archiva hasta que el creador confirme o el comercio corrija | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Marcar pagado un mes abierto | 409 `LIQUIDACION_ABIERTA` |
| Confirmar sin que el comercio haya marcado pagado | 409 `SIN_PAGO_INFORMADO` |
| Referencia con un CBU o número de tarjeta | 400 (se rechaza por patrón) |
| Creador pide una liquidación ajena | 404 |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Settlement {
    businessId
    creatorUserId
    anio
    mes
    estado
    total
    pagadoMonto
  }
  class SettlementLine {
    tipo
    origen
    monto
    detalle
  }
  class SettlementPayment {
    fecha
    monto
    referencia
    confirmadoAt
  }
  Settlement "1" o-- "1..*" SettlementLine
  Settlement "1" o-- "0..*" SettlementPayment
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| `Settlement` | C | Política OR: negocio por `app.business_id` o creador por `app.user_id` (D-COL-11 A) | PROPUESTO |
| `SettlementLine` | C | Ídem | PROPUESTO |
| `SettlementPayment` | C | Ídem | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Settlement : "debe"
  User ||--o{ Settlement : "cobra"
  Settlement ||--o{ SettlementLine : "detalla"
  Settlement ||--o{ SettlementPayment : "registra"
  Settlement {
    string businessId
    string id PK
    string creatorUserId FK
    int anio
    int mes
    string estado
    decimal total
    decimal pagadoMonto
  }
  SettlementLine {
    string businessId
    string id PK
    string settlementId FK
    string tipo
    string origenClave UK
    string agreementId
    decimal monto
    string motivo
  }
  SettlementPayment {
    string businessId
    string id PK
    string settlementId FK
    date fecha
    decimal monto
    string referencia
    string comprobanteCreador
    datetime confirmadoAt
    string noRecibidoMotivo
  }
```

| Campo | Significado |
|---|---|
| `tipo` (línea) | FIJO, PORCENTAJE, REVERSION, AJUSTE, SALDO, PREMIO |
| `origenClave` | Único por negocio: `AGREEMENT:<id>`, `ATTR:<attributionId>`, `REV:<event_id>`, `PRIZE:<id>`, `ADJ:<uuid>`, `SALDO:<settlementId>` |
| `estado` | ABIERTA, A_PAGAR, SIN_PAGO, PAGADA_INFORMADA, PAGADA_CONFIRMADA, EN_DISPUTA |
| `comprobanteCreador` | Opcional en `SettlementPayment`, número de factura que el creador emitió (D-STL-05) |

## 21. Estados y transiciones

### 21.1 Liquidación (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> ABIERTA : primera línea del mes
  ABIERTA --> A_PAGAR : cierre del mes
  ABIERTA --> SIN_PAGO : cierre en cero o en contra, el saldo pasa al mes siguiente
  A_PAGAR --> PAGADA_INFORMADA : el comercio marca pagado
  PAGADA_INFORMADA --> PAGADA_CONFIRMADA : el creador confirma
  PAGADA_INFORMADA --> EN_DISPUTA : el creador informa no recibido
  EN_DISPUTA --> PAGADA_INFORMADA : el comercio corrige el pago
  EN_DISPUTA --> PAGADA_CONFIRMADA : el creador confirma
  PAGADA_CONFIRMADA --> [*]
  SIN_PAGO --> [*]
```

### 21.2 Línea (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> VIGENTE : se crea desde un evento o a mano
  VIGENTE --> COMPENSADA : una reversión la neutraliza
  VIGENTE --> ANULADA : el comercio quita un ajuste propio antes del cierre
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(shop, "Comercio", "Paga por fuera")
  Person(cre, "Creador", "Cobra por fuera")
  System(wapsell, "Wapsell", "Registra la cuenta")
  System_Ext(bank, "Banco o billetera", "Fuera de Wapsell")
  Rel(shop, wapsell, "Panel")
  Rel(cre, wapsell, "App")
  Rel(shop, bank, "Transfiere")
  Rel(bank, cre, "Acredita")
```

```mermaid
C4Container
  Person(shop, "Comercio")
  Person(cre, "Creador")
  Container(remix, "wapsell-remix", "Remix", "Panel y App")
  Container(api, "api", "NestJS", "network-settlements")
  Container(worker, "worker", "NestJS", "Suscriptor o lector")
  ContainerDb(pg, "PostgreSQL", "Política OR negocio o persona")
  Rel(shop, remix, "HTTPS")
  Rel(cre, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
  Rel(worker, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "network-settlements") {
    Component(bctrl, "SettlementsController", "NestJS", "Panel")
    Component(cctrl, "CreatorSettlementsController", "NestJS", "App del creador")
    Component(svc, "SettlementsService", "NestJS", "Estados y pagos")
    Component(build, "LineBuilder", "TS puro", "Fijo, porcentaje, reversión")
    Component(sub, "Suscriptor", "NestJS", "COL, ATR y BST")
  }
  Rel(bctrl, svc, "usa")
  Rel(cctrl, svc, "usa")
  Rel(sub, build, "calcula")
  Rel(sub, svc, "guarda líneas")
```

## 23. Arquitectura backend

```
apps/api/src/network-settlements/       (PROPUESTO)
  network-settlements.module.ts
  settlements.controller.ts             # /red/liquidaciones (panel)
  creator-settlements.controller.ts     # /red/creador/cobros (persona)
  settlements.service.ts
  line-builder.ts                       # funciones puras
  settlements.subscriber.ts             # idempotente por origenClave
  settlements-event-log.ts
```

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Descripción |
|---|---|---|
| `GET /red/liquidaciones?anio&mes&estado` | `SETTLEMENTS_VIEW` | Por creador. Sin `anio`: el año en curso y lo que quedó sin resolver de antes |
| `GET /red/liquidaciones/:id` | `SETTLEMENTS_VIEW` | Líneas y pagos |
| `POST /red/liquidaciones/:id/ajustes` | `SETTLEMENTS_MANAGE` | `{ monto, motivo }` |
| `POST /red/liquidaciones/:id/lineas/:lineId/anular` | `SETTLEMENTS_MANAGE` | Un ajuste propio, con el mes abierto |
| `POST /red/liquidaciones/:id/lineas/:lineId/monto` | `SETTLEMENTS_MANAGE` | `{ monto }` de un honorario a convenir |
| `POST /red/liquidaciones/:id/pagos` | `SETTLEMENTS_MANAGE` | `{ fecha, monto, referencia?, comprobanteCreador? }` |
| `GET /red/creador/cobros/:businessId/:id` | Persona dueña | Las mismas líneas y pagos |
| `GET /red/creador/cobros?anio` | Persona con CREADOR | Las propias, por comercio. Sin `anio`, igual que el panel |
| `POST /red/creador/cobros/:businessId/:id/{confirmar,no-recibido}` | Persona dueña | Verifica pertenencia (R-RED-008); `no-recibido` exige motivo |

Todo IMPLEMENTADO (§36).

## 25. Eventos de dominio e integración

Consume: `collaborations.AgreementFulfilled`, `collaborations.AgreementCancelled`, `attribution.AttributionRecorded`, `attribution.AttributionReversed`, `boost.PrizeAwarded` (D-STL-06).

Produce:

| Evento | Payload | Consumidores |
|---|---|---|
| `settlements.SettlementDue` | `settlementId, total` | Avisos, PI |
| `settlements.PaymentReported` | `settlementId, monto` | Avisos al creador, PI |
| `settlements.PaymentConfirmed` | `settlementId` | REP (opcional), PI |
| `settlements.PaymentDisputed` | `settlementId` | PI, chat |

## 26. Arquitectura frontend

| Superficie | Ubicación | Estado |
|---|---|---|
| Panel | Ítem **Red** (EXISTENTE), tab nueva **Liquidaciones** | IMPLEMENTADO |
| App del creador | Mi cuenta → Red → **Mis cobros** | IMPLEMENTADO |

Las dos pantallas muestran siempre la leyenda «Wapsell no cobra ni paga: lo arreglan entre ustedes», como el acuerdo de SSD-COL-001.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  R[Panel: ítem Red] --> V1[STL-V01 Liquidaciones]
  V1 --> V2[STL-V02 Detalle de liquidación]
  V2 --> M1[Modal registrar pago]
  V2 --> M2[Modal ajuste]
  A[App: Mi cuenta, Red] --> V3[STL-V03 Mis cobros]
  V3 --> V4[STL-V04 Detalle y confirmación]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[STL-V01 A pagar] --> B[STL-V02 Detalle]
  B --> C[Registrar pago]
  C --> D{¿El creador confirma?}
  D -- Sí --> E[Confirmada]
  D -- No --> F[En disputa, abrir chat]
```

### 27.3 User journey

```mermaid
journey
  title Comercio y creador cierran el mes
  section Comercio
    Ve lo que debe a cada creador: 5: Comercio
    Transfiere por fuera: 3: Comercio
    Registra el pago: 4: Comercio
  section Creador
    Recibe el aviso: 4: Creador
    Confirma que le llegó: 5: Creador
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[STL-V01 KPIs y tabla por creador] -->|Abrir| W2[STL-V02 Líneas y pagos]
  W2 -->|Registrar pago| W3[Modal fecha, monto, referencia]
  W2 -->|Ajuste| W4[Modal monto y motivo]
  W5[STL-V03 Por comercio] -->|Abrir| W6[STL-V04 Detalle]
  W6 -->|Confirmar| W7[Confirmada]
  W6 -->|No me llegó| W8[Motivo y chat]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Vacio : sin acuerdos ni atribuciones
  Cargando --> ConDatos
  Cargando --> Error
  ConDatos --> ConDisputa : alguna en disputa
  Error --> Cargando : reintentar
```

### STL-V01 — Liquidaciones (IMPLEMENTADO, Panel)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.liquidaciones` |
| Permiso | `SETTLEMENTS_VIEW` |
| KPIs | A pagar, pagado informado sin confirmar, en disputa, confirmado en el año |
| Tabla | Creador (alias), mes, total, pagado, estado |
| Estados | Vacío («Cuando tengas acuerdos con creadores, vas a ver acá lo que les debés»), con datos, con disputa, error |

### STL-V02 — Detalle de liquidación (IMPLEMENTADO, Panel)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.liquidaciones_.$id` |
| Contenido | Líneas (tipo, acuerdo, monto, motivo), pagos (fecha, monto, referencia, confirmado) |
| Acciones | Registrar pago, Ajuste, Abrir chat (`SETTLEMENTS_MANAGE`) |

### STL-V03 — Mis cobros (IMPLEMENTADO, App)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.cobros` |
| Contenido | Por comercio y mes: total, informado, estado |

### STL-V04 — Detalle y confirmación (IMPLEMENTADO, App)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.cobros_.$businessId.$id` |
| Contenido | Las mismas líneas que ve el comercio; ventas por día sin datos de compradores |
| Acciones | Confirmar recibido, No me llegó (motivo), Abrir chat |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
`settlements-event-log.ts` con los eventos de §25.

### 28.B Contrato canónico
Caso = liquidación; actividades = abierta, a pagar, pago informado, confirmada, disputada.

### 28.C Análisis
Días entre A_PAGAR y PAGADA_CONFIRMADA; tasa de disputas.

### 28.D Data Mining
Solo agregados por negocio y por mes; nunca un puntaje de «buen pagador» generado por PI.

### 28.E Process Mining
Variantes: pago directo frente a pago con disputa.

### 28.F Visualización
Bandera `--settlements-log` en `process-check.cli.ts`.

### 28.G Gobierno de datos
Sin datos bancarios ni de compradores en tablas ni eventos.

## 29. Seguridad y aislamiento multi-tenant

- Política OR por negocio o persona en las tres tablas (D-COL-11 A).
- El creador solo actúa sobre liquidaciones con su `creatorUserId`.
- La referencia de pago rechaza patrones de CBU, CVU y tarjeta.
- Test: otro negocio y otro creador no ven nada, en `shadow` y `enforce`.

## 30. Integridad transaccional y concurrencia

- `origenClave` único: eventos repetidos no duplican líneas.
- `@@unique([businessId, creatorUserId, anio, mes])` en `Settlement`.
- El cierre del mes corre una vez por día y es idempotente.

## 31. Auditoría y trazabilidad

- Negocio: `AuditLog` (`LIQUIDACION_AJUSTE`, `LIQUIDACION_PAGO_INFORMADO`).
- Creador: `PersonAuditLog` (`LIQUIDACION_CONFIRMADA`, `LIQUIDACION_NO_RECIBIDA`), D-PRF-07 A.
- Cada línea apunta a su origen.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Atraso del suscriptor | Alerta |
| Liquidaciones A_PAGAR con más de 30 días | Aviso al comercio |
| Disputas abiertas | Producto |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-STL-01 | Ninguna integración de pago | 0 llamadas a Mercado Pago u otros |
| NFR-STL-02 | Línea disponible tras la atribución | p95 < 5 minutos |
| NFR-STL-03 | Precisión | `Decimal(18,2)` |

## 34. Testing y estrategia QA

- Unitarios de `line-builder`: fijo, porcentaje, mixto, reversión tardía.
- Integración: acuerdo cumplido → línea; atribución → línea; reversión de mes cerrado → negativa en el abierto.
- Doble confirmación y disputa.
- Aislamiento por negocio y por persona.
- Prueba estática: el módulo no importa `payments/` ni `cash-register/`.

## 35. Criterios UAT

- [ ] Un acuerdo fijo de $20.000 cumplido en marzo aparece en la liquidación de marzo.
- [ ] Un acuerdo del 10 % con $100.000 netos atribuidos en el mes suma $10.000.
- [ ] El creador ve exactamente las mismas líneas que el comercio.
- [ ] Ninguna pantalla pide datos de pago ni cobra nada.

## 36. Migración y compatibilidad

- Migración aditiva: 3 tablas con política OR y permisos `SETTLEMENTS_*`.
- Orden: después de COL y ATR.
- Rollback: apagar el suscriptor y borrar tablas.

**Estado (2027-01-02): tablas** (`20270126010000_liquidaciones`) **y API** (`apps/api/src/network-settlements/`, migración `20270127010000_liquidaciones_saldo_y_permisos`) y las cuatro pantallas (§27) implementadas. Precisiones al programarlo, a confirmar por el Owner al revisar el PR:

- La columna se llama `creadorUserId`, como en Atribución y Colaboraciones. La clave de cada tabla es `id`, con único `(businessId, id)` para las FKs compuestas.
- **El creador solo lee** sus liquidaciones, líneas y pagos. Su «me llegó» o «no me llegó» lo escribe el servicio dentro del negocio, después de verificar que es suya: así nadie puede cambiar un monto desde el lado del creador.
- **Nadie borra** liquidaciones, líneas ni pagos desde la aplicación (`grants.sql`). Lo que estuvo mal se anula o se compensa con otra línea.
- Cada línea lleva `fecha`, para mostrarle al creador las ventas por día (D-STL-07 A), y `estado` (§21.2).
- El monto solo puede faltar en un honorario fijo «a convenir», hasta que el comercio lo complete.
- El pago guarda también cuándo informó el creador que no le llegó (`noRecibidoAt`), siempre con motivo.
- Que un mes cerrado no cambie (BR-STL-005) y que la referencia no lleve datos bancarios (BR-STL-009) se validan en el servicio, no en la base.

**Saldo de un mes a otro (Owner, 2027-01-02: «si, pasá el saldo al mes siguiente»).** Si un mes cierra en cero o en contra del creador, queda en `SIN_PAGO` y el saldo en contra entra al mes siguiente como una línea `SALDO` («Saldo de abril de 2026»), que ven los dos. Así sigue hasta compensarse.

Precisiones de la API, a confirmar por el Owner al revisar el PR:

- **Lo pagado de más o de menos** pasa al mes abierto con la misma línea `SALDO`, cuando el creador confirma (CU-STL-03).
- **Un pago puede informarse en partes** mientras no cubra el total. Un pago que no llegó no cuenta: el comercio informa otro, o el creador confirma si al final le llegó.
- **Un honorario «a convenir»** se completa una sola vez con `POST /red/liquidaciones/:id/lineas/:lineId/monto`, también si el mes ya cerró. Hasta entonces no se puede informar el pago (`FALTA_MONTO`). Después se corrige con un ajuste.
- **Un ajuste sobre un mes cerrado** entra en el mes abierto, y la API responde esa cuenta. Se puede anular mientras el mes esté abierto (`.../lineas/:lineId/anular`); queda a la vista como anulado.
- **El mes cierra una hora después de terminar** (hora argentina), para que entren sus últimas ventas. Lo que aparezca después va al mes abierto (BR-STL-005).
- **El porcentaje** usa los mismos días que mide la campaña: los del acuerdo, o hasta el día en que se canceló o se marcó incumplido. Cada venta se redondea al centavo, y devolverla entera resta exactamente lo que había sumado.
- **Las ventas y las devoluciones van sumadas por día** en las dos superficies, con la cantidad y sin identificar ninguna (D-STL-07 A, HU-STL-02).
- **Sin outbox** (D-RED-17 A): el armado corre cada minuto y busca lo que todavía no tiene línea, así que repetirlo no cambia nada.
- **Datos bancarios:** se rechaza cualquier texto con 13 dígitos seguidos o más, aunque tenga espacios o guiones.
- **Auditoría:** las acciones del creador van a `AuditLog` del comercio sin usuario, como en Colaboraciones (`PersonAuditLog` no existe).

Precisiones de las pantallas, a confirmar por el Owner al revisar el PR:

- **Al entrar se ve el año en curso y lo pendiente de antes** («2027 y pendientes»). Así, en enero, lo que se debe de diciembre sigue a la vista de los dos. Los años anteriores se eligen aparte.
- **Una cuenta con un honorario a convenir** dice «Falta el honorario», no «A pagar», hasta que el comercio lo cargue.
- **Abrir chat** usa el del acuerdo más reciente de la cuenta. Una cuenta que solo tiene un ajuste o un saldo no muestra el botón. En el panel pide el permiso de ese chat (`CAMPAIGNS_MANAGE`).
- **«Mi perfil en la Red»** muestra a los creadores cuántos pagos les falta confirmar.

**Avisos y Process Intelligence** (`settlement-notice.service.ts`, `settlements-event-log.ts`) implementados, sin migraciones. Precisiones, a confirmar por el Owner al revisar el PR:

- **Una cuenta para pagar** se le avisa al negocio una sola vez, de 9 a 21 (hora argentina), porque el mes cierra a la 1 de la mañana. Si hay varias, va un solo mensaje por todas. La primera vez incluye las que ya estaban para pagar.
- **Recordatorio:** uno solo, 30 días después de ese aviso, si sigue para pagar. Una cuenta en disputa no se recuerda.
- **Pago informado** le llega al creador; **confirmado** y **no recibido**, al negocio, en el momento.
- En el negocio reciben los avisos quienes pueden informar pagos (`SETTLEMENTS_MANAGE`). Van por notificación y por email, sin montos, referencias ni motivos.
- La marca de «ya avisado» es una entrada de auditoría (`LIQUIDACION_AVISO`, `LIQUIDACION_RECORDATORIO`).
- El registro de proceso sale de la auditoría, con un caso por cuenta y sin montos ni nombres. Se ve en la pantalla Flujos de la plataforma («Cuentas con creadores») y con `--settlements-log`.

**Queda afuera:** el premio de Impulsa (D-STL-06), que depende de SSD-BST-001, y los eventos de §25 como tales, que esperan el outbox (D-RED-17 A).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Parecer una billetera | Leyenda fija y ningún saldo «a retirar» |
| Datos bancarios en la referencia | Validación por patrón |
| Diferencias por reversiones tardías | BR-STL-005, visible como línea |
| Dependencia de dos módulos sin construir | Programar al final de la cadena |

### 37.2 Decisiones

Heredada y aprobada: **D-RED-02 A**.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-STL-01 | ¿Cuál es la unidad de la liquidación? | A) Por acuerdo, al cerrarse · B) Por par comercio–creador y mes, con líneas por acuerdo | **B — APROBADA 2026-12-28**: una sola cuenta por relación |
| D-STL-02 | ¿Base del porcentaje? | A) Monto neto atribuido del mes dentro de la ventana del acuerdo · B) Monto bruto sin reversiones | **A — APROBADA 2026-12-28** (coincide con el tablero de ATR) |
| D-STL-03 | ¿Quién confirma el pago? | A) El comercio informa y el creador confirma · B) Solo el comercio | **A — APROBADA 2026-12-28** |
| D-STL-04 | ¿Disputas? | A) El creador informa «no recibido» con motivo y se abre el chat; sin arbitraje · B) La plataforma media | **A — APROBADA 2026-12-28** (B implica asumir responsabilidad sobre dinero ajeno) |
| D-STL-05 | ¿Facturas del creador? | A) Campo opcional con el número de comprobante · B) Nada | **A — APROBADA 2026-12-28** |
| D-STL-06 | ¿Premios de Impulsa? | A) Se registran acá como línea PREMIO del sponsor al ganador · B) Impulsa lleva su propia cuenta | **A — APROBADA 2026-12-28**: un solo lugar para el dinero de terceros |
| D-STL-07 | ¿Qué detalle ve el creador de las ventas? | A) Monto por día · B) Cada venta con su número | **A — APROBADA 2026-12-28** (BR-ATR-013) |
| D-STL-08 | ¿Permisos? | A) `SETTLEMENTS_VIEW` (OWNER, ADMIN, ENCARGADO_LOCAL) y `SETTLEMENTS_MANAGE` (OWNER, ADMIN) · B) Reusar `CREATORS_MANAGE` | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-STL-01 | BR-STL-002, 006 | P-STL-01, 02 | STL-V01..V04 | Mismos números |
| O-STL-02 | BR-STL-003..005 | P-STL-01 | STL-V02 | `line-builder` |
| O-STL-03 | BR-STL-009, 010 | P-STL-03 | STL-V02, V04 | Doble confirmación |
| O-STL-04 | BR-STL-001 | — | — | Prueba estática de imports |

## 39. Diagramas de secuencia

### 39.1 Armar la liquidación

```mermaid
sequenceDiagram
  autonumber
  participant COL as Colaboraciones
  participant ATR as Atribución
  participant S as Suscriptor STL
  participant DB as Postgres
  COL->>S: AgreementFulfilled con honorario fijo
  S->>DB: línea FIJO en el mes del par
  ATR->>S: AttributionRecorded
  S->>DB: línea PORCENTAJE si hay acuerdo por venta vigente
  ATR->>S: AttributionReversed
  S->>DB: línea REVERSION en el mes abierto
```

### 39.2 Pagar y confirmar

```mermaid
sequenceDiagram
  autonumber
  actor C as Comercio
  participant API as network-settlements
  participant DB as Postgres
  actor K as Creador
  C->>API: POST pagos con fecha, monto y referencia
  API->>DB: SettlementPayment y estado PAGADA_INFORMADA
  API-->>K: aviso
  K->>API: POST confirmar
  API->>DB: PAGADA_CONFIRMADA y PersonAuditLog
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`STL-armado-y-cierre.bpmn`](SSD-STL-001-bpmn/STL-armado-y-cierre.bpmn) | Armar líneas y cerrar el mes | TO-BE |
| [`STL-pago-y-confirmacion.bpmn`](SSD-STL-001-bpmn/STL-pago-y-confirmacion.bpmn) | Pago informado y confirmación | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
