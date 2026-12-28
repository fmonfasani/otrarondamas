# SSD-SCM-001 — Comisiones de vendedores

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-SCM-001 |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-SCM-01..08 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda como aprobada D-RED-10 A (base: venta cerrada neta de anulaciones) |
| Fecha | 2026-12-21 |
| Módulo | N9 `seller-commissions` (nuevo, del ERP) |
| Se usa en | **Panel**: ítem Colaboradores (tabs propuestas Comisiones y Mis comisiones) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-ATR-001, SPEC-SAL-001 |
| Depende de | SPEC-SAL-001 (ventas y anulaciones), devoluciones, SPEC-CAT-001 (familias), SPEC-IAM-001 (equipo), SSD-RED-000 (eventos o lector desde tablas, D-RED-17) |
| Bloquea | Nada de la Red. Va en paralelo (Etapa 1b del plan maestro) |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-SCM-001-bpmn/`](SSD-SCM-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, directamente con las 40 secciones. **No hay código AS-IS del módulo**: todo lo que define es TO-BE, apoyado en ventas, anulaciones, devoluciones y familias que sí existen |
| 0.2 | 2026-12-28 | El Owner aprueba D-SCM con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Le permite al dueño **pagarle a cada vendedor un porcentaje de lo que vendió** y que el sistema haga la cuenta: cuánto vendió cada uno en el mes, cuánto se anuló o se devolvió, y cuánto le corresponde.

Analogía: es la libreta donde el encargado anotaba «Juan, 3 % de lo que vendió». La diferencia es que la libreta se llena sola con cada venta y se tacha sola cuando la venta se anula.

**No existe nada de este módulo hoy.** Lo que sí existe y se reutiliza: cada venta guarda quién la registró (`Venta.usuarioId`), las anulaciones guardan fecha y autor, las devoluciones guardan su monto, y cada producto pertenece a una familia.

Este módulo es del ERP y es **solo para el personal del negocio**. No se mezcla con lo que cobran los creadores de la Red (N5, SSD-STL-001), que son terceros. Wapsell **calcula y registra**: el pago lo hace el comercio por fuera (D-SCM-06).

Hay una trampa en el AS-IS que define el diseño: la venta que nace de un pedido entregado queda a nombre de **quien marcó «Entregado»**, que puede ser el repartidor o el encargado, no quien vendió (D-SCM-01).

## 3. Contexto del negocio

Muchos comercios minoristas pagan a sus vendedores un fijo más un porcentaje. Hoy lo calculan a mano, desde el listado de ventas filtrado por vendedor (EXISTENTE: `ListSalesDto.usuarioId`, `sales.service.ts:1041`). El plan maestro lo pone como valor inmediato para los comercios que ya usan el ERP (historia E1b.1).

## 4. Problema y objetivos

**Problema:** el cálculo manual es lento, se equivoca con las anulaciones y las devoluciones, y no deja registro de qué se le pagó a quién.

| ID | Objetivo | Medida |
|---|---|---|
| O-SCM-01 | El dueño define porcentajes por vendedor y por familia | Regla vigente por fecha |
| O-SCM-02 | La comisión se calcula sola sobre ventas cerradas netas de anulaciones | D-RED-10 A |
| O-SCM-03 | Cada vendedor ve solo lo suyo | Test de aislamiento por usuario |
| O-SCM-04 | Un período cerrado no cambia | Ajustes tardíos van al período siguiente |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Reglas de porcentaje por vendedor, con excepción por familia | Pagar sueldos o comisiones (lo hace el comercio) |
| Cálculo por venta, anulación y devolución | Liquidación de sueldos, recibos, cargas sociales |
| Períodos mensuales con cierre | Honorarios de creadores (N5) |
| Vista del dueño y vista propia del vendedor | Metas, premios por objetivo (futuro) |
| Marca «liquidado» con fecha y referencia | Movimiento de caja automático (D-SCM-06) |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso propuesto |
|---|---|---|
| Dueño o administrador | Define reglas, cierra períodos, marca liquidado | `COMMISSIONS_MANAGE` (OWNER, ADMIN) |
| Encargado | Ve las comisiones de todos | `COMMISSIONS_VIEW` (OWNER, ADMIN, ENCARGADO_LOCAL) |
| Vendedor o cajero | Ve solo las suyas | `COMMISSIONS_VIEW_OWN` (todos los roles que venden) |
| Sistema | Calcula a partir de ventas, anulaciones y devoluciones | — |

Los tres permisos son PROPUESTOS (D-SCM-08). Hoy existen `SALES_VIEW` y `REPORTS_VIEW` (`authorization/canonical-permissions.ts`), y los roles OWNER, ADMIN, ENCARGADO_LOCAL, VENDEDOR, CAJERO y REPARTIDOR, entre otros (`authorization/role-templates.ts`).

## 7. Contexto del dominio y DDD

Bounded context propio, `seller-commissions`, dentro del ERP. Es **conformista** respecto de Ventas: no cambia ventas, solo las lee. Su agregado principal es el **período de comisiones** de un negocio, que contiene los asientos de comisión de cada vendedor.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  SAL[Ventas EXISTENTE] -- venta cerrada o anulada --> SCM[Comisiones PROPUESTO]
  DEV[Devoluciones EXISTENTE] -- devolución procesada --> SCM
  CAT[Catálogo EXISTENTE] -. familia del producto .-> SCM
  IAM[Equipo EXISTENTE] -. vendedor activo .-> SCM
  SCM -. nunca escribe .-> SAL
  SCM --> PI[Process Intelligence]
  STL[Liquidaciones de la Red] x--x SCM
```

