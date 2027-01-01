# WAPSELL — SPEC-SAL-001 → SSD-SAL-001
## Sales (Ventas) — Software Solution Design integral

| Campo | Valor |
|---|---|
| Identificador | `SPEC-SAL-001` (evolución SSD: `SSD-SAL-001`; el renombre del archivo se hace al aprobar el documento, D-SAL-01=B) |
| Dominio | Sales (Ventas) |
| Versión | 0.4 — cobro con tarjeta en mostrador (sobre 0.3 SSD integral, decisiones tomadas) |
| Estado | **DRAFT con decisiones DECIDIDAS** (2026-12-15) — implementación incremental autorizada por el Owner |
| Fecha | 2026-12-15 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 + Owner Rulings (OR-B2-015, OR-B4-034, OR-B4-049, OR-B4-051, OR-B4-056) |
| AS-IS | Verificado en código el 2026-12-15 sobre `origin/main` `ade82cc9` (rutas y líneas citadas en §11) |
| Documentos hermanos | `SPEC-PAY-001` (cobros), `SPEC-CASH-001` (caja, SSD), `SPEC-ORD-001` (pedidos), `SPEC-BIL-001` (comprobante fiscal), `SPEC-INV-001` (stock), `SPEC-PI-001` (Process Intelligence), `08-TOBE/07-SALES-PAYMENTS-AR.md`, `08-TOBE/09-RETURNS-REFUNDS.md` |

> Esta especificación define el comportamiento objetivo del dominio. Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

---

## 1. Identificación, versión y estado

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC de dominio inicial (16 secciones conceptuales). Contenido válido conservado en esta versión. |
| 0.2 | 2026-12-15 | Evolución a SSD integral: AS-IS verificado en código, TO-BE, frontend vista por vista, Process Intelligence, diagramas Mermaid y BPMN (`SSD-SAL-001-bpmn/`), 14 decisiones pendientes `D-SAL-NN`. |
| 0.3 | 2026-12-15 | El Owner aprueba las 14 opciones recomendadas de §37.2 (D-SAL-01..14 DECIDIDAS) y autoriza empezar la implementación. |
| 0.4 | 2026-12-17 | Se incorporan las decisiones de tarjeta del Owner (SPEC-PAY-001 D-PAY-15..20, SPEC-CASH-001 D-CASH-28): medios `tarjeta_debito` y `tarjeta_credito` en el cobro de mostrador, cupón obligatorio, sin caja, reintegro en el posnet al anular. Solo especificación: nada implementado. |

Estado de aprobación: DRAFT. Las 14 decisiones `D-SAL-NN` están DECIDIDAS por el Owner el 2026-12-15 (ver §37.2); lo marcado PROPUESTO sigue sin implementar hasta su PR. Las reglas que citan un Owner Ruling o ADR valen por ese ruling.

## 2. Resumen ejecutivo

Ventas registra la **operación comercial reconocida**: qué se vendió, a quién, a qué precio y por qué canal. No es el pedido (Orders), ni el cobro (Payments), ni el comprobante fiscal (Billing), ni el movimiento de stock (Inventory): los coordina o los referencia.

**Hoy (AS-IS):** el panel vende en mostrador (POS) con búsqueda por nombre/código/código de barras y presentaciones; el servidor calcula el precio ganador (lista, descuento del producto, oferta, mayorista, medio de pago o fidelización: nunca se suman); la venta descuenta stock FEFO/FIFO respetando lo reservado por pedidos y queda `CONFIRMADA` con número correlativo por negocio. El cobro es una operación aparte (efectivo con caja abierta, transferencia o QR) y el estado de cobro (`PENDIENTE`/`PARCIAL`/`COBRADA`) se deriva de los pagos aprobados. Un pedido online entregado se convierte en venta en la misma transacción de la entrega (OR-B4-056). Hay detalle imprimible, historial con filtros y salida a devolución.

**Brechas principales** (detalle en §37):
1. **No existe la anulación** de una venta aunque el permiso `SALES_CANCEL` y el estado `ANULADA` existen (D-SAL-02).
2. **El número de venta no está protegido** contra duplicados: `MAX+1` sin índice único ni aislamiento serializable, en dos caminos distintos (D-SAL-03).
3. **Venta y cobro no son atómicos** desde el panel: si el cobro falla, la venta queda creada y sin cobrar (D-SAL-04).
4. **Venta a cuenta corriente (fiado)** no genera deuda: el saldo pendiente queda solo como «PENDIENTE» (D-SAL-05, ligado a D-CASH-09).
5. **Sin comprobante fiscal**: ADR-015 exige que toda venta reconocida termine con comprobante autorizado; Billing no existe aún (D-SAL-08).
6. **Sin eventos de proceso** para Process Intelligence: hoy solo hay `AuditLog`.

**TO-BE:** venta y cobro en un comando atómico e idempotente; numeración protegida; anulación con motivo y compensación de stock, caja y cobros; venta a cuenta corriente que genera deuda; estados de devolución derivados; catálogo de eventos `Sales*` vía outbox para PI; 8 vistas especificadas.

## 3. Contexto del negocio

Wapsell es un ERP SaaS multi-tenant para comercios minoristas y mayoristas chicos de Argentina (kiosco, almacén, distribuidora, bar). El primer negocio real es Otra Ronda Más. La venta de mostrador es la operación más frecuente del día: tiene que ser rápida (escanear, cobrar, listo), robusta ante doble clic y cortes de red, y no puede perder plata ni stock.

Analogía para el Owner: la venta es el **ticket** del comercio. El pedido es la «comanda» que puede o no terminar en ticket; el cobro es la plata que entra en la caja o en la cuenta; la factura es el papel que exige ARCA. Un ticket ya emitido no se borra ni se tacha: se anula con otro papel que lo referencia, o se devuelve la mercadería.

## 4. Problema y objetivos

**Problema.** El registro de ventas funciona para el caso feliz de mostrador, pero no cubre los desvíos (anular, fiar, cobrar en partes con garantías de consistencia), tiene un riesgo de numeración duplicada y no produce datos de proceso medibles.

| ID | Objetivo | Medida |
|---|---|---|
| OBJ-SAL-01 | Cero ventas duplicadas por reintento | 100 % de comandos con `idempotencyKey` devuelven la misma venta |
| OBJ-SAL-02 | Numeración única y correlativa por negocio | 0 colisiones de `(businessId, numero)` |
| OBJ-SAL-03 | Venta y cobro consistentes | 0 ventas de mostrador «cobradas en caja» sin `Pago` ni `Pago` sin venta |
| OBJ-SAL-04 | Corregir sin borrar | Toda corrección queda como anulación o devolución trazable |
| OBJ-SAL-05 | Proceso medible | 100 % de ventas con eventos `Sales*` correlacionados en el log de PI |
| OBJ-SAL-06 | Mostrador rápido | p95 de «confirmar venta» < 800 ms en el servidor |

## 5. Alcance funcional y exclusiones

**Incluye** (conservado de v0.1 y precisado):
- Venta de mostrador (POS) con canales `presencial`, `mayorista` y `online` — EXISTENTE.
- Venta nacida de un pedido entregado (OR-B4-056) — EXISTENTE (escrita por Orders; Ventas es owner del registro).
- Cotización previa sin persistir — EXISTENTE.
- Líneas con snapshot de precio, presentación, factor, oferta, regla de fidelización y origen del precio — EXISTENTE.
- Estado de cobro derivado — EXISTENTE.
- Consulta, historial, comprobante no fiscal imprimible — EXISTENTE.
- Anulación con compensación — PROPUESTO (D-SAL-02).
- Venta a cuenta corriente — PROPUESTO (D-SAL-05).
- Descuento manual autorizado — PENDIENTE (D-SAL-06).
- Estados derivados de devolución — PROPUESTO (D-SAL-09).
- Eventos de proceso para PI — PROPUESTO.

**Excluye:** comprobante fiscal, CAE y numeración fiscal (Billing, SPEC-BIL-001); el registro y la conciliación del cobro (Payments, SPEC-PAY-001) salvo el comando combinado venta+cobro; el movimiento de stock (Inventory); la devolución como proceso (Returns, hoy `apps/api/src/devoluciones/`; Ventas solo expone su efecto); el ciclo del pedido (Orders); asientos contables (Accounting). Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 6. Actores, roles y permisos

Matriz verificada en `apps/api/src/authorization/canonical-permissions.ts` (OR-B4-024/025/033).

| Actor | Rol | SALES_VIEW | SALES_CREATE | SALES_CANCEL | PAYMENTS_REGISTER | RECEIVABLES_VIEW | RETURNS_VIEW |
|---|---|---|---|---|---|---|---|
| Dueño | OWNER | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Administrador | ADMIN | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Vendedor | VENDEDOR (alias ASISTENTE_LOCAL) | ✔ | ✔ | — | ✔ | ✔ | ✔ |
| Gestor de stock | GESTOR_DE_STOCK | — | — | — | — | — | ✔ |
| Repartidor | REPARTIDOR | — | — | — | — | — | — |
| Sistema (entrega de pedido) | proceso | — | crea venta vía Orders | — | — | — | — |
| Cliente | comprador | ve su compra en la tienda (fuera de este dominio) | | | | | |

- `SALES_CANCEL` existe en el catálogo y en el mapa legado (`ventas.anular`, `ventas.eliminar`) pero **ningún endpoint lo usa** (EXISTENTE sin uso).
- `SALES_ADJUST` es un permiso **propuesto** en v0.1 que no existe en el catálogo; requiere alta (OR-B4-007) — PENDIENTE (D-SAL-06).
- Doble guarda: los endpoints llevan `@RequirePermission` (legado) y `@CanonicalPermission` (canónico), y `ApprovedDossierGuard` (RF-17: solo legajo aprobado opera).

## 7. Contexto del dominio y DDD

- **Subdominio:** core (es el hecho comercial del negocio).
- **Agregado raíz:** `Sale` (`Venta`). Contiene `SaleItem` (`VentaItem`). Invariante de agregado: total = Σ subtotales de líneas; una vez confirmada, las líneas no cambian (OR-B2-015).
- **Value objects:** `Money` (Decimal 18,2), `Quantity` (Decimal 18,4 en unidades base), `PriceOrigin` (`OrigenPrecio`), `Channel` (`presencial|mayorista|online`), `CollectionStatus` (derivado).
- **Servicios de dominio:** `PricingPolicy` (`bestLinePrice`, OR-B4-051), `SaleNumbering`, `CollectionStatusCalculator`.
- **Lenguaje ubicuo:** ver §10.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
    subgraph SALES[Sales - Ventas]
      S[Sale / SaleItem]
    end
    CAT[Catalog & Pricing] -- precios, ofertas, presentaciones (ACL de lectura) --> S
    CUS[Customers] -- cliente, mayorista, nivel de fidelidad --> S
    LOY[Loyalty] -- reglas activas --> S
    ORD[Orders] -- pedido entregado se convierte en venta (customer/supplier) --> S
    S -- descuenta stock (conformist, misma transacción) --> INV[Inventory]
    S -- saldo a cobrar --> PAY[Payments]
    PAY -- efectivo --> CASH[Cash]
    S -- referencia para devolución --> RET[Returns]
    S -. comprobante fiscal (PROPUESTO) .-> BIL[Billing]
    S -. deuda por venta fiada (PROPUESTO) .-> AR[Cuenta corriente]
    S -. eventos Sales* (PROPUESTO) .-> PI[Process Intelligence]
    S -. asiento (PROPUESTO) .-> ACC[Accounting]
