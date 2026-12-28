# Auditoría semántica inicial — dominios P1 CAT / INV / PROC

**Estado:** DRAFT — contraste selectivo contra código y estado de PRs; no certifica las SPEC completas.  
**Fecha:** 2026-12-28  
**Baseline de main:** `999c05ebf85f65129096743c8739bee048629e4f`  
**Alcance:** SSD-CAT-001, SSD-INV-001 y SSD-PROC-001.  
**Restricción:** revisión documental; sin cambios de código, schema, DB, migraciones ni contratos.

## 1. Resultado ejecutivo

| Dominio | Estructura | Baseline declarado en SPEC | Estado semántico inicial | Hallazgos |
|---|---|---|---|---|
| Catalog | 40/40 | `b4c55d9`, 19/12 | PARTIAL | AS-IS desactualizado; cuatro niveles de jerarquía y modelos de producto/presentación/costo confirmados; PI no tiene event log dedicado en main; auditoría y eventos no deben confundirse |
| Inventory | 40/40 | `26c3d9f`, 19/12 | PARTIAL | AS-IS desactualizado; stock por lotes, reservas derivadas de pedidos y sesiones de conteo confirmados; serialización y estados de reserva deben reflejarse con precisión |
| Procurement | 40 secciones + anexos | `299f86f`, 16/12 | PARTIAL / INCONSISTENT | Contradicción explícita sobre aprobación de D-PROC-01..22; §37.3 desactualizado respecto de PRs ya mergeadas; PR #733 corrige parte de estos estados y PR #729/#731 siguen abiertos |

Los documentos tienen una estructura formal extensa, pero la fecha del baseline, el estado de decisiones y la trazabilidad de los PRs requieren mantenimiento. No se interpreta la cantidad de secciones como conformidad semántica.

## 2. Catalog — SSD-CAT-001

### Evidencia revisada

- SPEC: encabezado §1 declara AS-IS `origin/main b4c55d9`, 2026-12-19; resumen de AS-IS desde §2; ausencia de eventos declarada en §25; 13 vistas en el catálogo visual.
- Prisma: `Producto` contiene `businessId`, `codigoInterno`, `codigoBarras`, unidad base, costo, costo promedio, precio sugerido, precio minorista/mayorista y flags de publicación/destacado (`schema.prisma`, modelo `Producto`).
- Jerarquía: `Familia`, `Subfamilia`, `Tipo` y `Subtipo` existen con claves y relaciones que portan `businessId`; se preserva aislamiento compuesto en los niveles subordinados (`schema.prisma`, modelos homónimos).
- Ofertas: `Oferta` tiene vigencia, descuento o precio, ámbito de tienda y relación opcional a Familia; el detalle por producto se conserva en `OfertaProducto`.
- API: `CatalogController` atiende `/catalogo/productos`; listado, alta, revisión y edición se protegen con permisos canónicos y `ApprovedDossierGuard` (`catalog.controller.ts:95-119,252-265,493+`).
- Estructura: `CatalogStructureService` crea/actualiza/mueve familias y subfamilias con transacciones y auditoría (`catalog-structure.service.ts:27-59,114-170,210-259`).
- Presentaciones: `PresentationsService` crea y actualiza presentaciones dentro de transacciones y registra auditoría (`presentations.service.ts:28-103`).
- Costos: `product-cost.ts` implementa costo promedio ponderado y precio sugerido; la aplicación de entradas se ejecuta dentro de la transacción que crea lotes (`product-cost.ts:17-80,125-169`).
- PI: `process-check.cli.ts` ofrece logs de pedidos, caja, ventas y pagos; en main no hay flag `--catalog-log` ni un event log de catálogo. Las escrituras del catálogo sí tienen auditoría, que no es equivalente a eventos de proceso.

### Hallazgos