| Relación | Patrón | Contrato |
|---|---|---|
| Ventas → Comisiones | Publicador / suscriptor, o lector desde tablas mientras no haya outbox (D-RED-17) | `sales.SaleCompleted`, `sales.SaleVoided` |
| Devoluciones → Comisiones | Ídem | `returns.ReturnCompleted` |
| Catálogo → Comisiones | Puerto de lectura | Familia del producto en la línea |
| Liquidaciones de la Red ↔ Comisiones | Separados a propósito | Sin tablas compartidas (plan maestro §3.2) |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Ventas | `Venta` (usuarioId, estado, anuladaAt, pedidoId, costoEnvio), `VentaItem` (cantidad, precio, descuentos) | EXISTENTE |
| Devoluciones | `DevolucionCliente` (ventaId, estado PROCESADA, monto) y sus ítems | EXISTENTE |
| Catálogo | `Producto.familiaId` | EXISTENTE |
| Equipo | `Usuario` del negocio | EXISTENTE |
| Outbox | Eventos de venta | PROPUESTO (D-RED-14); lector desde tablas mientras tanto (D-RED-17) |

## 10. Glosario

| Término | Significado |
|---|---|
| Regla | Porcentaje vigente para un vendedor, opcionalmente para una familia |
| Base | Monto sobre el que se calcula (D-SCM-04) |
| Asiento | Una línea de cálculo: suma por venta, resta por anulación o devolución |
| Período | Mes calendario del negocio |
| Liquidado | El comercio marcó que ya pagó ese período, por fuera de Wapsell |

## 11. Procesos AS-IS

No hay proceso de comisiones en el sistema. Lo que existe y sirve de base (verificado en `a4a2ebd`):

