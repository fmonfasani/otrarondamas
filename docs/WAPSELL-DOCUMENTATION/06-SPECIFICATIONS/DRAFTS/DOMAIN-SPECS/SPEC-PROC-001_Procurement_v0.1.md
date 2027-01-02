# WAPSELL — SPEC-PROC-001 → SSD-PROC-001
## Procurement (Compras) — Software Solution Design integral

| Campo | Valor |
|---|---|
| Identificador | `SPEC-PROC-001` (evolución SSD: `SSD-PROC-001`; el renombre del archivo se hace al aprobar el documento, D-PROC-01) |
| Dominio | Procurement (Compras): proveedores, catálogos por proveedor, órdenes de compra, recepción, documentos y pagos a proveedor, devoluciones |
| Versión | 0.2 (SSD integral) — sucede a 0.1 |
| Estado | **DRAFT** — las 22 decisiones `D-PROC-NN` fueron **APROBADAS** por el Owner el 2026-12-19 (§37.2); aprobación de diseño no equivale a implementación. El avance verificable por paso se mantiene en §37.3 |
| Fecha | 2026-12-16 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 + ADR-002, ADR-003, ADR-004, OR-B4-017; referencias de código a OR-B4-046, OR-B4-052, ADR-DAT-009 |
| Pedido del Owner | 2026-12-16: «hay que hacer un nuevo módulo compras, que dentro de compras tiene proveedores, catálogos por proveedores y demás», antes de Inventario y con salida a producción el 2027-01-01 |
| AS-IS | Reconciliación selectiva contra `main` `999c05ebf85f65129096743c8739bee048629e4f`, 2026-12-28. La verificación original del flujo base fue el 2026-12-16 sobre `299f86f`; no certifica todas las secciones |
| Documentos hermanos | `SPEC-INV-001` (stock, lotes), `SPEC-CAT-001` (producto, costo, precio sugerido), `SPEC-CASH-001` (caja, SSD), `SPEC-PAY-001` (pagos), `SPEC-ACC-001` (contabilidad), `SPEC-BIL-001` (comprobantes fiscales propios), `SPEC-PI-001` (Process Intelligence), `SPEC-SAL-001` (Ventas, SSD, formato de referencia) |

> Esta especificación define el comportamiento objetivo del dominio. Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues: cada decisión se implementa en su propio PR una vez elegida.

---