```

| Relación | Patrón | Estado |
|---|---|---|
| Catalog → Sales | Lectura dentro de la misma base; Sales congela el snapshot | EXISTENTE |
| Orders → Sales | Orders escribe `Venta` en su transacción de entrega (`becomeSale`) | EXISTENTE — PENDIENTE de mover a comando de Sales (D-SAL-07) |
| Sales → Inventory | Llamada síncrona a `inventoryService.deductStock` en la transacción | EXISTENTE |
| Sales ↔ Payments | `Pago.ventaId`; el endpoint de cobro vive en `payments.controller.ts` pero delega en `SalesService.createPayment` | EXISTENTE (acoplamiento a revisar) |
| Sales → Billing | Evento `SalesSaleRecognized` → emitir comprobante | PROPUESTO |
| Sales → PI | Outbox `ProcessOutbox` (D2) | PROPUESTO |

## 9. Dependencias con otros dominios

| Dominio | Qué necesita Ventas | Qué recibe de Ventas | Riesgo |
|---|---|---|---|
| Catalog/Pricing | precio de lista, descuento, ofertas «mostrador», precio mayorista, presentaciones | — | Cambio de precio entre cotización y venta: se usa el total de la venta (EXISTENTE) |
| Customers | cliente activo, `esMayorista`, nivel | historial de compras | Cliente inactivo → 404 `CLIENTE_NO_ENCONTRADO` |
| Loyalty | reglas activas | líneas con `reglaFidelizacionId` | — |
| Inventory | stock por lote, reservas de pedidos (OR-B4-049) | salida FEFO/FIFO con costo | Stock insuficiente → aborta la venta entera |
| Orders | pedido entregado | venta con `pedidoId` | Numeración por dos caminos (D-SAL-03) |
| Payments | — | saldo a cobrar, medio exigido por descuento | Cobro separado (D-SAL-04) |
| Cash | caja abierta para efectivo | `MovimientoCaja` tipo `Venta` | Caja en arqueo → `CAJA_CERRADA` |
| Returns | — | venta y líneas a devolver | Venta anulada no se devuelve (EXISTENTE) |
| Billing | — | venta reconocida | No implementado (D-SAL-08) |
| Cuenta corriente | límite de crédito | deuda | No implementado (D-SAL-05, D-CASH-09) |
| PI | — | eventos | No implementado |

## 10. Glosario

| Término | Definición |
|---|---|
| Venta (Sale) | Operación comercial reconocida. En código `Venta`. |
| Línea (SaleItem) | Producto vendido con cantidad en unidades base, presentación, factor y precio congelados. `VentaItem`. |
| Presentación | Forma de venta del producto (pack x6). La cantidad se guarda en unidades base; en presentación = cantidad / factor. |
| Origen del precio | Qué precio ganó en la línea: `LISTA`, `DESCUENTO_PRODUCTO`, `OFERTA`, `MAYORISTA`, `MEDIO_PAGO`, `FIDELIZACION`. Nunca se suman (OR-B4-051 D5). |
| Medio del descuento | Si el precio ganó por descuento de medio de pago, la venta debe cobrarse con ese medio (`medioPagoDescuento`). |
| Cotización | Cálculo del total sin crear la venta. |
| Estado de cobro | Derivado de pagos aprobados: `PENDIENTE` (nada), `PARCIAL`, `COBRADA`. No se guarda. |
| Reconocimiento | Momento en que la operación cuenta como venta (mostrador: al confirmar; online: al entregar). |
| Anulación | Compensación total de una venta, sin borrarla. PROPUESTO. |
| Devolución | Compensación parcial o total por mercadería devuelta (dominio Returns). |
| Costo de envío | Parte del pedido que es 100 % del repartidor; va aparte del total de productos. |
| Venta a cuenta corriente | Venta cuyo saldo queda como deuda del cliente. PROPUESTO. |

## 11. Procesos AS-IS (verificados en código)

Evidencia: `apps/api/src/sales/sales.controller.ts`, `apps/api/src/sales/sales.service.ts` (801 líneas), `apps/api/src/payments/payments.controller.ts`, `apps/api/src/orders/orders.service.ts:747-808`, `apps/wapsell-remix/app/routes/_business.panel.ventas*.tsx`. BPMN: [`SSD-SAL-001-bpmn/SSD-SAL-001-AS-IS-venta-mostrador.bpmn`](SSD-SAL-001-bpmn/SSD-SAL-001-AS-IS-venta-mostrador.bpmn).

### 11.1 PR-SAL-01 AS-IS — Venta de mostrador con cobro

1. El vendedor busca productos (`GET /ventas/productos?search=`, mínimo 2 caracteres, hasta 50 resultados; nombre, código interno, código de barras del producto o de una presentación) — `sales.service.ts:724`.
2. Cada cambio del carrito dispara, 300 ms después, `POST /ventas/cotizacion` (sin persistir) — `sales.service.ts:321`.
3. Al confirmar, el panel (action `sell`, `_business.panel.ventas.tsx:159-183`):
   1. si el medio es efectivo, consulta `GET /caja/estado` y corta con «caja cerrada» antes de vender;
   2. vuelve a cotizar y valida el pago del formulario contra ese total;
   3. `POST /ventas` con `idempotencyKey` (UUID del navegador);
   4. `POST /ventas/:id/pagos` por el total de la venta, con clave `<clave>-pago`;
   5. si el cobro falla, redirige al detalle con `?pago=pendiente&motivo=…` (la venta ya existe).
4. `SalesService.create` (`sales.service.ts:181-319`):
   - idempotencia: misma clave → devuelve la venta existente con su saldo;
   - cliente activo del negocio;
   - `resolveItems`: producto existente y activo; **descuento manual > 0 siempre rechazado** (`DESCUENTO_NO_AUTORIZADO`, línea 85); presentación activa del mismo producto; conversión a unidades base; precio ganador (`bestLinePrice`);
   - total con `Prisma.Decimal`;
   - transacción: `numero = MAX(numero)+1` por negocio; crea `Venta` `CONFIRMADA` con sus líneas; `AuditLog` `CREATE`; descuenta stock por línea respetando reservas de pedidos; devuelve advertencias de lotes vencidos.
5. `SalesService.createPayment` (`sales.service.ts:386-547`): venta del negocio y no anulada; medio igual al del descuento si lo hubo; monto ≤ saldo (+0,001); efectivo exige caja abierta y `montoRecibido ≥ monto` (calcula vuelto); transacción: crea `Pago` `APROBADO`; si es efectivo, bloquea la caja (`lockOpenRegisterForCash`) y crea `MovimientoCaja` tipo `Venta` por el monto (no por lo recibido); `AuditLog` `PAGO`. Idempotencia por `(businessId, idempotencyKey)` con manejo de carrera `P2002`.

### 11.2 PR-SAL-02 AS-IS — Pedido entregado se convierte en venta

`OrdersService.becomeSale` (`orders.service.ts:747-808`), dentro de la transacción de entrega: si ya hay venta para el pedido la devuelve; calcula `numero` como el último + 1; crea `Venta` canal `online` con `pedidoId`, `costoEnvio`, `descuento` y las líneas copiadas del pedido; reasigna a la venta los `Pago` aprobados del pedido; `AuditLog`. **No mueve stock** (el pedido ya lo sacó, OR-B4-049).

### 11.3 PR-SAL-03 AS-IS — Cobro posterior de saldo

Desde el detalle (`_business.panel.ventas_.$id.tsx:57-70`) se cobra el saldo con el mismo endpoint de pagos. Una devolución con reembolso en efectivo también usa `SalesService.createPayment` (`devoluciones.service.ts:1007`).

### 11.4 PR-SAL-04 AS-IS — Consulta

- `GET /ventas` filtra por fechas, número, vendedor, cliente y estado de cobro; el estado de cobro se calcula en memoria y se pagina después (`sales.service.ts:569-660`); `pageSize ≤ 50`.
- `GET /ventas/:id` y `GET /ventas/:id/comprobante` (misma forma; el panel imprime con `window.print()`).

### 11.5 Hallazgos AS-IS

| ID | Hallazgo | Evidencia | Severidad |
|---|---|---|---|
| H-SAL-01 | Sin endpoint de anulación; `SALES_CANCEL` sin uso | `sales.controller.ts` (comentario «not implemented yet») | Alta |
| H-SAL-02 | Numeración `MAX+1` sin índice único (`Venta_businessId_numero_idx` no es UNIQUE) ni aislamiento serializable; dos caminos (`create`, `becomeSale`) | `sales.service.ts:233-239`, `orders.service.ts:762-767`, migración `20261214090000` | Alta |
| H-SAL-03 | Venta y cobro en dos llamadas desde el panel | `_business.panel.ventas.tsx:175-182` | Media |
| H-SAL-04 | Venta sin cobrar no genera deuda de cuenta corriente | ausencia de `deuda.create` en `apps/api/src` | Media |
| H-SAL-05 | `create` no exige caja abierta; solo el cobro en efectivo la exige | `sales.service.ts:181` vs `:421` | Baja (consistente con transferencia/QR) |
| H-SAL-06 | El `quote` puede diferir del total de la venta si cambió un precio; el panel usa el total de la venta | `_business.panel.ventas.tsx:177-179` | Baja |
| H-SAL-07 | `estadoCobro` se filtra en memoria sobre todas las ventas que matchean | `sales.service.ts:605-622` | Media (rendimiento con volumen) |
| H-SAL-08 | `Venta.idempotencyKey` es `@unique` global, no por negocio | `schema.prisma` modelo `Venta` | Baja |
| H-SAL-09 | Campo `descuento` de `Venta` solo se completa en ventas de pedidos | `orders.service.ts:775` | Baja |
| H-SAL-10 | Sin eventos de proceso; solo `AuditLog` (`CREATE`, `PAGO`) | — | Media |

## 12. Procesos TO-BE

BPMN: [`SSD-SAL-001-bpmn/SSD-SAL-001-TO-BE-venta.bpmn`](SSD-SAL-001-bpmn/SSD-SAL-001-TO-BE-venta.bpmn).

### 12.1 PR-SAL-01 TO-BE — Venta de mostrador (comando atómico)

1. Buscar y armar carrito (igual que hoy).
2. Cotizar (igual que hoy).
3. Confirmar: **un solo comando** `POST /ventas` con `pagos[]` opcional (PROPUESTO, D-SAL-04). En una transacción: validar → numerar (D-SAL-03) → crear venta → descontar stock → registrar pagos (y movimiento de caja si hay efectivo, con el lock de caja) → auditar → escribir eventos en el outbox.
4. Si no hay pagos o no cubren el total: la venta queda con saldo; si el cliente tiene cuenta corriente y el Owner lo decide, se genera deuda (D-SAL-05).
5. Respuesta con venta, pagos, saldo, vuelto y advertencias.

### 12.2 PR-SAL-02 TO-BE — Reconocimiento desde pedido

Orders, al entregar, invoca el **comando de Sales** `recognizeFromOrder` (misma transacción, misma numeración) en vez de escribir `Venta` directamente (D-SAL-07). Emite `SalesSaleRecognized` con `source=ORDER`.

### 12.3 PR-SAL-03 TO-BE — Cobro posterior

Igual que hoy (`POST /ventas/:id/pagos`), más evento `SalesSaleCollected` cuando el saldo llega a 0.

### 12.4 PR-SAL-05 TO-BE — Anulación (PROPUESTO, D-SAL-02)

Actor con `SALES_CANCEL` (y, según decisión, solo dentro del día de negocio). Motivo obligatorio (3–200). En una transacción: venta `CONFIRMADA`, sin devoluciones → estado `ANULADA`, `anuladaAt`, `anuladaPorId`, `motivoAnulacion` → reingreso de stock por las mismas líneas (movimiento `Anulación venta`, mismo costo) → por cada pago aprobado: reembolso en el mismo medio (efectivo: movimiento de caja de salida con la caja abierta en ese momento, aunque el pago sea de un turno ya cerrado; con la caja cerrada o en arqueo responde `CAJA_CERRADA` «Abrí la caja para devolver el efectivo» y no anula, D-CASH-26 / BR-CASH-044; no hay cola de revisión en el MVP; tarjeta: reintegro manual que el negocio hace en el posnet, como transferencia, nunca en efectivo; la anulación lo lista en `reintegrosManuales` de su respuesta y no pasa por la bandeja de reembolsos, que solo recibe devoluciones, D-PAY-20) → auditoría `VENTA_ANULADA` → evento `SalesSaleVoided`. Si hay comprobante fiscal emitido, se pide nota de crédito a Billing (D-SAL-08).

### 12.5 PR-SAL-06 TO-BE — Devolución (efecto en Ventas)

Returns sigue siendo dueño del proceso. Ventas expone el estado derivado `PARCIALMENTE_DEVUELTA` / `DEVUELTA` calculado desde `DevolucionClienteItem` procesados (D-SAL-09) y emite `SalesSaleReturned` al procesarse una devolución.

### 12.6 PR-SAL-07 TO-BE — Venta a cuenta corriente (PENDIENTE, D-SAL-05)

Cliente identificado con cuenta corriente y límite → el saldo no cobrado crea `Deuda` (montoTotal = saldo, `ventaId`) dentro de la transacción; supera el límite → rechazo `LIMITE_CREDITO_EXCEDIDO` salvo autorización. La cobranza posterior es de Cuenta corriente/Payments.

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Subprocesos | Estado |
|---|---|---|---|
| PR-SAL-01 | Venta de mostrador | Buscar producto · Cotizar · Confirmar · Cobrar · Imprimir | EXISTENTE (cobro separado) / PROPUESTO (atómico) |
| PR-SAL-02 | Reconocer venta desde pedido | Copiar líneas · Reasignar pagos · Numerar | EXISTENTE |
| PR-SAL-03 | Cobrar saldo | Validar medio · Registrar pago · Movimiento de caja | EXISTENTE |
| PR-SAL-04 | Consultar ventas | Listar · Filtrar · Ver detalle · Comprobante | EXISTENTE |
| PR-SAL-05 | Anular venta | Validar · Reingresar stock · Reembolsar · Auditar | PROPUESTO |
| PR-SAL-06 | Reflejar devolución | Estado derivado · Evento | PROPUESTO |
| PR-SAL-07 | Vender a cuenta corriente | Límite · Deuda | PENDIENTE |
| PR-SAL-08 | Emitir comprobante fiscal | Solicitar a Billing · Guardar referencia | PENDIENTE (Billing) |

## 14. Casos de uso y escenarios

| ID | Caso de uso | Actor | Pre | Post | Proceso |
|---|---|---|---|---|---|
| UC-SAL-01 | Vender en mostrador y cobrar en efectivo | Vendedor | Caja abierta | Venta CONFIRMADA cobrada, stock descontado, movimiento de caja | PR-SAL-01 |
| UC-SAL-02 | Vender y cobrar por transferencia/QR | Vendedor | — | Venta cobrada con referencia | PR-SAL-01 |
| UC-SAL-03 | Vender con pago mixto | Vendedor | Caja abierta si hay efectivo | Venta cobrada con 2+ pagos | PR-SAL-01 (TO-BE) |
| UC-SAL-04 | Vender a un cliente mayorista | Vendedor | Cliente `esMayorista` | Precio MAYORISTA si gana | PR-SAL-01 |
| UC-SAL-05 | Vender escaneando un pack | Vendedor | Presentación con GTIN | Línea con presentación y factor | PR-SAL-01 |
| UC-SAL-06 | Reintentar una venta tras corte de red | Vendedor | Misma clave | Misma venta, sin doble stock | PR-SAL-01 |
| UC-SAL-07 | Cobrar el saldo de una venta | Vendedor | Saldo > 0 | Pago aprobado | PR-SAL-03 |
| UC-SAL-08 | Consultar el historial filtrado | Vendedor/Owner | SALES_VIEW | — | PR-SAL-04 |
| UC-SAL-09 | Imprimir comprobante no fiscal | Vendedor | Venta existente | — | PR-SAL-04 |
| UC-SAL-10 | Anular una venta por error de carga | Owner/Admin | SALES_CANCEL | Venta ANULADA, stock y plata compensados | PR-SAL-05 |
| UC-SAL-11 | Iniciar una devolución desde la venta | Vendedor | Venta no anulada | Devolución SOLICITADA | PR-SAL-06 |
| UC-SAL-12 | Pedido entregado se vuelve venta | Sistema | Pedido ENTREGADO | Venta online cobrada | PR-SAL-02 |
| UC-SAL-13 | Fiar a un cliente | Vendedor | Cliente con cuenta corriente | Deuda creada | PR-SAL-07 |

Escenarios de excepción clave: producto inactivo (422), stock insuficiente (409, venta no creada), caja cerrada con efectivo (409), pago mayor al saldo (400), medio distinto al del descuento (409), clave de idempotencia reusada para otra venta (409), venta anulada (409).

## 15. Historias de usuario y criterios de aceptación

**HU-SAL-01** — Como vendedor quiero cargar productos escaneando o buscando para vender rápido.
- CA-1: con 2+ caracteres aparecen hasta 50 productos activos con precio de mostrador y stock.
- CA-2: escanear el GTIN de un pack agrega el pack, no una unidad.
- CA-3: no se puede sumar más unidades que el stock disponible (botón deshabilitado).

**HU-SAL-02** — Como vendedor quiero ver el total exacto antes de cobrar.
- CA-1: el total se recalcula en el servidor 300 ms después de cada cambio.
- CA-2: cada línea muestra el origen del precio cuando no es lista (oferta, mayorista, etc.).

**HU-SAL-03** — Como vendedor quiero cobrar y terminar la venta en un paso.
- CA-1 (AS-IS): si el cobro falla, la venta queda creada y el detalle muestra «Pago pendiente» con el motivo.
- CA-2 (TO-BE): si el cobro falla, no queda venta ni stock descontado.
- CA-3: con efectivo y caja cerrada el botón «Cobrar» está deshabilitado y el servidor responde `CAJA_CERRADA`.
- CA-4: doble clic no crea dos ventas.

**HU-SAL-04** — Como dueño quiero anular una venta mal cargada sin borrarla (PROPUESTO).
- CA-1: exige motivo; queda ANULADA con quién, cuándo y por qué.
- CA-2: el stock vuelve y la plata cobrada se devuelve por el mismo medio (una tarjeta se reintegra en el posnet, nunca en efectivo; D-PAY-20).
- CA-3: una venta con devoluciones procesadas no se anula (se devuelve el resto).

**HU-SAL-05** — Como dueño quiero buscar ventas por número, fecha, cliente, vendedor y estado de cobro.
- CA-1: los filtros se combinan y la paginación coincide con el total filtrado.

**HU-SAL-06** — Como dueño quiero fiar a clientes de confianza con un límite (PENDIENTE D-SAL-05).

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado | Vínculos |
|---|---|---|---|---|
| BR-SAL-001 | Sale no es Order ni Payment. | v0.1 §5.1, R8-PAY-002 | EXISTENTE | §18 |
| BR-SAL-002 | Una venta confirmada es inmutable: se corrige por anulación o devolución con trazabilidad. | OR-B2-015 | EXISTENTE (no hay UPDATE) / anulación PROPUESTA | PR-SAL-05, SAL-V05 |
| BR-SAL-003 | No hay borrado físico de ventas (INV-02). | `sales.controller.ts` | EXISTENTE | — |
| BR-SAL-004 | La venta de mostrador se reconoce al confirmarse; la del pedido, al entregarse. | OR-B4-056; conflicto CON-015 (ADR-009 vs R8-ORD-002 C1) | EXISTENTE / PENDIENTE D-SAL-07 | PR-SAL-01/02 |
| BR-SAL-005 | El precio de cada línea es el menor candidato; los descuentos nunca se suman. | OR-B4-051 D5 | EXISTENTE | `bestLinePrice` |
| BR-SAL-006 | Precio con descuento por medio de pago ⇒ la venta se cobra con ese medio. | OR-B4-051 regla 1 | EXISTENTE | `MEDIO_PAGO_DEL_DESCUENTO` |
| BR-SAL-007 | El descuento manual por línea está prohibido (hoy). | `sales.service.ts:84` | EXISTENTE / PENDIENTE D-SAL-06 | `DESCUENTO_NO_AUTORIZADO` |
| BR-SAL-008 | Solo se venden productos activos; presentaciones activas del mismo producto. | código | EXISTENTE | 422 |
| BR-SAL-009 | El mostrador no vende lo reservado por pedidos confirmados. | OR-B4-049 | EXISTENTE | Inventory |
| BR-SAL-010 | Las cantidades se guardan en unidades base; la presentación guarda su factor congelado. | F1c | EXISTENTE | `VentaItem.factor` |
| BR-SAL-011 | La línea conserva precio, oferta, regla de fidelización y origen del precio del momento. | v0.1 §5.6 | EXISTENTE | snapshot |
| BR-SAL-012 | El número de venta es correlativo y único por negocio. | D-VTA-10/A | EXISTENTE sin garantía / PROPUESTO garantía D-SAL-03 | `numero` |
| BR-SAL-013 | Un reintento con la misma clave devuelve la misma venta o pago. | INV-VTA-07 | EXISTENTE | `idempotencyKey` |
| BR-SAL-014 | El cobro en efectivo exige caja abierta y entra en la caja en la misma transacción. | D-VTA-07/A, RF-09 | EXISTENTE | Cash |
| BR-SAL-015 | Un pago nunca supera el saldo (tolerancia 0,001). | código | EXISTENTE | `PAGO_EXCEDE_SALDO` |
| BR-SAL-016 | En efectivo, lo recibido puede superar el monto; la caja registra el monto, no lo recibido. | RN-VTA-12 | EXISTENTE | vuelto |
| BR-SAL-017 | El estado de cobro se deriva de pagos aprobados; no se guarda. | código | EXISTENTE | `estadoCobro` |
| BR-SAL-018 | El costo de envío es del repartidor; va aparte del total y cuenta en el saldo a cobrar. | OR-B4-054/056 | EXISTENTE | `costoEnvio` |
| BR-SAL-019 | Una venta anulada no admite cobros ni devoluciones. | código | EXISTENTE | `VENTA_ANULADA` |
| BR-SAL-020 | Una venta por pedido es única por pedido. | `@@unique([businessId, pedidoId])` | EXISTENTE | — |
| BR-SAL-021 | La anulación exige `SALES_CANCEL`, motivo y compensa stock y cobros. | — | PROPUESTO D-SAL-02 | PR-SAL-05 |
| BR-SAL-022 | Una venta con devoluciones procesadas no se anula. | — | PROPUESTO | PR-SAL-05 |
| BR-SAL-023 | Toda venta reconocida termina con comprobante fiscal autorizado. | ADR-015 | PENDIENTE D-SAL-08 (Billing no existe) | PR-SAL-08 |
| BR-SAL-024 | Una venta fiada queda en la cuenta corriente de su cliente. Si el cliente está suspendido, tiene un tope o el negocio prendió las reglas para fiar, no puede superar lo que se le permite, salvo autorización del Dueño o un Administrador (SSD-CTA-001). | OR-B4-081, OR-B4-082 | EXISTENTE | PR-SAL-07 |
| BR-SAL-025 | Toda operación valida negocio, actor, permiso y legajo aprobado en el servidor. | v0.1 §5.2, RF-17 | EXISTENTE | guards |
| BR-SAL-026 | Los eventos se publican solo tras confirmar la transacción (outbox). | v0.1 §6 | PROPUESTO | §25 |
| BR-SAL-027 | La auditoría guarda actor, acción, objeto, negocio, motivo y valores. | v0.1 §9 | EXISTENTE parcial | §31 |
| BR-SAL-028 | Una venta de mostrador se puede cobrar con `tarjeta_debito` o `tarjeta_credito`: sin caja abierta, sin vuelto, sin cuotas ni recargo y con número de cupón obligatorio. Al anular, ese cobro no se devuelve en efectivo. | SPEC-PAY-001 D-PAY-15..20, SPEC-CASH-001 D-CASH-28 | PROPUESTO | DTOs, `createPayment`, anulación |

## 17. Validaciones y excepciones

| Código (respuesta) | HTTP | Cuándo | Recuperación | Estado |
|---|---|---|---|---|
| `PRODUCTO_NO_ENCONTRADO` | 404 | producto de otro negocio o inexistente | quitar la línea | EXISTENTE |
| `PRODUCTO_INACTIVO` | 422 | producto dado de baja | quitar la línea | EXISTENTE |
| `PRESENTACION_NO_DISPONIBLE` | 422 | presentación inactiva o de otro producto | elegir otra | EXISTENTE |
| `DESCUENTO_NO_AUTORIZADO` | 403 | `descuentoItem > 0` | quitar descuento | EXISTENTE |
| `CLIENTE_NO_ENCONTRADO` | 404 | cliente inactivo u otro negocio | elegir otro | EXISTENTE |
| stock insuficiente (Inventory) | 409 | sin stock disponible no reservado | ajustar cantidades | EXISTENTE |
| `CAJA_CERRADA` | 409 | efectivo sin caja abierta o en arqueo | abrir caja o cambiar medio | EXISTENTE |
| `PAGO_EXCEDE_SALDO` | 400 | monto > saldo o saldo 0 | corregir monto | EXISTENTE |
| `MONTO_RECIBIDO_INSUFICIENTE` | 400 | efectivo recibido < monto | corregir | EXISTENTE |
| `MEDIO_PAGO_DEL_DESCUENTO` | 409 | medio distinto al del descuento | cobrar con ese medio | EXISTENTE |
| `IDEMPOTENCY_KEY_REUSED` | 409 | clave de pago usada en otra venta | nueva clave | EXISTENTE |
| `VENTA_ANULADA` | 409 | cobrar una venta anulada | — | EXISTENTE |
| término < 2 caracteres | 400 | búsqueda corta | — | EXISTENTE |
| `VENTA_NO_ANULABLE` | 409 | anular con devoluciones o ya anulada | devolución | PROPUESTO |
| `MOTIVO_REQUERIDO` | 400 | anular sin motivo | — | PROPUESTO |
| `CAJA_DEL_PAGO_CERRADA` | 409 | reembolso efectivo de un turno cerrado | revisión manual | DESCARTADO para el MVP (D-CASH-26: se usa `CAJA_CERRADA` y el reembolso sale de la caja abierta) |
| `LIMITE_CREDITO_EXCEDIDO` | 409 | fiado sobre el límite | autorización | PENDIENTE |
| `NUMERO_EN_CONFLICTO` | 409→reintento | colisión de numeración | reintento automático | PROPUESTO |

Excepciones de v0.1 §10 resueltas: concurrencia (lock de caja; numeración D-SAL-03), reintento (idempotencia), dependencia caída (transacción aborta, nada parcial salvo H-SAL-03), evento tardío (outbox + dedupe), tenant suspendido (guards), actor sin permiso (403), dato maestro inconsistente (snapshot).

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
    class Sale {
      +UUID id
      +UUID businessId
      +int numero
      +Channel canal
      +SaleStatus estado
      +Money total
      +Money descuento
      +Money costoEnvio
      +PaymentMethod medioPagoDescuento
      +UUID clienteId
      +UUID pedidoId
      +UUID usuarioId
      +string idempotencyKey
      +confirm()
      +void(motivo) PROPUESTO
      +collectionStatus() derived
    }
    class SaleItem {
      +UUID id
      +UUID productoId
      +UUID presentacionId
      +Quantity cantidad
      +Decimal factor
      +Money precioUnitario
      +Money descuentoItem
      +PriceOrigin origenPrecio
      +UUID ofertaId
      +UUID reglaFidelizacionId
      +subtotal()
    }
    class Payment {
      <<Payments context>>
      +UUID ventaId
      +Money monto
      +string medio
      +EstadoPago estado
    }
    class CashMovement {
      <<Cash context>>
      +string tipo
      +Money monto
      +UUID referenciaId
    }
    class Return {
      <<Returns context>>
      +UUID ventaId
      +EstadoDevolucion estado
    }
    Sale "1" *-- "1..*" SaleItem : contiene
    Sale "1" o-- "0..*" Payment : se cobra con
    Payment "1" --> "0..1" CashMovement : efectivo
    Sale "1" o-- "0..*" Return : se devuelve con
```