| Hecho | Evidencia |
|---|---|
| Cada venta guarda quién la registró | `Venta.usuarioId` obligatorio (`schema.prisma`, `model Venta`) |
| La venta nacida de un pedido entregado queda a nombre de quien marca ENTREGADO | `orders.service.ts:451` llama a `createSaleFromDeliveredOrder(tx, companyId, order, userId)`; `sale-from-order.ts:30` usa ese `userId` |
| `Pedido.usuarioId` es el último que cambió el estado, no quien lo cargó; en la tienda online nace en `null` | `orders.service.ts:431`, `:565`, `:638`; `store.service.ts:481` |
| El listado de ventas filtra por vendedor | `ListSalesDto.usuarioId` (`sales/dto/list-sales.dto.ts:24`), `sales.service.ts:1041` |
| La venta se anula con fecha, autor y motivo | `Venta.anuladaAt`, `anuladaPorId`, `motivoAnulacion`; `EstadoVenta` = CONFIRMADA o ANULADA |
| El envío está separado del total | `Venta.costoEnvio` («100 % del repartidor») |
| Devoluciones con monto | `DevolucionCliente.montoTotal`, `montoReembolsable` y estado hasta `PROCESADA` |
| Cada producto tiene familia | `Producto.familiaId` obligatorio |
| Las palabras «comisión» que hay en el esquema son otra cosa | `Pago.comision` y `DevolucionCliente.montoComisiones` son la comisión del medio de pago, no del vendedor |

Hoy el dueño calcula a mano: filtra el listado por vendedor y suma.

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-SCM-01 | Definir reglas | El dueño asigna un porcentaje a cada vendedor y, si quiere, uno distinto por familia, con fecha desde |
| P-SCM-02 | Calcular | Cada venta cerrada genera asientos por línea; cada anulación o devolución genera asientos negativos |
| P-SCM-03 | Cerrar el período | El dueño revisa el mes y lo cierra; queda congelado |
| P-SCM-04 | Marcar liquidado | El dueño indica que pagó, con fecha y referencia |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-SCM-01 | Definir reglas | — (formulario) |
| P-SCM-02 | Calcular desde ventas, anulaciones y devoluciones | `SCM-calculo.bpmn` |
| P-SCM-03 y 04 | Cerrar y liquidar el período | `SCM-cierre-y-liquidacion.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-SCM-01 | Definir el porcentaje de un vendedor | 3 % desde el 1 de enero | Familia con 5 %: gana la regla por familia |
| CU-SCM-02 | Venta de mostrador | Suma el porcentaje sobre la base de cada línea | Vendedor sin regla: asiento en cero, visible como «sin regla» |
| CU-SCM-03 | Venta anulada en el mismo mes | Asiento negativo igual al positivo | Anulada después del cierre: el negativo va al mes abierto (BR-SCM-007) |
| CU-SCM-04 | Devolución parcial | Resta proporcional a lo devuelto | — |
| CU-SCM-05 | Venta nacida de un pedido | Sin comisión, si se aprueba D-SCM-01 A | Con B, se acredita a quien marcó ENTREGADO |
| CU-SCM-06 | Vendedor mira «Mis comisiones» | Ve su total del mes y el detalle | No ve a los demás |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-SCM-01 | Como dueño quiero fijar un porcentaje por vendedor | La regla tiene fecha desde y no se superpone |
| HU-SCM-02 | Como dueño quiero ver cuánto le debo a cada uno en el mes | Total = ventas − anulaciones − devoluciones, por vendedor |
| HU-SCM-03 | Como vendedor quiero ver lo mío | Solo mis asientos |
| HU-SCM-04 | Como dueño quiero que un mes cerrado no cambie | Cerrado = sin asientos nuevos |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-SCM-001 | La base es la venta cerrada, neta de anulaciones (D-RED-10 A) | PROPUESTO (decisión aprobada) |
| BR-SCM-002 | La base de una línea es `cantidad × precioUnitario − descuentoItem`, prorrateando el descuento general de la venta; no incluye `costoEnvio` (D-SCM-04) | PROPUESTO (D-SCM-04 A, aprobada 2026-12-28) |
| BR-SCM-003 | La regla por familia gana sobre la regla general del vendedor | PROPUESTO (D-SCM-02 A, aprobada 2026-12-28) |
| BR-SCM-004 | El porcentaje es de 0 a 100 con dos decimales; las reglas de un vendedor no se superponen en fechas | PROPUESTO |
| BR-SCM-005 | Se usa la regla vigente en la **fecha de la venta**, no la de hoy | PROPUESTO |
| BR-SCM-006 | Una venta genera sus asientos una sola vez (único por venta y línea) | PROPUESTO |
| BR-SCM-007 | Un período cerrado no recibe asientos: una anulación o devolución tardía genera su negativo en el período abierto | PROPUESTO |
| BR-SCM-008 | La devolución resta en proporción a lo devuelto de cada línea | PROPUESTO (D-SCM-03 A, aprobada 2026-12-28) |
| BR-SCM-009 | El vendedor solo ve sus propios asientos | PROPUESTO |
| BR-SCM-010 | Comisiones nunca escribe en `Venta`, `VentaItem`, `Pago` ni `MovimientoCaja` | PROPUESTO |
| BR-SCM-011 | Un vendedor dado de baja conserva sus asientos; no recibe nuevos | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Regla superpuesta en fechas | 409 `REGLA_SUPERPUESTA` |
| Porcentaje fuera de 0 a 100 | 400 |
| Cerrar un período con un período anterior abierto | 409 `PERIODO_ANTERIOR_ABIERTO` |
| Marcar liquidado un período abierto | 409 `PERIODO_ABIERTO` |
| Vendedor pide asientos de otro | 404 (no revela que existen) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class CommissionRule {
    usuarioId
    familiaId opcional
    porcentaje
    vigenteDesde
    vigenteHasta
  }
  class CommissionPeriod {
    anio
    mes
    estado
    liquidadoAt
  }
  class CommissionEntry {
    usuarioId
    ventaId
    ventaItemId
    tipo
    base
    porcentaje
    monto
  }
  CommissionPeriod "1" o-- "0..*" CommissionEntry
  CommissionRule ..> CommissionEntry : porcentaje aplicado
```