| ID | Hallazgo | Estado | Acción documental |
|---|---|---|---|
| CAT-AUD-001 | Baseline de §1 y resumen §2 está fechado 19/12 y no identifica el main actual. | FAIL (metadatos) | Actualizar baseline a `999c05e` y distinguir qué afirmaciones se revalidaron de forma selectiva. |
| CAT-AUD-002 | Los cuatro niveles de jerarquía y los modelos de producto/oferta están en Prisma; el documento debe mantener cardinalidades, índices y ownership exactos, no solo el dibujo conceptual. | VERIFIED BY CODE | Reconciliar ERD y diccionario con el schema vigente. |
| CAT-AUD-003 | El catálogo tiene auditoría transaccional en escrituras, pero el CLI PI no incluye event log de catálogo en main. | VERIFIED BY CODE | Mantener eventos PI como PROPUESTOS y diferenciar AuditLog de event log. |
| CAT-AUD-004 | La SPEC afirma que 12 pantallas no usan PageHeader; no se reejecutó inspección de cada ruta ni captura visual en esta auditoría. | NOT VERIFIED | Ejecutar inventario de rutas y auditoría visual Panel Layout; no repetir el conteo como estado actual sin evidencia. |
| CAT-AUD-005 | El código de costos aplica costo promedio ponderado y precio sugerido; la SPEC debe conservar que el precio no se modifica automáticamente. | VERIFIED BY CODE | Verificar reglas BR y secuencias con `product-cost.ts` y su caller transaccional. |

## 3. Inventory — SSD-INV-001

### Evidencia revisada

- SPEC: encabezado §1 declara AS-IS `26c3d9f`, 2026-12-19; resumen de lotes, reservas, ajustes, conteos y alertas desde §2.
- Stock: `InventoryService` consolida stock sumando `Lote.cantidad`, resta reservas y calcula alertas sobre stock disponible; documenta `deductStock()` como mecanismo automático de descuento (`inventory.service.ts:25-28,56-150`).
- Reservas: `RESERVING_STATES` incluye `CONFIRMADO`, `EN_PREPARACION`, `LISTO`, `ASIGNADO` y `ENTREGA_FALLIDA`; se calculan desde pedidos, no desde una tabla propia (`reservations.ts:10-28`).
- Conteos: `InventorySessionsService` implementa sesión, lectura, cierre, reapertura y aprobación; cierre/aprobación usan transacciones SERIALIZABLE y convierten conflictos de concurrencia en respuesta recuperable (`inventory-sessions.service.ts:48-54,347-381,513+`).
- Modelo: `Lote.cantidad` y `MovimientoStock.cantidad` son Decimal(18,4); cada lote lleva `businessId`, `productoId`, ubicación y fecha de vencimiento opcional; `MovimientoStock.tipoMovimiento` y `motivo` son texto (`schema.prisma`, modelos `Lote` y `MovimientoStock`).

### Hallazgos

| ID | Hallazgo | Estado | Acción documental |
|---|---|---|---|
| INV-AUD-001 | Baseline declarado en §1/§2 está fechado 19/12 y no identifica el main actual. | FAIL (metadatos) | Actualizar baseline a `999c05e` con alcance de revalidación explícito. |
| INV-AUD-002 | Reservas se derivan de cinco estados de Pedido; no existe tabla de reserva como fuente de verdad. | VERIFIED BY CODE | Confirmar catálogo de estados y exclusiones en reglas, ERD, secuencias y pruebas. |
| INV-AUD-003 | Las sesiones de conteo usan SERIALIZABLE para cerrar/aprobar y controlan carreras con ventas. | VERIFIED BY CODE | Reflejar aislamiento, conflicto 409 y criterios de reintento en §30/§34/§35. |
| INV-AUD-004 | El modelo usa Decimal(18,4), mientras el documento describe que ciertos ajustes manuales aceptan enteros; debe distinguir precisión de persistencia y precisión del DTO/UX. | PARTIAL | Revisar DTOs y validadores antes de afirmar limitación general del dominio. |
| INV-AUD-005 | El servicio de inventario concentra descuento automático, pero otras operaciones de negocio pueden escribir entradas/lotes por sus propios servicios. | VERIFIED BY CODE / OWNERSHIP RISK | Mantener explícito el límite entre mecanismo de egreso y ownership de las entradas; mapear cada caller. |
| INV-AUD-006 | El estado de PageHeader y la conformidad visual del panel no se verificaron con navegador. | NOT VERIFIED | Auditoría Panel Layout por ruta y viewport, sin certificar por mera inspección de código parcial. |