## 19. Modelo de datos conceptual y lógico

### 19.1 Físico actual (EXISTENTE, `apps/api/prisma/schema.prisma`)

`Venta` y `VentaItem` con clave compuesta `(businessId, id)` (ADR-DAT-020), RLS por negocio (Fase 2). Relaciones a `Pago`, `Payment` (pasarela), `Deuda`, `DevolucionCliente`, `AuditLog`, `Pedido`.

### 19.2 Cambios propuestos (PROPUESTO / PENDIENTE — no existen)

| Entidad | Campo / restricción | Tipo | Motivo | Decisión |
|---|---|---|---|---|
| Venta | UNIQUE `(businessId, numero)` (reemplaza el índice) | constraint | evitar duplicados | D-SAL-03 |
| Venta | numeración por trigger como `Pedido_numerar` | trigger | un solo camino | D-SAL-03 |
| Venta | `anuladaAt`, `anuladaPorId`, `motivoAnulacion` | DateTime?, String?, String? | anulación trazable | D-SAL-02 |
| Venta | UNIQUE `(businessId, idempotencyKey)` en lugar de global | constraint | aislamiento | D-SAL-12 |
| Venta | `comprobanteFiscalId` | String? | referencia a Billing | D-SAL-08 |
| MovimientoStock | tipo `Anulación venta` | valor | reingreso | D-SAL-02 |
| ProcessOutbox | (de D2) | tabla | eventos | D-SAL-11 |