## 1. Identificación, versión y estado

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC de dominio inicial (16 secciones conceptuales + modelo lógico). El contenido válido se conserva en esta versión (§19.3, §21, Anexo A). |
| 0.2 | 2026-12-16 | Evolución a SSD integral con el skill `ssd-modulo`: AS-IS verificado en código, TO-BE del **módulo Compras** pedido por el Owner (proveedores, catálogos por proveedor, órdenes, recepción, facturas, pagos y devoluciones), 14 vistas, Process Intelligence, diagramas Mermaid y BPMN (`SSD-PROC-001-bpmn/`), 22 decisiones `D-PROC-NN`. |
| 0.3 | 2026-12-19 | El Owner aprueba las 22 decisiones con la alternativa recomendada («acepto las tres sugerencias», 2026-12-19 00:46 UTC). §37.2 pasa a APROBADA; §37.3 registra el avance. D-PROC-07: la salida de caja ya la implementó D-CASH-23 (#567). |
| 0.3.1 | 2026-12-21 | §37.3 al día con `main`: el paso 1b (#612) y el paso 3 (#611) figuraban como pendiente y en revisión, y ya están mergeados. Los pasos 4 a 8 siguen pendientes: no hay commits ni PRs abiertos de esos pasos. Solo cambia el estado de la tabla |
| 0.3.2 | 2026-12-28 | Reconciliación de §37.3 y §25 con los PRs #712, #715, #723, #725, #726, #727 mergeados y #729/#731 abiertos; se corrige el estado de aprobación de D-PROC-01..22 y se actualiza el baseline selectivo. No cambia código ni schema |

Estado del documento: DRAFT. Las 22 decisiones `D-PROC-NN` fueron aprobadas por el Owner el 2026-12-19; la aprobación del diseño no equivale a implementación. Las reglas que citan un ADR u Owner Ruling se rigen por esa fuente; las restantes se mantienen como diseño aprobado pendiente de implementación.

Hallazgo documental: el código cita **OR-B4-052** (datos fiscales del proveedor, código del proveedor, catálogo y sugerencia; `apps/api/prisma/schema.prisma` modelos `Proveedor` y `ProductoProveedor`, `apps/api/src/purchases/purchases.module.ts:12`) y **OR-B4-046** (costos de entrada, `purchases.service.ts:330`), pero `docs/` no contiene esos rulings (búsqueda sin resultados). Ver D-PROC-18.

## 2. Resumen ejecutivo

Compras registra **qué se le pide a cada proveedor, qué llegó, cuánto se le debe y cuánto se le pagó**, y mantiene el **catálogo de cada proveedor** (sus códigos, cajas, mínimos y costos). No es dueño del producto (Catalog), del stock (Inventory), de la caja (Cash) ni de la contabilidad (Accounting): los usa por contrato.

**Hoy (AS-IS):** el panel tiene una pantalla «Compras» con tres pestañas: compras, proveedores y sugerencia (`apps/wapsell-remix/app/routes/_business.panel.compras.tsx`, 906 líneas). Se da de alta un proveedor con CUIT validado, se le asocian productos con su código, caja, mínimo, múltiplo, costo y fecha de lista; se arma una orden en borrador (a mano o desde la sugerencia por stock mínimo), se emite y se recibe total o parcialmente. La recepción crea lotes, entra el stock, actualiza el último costo y el costo promedio del producto, propone precios a revisar y guarda el último costo del proveedor. La API además tiene pagos y devoluciones a proveedor, **sin pantalla**.

**Brechas principales** (detalle en §11.5 y §37):
1. **No se puede pagar una compra creada desde la API**: el saldo nace en 0 y el pago se rechaza por «supera el saldo» (inferido del código; se confirma con un test en el PR de D-PROC-04).
2. **No hay cancelar, editar ni cerrar** una orden; `EstadoCompra` no tiene `CANCELADA` ni `CERRADA` (D-PROC-09).
3. **La orden no tiene número** para hablar con el proveedor (D-PROC-03).
4. **Plata en coma flotante** y validaciones de saldo y de pendiente **fuera de la transacción**, sin idempotencia (D-PROC-13, D-PROC-14).
5. **Pagar en efectivo no mueve la caja** y el medio de pago es texto libre (D-PROC-07).
6. **La devolución al proveedor no baja la deuda** (D-PROC-08).
7. **No existe la factura del proveedor** ni el vencimiento del pago, aunque las columnas están (`numeroFactura`, `fechaVencimientoPago` sin uso) (D-PROC-05, D-PROC-20).
8. **El catálogo del proveedor se carga producto por producto**: no hay importación de su lista de precios ni comparación entre proveedores (D-PROC-11, D-PROC-12).
9. **Auditoría mínima** (solo costos) y **cero eventos de proceso** (D-PROC-16, D-PROC-17).

**TO-BE:** un **módulo Compras** con secciones propias (Órdenes, Proveedores, Catálogos, Recepciones, Facturas y pagos, Devoluciones, Sugerencia), orden numerada y cancelable, recepción idempotente, deuda con el proveedor que nace al recibir y se ajusta con su factura y sus notas de crédito, pago que mueve la caja cuando es en efectivo, importación de listas de precios con revisión, comparación de proveedores y eventos `Purchases*` para PI.

## 3. Contexto del negocio

Wapsell es un ERP SaaS multi-tenant para comercios chicos de Argentina. Otra Ronda Más compra a distribuidoras y mayoristas que mandan **listas de precios** (planillas o PDF) con su propio código, venden por **caja** (x6, x12, x24), exigen **pedido mínimo** y cobran a **plazo** (contado, 15, 30 días). La mercadería llega con **remito** o **factura**, a veces incompleta; lo que no llega se reclama o se da por perdido. Al proveedor se le paga en efectivo de la caja, por transferencia o con cheque.

Analogía para el Owner: la **orden de compra** es la nota de pedido que se le manda al proveedor; la **recepción** es contar lo que bajó del camión; la **factura del proveedor** es lo que dice que le debemos; el **pago** salda esa deuda; la **devolución** es lo que se le manda de vuelta y espera una **nota de crédito**. El **catálogo del proveedor** es su lista de precios, traducida a nuestros productos.

## 4. Problema y objetivos

**Problema.** El ciclo «pedir → recibir» funciona; el ciclo «deber → pagar» no está cerrado (no se puede pagar, no hay factura, no hay vencimientos, la devolución no descuenta) y el catálogo del proveedor no escala a una lista de cientos de productos.

| ID | Objetivo | Medida |
|---|---|---|
| OBJ-PROC-01 | Saber cuánto se le debe a cada proveedor y cuándo vence | Saldo por proveedor = Σ recibido valorizado − pagos − créditos, con 0 diferencias en conciliación |
| OBJ-PROC-02 | No recibir ni pagar dos veces por un reintento | 100 % de recepciones y pagos con `idempotencyKey` devuelven el mismo resultado |
| OBJ-PROC-03 | Caja que cuadra | 0 pagos en efectivo sin movimiento de caja |
| OBJ-PROC-04 | Cargar la lista de un proveedor en minutos | Importar una lista de 500 renglones con emparejamiento automático ≥ 80 % por código o GTIN |
| OBJ-PROC-05 | Comprar al mejor proveedor vigente | La sugerencia muestra el costo por unidad base de cada proveedor del producto y la antigüedad de su lista |
| OBJ-PROC-06 | Corregir sin borrar | Toda corrección queda como cancelación, cierre con faltante, devolución o ajuste trazable |

## 5. Alcance funcional y exclusiones

**Incluye (TO-BE del módulo Compras):**

| Sección del módulo | Capacidad | Estado |
|---|---|---|
| Proveedores | Alta, edición, baja lógica, datos fiscales (CUIT, condición de IVA), plazo de pago, contacto | EXISTENTE (sin baja lógica: PROPUESTO D-PROC-15) |
| Catálogos por proveedor | Producto ↔ proveedor con código, caja, mínimo, múltiplo, costo, fecha de lista, habitual | EXISTENTE |
| Catálogos por proveedor | Importar lista de precios (planilla) con emparejamiento y revisión | PROPUESTO (D-PROC-11) |
| Catálogos por proveedor | Comparar proveedores de un producto | PROPUESTO (D-PROC-12) |
| Órdenes de compra | Borrador, emitir, recibir total/parcial | EXISTENTE |
| Órdenes de compra | Número, editar borrador, cancelar, cerrar con faltante | PROPUESTO (D-PROC-03, D-PROC-09) |
| Sugerencia de compra | Por stock mínimo, agrupada por proveedor habitual, respeta caja/mínimo/múltiplo | EXISTENTE |
| Recepción | Lotes, vencimiento, costos, precios a revisar | EXISTENTE (idempotencia y concurrencia: PROPUESTO D-PROC-13) |
| Facturas del proveedor | Documento (factura, remito, nota de crédito/débito) ligado a compras | PROPUESTO (D-PROC-05) |
| Pagos a proveedor | Pago por compra, medio, referencia | EXISTENTE en API, **roto** (saldo 0) y sin pantalla |
| Pagos a proveedor | Pago en efectivo desde la caja | PROPUESTO (D-PROC-07) |
| Pagos a proveedor | Cuenta corriente del proveedor (pago aplicado a varias compras) | PROPUESTO (D-PROC-06) |
| Devoluciones a proveedor | Salida de stock por lote | EXISTENTE en API, sin pantalla |
| Devoluciones a proveedor | Efecto en la deuda | PROPUESTO (D-PROC-08) |
| A pagar | Vencimientos por proveedor | PROPUESTO (D-PROC-20) |

**Excluye:** el motor BPMN (por indicación del Owner, nada del motor hasta que lo pida; los BPMN de este documento son conceptuales, `isExecutable="false"`); aprobación por montos (D-PROC-10 propone no tenerla para el 1/1); compras en moneda extranjera (D-PROC-22); integración automática con sistemas de proveedores; retenciones y percepciones impositivas (requieren validación contable, SPEC-ACC-001); emisión de comprobantes fiscales propios (Billing); asientos contables (Accounting consume eventos).

## 6. Actores, roles y permisos

| Actor | Rol (plantilla) | Permisos canónicos relevantes | Qué hace en Compras |
|---|---|---|---|
| Dueño / Admin | OWNER / ADMIN | todos | Todo; decide proveedor habitual, cancela, cierra con faltante |
| Encargado de compras | `GERENTE_COMPRAS` (`apps/api/src/authorization/role-templates.ts:48`) | CATALOG_VIEW, INVENTORY_VIEW, PURCHASES_VIEW, PURCHASES_MANAGE, REPORTS_VIEW, MESSAGING_USE, AUDIT_VIEW_OWN | Proveedores, catálogos, órdenes, recepción, facturas, pagos, devoluciones |
| Repositor / depósito | rol con INVENTORY_* | INVENTORY_VIEW (+ PURCHASES_RECEIVE PROPUESTO, D-PROC-10) | Recibir mercadería sin ver pagos |
| Cajero | rol con CASH_* | CASH_OPERATE | Ve el egreso del pago en efectivo en su caja (D-PROC-07) |
| Proveedor | externo | ninguno | No usa el sistema; recibe la orden por WhatsApp o mail (fuera de alcance) |
| Sistema | — | — | Sugerencia, recálculo de saldos, eventos |

**Permisos EXISTENTES:** `PURCHASES_VIEW` (lecturas), `PURCHASES_MANAGE` (escrituras; legado `compras.gestionar`, `apps/api/src/authorization/canonical-permissions.ts:227`). Cada escritura lleva `@RequirePermission('compras.gestionar')` + `@CanonicalPermission('PURCHASES_MANAGE')` (`purchases.controller.ts:58-159`, `supplier-products.controller.ts:48-79`).

**Permisos PROPUESTOS** (requieren alta en el catálogo canónico y en la matriz Rol→Permiso, OR-B4-007): `PURCHASES_RECEIVE` (recibir sin gestionar), `PURCHASES_PAY` (pagar a proveedor; segregación de funciones entre quien compra y quien paga). `PURCHASE_APPROVE` de v0.1 queda PENDIENTE (D-PROC-10).

## 7. Contexto del dominio y DDD

**Agregados:**
- **Proveedor** (raíz): datos fiscales y comerciales, estado activo/inactivo. Invariante: CUIT con dígito verificador válido y único por negocio (PROPUESTO: hoy solo se valida el dígito, `apps/api/src/purchases/cuit.ts`).
- **Catálogo del proveedor** (entidad `ProductoProveedor` dentro del límite del proveedor): a lo sumo un proveedor habitual por producto (`supplier-products.service.ts:136-140`).
- **Orden de compra** (`Compra` + `CompraItem`, raíz): estado, líneas en unidad base con su presentación congelada, cantidades pedidas y recibidas, saldo.
- **Recepción** (`RecepcionCompra`): hecho inmutable; genera lotes y entradas de stock por contrato con Inventory.
- **Documento del proveedor** (PROPUESTO): factura, remito, nota de crédito o débito.
- **Pago a proveedor** (`PagoProveedor`): hecho inmutable; se corrige con un pago inverso, no editando.
- **Devolución a proveedor** (`DevolucionProveedor` + ítems): hecho inmutable; salida de stock por lote.

**Lenguaje ubicuo:** ver §10.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
    subgraph PROC[Procurement - Compras]
      SUP[Proveedores]
      SCAT[Catálogos por proveedor]
      PO[Órdenes de compra]
      REC[Recepción]
      DOC[Documentos del proveedor]
      PAYS[Pagos a proveedor]
      RET[Devoluciones]
    end
    CAT[Catalog\nproducto, presentación,\ncosto y precio sugerido]
    INV[Inventory\nlotes y movimientos]
    CASH[Cash\ncaja y movimientos]
    ACC[Accounting]
    PI[Process Intelligence]
    TEN[Tenancy / IAM]
    SCAT -- "referencia productoId (Customer/Supplier)" --> CAT
    REC -- "applyEntryCosts (hoy llamada directa)" --> CAT
    REC -- "crea Lote y MovimientoStock (hoy escritura directa)" --> INV
    RET -- "salida por lote (hoy escritura directa)" --> INV
    PAYS -. "egreso en efectivo (PROPUESTO D-PROC-07)" .-> CASH
    PO -. "eventos Purchases* (PROPUESTO)" .-> PI
    PAYS -. "eventos (PROPUESTO)" .-> ACC
    TEN -- "businessId, permisos (Conformist)" --> PROC
```

| Relación | Tipo | AS-IS | TO-BE |
|---|---|---|---|
| Procurement → Catalog | Customer/Supplier | `applyEntryCosts` de `catalog/product-cost` dentro de la transacción de recepción (`purchases.service.ts:332`) | Igual (llamada de servicio en la misma transacción, contrato documentado) |
| Procurement → Inventory | Customer/Supplier | **Escritura directa** de `Lote` y `MovimientoStock` (`purchases.service.ts:357-380`, devoluciones `:640-650`) | Servicio de Inventory `registerEntry` / `registerExit` invocado en la misma transacción (D-PROC-19) |
| Procurement → Cash | Customer/Supplier | ninguna | `CashMovements.registerOutflow` en la transacción del pago en efectivo (D-PROC-07) |
| Procurement → PI / Accounting | Publisher | ninguna | Outbox `Purchases*` (D-PROC-16) |
| Tenancy → Procurement | Conformist | `CompanyScopedPrismaService.forCompany(businessId)` + claves compuestas `[businessId, id]` | Igual |

## 9. Dependencias con otros dominios

| Dominio | Qué necesita Compras | Bloquea el 1/1 |
|---|---|---|
| Catalog | Producto, presentación (factor), unidad base, costo último/promedio, precio sugerido | No (EXISTENTE) |
| Inventory | Lote, entrada y salida por lote, reservas para no devolver lo reservado | No (EXISTENTE por escritura directa) |
| Cash (SSD-CASH-001) | Egreso de caja tipificado y caja abierta | Sí para D-PROC-07 |
| Accounting | Consumir eventos para asientos (deuda con proveedor, pago, IVA crédito) | No (post 1/1) |
| Billing | Ninguna (los comprobantes del proveedor no son comprobantes propios) | No |
| PI | Event log | No (backfill hasta D2) |

## 10. Glosario

| Término | Definición |
|---|---|
| Proveedor | Empresa o persona a la que el negocio le compra. Tiene CUIT, condición de IVA y plazo de pago. |
| Catálogo del proveedor | Conjunto de productos del negocio que ese proveedor vende, con su código, su caja, su mínimo, su múltiplo, su costo y la fecha de su lista. |
| Lista de precios | Archivo que manda el proveedor con sus productos y costos; se **importa** al catálogo del proveedor. |
| Proveedor habitual | El proveedor por defecto de un producto; la sugerencia agrupa por él. Uno por producto. |
| Orden de compra (OC) | Pedido al proveedor (`Compra`). Nace en borrador. |
| Emitir | Pasar la OC de borrador a emitida: ya se le pidió al proveedor. |
| Recepción | Registro de lo que llegó. Puede ser parcial. Crea lotes y entra el stock. |
| Cerrar con faltante | Dar por terminada una OC parcialmente recibida: lo que no llegó no se espera más. |
| Factura del proveedor | Documento del proveedor que fija el importe adeudado. |
| Nota de crédito (NC) | Documento del proveedor que baja la deuda (por devolución, bonificación o error). |
| Saldo | Lo que se le debe al proveedor por una OC (o por todas, en su cuenta). |
| Caja / presentación / factor | Forma de venta del proveedor (caja x12); el factor convierte a unidad base. |
| Unidad base | La unidad en la que se lleva el stock del producto (unidad, kg, litro). |
| Precio a revisar | Precio de venta sugerido cuando cambió el costo; lo decide una persona (D10 de OR-B4-046). |

## 11. Procesos AS-IS (verificados en código)

Rutas relativas a `apps/api/src/purchases/` salvo indicación. Controladores con `ApprovedDossierGuard` y contexto de negocio resuelto en el servidor; todas las consultas pasan por `CompanyScopedPrismaService.forCompany(businessId)`.

### 11.1 PR-PROC-01 AS-IS — Alta y edición de proveedor

1. Panel, pestaña «Proveedores», intent `createSupplier` (`_business.panel.compras.tsx:116`) → `POST /proveedores` (`purchases.controller.ts:58-63`, PURCHASES_MANAGE).
2. `createSupplier` (`purchases.service.ts:102-117`): normaliza el CUIT a 11 dígitos y valida el verificador (`supplierTaxData`, `:24-35`, `cuit.ts`); un CUIT vacío lo borra. Guarda `nombre`, `email`, `telefono`, `direccion`, `cuit`, `condicionIva`, `plazoPagoDias`.
3. Unicidad: `@@unique([businessId, nombre])` (`schema.prisma`, modelo `Proveedor`). El CUIT **no** es único por negocio. El manejo de un nombre repetido (error P2002) no está traducido en este servicio: **no verificado** qué respuesta recibe el panel.
4. Edición: `PATCH /proveedores/:id` → `updateSupplier` (`:119-128`). No hay baja: el proveedor no tiene estado.
5. Auditoría: ninguna.

### 11.2 PR-PROC-02 AS-IS — Catálogo del proveedor

1. Ficha del proveedor (pestaña «Proveedores», `?p=<id>`) → `GET /proveedores/:id/productos` (`supplier-products.controller.ts:42-46`). Tabla: Su código, Se compra por, Costo, Lista, Última compra, Habitual.
2. Guardar un producto del proveedor: intent `saveSupplierProduct` (`_business.panel.compras.tsx:129`) → `PUT /proveedores/:id/productos/:productoId` → `save` (`supplier-products.service.ts:90-158`): upsert de `ProductoProveedor` con `codigoProveedor`, `costoUnitario` (por unidad base), `presentacionId` (la caja), `pedidoMinimo`, `multiplo`, `listaFecha`, `habitual`. Si se marca habitual, en la misma transacción desmarca al habitual anterior del producto (`:135-140`).
3. Quitar: `DELETE /proveedores/:id/productos/:productoId` → `remove` (`:160-169`).
4. La recepción actualiza sola el costo del proveedor y `ultimaCompra`; el primer proveedor que entrega un producto queda habitual (`recordSupplierCosts`, `purchases.service.ts:37-77`).
5. No hay importación de lista ni comparación entre proveedores. `p39-importacion-mercaderia` importa **productos** desde planilla, no la lista de un proveedor.

### 11.3 PR-PROC-03 AS-IS — Sugerencia de compra

1. Pestaña «Sugerencia» → `GET /sugerencia-compra` (`supplier-products.controller.ts:71-75`) → `suggestion` (`supplier-products.service.ts:171-220`): productos con disponible bajo el mínimo, agrupados por proveedor habitual (sin habitual: grupo aparte).
2. Cantidad sugerida en unidad base: `max(1, ceil(mínimo × 2 − disponible))` (`:14`). En la caja del proveedor: `purchaseQuantity` redondea a cajas, al múltiplo y al mínimo (`:28-30`).
3. «Armar orden»: intent `draftFromSuggestion` → `POST /sugerencia-compra/orden` → `draftFromSuggestion` (`:222-263`): costo de la caja = costo del proveedor (o del producto) × factor, redondeado a 4 decimales en `number`; delega en `createPurchase`.

### 11.4 PR-PROC-04 AS-IS — Orden de compra: crear y emitir

1. Intent `createPurchase` (`_business.panel.compras.tsx:156`; opción de emitir en el mismo envío) → `POST /compras` (`purchases.controller.ts:92-101`).
2. `createPurchase` (`purchases.service.ts:169-236`): valida proveedor y productos del negocio; **permite el mismo producto en dos líneas** (TODO en `:161`); `total = Σ cantidadPedida × costoUnitario` en **`number` de JavaScript** (`:186-189`); cada línea pasa a unidad base con `lineInBaseUnits` y su costo se divide por el factor con `Prisma.Decimal` redondeado a 4 (`:199-221`). Crea `Compra` en `BORRADOR` **sin `saldo`** (queda en el default 0, `schema.prisma` `Compra.saldo @default(0)`), sin número y sin fecha de vencimiento.
3. Emitir: intent `issue` → `POST /compras/:id/emitir` → `issuePurchase` (`:245-254`): solo `BORRADOR → EMITIDA`.
4. No existe editar el borrador, cancelar ni cerrar. Auditoría: ninguna.

### 11.5 PR-PROC-05 AS-IS — Recepción

1. Intent `receive` (`_business.panel.compras.tsx:174`) → `POST /compras/:id/recepciones` (`purchases.controller.ts:111-126`).
2. `receivePurchase` (`purchases.service.ts:277-412`): la compra debe estar `EMITIDA` o `RECEPCION_PARCIAL` (`:284`); por ítem verifica que pertenezca a la compra y que lo recibido no supere lo pendiente (`:296-300`) y que un producto con control de vencimiento traiga fecha (`:315`). **Estas validaciones se hacen antes de abrir la transacción**.
3. En una `$transaction` (`:321-403`): crea `RecepcionCompra`; `applyEntryCosts` (último costo, costo promedio, precio sugerido) y auditoría de costos (`:332-344`); `recordSupplierCosts` (`:347-352`); por ítem crea un `Lote` (nombre por defecto `REC-AAAAMMDD-XXXXXX`, `:361`), un `MovimientoStock` `Entrada`/`Compra` con el costo de la línea (ADR-DAT-009) e incrementa `cantidadRecibida` (`:355-386`); recalcula el estado a `RECIBIDA` o `RECEPCION_PARCIAL` (`:388-389`, `:414-420`). Devuelve la recepción y `preciosARevisar`.
4. Un número de lote repetido para el mismo producto devuelve 409 (`:405-410`; test `purchases.service.spec.ts`).
5. No hay clave de idempotencia: un doble envío crea dos recepciones si la primera no terminó antes de la validación de la segunda.

### 11.6 PR-PROC-06 AS-IS — Pago a proveedor (sin pantalla)

1. `POST /compras/:id/pagos` (`purchases.controller.ts:134-149`) → `createPayment` (`purchases.service.ts:438-476`).
2. `currentBalance = Number(purchase.saldo ?? purchase.total)` (`:445`). Como `saldo` es `Decimal @default(0)` y nunca se escribe al crear la compra, vale 0 y `?? total` no actúa: **cualquier monto > 0,001 se rechaza** con «El monto supera el saldo pendiente ($0.00)» (`:446-450`). Inferencia por lectura de código, no ejecutada; el test `b3-provider-payment-return-characterization` siembra `saldo` a mano y por eso no lo detecta; ningún test paga una compra creada por la API.
3. Si pasara: crea `PagoProveedor` con `medioPago` **texto libre** (`dto/create-supplier-payment.dto.ts`) y recalcula `totalPagado` y `saldo` con aritmética `number` (`:467-471`), con la lectura del saldo **fuera** de la transacción.
4. Un pago en efectivo no toca la caja: `MovimientoCaja` no se escribe (los egresos manuales son `Egreso`, `Gasto`, `Retiro`, `apps/api/src/cash-register/cash-register.service.ts:32`).
5. Sin idempotencia ni auditoría.

### 11.7 PR-PROC-07 AS-IS — Devolución a proveedor (sin pantalla)

1. `POST /compras/:id/devoluciones` (`purchases.controller.ts:157-171`) → `createReturn` (`purchases.service.ts:502-660`).
2. En una transacción: resuelve el lote de cada ítem entre las entradas de esta compra (primero el que vence antes) o toma el `loteId` indicado, sin tocar lo reservado (`:540-600`); descuenta el lote con `updateMany … cantidad gte` (`:625-636`) y crea `MovimientoStock` `Salida`/`Devolucion` (`:638-650`).
3. **No baja la deuda**: el comentario (`:496-500`) dice que el crédito se negocia con el proveedor fuera del sistema.

### 11.8 Hallazgos AS-IS

| # | Hallazgo | Evidencia | Severidad | Decisión |
|---|---|---|---|---|
| H-01 | Una compra creada por la API no se puede pagar (saldo 0) | `purchases.service.ts:228-236`, `:445-450`; `Compra.saldo @default(0)` | **Alta** (inferido, a confirmar con test) | D-PROC-04 |
| H-02 | Total, saldo y pagos en `number` (coma flotante) | `:186-189`, `:467-471`; `draftFromSuggestion` `:250-253` | Media | D-PROC-14 |
| H-03 | Validación de pendiente y de saldo fuera de la transacción | `:290-320`, `:445` | Media (carrera con doble envío) | D-PROC-13 |
| H-04 | Sin idempotencia en recepción ni pago | DTOs sin `idempotencyKey` | Media | D-PROC-13 |
| H-05 | La OC no tiene número | modelo `Compra` | Media | D-PROC-03 |
| H-06 | No se puede cancelar, editar ni cerrar con faltante | `EstadoCompra` = BORRADOR, EMITIDA, RECEPCION_PARCIAL, RECIBIDA | Alta (operativa) | D-PROC-09 |
| H-07 | Pago en efectivo no mueve la caja; medio de pago libre | `cash-register.service.ts:32`; DTO | Alta (caja no cuadra) | D-PROC-07 |
| H-08 | Devolución no baja la deuda | `:496-500` | Media | D-PROC-08 |
| H-09 | `numeroFactura` y `fechaVencimientoPago` existen sin uso | grep en `apps/api/src` y panel sin resultados | Media | D-PROC-05, D-PROC-20 |
| H-10 | Producto repetido en dos líneas | TODO `:161` | Baja | BR-PROC-012 |
| H-11 | Proveedor sin baja lógica; CUIT no único | modelo `Proveedor` | Baja | D-PROC-15 |
| H-12 | `ProductoProveedor` único por `(productoId, proveedorId)` sin `businessId` ni `[businessId, id]` | modelo `ProductoProveedor` | Baja (ids UUID; inconsistencia con el patrón de claves compuestas) | D-PROC-21 |
| H-13 | Compras escribe tablas de Inventory (`Lote`, `MovimientoStock`) | `:357-381`, `:625-650` | Media (límite de dominio) | D-PROC-19 |
| H-14 | Auditoría solo de costos | `recordAuditMany` `:344` | Media | D-PROC-17 |
| H-15 | Pagos y devoluciones sin pantalla | `_business.panel.compras.tsx` intents `:116-174` | Alta (no usable) | D-PROC-02 |
| H-16 | OR-B4-052 y OR-B4-046 citados en código, ausentes en `docs/` | búsqueda en `docs/` | Documental | D-PROC-18 |
| H-17 | Listados sin paginación | `listPurchases` `:130-136`, `listSuppliers` `:97-100` | Baja hoy | BR-PROC-030 |
| H-18 | `CuentaCorriente` y `Deuda` existen en el schema (de clientes) sin servicio; no sirven para proveedores | `schema.prisma:475`, `:492` | Informativo | D-PROC-06 |
| H-19 | v0.1 proponía `PENDING_APPROVAL/APPROVED`; el código no tiene aprobación | §21 | Conflicto documental | D-PROC-10 |
| H-20 | v0.1 §17.3 tenía viñetas de la plantilla de Reporting (métricas, dashboards) que no aplican a Compras | v0.1 §17.3 | Documental | Retiradas en v0.2 |

## 12. Procesos TO-BE

### 12.1 PR-PROC-01 TO-BE — Proveedor

Alta con CUIT válido y **único por negocio** (si ya existe, se ofrece abrir el existente); baja lógica (`activo=false`): no aparece para nuevas órdenes ni en la sugerencia, conserva su historia; reactivar. Auditoría de alta, edición, baja y reactivación (D-PROC-15, D-PROC-17).

### 12.2 PR-PROC-02 TO-BE — Catálogo del proveedor

Además de la carga manual: **importar la lista del proveedor** (planilla CSV/XLSX) → mapear columnas (código, descripción, GTIN, caja, costo) → el sistema empareja con productos del negocio por código del proveedor ya conocido, luego GTIN, luego nombre (sugerencia, nunca automático) → la persona revisa: nuevos vínculos, cambios de costo (con % de variación) y renglones sin emparejar → **Aplicar**: actualiza costo y `listaFecha` en una transacción, deja renglones sin producto en espera y registra la importación (D-PROC-11). **Comparar proveedores** de un producto: costo por unidad base, fecha de lista, mínimo, último costo pagado, habitual (D-PROC-12).

### 12.3 PR-PROC-03 TO-BE — Sugerencia

Igual que hoy, más: muestra el costo del habitual y el más barato vigente (lista de ≤ 90 días; Owner, 2026-12-28) cuando difieren; excluye proveedores inactivos; permite cambiar el proveedor de una línea antes de armar la orden.

### 12.4 PR-PROC-04 TO-BE — Orden de compra

`BORRADOR` editable (líneas, cantidades, costos, fecha esperada) y cancelable; al emitir recibe **número correlativo por negocio** (`OC-000123`, D-PROC-03) y se puede compartir (texto para WhatsApp/mail, fuera de alcance el envío); `EMITIDA` se puede cancelar si no tiene recepciones; `RECEPCION_PARCIAL` se puede **cerrar con faltante** con motivo (D-PROC-09). Total y costos en `Decimal` (D-PROC-14). Un producto aparece una sola vez por orden (BR-PROC-012).

### 12.5 PR-PROC-05 TO-BE — Recepción

Comando idempotente con `idempotencyKey`; dentro de la transacción toma la compra con bloqueo de fila, revalida estado y pendientes, crea recepción, entradas de stock **a través del servicio de Inventory** (D-PROC-19), costos (Catalog), y **suma a la deuda lo recibido valorizado al costo de la línea** (D-PROC-04). Opcionalmente adjunta el remito o la factura en el mismo paso.

### 12.6 PR-PROC-06 TO-BE — Factura del proveedor

Registrar un documento del proveedor (factura A/B/C, remito, nota de crédito, nota de débito) con número, fecha, vencimiento (por defecto fecha + `plazoPagoDias`), importe y compras que cubre. Si el importe difiere de lo recibido valorizado, la diferencia queda como **ajuste** con motivo (precio distinto, bonificación, flete) y cambia el saldo (D-PROC-05, D-PROC-20).

### 12.7 PR-PROC-07 TO-BE — Pago a proveedor

Pago idempotente, medio tipificado (`EFECTIVO`, `TRANSFERENCIA`, `CHEQUE`, `OTRO`); en efectivo exige caja abierta y registra el egreso `PagoProveedor` en la misma transacción (D-PROC-07); recalcula el saldo con `Decimal` dentro de la transacción; nunca supera el saldo. Para el 1/1, pago **por orden**; después, pago a la **cuenta del proveedor** imputado a sus órdenes por vencimiento (D-PROC-06).

### 12.8 PR-PROC-08 TO-BE — Devolución a proveedor

Igual que hoy en stock (vía Inventory), más: baja el saldo de la orden por lo devuelto valorizado al costo de la línea, y queda esperando la nota de crédito del proveedor, que se registra como documento y ajusta la diferencia si la hay (D-PROC-08).

### 12.9 PR-PROC-09 TO-BE — A pagar

Vista de órdenes con saldo, por proveedor y vencimiento (vencido, esta semana, más adelante) (D-PROC-20).

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Disparador | Resultado | AS-IS | TO-BE |
|---|---|---|---|---|---|
| PR-PROC-01 | Gestionar proveedor | Persona | Proveedor activo con datos fiscales | EXISTENTE | + baja lógica, CUIT único, auditoría |
| PR-PROC-02 | Mantener catálogo del proveedor | Persona o lista recibida | Vínculos producto↔proveedor con costo vigente | EXISTENTE (manual) | + importar lista, comparar |
| PR-PROC-03 | Sugerir compra | Persona | Borrador de orden por proveedor | EXISTENTE | + proveedor más barato |
| PR-PROC-04 | Ciclo de la orden de compra | Persona o sugerencia | Orden recibida, cerrada o cancelada | Parcial | Completo |
| PR-PROC-05 | Recibir mercadería | Llega el camión | Stock, lotes, costos, deuda | EXISTENTE (sin deuda) | Idempotente + deuda |
| PR-PROC-06 | Registrar documento del proveedor | Llega la factura o NC | Deuda ajustada y vencimiento | No existe | PROPUESTO |
| PR-PROC-07 | Pagar al proveedor | Vencimiento o decisión | Saldo bajado; caja si es efectivo | Roto | PROPUESTO |
| PR-PROC-08 | Devolver al proveedor | Mercadería fallada o vencida | Stock bajado, deuda bajada, NC esperada | Parcial | PROPUESTO |
| PR-PROC-09 | Controlar lo que hay que pagar | Diario | Lista de vencimientos | No existe | PROPUESTO |

Subprocesos: SP-PROC-01 emparejar renglón de lista con producto; SP-PROC-02 convertir caja a unidad base (`lineInBaseUnits`, EXISTENTE); SP-PROC-03 valorizar recepción; SP-PROC-04 elegir lote para devolver (EXISTENTE); SP-PROC-05 registrar egreso de caja (Cash).

## 14. Casos de uso y escenarios

| ID | Caso de uso | Actor | Escenario principal | Alternativos / excepciones |
|---|---|---|---|---|
| UC-PROC-01 | Dar de alta un proveedor | Encargado | Carga nombre y CUIT → guardado | CUIT inválido; CUIT ya existe (abrir el existente); nombre repetido |
| UC-PROC-02 | Dar de baja / reactivar proveedor | Dueño | Baja con motivo → no aparece en nuevas órdenes | Tiene órdenes abiertas: aviso, se permite |
| UC-PROC-03 | Asociar producto a proveedor | Encargado | Elige producto, caja, código, costo → guardado | Caja de otro producto; costo ≤ 0 |
| UC-PROC-04 | Importar lista de precios | Encargado | Sube planilla → mapea → revisa → aplica | Archivo ilegible; columnas faltantes; renglones sin emparejar; costo con variación > umbral (se resalta) |
| UC-PROC-05 | Comparar proveedores de un producto | Encargado | Abre comparación → marca habitual | Sin proveedores; lista vieja |
| UC-PROC-06 | Armar orden desde la sugerencia | Encargado | Elige grupo → ajusta → arma borrador | Producto sin proveedor; proveedor inactivo |
| UC-PROC-07 | Crear y editar orden | Encargado | Elige proveedor, agrega líneas → guarda borrador | Producto repetido; presentación ajena |
| UC-PROC-08 | Emitir orden | Encargado | Emitir → número asignado | Estado no BORRADOR; sin líneas |
| UC-PROC-09 | Cancelar orden | Encargado | Cancelar con motivo | Ya tiene recepciones (debe cerrar con faltante) |
| UC-PROC-10 | Recibir mercadería | Encargado / repositor | Carga cantidades, lotes, vencimientos → confirma | Más de lo pendiente; sin vencimiento; lote repetido; doble envío (misma respuesta) |
| UC-PROC-11 | Cerrar con faltante | Encargado | Cerrar con motivo → saldo queda por lo recibido | Nada recibido (debe cancelar) |
| UC-PROC-12 | Registrar factura del proveedor | Encargado | Carga tipo, número, fecha, importe → vencimiento calculado | Número repetido para el proveedor; importe distinto (ajuste con motivo) |
| UC-PROC-13 | Pagar al proveedor | Encargado / Dueño | Elige orden, medio, monto → pago | Supera saldo; efectivo sin caja abierta; doble envío |
| UC-PROC-14 | Devolver al proveedor | Encargado | Elige ítems y motivo → devolución | Más de lo disponible; lote reservado |
| UC-PROC-15 | Ver lo que hay que pagar | Dueño | Abre «A pagar» | Sin deudas |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios de aceptación |
|---|---|---|
| US-PROC-01 | Como encargado quiero un módulo Compras con secciones para proveedores, catálogos y órdenes, para encontrar todo en un lugar | Menú «Compras» con Órdenes, Proveedores, Catálogos, Recepciones, Facturas y pagos, Devoluciones, Sugerencia; cada sección con su ruta (D-PROC-02) |
| US-PROC-02 | Como encargado quiero importar la lista de mi proveedor para no cargar 500 costos a mano | Dado un CSV/XLSX con código y costo, cuando lo aplico, se actualizan los costos emparejados y su fecha de lista; los no emparejados quedan listados |
| US-PROC-03 | Como encargado quiero ver qué proveedor me lo deja más barato | La comparación muestra costo por unidad base y antigüedad de la lista de cada proveedor del producto |
| US-PROC-04 | Como encargado quiero que la orden tenga número | Al emitir, la orden muestra `OC-NNNNNN` único y correlativo en el negocio |
| US-PROC-05 | Como encargado quiero cancelar una orden mal hecha | Un borrador o una orden emitida sin recepciones pasa a CANCELADA con motivo; no se puede recibir ni pagar |
| US-PROC-06 | Como encargado quiero cerrar una orden a la que le faltó mercadería | Una orden con recepción parcial pasa a CERRADA con motivo; el saldo queda por lo recibido |
| US-PROC-07 | Como dueño quiero pagarle al proveedor y que el saldo baje | Dada una orden recibida por $10.000, cuando pago $4.000, el saldo es $6.000 |
| US-PROC-08 | Como cajero quiero que el pago en efectivo al proveedor salga de mi caja | Con caja abierta, un pago en efectivo crea un egreso en la caja; con caja cerrada, se rechaza |
| US-PROC-09 | Como encargado quiero registrar la factura del proveedor | La factura queda ligada a la orden con su vencimiento; una diferencia de importe pide motivo |
| US-PROC-10 | Como encargado quiero devolver mercadería y que baje lo que debo | La devolución baja el stock del lote y el saldo de la orden |
| US-PROC-11 | Como dueño quiero ver qué tengo que pagar esta semana | «A pagar» lista órdenes con saldo agrupadas por vencimiento |
| US-PROC-12 | Como encargado no quiero recibir dos veces por un doble clic | Dos envíos con la misma clave crean una sola recepción |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-PROC-001 | Toda operación valida en el servidor negocio, actor, permiso y estado del agregado; el `businessId` sale del contexto autenticado, nunca del cliente | v0.1 §5.2; `.claude/rules/security.md` | EXISTENTE |
| BR-PROC-002 | El CUIT se guarda como 11 dígitos con verificador válido; vacío lo borra | OR-B4-052 (citado en código) | EXISTENTE |
| BR-PROC-003 | El CUIT es único por negocio entre proveedores | — | PROPUESTO (D-PROC-15) |
| BR-PROC-004 | El nombre del proveedor es único por negocio | `@@unique([businessId, nombre])` | EXISTENTE |
| BR-PROC-005 | Un proveedor inactivo no se puede elegir para una orden nueva ni aparece en la sugerencia; sus órdenes abiertas siguen | — | PROPUESTO (D-PROC-15) |
| BR-PROC-006 | A lo sumo un proveedor habitual por producto; marcar uno desmarca al anterior en la misma transacción | `supplier-products.service.ts:136-140` | EXISTENTE |
| BR-PROC-007 | El primer proveedor que entrega un producto sin habitual queda habitual | `recordSupplierCosts` | EXISTENTE |
| BR-PROC-008 | El costo del catálogo del proveedor es por unidad base; mínimo y múltiplo se cuentan en la caja del proveedor | schema `ProductoProveedor` (F2b) | EXISTENTE |
| BR-PROC-009 | La caja de un vínculo pertenece al mismo producto | `supplier-products.service.ts` `save` | EXISTENTE |
| BR-PROC-010 | La cantidad sugerida es `max(1, ceil(mínimo×2 − disponible))` en unidad base, redondeada a cajas, al múltiplo y al mínimo | `supplier-products.service.ts:14`, `:28-30` | EXISTENTE |
| BR-PROC-011 | Una orden se crea en BORRADOR | `purchases.service.ts:228` | EXISTENTE |
| BR-PROC-012 | Un producto aparece una sola vez por orden | TODO `:161` | PROPUESTO |
| BR-PROC-013 | Las líneas se guardan en unidad base con la presentación y el factor congelados | `:199-221` | EXISTENTE |
| BR-PROC-014 | Importes con `Decimal` (2 decimales para importes, 4 para costos unitarios), redondeo HALF_UP | — | PROPUESTO (D-PROC-14) |
| BR-PROC-015 | Solo BORRADOR se emite; al emitir recibe número correlativo único por negocio | `:247`; número PROPUESTO | EXISTENTE / PROPUESTO (D-PROC-03) |
| BR-PROC-016 | Solo BORRADOR se edita | — | PROPUESTO (D-PROC-09) |
| BR-PROC-017 | Se cancela una orden en BORRADOR o EMITIDA sin recepciones, con motivo | — | PROPUESTO (D-PROC-09) |
| BR-PROC-018 | Se cierra con faltante una orden en RECEPCION_PARCIAL, con motivo | — | PROPUESTO (D-PROC-09) |
| BR-PROC-019 | Solo se recibe una orden EMITIDA o RECEPCION_PARCIAL | `:284` | EXISTENTE |
| BR-PROC-020 | Lo recibido por línea no supera lo pendiente | `:296-300` (TO-BE: dentro de la transacción) | EXISTENTE / PROPUESTO (D-PROC-13) |
| BR-PROC-021 | Un producto con control de vencimiento exige fecha de vencimiento al recibir | `:315` | EXISTENTE |
| BR-PROC-022 | Un número de lote no se repite para el mismo producto en el negocio | `@@unique([productoId, numeroLote, businessId])`; 409 | EXISTENTE |
| BR-PROC-023 | Lo que entra conserva el costo de la línea de compra | ADR-DAT-009 (citado en código) | EXISTENTE |
| BR-PROC-024 | La recepción actualiza último costo, costo promedio y propone precio a revisar; el precio no cambia solo | OR-B4-046 (citado en código) | EXISTENTE |
| BR-PROC-025 | El estado después de recibir es RECIBIDA si todas las líneas están completas, si no RECEPCION_PARCIAL | `:414-420` | EXISTENTE |
| BR-PROC-026 | La deuda de una orden nace al recibir: saldo += recibido × costo de la línea | — | PROPUESTO (D-PROC-04) |
| BR-PROC-027 | Un documento del proveedor fija el importe; la diferencia con lo recibido valorizado queda como ajuste con motivo | — | PROPUESTO (D-PROC-05) |
| BR-PROC-028 | El número de un documento no se repite para el mismo proveedor y tipo | — | PROPUESTO (D-PROC-05) |
| BR-PROC-029 | El vencimiento del pago es la fecha del documento (o de la recepción si no hay documento) + `plazoPagoDias` del proveedor | `Proveedor.plazoPagoDias` | PROPUESTO (D-PROC-20) |
| BR-PROC-030 | Los listados se paginan (50 por página) | — | PROPUESTO |
| BR-PROC-031 | Un pago no supera el saldo y se calcula dentro de la transacción | `:446` (TO-BE: dentro de la transacción) | EXISTENTE (roto) / PROPUESTO |
| BR-PROC-032 | No se paga una orden CANCELADA ni BORRADOR | — | PROPUESTO |
| BR-PROC-033 | El medio de pago es uno de `EFECTIVO`, `TRANSFERENCIA`, `CHEQUE`, `OTRO`; cheque y transferencia piden referencia | — | PROPUESTO (D-PROC-07) |
| BR-PROC-034 | Un pago en efectivo exige caja abierta del usuario y registra un egreso `PagoProveedor` en la misma transacción | SSD-CASH-001 (egresos) | PROPUESTO (D-PROC-07) |
| BR-PROC-035 | Un pago no se edita ni se borra; se corrige con un pago inverso con motivo | v0.1 §5.3 | PROPUESTO |
| BR-PROC-036 | Una devolución no toma stock reservado y descuenta el lote atómicamente | `:540-636` | EXISTENTE |
| BR-PROC-037 | Una devolución baja el saldo de la orden por lo devuelto × costo de la línea (nunca debajo de 0; el excedente queda como crédito a favor) | — | PROPUESTO (D-PROC-08) |
| BR-PROC-038 | Recepción, pago y devolución son idempotentes por `(businessId, idempotencyKey)` | — | PROPUESTO (D-PROC-13) |
| BR-PROC-039 | Toda escritura de Compras deja `AuditLog` con actor, acción, objeto, antes/después y motivo | v0.1 §5.3 | PROPUESTO (D-PROC-17) |
| BR-PROC-040 | Una importación de lista solo cambia costos al confirmar; nunca crea productos ni cambia precios de venta | — | PROPUESTO (D-PROC-11) |
| BR-PROC-041 | Los importes son en pesos argentinos | — | PROPUESTO (D-PROC-22) |

## 17. Validaciones y excepciones

| Código | HTTP | Cuándo | Mensaje al usuario | Estado |
|---|---|---|---|---|
| `SUPPLIER_NOT_FOUND` | 404 | proveedor de otro negocio o inexistente | «Proveedor no encontrado» | EXISTENTE (texto) |
| `SUPPLIER_CUIT_INVALID` | 400 | verificador inválido | «El CUIT no es válido: son 11 números y el último es el verificador.» | EXISTENTE (texto) |
| `SUPPLIER_CUIT_DUPLICATE` | 409 | CUIT ya usado en el negocio | «Ya tenés un proveedor con ese CUIT» | PROPUESTO |
| `SUPPLIER_NAME_DUPLICATE` | 409 | nombre repetido | «Ya tenés un proveedor con ese nombre» | PROPUESTO (hoy P2002 sin traducir) |
| `SUPPLIER_INACTIVE` | 409 | orden nueva a proveedor inactivo | «Ese proveedor está dado de baja» | PROPUESTO |
| `PRODUCT_NOT_FOUND` | 404 | producto ajeno | «Producto … no encontrado» | EXISTENTE |
| `PRESENTATION_MISMATCH` | 404 | caja de otro producto | «Presentación no encontrada para ese producto» | EXISTENTE |
| `PURCHASE_DUPLICATE_PRODUCT` | 400 | producto repetido en la orden | «El producto ya está en la orden» | PROPUESTO |
| `PURCHASE_INVALID_STATE` | 409 | transición no permitida (emitir, editar, cancelar, cerrar, recibir, pagar) | «Esta orden está <estado> y no se puede …» | EXISTENTE como 400 (TO-BE 409 con código) |
| `RECEIPT_EXCEEDS_PENDING` | 400 | recibido > pendiente | «Recibís más de lo que falta» | EXISTENTE (texto) |
| `RECEIPT_EXPIRY_REQUIRED` | 400 | sin vencimiento en producto que lo controla | «Indicá el vencimiento» | EXISTENTE (texto) |
| `LOT_DUPLICATE` | 409 | número de lote repetido | «Ese número de lote ya existe para el producto» | EXISTENTE |
| `PAYMENT_EXCEEDS_BALANCE` | 400 | monto > saldo | «El monto supera el saldo pendiente» | EXISTENTE (texto) |
| `PAYMENT_CASH_CLOSED` | 409 | efectivo sin caja abierta | «Abrí la caja para pagar en efectivo» | PROPUESTO |
| `PAYMENT_REFERENCE_REQUIRED` | 400 | cheque o transferencia sin referencia | «Indicá el número de cheque u operación» | PROPUESTO |
| `RETURN_STOCK_INSUFFICIENT` | 400 | lote sin disponible | «Stock insuficiente o lote inválido…» | EXISTENTE |
| `DOCUMENT_NUMBER_DUPLICATE` | 409 | documento repetido | «Ya cargaste ese comprobante del proveedor» | PROPUESTO |
| `DOCUMENT_ADJUSTMENT_REASON_REQUIRED` | 400 | importe distinto sin motivo | «Indicá por qué el importe es distinto» | PROPUESTO |
| `IMPORT_FILE_INVALID` | 400 | archivo ilegible, sin columnas mínimas | «No pude leer la lista: falta la columna …» | PROPUESTO |
| `IDEMPOTENCY_CONFLICT` | 409 | misma clave con otro contenido | «Esa operación ya se registró con otros datos» | PROPUESTO |

Recuperación: una falla dentro de la transacción no deja nada escrito (todo o nada); el reintento con la misma clave devuelve el resultado original; una importación de lista interrumpida queda en estado `REVISION` y se puede retomar o descartar.

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
    class Proveedor {
      +id
      +businessId
      +nombre
      +cuit
      +condicionIva
      +plazoPagoDias
      +activo  «PROPUESTO»
      +darDeBaja(motivo)
      +reactivar()
    }
    class ProductoProveedor {
      +productoId
      +codigoProveedor
      +presentacionId
      +costoUnitario
      +pedidoMinimo
      +multiplo
      +listaFecha
      +habitual
    }
    class Compra {
      +numero  «PROPUESTO»
      +estado
      +total
      +saldo
      +totalPagado
      +emitir()
      +editar()  «PROPUESTO»
      +cancelar(motivo)  «PROPUESTO»
      +cerrarConFaltante(motivo)  «PROPUESTO»
      +recibir(items, clave)
      +pagar(monto, medio, clave)
    }
    class CompraItem {
      +productoId
      +presentacionId
      +factor
      +cantidadPedida
      +cantidadRecibida
      +costoUnitario
    }
    class RecepcionCompra
    class DocumentoProveedor {
      «PROPUESTO»
      +tipo
      +numero
      +fecha
      +vencimiento
      +importe
    }
    class PagoProveedor {
      +monto
      +medioPago
      +referencia
    }
    class DevolucionProveedor
    class ImportacionLista {
      «PROPUESTO»
      +estado
      +archivo
    }
    Proveedor "1" --> "*" ProductoProveedor
    Proveedor "1" --> "*" Compra
    Proveedor "1" --> "*" ImportacionLista
    Compra "1" *-- "1..*" CompraItem
    Compra "1" --> "*" RecepcionCompra
    Compra "1" --> "*" PagoProveedor
    Compra "1" --> "*" DevolucionProveedor
    Compra "*" --> "*" DocumentoProveedor
```

Invariantes del agregado `Compra`: `0 ≤ cantidadRecibida ≤ cantidadPedida` por línea; `saldo = recibidoValorizado + ajustes − pagos − devoluciones ≥ 0` (D-PROC-04/05/08); transiciones solo por los comandos del §21.

## 19. Modelo de datos conceptual y lógico

### 19.1 Físico actual (EXISTENTE, `apps/api/prisma/schema.prisma`)

| Modelo | Campos clave | Restricciones |
|---|---|---|
| `Proveedor` | id, businessId, nombre, email, telefono, direccion, cuit, condicionIva (`CondicionIva`), plazoPagoDias | `@@unique([businessId, nombre])`, `@@unique([businessId, id])` |
| `ProductoProveedor` | id, businessId, productoId, proveedorId, codigoProveedor, costoUnitario (18,4), ultimaCompra, habitual, presentacionId, pedidoMinimo, multiplo, listaFecha | `@@unique([productoId, proveedorId])`; FK compuestas a Producto, Proveedor, Presentacion |
| `Compra` | id, businessId, proveedorId, usuarioId, estado (`EstadoCompra`), total (18,2), fechaOrden, fechaRecepcionEsperada, fechaVencimientoPago (sin uso), numeroFactura (sin uso), saldo (18,2, default 0), totalPagado (18,2, default 0) | `@@unique([businessId, id])` |
| `CompraItem` | id, businessId, compraId, productoId, presentacionId, factor (18,4), cantidadPedida (18,4), cantidadRecibida (18,4), costoUnitario (18,4) | FK compuestas |
| `RecepcionCompra` | id, businessId, compraId, usuarioId, fechaRecepcion, observaciones | `@@unique([businessId, id])` |
| `PagoProveedor` | id, businessId, compraId, proveedorId, usuarioId, monto (18,2), medioPago (texto), referencia, fecha, notas | FK compuestas |
| `DevolucionProveedor` / `DevolucionProveedorItem` | motivo, fecha / productoId, loteId, cantidad (18,4), costoUnitario (18,4) | `@@unique([businessId, id])` |
| `Lote`, `MovimientoStock` (de Inventory) | escritos por Compras | `@@unique([productoId, numeroLote, businessId])` |

### 19.2 Cambios propuestos (PROPUESTO / PENDIENTE — no existen)

Todos **aditivos**: ninguna columna ni dato se borra. Si una decisión elegida implicara borrar algo, se pide el sí explícito del Owner y un backup del día, por su regla.

| Cambio | Decisión | Tipo de migración |
|---|---|---|
| `Compra.numero Int?` + `@@unique([businessId, numero])` + trigger `Compra_numerar` al emitir (como `Pedido_numerar`) | D-PROC-03 | Aditiva; backfill de las existentes por `fechaOrden` |
| `EstadoCompra` + `CANCELADA`, `CERRADA`; `Compra.motivoCierre String?`, `canceladaAt`, `cerradaAt` | D-PROC-09 | Aditiva (agregar valores a un enum) |
| `Compra.saldo` recalculado: backfill `saldo = Σ cantidadRecibida × costoUnitario − totalPagado` en órdenes recibidas | D-PROC-04 | Actualiza datos (no borra); se ejecuta con backup y verificación previa de solo lectura |
| `RecepcionCompra.idempotencyKey String?`, `PagoProveedor.idempotencyKey String?`, `DevolucionProveedor.idempotencyKey String?` + `@@unique([businessId, idempotencyKey])` | D-PROC-13 | Aditiva |
| `PagoProveedor.medio MedioPagoProveedor` (enum) conservando `medioPago` texto como histórico; `movimientoCajaId String?` | D-PROC-07 | Aditiva |
| `Proveedor.activo Boolean @default(true)`, `bajaMotivo`, `@@unique([businessId, cuit])` (con verificación previa de duplicados) | D-PROC-15 | Aditiva |
| `DocumentoProveedor` (id, businessId, proveedorId, tipo, letra, puntoVenta, numero, fecha, vencimiento, importe, ajusteMotivo, adjuntoRef) + `DocumentoProveedorCompra` (documentoId, compraId, importeAplicado) | D-PROC-05 | Tablas nuevas; `Compra.numeroFactura` y `fechaVencimientoPago` quedan DEPRECADO (se dejan, no se borran) |
| `ImportacionLista` (id, businessId, proveedorId, estado, archivoNombre, renglones, aplicadaAt) + `ImportacionListaRenglon` (codigoProveedor, descripcion, gtin, cajaTexto, costo, productoId?, accion) | D-PROC-11 | Tablas nuevas |
| `ProductoProveedor` + `@@unique([businessId, id])` y `@@unique([businessId, productoId, proveedorId])` | D-PROC-21 | Aditiva (índices) |
| `MovimientoCaja.tipo = 'PagoProveedor'` (valor nuevo del texto) | D-PROC-07 | Sin migración de schema |

### 19.3 Modelo lógico TO-BE de v0.1 (conservado como referencia)

v0.1 proponía `SUPPLIER`, `SUPPLIER_CATALOG_ITEM`, `PURCHASE_ORDER`, `PURCHASE_ORDER_ITEM`, `SUPPLIER_DOCUMENT`, `PURCHASE_RECEIPT_LINK` y, conceptualmente, `SupplierContact`, `SupplierOffer` y `PurchaseRequest`. Correspondencia con el físico: SUPPLIER = `Proveedor`; SUPPLIER_CATALOG_ITEM = `ProductoProveedor`; PURCHASE_ORDER(_ITEM) = `Compra`/`CompraItem`; SUPPLIER_DOCUMENT = `DocumentoProveedor` (PROPUESTO); PURCHASE_RECEIPT_LINK = `RecepcionCompra`. `SupplierOffer` (cotizaciones por fecha) se cubre con `ImportacionLista` + `listaFecha`; `PurchaseRequest` (solicitud interna previa a la orden) y `SupplierContact` (varios contactos) quedan fuera del 1/1.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
    PROVEEDOR ||--o{ PRODUCTO_PROVEEDOR : "vende"
    PRODUCTO ||--o{ PRODUCTO_PROVEEDOR : "comprado a"
    PRESENTACION |o--o{ PRODUCTO_PROVEEDOR : "caja"
    PROVEEDOR ||--o{ COMPRA : "recibe"
    COMPRA ||--|{ COMPRA_ITEM : "contiene"
    PRODUCTO ||--o{ COMPRA_ITEM : "pedido"
    COMPRA ||--o{ RECEPCION_COMPRA : "recibida en"
    RECEPCION_COMPRA ||--|{ MOVIMIENTO_STOCK : "genera"
    LOTE ||--o{ MOVIMIENTO_STOCK : "mueve"
    COMPRA ||--o{ PAGO_PROVEEDOR : "pagada con"
    PAGO_PROVEEDOR |o--o| MOVIMIENTO_CAJA : "egreso (PROPUESTO)"
    COMPRA ||--o{ DEVOLUCION_PROVEEDOR : "devuelta en"
    DEVOLUCION_PROVEEDOR ||--|{ DEVOLUCION_PROVEEDOR_ITEM : "contiene"
    PROVEEDOR ||--o{ DOCUMENTO_PROVEEDOR : "emite (PROPUESTO)"
    DOCUMENTO_PROVEEDOR ||--|{ DOCUMENTO_PROVEEDOR_COMPRA : "cubre"
    COMPRA ||--o{ DOCUMENTO_PROVEEDOR_COMPRA : "facturada en"
    PROVEEDOR ||--o{ IMPORTACION_LISTA : "lista (PROPUESTO)"
    IMPORTACION_LISTA ||--|{ IMPORTACION_LISTA_RENGLON : "renglones"
    COMPRA {
      uuid id PK
      uuid businessId FK
      uuid proveedorId FK
      int numero "PROPUESTO"
      enum estado
      decimal total
      decimal saldo
      decimal totalPagado
    }
    COMPRA_ITEM {
      uuid id PK
      uuid compraId FK
      uuid productoId FK
      uuid presentacionId FK
      decimal factor
      decimal cantidadPedida
      decimal cantidadRecibida
      decimal costoUnitario
    }
    PAGO_PROVEEDOR {
      uuid id PK
      uuid compraId FK
      decimal monto
      string medioPago
      string idempotencyKey "PROPUESTO"
    }
    DOCUMENTO_PROVEEDOR {
      uuid id PK
      uuid proveedorId FK
      string tipo
      string numero
      date fecha
      date vencimiento
      decimal importe
    }
```

| Entidad | Campo | Tipo | Nulo | Regla | Estado |
|---|---|---|---|---|---|
| Compra | `numero` | Int | sí (borrador) | único por negocio, asignado al emitir | PROPUESTO |
| Compra | `estado` | EstadoCompra | no | §21 | EXISTENTE (+2 valores PROPUESTO) |
| Compra | `total` | Decimal(18,2) | no | Σ cantidadPedida × costo, en Decimal | EXISTENTE (cálculo en float) |
| Compra | `saldo` | Decimal(18,2) | no | BR-PROC-026/027/031/037 | EXISTENTE (mal inicializado) |
| Compra | `totalPagado` | Decimal(18,2) | no | Σ pagos | EXISTENTE |
| Compra | `numeroFactura` | String | sí | reemplazado por `DocumentoProveedor` | DEPRECADO |
| Compra | `fechaVencimientoPago` | DateTime | sí | reemplazado por el vencimiento del documento | DEPRECADO |
| CompraItem | `costoUnitario` | Decimal(18,4) | no | por unidad base | EXISTENTE |
| PagoProveedor | `medioPago` | String | no | histórico; TO-BE `medio` enum | EXISTENTE → DEPRECADO |
| PagoProveedor | `idempotencyKey` | String | sí | único por negocio | PROPUESTO |
| ProductoProveedor | `listaFecha` | DateTime | sí | fecha de la lista que fijó el costo | EXISTENTE |
| Proveedor | `activo` | Boolean | no | default true | PROPUESTO |
| DocumentoProveedor | `numero` | String | no | único por (proveedor, tipo, letra, puntoVenta, numero) | PROPUESTO |
| ImportacionLista | `estado` | enum REVISION/APLICADA/DESCARTADA | no | solo REVISION se aplica | PROPUESTO |

## 21. Estados y transiciones

**AS-IS:**

```mermaid
stateDiagram-v2
    [*] --> BORRADOR : POST /compras
    BORRADOR --> EMITIDA : POST /compras/:id/emitir
    EMITIDA --> RECEPCION_PARCIAL : recepción incompleta
    EMITIDA --> RECIBIDA : recepción completa
    RECEPCION_PARCIAL --> RECEPCION_PARCIAL : otra recepción incompleta
    RECEPCION_PARCIAL --> RECIBIDA : recepción completa
    RECIBIDA --> [*]
```

**TO-BE** (D-PROC-09; aprobación fuera del 1/1 según D-PROC-10):

```mermaid
stateDiagram-v2
    [*] --> BORRADOR : crear / sugerencia
    BORRADOR --> BORRADOR : editar
    BORRADOR --> EMITIDA : emitir (asigna número)
    BORRADOR --> CANCELADA : cancelar (motivo)
    EMITIDA --> CANCELADA : cancelar sin recepciones (motivo)
    EMITIDA --> RECEPCION_PARCIAL : recibir incompleto
    EMITIDA --> RECIBIDA : recibir completo
    RECEPCION_PARCIAL --> RECIBIDA : recibir lo que falta
    RECEPCION_PARCIAL --> CERRADA : cerrar con faltante (motivo)
    RECIBIDA --> [*]
    CERRADA --> [*]
    CANCELADA --> [*]
```

El estado de pago es **derivado** (no se guarda): `SIN_DEUDA` (saldo 0 y nada recibido), `A_PAGAR` (saldo > 0, no vencido), `VENCIDA` (saldo > 0 y vencimiento pasado), `PAGADA` (algo recibido y saldo 0).

| Desde | Comando | Hacia | Guarda | Efecto |
|---|---|---|---|---|
| — | crear | BORRADOR | proveedor activo, ≥ 1 línea, sin productos repetidos | — |
| BORRADOR | editar | BORRADOR | ídem | recalcula total |
| BORRADOR | emitir | EMITIDA | ≥ 1 línea | número |
| BORRADOR / EMITIDA sin recepciones | cancelar | CANCELADA | motivo 3..200 | evento |
| EMITIDA / RECEPCION_PARCIAL | recibir | RECEPCION_PARCIAL / RECIBIDA | ≤ pendiente, vencimientos, clave | stock, costos, saldo |
| RECEPCION_PARCIAL | cerrar | CERRADA | motivo | pendientes dejan de esperarse |
| RECEPCION_PARCIAL / RECIBIDA / CERRADA | pagar | igual | ≤ saldo, caja si efectivo, clave | saldo, caja |
| con recepciones | devolver | igual | ≤ disponible del lote no reservado | stock, saldo |

## 22. Arquitectura C4

**Contexto (TO-BE):**

```mermaid
C4Context
    title Compras (Procurement) - contexto
    Person(enc, "Encargado de compras", "Proveedores, órdenes, recepción, pagos")
    Person(duenio, "Dueño", "Decide habitual, paga, cierra")
    System_Boundary(w, "Wapsell") {
      System(proc, "Compras", "Proveedores, catálogos, órdenes, recepción, documentos, pagos, devoluciones")
      System(cat, "Catálogo", "Producto, presentación, costo, precio sugerido")
      System(inv, "Inventario", "Lotes y movimientos de stock")
      System(cash, "Caja", "Caja abierta y movimientos")
      System(pi, "Process Intelligence", "Event log y análisis")
    }
    System_Ext(prov, "Proveedor", "Manda listas de precios, remitos y facturas")
    Rel(enc, proc, "Usa el panel")
    Rel(duenio, proc, "Usa el panel")
    Rel(prov, enc, "Lista, remito, factura (fuera del sistema)")
    Rel(proc, cat, "Costos al recibir")
    Rel(proc, inv, "Entradas y salidas por lote")
    Rel(proc, cash, "Egreso por pago en efectivo")
    Rel(proc, pi, "Eventos Purchases*")
```

**Contenedores:**

```mermaid
C4Container
    title Compras - contenedores
    Person(u, "Usuario del negocio")
    System_Boundary(w, "Wapsell") {
      Container(panel, "Panel del negocio", "Remix / React Router, apps/wapsell-remix", "Rutas _business.panel.compras*")
      Container(api, "API", "NestJS, apps/api", "PurchasesModule: controladores y servicios")
      ContainerDb(db, "PostgreSQL", "Prisma, RLS por businessId", "Compra, Proveedor, ProductoProveedor, ...")
      Container(outbox, "ProcessOutbox", "Tabla, Process Platform D2", "PROPUESTO")
    }
    Rel(u, panel, "HTTPS")
    Rel(panel, api, "REST con token", "apiRequest")
    Rel(api, db, "Prisma forCompany(businessId)")
    Rel(api, outbox, "Eventos en la misma transacción")
```

## 23. Arquitectura backend

| Componente | Archivo | Responsabilidad | Estado |
|---|---|---|---|
| `PurchasesModule` | `purchases.module.ts` | Importa `PrismaModule`, `BusinessContextModule`, `InventoryModule` | EXISTENTE (+ `CashRegisterModule` PROPUESTO) |
| `PurchasesController` | `purchases.controller.ts` (173 líneas) | Proveedores, compras, recepciones, pagos, devoluciones | EXISTENTE |
| `SupplierProductsController` | `supplier-products.controller.ts` (88) | Catálogo del proveedor y sugerencia | EXISTENTE |
| `PurchasesService` | `purchases.service.ts` (669) | Reglas de proveedor y orden | EXISTENTE; TO-BE se divide en `SuppliersService`, `PurchaseOrdersService`, `PurchaseReceiptsService`, `SupplierPaymentsService`, `SupplierReturnsService` para bajar el tamaño |
| `SupplierProductsService` | `supplier-products.service.ts` (263) | Catálogo, sugerencia, borrador desde sugerencia | EXISTENTE |
| `SupplierPriceListService` | — | Importar, emparejar, aplicar listas | PROPUESTO (D-PROC-11) |
| `SupplierDocumentsService` | — | Facturas, NC, ND | PROPUESTO (D-PROC-05) |
| `cuit.ts` | `cuit.ts` | Normalizar y validar CUIT | EXISTENTE |

Patrones a reutilizar (no duplicar, CLAUDE.md «Change protocol» 4): `CompanyScopedPrismaService` para tenancy; `recordAudit`/`recordAuditMany` de `auditoria/audit-catalog` para auditoría; el patrón de idempotencia de `Pago` (`(businessId, idempotencyKey)`, D-SAL-12) para recepción y pago; el trigger de numeración de `Pedido`/`Venta` (D-SAL-03) para la OC; el registro de egresos de `cash-register` para el pago en efectivo.

## 24. APIs, DTOs y contratos

| Método | Ruta | Permiso canónico (legado) | Request | Response | Estado |
|---|---|---|---|---|---|
| GET | `/proveedores` | PURCHASES_VIEW | TO-BE `?activo=&q=&page=` | `Proveedor[]` | EXISTENTE |
| POST | `/proveedores` | PURCHASES_MANAGE (`compras.gestionar`) | `CreateSupplierDto` | `Proveedor` | EXISTENTE |
| PATCH | `/proveedores/:id` | PURCHASES_MANAGE | `UpdateSupplierDto` | `Proveedor` | EXISTENTE |
| POST | `/proveedores/:id/baja` · `/reactivar` | PURCHASES_MANAGE | `{ motivo }` | `Proveedor` | PROPUESTO (D-PROC-15) |
| GET | `/proveedores/:id/productos` | PURCHASES_VIEW | — | vínculos | EXISTENTE |
| PUT | `/proveedores/:id/productos/:productoId` | PURCHASES_MANAGE | `SupplierProductDto` | vínculo | EXISTENTE |
| DELETE | `/proveedores/:id/productos/:productoId` | PURCHASES_MANAGE | — | 204 | EXISTENTE |
| POST | `/proveedores/:id/listas` | PURCHASES_MANAGE | multipart (CSV/XLSX) + mapeo de columnas | `ImportacionLista` con renglones emparejados | PROPUESTO (D-PROC-11) |
| PATCH | `/proveedores/:id/listas/:listaId/renglones/:renglonId` | PURCHASES_MANAGE | `{ productoId?, accion }` | renglón | PROPUESTO |
| POST | `/proveedores/:id/listas/:listaId/aplicar` | PURCHASES_MANAGE | `{ idempotencyKey }` | resumen (actualizados, nuevos vínculos, sin emparejar) | PROPUESTO |
| GET | `/productos/:id/proveedores` | PURCHASES_VIEW | — | comparación | PROPUESTO (D-PROC-12) |
| GET | `/sugerencia-compra` | PURCHASES_VIEW | — | grupos por proveedor | EXISTENTE |
| POST | `/sugerencia-compra/orden` | PURCHASES_MANAGE | `{ proveedorId, items[] }` | `Compra` | EXISTENTE |
| GET | `/compras` | PURCHASES_VIEW | TO-BE `?estado=&proveedorId=&estadoPago=&desde=&hasta=&page=` | TO-BE `{ data[], total, page, pageSize }` | EXISTENTE (sin filtros ni paginación) |
| GET | `/compras/:id` | PURCHASES_VIEW | — | detalle con ítems | EXISTENTE (TO-BE + recepciones, pagos, devoluciones, documentos) |
| POST | `/compras` | PURCHASES_MANAGE | `CreatePurchaseDto` | `Compra` | EXISTENTE |
| PATCH | `/compras/:id` | PURCHASES_MANAGE | `CreatePurchaseDto` parcial | `Compra` | PROPUESTO (solo BORRADOR) |
| POST | `/compras/:id/emitir` | PURCHASES_MANAGE | — | `Compra` (TO-BE con `numero`) | EXISTENTE |
| POST | `/compras/:id/cancelar` | PURCHASES_MANAGE | `{ motivo }` | `Compra` | PROPUESTO (D-PROC-09) |
| POST | `/compras/:id/cerrar` | PURCHASES_MANAGE | `{ motivo }` | `Compra` | PROPUESTO (D-PROC-09) |
| POST | `/compras/:id/recepciones` | PURCHASES_MANAGE (TO-BE o PURCHASES_RECEIVE) | `ReceivePurchaseDto` (+ `idempotencyKey`) | recepción + `preciosARevisar` (+ `saldo`) | EXISTENTE |
| GET/POST | `/compras/:id/pagos` | VIEW / MANAGE (TO-BE o PURCHASES_PAY) | `CreateSupplierPaymentDto` (+ `medio`, `idempotencyKey`) | pago (+ `saldo`) | EXISTENTE (roto) |
| GET/POST | `/compras/:id/devoluciones` | VIEW / MANAGE | `CreateSupplierReturnDto` (+ `idempotencyKey`) | devolución (+ `saldo`) | EXISTENTE |
| GET/POST | `/proveedores/:id/documentos` | VIEW / MANAGE | `CreateSupplierDocumentDto` | documento | PROPUESTO (D-PROC-05) |
| GET | `/compras/a-pagar` | PURCHASES_VIEW | `?proveedorId=` | órdenes con saldo por vencimiento | PROPUESTO (D-PROC-20) |

**`CreatePurchaseDto`** (EXISTENTE): `proveedorId` uuid; `fechaRecepcionEsperada?`; `items[]` ≥ 1 de `{ productoId uuid, presentacionId? uuid, cantidadPedida > 0, costoUnitario ≥ 0 }` (cantidad y costo en la presentación elegida).
**`ReceivePurchaseDto`** (EXISTENTE): `observaciones?`; `items[]` de `{ compraItemId, cantidadRecibida > 0, numeroLote?, vencimiento? }` (en unidad base). TO-BE: `idempotencyKey` uuid; `documento?` (tipo, número, fecha, importe) para cargar remito o factura en el mismo paso.
**`CreateSupplierPaymentDto`** (EXISTENTE): `monto ≥ 0.01`, `medioPago` texto, `referencia?`, `notas?`. TO-BE: `medio` ∈ {EFECTIVO, TRANSFERENCIA, CHEQUE, OTRO}, `idempotencyKey` uuid; `medioPago` se acepta un tiempo y se mapea.
**`CreateSupplierDocumentDto`** (PROPUESTO): `tipo` ∈ {FACTURA, REMITO, NOTA_CREDITO, NOTA_DEBITO}; `letra?` ∈ {A, B, C}; `puntoVenta?`; `numero`; `fecha`; `vencimiento?`; `importe ≥ 0`; `compras[]` de `{ compraId, importeAplicado }`; `ajusteMotivo?`; `adjunto?`.

Errores tipados: §17. Versionado: rutas sin versión; cambios TO-BE aditivos (campos opcionales) para no romper el panel actual.

## 25. Eventos de dominio e integración

Hoy (2026-12-28) no hay outbox. Con D-PROC-16=B, el registro de eventos de compras para PI se arma después, desde las tablas y el `AuditLog` (PR #729, `process-intelligence/purchases-event-log.ts`, CLI `process-check --purchases-log`), con los nombres de este catálogo para las ocho actividades de la orden: `PurchasesOrderDrafted`, `Issued`, `GoodsReceived`, `SupplierDocumentRegistered`, `SupplierPaid`, `GoodsReturned`, `OrderClosed` y `OrderCancelled`. Los de proveedor y de lista no tienen caso de orden y quedan para el outbox. Catálogo PROPUESTO (formato `Purchases<Entidad><Hecho>`), escrito en el outbox en la misma transacción cuando exista (D-PROC-16):

| Evento | Cuándo | Payload mínimo | Consumidores |
|---|---|---|---|
| `PurchasesSupplierCreated` / `Deactivated` | alta / baja de proveedor | proveedorId, condicionIva | PI |
| `PurchasesPriceListApplied` | lista aplicada | proveedorId, renglones, actualizados, variación media % | PI, Catalog (precios a revisar) |
| `PurchasesOrderDrafted` | borrador creado | origen MANUAL/SUGERENCIA, líneas, total | PI |
| `PurchasesOrderIssued` | emitida | numero, total, fechaRecepcionEsperada | PI |
| `PurchasesOrderCancelled` | cancelada | motivo | PI |
| `PurchasesGoodsReceived` | recepción | recepcionId, líneas, valorizado, completa/parcial | PI, Accounting, Inventory (si se desacopla) |
| `PurchasesOrderClosed` | cerrada con faltante | pendiente no recibido | PI |
| `PurchasesSupplierDocumentRegistered` | factura/NC/ND | tipo, importe, ajuste | PI, Accounting |
| `PurchasesSupplierPaid` | pago | medio, monto, saldo | PI, Accounting, Cash |
| `PurchasesGoodsReturned` | devolución | líneas, valorizado | PI, Accounting |

v0.1 listaba `SUPPLIER_CREATED`, `PURCHASE_REQUESTED`, `PURCHASE_APPROVED`, `PURCHASE_ORDER_ISSUED`, `PURCHASE_CANCELLED`, `PURCHASE_CLOSED` y el consumo de `GOODS_RECEIVED` de Receiving: se mapean a la tabla anterior; `PURCHASE_REQUESTED/APPROVED` quedan fuera mientras no haya aprobación (D-PROC-10), y `GOODS_RECEIVED` lo emite Compras mientras la recepción viva acá (D-PROC-19).

## 26. Arquitectura frontend

- **App:** `apps/wapsell-remix`. Hoy una sola ruta `_business.panel.compras.tsx` (906 líneas) con pestañas por `?tab=` (`:74-84`, `:245-247`) e intents `createSupplier`, `updateSupplier`, `saveSupplierProduct`, `removeSupplierProduct`, `draftFromSuggestion`, `createPurchase`, `issue`, `receive` (`:116-174`).
- **TO-BE (D-PROC-02=A):** módulo con rutas anidadas, cada una con su `loader`/`action`:
  - `_business.panel.compras.tsx` → layout con sub-navegación (Órdenes · Proveedores · Catálogos · Recepciones · Facturas y pagos · Devoluciones · Sugerencia) y KPIs.
  - `_business.panel.compras._index.tsx` (PROC-V01), `compras.nueva.tsx` (V02), `compras.$id.tsx` (V03), `compras.$id.recibir.tsx` (V04), `compras.proveedores.tsx` (V05), `compras.proveedores.$id.tsx` (V06), `compras.proveedores.$id.catalogo.tsx` (V07), `compras.proveedores.$id.listas.$listaId.tsx` (V08), `compras.comparar.tsx` (V09), `compras.sugerencia.tsx` (V10), `compras.$id.factura.tsx` (V11), `compras.$id.pagar.tsx` (V12), `compras.$id.devolver.tsx` (V13), `compras.a-pagar.tsx` (V14).
- **Datos:** `apiRequest(token, …)` del servidor Remix; mutaciones por `intent`; clave de idempotencia generada al montar el formulario (como el POS).
- **Estilos:** Design System 2.0 (`ws-card`, `ws-button`, `ws-chip`, tokens); componentes `PageHeader`, `MetricCard`, tablas paginadas.
- **Errores:** `purchaseErrorMessage(code)` traduce los códigos del §17.
- **Pruebas:** Playwright en `apps/wapsell-remix/tests/e2e` (hoy no corre en CI; ver §34).

## 27. Especificación de vistas y navegación

### 27.1 Catálogo de vistas

| ID | Vista | Ruta TO-BE | AS-IS | Necesidad |
|---|---|---|---|---|
| PROC-V01 | Órdenes de compra (inicio del módulo) | `/panel/compras` | EXISTENTE parcial: tabla Proveedor · Fecha · Total · Estado (`_business.panel.compras.tsx:318-323`) | Ver qué falta recibir y pagar |
| PROC-V02 | Nueva orden / editar borrador | `/panel/compras/nueva`, `/panel/compras/:id/editar` | EXISTENTE parcial: tarjeta «Nueva compra» (`:474`) | Armar la orden |
| PROC-V03 | Detalle de la orden | `/panel/compras/:id` | EXISTENTE parcial: «Compra a <proveedor>» (`:350`) con ítems Pedido · Recibido · Costo | Ver todo de una orden y actuar |
| PROC-V04 | Recibir mercadería | `/panel/compras/:id/recibir` | EXISTENTE embebido (`:375`) | Contar lo que llegó |
| PROC-V05 | Proveedores | `/panel/compras/proveedores` | EXISTENTE (`:253`) | Lista y alta |
| PROC-V06 | Ficha del proveedor | `/panel/compras/proveedores/:id` | EXISTENTE parcial (`:647`) | Datos, saldo, órdenes |
| PROC-V07 | Catálogo del proveedor | `/panel/compras/proveedores/:id/catalogo` | EXISTENTE embebido: «Productos que provee» (`:672-687`) | Productos, códigos, cajas, costos |
| PROC-V08 | Importar lista de precios | `/panel/compras/proveedores/:id/listas/:listaId` | No existe | Cargar la lista del proveedor |
| PROC-V09 | Comparar proveedores | `/panel/compras/comparar?producto=` | No existe | Elegir dónde comprar |
| PROC-V10 | Sugerencia de compra | `/panel/compras/sugerencia` | EXISTENTE (`:854-866`) | Qué pedir hoy |
| PROC-V11 | Registrar factura del proveedor | `/panel/compras/:id/factura` | No existe | Fijar deuda y vencimiento |
| PROC-V12 | Pagar al proveedor | `/panel/compras/:id/pagar` | No existe (API sí) | Bajar la deuda |
| PROC-V13 | Devolver al proveedor | `/panel/compras/:id/devolver` | No existe (API sí) | Mercadería fallada o vencida |
| PROC-V14 | A pagar | `/panel/compras/a-pagar` | No existe | Vencimientos |

### 27.2 Mapa de navegación

```mermaid
flowchart TD
    M[Menú: Compras] --> V01[PROC-V01 Órdenes]
    M --> V05[PROC-V05 Proveedores]
    M --> V10[PROC-V10 Sugerencia]
    M --> V14[PROC-V14 A pagar]
    V01 -->|Nueva orden| V02[PROC-V02 Nueva / editar]
    V01 -->|fila| V03[PROC-V03 Detalle]
    V02 -->|Guardar| V03
    V03 -->|Recibir| V04[PROC-V04 Recibir]
    V03 -->|Cargar factura| V11[PROC-V11 Factura]
    V03 -->|Pagar| V12[PROC-V12 Pagar]
    V03 -->|Devolver| V13[PROC-V13 Devolver]
    V04 --> V03
    V11 --> V03
    V12 --> V03
    V13 --> V03
    V05 -->|fila| V06[PROC-V06 Ficha]
    V06 -->|Catálogo| V07[PROC-V07 Catálogo]
    V07 -->|Importar lista| V08[PROC-V08 Importar lista]
    V08 -->|Aplicar| V07
    V07 -->|Comparar| V09[PROC-V09 Comparar]
    V10 -->|Armar orden| V02
    V14 -->|Pagar| V12
    V06 -->|Nueva orden| V02
```

### 27.3 PROC-V01 — Órdenes de compra

| Atributo | Especificación |
|---|---|
| Objetivo | Ver de un vistazo qué hay que recibir, qué hay que pagar y entrar a cualquier orden |
| Proceso | PR-PROC-04 · UC-PROC-07..11 |
| Actor / permisos | Encargado, Dueño · `PURCHASES_VIEW` (acciones con `PURCHASES_MANAGE`) |
| Entrada | Menú «Compras» |
| Layout | `PageHeader` «Compras» con sub-navegación del módulo; fila de 3 `MetricCard` («Por recibir», «A pagar esta semana», «Vencido»); filtros (estado, estado de pago, proveedor, fechas); tabla paginada |
| Componentes | `PageHeader`, `MetricCard`, `ws-chip` de filtros, tabla, `Button` «Nueva orden» |
| Datos mostrados | Por fila: número (`OC-000123` o «Borrador»), proveedor, fecha, fecha esperada, total, recibido %, saldo, estado, estado de pago (badge) |
| Acciones | Nueva orden; filtrar; abrir detalle; acciones rápidas por fila según estado (Recibir, Pagar) |
| Validaciones front | Rango de fechas válido |
| Estados | Carga (esqueleto de tabla); Vacío: «Todavía no hay órdenes. Armá una desde la sugerencia o a mano»; Error: mensaje sobre la tabla con «Reintentar»; Éxito: tabla |
| Habilitado/deshabilitado | «Nueva orden» oculto sin `PURCHASES_MANAGE`; «Pagar» solo con saldo > 0 |
| Confirmaciones | Ninguna (solo navega) |
| Navegación | Fila → V03; «Nueva orden» → V02; KPI «A pagar» → V14 |
| Endpoints | `GET /compras?estado&estadoPago&proveedorId&desde&hasta&page` (filtros y paginación PROPUESTOS) |
| Eventos de negocio | — |
| Eventos PI (UI) | `ui.purchases.list.filtered` (agregado, opcional, D-PROC-16) |
| Responsive / a11y | En móvil la tabla pasa a tarjetas (número, proveedor, saldo, estado); badges con texto, no solo color; tabla con `caption` |
| Criterios de aceptación | CA-V01-1: una orden emitida sin recibir aparece en «Por recibir». CA-V01-2: una orden con saldo y vencimiento esta semana suma en «A pagar esta semana». CA-V01-3: un usuario sin `PURCHASES_MANAGE` no ve «Nueva orden». |

**Flujo:** `Abrir Compras` → `GET /compras?page=1` → BR-PROC-001 → lectura por `businessId` → `200 {data, total}` → tabla y KPIs → —.

### 27.4 PROC-V02 — Nueva orden / editar borrador

| Atributo | Especificación |
|---|---|
| Objetivo | Armar el pedido al proveedor con sus cajas y costos |
| Proceso | PR-PROC-04 · UC-PROC-07, UC-PROC-08 |
| Actor / permisos | Encargado · `PURCHASES_MANAGE` |
| Entrada | V01 «Nueva orden»; V06 «Nueva orden»; V10 «Armar orden»; V03 «Editar» (solo BORRADOR) |
| Layout | Selector de proveedor (solo activos); buscador de productos que muestra primero los del catálogo del proveedor; tabla de líneas; pie con total; botones «Guardar borrador» y «Guardar y emitir» |
| Componentes | `select` de proveedor, buscador, filas con presentación (caja), cantidad, costo, subtotal y quitar |
| Datos mostrados | Por línea: producto, código del proveedor, caja (x12), cantidad en cajas, costo por caja (precargado del catálogo del proveedor con su fecha de lista), subtotal; aviso si la lista tiene más de 90 días; aviso si la cantidad no respeta mínimo o múltiplo |
| Acciones | Elegir proveedor; agregar; cambiar caja, cantidad, costo; quitar; guardar; guardar y emitir |
| Validaciones front | Proveedor elegido; ≥ 1 línea; cantidad > 0; costo ≥ 0; producto no repetido (BR-PROC-012) |
| Estados | Carga: buscando; Vacío: «Agregá productos»; Error: mensaje de `purchaseErrorMessage`; Éxito: redirección a V03 |
| Habilitado/deshabilitado | Botones deshabilitados sin líneas o mientras se envía |
| Confirmaciones | «Guardar y emitir»: «Vas a emitir la orden a <proveedor> por $X. ¿Seguro?» |
| Navegación | Guardar → V03 |
| Endpoints | `GET /proveedores?activo=true`, `GET /proveedores/:id/productos`, `POST /compras`, `PATCH /compras/:id` (PROPUESTO), `POST /compras/:id/emitir` |
| Eventos de negocio | `PurchasesOrderDrafted`, `PurchasesOrderIssued` |
| Eventos PI (UI) | `ui.purchases.order.started` / `abandoned` (agregados, D-PROC-16) |
| Responsive / a11y | Una columna en móvil; inputs numéricos con `inputMode="decimal"`; `aria-label` en quitar línea |
| Criterios de aceptación | CA-V02-1: el total coincide con el del servidor (Decimal). CA-V02-2: un producto repetido no se puede agregar. CA-V02-3: «Guardar y emitir» deja la orden EMITIDA con número. |

**Flujo (guardar y emitir):** `Clic «Guardar y emitir»` → validación front → `POST /compras {proveedorId, items}` → BR-PROC-011..014 → transacción (Compra + CompraItem) → `201 Compra` → `POST /compras/:id/emitir` → BR-PROC-015 → número asignado → V03 con aviso «Orden OC-000123 emitida» → `PurchasesOrderDrafted`, `PurchasesOrderIssued`.

### 27.5 PROC-V03 — Detalle de la orden

| Atributo | Especificación |
|---|---|
| Objetivo | Ver todo lo de una orden (líneas, recepciones, documentos, pagos, devoluciones) y actuar |
| Proceso | PR-PROC-04..08 |
| Actor / permisos | Encargado, Dueño · `PURCHASES_VIEW` (acciones `PURCHASES_MANAGE`) |
| Entrada | V01, V06, V14, avisos |
| Layout | Encabezado: número, proveedor (link a V06), estado, estado de pago; tarjeta de líneas; columna lateral con totales (total pedido, recibido valorizado, ajustes, pagado, devuelto, saldo, vencimiento); pestañas Recepciones · Documentos · Pagos · Devoluciones · Historial |
| Componentes | `PageHeader`, tabla de líneas, `MetricCard` de saldo, listas por pestaña, botonera de acciones |
| Datos mostrados | Por línea: producto, caja, pedido, recibido, pendiente, costo; recepciones (fecha, usuario, lotes); documentos (tipo, número, importe, ajuste); pagos (fecha, medio, referencia, monto); devoluciones (fecha, motivo, ítems); historial (auditoría) |
| Acciones | Según estado (§21): Editar, Emitir, Cancelar, Recibir, Cerrar con faltante, Cargar factura, Pagar, Devolver, Copiar texto para el proveedor |
| Validaciones front | Motivo 3..200 en cancelar y cerrar |
| Estados | Carga; Error 404 «Orden no encontrada»; Éxito |
| Habilitado/deshabilitado | Cada acción visible solo en los estados que la permiten; Pagar deshabilitado con saldo 0 |
| Confirmaciones | Cancelar y Cerrar con faltante piden motivo en un diálogo |
| Navegación | Acciones → V04, V11, V12, V13; Editar → V02 |
| Endpoints | `GET /compras/:id`, `POST /compras/:id/emitir`, `POST /compras/:id/cancelar`, `POST /compras/:id/cerrar` |
| Eventos de negocio | `PurchasesOrderIssued`, `PurchasesOrderCancelled`, `PurchasesOrderClosed` |
| Eventos PI (UI) | — |
| Responsive / a11y | Pestañas operables por teclado (`role="tablist"`); totales legibles en móvil arriba de las líneas |
| Criterios de aceptación | CA-V03-1: una orden CANCELADA no muestra Recibir ni Pagar. CA-V03-2: el saldo mostrado = recibido valorizado + ajustes − pagos − devuelto. CA-V03-3: el historial muestra quién la emitió y cuándo. |

**Flujo (cancelar):** `Clic «Cancelar»` → diálogo con motivo → `POST /compras/:id/cancelar {motivo}` → BR-PROC-017 → transacción (estado, auditoría, outbox) → `200 Compra` → aviso «Orden cancelada» → `PurchasesOrderCancelled`.

### 27.6 PROC-V04 — Recibir mercadería

| Atributo | Especificación |
|---|---|
| Objetivo | Registrar lo que llegó, con lotes y vencimientos |
| Proceso | PR-PROC-05 · UC-PROC-10 |
| Actor / permisos | Encargado, repositor · `PURCHASES_MANAGE` (o `PURCHASES_RECEIVE`, D-PROC-10) |
| Entrada | V03 «Recibir»; V01 acción rápida |
| Layout | Tabla de líneas pendientes con cantidad a recibir (precargada con lo pendiente), número de lote y vencimiento (si el producto lo controla); campo observaciones; opción «Cargar remito/factura ahora»; botón «Confirmar recepción» |
| Componentes | Tabla editable, `input type="date"`, `Button` primario |
| Datos mostrados | Producto, caja, pedido, ya recibido, pendiente (en cajas y unidad base) |
| Acciones | Cambiar cantidad (0 = no llegó), lote, vencimiento; confirmar |
| Validaciones front | 0 ≤ cantidad ≤ pendiente; vencimiento obligatorio si el producto lo controla; ≥ 1 línea > 0 |
| Estados | Enviando (botón deshabilitado); Error con el código (§17); Éxito: V03 con aviso «Recibiste N productos» y, si hay, «X precios para revisar» con link al catálogo |
| Habilitado/deshabilitado | «Confirmar» deshabilitado sin líneas > 0 |
| Confirmaciones | Ninguna; la clave de idempotencia protege el doble clic |
| Navegación | Éxito → V03; precios a revisar → catálogo (Catalog) |
| Endpoints | `POST /compras/:id/recepciones {items, observaciones, idempotencyKey}` |
| Eventos de negocio | `PurchasesGoodsReceived` |
| Eventos PI (UI) | — |
| Responsive / a11y | Pensada para tablet o celular en el depósito: una tarjeta por producto, botones grandes; lector de código de barras enfoca la línea del producto escaneado |
| Criterios de aceptación | CA-V04-1: recibir todo deja RECIBIDA. CA-V04-2: dos envíos con la misma clave crean una sola recepción. CA-V04-3: el saldo de la orden sube por lo recibido valorizado (D-PROC-04). CA-V04-4: sin vencimiento en un producto que lo controla, no deja confirmar. |

**Flujo:** `Clic «Confirmar recepción»` → validación front → `POST /compras/:id/recepciones {items, idempotencyKey}` → BR-PROC-019..026, BR-PROC-038 → transacción con bloqueo de la orden (recepción, lotes y entradas vía Inventory, costos vía Catalog, saldo, auditoría, outbox) → `201 {recepcion, preciosARevisar, saldo}` → V03 con aviso → `PurchasesGoodsReceived`.

### 27.7 PROC-V05 — Proveedores

| Atributo | Especificación |
|---|---|
| Objetivo | Encontrar un proveedor o dar de alta uno |
| Proceso | PR-PROC-01 · UC-PROC-01 |
| Actor / permisos | Encargado, Dueño · `PURCHASES_VIEW` (alta `PURCHASES_MANAGE`) |
| Entrada | Sub-navegación «Proveedores» |
| Layout | Buscador; filtro Activos/Inactivos; tabla; tarjeta lateral «Agregar proveedor» (nombre, CUIT, condición de IVA, plazo de pago, teléfono, email, dirección) |
| Componentes | Tabla, formulario, `Button` |
| Datos mostrados | Nombre, CUIT formateado, condición de IVA, plazo («Contado» o «30 días»), cantidad de productos en su catálogo, saldo adeudado, última compra |
| Acciones | Buscar; filtrar; abrir ficha; agregar |
| Validaciones front | Nombre obligatorio; CUIT 11 dígitos con verificador (misma función que el servidor); plazo entero ≥ 0 |
| Estados | Vacío: «Agregá tu primer proveedor»; Error: `SUPPLIER_CUIT_INVALID`, `SUPPLIER_CUIT_DUPLICATE` con link «Abrir el existente», `SUPPLIER_NAME_DUPLICATE` |
| Habilitado/deshabilitado | Formulario oculto sin `PURCHASES_MANAGE` |
| Confirmaciones | Ninguna |
| Navegación | Fila → V06 |
| Endpoints | `GET /proveedores?activo&q&page`, `POST /proveedores` |
| Eventos de negocio | `PurchasesSupplierCreated` |
| Eventos PI (UI) | — |
| Responsive / a11y | Tabla a tarjetas en móvil; CUIT con `inputMode="numeric"` |
| Criterios de aceptación | CA-V05-1: un CUIT con verificador inválido no se guarda. CA-V05-2: un CUIT ya usado ofrece abrir el existente. CA-V05-3: los inactivos no aparecen por defecto. |

### 27.8 PROC-V06 — Ficha del proveedor

| Atributo | Especificación |
|---|---|
| Objetivo | Ver y editar un proveedor, su saldo y sus órdenes |
| Proceso | PR-PROC-01, PR-PROC-09 · UC-PROC-01, UC-PROC-02 |
| Actor / permisos | Encargado, Dueño · `PURCHASES_VIEW` (editar, baja `PURCHASES_MANAGE`) |
| Entrada | V05; link desde V03 |
| Layout | Encabezado con nombre, CUIT, estado activo; tarjetas: Datos (editable), Saldo (total adeudado, vencido, próximo vencimiento), Órdenes recientes, Documentos; botones «Nueva orden», «Catálogo», «Dar de baja» / «Reactivar» |
| Componentes | Formulario, `MetricCard`, listas |
| Datos mostrados | Datos fiscales y comerciales; saldo; órdenes (número, fecha, estado, saldo) |
| Acciones | Editar datos; nueva orden; ver catálogo; baja con motivo; reactivar |
| Validaciones front | Como V05; motivo 3..200 en la baja |
| Estados | 404 «Proveedor no encontrado»; Error de validación |
| Habilitado/deshabilitado | «Nueva orden» deshabilitado si está inactivo |
| Confirmaciones | Baja: «<Proveedor> no va a aparecer para nuevas órdenes. Sus órdenes abiertas siguen.» |
| Navegación | → V02, V07, V03 |
| Endpoints | `GET /proveedores/:id` (PROPUESTO), `PATCH /proveedores/:id`, `POST /proveedores/:id/baja`, `/reactivar`, `GET /compras?proveedorId=` |
| Eventos de negocio | `PurchasesSupplierDeactivated` |
| Eventos PI (UI) | — |
| Responsive / a11y | Tarjetas apiladas en móvil |
| Criterios de aceptación | CA-V06-1: el saldo coincide con la suma de saldos de sus órdenes. CA-V06-2: un proveedor dado de baja no aparece en V02 ni en V10. |

### 27.9 PROC-V07 — Catálogo del proveedor

| Atributo | Especificación |
|---|---|
| Objetivo | Mantener qué productos vende el proveedor, con su código, su caja, su mínimo y su costo |
| Proceso | PR-PROC-02 · UC-PROC-03 |
| Actor / permisos | Encargado · `PURCHASES_VIEW` (editar `PURCHASES_MANAGE`) |
| Entrada | V06 «Catálogo» |
| Layout | Tabla (EXISTENTE: Producto · Su código · Se compra por · Costo · Lista · Última compra · Habitual, `_business.panel.compras.tsx:678-687`) con edición en línea; formulario «Agregar producto»; botones «Importar lista» y «Comparar» por fila |
| Componentes | Tabla editable, buscador de producto, `select` de caja, `Button` |
| Datos mostrados | Lo EXISTENTE + costo por caja calculado, antigüedad de la lista con aviso > 90 días, mínimo y múltiplo |
| Acciones | Agregar; editar en línea; quitar; marcar habitual; importar lista; comparar |
| Validaciones front | Costo ≥ 0; mínimo y múltiplo > 0 si se cargan; caja del mismo producto |
| Estados | Vacío: «Este proveedor no tiene productos. Importá su lista o agregalos a mano» |
| Habilitado/deshabilitado | Edición oculta sin `PURCHASES_MANAGE` |
| Confirmaciones | Quitar: «¿Quitar <producto> del catálogo de <proveedor>?» |
| Navegación | → V08, V09 |
| Endpoints | `GET/PUT/DELETE /proveedores/:id/productos[/:productoId]` |
| Eventos de negocio | — (cambio manual de costo: auditoría) |
| Eventos PI (UI) | — |
| Responsive / a11y | Edición en línea con botón «Guardar» por fila para lectores de pantalla |
| Criterios de aceptación | CA-V07-1: marcar habitual desmarca al anterior. CA-V07-2: una lista de más de 90 días muestra el aviso. |

### 27.10 PROC-V08 — Importar lista de precios

| Atributo | Especificación |
|---|---|
| Objetivo | Pasar la lista del proveedor al catálogo en minutos, revisando antes de aplicar |
| Proceso | PR-PROC-02 · UC-PROC-04 · D-PROC-11 |
| Actor / permisos | Encargado · `PURCHASES_MANAGE` |
| Entrada | V07 «Importar lista» |
| Layout | Paso 1 subir archivo (CSV/XLSX, ≤ 5 MB, ≤ 5.000 renglones) y fecha de la lista; Paso 2 mapear columnas (código, descripción, GTIN, caja, costo, con vista previa de 5 renglones); Paso 3 revisión en tres grupos: «Cambian de costo» (con % y resaltado si > 20 %), «Nuevos para este proveedor» (con producto sugerido a confirmar), «Sin emparejar» (buscar producto o ignorar); resumen y «Aplicar» |
| Componentes | Carga de archivo, tabla de mapeo, tablas por grupo con buscador de producto por renglón |
| Datos mostrados | Por renglón: código del proveedor, descripción, caja, costo nuevo, costo anterior, variación %, producto emparejado y cómo (código conocido / GTIN / sugerido por nombre) |
| Acciones | Subir; mapear; confirmar o cambiar emparejamiento; ignorar renglón; aplicar; descartar |
| Validaciones front | Formato y tamaño; columnas código y costo obligatorias; costo numérico ≥ 0 |
| Estados | Procesando archivo; Error `IMPORT_FILE_INVALID`; Revisión (se puede salir y volver: queda en REVISION); Éxito: «Actualizaste N costos, sumaste M productos, quedaron K sin emparejar» |
| Habilitado/deshabilitado | «Aplicar» deshabilitado mientras haya renglones «sugeridos por nombre» sin confirmar o ignorar |
| Confirmaciones | «Aplicar» muestra el resumen; los precios de venta no cambian solos (BR-PROC-040) |
| Navegación | Aplicar → V07; precios a revisar → Catalog |
| Endpoints | `POST /proveedores/:id/listas`, `PATCH …/renglones/:renglonId`, `POST …/aplicar` |
| Eventos de negocio | `PurchasesPriceListApplied` |
| Eventos PI (UI) | — |
| Responsive / a11y | Pensada para escritorio; en móvil solo revisión |
| Criterios de aceptación | CA-V08-1: un renglón con código ya conocido se empareja solo. CA-V08-2: un renglón «sugerido por nombre» no se aplica sin confirmación. CA-V08-3: aplicar dos veces con la misma clave no duplica. CA-V08-4: ningún producto nuevo se crea. |

**Flujo:** `Subir archivo` → validación front → `POST /proveedores/:id/listas` (multipart) → BR-PROC-040 → parseo y emparejamiento SP-PROC-01 → `201 ImportacionLista (REVISION)` → revisión → `POST …/aplicar {idempotencyKey}` → transacción (vínculos, costos, `listaFecha`, auditoría, outbox) → `200 resumen` → V07 → `PurchasesPriceListApplied`.

### 27.11 PROC-V09 — Comparar proveedores

| Atributo | Especificación |
|---|---|
| Objetivo | Elegir a quién comprarle un producto |
| Proceso | PR-PROC-02, PR-PROC-03 · UC-PROC-05 · D-PROC-12 |
| Actor / permisos | Encargado · `PURCHASES_VIEW` (marcar habitual `PURCHASES_MANAGE`) |
| Entrada | V07 «Comparar»; V10 por línea; buscador de producto |
| Layout | Producto arriba (nombre, stock, mínimo, costo promedio); tabla de proveedores ordenada por costo por unidad base |
| Componentes | Tabla, badge «Habitual», badge «Lista vieja» |
| Datos mostrados | Proveedor, código, caja, costo por caja, costo por unidad base, fecha de lista, mínimo, último costo pagado y fecha, plazo de pago |
| Acciones | Marcar habitual; crear orden con este proveedor |
| Validaciones front | — |
| Estados | Vacío: «Ningún proveedor tiene este producto» con link a V07 |
| Habilitado/deshabilitado | «Marcar habitual» oculto sin `PURCHASES_MANAGE` |
| Confirmaciones | Ninguna |
| Navegación | → V02 |
| Endpoints | `GET /productos/:id/proveedores` (PROPUESTO) |
| Eventos de negocio | — |
| Eventos PI (UI) | — |
| Responsive / a11y | Tabla a tarjetas en móvil |
| Criterios de aceptación | CA-V09-1: el costo por unidad base de una caja x12 a $1.200 es $100. CA-V09-2: la lista de más de 90 días muestra «Lista vieja» (Owner, 2026-12-28: 90 días, el mismo umbral que ya usa el panel, `listIsOld`). |

### 27.12 PROC-V10 — Sugerencia de compra

| Atributo | Especificación |
|---|---|
| Objetivo | Saber qué pedir hoy y armar las órdenes en un clic |
| Proceso | PR-PROC-03 · UC-PROC-06 |
| Actor / permisos | Encargado · `PURCHASES_VIEW` (armar `PURCHASES_MANAGE`) |
| Entrada | Sub-navegación «Sugerencia» |
| Layout | Una tarjeta por proveedor habitual (EXISTENTE, `:854-866`: Producto · Disponible · Mínimo · Costo · Pedir) y una «Sin proveedor habitual» |
| Componentes | Tarjetas con tabla editable, `Button` «Armar orden» por tarjeta |
| Datos mostrados | Lo EXISTENTE + caja, «más barato en <otro proveedor>» si corresponde (D-PROC-12) |
| Acciones | Editar cantidad; quitar línea; cambiar proveedor de la línea; armar orden |
| Validaciones front | Cantidad > 0, respeta múltiplo (aviso, no bloqueo) |
| Estados | Vacío: «Todo tu stock está sobre el mínimo» |
| Habilitado/deshabilitado | «Armar orden» deshabilitado en «Sin proveedor habitual» hasta elegir uno |
| Confirmaciones | Ninguna (crea un borrador) |
| Navegación | Armar orden → V02 con el borrador |
| Endpoints | `GET /sugerencia-compra`, `POST /sugerencia-compra/orden` |
| Eventos de negocio | `PurchasesOrderDrafted` (origen SUGERENCIA) |
| Eventos PI (UI) | — |
| Responsive / a11y | Tarjetas apiladas |
| Criterios de aceptación | CA-V10-1: un producto con mínimo 10 y disponible 3 sugiere 17 unidades (redondeado a cajas). CA-V10-2: un proveedor inactivo no aparece. |

### 27.13 PROC-V11 — Registrar factura del proveedor

| Atributo | Especificación |
|---|---|
| Objetivo | Dejar la deuda con el importe real y su vencimiento |
| Proceso | PR-PROC-06 · UC-PROC-12 · D-PROC-05, D-PROC-20 |
| Actor / permisos | Encargado · `PURCHASES_MANAGE` |
| Entrada | V03 «Cargar factura»; V04 opción en el mismo paso |
| Layout | Tipo (Factura, Remito, Nota de crédito, Nota de débito), letra, punto de venta, número, fecha, vencimiento (precalculado), importe; órdenes que cubre con importe aplicado (precargada la actual con su recibido valorizado); diferencia y motivo; adjunto (foto o PDF) |
| Componentes | Formulario, tabla de órdenes, carga de archivo |
| Datos mostrados | Recibido valorizado de cada orden; diferencia |
| Acciones | Guardar |
| Validaciones front | Número obligatorio; fecha ≤ hoy; importe ≥ 0; si hay diferencia, motivo |
| Estados | Error `DOCUMENT_NUMBER_DUPLICATE`, `DOCUMENT_ADJUSTMENT_REASON_REQUIRED`; Éxito → V03 |
| Habilitado/deshabilitado | «Guardar» deshabilitado con diferencia sin motivo |
| Confirmaciones | Ninguna |
| Navegación | → V03 |
| Endpoints | `POST /proveedores/:id/documentos` |
| Eventos de negocio | `PurchasesSupplierDocumentRegistered` |
| Eventos PI (UI) | — |
| Responsive / a11y | Foto del comprobante desde la cámara en móvil (`accept="image/*,application/pdf"`) |
| Criterios de aceptación | CA-V11-1: una factura de $10.500 sobre $10.000 recibidos pide motivo y deja el saldo en $10.500. CA-V11-2: el vencimiento es fecha + plazo del proveedor. |

### 27.14 PROC-V12 — Pagar al proveedor

| Atributo | Especificación |
|---|---|
| Objetivo | Registrar el pago y bajar el saldo, sacando el efectivo de la caja si corresponde |
| Proceso | PR-PROC-07 · UC-PROC-13 · D-PROC-04, D-PROC-07 |
| Actor / permisos | Encargado, Dueño · `PURCHASES_MANAGE` (o `PURCHASES_PAY`); efectivo además caja abierta del usuario |
| Entrada | V03 «Pagar»; V14 |
| Layout | Saldo de la orden; monto (precargado con el saldo); medio (Efectivo, Transferencia, Cheque, Otro); referencia (obligatoria en cheque y transferencia); notas; aviso «Sale de tu caja» si es efectivo, con el estado de la caja |
| Componentes | Formulario, `select` de medio, `Button` primario |
| Datos mostrados | Saldo, vencimiento, caja abierta (sí/no) |
| Acciones | Pagar |
| Validaciones front | 0 < monto ≤ saldo; referencia según medio; efectivo con caja cerrada deshabilita «Pagar» |
| Estados | Enviando; Error `PAYMENT_EXCEEDS_BALANCE`, `PAYMENT_CASH_CLOSED`, `PAYMENT_REFERENCE_REQUIRED`; Éxito: V03 con «Pagaste $X a <proveedor>. Saldo $Y» |
| Habilitado/deshabilitado | Ver validaciones |
| Confirmaciones | «Vas a pagar $X a <proveedor> en <medio>» |
| Navegación | → V03 |
| Endpoints | `GET /caja/estado`, `POST /compras/:id/pagos {monto, medio, referencia, notas, idempotencyKey}` |
| Eventos de negocio | `PurchasesSupplierPaid` (+ `Cash*` de egreso, emitido por Cash) |
| Eventos PI (UI) | — |
| Responsive / a11y | Monto con `inputMode="decimal"`; aviso de caja como texto, no solo color |
| Criterios de aceptación | CA-V12-1: una orden recibida por $10.000 acepta un pago de $4.000 y queda en $6.000. CA-V12-2: con caja cerrada no se puede pagar en efectivo. CA-V12-3: el pago en efectivo aparece como egreso en la caja. CA-V12-4: doble clic crea un solo pago. |

**Flujo:** `Clic «Pagar»` → confirmación → `POST /compras/:id/pagos {…, idempotencyKey}` → BR-PROC-031..035, BR-PROC-038 → transacción con bloqueo de la orden (pago, egreso de caja si es efectivo, saldo en Decimal, auditoría, outbox) → `201 {pago, saldo}` → V03 con aviso → `PurchasesSupplierPaid`.

### 27.15 PROC-V13 — Devolver al proveedor

| Atributo | Especificación |
|---|---|
| Objetivo | Sacar del stock lo que se devuelve y bajar la deuda |
| Proceso | PR-PROC-08 · UC-PROC-14 · D-PROC-08 |
| Actor / permisos | Encargado · `PURCHASES_MANAGE` |
| Entrada | V03 «Devolver» (solo con recepciones) |
| Layout | Líneas recibidas con cantidad a devolver y lote (automático: el que vence antes; o elegido); motivo; botón «Registrar devolución» |
| Componentes | Tabla editable, `select` de lote, campo motivo |
| Datos mostrados | Recibido, ya devuelto, disponible no reservado por lote, costo |
| Acciones | Registrar |
| Validaciones front | Motivo obligatorio; 0 < cantidad ≤ disponible |
| Estados | Error `RETURN_STOCK_INSUFFICIENT`; Éxito: V03 con «Devolviste N productos. Saldo $Y. Esperá la nota de crédito del proveedor» |
| Habilitado/deshabilitado | Deshabilitado sin líneas > 0 |
| Confirmaciones | «Vas a sacar del stock N unidades y bajar $X de la deuda» |
| Navegación | → V03; «Cargar nota de crédito» → V11 |
| Endpoints | `POST /compras/:id/devoluciones {items, motivo, idempotencyKey}` |
| Eventos de negocio | `PurchasesGoodsReturned` |
| Eventos PI (UI) | — |
| Responsive / a11y | Tarjeta por producto en móvil |
| Criterios de aceptación | CA-V13-1: devolver 2 unidades de un lote baja el lote y el saldo por 2 × costo. CA-V13-2: no se puede devolver stock reservado. |

### 27.16 PROC-V14 — A pagar

| Atributo | Especificación |
|---|---|
| Objetivo | Ver qué hay que pagar y cuándo |
| Proceso | PR-PROC-09 · UC-PROC-15 · D-PROC-20 |
| Actor / permisos | Dueño, Encargado · `PURCHASES_VIEW` |
| Entrada | Sub-navegación; KPI de V01 |
| Layout | Total adeudado, vencido y de esta semana; lista agrupada (Vencido · Esta semana · Más adelante), y dentro por proveedor |
| Componentes | `MetricCard`, lista agrupada, `Button` «Pagar» por fila |
| Datos mostrados | Proveedor, orden, documento, vencimiento, días de atraso, saldo |
| Acciones | Pagar; abrir orden; filtrar por proveedor |
| Validaciones front | — |
| Estados | Vacío: «No le debés nada a nadie» |
| Habilitado/deshabilitado | «Pagar» oculto sin permiso |
| Confirmaciones | — |
| Navegación | → V12, V03 |
| Endpoints | `GET /compras/a-pagar` |
| Eventos de negocio | — |
| Eventos PI (UI) | — |
| Responsive / a11y | Grupos con encabezados reales (`h2`) |
| Criterios de aceptación | CA-V14-1: una orden con vencimiento ayer y saldo aparece en «Vencido». CA-V14-2: el total coincide con la suma de saldos. |

### 27.17 User journey y wireflow

```mermaid
journey
    title Un pedido a la distribuidora, de punta a punta
    section Lunes
      Mira la sugerencia: 4: Encargado
      Compara dos proveedores de la cerveza: 3: Encargado
      Arma y emite la orden: 5: Encargado
    section Miércoles
      Llega el camión y recibe con lotes: 4: Encargado
      Faltan 2 cajas, carga la factura: 3: Encargado
      Cierra la orden con faltante: 4: Encargado
    section A los 30 días
      Ve el vencimiento en A pagar: 5: Dueño
      Paga por transferencia: 5: Dueño
```

### 27.18 Estados de pantalla

| Vista | Carga | Vacío | Error | Éxito | Sin permiso |
|---|---|---|---|---|---|
| V01 | esqueleto | texto + «Nueva orden» | banner + reintentar | tabla | 403 del layout del panel |
| V02 | buscando | «Agregá productos» | mensaje por código | → V03 | 403 |
| V03 | esqueleto | — | 404 | detalle | 403 |
| V04 | enviando | «No hay nada pendiente» | mensaje por código | → V03 | 403 |
| V05–V07 | esqueleto | textos de §27 | mensaje | tabla | 403 |
| V08 | procesando | — | `IMPORT_FILE_INVALID` | resumen | 403 |
| V09–V14 | esqueleto | textos de §27 | mensaje | contenido | 403 |

### 27.19 Secuencia frontend/backend — recibir (TO-BE)

```mermaid
sequenceDiagram
    actor E as Encargado
    participant UI as Panel (V04)
    participant API as PurchasesController
    participant S as PurchaseReceiptsService
    participant INV as Inventory
    participant CAT as Catalog (product-cost)
    participant DB as PostgreSQL
    E->>UI: Confirmar recepción
    UI->>API: POST /compras/:id/recepciones {items, idempotencyKey}
    API->>S: receive(businessId, id, dto, userId)
    S->>DB: buscar recepción por (businessId, idempotencyKey)
    alt ya existe
      S-->>API: misma respuesta
    else nueva
      S->>DB: BEGIN, SELECT compra FOR UPDATE
      S->>S: validar estado y pendientes (BR-PROC-019..021)
      S->>DB: crear RecepcionCompra
      S->>CAT: applyEntryCosts(tx, líneas)
      S->>INV: registrarEntrada(tx, lote, movimiento)
      S->>DB: cantidadRecibida += , estado, saldo += valorizado
      S->>DB: AuditLog + outbox PurchasesGoodsReceived
      S->>DB: COMMIT
      S-->>API: {recepcion, preciosARevisar, saldo}
    end
    API-->>UI: 201
    UI-->>E: «Recibiste N productos»
```

## 28. Integración con Process Intelligence & Data Mining

Alineado con `SPEC-PI-001` y el módulo `apps/api/src/process-intelligence/` (hoy tiene `cash-event-log.ts` y `order-event-log.ts`; Compras no emite nada). Compras **produce** eventos; PI **posee** el event log, los modelos y los tableros analíticos. Nada de esto usa el motor BPMN.

### A. Captura de eventos

Catálogo en §25. Eventos de UI opcionales y agregados (sin datos personales): `ui.purchases.order.started`, `ui.purchases.order.abandoned`, `ui.purchases.pricelist.uploaded` (D-PROC-16).

### B. Contrato canónico

| Campo | Valor en Compras |
|---|---|
| `tenant_id` | `businessId` del contexto resuelto (nunca del cliente) |
| `process_id` | `PR-PROC-04` (ciclo de la orden), `PR-PROC-02` (lista de precios), `PR-PROC-07` (pago) |
| `process_instance_id` | `compraId`; `importacionListaId` para listas |
| `process_version` | versión del BPMN TO-BE (`SSD-PROC-001-TO-BE@1`) |
| `activity_id` | id de la tarea BPMN (`Task_Emitir`, `Task_Recibir`, `Task_Pagar`, …) |
| `event_id` | UUID v4 generado en la transacción |
| `entity_type` / `entity_id` | `Compra`, `RecepcionCompra`, `PagoProveedor`, `DevolucionProveedor`, `DocumentoProveedor` / id |
| `previous_state` / `current_state` | `BORRADOR→EMITIDA`, `EMITIDA→RECEPCION_PARCIAL`, …; estado de pago derivado |
| `occurred_at` | `createdAt` del registro (servidor) |
| `recorded_at` | hora de escritura en outbox |
| `actor_id` | `usuarioId` seudonimizado en el log analítico |
| `correlation_id` | `idempotencyKey` del comando (o id de request) |
| `causation_id` | `event_id` causante (recepción → pago) |
| `result` | `OK` / código del §17 |
| `source` | `PANEL`, `SUGGESTION`, `IMPORT`, `SYSTEM` |

Separación: evento de dominio (hecho de negocio, versionado) ≠ evento de proceso (proyección al log con `activity_id`) ≠ log técnico (pino/HTTP) ≠ métrica de infraestructura.

### C. Casos de análisis

- Duración: emisión → primera recepción (**lead time del proveedor**), recepción → pago (**días de pago reales vs plazo**), sugerencia → orden emitida.
- Frecuencia y volumen: órdenes por proveedor, por semana; importe comprado por proveedor.
- Excepciones: recepciones con faltante, cierres con faltante, devoluciones, diferencias factura vs recibido.
- Reversiones: cancelaciones (y en qué estado), pagos inversos.
- Patrones por negocio y operador (agregado, sin ranking de personas).
- Variantes: orden manual vs sugerida; recibida en una vez vs en varias; pagada antes o después del vencimiento.
- Cumplimiento: pagos en efectivo sin egreso de caja (debe ser 0); recepciones sin factura después de N días.
- Anomalías: costo recibido con variación > X % sobre la lista; pagos duplicados por importe y fecha; proveedor nuevo con pago grande el mismo día.
- **Propios de Compras:** **fill rate del proveedor** (recibido / pedido), **puntualidad** (recepción vs fecha esperada), **inflación de costos por proveedor** (variación de lista mes a mes), ahorro posible (comprado al habitual vs más barato vigente), rotación del stock comprado (con Inventory), días de deuda (DPO).

### D. Data Mining

Predicción de demanda por producto para mejorar la sugerencia (reemplazar `mínimo×2` por una cantidad basada en ventas, insumo de Inventory/Ventas); predicción del lead time por proveedor; detección de anomalías de costo; clustering de proveedores por desempeño (puntualidad, fill rate, precio). Las asociaciones no son causalidad. Mínimo de datos: 6 meses con ≥ 20 órdenes por proveedor. Un puntaje de proveedores es analítico y no cambia nada solo: la decisión de habitual es de una persona.

### E. Process Mining

- **Discovery:** reconstruir PR-PROC-04 desde `PurchasesOrderDrafted` → `Issued` → `GoodsReceived*` → `SupplierDocumentRegistered` → `SupplierPaid*` → (`Closed` | `Cancelled`) por `compraId`.
- **Variantes:** frecuencia de cada secuencia.
- **Performance:** tiempos entre actividades.
- **Conformance:** contra el BPMN TO-BE (pago antes de recepción = desvío; recepción sin emisión = desvío; cancelación con recepciones = imposible por regla).
- **Omitidas / inesperadas:** orden emitida sin recepción tras N días; recibida sin factura; con saldo vencido.
- **Cuellos de botella:** proveedores con lead time alto; órdenes que esperan factura.
- **Backfill AS-IS** desde `Compra`, `RecepcionCompra`, `PagoProveedor`, `DevolucionProveedor`, `AuditLog` (reprocesable).

### F. Visualización

En Compras: KPIs de V01 y V14 y, en la ficha del proveedor (V06), 3 indicadores de proceso (fill rate, puntualidad, días de pago). En el módulo PI: mapas de proceso, variantes, conformance, modelos. Compras no guarda modelos ni resultados analíticos.

### G. Gobierno de datos

| Aspecto | Regla |
|---|---|
| Idempotencia | `event_id` único; el consumidor descarta repetidos |
| Orden y correlación | `occurred_at` + secuencia del outbox por instancia |
| Duplicados | dedupe por `event_id`; reintentos del comando (misma clave) no generan eventos nuevos |
| Eventos tardíos | aceptados y reubicados por `occurred_at` |
| Retención | log analítico 24 meses; datos personales seudonimizados |
| Calidad | completitud diaria: #recepciones = #`PurchasesGoodsReceived` |
| Multi-tenant | `tenant_id` obligatorio; RLS en el event log |
| Auditoría | `AuditLog` sigue siendo la fuente legal; el event log es analítico |
| Versionado | `schema_version` por evento; cambios aditivos |
| Reprocesamiento | reconstrucción desde tablas operativas |
| Consistencia | outbox en la misma transacción cuando exista `ProcessOutbox` (Process Platform D2; hoy no existe en `schema.prisma`) |

## 29. Seguridad y aislamiento multi-tenant

- Autenticación: token del panel; `ApprovedDossierGuard` en ambos controladores (EXISTENTE).
- Autorización: `@RequirePermission` + `@CanonicalPermission` por endpoint (EXISTENTE); TO-BE `PURCHASES_RECEIVE` y `PURCHASES_PAY` para segregar (D-PROC-10).
- Tenancy: `businessId` del contexto, `forCompany(businessId)` en todas las consultas, FK compuestas `[businessId, id]` en todas las relaciones de Compras (EXISTENTE; test `p18-5-claves-compuestas-compras`, `t12-3-business-id-compras`). RLS por `businessId` (fase 4a).
- Recursos anidados: pago, recepción y devolución verifican que la compra sea del negocio y que cada `compraItemId` y `loteId` pertenezca a esa compra (EXISTENTE en recepción y devolución); el documento del proveedor debe verificar que cada `compraId` sea del mismo proveedor y negocio (PROPUESTO).
- Archivos: la lista importada y los adjuntos se guardan por negocio, con tamaño y tipo limitados; se parsean sin ejecutar macros (XLSX como datos).
- Datos personales: proveedores son en general personas jurídicas; si es persona física, CUIT, teléfono y email son datos personales: no se registran en logs técnicos.
- Pruebas de aislamiento: `p21-1-proveedores-y-sugerencia` («no access to another business»); TO-BE: una por endpoint nuevo.

## 30. Integridad transaccional y concurrencia

| Comando | Transacción | Concurrencia | Idempotencia |
|---|---|---|---|
| Crear / editar orden | una transacción | edición solo en BORRADOR, con `updatedAt` como versión (409 si cambió) | no necesaria |
| Emitir | trigger asigna número en el mismo UPDATE | `WHERE estado='BORRADOR'` | repetir devuelve la orden emitida |
| Recibir | una transacción: recepción, costos, stock, saldo, auditoría, outbox | `SELECT … FOR UPDATE` de la compra; revalidar pendiente adentro | `(businessId, idempotencyKey)` |
| Pagar | una transacción: pago, egreso de caja, saldo | `FOR UPDATE` de la compra; saldo leído adentro | `(businessId, idempotencyKey)` |
| Devolver | una transacción (EXISTENTE) | `updateMany … cantidad gte` (EXISTENTE) + `FOR UPDATE` de la compra para el saldo | `(businessId, idempotencyKey)` |
| Aplicar lista | una transacción por lista (≤ 5.000 renglones) | estado REVISION → APLICADA con `WHERE estado='REVISION'` | `(businessId, idempotencyKey)` |

Compensaciones: no hay sagas; un error revierte todo. Correcciones posteriores: cancelación, cierre, devolución, pago inverso, nota de crédito.

## 31. Auditoría y trazabilidad

AS-IS: solo `recordAuditMany` de cambios de costo en la recepción (`purchases.service.ts:344`). TO-BE (D-PROC-17): `AuditLog` en alta/edición/baja de proveedor, cambio manual de costo en el catálogo, aplicación de lista (resumen), crear/editar/emitir/cancelar/cerrar orden, recepción, documento, pago y devolución, con actor, acción, objeto, antes/después y motivo. Visible en la pestaña «Historial» de V03 y para `AUDIT_VIEW_OWN`.

## 32. Observabilidad y métricas

- Logs: un log por comando con `businessId`, `compraId`, resultado y duración; sin datos personales ni importes de proveedores en logs técnicos.
- Métricas: latencia p95 de `POST /compras/:id/recepciones` y `/pagos`; errores por código del §17; tamaño y duración de importaciones de lista.
- Alertas: tasa de 5xx en Compras > 1 % en 15 minutos; importación > 60 s.

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-PROC-01 | Latencia de recibir/pagar | p95 < 800 ms con 50 líneas |
| NFR-PROC-02 | Importación de lista | 5.000 renglones en < 30 s |
| NFR-PROC-03 | Listados | paginados de a 50; p95 < 300 ms |
| NFR-PROC-04 | Precisión | importes Decimal(18,2), costos Decimal(18,4) |
| NFR-PROC-05 | Disponibilidad | la del panel; sin dependencias externas en el camino crítico |
| NFR-PROC-06 | Accesibilidad | WCAG 2.1 AA en las vistas del §27 |
| NFR-PROC-07 | Uso en depósito | V04 usable en celular con una mano |

## 34. Testing y estrategia QA

**Pruebas EXISTENTES** (verificadas en el árbol, no ejecutadas en esta revisión):

| Tipo | Archivo | Cubre |
|---|---|---|
| Unit | `apps/api/src/purchases/purchases.service.spec.ts` | número de lote repetido → 409 |
| Unit | `apps/api/src/purchases/cuit.spec.ts` | CUIT |
| Integración | `apps/api/test/integration/p21-1-proveedores-y-sugerencia*` | datos fiscales, último costo y habitual, sugerencia, cajas/mínimo, aislamiento |
| Integración | `p44-presentaciones-mostrador-compras*` | comprar cajas x12 |
| Integración | `p18-5-claves-compuestas-compras*`, `t12-3-business-id-compras*` | claves compuestas y businessId |
| Integración | `b3-producto-proveedor*`, `b3-devolucion-proveedor-item*`, `b3-provider-payment-return-characterization*` | caracterización (siembra `saldo` a mano) |
| Unit panel (vitest) | `apps/wapsell-remix/tests/purchases.test.ts`, `purchases-kpis.test.ts`, `supplier-catalog.test.ts`, `suppliers-d1.test.ts`, `purchase-packs.test.ts` | utilidades del panel: resumen de ítems, KPIs, costo y antigüedad de lista, CUIT, plazo, sugerencia, cajas |

**Huecos:** ningún test paga una compra creada por la API (H-01); no hay prueba de concurrencia de recepción ni de pago; Playwright existe (`apps/wapsell-remix/playwright.config.ts`; `tests/e2e` tiene `auth`, `dashboard`, `products` y `single-fetch`, ninguno de Compras) pero **no corre en CI** (`.github/workflows/test.yml` y `b4-verification.yml` corren unit e integración HTTP).

**Plan TO-BE por decisión** (cada PR trae sus pruebas):

| Nivel | Pruebas nuevas |
|---|---|
| Unit | cálculo de total y saldo en Decimal; transiciones del §21; emparejamiento de renglones de lista; vencimiento por plazo |
| Integración HTTP (Postgres, shadow y enforce) | crear → emitir → recibir parcial → recibir resto → factura → pagar → saldo 0; pago con saldo 0 rechazado; efectivo sin caja 409; efectivo con caja crea egreso; misma clave dos veces = una recepción / un pago; dos recepciones concurrentes no superan lo pedido; cancelar con recepciones 409; cerrar con faltante; devolución baja saldo; aislamiento por negocio en cada endpoint nuevo; permiso faltante 403 |
| E2E Playwright | flujo del encargado: sugerencia → orden → recibir → pagar; importar una lista de 20 renglones; se propone sumar un job de Playwright al workflow de CI para Compras |
| Regresión | suites existentes de Compras, Inventario y Caja en verde |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-PROC-001 | Un encargado arma una orden desde la sugerencia, la emite y la orden queda con número en su negocio |
| UAT-PROC-002 | Un usuario sin `PURCHASES_MANAGE` no puede crear, emitir, recibir ni pagar (403) y no ve los botones |
| UAT-PROC-003 | Una orden de otro negocio no se puede leer ni modificar (404) |
| UAT-PROC-004 | Repetir una recepción o un pago con la misma clave no duplica |
| UAT-PROC-005 | Cancelar una orden con recepciones se rechaza sin cambiar nada |
| UAT-PROC-006 | Una falla en medio de una recepción no deja stock ni saldo a medias |
| UAT-PROC-007 | Cada evento publicado corresponde a un cambio confirmado y tiene `correlation_id` |
| UAT-PROC-008 | El historial de una orden muestra quién la creó, emitió, recibió y pagó |
| UAT-PROC-009 | «A pagar» y los saldos respetan negocio y permisos |
| UAT-PROC-010 | Una devolución o un pago inverso conservan el registro original |
| UAT-PROC-011 | Una orden recibida por $10.000 acepta un pago de $4.000 y queda con saldo $6.000 |
| UAT-PROC-012 | Un pago en efectivo con caja abierta aparece como egreso en la caja; con caja cerrada se rechaza |
| UAT-PROC-013 | Importar la lista real de un proveedor de Otra Ronda Más actualiza los costos emparejados y deja listados los no emparejados |
| UAT-PROC-014 | La comparación muestra el costo por unidad base de cada proveedor de un producto |
| UAT-PROC-015 | Una orden con faltante se cierra con motivo y su saldo queda por lo recibido |
| UAT-PROC-016 | Una factura con importe distinto pide motivo y ajusta el saldo |

UAT-PROC-001..010 conservan el sentido de v0.1 §12; 011..016 son nuevos.

## 36. Migración y compatibilidad

- Todas las migraciones propuestas son **aditivas** (§19.2). Ninguna borra columnas ni datos; `numeroFactura`, `fechaVencimientoPago` y `medioPago` quedan DEPRECADO y se conservan. Si una decisión elegida necesitara borrar, se pide el sí explícito del Owner y un backup del día (regla del Owner).
- **Backfill del saldo** (D-PROC-04): antes, consulta de solo lectura en producción que el Owner corre (órdenes por estado, Σ recibido valorizado, Σ pagos); después, migración que recalcula `saldo` y la misma consulta para comparar. Backup del día antes de desplegar.
- **Backfill del número** (D-PROC-03): órdenes ya emitidas numeradas por `fechaOrden`, `id`.
- **CUIT único** (D-PROC-15): consulta previa de duplicados; si hay, se resuelven a mano antes del índice.
- API: campos nuevos opcionales; `medioPago` texto sigue aceptado y se mapea a `medio`.
- Panel: las rutas nuevas reemplazan las pestañas; `?tab=proveedores` y `?tab=sugerencia` redirigen a las rutas nuevas.
- Rollback: cada PR es reversible por revert; las migraciones aditivas no se revierten (columnas sin uso no rompen).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R-PROC-01 | Pagos a proveedor hoy imposibles desde la API: se paga por fuera y la deuda no refleja la realidad | Alta | Alto | D-PROC-04 primero, con test |
| R-PROC-02 | Backfill de saldo con datos reales distintos de lo esperado | Media | Medio | Consulta previa de solo lectura y comparación posterior |
| R-PROC-03 | Plazo: 15 días hasta el 1/1 con Ventas, Compras e Inventario | Alta | Alto | Orden de §37.3: primero lo que rompe plata (saldo, caja, Decimal), después UI, al final listas y comparación |
| R-PROC-04 | Listas de proveedores con formatos muy distintos (PDF) | Alta | Medio | 1/1 solo CSV/XLSX; PDF fuera de alcance |
| R-PROC-05 | Emparejamiento por nombre equivocado cambia el costo de otro producto | Media | Alto | Nunca automático por nombre (BR-PROC-040, CA-V08-2) |
| R-PROC-06 | Desacoplar Compras de Inventory rompe la recepción | Baja | Alto | D-PROC-19=A: mismo comportamiento, solo mover la escritura a un servicio de Inventory, con las suites actuales en verde |
| R-PROC-07 | Playwright sin CI: la UI nueva queda sin red de seguridad | Media | Medio | Job de Playwright en CI para Compras |

### 37.2 Decisiones (APROBADAS por el Owner el 2026-12-19, alternativa recomendada)

| ID | Pregunta | Alternativas | Impacto | Recomendación | ¿Para el 1/1? | Estado |
|---|---|---|---|---|---|---|
| D-PROC-01 | ¿Renombrar el archivo a `SSD-PROC-001_…`? | A) Ahora · B) Al aprobar · C) Nunca | Enlaces | **B** (igual que D-CASH-16 y D-SAL-01) | — | **APROBADA** 2026-12-19 |
| D-PROC-02 | ¿Cómo es el «nuevo módulo Compras» en el panel? | A) Módulo con rutas propias: Órdenes, Proveedores (con su catálogo), Catálogos, Recepciones, Facturas y pagos, Devoluciones, Sugerencia, A pagar · B) Seguir con una pantalla con más pestañas · C) Proveedores como módulo aparte de Compras | Frontend | **A** (es lo que pediste: proveedores y catálogos dentro de Compras) | Sí | **APROBADA** 2026-12-19 |
| D-PROC-03 | ¿Cómo se numera la orden? | A) Trigger en la base al emitir + UNIQUE por negocio (como `Pedido` y `Venta`, D-SAL-03) · B) UNIQUE + reintento en el servicio · C) Sin número | Migración aditiva | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-04 | ¿Cuándo nace la deuda con el proveedor? | A) Al recibir, por lo recibido × costo de la línea; la factura ajusta · B) Al emitir, por el total pedido · C) Solo al cargar la factura | Saldo, backfill | **A** (lo que llegó es lo que se debe; arregla H-01 sin depender de cargar facturas) | **Sí, primero** | **APROBADA** 2026-12-19 |
| D-PROC-05 | ¿Cómo se registra la factura del proveedor? | A) Documento del proveedor (factura, remito, NC, ND) ligado a una o varias órdenes, con ajuste y motivo · B) Solo número y fecha en la orden (columnas que ya existen) · C) No registrarla | Tablas nuevas | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-06 | ¿El pago es por orden o a la cuenta del proveedor? | A) A la cuenta del proveedor, imputado a órdenes por vencimiento · B) Por orden (como hoy, arreglado) · C) Ambos | Modelo de pagos | **B para el 1/1 y A después** | B sí, A no | **APROBADA** 2026-12-19 |
| D-PROC-07 | ¿Un pago en efectivo sale de la caja? | A) Sí: exige caja abierta y crea el egreso `PagoProveedor` en la misma transacción; medio tipificado · B) No (como hoy) · C) Preguntar en cada pago si sale de la caja | Cash, SSD-CASH-001 | **A** | Sí | **APROBADA** 2026-12-19 (la salida de caja ya está en D-CASH-23 / BR-CASH-042, #567; falta el medio tipificado) |
| D-PROC-08 | ¿La devolución baja la deuda? | A) Sí, al costo de la línea, y se espera la NC que ajusta la diferencia · B) No hasta cargar la NC · C) No (como hoy) | Saldo | **A** (coherente con D-PROC-04=A) | Sí | **APROBADA** 2026-12-19 |
| D-PROC-09 | ¿Cancelar, editar y cerrar órdenes? | A) Editar borrador; cancelar borrador o emitida sin recepciones; cerrar con faltante la parcial; todo con motivo · B) Solo cancelar borradores · C) Nada | Enum + 2 valores | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-10 | ¿Aprobación de compras y permisos separados? | A) Sin aprobación; `PURCHASES_MANAGE` alcanza · B) Aprobación por encima de un monto por negocio + `PURCHASES_RECEIVE` y `PURCHASES_PAY` · C) Siempre aprobación | Catálogo de permisos | **A para el 1/1**, B después (v0.1 proponía aprobación: H-19) | A sí | **APROBADA** 2026-12-19 |
| D-PROC-11 | ¿Cómo se carga la lista de precios del proveedor? | A) Importar CSV/XLSX con mapeo, emparejamiento (código conocido, GTIN, nombre sugerido) y revisión antes de aplicar · B) Solo a mano (como hoy) · C) Integración automática con proveedores | Tablas nuevas | **A** | Sí (CSV/XLSX) | **APROBADA** 2026-12-19 |
| D-PROC-12 | ¿Comparar proveedores? | A) Vista por producto con costo por unidad base y antigüedad de lista, y aviso en la sugerencia · B) Solo el habitual (como hoy) · C) Elegir solo el más barato en la sugerencia | Lectura | **A** (la decisión la toma una persona) | Sí | **APROBADA** 2026-12-19 |
| D-PROC-13 | ¿Idempotencia y concurrencia de recepción y pago? | A) `idempotencyKey` por negocio + bloqueo de la orden y validación dentro de la transacción · B) Solo mover la validación adentro · C) Dejar como está | Migración aditiva | **A** (mismo patrón que `Pago`, D-SAL-12) | Sí | **APROBADA** 2026-12-19 |
| D-PROC-14 | ¿Importes en Decimal? | A) `Prisma.Decimal` en total, saldo, pagos y sugerencia · B) Redondear a 2 al final · C) Dejar | Código | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-15 | ¿Baja de proveedores y CUIT único? | A) `activo` (baja lógica con motivo) + CUIT único por negocio · B) Borrar si no tiene compras · C) Nada | Migración aditiva | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-16 | ¿Eventos para PI? | A) Outbox de D2 · B) Backfill desde tablas hasta que exista D2 · C) Ambos | Arquitectura | **C** (igual que D-SAL-11; nada del motor BPMN) | B sí | **APROBADA** 2026-12-19 |
| D-PROC-17 | ¿Qué se audita? | A) Todas las escrituras del §31 · B) Solo plata (pagos, devoluciones) · C) Como hoy | `AuditLog` | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-18 | ¿Qué hacemos con OR-B4-052 y OR-B4-046 citados en código y ausentes en docs? | A) Registrarlos en el Decision Register con lo que el código implementa, para tu aprobación · B) Quitar las citas del código · C) Dejar | Documental | **A** | Sí (doc) | **APROBADA** 2026-12-19 |
| D-PROC-19 | ¿Dónde vive la recepción (ADR-002 pide un dominio Receiving)? | A) Sigue en Compras; la escritura de lotes y movimientos pasa a un servicio de Inventory; se registra el desvío de ADR-002 · B) Crear el dominio Receiving ya · C) Dejar la escritura directa | Límite de dominios | **A** | Parcial (registrar el desvío sí; mover la escritura después de Inventario) | **APROBADA** 2026-12-19 |
| D-PROC-20 | ¿Vencimientos de pago? | A) Vencimiento = fecha del documento (o de la recepción) + plazo del proveedor; vista «A pagar» y aviso en el resumen de la mañana · B) Solo mostrar la fecha · C) Nada | Lectura | **A** | Sí | **APROBADA** 2026-12-19 |
| D-PROC-21 | ¿Claves de `ProductoProveedor`? | A) Agregar `[businessId, id]` y `[businessId, productoId, proveedorId]` (patrón del resto) · B) Dejar como está · C) Rehacer la tabla | Índices | **A** | No (después del 1/1) | **APROBADA** 2026-12-19 |
| D-PROC-22 | ¿Moneda? | A) Solo pesos para el 1/1 · B) Multi-moneda con cotización · C) Pesos y dólares sin conversión | Modelo | **A** | Sí | **APROBADA** 2026-12-19 |

### 37.3 Orden de implementación (aprobado 2026-12-19) y avance

Ventas cierra el 17/12 desde la sesión de la PC del Owner. Compras va del 18 al 23/12, antes de Inventario. Un PR por paso, con pruebas, en borrador para que el Owner lo mergee (mergear despliega a producción).

El Owner aprobó el 2026-12-19 a las 00:46 UTC, un día después de la fecha prevista para el paso 1, así que las fechas corren un día y el cierre sigue el 23/12.

| Paso | Decisiones | Qué entrega | Fecha objetivo | Estado |
|---|---|---|---|---|
| 1 | D-PROC-04, 13, 14 | Pagar funciona: la deuda nace al recibir (lo recibido × costo de la línea), importes en Decimal, recepción y pago con clave de idempotencia y bloqueo de la compra; test de integración que en `main` falla | 19/12 | Mergeado (#609) |
| 1b | D-PROC-04 (backfill) | Recalcular `saldo` de las compras existentes. Migración que cambia datos: va en su propio PR, con la consulta previa de solo lectura y el backup del día que corre el Owner (§36) | 19–20/12 | Mergeado (#612) |
| 2 | D-PROC-03, 09 | Número de OC (trigger `Compra_numerar` al emitir, las ya emitidas numeradas por antigüedad), editar borrador, cancelar (borrador o emitida sin recepciones) y cerrar con faltante, con motivo; estados `CANCELADA` y `CERRADA` | 19/12 | Mergeado (#610) |
| 3 | D-PROC-07, 08 | Medio de pago tipificado `MedioPagoProveedor` (referencia obligatoria en cheque y transferencia; `medioPago` texto se sigue aceptando y se mapea; la salida de caja ya está en D-CASH-23, #567); la devolución baja el saldo al costo de la línea (nunca debajo de 0), guarda el importe y acepta clave de idempotencia | 19/12 | Mergeado (#611) |
| 4 | D-PROC-15, 17, 18 | Baja de proveedor, CUIT único, auditoría, rulings registrados | 21/12 | MERGEADO en PR #712 (2026-12-28). Baja y reactivación con motivo (`POST /proveedores/:id/baja` y `/reactivar`); un proveedor dado de baja no recibe órdenes nuevas ni agrupa la sugerencia, y sus órdenes abiertas siguen. CUIT único por negocio: validado en la API y con índice `Proveedor_businessId_cuit_key` (la consulta de duplicados del §36 la corrió el Owner en producción el 2026-12-28: 0 filas). Auditoría (tema «Compras y proveedores») de alta, edición, baja y reactivación de proveedores y de crear, editar, emitir, cancelar, cerrar, recibir, pagar y devolver. OR-B4-046 y OR-B4-052 registrados desde el código, pendientes de confirmación del Owner. Quedan para el paso 7 la auditoría del cambio manual de costo en el catálogo del proveedor y la de aplicar una lista (la de aplicar una lista entra con PR #727, `LISTA_PROVEEDOR_APLICADA`) |
| 5 | D-PROC-02 | Módulo Compras con rutas: V01–V07, V10, V12, V13 | 22/12 | HECHO. Parte 1, PR #712 (2026-12-28, Owner confirma D-PROC-02): Compras sale de «Gestión de Inventario» y es un ítem propio de la barra lateral con tres rutas, Compras (`/panel/compras`), Proveedores (`/panel/compras/proveedores`) y Sugerencia (`/panel/compras/sugerencia`); los enlaces viejos `?tab=` redirigen. Parte 2, PR #725 (mergeado 2026-12-28): V12 pagar y V13 devolver en el detalle de la orden, con paso de confirmación, y «Pagar» desde «A pagar». V04 (recibir) vive en el detalle de la orden y V07 (catálogo del proveedor) en la ficha del proveedor, no en rutas propias como proponía §26: desvío de forma, no de alcance. PR #723 arregló el ancho en el teléfono y el QR con la cámara |
| 6 | D-PROC-05, 20 | Factura del proveedor, vencimientos, V11 y V14 | 22/12 | MERGEADO en PR #715 (API `proveedores/:id/documentos`, `compras/:id/documentos`, `compras/a-pagar`; carga en el detalle de la orden y pestaña «A pagar»; reglas de varios documentos según D-DOC-17; sin adjunto ni carga sobre varias órdenes desde el panel) |
| 7 | D-PROC-11, 12 | Importar lista y comparar: V08, V09 | 23/12 | MERGEADO en PR #726 (comparar) y PR #727 (importar), ambos 2026-12-28. V09 comparar proveedores en PR #726 (`GET /productos/:id/proveedores`, pestaña «Comparar», aviso en la sugerencia cuando otro proveedor es más barato; una lista es vieja a los 90 días, elegido por el Owner el 2026-12-28). V08 importar lista en PR #727 (tabla `ImportacionListaProveedor` con RLS, columnas detectadas, revisión en tres grupos, aplicar con confirmación y auditoría). Los renglones quedan en JSON como en `ImportacionCatalogo`, no en las dos tablas del §19 |
| 8 | — | Playwright del flujo de compra en CI; D-PROC-16=B backfill de eventos | 23/12 | EN REVISIÓN en PR #729 (event log) y PR #731 (Playwright); no está integrado en main. Backfill de eventos en PR #729 (§25). Playwright en PR #731: workflow `E2E Compras` con base propia del job, flujo proveedor → orden → recepción → pago → devolución → «A pagar», en teléfono de 360 px y escritorio. Sin prueba propia todavía: CA-V13-2 (no devolver stock reservado) |
| Después del 1/1 | D-PROC-06=A, D-PROC-10=B, D-PROC-16=A, D-PROC-19 (mover escritura), D-PROC-21 | Cuenta del proveedor, aprobación, outbox, desacople, índices | enero | — |
| 9 | D-PROC-19 (A) | La recepción sigue en Compras; la escritura de lotes y movimientos (recepción y devolución al proveedor) pasa a `InventoryService.receiveIntoNewLot` y `takeFromLots`, mismo comportamiento | enero | EN REVISIÓN (2027-01-02, PR D-INV-01 4/4). Desvío de ADR-002 registrado: no se crea el dominio Receiving |

## 38. Matriz de trazabilidad

| Objetivo | Proceso | Caso de uso | Regla | Vista | API | Evento | Test / UAT | Decisión |
|---|---|---|---|---|---|---|---|---|
| OBJ-PROC-01 | PR-PROC-05..09 | UC-PROC-10..15 | BR-PROC-026..037 | V03, V11, V12, V14 | recepciones, pagos, documentos, a-pagar | `GoodsReceived`, `SupplierPaid` | UAT-PROC-011, 015, 016 | D-PROC-04, 05, 06, 08, 20 |
| OBJ-PROC-02 | PR-PROC-05, 07 | UC-PROC-10, 13 | BR-PROC-038 | V04, V12 | recepciones, pagos | — | UAT-PROC-004 | D-PROC-13 |
| OBJ-PROC-03 | PR-PROC-07 | UC-PROC-13 | BR-PROC-033, 034 | V12 | pagos, caja/estado | `SupplierPaid` | UAT-PROC-012 | D-PROC-07 |
| OBJ-PROC-04 | PR-PROC-02 | UC-PROC-04 | BR-PROC-040 | V07, V08 | listas | `PriceListApplied` | UAT-PROC-013 | D-PROC-11 |
| OBJ-PROC-05 | PR-PROC-02, 03 | UC-PROC-05, 06 | BR-PROC-006..010 | V09, V10 | comparar, sugerencia | — | UAT-PROC-014 | D-PROC-12 |
| OBJ-PROC-06 | PR-PROC-04, 08 | UC-PROC-09, 11, 14 | BR-PROC-016..018, 035 | V03, V13 | cancelar, cerrar, devoluciones | `OrderCancelled`, `OrderClosed`, `GoodsReturned` | UAT-PROC-005, 010, 015 | D-PROC-09 |
| Módulo pedido por el Owner | todos | todos | — | V01–V14 | — | — | UAT-PROC-001 | D-PROC-02 |

Invariantes del pack aplicables (de v0.1): INV-PROC-001, 002, 003, 006, 007, 008, 009; INV-SEC-001…005 e INV-EVT-002 (`MASTER-BUSINESS-INVARIANTS-MATRIX.md`). Decisiones aprobadas aplicables: ADR-002 (desvío registrado en D-PROC-19), ADR-003, ADR-004, OR-B4-017. Fuente de referencia: SRC-CAI-001 (Draft, no decisión).

## 39. Diagramas de secuencia

### 39.1 Pagar al proveedor en efectivo (TO-BE, D-PROC-07)

```mermaid
sequenceDiagram
    actor D as Dueño
    participant UI as Panel (V12)
    participant API as PurchasesController
    participant S as SupplierPaymentsService
    participant C as Cash (cash-register)
    participant DB as PostgreSQL
    D->>UI: Pagar $4.000 en efectivo
    UI->>API: POST /compras/:id/pagos {monto, medio: EFECTIVO, idempotencyKey}
    API->>S: pay(businessId, id, dto, userId)
    S->>DB: buscar pago por (businessId, idempotencyKey)
    alt ya existe
      S-->>API: mismo pago y saldo
    else nuevo
      S->>DB: BEGIN, SELECT compra FOR UPDATE
      S->>S: monto ≤ saldo (Decimal), estado pagable
      S->>C: caja abierta del usuario?
      alt caja cerrada
        S-->>API: 409 PAYMENT_CASH_CLOSED (ROLLBACK)
      else abierta
        S->>DB: crear PagoProveedor
        S->>C: registrar egreso PagoProveedor (tx)
        S->>DB: totalPagado, saldo, AuditLog, outbox
        S->>DB: COMMIT
        S-->>API: {pago, saldo}
      end
    end
    API-->>UI: 201 / 409
```

### 39.2 Importar lista de precios (TO-BE, D-PROC-11)

```mermaid
sequenceDiagram
    actor E as Encargado
    participant UI as Panel (V08)
    participant API as API
    participant L as SupplierPriceListService
    participant DB as PostgreSQL
    E->>UI: Sube lista.xlsx y mapea columnas
    UI->>API: POST /proveedores/:id/listas (multipart)
    API->>L: parse + match
    L->>DB: vínculos conocidos (codigoProveedor), productos por GTIN
    L->>DB: guardar ImportacionLista REVISION + renglones
    API-->>UI: renglones por grupo
    E->>UI: Confirma sugeridos, ignora otros, Aplicar
    UI->>API: POST …/aplicar {idempotencyKey}
    API->>L: apply
    L->>DB: BEGIN, upsert ProductoProveedor (costo, listaFecha), estado APLICADA, AuditLog, COMMIT
    API-->>UI: resumen
```

### 39.3 Pago AS-IS (por qué falla)

```mermaid
sequenceDiagram
    participant C as Cliente HTTP
    participant S as PurchasesService
    participant DB as PostgreSQL
    C->>S: POST /compras/:id/pagos {monto: 1000}
    S->>DB: getPurchase (saldo = 0 por default)
    S->>S: currentBalance = Number(0 ?? total) = 0
    S-->>C: 400 «El monto supera el saldo pendiente ($0.00)»
```

## 40. BPMN 2.0 y diagramas complementarios

Archivos en `SSD-PROC-001-bpmn/` (conceptuales, `isExecutable="false"`, con DI; no son para el motor BPMN, que queda fuera por indicación del Owner):

| Archivo | Proceso | Contenido |
|---|---|---|
| `SSD-PROC-001-AS-IS-ciclo-compra.bpmn` | Ciclo de la orden hoy | Crear borrador → emitir → recibir (bucle parcial) → pagar (rechazado por saldo 0) |
| `SSD-PROC-001-TO-BE-ciclo-compra.bpmn` | Ciclo de la orden TO-BE | Sugerencia o manual → borrador (editar/cancelar) → emitir → recibir (bucle; cerrar con faltante) → factura (ajuste) → pagar (efectivo: caja) → fin. La devolución está en §21 y §12 |

Flujo funcional TO-BE resumido:

```mermaid
flowchart TD
    A([Stock bajo o necesidad]) --> B{¿Desde la sugerencia?}
    B -->|Sí| C[Armar borrador por proveedor habitual]
    B -->|No| D[Crear borrador a mano]
    C --> E[Revisar / editar borrador]
    D --> E
    E --> F{¿Sigue?}
    F -->|No| X[Cancelar con motivo]
    F -->|Sí| G[Emitir: número OC]
    G --> H[Llega mercadería: recibir]
    H --> I{¿Completa?}
    I -->|No| J{¿Espera el resto?}
    J -->|Sí| H
    J -->|No| K[Cerrar con faltante]
    I -->|Sí| L[RECIBIDA]
    K --> M[Cargar factura: ajuste si difiere]
    L --> M
    M --> N[Pagar: efectivo sale de la caja]
    N --> O{¿Saldo 0?}
    O -->|No| N
    O -->|Sí| P([Pagada])
    X --> Q([Cancelada])
```

---

## Anexo A — Gate de aprobación e implementación (conservado de v0.1 §15)

Este documento permanece DRAFT hasta que el Owner elija las decisiones del §37.2. La elección autoriza implementar esa decisión en su PR, con pruebas, revisión y merge del Owner. Ninguna migración que borre columnas o datos se ejecuta sin su sí explícito y un backup del día. La aprobación funcional no autoriza por sí sola despliegues.

## Anexo B — Referencias conservadas de v0.1

- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS del pack: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md).
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md).
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Autorización: [`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md) (OR-B4-024, OR-B4-025, OR-B4-033, OR-B4-007).