## 4. Procurement — SSD-PROC-001

### Evidencia revisada

- La SPEC conserva baseline AS-IS de 16/12 (`299f86f`), aunque el código actual y los PRs posteriores modificaron proveedor, órdenes, documentos, comparación, importación, pagos y devoluciones.
- La tabla inicial declara 22 decisiones D-PROC aprobadas en §37.2, pero una nota posterior dice literalmente que ninguna decisión está tomada. Es una contradicción interna que debe corregirse.
- Prisma actual contiene `Compra` con estado, número, total, saldo, totalPagado, cancelación/cierre; `RecepcionCompra`, `PagoProveedor` y `DevolucionProveedor` tienen claves de idempotencia; proveedor y producto de proveedor llevan claves compuestas por negocio.
- `PurchasesService` implementa crear/emitir/recibir compra; la recepción se protege por clave idempotente (`purchases.service.ts:376-400,485-510,684+`).
- `Proveedor` tiene baja lógica, motivo, fecha, CUIT y unicidad por negocio; `ProductoProveedor` mantiene código, costo, proveedor habitual, presentación, mínimo, múltiplo y fecha de lista.
- `process-check.cli.ts` en main todavía no contiene `--purchases-log`. El PR #729 agrega event log de compras y sigue abierto; el PR #731 agrega E2E Playwright y sigue abierto.
- Rutas actuales incluyen compras, proveedores, sugerencia, comparar, documentos, listas y a pagar. La recepción V04 y el catálogo V07 están embebidos en detalle de orden/ficha de proveedor, no en rutas autónomas según la inspección de PR #733.

### Estado de PRs de Compras verificado

| PR | Tema | Estado GitHub al corte | Tratamiento en SPEC |
|---|---|---|---|
| #712 | Baja de proveedor, CUIT único, auditoría | MERGED | Debe figurar como integrado |
| #715 | Documentos de proveedor, vencimientos, A pagar | MERGED | Debe figurar como integrado |
| #723 | QR, cámara y ancho móvil | MERGED | Evidencia de correcciones de UI |
| #725 | Pagar/devolver desde panel | MERGED | V12/V13 integradas |
| #726 | Comparar proveedores | MERGED | V09 integrada |
| #727 | Importar lista de precios | MERGED | V08 integrada |
| #729 | Backfill/event log de compras para PI | OPEN | No describir como parte de main |
| #731 | E2E Playwright de flujo de compra | OPEN | No describir como CI completado/integrado |
| #733 | Actualización documental de §37.3 y §25 | OPEN | Contiene correcciones en revisión; no forma parte de main |

### Hallazgos

| ID | Hallazgo | Estado | Acción documental |
|---|---|---|---|
| PROC-AUD-001 | El documento declara 22 decisiones aprobadas y luego afirma que ninguna está tomada. | FAIL (contradicción) | Corregir el estado de aprobación y separar aprobación de diseño de implementación. |
| PROC-AUD-002 | §37.3 no refleja PRs #712/#715/#723/#725/#726/#727 mergeados. | FAIL (estado obsoleto) | Incorporar el estado actualizado; PR #733 ya prepara esta corrección. |
| PROC-AUD-003 | Los pasos 4 a 8 se presentan como pendientes, aunque 4–7 están mergeados o parcialmente implementados; el paso 8 sigue en revisión. | FAIL (estado obsoleto) | Distinguir MERGED, PARTIAL y OPEN por paso, con evidencia de PR. |
| PROC-AUD-004 | El event log de compras y el flujo E2E Playwright no están en main; PR #729/#731 siguen abiertos. | VERIFIED BY CODE / PR | No marcar D-PROC-16=B ni el Gate E2E como implementados hasta merge y checks verdes. |
| PROC-AUD-005 | La importación de listas persiste filas en JSON en `ImportacionListaProveedor`, no en las dos tablas propuestas en el modelo lógico anterior. | VERIFIED BY PR #727 / SPEC update | Mantener modelo físico actual separado del modelo lógico TO-BE y documentar la decisión de almacenamiento real. |
| PROC-AUD-006 | La vista de recepción y el catálogo de proveedor viven dentro de pantallas de detalle, no como rutas independientes propuestas en §26. | VERIFIED BY PR #733 review | Ajustar mapa de navegación y evitar rutas ficticias; el alcance funcional no cambia. |
| PROC-AUD-007 | CA-V13-2 (no devolver stock reservado) no tiene prueba propia según la revisión del PR #733. | OPEN RISK | Mantener como riesgo/test faltante; no declarar Gate completo. |