### 19.3 Modelo lógico TO-BE conceptual de v0.1 (conservado como referencia)

v0.1 proponía `SALE`, `SALE_ITEM`, `SALE_ADJUSTMENT`, `SALE_RETURN`, `SALE_RETURN_ITEM`, `SALE_STATUS_HISTORY` con nombres en inglés. **Reconciliación:** `SALE`→`Venta` (EXISTENTE), `SALE_ITEM`→`VentaItem` (EXISTENTE), `SALE_RETURN`/`SALE_RETURN_ITEM`→`DevolucionCliente`/`DevolucionClienteItem` (EXISTENTE, dominio Returns), `SALE_STATUS_HISTORY`→`AuditLog` con `ventaId` (EXISTENTE; tabla propia DEPRECADA como propuesta), `SALE_ADJUSTMENT`→ PENDIENTE D-SAL-06 (descuento manual). `currency` CHAR(3): PENDIENTE (hoy todo ARS implícito). `gross_total/net_total`: hoy `total` + `descuento` + `costoEnvio`.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
    Empresa ||--o{ Venta : registra
    Venta ||--|{ VentaItem : contiene
    Producto ||--o{ VentaItem : vendido_en
    Presentacion |o--o{ VentaItem : presentacion
    Oferta |o--o{ VentaItem : precio_de
    ReglaFidelizacion |o--o{ VentaItem : descuento_de
    Cliente |o--o{ Venta : compra
    Usuario ||--o{ Venta : vende
    Pedido |o--o| Venta : origina
    Venta ||--o{ Pago : cobrada_con
    Venta ||--o{ Deuda : genera
    Venta ||--o{ DevolucionCliente : devuelta_en
    Venta ||--o{ AuditLog : traza
    Venta {
        uuid id PK
        uuid businessId FK
        uuid usuarioId FK
        uuid clienteId FK "nullable"
        uuid pedidoId FK "nullable, unique por negocio"
        string canal "presencial mayorista online"
        decimal_18_2 total
        decimal_18_2 descuento "default 0"
        decimal_18_2 costoEnvio "default 0"
        enum estado "CONFIRMADA ANULADA"
        string idempotencyKey "unique global"
        string medioPagoDescuento "nullable"
        int numero "nullable, index no unico"
        datetime createdAt
        datetime updatedAt
    }
    VentaItem {
        uuid id PK
        uuid businessId FK
        uuid ventaId FK
        uuid productoId FK
        uuid presentacionId FK "nullable"
        decimal_18_4 factor "default 1"
        decimal_18_4 cantidad "unidades base"
        decimal_18_2 precioUnitario
        decimal_18_2 descuentoItem "default 0"
        decimal_5_2 descuentoFidelizacionPorcentaje "nullable"
        uuid reglaFidelizacionId FK "nullable"
        uuid ofertaId FK "nullable"
        enum origenPrecio "nullable"
    }
    Pago {
        uuid id PK
        uuid ventaId FK "nullable"
        uuid pedidoId FK "nullable"
        decimal_18_2 monto
        string medio
        enum estado
        decimal_18_2 montoRecibido "nullable"
        decimal_18_2 vuelto "nullable"
        string idempotencyKey "unique por negocio"
    }
```

| Entidad | Campo | Tipo | Nulo | Clave | Clasif. | Descripción |
|---|---|---|---|---|---|---|
| Venta | id | uuid | no | PK | EXISTENTE | Identificador |
| Venta | businessId | uuid | no | FK Empresa, parte de `(businessId,id)` | EXISTENTE | Negocio dueño; RLS |
| Venta | usuarioId | uuid | no | FK compuesta Usuario | EXISTENTE | Quién vendió (o entregó el pedido) |
| Venta | clienteId | uuid | sí | FK compuesta Cliente | EXISTENTE | Null = consumidor final |
| Venta | pedidoId | uuid | sí | FK; UNIQUE `(businessId,pedidoId)` | EXISTENTE | Pedido de origen |
| Venta | canal | string | no | — | EXISTENTE | `presencial`/`mayorista`/`online` (DTO) |
| Venta | total | decimal(18,2) | no | — | EXISTENTE | Σ subtotales de líneas, sin envío |
| Venta | descuento | decimal(18,2) | no | — | EXISTENTE | Solo en ventas de pedidos (H-SAL-09) |
| Venta | costoEnvio | decimal(18,2) | no | — | EXISTENTE | Del repartidor; suma al saldo |
| Venta | estado | EstadoVenta | no | — | EXISTENTE | `CONFIRMADA` / `ANULADA` |
| Venta | idempotencyKey | string | sí | UNIQUE global | EXISTENTE | UUID del navegador |
| Venta | medioPagoDescuento | string | sí | — | EXISTENTE | Medio exigido (OR-B4-051) |
| Venta | numero | int | sí | INDEX | EXISTENTE | Correlativo por negocio (sin unicidad) |
| Venta | anuladaAt / anuladaPorId / motivoAnulacion | — | sí | — | PROPUESTO | D-SAL-02 |
| VentaItem | cantidad | decimal(18,4) | no | — | EXISTENTE | Unidades base |
| VentaItem | factor | decimal(18,4) | no | — | EXISTENTE | Congelado |
| VentaItem | precioUnitario | decimal(18,2) | no | — | EXISTENTE | Por unidad base, precio ganador |
| VentaItem | descuentoItem | decimal(18,2) | no | — | EXISTENTE | Hoy siempre 0 (BR-SAL-007) |
| VentaItem | origenPrecio | OrigenPrecio | sí | — | EXISTENTE | Null en líneas viejas |

Subtotal de línea: `precioUnitario × cantidad × (1 − descuentoFidelizacion%) − descuentoItem` (`calculateLineSubtotal`). Saldo: `total + costoEnvio − Σ pagos APROBADO`.

## 21. Estados y transiciones

AS-IS: `EstadoVenta { CONFIRMADA, ANULADA }`; ninguna transición a `ANULADA` está implementada. Vocabulario v0.1: CONFIRMADA ≈ RECOGNIZED, ANULADA ≈ VOIDED. `PENDING_RECOGNITION` no existe: el pedido cumple ese papel (Orders).

```mermaid
stateDiagram-v2
    [*] --> CONFIRMADA : confirmar venta POS / entregar pedido
    CONFIRMADA --> ANULADA : anular (PROPUESTO, SALES_CANCEL, motivo)
    CONFIRMADA --> PARCIALMENTE_DEVUELTA : devolución procesada parcial (derivado, PROPUESTO)
    PARCIALMENTE_DEVUELTA --> DEVUELTA : devolución del resto (derivado)
    CONFIRMADA --> DEVUELTA : devolución total (derivado)
    ANULADA --> [*]
    DEVUELTA --> [*]
```

Estado de cobro (ortogonal, derivado):

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE
    PENDIENTE --> PARCIAL : pago menor al saldo
    PENDIENTE --> COBRADA : pago por el saldo
    PARCIAL --> COBRADA : pago del resto
    COBRADA --> PARCIAL : reembolso parcial (devolución)
```

| Transición | Actor | Condición | Validaciones | Efectos | Evento |
|---|---|---|---|---|---|
| → CONFIRMADA (POS) | SALES_CREATE | carrito válido | BR-SAL-005..013 | venta, líneas, stock, auditoría | `SalesSaleRecognized` |
| → CONFIRMADA (pedido) | sistema (entrega) | pedido entregado | BR-SAL-020 | venta, pagos reasignados | `SalesSaleRecognized` (source ORDER) |
| CONFIRMADA → ANULADA | SALES_CANCEL | sin devoluciones | BR-SAL-021/022 | stock, reembolsos, caja, auditoría | `SalesSaleVoided` |
| → PARCIALMENTE_DEVUELTA / DEVUELTA | Returns (derivado) | devolución PROCESADA | — | ninguno en Ventas | `SalesSaleReturned` |
| cobro | PAYMENTS_REGISTER | saldo > 0 | BR-SAL-014..016 | pago, caja | `SalesPaymentRegistered`, `SalesSaleCollected` |

## 22. Arquitectura C4

```mermaid
C4Context
    title Ventas - Contexto
    Person(vendedor, "Vendedor / Dueño", "Opera el mostrador desde el panel")
    Person(cliente, "Cliente", "Compra en mostrador o por la tienda")
    System_Boundary(wapsell, "Wapsell") {
      System(sales, "Ventas", "Registra la operación comercial")
      System(neighbors, "Pedidos, Stock, Caja, Cobros, Devoluciones", "Dominios vecinos")
      System(pi, "Process Intelligence", "Analiza procesos")
    }
    System_Ext(mp, "Mercado Pago", "Cobro online")
    System_Ext(arca, "ARCA", "Comprobante fiscal (futuro)")
    Rel(vendedor, sales, "Vende y consulta")
    Rel(cliente, neighbors, "Pide y paga online")
    Rel(sales, neighbors, "Stock, caja, cobros")
    Rel(sales, pi, "Eventos (propuesto)")
    Rel(neighbors, mp, "Cobra")
    Rel(sales, arca, "Factura vía Billing (pendiente)")
```

```mermaid
C4Container
    title Ventas - Contenedores
    Person(vendedor, "Vendedor")
    System_Boundary(w, "Wapsell") {
      Container(panel, "Panel", "Remix / React Router", "Rutas _business.panel.ventas*")
      Container(api, "API", "NestJS", "SalesController, PaymentsController")
      ContainerDb(db, "PostgreSQL", "Prisma 5.22 + RLS", "Venta, VentaItem, Pago, MovimientoCaja")
      Container(outbox, "ProcessOutbox", "Tabla + relay", "Eventos de proceso (propuesto)")
      Container(piw, "PI worker", "NestJS", "Event log (propuesto)")
    }
    Rel(vendedor, panel, "HTTPS")
    Rel(panel, api, "REST + Bearer")
    Rel(api, db, "Transacción forCompany")
    Rel(api, outbox, "Misma transacción")
    Rel(outbox, piw, "Relay")
```

```mermaid
C4Component
    title API - Componentes de Ventas
    Container_Boundary(api, "API NestJS") {
      Component(ctrl, "SalesController", "REST /ventas", "Guards: ApprovedDossier, permisos")
      Component(pctrl, "PaymentsController", "REST /ventas/:id/pagos", "PAYMENTS_REGISTER")
      Component(svc, "SalesService", "create, quote, createPayment, findAll, findOne")
      Component(pricing, "Pricing", "bestLinePrice, currentOffers", "OR-B4-051")
      Component(inv, "InventoryService", "deductStock", "FEFO/FIFO")
      Component(cash, "cash-lock", "lockOpenRegisterForCash", "Caja")
      Component(orders, "OrdersService.becomeSale", "pedido a venta")
      Component(audit, "AuditLog", "tabla")
    }
    Rel(ctrl, svc, "usa")
    Rel(pctrl, svc, "createPayment")
    Rel(svc, pricing, "precio")
    Rel(svc, inv, "stock")
    Rel(svc, cash, "efectivo")
    Rel(svc, audit, "audita")
    Rel(orders, audit, "audita")
```

## 23. Arquitectura backend

- **Módulo:** `SalesModule` (`apps/api/src/sales/`), exporta `SalesService` (lo usan Payments y Devoluciones).
- **Acceso a datos:** `CompanyScopedPrismaService.forCompany(companyId)` (RLS + filtro por negocio); transacciones Prisma interactivas.
- **Contexto de negocio:** `BusinessContextService.resolveForAuthenticatedUser` → `resolveCompanyId`; el `businessId` nunca viene del cliente.
- **TO-BE:**
  - `SalesService.create` acepta `pagos[]` y delega en `PaymentRecorder` compartido (mismo código de `recordPayment`) dentro de su transacción (D-SAL-04).
  - `SaleNumbering` único (trigger o servicio con UNIQUE + reintento) usado por POS y pedidos (D-SAL-03).
  - `SalesService.recognizeFromOrder(tx, order)` reemplaza a `becomeSale` (D-SAL-07).
  - `SalesService.void(id, motivo)` con `InventoryService.restock` y reembolsos (D-SAL-02).
  - `SalesEvents.append(tx, evento)` escribe en `ProcessOutbox` (D-SAL-11).
  - `findAll` con estado de cobro calculado en SQL (subconsulta de pagos) para paginar en la base (H-SAL-07).

## 24. APIs, DTOs y contratos

| Método | Ruta | Permiso canónico (legado) | Request | Response | Estado |
|---|---|---|---|---|---|
| GET | `/ventas/productos?search=` | CATALOG_VIEW | `search` ≥ 2 | `ProductoPOS[]` (≤ 50) | EXISTENTE |
| POST | `/ventas/cotizacion` | SALES_CREATE (`ventas.crear`) | `QuoteSaleDto` | `{ total, lineas[] }` | EXISTENTE |
| POST | `/ventas` | SALES_CREATE (`ventas.crear`) | `CreateSaleDto` | `Venta & { saldo, advertenciasStockVencido[] }` | EXISTENTE (TO-BE: + `pagos[]`) |
| GET | `/ventas` | SALES_VIEW (`ventas.ver`) | `ListSalesDto` | `{ data[], total, page, pageSize }` | EXISTENTE |
| GET | `/ventas/:id` | SALES_VIEW | — | `VentaDetalle` | EXISTENTE |
| GET | `/ventas/:id/comprobante` | SALES_VIEW | — | igual a detalle | EXISTENTE |
| POST | `/ventas/:id/pagos` | PAYMENTS_REGISTER (`ventas.crear`) | `CreateSalePaymentDto` | `{ pago, saldo }` | EXISTENTE |
| GET | `/ventas/:id/pagos` | PAYMENTS_VIEW | — | `Pago[]` | EXISTENTE |
| POST | `/ventas/:id/anular` | SALES_CANCEL | `{ motivo: string(3..200) }` | `VentaDetalle` | PROPUESTO |
| GET | `/ventas/resumen?desde&hasta` | SALES_VIEW | — | KPIs del día/período | PROPUESTO |

**`CreateSaleDto`** (EXISTENTE): `canal` ∈ {presencial, mayorista, online}; `clienteId?` uuid; `medioPago?` ∈ {efectivo, transferencia, QR}; `items[]` ≥ 1 de `{ productoId uuid, presentacionId? uuid, cantidad number>0 (≤3 decimales), descuentoItem? ≥0 }`; `idempotencyKey?` uuid.
TO-BE: `pagos?: CreateSalePaymentDto[]` (sin `idempotencyKey` propia: derivada `<clave>-<n>`); `aCuentaCorriente?: boolean` (D-SAL-05).

**`CreateSalePaymentDto`** (EXISTENTE): `medio` ∈ {efectivo, transferencia, QR}; `monto` > 0; `montoRecibido?` > 0 (efectivo); `referencia?`; `idempotencyKey?` 8..100.
TO-BE (D-PAY-15/16): `medio` suma `tarjeta_debito` y `tarjeta_credito` (también en `medioPago?` de `CreateSaleDto` y en `QuoteSaleDto`); con tarjeta, `referencia` es el número de cupón y es obligatoria.

**`ListSalesDto`** (EXISTENTE): `desde?`, `hasta?` ISO; `estadoCobro?` ∈ {PENDIENTE, PARCIAL, COBRADA}; `usuarioId?`; `clienteId?`; `numero?` ≥1; `page?`; `pageSize?` ≤ 50.

**Errores tipados:** §17. Versionado: rutas sin versión hoy; cambios TO-BE son aditivos (campos opcionales) para no romper el panel.

## 25. Eventos de dominio e integración

Hoy: ninguno (solo `AuditLog`). Catálogo PROPUESTO (formato `Sales<Entidad><Hecho>`), escrito en `ProcessOutbox` en la misma transacción:

| Evento | Cuándo | Payload mínimo | Consumidores |
|---|---|---|---|
| `SalesSaleQuoted` | cotización (muestreado, D-SAL-13) | líneas, total, origenPrecio | PI |
| `SalesSaleRecognized` | venta CONFIRMADA (POS o pedido) | numero, canal, total, costoEnvio, items, source POS/ORDER, pedidoId | PI, Billing, Accounting, Loyalty |
| `SalesStockExpiredLotWarned` | stock salió de lote vencido | productoIds | PI, Inventory |
| `SalesPaymentRegistered` | pago aprobado | pagoId, medio, monto, saldo | PI, Cash |
| `SalesPaymentRejected` | pago rechazado por regla | código de error, medio | PI |
| `SalesSaleCollected` | saldo llega a 0 | minutos desde reconocimiento | PI |
| `SalesSaleVoided` | anulación | motivo, reembolsos | PI, Billing (NC), Accounting |
| `SalesSaleReturned` | devolución procesada | parcial/total, monto | PI |
| `SalesReceivableCreated` | venta fiada | deudaId, monto | AR, PI |

Los eventos de Payments/Cash no se duplican: Ventas emite lo que ocurre en su comando; Cash emite sus propios `Cash*`.

## 26. Arquitectura frontend

- **App:** `apps/wapsell-remix` (React Router, rutas planas). Shell del panel con navegación por rol.
- **Rutas EXISTENTES:** `_business.panel.ventas.tsx` (POS + ventas de hoy), `_business.panel.ventas_.$id.tsx` (detalle, comprobante, cobro de saldo), `_business.panel.ventas_.historial.tsx` (historial).
- **Datos:** `loader`/`action` del servidor Remix con `apiRequest(token, …)`; mutaciones por `intent` (`quote`, `sell`, `pay`); `useFetcher` para búsqueda (250 ms) y cotización (300 ms).
- **Estilos:** Design System 2.0 (`ws-card`, `ws-button`, tokens). Impresión con `window.print()` y clases `ws-no-print`.
- **Errores:** `saleErrorMessage(code)` traduce los códigos del §17 a texto.
- **TO-BE:** vistas SAL-V05..V08; acción `sell` envía `pagos[]` en un solo POST; botón «Anular» en el detalle.

## 27. Especificación de vistas y navegación

### 27.1 Catálogo de vistas

| ID | Vista | Ruta | Estado | Necesidad |
|---|---|---|---|---|
| SAL-V01 | Nueva venta (POS) + ventas de hoy | `/panel/ventas` | EXISTENTE | Necesaria |
| SAL-V02 | Detalle de venta / comprobante | `/panel/ventas/:id` | EXISTENTE | Necesaria |
| SAL-V03 | Cobrar saldo (sección del detalle) | `/panel/ventas/:id` | EXISTENTE | Necesaria |
| SAL-V04 | Historial de ventas | `/panel/ventas/historial` | EXISTENTE | Necesaria |
| SAL-V05 | Anular venta (modal) | `/panel/ventas/:id` | PROPUESTO | Necesaria (D-SAL-02) |
| SAL-V06 | Cuenta corriente | `/panel/clientes/cuenta-corriente` | EXISTENTE | Dentro de Clientes (OR-B4-081) |
| SAL-V07 | Resumen e indicadores | `/panel/ventas/resumen` | PROPUESTO | Opcional |
| SAL-V08 | Línea de tiempo de la venta (auditoría) | sección del detalle | PROPUESTO | Opcional |

### 27.2 Mapa de navegación

```mermaid
flowchart TD
    MENU[Menú del panel: Ventas] --> V01[SAL-V01 Nueva venta]
    V01 -->|Confirmar| V02[SAL-V02 Detalle]
    V01 -->|Ver todas| V04[SAL-V04 Historial]
    V01 -->|Fila de hoy| V02
    V04 -->|Ver detalle| V02
    V04 -->|Nueva venta| V01
    V02 -->|Cobrar saldo| V03[SAL-V03 Cobrar]
    V03 --> V02
    V02 -->|Devolver| DEV[Devoluciones: nueva]
    V02 -.->|Anular PROPUESTO| V05[SAL-V05 Anular]
    V05 -.-> V02
    V02 -.-> V08[SAL-V08 Línea de tiempo]
    MENU -.-> V06[SAL-V06 Por cobrar]
    MENU -.-> V07[SAL-V07 Resumen]
    V06 -.-> V02
    V07 -.-> V04
```

### 27.3 SAL-V01 — Nueva venta (POS)

| Atributo | Especificación |
|---|---|
| Objetivo | Cargar productos, ver el total exacto y cobrar en un paso |
| Proceso | PR-SAL-01 · UC-SAL-01..06 |
| Actor / permisos | Vendedor, Admin, Owner · `SALES_CREATE` (+ `CATALOG_VIEW` para buscar, `PAYMENTS_REGISTER` para cobrar) |
| Entrada | Menú «Ventas»; botón «Nueva venta» del historial y del detalle |
| Layout | Encabezado (`PageHeader` «Ventas»); KPI «Ventas de hoy» con comparación con ayer; tarjeta «Nueva venta» (buscador, lista de resultados, carrito, cliente, medio de pago, monto recibido/referencia, total, botón «Cobrar»); tarjeta «Ventas de hoy» (tabla paginada de 50) |
| Componentes | `PageHeader`, `MetricCard`, input de búsqueda, lista de resultados con presentaciones, filas de carrito con −/+ y quitar, `select` de cliente, selector de medio, `Button` primario |
| Datos mostrados | Por resultado: nombre, código, precio de mostrador, oferta, stock, presentaciones con precio; por línea: cantidad, precio, origen del precio, subtotal; total cotizado; vuelto (efectivo) |
| Acciones | Buscar; agregar producto o presentación; sumar/restar/quitar; elegir cliente; elegir medio; ingresar recibido o referencia; Cobrar |
| Validaciones front | Búsqueda ≥ 2 caracteres; cantidad ≥ 1 y ≤ stock (`canAddOne`); al menos una línea; efectivo: recibido ≥ total; `Cobrar` deshabilitado si efectivo y caja cerrada |
| Estados | Carga: buscando / cotizando (`busy`); Vacío: «Agregá productos»; Error: mensaje de `saleErrorMessage` sobre el formulario; Éxito: redirección a SAL-V02 `?nueva=1` |
| Habilitado/deshabilitado | `Cobrar` deshabilitado con carrito vacío, en curso, o efectivo sin caja |
| Confirmaciones | Ninguna (velocidad de mostrador); la idempotencia protege el doble clic |
| Navegación | Éxito → SAL-V02; «Ver todas» → SAL-V04 |
| Endpoints | `GET /ventas/productos`, `POST /ventas/cotizacion`, `GET /caja/estado`, `POST /ventas`, `POST /ventas/:id/pagos` (TO-BE: solo `POST /ventas` con `pagos[]`), `GET /ventas?desde=…` |
| Eventos de negocio | `SalesSaleRecognized`, `SalesPaymentRegistered`, `SalesSaleCollected` |
| Eventos PI (UI) | `ui.sale.started` (primera línea), `ui.sale.abandoned` (carrito vaciado o salida con líneas) — PROPUESTO, D-SAL-13 |
| Responsive / a11y | Una columna en móvil; botones −/+ con `aria-label` «Sumar/Restar <producto>»; buscador con `aria-label`; foco vuelve al buscador tras agregar; operable por teclado y lector de código de barras (input recibe Enter) |
| Criterios de aceptación | CA-V01-1: escanear un GTIN de pack agrega el pack. CA-V01-2: el total mostrado coincide con el del servidor. CA-V01-3: doble envío crea una sola venta. CA-V01-4: con caja cerrada no se puede cobrar en efectivo. CA-V01-5 (TO-BE): falla de cobro no deja venta. |

**Flujo paso a paso (confirmar y cobrar, TO-BE):**
`Clic «Cobrar»` → validación front (líneas, medio, recibido) → `POST /ventas {items, canal, clienteId, medioPago, pagos[], idempotencyKey}` → reglas BR-SAL-005..016 → transacción (venta, stock, pagos, caja, auditoría, outbox) → `201 {venta, saldo, vuelto, advertencias}` → redirección a SAL-V02 con aviso «Venta #N cobrada» y vuelto → eventos `SalesSaleRecognized`, `SalesPaymentRegistered`, `SalesSaleCollected`.

### 27.4 SAL-V02 — Detalle de venta / comprobante

| Atributo | Especificación |
|---|---|
| Objetivo | Ver lo vendido, cómo se cobró, imprimir y seguir (cobrar, devolver, anular) |
| Proceso | PR-SAL-03/04/05/06 |
| Actor / permisos | `SALES_VIEW`; acciones según permiso |
| Entrada | Tras vender; desde historial o ventas de hoy; link desde devoluciones |
| Layout | Volver; comprobante (cliente o «Consumidor final», número `#00000001`, fecha, vendedor, canal, líneas, totales, envío, pagos, saldo, estado de cobro); acciones (Imprimir, Devolver, Anular*); tarjeta «Cobrar $saldo» si saldo > 0 |
| Datos | `numeroFormateado`, `estadoCobro`, `saldo`, `Pago[]`, pedido de origen (número) |
| Acciones | Imprimir (`window.print`), Devolver (→ `/panel/devoluciones/nueva?venta=id`), Cobrar saldo (SAL-V03), Anular (SAL-V05, PROPUESTO) |
| Estados | Carga del loader; 404 «Venta no encontrada»; aviso `?nueva=1` «Venta registrada»; aviso `?pago=pendiente&motivo=` «La venta quedó registrada pero no se cobró: <motivo>» (AS-IS) |
| Habilitado | Devolver oculto si ANULADA; Anular solo con `SALES_CANCEL`, estado CONFIRMADA y sin devoluciones |
| Endpoints | `GET /ventas/:id`, `POST /ventas/:id/pagos`, `POST /ventas/:id/anular` (PROPUESTO) |
| Eventos PI | `ui.receipt.printed` (PROPUESTO, opcional) |
| a11y | Título `h1` con el cliente; impresión sin controles (`ws-no-print`) |
| CA | CA-V02-1: muestra saldo y estado de cobro coherentes con los pagos. CA-V02-2: la impresión no incluye botones. CA-V02-3: venta de otro negocio → 404. |

### 27.5 SAL-V03 — Cobrar saldo

Tarjeta dentro de SAL-V02. Campos: medio, monto (default saldo), recibido (efectivo), referencia (transferencia/QR; para débito y crédito es el número de cupón del posnet y es obligatorio, D-PAY-16, PROPUESTO). Validaciones front: monto > 0 y ≤ saldo; recibido ≥ monto. Acción `pay` → `POST /ventas/:id/pagos` con `idempotencyKey` → `{pago, saldo}` → recarga del detalle. Errores: `CAJA_CERRADA`, `PAGO_EXCEDE_SALDO`, `MEDIO_PAGO_DEL_DESCUENTO`, `MONTO_RECIBIDO_INSUFICIENTE`. Si la venta tiene `medioPagoDescuento`, el selector se fija en ese medio (PROPUESTO; hoy lo rechaza el servidor). CA: cobrar el saldo completo pasa el estado a COBRADA y oculta la tarjeta. Eventos: `SalesPaymentRegistered`, `SalesSaleCollected`.

### 27.6 SAL-V04 — Historial de ventas

| Atributo | Especificación |
|---|---|
| Objetivo | Encontrar ventas por número, fechas, cliente, vendedor y estado de cobro |
| Filtros | N° de venta, Desde, Hasta, Cliente (select), Estado de cobro; botón «Filtrar» (GET, filtros en la URL) |
| Tabla | N°, fecha, cliente, canal, total, medios, estado de cobro (badge), ver detalle |
| Estados | Vacío: «No hay ventas con esos filtros»; error de carga con reintento; paginación |
| Endpoints | `GET /ventas?…`, `GET /clientes` |
| CA | CA-V04-1: el total de resultados coincide con las páginas. CA-V04-2: filtrar por «PARCIAL» solo trae ventas con pagos parciales. |
| TO-BE | filtro por estado (incluye ANULADA), por canal y por vendedor (select); exportar CSV (PENDIENTE). |

### 27.7 SAL-V05 — Anular venta (PROPUESTO)

Modal desde SAL-V02. Muestra: número, total, pagos que se devolverán por medio, aviso si hay efectivo de un turno cerrado (`CAJA_DEL_PAGO_CERRADA` → no se puede anular desde acá). Campo motivo (obligatorio, 3–200). Botones «Cancelar» / «Anular venta» (peligro). Confirmación explícita en el modal (no `confirm()`). `POST /ventas/:id/anular` → detalle con badge ANULADA, motivo y quién. Eventos: `SalesSaleVoided`. CA: sin `SALES_CANCEL` el botón no aparece y el servidor responde 403; con devoluciones procesadas el botón aparece deshabilitado con explicación.

### 27.8 SAL-V06 — Ventas por cobrar (PROPUESTO, D-SAL-05)

Lista de ventas con saldo > 0 agrupadas por cliente, con antigüedad (0–7, 8–30, >30 días) y acceso a cobrar. Permiso `RECEIVABLES_VIEW`. Si se decide que el saldo de clientes identificados va a cuenta corriente, esta vista pertenece a Cuenta corriente y Ventas solo enlaza.

### 27.9 SAL-V07 — Resumen e indicadores (PROPUESTO)

KPIs del día de negocio (respeta `Caja.inicioDiaHora`, D-SAL-14): cantidad de ventas, total, ticket promedio, por medio, por canal, por hora, productos más vendidos, ventas pendientes de cobro, anulaciones. Indicadores de proceso de PI (§28.F). Nunca ranking de personas (D-CASH-20).

### 27.10 SAL-V08 — Línea de tiempo (PROPUESTO)

Sección plegable del detalle con los hechos de la venta: creada, cobros, devoluciones, anulación, comprobante; cada uno con hora, quién y motivo. Fuente: `AuditLog` con `ventaId` (hoy) o el event log de PI (TO-BE). Permiso: `SALES_VIEW`; el detalle de valores anteriores/posteriores requiere `AUDIT_VIEW_ALL` u `AUDIT_VIEW_OWN`.

### 27.11 User journey y wireflow

```mermaid
journey
    title Venta de mostrador
    section Armar
      Escanear o buscar producto: 5: Vendedor
      Ajustar cantidades: 4: Vendedor
      Ver total del servidor: 4: Vendedor
    section Cobrar
      Elegir medio y monto recibido: 4: Vendedor
      Confirmar y ver vuelto: 5: Vendedor
    section Cerrar
      Imprimir comprobante: 3: Vendedor
      Volver a nueva venta: 5: Vendedor
```

```mermaid
flowchart LR
    A[Buscador vacío] -->|escribe 2+ letras| B[Resultados]
    B -->|clic producto o pack| C[Carrito con 1 línea]
    C -->|+ / − / quitar| C
    C -->|300 ms| D[Total cotizado]
    D -->|elige efectivo| E{Caja abierta?}
    E -->|no| F[Cobrar deshabilitado + aviso]
    E -->|sí| G[Monto recibido y vuelto]
    D -->|transferencia o QR| H[Referencia]
    G --> I[Cobrar]
    H --> I
    I -->|ok| J[Detalle: Venta #N registrada]
    I -->|error| K[Mensaje sobre el formulario]
```

### 27.12 Estados de pantalla

```mermaid
stateDiagram-v2
    [*] --> Vacio
    Vacio --> ConLineas : agregar producto
    ConLineas --> Cotizando : cambio en el carrito
    Cotizando --> ConTotal : cotización ok
    Cotizando --> ErrorCotizacion : 4xx
    ErrorCotizacion --> ConLineas : corregir
    ConTotal --> Enviando : Cobrar
    Enviando --> Exito : 201
    Enviando --> ErrorVenta : 4xx o 5xx
    ErrorVenta --> ConTotal : corregir o reintentar
    Exito --> [*]
```

### 27.13 Secuencia frontend/backend — confirmar venta (AS-IS)

```mermaid
sequenceDiagram
    actor V as Vendedor
    participant UI as Panel (action sell)
    participant API as API /ventas
    participant DB as PostgreSQL
    V->>UI: Cobrar
    UI->>API: GET /caja/estado (si efectivo)
    API-->>UI: aperturaVigente
    UI->>API: POST /ventas/cotizacion
    API-->>UI: total
    UI->>API: POST /ventas (idempotencyKey)
    API->>DB: TX numero MAX+1, Venta, VentaItem, AuditLog, stock
    DB-->>API: commit
    API-->>UI: venta + saldo
    UI->>API: POST /ventas/:id/pagos (clave-pago)
    API->>DB: TX Pago, lock caja, MovimientoCaja, AuditLog
    alt cobro ok
      API-->>UI: pago + saldo 0
      UI-->>V: Detalle Venta registrada
    else cobro falla
      API-->>UI: 4xx
      UI-->>V: Detalle con pago pendiente y motivo
    end
```

## 28. Integración con Process Intelligence & Data Mining

Alineado con `SPEC-PI-001` y el módulo existente `apps/api/src/process-intelligence/` (que hoy lee caja; Ventas no emite nada). Ventas **produce** eventos; PI **posee** el event log, los modelos y los tableros analíticos.

### A. Captura de eventos

Catálogo en §25. Además, eventos de UI opcionales `ui.sale.started` y `ui.sale.abandoned` para medir el tiempo de armado y el abandono (D-SAL-13: decidir si se capturan, por volumen y privacidad).

### B. Contrato canónico

| Campo | Valor en Ventas |
|---|---|
| `tenant_id` | `businessId` del contexto resuelto (nunca del cliente) |
| `process_id` | `PR-SAL-01` (mostrador), `PR-SAL-02` (pedido), `PR-SAL-05` (anulación) |
| `process_instance_id` | `ventaId` (POS); `pedidoId` cuando nace de un pedido, para unir con el proceso de Orders |
| `process_version` | versión del BPMN TO-BE (`SSD-SAL-001-TO-BE@1`) |
| `activity_id` | id de la tarea BPMN (`Task_Confirmar`, `Task_Cobrar`, …) |
| `event_id` | UUID v4 generado en la transacción |
| `entity_type` / `entity_id` | `Venta` / id; `Pago` / id |
| `previous_state` / `current_state` | `null→CONFIRMADA`, `CONFIRMADA→ANULADA`; cobro: `PENDIENTE→COBRADA` |
| `occurred_at` | `createdAt` del registro (servidor) |
| `recorded_at` | hora de escritura en outbox |
| `actor_id` | `usuarioId` (seudonimizado en el log analítico, D-SAL-14) |
| `correlation_id` | `idempotencyKey` de la venta (o id de request) |
| `causation_id` | `event_id` del evento que lo causó (pago → venta reconocida) |
| `result` | `OK` / código de error del §17 |
| `source` | `POS`, `ORDER`, `RETURN`, `SYSTEM` |

Separación: **evento de dominio** (hecho de negocio, contrato versionado) ≠ **evento de proceso** (mismo hecho proyectado al log de PI con `activity_id`) ≠ **log técnico** (pino/HTTP) ≠ **métrica de infraestructura** (`PerformanceMinute`).

### C. Casos de análisis

- Duración: armado (primera línea → confirmación), confirmación → cobro total, cobro parcial → saldo 0.
- Frecuencia y volumen por hora, día de negocio, canal y medio.
- Excepciones: stock insuficiente, caja cerrada, medio del descuento, pago excedido; tiempo hasta resolverlas.
- Reversiones: anulaciones y devoluciones por venta, motivo y tiempo desde la venta.
- Patrones por negocio, punto de operación y operador (agregado, sin ranking de personas).
- Variantes: venta cobrada en un paso vs con saldo; mixto vs un medio; POS vs pedido.
- Cumplimiento: ventas con descuento por medio cobradas con otro medio (debería ser 0); efectivo sin caja (0).
- Anomalías: anulaciones fuera de horario, ventas con precio LISTA pese a oferta vigente, picos de anulación.
- **Propios de Ventas:** mezcla de origen de precio (cuánto se vende en oferta/mayorista/fidelización), efecto de ofertas en ticket promedio, ventas con lotes vencidos, tasa de ventas con cliente identificado, venta cruzada (productos que se venden juntos), conversión pedido → venta.

### D. Data Mining

Detección de anomalías (anulaciones, descuentos), patrones recurrentes (canastas), clustering de días/horarios operativos, asociación precio-origen ↔ ticket, predicción de demanda por producto/hora (insumo a Inventory), predicción de tiempo de cobro de saldos, retrabajo (venta → anulación → nueva venta igual). Las asociaciones no son causalidad. Los modelos exigen cobertura mínima (p. ej. 90 días con ≥ 30 ventas diarias) y evaluación de sesgo. **Puntajes de riesgo sobre vendedores o clientes: no**, salvo decisión ética y legal (D-SAL-14, antecedente D-CASH-20).

### E. Process Mining

- **Discovery:** reconstruir PR-SAL-01 desde `SalesSaleRecognized` → `SalesPaymentRegistered*` → `SalesSaleCollected` / `SalesSaleVoided` / `SalesSaleReturned`, por `process_instance_id`.
- **Variantes:** frecuencia de cada secuencia.
- **Performance:** tiempos entre actividades.
- **Conformance:** contra el BPMN TO-BE (p. ej. cobro antes de reconocimiento = desvío; anulación sin motivo = desvío).
- **Omitidas / inesperadas:** venta sin cobro tras N días; reembolso sin anulación ni devolución.
- **Cuellos de botella:** horas con cola de cotizaciones lentas; pagos con reintentos.
- Backfill AS-IS desde `Venta`, `Pago`, `AuditLog` y `MovimientoCaja` existentes (reprocesable).

### F. Visualización

En Ventas (SAL-V07): KPIs operativos y 2–3 indicadores de proceso (tiempo medio de cobro, % cobrado en un paso, anulaciones del período). En el módulo PI: mapas de proceso, variantes, conformance, modelos predictivos. Ventas no guarda modelos ni resultados analíticos.

### G. Gobierno de datos

| Aspecto | Regla |
|---|---|
| Idempotencia | `event_id` único; el consumidor descarta repetidos |
| Orden y correlación | orden por `occurred_at` + secuencia de outbox por instancia |
| Duplicados | dedupe por `event_id`; reintentos del comando no generan eventos nuevos (idempotencia de la venta) |
| Eventos tardíos | aceptados y reubicados por `occurred_at` |
| Retención | log analítico 24 meses (PENDIENTE D-SAL-14); datos personales seudonimizados |
| Calidad | completitud diaria: #ventas = #`SalesSaleRecognized` |
| Multi-tenant | `tenant_id` obligatorio; RLS en el event log; nada cruza negocios |
| Auditoría | `AuditLog` sigue siendo la fuente legal; el event log es analítico |
| Versionado | `schema_version` por evento; cambios aditivos |
| Reprocesamiento | reconstrucción desde tablas operativas |
| Consistencia | outbox en la misma transacción (`ProcessOutbox`, Process Platform D2 §6.3) |

## 29. Seguridad y aislamiento multi-tenant

- Autenticación JWT; contexto de negocio resuelto en servidor (`BusinessContextService`); `forCompany` aplica filtro y RLS (Fase 2, 80 tablas).
- Claves compuestas `(businessId, id)` en todas las FK de `Venta`/`VentaItem`: una línea no puede apuntar a un producto, oferta o presentación de otro negocio.
- `createPayment` verifica además `sale.businessId === companyId` (defensa en profundidad).
- `ApprovedDossierGuard`: solo legajo aprobado opera.
- Datos personales en la venta: cliente (nombre) solo por referencia; no se loguean.
- Riesgos: `idempotencyKey` de venta con unicidad global (H-SAL-08, D-SAL-12) permite inferir existencia de una clave de otro negocio (bajo: son UUID v4 aleatorios).
- OWASP: validación con `class-validator` y `whitelist`; sin SQL crudo en ventas; montos con Decimal.

## 30. Integridad transaccional y concurrencia

| Operación | Transacción | Bloqueo | Riesgo | TO-BE |
|---|---|---|---|---|
| Crear venta | una TX: venta, líneas, auditoría, stock | stock por lote (Inventory) | numeración duplicada (H-SAL-02) | UNIQUE + reintento o trigger (D-SAL-03) |
| Cobrar | una TX: pago, caja, auditoría | `lockOpenRegisterForCash` | carrera de idempotencia: resuelta con `P2002` | igual |
| Venta + cobro | **dos** TX | — | venta sin cobro (H-SAL-03) | una TX (D-SAL-04) |
| Pedido → venta | dentro de la TX de entrega | — | numeración cruzada con POS | `recognizeFromOrder` con la misma numeración |
| Anular | — | — | — | una TX con lock de caja y stock (D-SAL-02) |

## 31. Auditoría y trazabilidad

EXISTENTE: `AuditLog` `CREATE` (venta, con número, total, canal, ítems; también en ventas de pedido con número de pedido y envío) y `PAGO` (monto, medio, vuelto), ambos con `ventaId`. Catálogo legible en `audit-catalog.ts` (`VENTA_CREADA` «Registró una venta»).
PROPUESTO: `VENTA_ANULADA` (motivo, reembolsos), `VENTA_COBRO_RECHAZADO` (opcional, solo PI), alta en `audit-catalog.ts`. La línea de tiempo SAL-V08 se arma desde esta tabla.

## 32. Observabilidad y métricas

| Métrica | Tipo | Fuente | Estado |
|---|---|---|---|
| Latencia p50/p95 de `POST /ventas`, `/cotizacion`, `/pagos` | histograma | `PerformanceMinute.routes` | EXISTENTE (rutas genéricas) |
| Errores 4xx por código de negocio | contador | log + PI | PROPUESTO |
| Ventas por minuto | contador | outbox | PROPUESTO |
| Ventas sin cobrar > 24 h | gauge | consulta | PROPUESTO |
| Colisiones de numeración | contador | reintento D-SAL-03 | PROPUESTO |
| Retraso del relay de outbox | gauge | PI | PROPUESTO |

Logs: sin datos personales ni montos por cliente; `correlation_id` en cada línea.

## 33. Requisitos no funcionales

| ID | Requisito | Meta |
|---|---|---|
| NFR-SAL-01 | Latencia de confirmar venta (servidor) | p95 < 800 ms con 30 líneas |
| NFR-SAL-02 | Cotización | p95 < 300 ms |
| NFR-SAL-03 | Búsqueda de productos | p95 < 300 ms con 10.000 productos |
| NFR-SAL-04 | Historial | p95 < 500 ms con 100.000 ventas (requiere H-SAL-07) |
| NFR-SAL-05 | Disponibilidad | igual a la API (sin SLA formal, PENDIENTE) |
| NFR-SAL-06 | Exactitud monetaria | Decimal; redondeo a 2 decimales solo al mostrar |
| NFR-SAL-07 | Accesibilidad | WCAG 2.1 AA en SAL-V01..V05 |
| NFR-SAL-08 | Uso en mostrador | operable con lector de código de barras y teclado |
| NFR-SAL-09 | Retención | ventas y auditoría ≥ 10 años (requisito fiscal a validar, PENDIENTE) |

## 34. Testing y estrategia QA

EXISTENTE: `sales.find-all.spec.ts` (unit), `test/integration/s-v1-07-sales-http.integration-spec.ts` (HTTP), `p3-2-devoluciones` y `p9-3-reportes` usan ventas; tests de caja (s-v1-13) cubren el cobro en efectivo; vitest del panel para rutas de ventas.

| Nivel | Casos TO-BE |
|---|---|
| Unit | `bestLinePrice` por origen; subtotal con fidelización; estado de cobro; numeración con colisión |
| Integración | venta+cobro atómico (falla de cobro → nada persistido); idempotencia concurrente (2 requests, 1 venta); numeración concurrente POS + pedido (0 duplicados); anulación con efectivo, transferencia y caja cerrada; RLS: venta de otro negocio → 404 |
| E2E panel | escanear pack, cobrar efectivo con vuelto, imprimir; anular desde el detalle |
| Contrato | DTOs y códigos de error del §17 |
| Carga | 20 ventas/s por negocio, NFR-SAL-01 |
| Seguridad | VENDEDOR no anula; REPARTIDOR no ve ventas; legajo no aprobado → 403 |

## 35. Criterios UAT

Conservados de v0.1 (UAT-SAL-001..010) y concretados:

| ID | Criterio |
|---|---|
| UAT-SAL-001 | Un vendedor vende 3 productos (uno en pack) en efectivo; la venta queda en su negocio, el stock baja y la caja suma el monto. |
| UAT-SAL-002 | Un gestor de stock no ve el menú ni obtiene datos de `/ventas` (403). |
| UAT-SAL-003 | Pedir `/ventas/<id de otro negocio>` devuelve 404. |
| UAT-SAL-004 | Reenviar la misma venta con la misma clave no crea otra ni baja stock dos veces. |
| UAT-SAL-005 | Cobrar una venta anulada es rechazado sin cambiar nada. |
| UAT-SAL-006 | Si el cobro falla, la venta queda recuperable desde su detalle (AS-IS) o no queda (TO-BE). |
| UAT-SAL-007 | Cada evento publicado corresponde a una venta confirmada y conserva `correlation_id` (TO-BE). |
| UAT-SAL-008 | La auditoría permite reconstruir quién vendió, cuándo, cuánto y cómo cobró. |
| UAT-SAL-009 | El historial y el resumen respetan permisos y negocio. |
| UAT-SAL-010 | Anular conserva la venta original visible con su motivo (TO-BE). |
| UAT-SAL-011 | Una venta con descuento por QR no se puede cobrar en efectivo. |
| UAT-SAL-012 | Dos ventas simultáneas nunca comparten número (TO-BE). |

## 36. Migración y compatibilidad

- D-SAL-03 (UNIQUE `(businessId, numero)`): antes, detectar duplicados existentes con una consulta de solo lectura y renumerar o excluir con decisión del Owner; migración nueva (nunca `db push`, ADR-DAT-016).
- D-SAL-02 (campos de anulación): migración aditiva con columnas nulas; sin impacto en lectores.
- D-SAL-04 (`pagos[]`): campo opcional; el panel viejo sigue funcionando con dos llamadas.
- D-SAL-07: refactor interno sin cambio de contrato.
- D-SAL-12: cambiar el UNIQUE global por compuesto requiere verificar que no haya claves repetidas entre negocios (imposible en la práctica, pero se verifica).
- Rollback: cada migración con su reversa documentada; cambios de endpoint aditivos.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R-SAL-01 | Números de venta duplicados | Media | Alto (fiscal, soporte) | D-SAL-03 |
| R-SAL-02 | Ventas creadas sin cobro por falla de red | Media | Medio | D-SAL-04 |
| R-SAL-03 | Errores de carga sin forma de corregir salvo devolución | Alta | Medio | D-SAL-02 |
| R-SAL-04 | Ventas sin comprobante fiscal (ADR-015) | Alta | Alto (legal) | D-SAL-08 |
| R-SAL-05 | Historial lento con volumen | Media | Medio | H-SAL-07 |
| R-SAL-06 | Análisis que señale personas | Baja | Alto (ético/legal) | D-SAL-14 |

### 37.2 Decisiones (DECIDIDAS por el Owner el 2026-12-15: se aprobaron todas las recomendadas)

| ID | Pregunta | Alternativas | Impacto | Recomendación | Estado |
|---|---|---|---|---|---|
| D-SAL-01 | ¿Renombrar el archivo a `SSD-SAL-001_…`? | A) Renombrar ahora · B) Al aprobar · C) No renombrar nunca | Enlaces en otros docs | **B** (igual que D-CASH-16) | **DECIDIDA 2026-12-15: B** |
| D-SAL-02 | ¿Cómo se anula una venta? | A) Anular solo el mismo día de negocio, con `SALES_CANCEL` y motivo · B) Anular siempre, con autorización si pasó el día · C) No anular: solo devolución | Stock, caja, fiscal | **A** (el error de carga se corrige en el día; después es devolución) | **DECIDIDA 2026-12-15: A** |
| D-SAL-03 | ¿Cómo garantizar el número único? | A) Trigger en la base como `Pedido_numerar` + UNIQUE · B) UNIQUE + reintento en el servicio · C) Contador por negocio con `SELECT … FOR UPDATE` | Migración | **A** (ya probado con pedidos, un solo camino) | **DECIDIDA 2026-12-15: A** |
| D-SAL-04 | ¿Venta y cobro en un paso? | A) `POST /ventas` con `pagos[]` en una transacción · B) Mantener dos llamadas y mejorar el aviso · C) Dos llamadas con anulación automática si el cobro falla | Contrato aditivo | **A** | **DECIDIDA 2026-12-15: A** |
| D-SAL-05 | ¿Qué pasa con el saldo no cobrado? | A) Cliente identificado con cuenta corriente → deuda dentro del límite; consumidor final debe pagar todo · B) Nunca fiar desde el mostrador · C) Todo saldo genera deuda | Depende de D-CASH-09 y del SSD de Cuenta corriente | **A**, decidir junto con Cuenta corriente | **DECIDIDA 2026-12-15: A** |
| D-SAL-06 | ¿Descuento manual en el mostrador? | A) No (como hoy) · B) Con permiso nuevo `SALES_ADJUST` y tope % por negocio · C) Con autorización de Dueño/Encargado por PIN | Catálogo de permisos | **B** con tope por negocio | **DECIDIDA 2026-12-15: B** |
| D-SAL-07 | ¿Quién crea la venta de un pedido y cuándo se reconoce? (CON-015) | A) Al entregar, por comando de Ventas (hoy, al entregar, lo escribe Orders) · B) Al confirmar el pedido · C) Al cobrar | ADR-009 vs R8-ORD-002 C1 | **A** (ratifica OR-B4-056 y cierra CON-015) | **DECIDIDA 2026-12-15: A** |
| D-SAL-08 | ¿Cómo se cumple ADR-015 sin Billing? | A) Priorizar Billing (factura electrónica ARCA) antes de crecer · B) Marcar ventas «sin comprobante» y emitir en lote cuando exista Billing · C) Revisar ADR-015 para monotributistas | Legal | **B** como puente, con A en el roadmap | **DECIDIDA 2026-12-15: B** |
| D-SAL-09 | ¿Estados de devolución en la venta? | A) Derivados (no se guardan) · B) Guardados en `estado` · C) No mostrarlos | Lecturas | **A** | **DECIDIDA 2026-12-15: A** |
| D-SAL-10 | ¿Sigue el canal `mayorista` en el mostrador? | A) Quitarlo: el precio mayorista lo da el cliente (`esMayorista`) · B) Mantenerlo como etiqueta · C) Que fuerce precio mayorista | DTO | **A** (hoy no cambia el precio) | **DECIDIDA 2026-12-15: A** |
| D-SAL-11 | ¿Cuándo se emiten eventos para PI? | A) Con el `ProcessOutbox` de D2 · B) Backfill desde tablas hasta que exista D2 · C) Ambos | Arquitectura | **C** | **DECIDIDA 2026-12-15: C** |
| D-SAL-12 | ¿Unicidad de la clave de idempotencia de la venta? | A) Por negocio `(businessId, idempotencyKey)` · B) Global (hoy) · C) Con vencimiento | Migración | **A** (igual que `Pago`) | **DECIDIDA 2026-12-15: A** |
| D-SAL-13 | ¿Capturar eventos de UI (inicio/abandono de venta)? | A) Sí, agregados sin datos personales · B) No · C) Muestreo | Volumen | **A** | **DECIDIDA 2026-12-15: A** |
| D-SAL-14 | ¿Indicadores por vendedor? | A) Solo procesos, nunca ranking de personas (como D-CASH-20) · B) Ranking visible al Dueño · C) Ranking anónimo | Ético/legal | **A** | **DECIDIDA 2026-12-15: A** |

