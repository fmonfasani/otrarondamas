# SSD-INV-001 — Inventario: stock por lote, reservas, ajustes, carga inicial, conteos y alertas

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-INV-001. El archivo conserva el nombre `SPEC-INV-001_Inventory_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.4 (D-INV-04 implementado) — sucede a 0.3 |
| Estado | **DRAFT**. Decisiones nuevas D-INV-01..09 **APROBADAS** por el Owner el 2026-12-21 con la opción A (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-002, ADR-003, ADR-004, ADR-005, ADR-013, ADR-DAT-009, OR-B4-012, OR-B4-015, OR-B4-041, OR-B4-046 (D8, regla 9), OR-B4-049 y D-09 del SDD de inventario (vender un lote vencido queda permitido y marcado) |
| Fecha | 2026-12-19 |
| Dominio | Inventory |
| Se usa en | **Panel**: Inventario, Carga inicial y Conteo; indirectamente en mostrador, pedidos, compras y devoluciones |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | CAT (producto), ORD (reservas), SAL, PROC, devoluciones, Auditoría |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-INV-001-bpmn/`](SSD-INV-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (lotes, movimientos con costo, salida por vencimiento, reservas calculadas desde pedidos, ajustes, carga inicial, conteo, alertas), 5 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-INV-01..09` |
| 0.3 | 2026-12-21 | El Owner aprueba D-INV-01..09 con la opción A («Catálogo, apruebo las A», 2026-12-21 05:06 UTC). §37.2 pasa a APROBADA y los elementos que esperaban esas decisiones pasan de PENDIENTE a PROPUESTO. Nada de esto está implementado todavía; el orden de desarrollo está en `00-GOVERNANCE/PROJECT-STATUS/03-ROADMAP-DESARROLLO.md` |
| 0.4 | 2027-01-01 | D-INV-04 implementado (PR aparte): `tipoMovimiento` pasa a enumerado `ENTRADA`/`SALIDA` y se agrega `causa` (enumerado `CausaMovimiento`: venta, compra, devolución, anulación, carga inicial, conteo, rotura, vencimiento, robo o pérdida, consumo interno, error de carga, otro). `motivo` queda como detalle en texto. La lista une la aprobada con los motivos que ya tenía el panel (decisión del Owner, 2027-01-01); «Entrega fallida» pasa a anulación. La migración convierte los textos actuales y se frena si hay un tipo que no sea Entrada o Salida; medir antes con `13-AUDIT/D-INV-04-MOVIMIENTOS-TEXTOS.sql` |
| 0.5 | 2027-01-02 | D-INV-01, primer módulo (roadmap 2.4): `InventoryService.returnToLots` es el comando que suma a un lote existente y escribe su movimiento de entrada; devoluciones lo usa y ya no escribe `Lote` ni `MovimientoStock`. `inventory/lot-writers.spec.ts` lista los módulos que todavía escriben (ventas, pedidos, compras) y sólo puede achicarse |
| 0.6 | 2027-01-02 | D-INV-01, segundo módulo: la anulación de una venta (D-SAL-02) devuelve el stock por `returnToLots`; ventas ya no escribe `Lote` ni `MovimientoStock`. Un movimiento de salida sin lote (datos viejos) sólo anota su entrada, como antes |
| 0.7 | 2027-01-02 | D-INV-01, tercer módulo: la cancelación de un pedido y la entrega fallida devuelven el stock neto de cada lote por `returnToLots`; pedidos ya no escribe `Lote` ni `MovimientoStock`. Falta compras (con D-PROC-19) |
| 0.8 | 2027-01-02 | D-INV-01 completo con D-PROC-19 A: la recepción de compra crea su lote por `receiveIntoNewLot` y la devolución al proveedor descuenta por `takeFromLots`. Ningún módulo fuera de Inventario escribe `Lote` ni `MovimientoStock`; `lot-writers.spec.ts` lo controla |
| 0.9 | 2027-01-02 | INV-V06 Actividad e INV-V07 Exportar stock (SSD-PINV-001 fase 3, D-PINV-04 B y D-PINV-05 B): `GET /inventario/stock/exportar` y su vista previa |

## 2. Resumen ejecutivo

Inventario responde tres preguntas: **cuánto hay**, **cuánto está libre para vender** y **por qué cambió**.

Analogía: es el depósito del almacén con su libreta. Cada caja que entra se anota con su fecha de vencimiento (lote), cada salida queda escrita con el motivo y el costo, y lo que ya se le prometió a un pedido se aparta para que nadie más lo venda.

Dónde está hoy (verificado en `26c3d9f`):
- **El stock vive en lotes** (`Lote.cantidad`); el stock de un producto es la suma de sus lotes. Todo cambio de un lote deja un `MovimientoStock` (`Entrada` o `Salida`) con motivo y costo unitario (ADR-DAT-009).
- **Salida automática única** (`deductStock`): consume primero el lote que vence antes (FEFO; sin fecha, el más viejo). Un lote vencido se puede vender, pero el movimiento queda marcado (D-09). Nunca deja stock negativo.
- **Reservas calculadas** desde los pedidos en estados `CONFIRMADO`, `EN_PREPARACION`, `LISTO`, `ASIGNADO` y `ENTREGA_FALLIDA` (OR-B4-049); no hay tabla de reservas. Disponible = stock − reservado.
- **Ajuste manual** sobre un lote, con motivo; **carga inicial** sin inventar una compra; **conteo físico** que muestra la diferencia y la ajusta.
- **Alertas**: stock disponible igual o menor al mínimo, y lotes que vencen en 7 días (configurable por variable de entorno).
- **Huecos:** compras, devoluciones, pedidos y anulaciones escriben lotes y movimientos por su cuenta, sin pasar por el servicio de inventario; los tipos y motivos de movimiento son texto libre; el ajuste manual solo acepta enteros aunque el producto se venda por kilo; las ubicaciones existen en la base pero no tienen API; la pantalla principal no usa `PageHeader`.

## 3. Contexto del negocio

En un comercio chico el stock se descuadra por ventas sin registrar, roturas y vencimientos. Wapsell apunta a que el stock del sistema se pueda corregir rápido (conteo) y a que lo prometido a un pedido online no se venda dos veces en el mostrador.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-INV-01 | Que ningún lote quede negativo | 0 lotes con cantidad < 0 (actualización condicionada y tests) |
| O-INV-02 | Que todo cambio de stock tenga su movimiento | 0 diferencias entre la suma de movimientos y el lote (`order-integrity.service.ts` lo revisa para pedidos) |
| O-INV-03 | Que lo reservado no se venda dos veces | Venta de mostrador rechazada cuando el disponible no alcanza |
| O-INV-04 | Que se vendan primero los lotes que vencen antes | Salidas en orden FEFO |
| O-INV-05 | Que el stock se pueda corregir sin inventar compras | Carga inicial y conteo con su costo |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- stock por producto y lote (`EXISTENTE`); por presentación (`EXISTENTE` indirecto: la presentación se convierte a unidades base); por ubicación (`EXISTENTE` en datos, sin API: D-INV-03);
- disponibilidad: físico, reservado y disponible (`EXISTENTE`); bloqueado (`no existe`, no se propone ahora);
- mínimos y vencimientos (`EXISTENTE`);
- conteos y diferencias (`EXISTENTE`);
- recepción (`EXISTENTE` en PROC), reserva y liberación (`EXISTENTE`, calculadas), despacho (`EXISTENTE` en ORD), devolución (`EXISTENTE` en devoluciones), ajuste (`EXISTENTE`);
- picking (`no existe`, D-FUL-02 en SSD-FUL-001); transferencia entre ubicaciones (`no existe`, D-INV-03); conciliación (`EXISTENTE` parcial: integridad de pedidos en PI).

**Excluye:**
- el producto, su precio y su stock mínimo como dato maestro (CAT; el mínimo se edita desde Inventario pero vive en `Producto`);
- la compra y la recepción (PROC), la devolución del cliente (devoluciones), el pedido (ORD).

## 6. Actores, roles y permisos

| Actor | Qué hace |
|---|---|
| OWNER, ADMIN, GESTOR_DE_STOCK | Ven stock, ajustan, cargan stock inicial, cuentan, editan el mínimo |
| VENDEDOR | Ve stock, lotes, movimientos y alertas |
| REPARTIDOR | Nada de inventario |
| Sistema | Descuenta en ventas y pedidos, suma en compras y devoluciones, calcula reservas |

| Permiso | Para qué | Quién (matriz AUTH-04) |
|---|---|---|
| `INVENTORY_VIEW` | Stock, lotes, movimientos, alertas | OWNER, ADMIN, VENDEDOR, GESTOR_DE_STOCK |
| `INVENTORY_ADJUST` | Ajustes, carga inicial y conteos | OWNER, ADMIN, GESTOR_DE_STOCK |
| `INVENTORY_MOVE` | «Registrar entradas y salidas de stock» (`role-catalog.ts:59`) | OWNER, ADMIN, GESTOR_DE_STOCK; **ningún endpoint lo usa** (D-INV-09) |
| `RETURNS_RECEIVE` | Recibir una devolución, que vuelve al stock | Según SSD de devoluciones (OR-B4-035) |
| `CATALOG_MANAGE` | Editar el stock mínimo (vive en `Producto`) | OWNER, ADMIN, GESTOR_DE_STOCK |

v0.1 dejaba abierto `STOCK_COUNT` («o cubrir conteos con INVENTORY_ADJUST; DECISION REQUIRED»). El AS-IS cubre los conteos con `INVENTORY_ADJUST`; este SSD lo toma como resuelto.

## 7. Contexto del dominio y DDD

Subdominio **de soporte central**. Lenguaje: stock, lote, vencimiento, movimiento, entrada, salida, motivo, reservado, disponible, ajuste, carga inicial, conteo, diferencia, mínimo, alerta.

v0.1 decía «Inventory es único owner de balances y movimientos; nunca modificar stock desde otros dominios directamente». En el AS-IS todas las escrituras son en la misma transacción que la operación que las causa, pero cuatro módulos escriben `Lote` y `MovimientoStock` sin pasar por `InventoryService` (§11, D-INV-01).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  INV["Inventario (INV)<br/>Lote, MovimientoStock, reservas calculadas"]
  CAT["Catálogo (CAT)<br/>Producto, Presentacion, stockMinimo"]
  ORD["Pedidos (ORD)"]
  SAL["Ventas (SAL)"]
  PROC["Compras (PROC)"]
  DEV["Devoluciones"]
  PI["Process Intelligence"]
  AUD["Auditoría"]
  CAT -->|"producto, unidad, vencimiento"| INV
  ORD -->|"estados que reservan"| INV
  ORD -->|"salida (deductStock) y reingreso"| INV
  SAL -->|"salida (deductStock) y anulación"| INV
  PROC -->|"recepción y devolución al proveedor"| INV
  DEV -->|"reingreso"| INV
  INV -->|"costo para el promedio"| CAT
  INV --> PI
  INV --> AUD
```

| Relación | Tipo | Estado |
|---|---|---|
| CAT → INV | Shared Kernel: `Producto` y `Presentacion`; `stockMinimo` y `controlaVencimiento` en `Producto` | EXISTENTE |
| SAL, ORD → INV | `InventoryService.deductStock` dentro de la transacción del llamador | EXISTENTE |
| ORD → INV (reservas) | `reservedByProduct` lee `PedidoItem` por estado | EXISTENTE |
| PROC, DEV, ORD, SAL → INV (entradas y reversas) | Por los comandos de `InventoryService` (`deductStock`, `returnToLots`, `receiveIntoNewLot`, `takeFromLots`) en la misma transacción | EXISTENTE (D-INV-01, 2027-01-02) |
| INV → PI | `order-integrity.service.ts` compara movimientos con pedidos | EXISTENTE |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| CAT | Producto, presentación, mínimo, costo para valuar | EXISTENTE |
| ORD | Estados que reservan; salida al despachar; reingreso al cancelar o fallar | EXISTENTE |
| SAL | Salida en la venta de mostrador; reingreso al anular | EXISTENTE |
| PROC | Lote nuevo en la recepción; salida en la devolución al proveedor | EXISTENTE |
| Devoluciones | Reingreso al recibir | EXISTENTE |
| Auditoría | `STOCK_AJUSTE`, `STOCK_CARGA_INICIAL`, `STOCK_CONTEO` | EXISTENTE |
| Base de datos | Trigger que pone la ubicación principal a un lote sin ubicación (migración `20261120010000`) | EXISTENTE |
| Process Platform D2 | Outbox | PROPUESTO (D-INV-07 A, aprobada 2026-12-21) |

## 10. Glosario

| Término | Significado |
|---|---|
| Lote | Una partida de un producto, con número y, si controla vencimiento, fecha |
| Stock | Suma de las cantidades de los lotes del producto |
| Reservado | Lo que tienen apartado los pedidos confirmados que todavía no salieron |
| Disponible | Stock − reservado (nunca menor que 0) |
| Movimiento | Registro de una entrada o salida de un lote, con motivo y costo |
| FEFO | Primero sale lo que vence primero; sin fecha, lo más viejo (FIFO) |
| Ajuste | Cambio manual de un lote con motivo |
| Carga inicial | El stock que el negocio ya tenía al empezar, sin compra |
| Conteo | Recuento físico; el sistema ajusta la diferencia |
| Mínimo | Por debajo, el producto aparece en alertas (`Producto.stockMinimo`) |
| Ubicación | Lugar del lote; hoy todos van a la principal |

## 11. Procesos AS-IS

**P-INV-01 Consultar stock.** `/panel/inventario` → `GET /inventario/stock` (búsqueda y filtros por categoría, con tope de 50 cuando se filtra): por producto, stock, reservado y disponible, calculados en memoria desde los lotes (`inventory.service.ts`). Lotes de un producto: `GET /inventario/productos/:id/lotes`. Movimientos: `GET /inventario/productos/:id/movimientos` (los últimos 100).

**P-INV-02 Salida automática.** `deductStock` (venta de mostrador, pedido que sale, conteo): dentro de la transacción del llamador; toma los lotes en orden de vencimiento ascendente (sin fecha al final) y por antigüedad; rechaza todo si no alcanza; una venta de mostrador no puede tocar lo reservado por otros pedidos; un lote vencido se vende, pero su movimiento queda con `loteVencidoAlMomento = true` y el llamador avisa (D-09). Motivo `Venta` con el id de la venta o del pedido.

**P-INV-03 Reservar y liberar.** No hay comando: un pedido reserva mientras está en `CONFIRMADO`, `EN_PREPARACION`, `LISTO`, `ASIGNADO` o `ENTREGA_FALLIDA` (`reservations.ts`). Al confirmar, el pedido mira el disponible que dejan los demás. Al pasar a `EN_CAMINO` o `ENTREGADO` sale por `deductStock` (lo suyo deja de estar reservado); al cancelar o fallar la entrega vuelve al stock (`orders.service.ts:760-850`).

**P-INV-04 Entradas de otros módulos.** Recepción de compra: crea un lote con su costo y un movimiento `Entrada` motivo `Compra`, y mueve el costo del producto (`purchases.service.ts:571`, `product-cost.ts`). Devolución al proveedor: descuenta del lote (`purchases.service.ts:959`). Devolución del cliente: reingreso (`devoluciones.service.ts:614`, motivo `Devolucion`). Anulación de venta: reingreso (`sales.service.ts:816`, `Anulación venta`). Todas en la transacción de su operación y con actualización condicionada donde descuentan.

**P-INV-05 Ajuste manual.** `/panel/inventario` (intent `adjust`) → `POST /inventario/ajustes { loteId, cantidad, motivo }` (`INVENTORY_ADJUST`). La cantidad es la variación (positiva suma, negativa resta), entera y distinta de 0; el motivo es texto libre obligatorio. Actualización condicionada (`cantidad >= −variación`): si otro cambio se adelantó, rechaza. Movimiento y auditoría `STOCK_AJUSTE` en la misma transacción.

**P-INV-06 Carga inicial.** `/panel/inventario/carga-inicial` → `GET /inventario/carga-inicial` y `POST` (hasta 300 filas): solo para productos activos sin otra operación de stock (venta, compra, ajuste o conteo); puede repetirse, por ejemplo una carga por fecha de vencimiento. Un producto que controla vencimiento exige la fecha; uno que no, la rechaza. Costo opcional. Transacción `SERIALIZABLE`. Motivo `Carga inicial`; auditoría `STOCK_CARGA_INICIAL` (OR-B4-046 D8).

**P-INV-07 Conteo físico.** `/panel/inventario/conteo` → `GET /inventario/conteo` (planilla de hasta 300 productos, lote por lote si controla vencimiento) y `POST /inventario/conteos` (hasta 500 filas). Cada fila contada fija el stock y la diferencia es un movimiento con costo y auditoría `STOCK_CONTEO`; sin diferencia no cambia nada. Con vencimiento se cuenta por lote (y se puede crear un lote encontrado con su fecha); sin vencimiento, lo que falta sale como una venta (FIFO) y lo que sobra entra al lote más nuevo. Si el stock de una fila cambió desde que se mostró la planilla, se rechaza el conteo entero. Transacción `SERIALIZABLE`.

**P-INV-08 Alertas.** `GET /inventario/alertas`: productos con disponible ≤ mínimo (de todo el catálogo, sin paginar) y lotes que vencen dentro de `INVENTARIO_ALERTA_VENCIMIENTO_DIAS` días (7 por defecto).

**P-INV-09 Editar el mínimo.** `/panel/inventario` (intent `minimum`) → `PATCH /catalogo/productos/:id { stockMinimo }` (CAT, `CATALOG_MANAGE`).

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-INV-04 | Toda escritura de stock por comandos de `InventoryService` | EXISTENTE (D-INV-01 A, 2027-01-02, en cuatro PR) |
| P-INV-03 | Reservas calculadas o tabla de reservas | PROPUESTO (D-INV-02 A, aprobada 2026-12-21) |
| Ubicaciones | Abrirlas con transferencias o mantener una sola | PROPUESTO (D-INV-03 A, aprobada 2026-12-21) |
| Movimientos | Tipo y causa como enumerados; el motivo queda como detalle | EXISTENTE (D-INV-04 A, 2027-01-01) |
| P-INV-05 | Ajuste con decimales para kilo, litro y metro | PROPUESTO (D-INV-05 A, aprobada 2026-12-21) |
| P-INV-08 | Días de aviso de vencimiento por negocio | PROPUESTO (D-INV-06 A, aprobada 2026-12-21) |
| Todos | Eventos por outbox | PROPUESTO (D-INV-07 A, aprobada 2026-12-21) |
| Vistas | Pantalla principal al marco `panel-layout` | PROPUESTO (D-INV-08 A, aprobada 2026-12-21) |
| Permisos | `INVENTORY_MOVE` sin uso | PROPUESTO (D-INV-09 A, aprobada 2026-12-21) |
| Stock bloqueado | Separar físico, bloqueado y disponible (v0.1) | No se propone ahora |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-INV-01 | Consultar stock | INVENTORY_VIEW | — |
| P-INV-02 | Salida automática | Sistema | `INV-salida-y-reserva.bpmn` |
| P-INV-03 | Reservar y liberar | Sistema (ORD) | `INV-salida-y-reserva.bpmn` |
| P-INV-04 | Entradas de otros módulos | Sistema | — |
| P-INV-05 | Ajuste manual | INVENTORY_ADJUST | `INV-correcciones.bpmn` |
| P-INV-06 | Carga inicial | INVENTORY_ADJUST | `INV-correcciones.bpmn` |
| P-INV-07 | Conteo físico | INVENTORY_ADJUST | `INV-correcciones.bpmn` |
| P-INV-08 | Alertas | INVENTORY_VIEW | — |
| P-INV-09 | Editar el mínimo | CATALOG_MANAGE | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-INV-01 | Vender en el mostrador | Sale del lote que vence antes | No alcanza el disponible → 400 «Stock insuficiente… reservado para pedidos»; lote vencido → se vende con aviso |
| UC-INV-02 | Confirmar un pedido online | Reserva sus unidades | El disponible no alcanza → no se confirma (ORD) |
| UC-INV-03 | Despachar el pedido | Sale por FEFO | — |
| UC-INV-04 | Ajustar un lote roto | −3 con motivo | Dejaría negativo → 400; cantidad decimal → 400 (D-INV-05) |
| UC-INV-05 | Cargar el stock inicial | Lotes con fecha y costo | Producto con ventas → rechazado; fecha faltante o sobrante → 400 |
| UC-INV-06 | Contar la góndola | Diferencias ajustadas | Una venta en el medio → 409, recontar |
| UC-INV-07 | Ver alertas | Bajo mínimo y por vencer | — |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-INV-01 | Como dueño quiero que lo prometido a un pedido no se venda en el mostrador | Dado un pedido confirmado con 2 unidades y 2 en stock, cuando el vendedor intenta vender 1, entonces se rechaza |
| HU-INV-02 | Como dueño quiero vender primero lo que vence antes | Dado dos lotes, cuando vendo, entonces sale el de fecha más cercana |
| HU-INV-03 | Como encargado quiero corregir el stock contando | Dado una planilla de conteo, cuando cargo lo contado, entonces veo la diferencia y queda ajustada con costo |
| HU-INV-04 | Como dueño nuevo quiero cargar lo que ya tengo sin inventar compras | Dado un producto sin movimientos, cuando hago la carga inicial, entonces queda el stock con su costo |
| HU-INV-05 | Como dueño quiero enterarme antes de que algo venza | Dado un lote que vence en 5 días, entonces aparece en alertas |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-INV-001 | Inventario es el único dueño del stock y sus movimientos (v0.1 inv. 1) | Cuatro módulos escriben lotes directamente | EXISTENTE parcial (D-INV-01) |
| BR-INV-002 | Separar físico, reservado y disponible (v0.1 inv. 1) | `consolidatedStock`: stock, reservado, disponible | EXISTENTE (sin bloqueado) |
| BR-INV-003 | Toda operación valida negocio, actor y permiso (v0.1 inv. 2) | `@CanonicalPermission`; cliente Prisma por negocio | EXISTENTE |
| BR-INV-004 | Los cambios conservan actor, momento, motivo y correlación (v0.1 inv. 3) | `MovimientoStock.usuarioId`, `motivo`, `referenciaId`; auditoría | EXISTENTE |
| BR-INV-005 | Reintentos sin duplicar (v0.1 inv. 4) | Transacciones; conteo rechazado si el stock cambió | EXISTENTE parcial (sin clave de idempotencia) |
| BR-INV-006 | Todo cambio de un lote deja su movimiento en la misma transacción | `inventory.service.ts:231-234` y los demás módulos | EXISTENTE |
| BR-INV-007 | Ningún lote queda negativo | Actualización condicionada `cantidad >= x` | EXISTENTE |
| BR-INV-008 | La salida automática es una sola (`deductStock`) | `inventory.service.ts:20-27` | EXISTENTE |
| BR-INV-009 | Sale primero lo que vence antes; sin fecha, lo más viejo | `orderBy vencimiento asc nulls last, createdAt asc` | EXISTENTE |
| BR-INV-010 | Un lote vencido se puede vender; el movimiento queda marcado | D-09; `loteVencidoAlMomento` | EXISTENTE |
| BR-INV-011 | Stock insuficiente siempre se rechaza; no hay excepción ni autorización | D-09 | EXISTENTE |
| BR-INV-012 | Reservan los pedidos en CONFIRMADO, EN_PREPARACION, LISTO, ASIGNADO y ENTREGA_FALLIDA | `RESERVING_STATES` (OR-B4-049) | EXISTENTE |
| BR-INV-013 | La venta de mostrador no puede tomar lo reservado | `reservedByOthers` | EXISTENTE |
| BR-INV-014 | Cada movimiento guarda su costo unitario | ADR-DAT-009 | EXISTENTE |
| BR-INV-015 | La carga inicial solo vale para productos sin otra operación de stock | `stock-entries.service.ts:202-206` (D8) | EXISTENTE |
| BR-INV-016 | Un producto que controla vencimiento exige fecha en su lote; uno que no, la rechaza | `stock-entries.service.ts` (OR-B4-046 regla 9) | EXISTENTE |
| BR-INV-017 | El conteo se rechaza entero si el stock cambió desde la planilla | `stock-entries.service.ts:324` | EXISTENTE |
| BR-INV-018 | Carga inicial y conteo corren en `SERIALIZABLE` | `stock-entries.service.ts:100` | EXISTENTE |
| BR-INV-019 | Alerta de mínimo sobre el disponible, de todo el catálogo | `inventory.service.ts:146-191` | EXISTENTE |
| BR-INV-020 | Aviso de vencimiento a 7 días, configurable por variable de entorno | `INVENTARIO_ALERTA_VENCIMIENTO_DIAS` | EXISTENTE (D-INV-06) |
| BR-INV-021 | El ajuste manual es una variación entera y no cero, con motivo | `register-adjustment.dto.ts` | EXISTENTE (D-INV-05) |
| BR-INV-022 | Número de lote único por producto | `@@unique([productoId, numeroLote, businessId])` | EXISTENTE |
| BR-INV-023 | Un lote sin ubicación va a la ubicación principal | Trigger de la migración `20261120010000` | EXISTENTE |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 400 | Stock insuficiente con reservas | «Stock insuficiente para el producto …: disponible N (M reservado para pedidos), requerido R» |
| 400 | Stock insuficiente | «Stock insuficiente para el producto …: disponible N, requerido R» |
| 400 | Carrera en la salida | «Stock insuficiente o modificado concurrentemente para el producto …» |
| 404 | Lote inexistente | «Lote no encontrado» |
| 400 | Ajuste que deja negativo | «El ajuste dejaría el lote con cantidad negativa (puede haber cambiado por otra operación concurrente) — verificá el stock actual y reintentá.» |
| 400 | Ajuste 0 o decimal | Validación del DTO |
| 400 | Carga inicial sin fecha o con fecha indebida | ««…» controla vencimiento: indicá la fecha del lote.» · ««…» no controla vencimiento: su stock entra sin fecha.» |
| 400 | Producto repetido en la carga | ««…» está dos veces: usá una sola fila por producto.» |
| 409 | Carga inicial de un producto con operaciones | Mensaje de `stock-entries.service.ts:243` |
| 409 | Carrera en carga o conteo | «Otra operación cambió el stock al mismo tiempo. Probá de nuevo.» |
| 409 | Número de lote repetido | «Ya hay un lote con ese número para ese producto. Usá otro número o dejalo vacío.» |
| 400 | Conteo con modo equivocado | ««…» no controla vencimiento: contalo sin lote.» · ««…» controla vencimiento: contalo lote por lote.» |
| 400 | Producto dos veces en el conteo | ««…» está dos veces en el conteo.» |
| 409 | El stock cambió desde la planilla | Mensajes de `stock-entries.service.ts:359-438` |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Lote {
    <<Aggregate Root>>
    +numeroLote
    +vencimiento
    +cantidad
    +ubicacionId
    +descontar(cantidad)
    +sumar(cantidad)
  }
  class MovimientoStock {
    <<Entidad inmutable>>
    +tipoMovimiento
    +causa
    +cantidad
    +costoUnitario
    +motivo
    +referenciaId
    +usuarioId
    +loteVencidoAlMomento
  }
  class Ubicacion {
    +nombre
    +principal
    +activo
  }
  class StockDeProducto {
    <<Proyección>>
    +stock
    +reservado
    +disponible
  }
  class Producto {
    <<CAT>>
    +stockMinimo
    +controlaVencimiento
  }
  Producto "1" --> "*" Lote
  Lote "1" --> "*" MovimientoStock
  Ubicacion "1" --> "*" Lote
  Producto ..> StockDeProducto : suma de lotes menos reservas
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `Lote` | INV | Por negocio | EXISTENTE |
| `MovimientoStock` | INV | Por negocio | EXISTENTE |
| `Ubicacion` | INV | Por negocio | EXISTENTE (sin API) |
| Reservas | INV (cálculo) | — | Sin tabla: se leen de `PedidoItem` |

**Equivalencias con v0.1:** `StockItem` y `StockBalance` = suma de `Lote.cantidad` por producto (sin tabla de saldos); `StockMovement` = `MovimientoStock`; `StockReservation` = cálculo desde pedidos (D-INV-02); `Lot` = `Lote`; `Warehouse` y `Location` = `Ubicacion` (un solo nivel); `StockCount` = la operación de conteo (sin tabla propia: deja movimientos y auditoría).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Producto ||--o{ Lote : "lotes"
  Ubicacion ||--o{ Lote : "dónde"
  Lote ||--o{ MovimientoStock : "movimientos"
  Producto ||--o{ MovimientoStock : "por producto"
  PedidoItem }o--|| Producto : "reserva (calculada)"
  Lote {
    string id PK
    string businessId
    string productoId
    string numeroLote "único por producto"
    datetime vencimiento "solo si controla"
    decimal cantidad "18,4"
    string ubicacionId "trigger: principal"
  }
  MovimientoStock {
    string id PK
    string businessId
    string productoId
    string loteId
    string tipoMovimiento "ENTRADA o SALIDA (enumerado)"
    string causa "CausaMovimiento (enumerado)"
    decimal cantidad "18,4"
    decimal costoUnitario "18,4"
    string motivo "texto libre"
    string referenciaId
    string usuarioId
    string recepcionCompraId
    boolean loteVencidoAlMomento
  }
  Ubicacion {
    string id PK
    string nombre "único por negocio"
    boolean principal
    boolean activo
  }
```

| Campo | Tabla | Tipo | Regla | Estado |
|---|---|---|---|---|
| `cantidad` | Lote | decimal 18,4 | Nunca negativa (BR-INV-007) | EXISTENTE |
| `vencimiento` | Lote | fecha | Obligatoria si el producto controla vencimiento | EXISTENTE |
| `tipoMovimiento` | MovimientoStock | enumerado `TipoMovimiento` | `ENTRADA` o `SALIDA` | EXISTENTE (D-INV-04) |
| `causa` | MovimientoStock | enumerado `CausaMovimiento` | `VENTA`, `COMPRA`, `DEVOLUCION`, `ANULACION`, `CARGA_INICIAL`, `CONTEO`, `ROTURA`, `VENCIMIENTO`, `ROBO_PERDIDA`, `CONSUMO_INTERNO`, `ERROR`, `OTRO` | EXISTENTE (D-INV-04) |
| `motivo` | MovimientoStock | texto | Detalle: el texto de siempre (`Venta`, `Compra`, `AjusteManual: Rotura: …`); en `OTRO` es obligatorio | EXISTENTE (D-INV-04) |
| `costoUnitario` | MovimientoStock | decimal 18,4 | Costo de valuación (ADR-DAT-009) | EXISTENTE |
| `loteVencidoAlMomento` | MovimientoStock | booleano | D-09 | EXISTENTE |
| `referenciaId` | MovimientoStock | texto | Venta, pedido u operación | EXISTENTE |

## 21. Estados y transiciones

### 21.1 Lote (derivado)

```mermaid
stateDiagram-v2
  [*] --> ConStock: recepción, carga inicial, conteo o reingreso
  ConStock --> PorVencer: faltan pocos días
  PorVencer --> Vencido: pasa la fecha
  ConStock --> Agotado: cantidad 0
  PorVencer --> Agotado: cantidad 0
  Vencido --> Agotado: se vende o se ajusta
  Agotado --> ConStock: reingreso o ajuste positivo
```

No hay columna de estado: se deriva de `cantidad` y `vencimiento`. v0.1 proponía `OPEN → DEPLETED/EXPIRED/BLOCKED`; no hay bloqueo.

### 21.2 Reserva (derivada del pedido)

```mermaid
stateDiagram-v2
  [*] --> SinReserva: pedido sin confirmar
  SinReserva --> Reservada: CONFIRMADO
  Reservada --> Reservada: EN_PREPARACION, LISTO, ASIGNADO
  Reservada --> Consumida: EN_CAMINO o ENTREGADO (sale por deductStock)
  Consumida --> Reservada: ENTREGA_FALLIDA (vuelve al stock)
  Reservada --> Liberada: CANCELADO
  Liberada --> [*]
  Consumida --> [*]
```

| Transición | Actor | Efecto | Movimiento | Evento (PROPUESTO) |
|---|---|---|---|---|
| Confirmar | ORD | Aparta unidades | — | `StockReserved` |
| Salir | ORD | Descuenta por FEFO | `Salida` motivo `Venta` | `StockIssued` |
| Fallar la entrega | ORD | Vuelve al stock y reserva | `Entrada` | `StockReturned` |
| Cancelar | ORD | Libera o devuelve | `Entrada` si ya había salido | `StockReleased` |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Inventario — contexto
  Person(enc, "Dueño o encargado", "Ajusta, cuenta, carga stock")
  Person(vend, "Vendedor", "Consulta stock")
  System(sys, "Wapsell", "Panel y API")
  Rel(enc, sys, "Ajustes, carga inicial, conteo, mínimos")
  Rel(vend, sys, "Ve stock y alertas")
```

```mermaid
C4Container
  title Inventario — contenedores
  Container(panel, "Panel PWA", "Remix", "Inventario, Carga inicial, Conteo")
  Container(api, "API", "NestJS", "inventory, sales, orders, purchases, devoluciones")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS + trigger", "Lote, MovimientoStock, Ubicacion")
  Rel(panel, api, "JWT del personal")
  Rel(api, db, "SQL por negocio, SERIALIZABLE en carga y conteo")
```

```mermaid
C4Component
  title Inventario — componentes
  Container_Boundary(api, "API") {
    Component(ic, "InventoryController", "/inventario/*", "Stock, lotes, movimientos, ajustes, carga, conteo, alertas")
    Component(is, "InventoryService", "Servicio", "Consultas, ajuste, deductStock")
    Component(se, "StockEntriesService", "Servicio", "Carga inicial y conteo")
    Component(rs, "reservations.ts", "Función", "Reservas desde pedidos")
    Component(ext, "Sales, Orders, Purchases, Devoluciones", "Otros módulos", "Escriben lotes en sus transacciones")
  }
  Rel(ic, is, "")
  Rel(ic, se, "")
  Rel(is, rs, "disponible")
  Rel(ext, is, "deductStock")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `InventoryController` | `inventory/inventory.controller.ts` | EXISTENTE |
| `InventoryService` | `inventory/inventory.service.ts` (consultas, `registerAdjustment`, `deductStock`, alertas) | EXISTENTE |
| `StockEntriesService` | `inventory/stock-entries.service.ts` (carga inicial y conteo) | EXISTENTE |
| Reservas | `inventory/reservations.ts` | EXISTENTE |
| Valuación | `valuationCost` (`catalog/product-cost.ts`) | EXISTENTE |
| Escrituras externas | `sales.service.ts:816`, `purchases.service.ts:571, 959`, `orders.service.ts:828-842`, `devoluciones.service.ts:614` | EXISTENTE (D-INV-01) |
| Integridad | `process-intelligence/order-integrity.service.ts` | EXISTENTE |
| Ubicaciones | Tabla y trigger; sin servicio | EXISTENTE (D-INV-03) |
| Publicación de eventos | — | PROPUESTO (D-INV-07) |

## 24. APIs, DTOs y contratos

### 24.1 Inventario — EXISTENTE

| Método y ruta | Permiso | Nota |
|---|---|---|
| `GET /inventario/stock` | INVENTORY_VIEW | Búsqueda y categoría; tope 50 al filtrar |
| `GET /inventario/stock/exportar` y `…/vista-previa` | INVENTORY_VIEW | Excel con los filtros de Stock, hasta 10.000 filas; el costo, solo con PURCHASES_VIEW; cada descarga queda como `STOCK_EXPORTADO` (SSD-PINV-001 §24.2) |
| `GET /inventario/productos/:id/lotes` | INVENTORY_VIEW | — |
| `GET /inventario/productos/:id/movimientos` | INVENTORY_VIEW | Últimos 100 |
| `POST /inventario/ajustes` | INVENTORY_ADJUST | `{ loteId, cantidad (entero ≠ 0), motivo }` |
| `GET /inventario/carga-inicial` | INVENTORY_ADJUST | Productos que pueden recibirla |
| `POST /inventario/carga-inicial` | INVENTORY_ADJUST | Hasta 300 filas: producto, cantidad (3 decimales), vencimiento, número de lote (60), costo |
| `GET /inventario/conteo` | INVENTORY_ADJUST | Planilla de hasta 300 productos |
| `POST /inventario/conteos` | INVENTORY_ADJUST | Hasta 500 filas |
| `GET /inventario/alertas` | INVENTORY_VIEW | Bajo mínimo y por vencer |

### 24.2 Contratos internos — EXISTENTE

`InventoryService.deductStock(tx, productoId, cantidad, motivo, referenciaId, reservedByOthers)` → `true` si tocó un lote vencido. `reservedByProduct(db, productIds?, excludeOrderId?)` → mapa producto → reservado.

### 24.3 PROPUESTO

| Cambio | Decisión |
|---|---|
| Comandos `receiveStock`, `returnStock`, `reverseIssue` en `InventoryService` | D-INV-01 |
| Ajuste con decimales según la unidad del producto | D-INV-05 |
| `GET/POST /inventario/ubicaciones` y transferencias | D-INV-03 (solo si se elige B) |

## 25. Eventos de dominio e integración

AS-IS: ningún evento; auditoría para ajustes, carga y conteo. v0.1 proponía STOCK_RECEIVED, STOCK_RESERVED, STOCK_RELEASED, STOCK_MOVED, STOCK_ADJUSTED y STOCK_COUNTED.

| Evento (PROPUESTO) | Origen v0.1 | Payload |
|---|---|---|
| `StockReceived` | STOCK_RECEIVED | productoId, loteId, cantidad, costo, origen (compra, devolución, carga inicial) |
| `StockReserved` / `StockReleased` | ídem | pedidoId, productoId, cantidad |
| `StockIssued` | STOCK_MOVED | productoId, loteId, cantidad, referencia, lote vencido sí o no |
| `StockAdjusted` | STOCK_ADJUSTED | loteId, variación, motivo |
| `StockCounted` | STOCK_COUNTED | filas contadas, filas con diferencia |
| `StockBelowMinimum` | — | productoId, disponible, mínimo |
| `LotExpiring` | — | loteId, días |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.inventario.tsx` (399 líneas) | Stock, lotes, movimientos, alertas, ajuste, mínimo | EXISTENTE; marco 🟥 (sin `PageHeader`) |
| `_business.panel.inventario_.carga-inicial.tsx` (196 líneas) | Carga inicial | EXISTENTE; usa `PageHeader` |
| `_business.panel.inventario_.conteo.tsx` (285 líneas) | Conteo físico | EXISTENTE; usa `PageHeader` |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel › Inventario"]
    V01["INV-V01 Stock"]
    V02["INV-V02 Detalle del producto: lotes y movimientos"]
    V03["INV-V03 Alertas"]
    V04["INV-V04 Carga inicial"]
    V05["INV-V05 Conteo"]
  end
  V01 --> V02
  V01 --> V03
  V01 --> V04
  V01 --> V05
  V02 -. "ajustar" .-> V02
  V01 -. "mínimo (CAT)" .-> V02
```

### 27.2 Flujo de navegación (conteo)

```mermaid
flowchart LR
  A["INV-V05 Conteo"] --> B["Filtrar por categoría o búsqueda"]
  B --> C["Cargar lo contado"]
  C --> D["Enviar"]
  D --> E{"¿El stock cambió desde la planilla?"}
  E -- Sí --> F["409: recargar y recontar esas filas"] --> B
  E -- No --> G["Diferencias ajustadas con costo"] --> H["INV-V01 Stock"]
```

### 27.3 User journey

```mermaid
journey
  title Primer mes con el stock en Wapsell
  section Primer día
    Carga el stock que ya tenía: 3: Dueño
  section Día a día
    Vende y el stock baja solo: 5: Vendedor
    Recibe una compra: 4: Encargado
  section Fin de mes
    Cuenta la góndola: 2: Encargado
    Ve las diferencias ajustadas: 4: Dueño
    Revisa lo que vence: 4: Dueño
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V02["INV-V02 Detalle del producto"]
    L["Lotes con fecha y cantidad"] --> AJ["Ajustar lote: variación y motivo"]
    M["Últimos 100 movimientos"]
    MIN["Stock mínimo"]
  end
  AJ -- "Guardar" --> PA["POST /inventario/ajustes"]
  MIN -- "Guardar" --> PM["PATCH /catalogo/productos/:id"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinProductos: catálogo vacío
  Cargando --> Lista
  Cargando --> Error
  Lista --> Detalle: elegir producto
  Detalle --> Ajustando: ajustar
  Ajustando --> Detalle: guardado
  Ajustando --> ErrorAjuste: negativo o carrera
  ErrorAjuste --> Detalle
```

### INV-V01 — Stock

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/inventario` |
| Contenido | Lista con stock, reservado y disponible; búsqueda y categoría |
| Acciones | Abrir detalle, ir a carga inicial, conteo y alertas |
| Endpoints | `GET /inventario/stock` |
| Permiso | INVENTORY_VIEW |
| Marco | 🟥 → `PageHeader` y pestañas Stock, Alertas, Carga inicial, Conteo (D-INV-08) |

### INV-V02 — Detalle del producto

| Atributo | Especificación |
|---|---|
| Contenido | Lotes, últimos 100 movimientos (con marca de lote vencido), mínimo |
| Acciones | Ajustar un lote (INVENTORY_ADJUST); editar el mínimo (CATALOG_MANAGE) |
| Endpoints | `GET lotes`, `GET movimientos`, `POST ajustes`, `PATCH /catalogo/productos/:id` |

### INV-V03 — Alertas

| Atributo | Especificación |
|---|---|
| Contenido | Bajo mínimo (sobre el disponible) y por vencer en N días |
| Endpoint | `GET /inventario/alertas` |

### INV-V04 — Carga inicial

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/inventario/carga-inicial` |
| Contenido | Productos sin operaciones de stock; cantidad, fecha, número de lote y costo |
| Criterio | Hasta 300 filas; fecha según el producto |
| Marco | 🟧 (usa `PageHeader`) |

### INV-V05 — Conteo

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/inventario/conteo` |
| Contenido | Planilla con el stock del sistema, por lote si controla vencimiento |
| Criterio | Hasta 500 filas; se rechaza entero si algo cambió |
| Marco | 🟧 (usa `PageHeader`) |

### INV-V06 — Actividad e INV-V07 — Exportar stock

Implementadas con SSD-PINV-001 fase 3, que tiene su especificación completa (§27.2): `/panel/inventario/actividad` (acciones de auditoría de tema `stock`) y `/panel/inventario/exportar` (Excel con los filtros de Stock).

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `INV.SALIDA` (caso: venta o pedido; de reservado a salido), `INV.CONTEO` (caso: conteo; filas, diferencias, rechazos por carrera) y `INV.LOTE` (caso: lote; de entrada a agotado o vencido). Catálogo de §25.

### 28.B Contrato canónico

`tenant_id` = negocio; `process_instance_id` según §28.A; `actor_id` = usuarioId o `system`; `correlation_id` = `referenciaId` (venta, pedido, recepción); `result` = `OK`, `INSUFICIENTE`, `CARRERA`, `LOTE_VENCIDO`; `source` = `api.inventory`, `api.sales`, `api.orders`, `api.purchases`.

### 28.C Análisis

- Diferencias de conteo por producto y por categoría (merma).
- Ventas de lotes vencidos (D-09) y lotes que vencen sin venderse.
- Tiempo que un pedido tiene stock reservado.
- Rechazos por stock insuficiente en el mostrador frente a reservas.
- Cumplimiento: suma de movimientos igual al lote; 0 lotes negativos.

### 28.D Data Mining

Predicción de quiebre de stock por rotación (con SAL); mínimos sugeridos por producto; productos con merma recurrente. Todo vuelve como sugerencia.

### 28.E Process Mining

Discovery de la salida y del conteo; conformidad: una salida de un pedido sin reserva previa no debería existir; un lote cambiado sin movimiento no debería existir (`order-integrity.service.ts` ya lo revisa para pedidos).

### 28.F Visualización

El panel muestra alertas. La merma y la rotación van en Reportes y en el módulo PI.

### 28.G Gobierno de datos

Sin datos personales; retención según SPEC-PI-001; outbox en la misma transacción que el movimiento.

## 29. Seguridad y aislamiento multi-tenant

- Cliente Prisma por negocio y RLS por `businessId`; integración `f1-inventory-security` y `s-v1-05-inventory-business-context`.
- Claves compuestas `[businessId, id]` en `Lote` y `Ubicacion`.
- El cálculo de stock no usa `groupBy` porque la extensión de alcance por negocio no lo cubre: lo hace en memoria desde los lotes (`inventory.service.ts:33-47`).
- Ajustar, cargar y contar exigen `INVENTORY_ADJUST`; el VENDEDOR solo ve.

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Dos ajustes negativos a la vez | Actualización condicionada en la base |
| Venta y pedido a la vez | `deductStock` en la transacción del llamador con actualización condicionada |
| Carga inicial o conteo contra una venta | `SERIALIZABLE`: uno de los dos reintenta («Otra operación cambió el stock…») |
| Conteo sobre una planilla vieja | Se rechaza entero |
| Reserva | Calculada desde los pedidos: no se desincroniza |
| Movimiento sin lote o lote sin movimiento | Misma transacción en todos los caminos (BR-INV-006) |

## 31. Auditoría y trazabilidad

Se auditan `STOCK_AJUSTE`, `STOCK_CARGA_INICIAL` y `STOCK_CONTEO`. Cada movimiento guarda usuario, motivo, referencia y costo; la salida de un lote vencido queda marcada para siempre (D-09). Las entradas y reversas de otros módulos quedan en su movimiento y en la auditoría de su propia operación.

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `inv_products_below_minimum` (gauge) | — |
| `inv_lots_expiring` (gauge) | — |
| `inv_expired_lot_issues_total` | Alerta si crece |
| `inv_insufficient_stock_total{canal}` | — |
| `inv_count_conflicts_total` | — |
| `inv_negative_lots` (gauge) | Alerta ante cualquiera |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-INV-01 | Stock de un negocio con miles de productos p95 < 500 ms | A verificar (cálculo en memoria) |
| RNF-INV-02 | Conteo de 500 filas sin cortar la petición | A verificar |
| RNF-INV-03 | Alertas sobre todo el catálogo, sin paginar | EXISTENTE |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `inventory.service.spec` | Servicio | EXISTENTE |
| `b3-lote-producto`, `b3-movimientostock-producto` | Modelo | EXISTENTE |
| `f1-inventory-security`, `s-v1-05-inventory-business-context`, `s-v1-05-inventory-http` | Aislamiento y HTTP | EXISTENTE |
| `p12-1-ajustes` | Ajustes | EXISTENTE |
| `p19-4-stock-lote-opcional` | Lotes sin fecha | EXISTENTE |
| `p19-5-carga-inicial-conteo` | Carga inicial y conteo | EXISTENTE |
| `p19-6-reserva-salida-pedidos` | Reservas | EXISTENTE |
| Comandos de entrada centralizados | — | PROPUESTO (D-INV-01) |

## 35. Criterios UAT

UAT-INV-001..010 de v0.1 se conservan. Nuevos:

- UAT-INV-011: con un pedido confirmado que reserva todo el stock, el mostrador no puede vender ese producto.
- UAT-INV-012: con dos lotes, la venta sale del que vence antes.
- UAT-INV-013: vender un lote vencido avisa y deja el movimiento marcado.
- UAT-INV-014: un conteo sobre una planilla vieja se rechaza sin cambiar nada.
- UAT-INV-015: la carga inicial no se ofrece para un producto que ya tuvo una venta.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| Comandos centralizados (D-INV-01) | No | Refactor por módulo, con tests de integración existentes |
| Tabla de reservas (D-INV-02, solo si B) | Sí | — |
| Ubicaciones y transferencias (D-INV-03, solo si B) | No (la tabla existe) | — |
| Enumerados de tipo y causa (D-INV-04) | Sí | Convertir los textos actuales; medir antes con `13-AUDIT/D-INV-04-MOVIMIENTOS-TEXTOS.sql` (solo lectura, la fila 2 debe dar 0) |
| Ajuste con decimales (D-INV-05) | No | DTO y validación por unidad |
| Días de aviso por negocio (D-INV-06) | Sí | Campo de configuración del negocio |
| Outbox (D-INV-07) | Sí (tabla de D2) | — |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-INV-01 | Una regla de stock cambia en `InventoryService` y no en los otros cuatro módulos que escriben lotes | D-INV-01 |
| R-INV-02 | Motivos en texto libre impiden medir merma por causa | D-INV-04 |
| R-INV-03 | Productos por kilo que no se pueden ajustar con decimales (sí con conteo) | D-INV-05 |
| R-INV-04 | El cálculo en memoria se vuelve lento con muchos lotes | Medir RNF-INV-01 |
| R-INV-05 | La consulta de reservas recorre ítems de pedidos en cada venta | Medir; índice si hace falta (D-INV-02) |

### 37.2 Decisiones

Heredadas: ADR-002, 003, 004, 005, 013; ADR-DAT-009; OR-B4-012, 015, 041, 046 (D8, regla 9), 049; D-09 (vender un lote vencido, marcado; stock insuficiente siempre rechazado). `STOCK_COUNT` de v0.1 queda resuelto con `INVENTORY_ADJUST`.

Nuevas, **APROBADAS** por el Owner el 2026-12-21 con la opción A («Catálogo, apruebo las A», 2026-12-21 05:06 UTC). La columna «Sugerida» queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-INV-01 | ¿Quién escribe lotes y movimientos? | Solo `InventoryService`, con comandos (recibir, devolver, revertir) que los otros módulos llaman dentro de su transacción; un módulo por PR | Dejar las escrituras donde están y cubrir con un test que compare movimientos y lotes | Como hoy | **A** |
| D-INV-02 | ¿Reservas calculadas o en tabla? | Calculadas desde los pedidos, como hoy, con índice si la medición lo pide | Tabla de reservas con estados de v0.1 | Calculadas y una vista materializada | **A** (no se desincroniza) |
| D-INV-03 | ¿Qué hacemos con las ubicaciones? | Una sola (la principal) hasta que un negocio necesite sucursales o depósitos | Abrir ubicaciones y transferencias con `INVENTORY_MOVE` | Quitar la tabla | **A** |
| D-INV-04 | ¿Tipo y motivo de movimiento como texto libre? | Enumerados: tipo `ENTRADA`/`SALIDA` y motivo (venta, compra, devolución, anulación, carga inicial, conteo, ajuste por rotura, por vencimiento, por error, otro con texto) | Solo el tipo como enumerado | Como hoy | **A** (habilita medir merma por causa) |
| D-INV-05 | ¿El ajuste manual acepta decimales? | Sí, con las reglas de `quantities.ts` (3 decimales para kilo, litro y metro; enteros para el resto) | Mantener enteros y corregir por conteo | Decimales para todos | **A** |
| D-INV-06 | ¿Cuántos días antes avisa el vencimiento? | Configurable por negocio, 7 por defecto | 7 fijos para todos | Como hoy (variable de entorno) | **A** |
| D-INV-07 | ¿Cómo llegan los cambios de stock a PI? | Eventos de §25 por el outbox de D2 | Solo auditoría | Nada hasta D2 | **A** |
| D-INV-08 | ¿Cómo se normaliza la pantalla de Inventario? | `PageHeader` y pestañas Stock, Alertas, Carga inicial y Conteo, en un PR de `panel-layout` | Separar Alertas en su propia ruta | Dejarla | **A** |
| D-INV-09 | ¿Qué hacemos con `INVENTORY_MOVE`, que ningún endpoint usa? | Reservarlo para las transferencias si se elige D-INV-03 B; documentado sin uso | Quitarlo del catálogo | Usarlo para los ajustes chicos | **A** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-INV-006, 007 | INV-AJ-02, 03 | P-INV-05 | `POST /inventario/ajustes` | INV-V02 | `p12-1-ajustes` |
| BR-INV-008..011 | D-09, INV-03 | P-INV-02 | interno | — | `inventory.service.spec` |
| BR-INV-012, 013 | OR-B4-049 | P-INV-03 | interno | INV-V01 | `p19-6-reserva-salida-pedidos` |
| BR-INV-015, 016, 018 | OR-B4-046 D8 | P-INV-06 | `/inventario/carga-inicial` | INV-V04 | `p19-5-carga-inicial-conteo` |
| BR-INV-017, 018 | D8 | P-INV-07 | `/inventario/conteos` | INV-V05 | `p19-5-carga-inicial-conteo` |
| BR-INV-019, 020 | INV-AL-01..03 | P-INV-08 | `/inventario/alertas` | INV-V03 | A verificar |
| BR-INV-003 | v0.1 inv. 2 | Todos | Todos | — | `f1-inventory-security` |

## 39. Diagramas de secuencia

### 39.1 Venta de mostrador con reservas

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant S as SalesService
  participant R as reservations.ts
  participant I as InventoryService
  participant DB as PostgreSQL
  V->>S: vender 2 unidades
  S->>R: reservado por otros pedidos
  R-->>S: 1
  S->>I: deductStock(tx, 2, reservado 1)
  I->>DB: lotes por vencimiento
  alt disponible menor que 2
    I-->>S: 400 Stock insuficiente (1 reservado)
  else
    I->>DB: descuenta lote por lote con condición
    I->>DB: movimientos Salida, marca lote vencido
    I-->>S: hubo lote vencido sí o no
    S-->>V: venta y aviso si correspondía
  end
```

### 39.2 Conteo físico

```mermaid
sequenceDiagram
  actor E as Encargado
  participant C as Conteo
  participant S as StockEntriesService
  participant DB as PostgreSQL
  E->>C: carga lo contado
  C->>S: POST /inventario/conteos
  S->>DB: SERIALIZABLE, lee stock actual
  alt cambió desde la planilla
    S-->>C: 409 recargar
  else
    loop cada fila con diferencia
      S->>DB: lote al valor contado o salida FIFO o entrada al lote más nuevo
      S->>DB: movimiento con costo
    end
    S->>DB: auditoría STOCK_CONTEO
    S-->>C: diferencias aplicadas
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-INV-001-bpmn/INV-salida-y-reserva.bpmn`](SSD-INV-001-bpmn/INV-salida-y-reserva.bpmn) | P-INV-02 y 03: reservar al confirmar, salir por FEFO, reingresar o liberar | Pedidos o mostrador, Sistema | Conceptual |
| [`SSD-INV-001-bpmn/INV-correcciones.bpmn`](SSD-INV-001-bpmn/INV-correcciones.bpmn) | P-INV-05, 06 y 07: ajuste, carga inicial y conteo | Encargado, Sistema | Conceptual |