## 19. Modelo de datos conceptual y lógico

Todas las tablas son de tipo de dueño **N** (SSD-RED-000 R-RED-006): clave `(businessId, id)`, FKs compuestas con `Restrict` y RLS por `app.business_id`. Todo PROPUESTO.

| Tabla | Propósito |
|---|---|
| `CommissionRule` | Porcentaje por vendedor y familia opcional, con vigencia |
| `CommissionPeriod` | Mes del negocio, con estado y datos de liquidación |
| `CommissionEntry` | Asiento por línea de venta, anulación o devolución |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Usuario ||--o{ CommissionRule : "tiene"
  Familia ||--o{ CommissionRule : "excepción"
  CommissionPeriod ||--o{ CommissionEntry : "agrupa"
  Venta ||--o{ CommissionEntry : "origina"
  Usuario ||--o{ CommissionEntry : "cobra"
  CommissionRule {
    string businessId
    string id PK
    string usuarioId FK
    string familiaId FK
    decimal porcentaje
    date vigenteDesde
    date vigenteHasta
  }
  CommissionPeriod {
    string businessId
    string id PK
    int anio
    int mes
    string estado
    datetime cerradoAt
    datetime liquidadoAt
    string referenciaPago
  }
  CommissionEntry {
    string businessId
    string id PK
    string periodoId FK
    string usuarioId FK
    string ventaId FK
    string ventaItemId
    string tipo
    decimal base
    decimal porcentaje
    decimal monto
    string origenClave UK
  }
```

| Campo | Significado |
|---|---|
| `tipo` | VENTA, ANULACION o DEVOLUCION |
| `origenClave` | Único por negocio: `VENTA:<ventaItemId>`, `ANULACION:<ventaItemId>`, `DEVOLUCION:<devolucionItemId>`; garantiza idempotencia |
| `estado` (período) | ABIERTO, CERRADO, LIQUIDADO |
| `referenciaPago` | Texto libre del comercio (recibo, transferencia); sin datos bancarios |

## 21. Estados y transiciones

### 21.1 Período (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> ABIERTO : primer asiento del mes
  ABIERTO --> CERRADO : el dueño cierra
  CERRADO --> ABIERTO : el dueño reabre si no está liquidado
  CERRADO --> LIQUIDADO : el dueño marca pagado
  LIQUIDADO --> [*]
```

### 21.2 Regla (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> PROGRAMADA : vigenteDesde futura
  [*] --> VIGENTE : vigenteDesde hoy o antes
  PROGRAMADA --> VIGENTE : llega la fecha
  VIGENTE --> VENCIDA : vigenteHasta pasa
  VIGENTE --> VENCIDA : el dueño la cierra
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(owner, "Dueño", "Define reglas y cierra el mes")
  Person(seller, "Vendedor", "Ve sus comisiones")
  System(wapsell, "Wapsell", "ERP")
  Rel(owner, wapsell, "Panel")
  Rel(seller, wapsell, "Panel")
```

```mermaid
C4Container
  Person(owner, "Dueño")
  Container(remix, "wapsell-remix", "Remix", "Panel")
  Container(api, "api", "NestJS", "seller-commissions")
  Container(worker, "worker", "NestJS", "Lector o suscriptor")
  ContainerDb(pg, "PostgreSQL", "RLS por negocio")
  Rel(owner, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
  Rel(worker, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "seller-commissions") {
    Component(ctrl, "CommissionsController", "NestJS", "Reglas, períodos, asientos")
    Component(svc, "CommissionsService", "NestJS", "Reglas y cierre")
    Component(calc, "CommissionCalculator", "TS puro", "Base y porcentaje")
    Component(sub, "SalesSubscriber o lector", "NestJS", "Ventas, anulaciones, devoluciones")
  }
  Rel(ctrl, svc, "usa")
  Rel(sub, calc, "calcula")
  Rel(sub, svc, "guarda asientos")
```

## 23. Arquitectura backend

```
apps/api/src/seller-commissions/        (PROPUESTO)
  seller-commissions.module.ts
  commissions.controller.ts             # COMMISSIONS_* explícitos
  commissions.service.ts                # forCompany(businessId)
  commission-calculator.ts              # funciones puras + tests unitarios
  sales-commissions.reader.ts           # D-RED-17 A: marca de agua (createdAt, id) y anuladaAt
  commissions-event-log.ts              # PI
```

El lector lee `Venta`, `VentaItem` y `DevolucionCliente` del mismo negocio con `forCompany`, por lo que no necesita el cliente de sistema.

## 24. APIs, DTOs y contratos

| Método y ruta | Permiso | Descripción |
|---|---|---|
| `GET /comisiones/reglas` | `COMMISSIONS_VIEW` | Reglas vigentes y programadas |
| `POST /comisiones/reglas` | `COMMISSIONS_MANAGE` | `{ usuarioId, familiaId?, porcentaje, vigenteDesde }` |
| `POST /comisiones/reglas/:id/cerrar` | `COMMISSIONS_MANAGE` | Fija `vigenteHasta` |
| `GET /comisiones/periodos?anio` | `COMMISSIONS_VIEW` | Períodos con totales por vendedor |
| `GET /comisiones/periodos/:id/asientos?usuarioId&page` | `COMMISSIONS_VIEW` | Detalle |
| `POST /comisiones/periodos/:id/{cerrar,reabrir,liquidar}` | `COMMISSIONS_MANAGE` | `liquidar`: `{ fecha, referenciaPago? }` |
| `GET /comisiones/mias?anio&mes` | `COMMISSIONS_VIEW_OWN` | Solo el usuario de la sesión; nunca recibe `usuarioId` |

Todo PROPUESTO. Montos en `Decimal` con dos decimales, como el resto del ERP.

## 25. Eventos de dominio e integración

Consume (PROPUESTO, SSD-RED-000 §25): `sales.SaleCompleted`, `sales.SaleVoided`, `returns.ReturnCompleted`. Mientras no exista el outbox, lee las mismas tablas (D-RED-17 A).

Produce (PROPUESTO): `commissions.PeriodClosed { periodoId, anio, mes, total }`, `commissions.PeriodSettled { periodoId, fecha }`. Sin montos por persona en el payload: el detalle queda en las tablas.

## 26. Arquitectura frontend

Panel, ítem **Colaboradores** (EXISTENTE, `components/panel/AppShell.tsx`: tabs Equipo, Mi legajo, Roles y permisos). Se proponen dos tabs nuevas (D-SCM-07):

| Tab | Rol | Ruta propuesta |
|---|---|---|
| Comisiones | OWNER, ADMIN, ENCARGADO_LOCAL | `_business.panel.comisiones.tsx` |
| Mis comisiones | Todos los que venden | `_business.panel.mis-comisiones.tsx` |

Sigue el skill `panel-layout`: encabezado, tabs, KPIs, filtros, listado y detalle.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  C[Colaboradores] --> E[Equipo EXISTENTE]
  C --> L[Mi legajo EXISTENTE]
  C --> R[Roles EXISTENTE]
  C --> SCM1[SCM-V01 Comisiones]
  C --> SCM4[SCM-V04 Mis comisiones]
  SCM1 --> SCM2[SCM-V02 Reglas]
  SCM1 --> SCM3[SCM-V03 Detalle del vendedor]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[SCM-V01 Mes en curso] --> B{¿Hay vendedores sin regla?}
  B -- Sí --> C[SCM-V02 Reglas]
  B -- No --> D[Revisar totales]
  D --> E[Cerrar el mes]
  E --> F[Marcar liquidado]
```

### 27.3 User journey

```mermaid
journey
  title Dueño que paga comisiones
  section Configurar
    Define el 3 por ciento para cada vendedor: 3: Dueño
    Pone 5 por ciento a una familia: 4: Dueño
  section Fin de mes
    Revisa totales por vendedor: 5: Dueño
    Cierra el mes: 4: Dueño
    Paga por fuera y marca liquidado: 4: Dueño
  section Vendedor
    Mira cuánto lleva en el mes: 5: Vendedor
```

### 27.4 Wireflow

```mermaid
flowchart LR
  V1[SCM-V01 Comisiones: KPIs y tabla por vendedor] -->|Ver vendedor| V3[SCM-V03 Detalle]
  V1 -->|Reglas| V2[SCM-V02 Reglas]
  V2 -->|Nueva regla| M1[Modal regla]
  V1 -->|Cerrar mes| M2[Confirmación]
  M2 -->|Liquidar| M3[Modal fecha y referencia]
  V4[SCM-V04 Mis comisiones] -->|Ver detalle| V5[Lista de asientos propios]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinReglas : ninguna regla
  Cargando --> SinVentas : mes sin ventas
  Cargando --> ConDatos : hay asientos
  Cargando --> Error
  ConDatos --> Cerrado : mes cerrado
  Cerrado --> Liquidado : marcado pagado
  Error --> Cargando : reintentar
```

### SCM-V01 — Comisiones (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.comisiones` |
| Permiso | `COMMISSIONS_VIEW` |
| KPIs | Total del mes, vendedores con comisión, anulaciones y devoluciones restadas, vendedores sin regla |
| Filtros | Mes, vendedor |
| Tabla | Vendedor, ventas (base), restas, comisión, estado del mes |
| Acciones | Reglas, Cerrar mes, Reabrir, Liquidar (`COMMISSIONS_MANAGE`) |
| Estados | Sin reglas (llamado a SCM-V02), sin ventas, con datos, cerrado, liquidado |

### SCM-V02 — Reglas (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.comisiones_.reglas` |
| Contenido | Por vendedor: porcentaje general y excepciones por familia, con vigencia |
| Validaciones | BR-SCM-004 en el formulario y en el servidor |

### SCM-V03 — Detalle del vendedor (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.comisiones_.$usuarioId` |
| Tabla | Fecha, venta N.º (link a la venta), tipo, base, porcentaje, monto |

### SCM-V04 — Mis comisiones (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_business.panel.mis-comisiones` |
| Permiso | `COMMISSIONS_VIEW_OWN` |
| Contenido | Total del mes en curso, meses anteriores con estado, detalle propio |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
Asientos y transiciones de período, con `commissions-event-log.ts` (patrón EXISTENTE de `src/process-intelligence/`).

### 28.B Contrato canónico
Caso = período; actividades = asiento creado, período cerrado, reabierto, liquidado.

### 28.C Análisis
Tiempo entre fin de mes y cierre; períodos reabiertos.

### 28.D Data Mining
Solo agregados por negocio. **Nunca** un ranking de vendedores generado por PI (antecedente D-CASH-20): el panel muestra totales, no puntajes.

### 28.E Process Mining
Variantes: mes cerrado sin reaperturas frente a mes reabierto por anulaciones tardías.

### 28.F Visualización
Bandera `--commissions-log` en `process-check.cli.ts`.

### 28.G Gobierno de datos
Las comisiones de una persona son dato del negocio y sensible: solo `COMMISSIONS_VIEW` o el propio vendedor.

## 29. Seguridad y aislamiento multi-tenant

- RLS por `app.business_id` en las tres tablas.
- `GET /comisiones/mias` toma el usuario de la sesión, nunca de un parámetro.
- Test: un vendedor no ve los asientos de otro; otro negocio no ve nada; en `shadow` y `enforce`.

## 30. Integridad transaccional y concurrencia

- `origenClave` único: un reintento del lector no duplica asientos.
- Cerrar el período toma un bloqueo de fila sobre `CommissionPeriod` y rechaza asientos nuevos para ese período en la misma transacción.
- Un asiento tardío busca el período ABIERTO más antiguo y, si no hay, crea el del mes actual.

## 31. Auditoría y trazabilidad

`AuditLog` (EXISTENTE) con acciones `COMISION_REGLA_CREADA`, `COMISION_REGLA_CERRADA`, `COMISION_PERIODO_CERRADO`, `COMISION_PERIODO_REABIERTO`, `COMISION_PERIODO_LIQUIDADO`. Cada asiento apunta a su venta y línea.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Atraso del lector (venta más nueva sin asiento) | Alerta si supera 10 minutos |
| Asientos por minuto | Capacidad |
| Ventas sin regla en el mes | Aviso al dueño |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-SCM-01 | La venta no espera a Comisiones | 0 llamadas síncronas |
| NFR-SCM-02 | Asiento disponible después de la venta | p95 < 5 minutos |
| NFR-SCM-03 | Pantalla del mes | p95 < 500 ms con 10.000 asientos |
| NFR-SCM-04 | Precisión | `Decimal(18,2)`, redondeo bancario por asiento |

## 34. Testing y estrategia QA

- Unitarios de `commission-calculator`: base con descuentos, regla por familia, vigencia por fecha, prorrateo del descuento general, devolución parcial.
- Integración: venta → asiento; anulación → negativo; anulación tras cierre → negativo en el mes abierto; reintento → sin duplicado.
- Aislamiento por negocio y por vendedor.
- No regresión: las suites de ventas y devoluciones no cambian.

## 35. Criterios UAT

- [ ] Con 3 % para un vendedor y una venta de $10.000 sin envío, su comisión es $300.
- [ ] Si la venta se anula, la comisión del mes vuelve a $0.
- [ ] Un vendedor no ve las comisiones de otro.
- [ ] Un mes cerrado no cambia aunque se anule una venta suya.

## 36. Migración y compatibilidad

- Migración aditiva: tres tablas nuevas con RLS y permisos nuevos con su backfill a los roles (patrón EXISTENTE de `20261218060000_permisos_creadores`).
- Sin cambios en tablas de ventas.
- Arranque: el dueño elige desde qué mes calcular (D-SCM-05); no se recalcula historia salvo que lo pida.
- Rollback: apagar el lector y borrar las tablas nuevas.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Ventas online a nombre de quien entrega | D-SCM-01 |
| Discusiones por montos | Detalle por venta y regla aplicada visible |
| Mezclar con honorarios de creadores | Tablas separadas de N5 |
| Leer tablas en lugar de eventos | D-RED-17 A, con migración al outbox cuando exista |

### 37.2 Decisiones

Heredada y aprobada: **D-RED-10 A**, base = venta cerrada neta de anulaciones.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-SCM-01 | ¿Quién cobra la comisión de una venta nacida de un pedido? Hoy queda a nombre de quien marca ENTREGADO, y `Pedido.usuarioId` tampoco sirve: lo pisa cada cambio de estado | A) Los pedidos no generan comisión: los vendió la tienda, no una persona · B) Quien marca ENTREGADO, como queda hoy · C) Guardar quién aceptó el pedido (campo nuevo) y acreditarle a esa persona | **A — APROBADA 2026-12-28**: el repartidor no vendió, y C agrega un campo al pedido por un caso poco claro |
| D-SCM-02 | ¿Cómo se definen los porcentajes? | A) Por vendedor, con excepciones por familia · B) Solo por vendedor · C) Escalas por volumen mensual | **A — APROBADA 2026-12-28** (lo pide la historia E1b.1) |
| D-SCM-03 | ¿Las devoluciones restan? | A) Sí, en proporción, en el mes en que se procesan · B) No | **A — APROBADA 2026-12-28** |
| D-SCM-04 | ¿Qué monto es la base? | A) Línea neta de descuentos, con el descuento general prorrateado, sin envío · B) Total de la venta con envío · C) Margen | **A — APROBADA 2026-12-28** (D-RED-10 descarta el margen) |
| D-SCM-05 | ¿Desde cuándo se calcula al activar el módulo? | A) Desde el mes que elija el dueño, sin recalcular historia · B) Siempre desde el inicio | **A — APROBADA 2026-12-28** |
| D-SCM-06 | ¿Wapsell paga o registra? | A) Solo registra «liquidado» con fecha y referencia, sin tocar Caja · B) Genera un egreso de caja | **A — APROBADA 2026-12-28**: la caja es de efectivo del turno, y el pago suele ser por transferencia |
| D-SCM-07 | ¿Dónde viven las pantallas? | A) Tabs en Colaboradores · B) Tab en Reportes · C) Ítem nuevo | **A — APROBADA 2026-12-28** |
| D-SCM-08 | ¿Qué permisos? | A) `COMMISSIONS_VIEW_OWN`, `COMMISSIONS_VIEW`, `COMMISSIONS_MANAGE` · B) Reusar `REPORTS_VIEW` | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-SCM-01 | BR-SCM-003..005 | P-SCM-01 | SCM-V02 | Unit de reglas |
| O-SCM-02 | BR-SCM-001, 002, 006, 008 | P-SCM-02 | SCM-V01, V03 | Integración del lector |
| O-SCM-03 | BR-SCM-009 | — | SCM-V04 | Aislamiento por vendedor |
| O-SCM-04 | BR-SCM-007 | P-SCM-03 | SCM-V01 | Anulación tras cierre |