### 37.3 Forma de implementación (DECIDIDA por el Owner el 2026-12-16: se aprobaron todas las recomendadas)

Implementadas antes: D-SAL-03 (#537), D-SAL-04 (#538), D-SAL-02 (#539), D-SAL-10 (#540), D-SAL-12 (#541), D-SAL-09 (#543), D-SAL-07 (#544).

| ID | Opciones evaluadas | Forma aprobada | Requiere |
|---|---|---|---|
| D-SAL-08 | A) Campo de estado de comprobante en la venta · B) Lista aparte de ventas a facturar · C) Derivado de la ausencia de factura | **A**: `Venta` guarda el estado del comprobante (pendiente / emitido / no corresponde); toda venta nace pendiente; el panel cuenta las ventas sin factura | Migración (columna) |
| D-SAL-06 | A) Permiso nuevo solo para Dueño/Admin/Encargado + tope % · B) Igual, y el vendedor puede hasta el tope; por encima autoriza un encargado · C) Solo descuento sobre el total | **B**: permiso `SALES_ADJUST`, tope % por negocio en Ajustes; descuento por línea con motivo y auditoría | Permiso nuevo + migración (tope) |
| D-SAL-05 | A) Esperar al SSD de Cuenta corriente · B) Fiado ya, a deuda con límite · C) Bloquear el cierre con saldo sin cliente | **C ahora, A después**: una venta con saldo pendiente exige cliente identificado; el fiado completo se diseña con Cuenta corriente | Regla de validación |
| D-SAL-11 | A) Backfill desde tablas y después `ProcessOutbox` · B) Solo `ProcessOutbox` · C) Ambos en paralelo | **A**: primero reconstruir eventos desde las tablas existentes; emitir en línea cuando exista D2 | Sin migración en el paso 1 |
| D-SAL-13 | A) Totales agregados · B) Cada intento sin datos personales · C) Postergar | **C y después A**: se hace después de D-SAL-11, solo con totales por día y negocio | — |
| D-SAL-14 | A) Reportes por franja, medio y caja · B) A + alertas de proceso sin nombres · C) Bloqueo técnico de agrupar por vendedor | **B + C**: reportes y alertas de proceso, más una regla y un test que impiden rankings de personas | — |