## 5. Panel Layout y validación de diagramas

- La inspección confirmó rutas de panel para Catálogo, Inventario y Compras, pero no ejecutó navegador ni capturas.
- No se certifican PageHeader, tabs, KPI, FilterBar, estados vacíos/error, accesibilidad ni responsive.
- No se ejecutaron parsers Mermaid, validadores BPMN XML, render de diagramas ni comparación de ERD con schema.
- La revisión de vistas y diagramas sigue siendo una fase independiente de la reconciliación AS-IS.

## 6. Backlog inmediato

1. Integrar PR #733 solo después de validar su diff, actualizar estados y ejecutar checks; no hacer merge automáticamente.
2. Esperar CI/revisión de PR #729 y #731; mantener eventos y E2E como OPEN hasta integración real.
3. Actualizar CAT-001 e INV-001 a baseline actual con evidencia por sección.
4. Revisar PROC-001 completa, incluyendo §11, §19, §24, §25, §27, §28, §37.3 y trazabilidad; PR #733 solo resuelve parte de los desvíos.
5. Auditar Panel Layout con navegador y capturas por viewport.
6. Validar Mermaid/BPMN y matriz de trazabilidad.

## 7. Límites de esta auditoría

- La lectura de CAT/INV/PROC y el contraste de código fueron selectivos; no se revisaron exhaustivamente todos los endpoints, DTOs, permisos, tests, diagramas y vistas.
- No se ejecutaron tests locales ni CI desde este informe.
- No se ejecutó navegador ni pruebas visuales.
- No se consultó ni modificó producción.
- No se modificó código, schema, DB, migraciones ni contratos.
- PR #733 y PR #729/#731 siguen siendo ramas en revisión; su contenido no se presenta como implementado en main.

**Resultado:** auditoría inicial P1 realizada. Las SPEC CAT e INV necesitan actualización de baseline y reconciliación de evidencia; PROC tiene contradicciones y estados obsoletos parcialmente tratados en PR #733. No se declara ninguna SPEC certificada.

## 8. Actualización de PRs concurrentes (corte posterior)

| PR | Alcance | Estado verificado | Impacto en esta auditoría |
|---|---|---|---|
| #729 | Event log de Compras para PI (D-PROC-16=B) | OPEN; B3, B4, Jest y Lint reportaron SUCCESS en el SHA consultado | Código aún no integrado en main; el log de compras debe seguir marcado como PR/en revisión |
| #731 | E2E Playwright del flujo de Compras | OPEN; Jest, Lint, B3 y E2E Compras SUCCESS; B4 aún IN_PROGRESS | El E2E pasó en su workflow, pero el Gate completo de PR no está cerrado |
| #733 | Reconciliación documental de Compras §25/§37.3 | OPEN; CI de la última actualización en ejecución | La rama corrige decisiones y estados; no se trata como main |
| #734 | Estándar Panel Layout para Stock de Inventario | OPEN; CI en cola | Es una remediación UI concurrente de Inventory; revisar su diff antes de proponer cambios superpuestos |
| #730 | Tracker y auditorías P0/P1 | OPEN; CI en cola | Contiene este informe y el tracker; no está mergeado |
| #732 | Reconciliación documental IAM/TEN/ORG | OPEN; B3 SUCCESS, Jest SUCCESS; Lint IN_PROGRESS y B4 en cola | P0 sigue en revisión |

El listado abierto no significa que todas estas PR pertenezcan al alcance de la remediación documental. Se registran para evitar duplicar cambios y para no confundir un check parcial con el cierre de una PR. Ninguna se mergea automáticamente.