## 39. Diagramas de secuencia

### 39.1 Venta y anulación

```mermaid
sequenceDiagram
  autonumber
  participant S as Ventas
  participant DB as Postgres
  participant L as Lector de comisiones
  participant C as Calculadora
  S->>DB: venta CONFIRMADA
  L->>DB: lee ventas nuevas desde la marca de agua
  L->>C: líneas, familia y regla vigente
  C-->>L: asientos positivos
  L->>DB: guarda asientos con origenClave única
  S->>DB: venta ANULADA
  L->>DB: lee anulaciones nuevas
  L->>DB: asientos negativos en el período abierto
```

### 39.2 Cierre y liquidación

```mermaid
sequenceDiagram
  autonumber
  actor D as Dueño
  participant UI as Panel
  participant API as seller-commissions
  participant DB as Postgres
  D->>UI: Cerrar diciembre
  UI->>API: POST periodos cerrar
  API->>DB: bloquea el período y lo pasa a CERRADO
  API->>DB: AuditLog
  D->>UI: Liquidar con fecha y referencia
  UI->>API: POST periodos liquidar
  API->>DB: LIQUIDADO
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`SCM-calculo.bpmn`](SSD-SCM-001-bpmn/SCM-calculo.bpmn) | Cálculo desde ventas, anulaciones y devoluciones | TO-BE |
| [`SCM-cierre-y-liquidacion.bpmn`](SSD-SCM-001-bpmn/SCM-cierre-y-liquidacion.bpmn) | Cierre y liquidación del mes | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