Orden aprobado: D-SAL-08 → D-SAL-06 → D-SAL-05 (C) → D-SAL-11 (A) → D-SAL-14 → D-SAL-13.

## 38. Matriz de trazabilidad

| Regla | Proceso | Entidad | Endpoint | Vista | UAT / CA |
|---|---|---|---|---|---|
| BR-SAL-002 | PR-SAL-05 | Venta | POST /ventas/:id/anular | SAL-V05 | UAT-SAL-010 |
| BR-SAL-005 | PR-SAL-01 | VentaItem.origenPrecio | POST /ventas/cotizacion, /ventas | SAL-V01 | CA-V01-2 |
| BR-SAL-006 | PR-SAL-03 | Venta.medioPagoDescuento | POST /ventas/:id/pagos | SAL-V03 | UAT-SAL-011 |
| BR-SAL-009 | PR-SAL-01 | Lote (Inventory) | POST /ventas | SAL-V01 | UAT-SAL-001 |
| BR-SAL-010 | PR-SAL-01 | VentaItem.factor | POST /ventas | SAL-V01 | CA-V01-1 |
| BR-SAL-012 | PR-SAL-01/02 | Venta.numero | POST /ventas | SAL-V02/V04 | UAT-SAL-012 |
| BR-SAL-013 | PR-SAL-01 | Venta.idempotencyKey | POST /ventas | SAL-V01 | UAT-SAL-004, CA-V01-3 |
| BR-SAL-014 | PR-SAL-01/03 | Pago, MovimientoCaja | POST /ventas/:id/pagos | SAL-V01/V03 | CA-V01-4 |
| BR-SAL-017 | PR-SAL-04 | (derivado) | GET /ventas | SAL-V02/V04 | CA-V04-2 |
| BR-SAL-019 | PR-SAL-03 | Venta.estado | POST /ventas/:id/pagos | SAL-V03 | UAT-SAL-005 |
| BR-SAL-021/022 | PR-SAL-05 | Venta (anulación) | POST /ventas/:id/anular | SAL-V05 | UAT-SAL-010 |
| BR-SAL-023 | PR-SAL-08 | comprobanteFiscalId | — | SAL-V02 | — (D-SAL-08) |
| BR-SAL-024 | PR-SAL-07 | Deuda | POST /ventas | SAL-V06 | — (D-SAL-05) |
| BR-SAL-025 | todos | — | todos | todas | UAT-SAL-002/003 |
| BR-SAL-026 | todos | ProcessOutbox | — | SAL-V07 | UAT-SAL-007 |

Fuentes de v0.1 conservadas: Plan Maestro v1.0 (externo); Decision Register TO-BE v0.1; `05-ASIS/`; `END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`; invariantes INV-SALE-001..003, INV-ORD-003, INV-AR-002, INV-SEC-001..005, INV-EVT-002 (`MASTER-BUSINESS-INVARIANTS-MATRIX.md`); `ENTITY-OWNERSHIP-MATRIX.md`; ADR-009, ADR-011, ADR-012, ADR-015; R8-ORD-002 (G1, H1, I1, J1; C1 en conflicto, CON-015); OR-B4-034; SRC-COM-001 (Draft, referencia).

## 39. Diagramas de secuencia

### 39.1 Confirmar venta con cobro (TO-BE, D-SAL-04)

```mermaid
sequenceDiagram
    actor V as Vendedor
    participant UI as Panel
    participant API as SalesService
    participant INV as InventoryService
    participant CASH as cash-lock
    participant DB as PostgreSQL
    V->>UI: Cobrar
    UI->>API: POST /ventas {items, pagos[], idempotencyKey}
    API->>DB: buscar venta por clave
    alt ya existe
      DB-->>API: venta
      API-->>UI: misma venta
    else nueva
      API->>API: precios (bestLinePrice) y total
      API->>DB: BEGIN
      API->>DB: numero (trigger o UNIQUE)
      API->>DB: Venta + VentaItem
      API->>INV: deductStock por línea
      API->>CASH: lockOpenRegisterForCash (si efectivo)
      API->>DB: Pago(s) + MovimientoCaja
      API->>DB: AuditLog + ProcessOutbox
      API->>DB: COMMIT
      API-->>UI: 201 venta, saldo, vuelto
    end
    UI-->>V: Venta #N cobrada
```

### 39.2 Pedido entregado → venta (AS-IS / TO-BE)

```mermaid
sequenceDiagram
    actor R as Repartidor
    participant ORD as OrdersService
    participant SAL as SalesService
    participant DB as PostgreSQL
    R->>ORD: entregar con código
    ORD->>DB: BEGIN
    ORD->>DB: Pedido ENTREGADO
    alt AS-IS
      ORD->>DB: becomeSale: Venta + líneas, Pago.ventaId, AuditLog
    else TO-BE
      ORD->>SAL: recognizeFromOrder(tx, pedido)
      SAL->>DB: Venta + líneas, pagos, AuditLog, ProcessOutbox
    end
    ORD->>DB: COMMIT
```

### 39.3 Anular venta (PROPUESTO)

```mermaid
sequenceDiagram
    actor O as Dueño
    participant UI as Panel SAL-V05
    participant API as SalesService
    participant INV as InventoryService
    participant DB as PostgreSQL
    O->>UI: Anular con motivo
    UI->>API: POST /ventas/:id/anular {motivo}
    API->>API: SALES_CANCEL, CONFIRMADA, sin devoluciones, día de negocio
    API->>DB: BEGIN
    API->>DB: Venta ANULADA (quién, cuándo, motivo)
    API->>INV: reingreso de stock por línea
    API->>DB: reembolsos por medio y MovimientoCaja negativo (efectivo)
    API->>DB: AuditLog VENTA_ANULADA + ProcessOutbox SalesSaleVoided
    API->>DB: COMMIT
    API-->>UI: venta anulada
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Tipo | Contenido |
|---|---|---|
| [`SSD-SAL-001-bpmn/SSD-SAL-001-AS-IS-venta-mostrador.bpmn`](SSD-SAL-001-bpmn/SSD-SAL-001-AS-IS-venta-mostrador.bpmn) | Conceptual (AS-IS) | Venta de mostrador en dos llamadas con el camino «pago pendiente» |
| [`SSD-SAL-001-bpmn/SSD-SAL-001-TO-BE-venta.bpmn`](SSD-SAL-001-bpmn/SSD-SAL-001-TO-BE-venta.bpmn) | Conceptual (TO-BE) | Venta atómica con cobro, saldo a cuenta corriente, anulación y eventos |

Ambos son BPMN 2.0 con diagram interchange (`bpmndi`), abribles en bpmn.io/Camunda Modeler. Son modelos conceptuales, no ejecutables: el motor de procesos es decisión de Process Platform (D1/D2).

Diagramas Mermaid de este documento: Context Map (§8), clases (§18), ERD (§20), 2 máquinas de estado (§21), C4 Context/Container/Component (§22), mapa de navegación, journey, wireflow, estados de pantalla y secuencia (§27), 3 secuencias (§39).

---

## Anexo A — Gate de aprobación e implementación (conservado de v0.1 §15)

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones `D-SAL-NN` y aprobación explícita. Antes de implementar se requiere: impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, aislamiento por negocio, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola la implementación.
