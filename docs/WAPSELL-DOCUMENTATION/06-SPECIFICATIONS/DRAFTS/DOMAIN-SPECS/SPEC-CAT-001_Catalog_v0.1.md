# SSD-CAT-001 — Catálogo (Mercadería): productos, categorías, presentaciones, precios, ofertas y catálogo base

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CAT-001. El archivo conserva el nombre `SPEC-CAT-001_Catalog_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-CAT-01..09 **APROBADAS** por el Owner el 2026-12-21 con la opción A (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-004, ADR-006, ADR-015, OR-B4-011, OR-B4-028, OR-B4-046 (etapas C1 a C4), OR-B4-051, y las decisiones del Owner del 2026-12-11 que el código cita como «F1» y «F1e» (GTIN, cantidades por unidad, presentaciones, catálogo base) |
| Fecha | 2026-12-19 |
| Dominio | Catalog |
| Se usa en | **Ambos** y **Plataforma**: Mercadería en el panel; tienda y ofertas en la App Cliente; catálogos base y propuestas en la consola |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | IAM (permisos), INV (stock), PROC (costo y proveedor), Auditoría |
| AS-IS verificado | `origin/main` `b4c55d9`, 2026-12-19 |
| BPMN | [`SSD-CAT-001-bpmn/`](SSD-CAT-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (producto, jerarquía de cuatro niveles, presentaciones, precio y costo, ofertas, fotos, importación, catálogo base y propuestas), 13 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-CAT-01..09` |
| 0.3 | 2026-12-21 | El Owner aprueba D-CAT-01..09 con la opción A («Catálogo, apruebo las A», 2026-12-21 05:06 UTC). §37.2 pasa a APROBADA y los elementos que esperaban esas decisiones pasan de PENDIENTE a PROPUESTO. Nada de esto está implementado todavía; el orden de desarrollo está en `00-GOVERNANCE/PROJECT-STATUS/03-ROADMAP-DESARROLLO.md` |
| 0.4 | 2027-01-01 | D-CAT-01 implementada: `Producto.alicuotaIva` (21 % por defecto) y `alicuotaIvaRevisada`; alta y edición por API y panel, cambio auditado |
| 0.5 | 2027-01-02 | D-CAT-01, lo que faltaba: columna `alicuota_iva` en la importación por Excel (escrita = revisada; vacía = 21 % sin revisar al crear, sin cambio al actualizar); la exportación la deja vacía si no está revisada. En la búsqueda de Productos, filtro «IVA» con la opción «Sin revisar» y el atajo «IVA sin revisar» |

**Registro de las decisiones «F1» y «F1e»:** el código las cita como «Owner 2026-12-11» (`gtin.ts`, `quantities.ts`, `presentations.ts`, `base-catalog-*.service.ts`). No encontré su registro en `docs/`: este SSD las toma como AS-IS aprobado y pide confirmarlo (A verificar).

## 2. Resumen ejecutivo

Catálogo responde tres preguntas: **qué vende el negocio**, **a qué precio** y **qué muestra en la tienda**.

Analogía: es la góndola y la lista de precios del almacén. Cada producto tiene su etiqueta (nombre, código, marca), su lugar en la góndola (categoría), los envases en que se vende (unidad, pack, caja), su precio y, si conviene, un cartel de oferta. Wapsell además ofrece «góndolas armadas» (catálogos base) que el negocio copia y completa con su costo y su precio.

Dónde está hoy (verificado en `b4c55d9`):
- **Producto por negocio** (`Producto`): código interno único por negocio, código de barras GTIN validado con dígito verificador, unidad base, costo, costo promedio, precio minorista, mayorista y sugerido, descuento propio y tres marcas: activo, publicado y destacado.
- **Jerarquía de cuatro niveles** (Familia, Subfamilia, Tipo, Subtipo); el panel muestra dos (categoría y subcategoría) y los otros dos se crean solos como «General».
- **Presentaciones** (pack, caja): factor de conversión, código de barras propio y precio manual opcional; si no hay precio manual, el precio sigue al del producto.
- **Precio:** el costo de cada compra mueve el costo promedio y sugiere un precio que conserva el margen; el precio no cambia solo. Actualización masiva de hasta 2.000 productos por porcentaje o por margen, con redondeo.
- **Ofertas** por productos o por categoría, con fechas, solo para la tienda o para todos los canales; el cliente paga el **menor** de los precios posibles, sin sumar descuentos.
- **Fotos** (hasta 5 por producto) e **importación** desde Excel con fotos por ZIP o por link.
- **Catálogo base** de Wapsell: el negocio adopta productos, recibe avisos de actualización y propone productos nuevos.
- **Huecos:** no hay categoría de IVA en el producto (la pide Billing, ADR-015); no hay eventos de proceso; el código de barras único entre productos y presentaciones se controla solo en el servicio; ninguna de las 12 pantallas de Mercadería usa `PageHeader`.

## 3. Contexto del negocio

Los comercios de Wapsell cargan desde decenas hasta miles de productos, muchos de consumo masivo con código de barras. Cargar todo a mano es la barrera más grande para empezar: por eso existen la importación desde Excel y los catálogos base. El precio cambia seguido por la inflación, así que la actualización masiva y la sugerencia por costo son centrales.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-CAT-01 | Que un negocio nuevo tenga su mercadería cargada el primer día | Productos adoptados o importados en la primera semana (PI, §28) |
| O-CAT-02 | Que el precio acompañe al costo sin que se cambie solo | Productos con precio sugerido pendiente de revisar |
| O-CAT-03 | Que la tienda muestre solo lo que el negocio publicó | 0 productos inactivos o sin publicar en la tienda (tests de `store-catalog`) |
| O-CAT-04 | Que un código de barras identifique un solo artículo del negocio | 0 duplicados entre productos y presentaciones |
| O-CAT-05 | Que cada producto vendible tenga su categoría de IVA | 100 % cuando Billing esté activo (D-CAT-01) |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- búsqueda de productos en el panel (`EXISTENTE`) y en la tienda (`EXISTENTE`, módulo `store`);
- categorías (`EXISTENTE`: cuatro niveles en datos, dos en el panel);
- atributos (`EXISTENTE` parcial: marca como texto, descripción, unidad, vencimiento; no hay atributos libres ni variantes por talle o color);
- GTIN y código interno (`EXISTENTE`);
- presentaciones y unidades (`EXISTENTE`);
- precios por canal o segmento (`EXISTENTE` parcial: minorista, mayorista, oferta por canal, descuento por medio de pago y fidelización; no hay listas de precios por segmento);
- categoría tributaria (IVA) por producto (`PROPUESTO`, D-CAT-01 A, aprobada 2026-12-21);
- crear o adoptar producto, publicar y despublicar, actualizar precio (`EXISTENTE`);
- mapear proveedor (`EXISTENTE` en PROC: `ProductoProveedor`; Catálogo solo lo lee);
- fotos, importación y exportación (`EXISTENTE`);
- catálogo base, actualizaciones y propuestas (`EXISTENTE`).

**Excluye:**
- existencias, lotes y vencimientos (INV);
- costo del proveedor y su catálogo (PROC);
- reglas de fidelización (sin SSD propio) y descuentos por medio de pago (configuración del negocio);
- la vidriera pública de la tienda como producto (módulo `store`), salvo qué productos muestra.

## 6. Actores, roles y permisos

| Actor | Qué hace |
|---|---|
| OWNER, ADMIN | Todo el catálogo, precios y ofertas |
| GESTOR_DE_STOCK | Productos, categorías, presentaciones y fotos; **no** cambia precios ni crea ofertas |
| VENDEDOR | Ve el catálogo (`CATALOG_VIEW`) |
| REPARTIDOR | Nada del catálogo |
| Comprador | Ve los productos publicados de la tienda |
| Administrador de Wapsell | Arma catálogos base y revisa propuestas |
| Sistema | Sugiere precio al recibir mercadería con costo |

| Permiso | Para qué | Quién (matriz AUTH-04) |
|---|---|---|
| `CATALOG_VIEW` | Ver productos, categorías, presentaciones, fotos, ofertas, catálogo base | OWNER, ADMIN, VENDEDOR, GESTOR_DE_STOCK |
| `CATALOG_MANAGE` | Crear y editar productos, categorías, fotos, publicar, proponer | OWNER, ADMIN, GESTOR_DE_STOCK |
| `PRICING_CHANGE` | Cambiar precios; además se exige al crear, adoptar e importar (llevan precio) | OWNER, ADMIN |
| `PROMOTIONS_MANAGE` | Crear y terminar ofertas (OR-B4-046 §4.11) | OWNER, ADMIN |
| `PLATFORM_BUSINESSES_VIEW` / `_MANAGE` | Catálogos base y propuestas en la consola | Administradores de Wapsell |

Reglas finas: editar un producto pide `CATALOG_MANAGE` y suma `PRICING_CHANGE` solo si el cuerpo trae `precioMinorista`, `precioMayorista` o `descuentoPorcentaje` (`PRODUCT_UPDATE`, `canonical-permission.decorator.ts:145`); lo mismo con `precioManual` en una presentación (`PRESENTATION_WRITE`, `:152`). Como el alta, la adopción y la importación exigen también `PRICING_CHANGE`, un GESTOR_DE_STOCK no puede dar de alta productos (A verificar si es lo buscado; queda en D-CAT-09). v0.1 proponía `CATALOG_PUBLISH`: hoy publicar pide `CATALOG_MANAGE`.

## 7. Contexto del dominio y DDD

Subdominio **central** para el comercio. Lenguaje: producto, mercadería, código interno, código de barras, categoría, subcategoría, presentación, unidad base, costo, precio de lista, precio sugerido, oferta, publicado, destacado, catálogo base, adoptar, propuesta.

v0.1 separaba «identidad maestra global» (`ProductMaster`) de «producto comercial por negocio» (`BusinessProduct`). En el AS-IS esa separación existe así: `CatalogoBaseItem` es la identidad maestra de Wapsell y `Producto` es la copia del negocio, que recuerda de qué ítem y versión vino (`catalogoBaseItemId`, `catalogoBaseVersion`). Un producto cargado a mano no tiene maestro.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CAT["Catálogo (CAT)<br/>Producto, jerarquía, presentaciones, precio, ofertas, fotos, importación"]
  BASE["Catálogo base de Wapsell<br/>CatalogoBase, ítems, propuestas"]
  INV["Inventario (INV)<br/>stock, lotes"]
  PROC["Compras (PROC)<br/>proveedor, costo, ProductoProveedor"]
  ORD["Pedidos (ORD)"]
  SAL["Ventas (SAL)"]
  STORE["Tienda (store)"]
  LOY["Fidelización"]
  BIL["Facturación (BIL)"]
  AUD["Auditoría"]
  BASE -->|"adoptar, actualizar"| CAT
  CAT -->|"proponer"| BASE
  PROC -->|"recepción con costo"| CAT
  CAT -->|"producto y presentación"| INV
  CAT -->|"precio de la línea"| ORD
  CAT -->|"precio de la línea"| SAL
  CAT -->|"publicados"| STORE
  LOY -->|"descuento por nivel"| CAT
  CAT -. "alícuota de IVA (D-CAT-01)" .-> BIL
  CAT --> AUD
```

| Relación | Tipo | Estado |
|---|---|---|
| BASE → CAT | Customer/Supplier: la copia es del negocio; Wapsell nunca toca precio ni costo | EXISTENTE |
| PROC → CAT | La recepción con costo actualiza costo, costo promedio y precio sugerido (`product-cost.ts`) | EXISTENTE |
| CAT → INV | Shared Kernel: `Producto` y `Presentacion` son las claves del stock | EXISTENTE |
| CAT → ORD, SAL | Open Host Service: `best-price.ts` decide el precio de cada línea y su `OrigenPrecio` | EXISTENTE |
| CAT → STORE | La tienda lee solo `activo = true` y `publicado = true` (`store-catalog.service.ts:79`) | EXISTENTE |
| CAT → BIL | Alícuota de IVA por producto | EXISTENTE (D-CAT-01 A, 2027-01-01) |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| IAM | Permisos y negocio activo | EXISTENTE |
| INV | Stock mínimo y vencimiento viven en `Producto` (`stockMinimo`, `controlaVencimiento`); el stock en INV | EXISTENTE |
| PROC | `ProductoProveedor`, recepción con costo | EXISTENTE |
| ORD, SAL | `PedidoItem`, `VentaItem` guardan oferta y origen del precio | EXISTENTE |
| Fidelización | Descuento del nivel del cliente como candidato de precio | EXISTENTE |
| Almacenamiento de archivos | Fotos (`storageKey`) | EXISTENTE |
| Auditoría | `AuditLog` | EXISTENTE |
| BIL | Alícuota de IVA | EXISTENTE (D-CAT-01 A, 2027-01-01) |
| Process Platform D2 | Outbox | PROPUESTO (D-CAT-02 A, aprobada 2026-12-21) |

## 10. Glosario

| Término | Significado |
|---|---|
| Mercadería | Nombre del módulo en el panel |
| Código interno | Código del producto que elige el negocio; único por negocio |
| Código de barras | GTIN: EAN-8, UPC-A, EAN-13 o GTIN-14 con dígito verificador válido |
| Unidad base | En qué se cuenta el producto: unidad, kilo, litro, metro, pack o caja |
| Presentación | Una forma de venderlo que contiene N unidades base (factor de conversión) |
| Precio de lista | `precioMinorista` |
| Precio sugerido | El precio que conserva el margen después de un cambio de costo; no se aplica solo |
| Costo promedio | Promedio ponderado móvil del stock y de lo que entra |
| Oferta | Descuento o precio con fechas, por productos o por categoría |
| Publicado | Visible en la tienda; solo un producto activo puede estarlo |
| Destacado | Resaltado en la tienda; solo un producto publicado puede estarlo |
| Catálogo base | Lista de productos armada por Wapsell (por marca o por rubro) |
| Adoptar | Copiar productos del catálogo base a la Mercadería propia, con costo y precio propios |
| Propuesta | Pedido de un negocio para sumar un producto suyo a un catálogo base |

## 11. Procesos AS-IS

**P-CAT-01 Crear o editar un producto.** `/panel/mercaderia` (intents `createProduct`, `updateProduct`) → `POST /catalogo/productos` (`CATALOG_MANAGE` y `PRICING_CHANGE`) o `PATCH /catalogo/productos/:id` (`PRODUCT_UPDATE`). Valida código interno único («Ya existe un producto con ese código interno»), código de barras GTIN y único entre productos y presentaciones (`checkedBarcode`, `catalog.controller.ts:457`), y la jerarquía de cuatro niveles. Nace activo y sin publicar (`catalog-flags.ts`). Audita `PRODUCTO_CREADO`, `PRODUCTO_EDITADO` y, si cambia, `PRODUCTO_PRECIO_CAMBIADO`.

**P-CAT-02 Publicar, despublicar, activar, destacar.** Intents `publish` y `toggleActive` → `POST /catalogo/productos/publicacion` y `PATCH`. Desactivar saca de la tienda; despublicar quita el destacado; pedir lo imposible (publicar un inactivo, destacar uno sin publicar) se rechaza (`catalog-flags.ts`, OR-B4-046). Audita `PRODUCTO_ACTIVADO`, `DESACTIVADO`, `PUBLICADO`, `DESPUBLICADO`.

**P-CAT-03 Categorías.** `/panel/mercaderia/categorias` y el alta rápida en Mercadería → `/catalogo/jerarquia`: crear categoría y subcategoría, renombrar, activar o desactivar, ordenar a mano, mover productos de subcategoría. El prefijo de tres letras se deriva del nombre (`catalog-codes.ts`); Tipo y Subtipo se crean como «General» con prefijo `GEN` (OR-B4-028).

**P-CAT-04 Presentaciones.** `/panel/mercaderia/presentaciones` → `/catalogo/productos/:productoId/presentaciones` (`PRESENTATION_WRITE`). Nombre único por producto, factor de conversión, código de barras GTIN propio, precio manual opcional. Sin precio manual, el precio es precio unitario × factor, redondeado a centavos (`presentations.ts`).

**P-CAT-05 Costo y precio sugerido.** Una recepción de compra con costo o la carga de stock inicial (PROC, INV) llama a `product-cost.ts`: `costo` pasa a ser el último costo; `costoPromedio` se recalcula (si no había stock, arranca en el costo nuevo); si el costo cambió, `precioSugerido` = el precio que conserva el margen, redondeado a pesos. El precio no cambia (D10). El panel muestra la sugerencia (intent `reviewPrice`) → `POST /catalogo/productos/:id/precio-sugerido` para aplicarla o descartarla (`PRODUCTO_PRECIO_SUGERIDO_DESCARTADO`).

**P-CAT-06 Actualización masiva de precios.** `/panel/mercaderia/precios` → `POST /catalogo/precios/vista-previa` y `POST /catalogo/precios/actualizacion` (`PRICING_CHANGE`). Regla por porcentaje sobre el precio actual o por margen sobre el último costo; redondeo a 1, 10 o 100 pesos; hasta 2.000 productos (`BULK_PRICE_MAX`); un producto sin costo no entra en la regla de margen (`bulk-pricing.ts`). Audita un `PRODUCTO_PRECIO_CAMBIADO` por producto con el motivo.

**P-CAT-07 Ofertas.** `/panel/mercaderia/ofertas` (intents `create`, `end`) → `POST /ofertas` y `POST /ofertas/:id/terminar` (`PROMOTIONS_MANAGE`). Por productos activos o por una categoría (no las dos); por porcentaje o por precio (por categoría solo porcentaje); el precio de oferta debe ser menor que el de lista; fechas que no hayan pasado; `soloTienda` la limita al canal online. Terminar una oferta terminada → 409. En la App Cliente, `_customer.ofertas.tsx`. Audita `OFERTA_CREADA` y `OFERTA_TERMINADA`.

**P-CAT-08 Precio de una línea.** `best-price.ts` (OR-B4-051): candidatos = precio de lista, descuento propio del producto, mejor oferta vigente del canal, precio mayorista (cliente mayorista), descuento por medio de pago (mostrador, pago total con ese medio) y descuento del nivel de fidelización. Gana el menor; **no se suman**; en empate gana el más específico (oferta, después descuento propio…). Lo usan pedidos, ventas y la tienda.

**P-CAT-09 Fotos.** `/panel/mercaderia/fotos` (intents `upload`, `first`, `remove`) → `/catalogo/productos/:id/fotos`. Hasta 5 por producto, 5 MB cada una, JPG, PNG o WebP leído de los primeros bytes; texto alternativo hasta 200 caracteres (`product-photos.ts`, `photo-import.ts`).

**P-CAT-10 Importar y exportar.** `/panel/mercaderia/importar` → `GET /catalogo/importaciones/plantilla`, `GET exportar`, `POST` (analiza), `GET :id`, `POST :id/confirmar`. Excel hasta 10 MB y 10.000 filas; fotos en ZIP (50 MB, 2.000 archivos) o por link (hasta 100 links, 8 s cada uno, 3 redirecciones); confirma en tandas de 100 filas por transacción; una confirmación que lleva 5 minutos sin terminar se toma como detenida; las fotos analizadas esperan 24 horas. Estados `ANALIZADA → CONFIRMANDO → CONFIRMADA`. Pide `CATALOG_MANAGE` y `PRICING_CHANGE`.

**P-CAT-11 Adoptar del catálogo base.** `/panel/mercaderia/catalogo-base` → `GET /catalogo/base`, `GET :id/productos`, `POST :id/adoptar` (`CATALOG_MANAGE` y `PRICING_CHANGE`). Cada producto necesita costo y precio propios (nunca se copia a $0); la categoría se busca por nombre o se crea; vienen sus presentaciones; recuerda ítem y versión; no queda publicado; se saltean los que ya están (mismo código de barras o ya copiados) (F1e E2).

**P-CAT-12 Actualizaciones del catálogo base.** `/panel/mercaderia/actualizaciones` → `GET /catalogo/base/actualizaciones`, `POST actualizaciones/:productoId`. Cuando Wapsell cambia un ítem copiado, el negocio ve «hay una actualización» y decide aplicarla (nombre, marca, código de barras y packs nuevos) o quedarse con lo suyo. Precio y costo nunca se tocan (F1e E4, D-F1e-5).

**P-CAT-13 Proponer al catálogo base.** `/panel/mercaderia/propuestas` → `POST /catalogo/base-propuestas` (`CATALOG_MANAGE`). Viaja el producto sin precio ni costo; una propuesta pendiente por producto. Wapsell la revisa en la consola: `/platform-admin/catalogos-base-propuestas` con `aprobar` y `rechazar` (F1e E5).

**P-CAT-14 Armar catálogos base (Wapsell).** Consola `/platform-admin/catalogos-base`: crear, editar, cargar productos por planilla (hasta 20.000 filas y 10 MB, `base-catalog-sheet.ts`), publicar. Tipos `MARCA` y `PLANTILLA_RUBRO`; estados `BORRADOR` y `PUBLICADO`; versión.

**P-CAT-15 Actividad.** `/panel/mercaderia/actividad` muestra la auditoría de tema `precios` (`GET /auditoria/mercaderia`). Lo del stock está en Inventario › Actividad (SSD-PINV-001 D-PINV-05 B).

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-CAT-01 | Categoría de IVA obligatoria por producto vendible | EXISTENTE (D-CAT-01 A, 2027-01-01) |
| Todos | Eventos por outbox | PROPUESTO (D-CAT-02 A, aprobada 2026-12-21) |
| P-CAT-07, 08 | Dueño de ofertas y del precio de la línea | PROPUESTO (D-CAT-03 A, aprobada 2026-12-21) |
| P-CAT-05, 06 | Historial de precios legible | PROPUESTO (D-CAT-04 A, aprobada 2026-12-21) |
| P-CAT-02 | Ciclo de vida: marcas o estado único | PROPUESTO (D-CAT-05 A, aprobada 2026-12-21) |
| P-CAT-03 | Jerarquía de cuatro niveles | PROPUESTO (D-CAT-06 A, aprobada 2026-12-21) |
| Vistas | Normalizar las 12 pantallas al marco `panel-layout` | PROPUESTO (D-CAT-07 A, aprobada 2026-12-21) |
| P-CAT-01, 04 | Código de barras único garantizado por la base | EXISTENTE (D-CAT-08 A, 2027-01-01) |
| P-CAT-01, 02 | Permisos del alta y de la publicación | PROPUESTO (D-CAT-09 A, aprobada 2026-12-21) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-CAT-01 | Crear o editar producto | CATALOG_MANAGE | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-02 | Publicar, activar, destacar | CATALOG_MANAGE | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-03 | Categorías | CATALOG_MANAGE | — |
| P-CAT-04 | Presentaciones | CATALOG_MANAGE | — |
| P-CAT-05 | Costo y precio sugerido | Sistema, PRICING_CHANGE | `CAT-precios.bpmn` |
| P-CAT-06 | Actualización masiva | PRICING_CHANGE | `CAT-precios.bpmn` |
| P-CAT-07 | Ofertas | PROMOTIONS_MANAGE | — |
| P-CAT-08 | Precio de la línea | Sistema | — |
| P-CAT-09 | Fotos | CATALOG_MANAGE | — |
| P-CAT-10 | Importar y exportar | CATALOG_MANAGE + PRICING_CHANGE | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-11 | Adoptar del catálogo base | CATALOG_MANAGE + PRICING_CHANGE | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-12 | Actualizaciones del catálogo base | CATALOG_MANAGE | — |
| P-CAT-13 | Proponer | CATALOG_MANAGE, Wapsell | — |
| P-CAT-14 | Armar catálogos base | Wapsell | — |
| P-CAT-15 | Actividad | CATALOG_VIEW | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-CAT-01 | Cargar un producto | Queda activo y sin publicar | Código interno repetido → 409; código de barras inválido → 400 con el motivo; repetido en otro producto o presentación → 409 |
| UC-CAT-02 | Publicar | Se ve en la tienda | Inactivo → rechazado |
| UC-CAT-03 | Cambiar precio | Nuevo precio y auditoría | Sin `PRICING_CHANGE` → 403 |
| UC-CAT-04 | Revisar el precio sugerido | Aplicar o descartar | Sin sugerencia → nada que revisar |
| UC-CAT-05 | Subir precios 10 % redondeando a $10 | Vista previa y aplicación | Más de 2.000 productos → 400; regla por margen sin costo → ese producto queda afuera |
| UC-CAT-06 | Crear oferta por categoría | Porcentaje con fechas | Con precio → 400; fechas pasadas → 400 |
| UC-CAT-07 | Crear oferta por productos con precio | Precio menor al de lista | Precio mayor o igual → 400 con los productos |
| UC-CAT-08 | Importar 500 productos con fotos | Análisis, confirmación por tandas | Más de 10.000 filas → 400; link que no baja → la foto se informa, el producto entra |
| UC-CAT-09 | Adoptar 30 productos del catálogo base | Copias con costo y precio propios | Ya los tiene → se saltean; otro producto creado a la vez → 409 «probá de nuevo» |
| UC-CAT-10 | Aplicar una actualización del catálogo base | Cambia nombre, marca o código | El código ya existe en la Mercadería → 409 |
| UC-CAT-11 | Proponer un producto | Queda pendiente para Wapsell | Ya hay una pendiente → 409 |
| UC-CAT-12 | Agregar un pack x6 | Precio = unitario × 6 | Precio manual → ese |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-CAT-01 | Como dueño de un almacén nuevo quiero cargar mi mercadería en un día | Dado un catálogo base de mi rubro, cuando adopto 200 productos con su precio, entonces quedan en mi Mercadería sin publicar |
| HU-CAT-02 | Como dueño quiero que el precio acompañe al costo sin perder el control | Dado una recepción con costo nuevo, entonces veo el precio sugerido y el precio de lista no cambia hasta que lo apruebo |
| HU-CAT-03 | Como dueño quiero subir todos los precios de una categoría | Dado una regla de 8 % con redondeo a $10, cuando la aplico, entonces cada precio queda auditado con el motivo |
| HU-CAT-04 | Como cliente quiero pagar el mejor precio | Dado una oferta y un descuento por medio de pago, entonces pago el menor de los dos, no la suma |
| HU-CAT-05 | Como gestor de stock quiero mantener productos sin poder tocar precios | Dado mi rol, cuando edito el nombre, entonces puedo; cuando cambio el precio, entonces 403 |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-CAT-001 | Se separa la identidad maestra (catálogo base) del producto del negocio; el negocio es dueño de su copia (v0.1 inv. 1) | `base-catalog-adopt.service.ts` | EXISTENTE |
| BR-CAT-002 | Todo producto vendible lleva su categoría de IVA (v0.1 inv. 1, ADR-015) | — | EXISTENTE (D-CAT-01 A, 2027-01-01) |
| BR-CAT-003 | Toda operación valida negocio, actor y permiso en el servidor (v0.1 inv. 2) | `@CanonicalPermission`; cliente Prisma por negocio | EXISTENTE |
| BR-CAT-004 | Los cambios conservan actor, momento y motivo (v0.1 inv. 3) | `recordAudit`, `recordAuditMany` | EXISTENTE |
| BR-CAT-005 | Reintentos sin duplicar (v0.1 inv. 4) | Importación por tandas reintentables; adopción saltea los ya copiados | EXISTENTE parcial (sin clave de idempotencia en `POST /catalogo/productos`) |
| BR-CAT-006 | Ninguna transición arbitraria (v0.1 inv. 5) | `catalog-flags.ts` | EXISTENTE |
| BR-CAT-007 | Lo ya vendido no cambia por cambios posteriores del producto (v0.1 inv. 6) | `VentaItem` y `PedidoItem` guardan precio, oferta y origen | EXISTENTE |
| BR-CAT-008 | Código interno único por negocio | `@@unique([businessId, codigoInterno])` | EXISTENTE |
| BR-CAT-009 | El código de barras es un GTIN con dígito verificador válido | `gtin.ts` (F1 D5) | EXISTENTE |
| BR-CAT-010 | Un código de barras identifica un solo producto o presentación del negocio | Índice único `(businessId, codigoBarras)` en `Producto` y en `Presentacion`; entre ambas tablas, control dentro de la transacción con el código bloqueado (`barcode-lock.ts`) | EXISTENTE (D-CAT-08) |
| BR-CAT-011 | Peso, volumen y largo admiten hasta 3 decimales; unidad, pack y caja son enteros | `quantities.ts` (F1 D8) | EXISTENTE |
| BR-CAT-012 | Solo un producto activo se publica y solo uno publicado se destaca | `catalog-flags.ts` (OR-B4-046) | EXISTENTE |
| BR-CAT-013 | Un producto nuevo nace activo y sin publicar | `catalog-flags.ts` | EXISTENTE |
| BR-CAT-014 | La tienda muestra solo productos activos y publicados | `store-catalog.service.ts:79, 228` | EXISTENTE |
| BR-CAT-015 | El costo de una entrada actualiza último costo y costo promedio; el precio solo se sugiere | `product-cost.ts` (ADR-DAT-009, D10) | EXISTENTE |
| BR-CAT-016 | Actualización masiva: porcentaje o margen, redondeo a 1, 10 o 100 pesos, hasta 2.000 productos | `bulk-pricing.ts`, `BULK_PRICE_MAX` | EXISTENTE |
| BR-CAT-017 | La presentación sigue al precio del producto salvo precio manual | `presentations.ts` (F1) | EXISTENTE |
| BR-CAT-018 | El cliente paga el menor precio posible; los descuentos no se suman | `best-price.ts` (OR-B4-051) | EXISTENTE |
| BR-CAT-019 | Oferta por productos o por categoría, no ambas; por categoría solo porcentaje; precio de oferta menor que el de lista; fechas futuras | `offers.controller.ts:80-131` | EXISTENTE |
| BR-CAT-020 | Hasta 5 fotos de 5 MB; JPG, PNG o WebP leído de los bytes | `product-photos.ts` (OR-B4-046 regla 12) | EXISTENTE |
| BR-CAT-021 | Adoptar exige costo y precio propios; nada se copia a $0; queda sin publicar | `base-catalog-adopt.service.ts` (F1e E2) | EXISTENTE |
| BR-CAT-022 | Una actualización del catálogo base nunca toca precio ni costo y nunca se aplica sola | `base-catalog-updates.service.ts` (D-F1e-5) | EXISTENTE |
| BR-CAT-023 | Una propuesta viaja sin precio ni costo; una pendiente por producto | `base-catalog-proposals.service.ts` (F1e E5) | EXISTENTE |
| BR-CAT-024 | Cambiar precio exige `PRICING_CHANGE` aunque se tenga `CATALOG_MANAGE` | `PRODUCT_UPDATE`, `PRESENTATION_WRITE` | EXISTENTE |
| BR-CAT-025 | Tipo y Subtipo «General» se crean solos con prefijo `GEN` | `catalog-codes.ts` (OR-B4-028) | EXISTENTE |
| BR-CAT-026 | Nada se publica en la tienda sin al menos una foto; la única foto de un producto publicado no se borra; uno publicado sin fotos (de antes de la regla, o importado) no se ve en la tienda ni en Explorar y el panel lo marca «Falta foto». No frena compartir en el chat ni las ofertas | `catalog-flags.ts` (`NO_PHOTO_TO_PUBLISH`), `product-photos.service.ts` (`LAST_PHOTO_OF_PUBLISHED`), `PUBLIC_PRODUCT` en `moderation/suspension.ts` (decisión del Owner del 2026-12-25) | EXISTENTE |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 409 | Código interno repetido | «Ya existe un producto con ese código interno» |
| 400 | Código de barras inválido | El motivo de `gtinProblem` (largo o dígito verificador) |
| 409 | Código de barras de otro producto | «Ese código de barras ya lo usa el producto «…».» |
| 409 | Código de barras de una presentación | «Ese código de barras ya lo usa una presentación.» |
| 400 | Cantidad que no corresponde a la unidad | El motivo de `quantities.ts` |
| 400 | Publicar un inactivo o destacar uno sin publicar | Mensaje de `catalog-flags.ts` (A verificar el texto) |
| 403 | Precio sin `PRICING_CHANGE` | Respuesta del motor de autorización |
| 400 | Oferta sin productos ni categoría o con ambos | «Elegí los productos o una categoría.» |
| 400 | Oferta sin porcentaje o sin precio | «Indicá el porcentaje de descuento.» · «Indicá el precio de oferta.» |
| 400 | Oferta por categoría con precio | «Una oferta por categoría va con porcentaje, no con un precio.» |
| 400 | Fechas invertidas o pasadas | «La oferta termina antes de empezar.» · «Esa oferta ya habría terminado: elegí días que todavía no pasaron.» |
| 404 | Producto inactivo o de otro negocio en la oferta | «Algún producto no existe o está inactivo.» |
| 400 | Precio de oferta no menor | «El precio de oferta tiene que ser menor que el precio de «…».» |
| 409 | Terminar una oferta terminada | «Esa oferta ya terminó.» |
| 400 | Sexta foto | «Cada producto lleva hasta 5 fotos.» |
| 400 | Excel con más de 10.000 filas | «El Excel tiene más de 10000 productos. Partilo en varios archivos.» |
| 400 | Más de 100 links de fotos | «no se descargó: cada importación lleva hasta 100 links.» |
| 404 | Catálogo base inexistente | «Catálogo base no encontrado» |
| 400 | Producto ya fuera del catálogo base | «Algún producto ya no está en el catálogo base.» |
| 409 | Carrera al adoptar | «Otro producto se creó al mismo tiempo; probá de nuevo.» |
| 409 | Actualización que choca | «Ese código de barras o pack ya existe en tu Mercadería.» |
| 409 | Propuesta repetida | «Ese producto ya tiene una propuesta esperando revisión.» |
| 400 | Planilla de catálogo base con más de 20.000 filas o 10 MB | «Hasta 20000 productos por archivo.» · «El archivo supera los 10 MB…» |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Producto {
    <<Aggregate Root>>
    +codigoInterno
    +codigoBarras
    +nombre
    +marca
    +unidadBase
    +costo
    +costoPromedio
    +precioMinorista
    +precioMayorista
    +precioSugerido
    +descuentoPorcentaje
    +activo
    +publicado
    +destacado
    +publicar()
    +desactivar()
    +aplicarSugerencia()
  }
  class Presentacion {
    +nombre
    +factorConversion
    +codigoBarras
    +precioManual
    +precioDeLista()
  }
  class ProductoFoto {
    +orden
    +storageKey
    +textoAlternativo
  }
  class Familia {
    <<Aggregate Root (jerarquía)>>
    +nombre
    +prefijo
    +orden
    +activo
  }
  class Oferta {
    <<Aggregate Root>>
    +tipo
    +descuentoPorcentaje
    +precioOferta
    +desde
    +hasta
    +soloTienda
    +terminar()
  }
  class CatalogoBase {
    <<Aggregate Root (Wapsell)>>
    +tipo
    +estado
    +version
  }
  class CatalogoBaseItem {
    +gtin
    +nombre
    +presentaciones
    +versionCambio
  }
  class PropuestaCatalogoBase {
    +datos
    +estado
    +motivo
  }
  class ImportacionCatalogo {
    <<Aggregate Root>>
    +estado
    +filas
    +aplicadas
  }
  Producto "1" --> "*" Presentacion
  Producto "1" --> "0..5" ProductoFoto
  Familia "1" --> "*" Producto
  Oferta "*" --> "*" Producto
  Oferta "*" --> "0..1" Familia
  CatalogoBase "1" --> "*" CatalogoBaseItem
  CatalogoBaseItem "0..1" <-- "*" Producto : copia
  Producto "1" --> "*" PropuestaCatalogoBase
```

Agregados: `Producto` (con sus presentaciones y fotos), la jerarquía (`Familia` con Subfamilia, Tipo y Subtipo), `Oferta`, `ImportacionCatalogo` y, del lado de Wapsell, `CatalogoBase` y `PropuestaCatalogoBase`.

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `Producto` | CAT | Por negocio (`businessId`) | EXISTENTE |
| `Presentacion` | CAT | Por negocio | EXISTENTE |
| `Familia`, `Subfamilia`, `Tipo`, `Subtipo` | CAT | Por negocio | EXISTENTE |
| `Oferta`, `OfertaProducto` | CAT (D-CAT-03) | Por negocio | EXISTENTE |
| `ProductoFoto` | CAT | Por negocio | EXISTENTE |
| `ImportacionCatalogo` | CAT | Por negocio | EXISTENTE |
| `PropuestaCatalogoBase` | CAT (fila del negocio) | Por negocio | EXISTENTE |
| `CatalogoBase`, `CatalogoBaseItem` | Plataforma | Sin negocio | EXISTENTE |
| `ProductoProveedor` | PROC | Por negocio | EXISTENTE (CAT lo lee) |

**Equivalencias con v0.1:** `ProductMaster` = `CatalogoBaseItem`; `BusinessProduct` = `Producto`; `ProductPresentation` = `Presentacion`; `Category` = `Familia` a `Subtipo`; `Brand` = columna `marca` (texto, sin tabla); `PriceRule` = columnas de precio en `Producto` y `Presentacion` más `Oferta`; `ProductSupplierReference` = `ProductoProveedor` (PROC). v0.1 §17 (`PRODUCT_VARIANT` con atributos JSONB, `PRICE_LIST_ITEM`) no existe y no se propone ahora.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Producto : "mercadería"
  Familia ||--o{ Subfamilia : "subcategorías"
  Subfamilia ||--o{ Tipo : "General"
  Tipo ||--o{ Subtipo : "General"
  Familia ||--o{ Producto : "categoría"
  Subtipo ||--o{ Producto : "hoja"
  Producto ||--o{ Presentacion : "packs"
  Producto ||--o{ ProductoFoto : "fotos"
  Oferta ||--o{ OfertaProducto : "productos"
  Producto ||--o{ OfertaProducto : "en oferta"
  Familia |o--o{ Oferta : "por categoría"
  CatalogoBase ||--o{ CatalogoBaseItem : "ítems"
  CatalogoBaseItem |o--o{ Producto : "copiado"
  Producto ||--o{ PropuestaCatalogoBase : "propuesto"
  Producto ||--o{ ProductoProveedor : "PROC"
  Producto {
    string id PK
    string businessId
    string codigoInterno "único por negocio"
    string codigoBarras "GTIN, opcional"
    string unidadBase
    decimal costo "18,4"
    decimal costoPromedio "18,4"
    decimal precioMinorista "18,2"
    decimal precioMayorista "18,2"
    decimal precioSugerido "18,2"
    decimal descuentoPorcentaje "5,2"
    boolean activo
    boolean publicado
    boolean destacado
    decimal stockMinimo "INV"
    boolean controlaVencimiento "INV"
    string catalogoBaseItemId
    int catalogoBaseVersion
  }
  Presentacion {
    string id PK
    string productoId
    string nombre "único por producto"
    decimal factorConversion "18,4"
    string codigoBarras "único por negocio"
    decimal precioManual "18,2"
    boolean activo
  }
  Oferta {
    string id PK
    string tipo "PORCENTAJE o PRECIO"
    decimal descuentoPorcentaje
    decimal precioOferta
    datetime desde
    datetime hasta
    boolean soloTienda
    datetime terminadaEn
    string familiaId
  }
```

| Campo | Tabla | Tipo | Regla | Estado |
|---|---|---|---|---|
| `codigoInterno` | Producto | texto | Único por negocio (BR-CAT-008) | EXISTENTE |
| `codigoBarras` | Producto | texto | GTIN; único por negocio (índice) y contra presentaciones en la transacción (D-CAT-08) | EXISTENTE |
| `unidadBase` | Producto | `UnidadBase` | UNIDAD, KILOGRAMO, LITRO, METRO, PACK, CAJA | EXISTENTE |
| `costo` | Producto | decimal 18,4 | Último costo | EXISTENTE |
| `costoPromedio` | Producto | decimal 18,4 | Promedio ponderado móvil | EXISTENTE |
| `precioSugerido` | Producto | decimal 18,2 | Solo sugerencia | EXISTENTE |
| `publicado`, `destacado` | Producto | booleano | BR-CAT-012 | EXISTENTE |
| `alicuotaIva` | Producto | enumerado `AlicuotaIva` (`IVA_0`, `IVA_2_5`, `IVA_5`, `IVA_10_5`, `IVA_21`, `IVA_27`, `EXENTO`, `NO_GRAVADO`), por defecto `IVA_21` | Obligatoria para vender con factura | EXISTENTE (D-CAT-01) |
| `alicuotaIvaRevisada` | Producto | booleano, por defecto `false` | Una persona eligió o confirmó la alícuota (alta o edición que la envía) | EXISTENTE (D-CAT-01) |
| `factorConversion` | Presentacion | decimal 18,4 | Unidades base por presentación | EXISTENTE |
| `precioManual` | Presentacion | decimal 18,2 | Si es nulo, sigue al producto | EXISTENTE |
| `soloTienda` | Oferta | booleano | Solo canal online | EXISTENTE |
| `versionCambio` | CatalogoBaseItem | entero | Versión que dispara el aviso | EXISTENTE |

`OrigenPrecio` (en `PedidoItem` y `VentaItem`): LISTA, DESCUENTO_PRODUCTO, OFERTA, MAYORISTA, MEDIO_PAGO, FIDELIZACION.

## 21. Estados y transiciones

### 21.1 Producto (marcas)

```mermaid
stateDiagram-v2
  [*] --> ActivoSinPublicar: alta, adopción o importación
  ActivoSinPublicar --> Publicado: publicar
  Publicado --> Destacado: destacar
  Destacado --> Publicado: quitar destacado
  Publicado --> ActivoSinPublicar: despublicar (quita destacado)
  ActivoSinPublicar --> Inactivo: desactivar
  Publicado --> Inactivo: desactivar (sale de la tienda)
  Inactivo --> ActivoSinPublicar: activar
```

| Transición | Actor | Condición | Efecto | Auditoría | Evento (PROPUESTO) |
|---|---|---|---|---|---|
| Alta | CATALOG_MANAGE (+ PRICING_CHANGE) | BR-CAT-008..011 | Activo, sin publicar | `PRODUCTO_CREADO` | `ProductCreated` / `ProductAdopted` |
| Publicar / despublicar | CATALOG_MANAGE | BR-CAT-012 | Entra o sale de la tienda | `PRODUCTO_PUBLICADO` / `DESPUBLICADO` | `ProductPublished` / `ProductUnpublished` |
| Activar / desactivar | CATALOG_MANAGE | — | Desactivar lo saca de la tienda | `PRODUCTO_ACTIVADO` / `DESACTIVADO` | `ProductActivated` / `ProductDeactivated` |
| Cambio de precio | PRICING_CHANGE | — | Nuevo precio de lista | `PRODUCTO_PRECIO_CAMBIADO` | `PriceChanged` |

v0.1 proponía `DRAFT → ACTIVE → INACTIVE/ARCHIVED`. El AS-IS usa tres marcas independientes y no tiene borrador ni archivo (D-CAT-05).

### 21.2 Oferta

```mermaid
stateDiagram-v2
  [*] --> Programada: crear (desde futuro)
  [*] --> Vigente: crear (desde hoy)
  Programada --> Vigente: llega desde
  Vigente --> Vencida: pasa hasta
  Programada --> Terminada: terminar
  Vigente --> Terminada: terminar
  Vencida --> [*]
  Terminada --> [*]
```

El estado se deriva de `desde`, `hasta` y `terminadaEn`; no hay columna de estado.

### 21.3 Importación

```mermaid
stateDiagram-v2
  [*] --> ANALIZADA: subir Excel
  ANALIZADA --> CONFIRMANDO: confirmar
  CONFIRMANDO --> CONFIRMADA: todas las tandas
  CONFIRMANDO --> CONFIRMANDO: retomar si pasaron 5 min sin terminar
  ANALIZADA --> [*]: fotos borradas a las 24 h
```

### 21.4 Catálogo base y propuesta

```mermaid
stateDiagram-v2
  state CatalogoBase {
    [*] --> BORRADOR
    BORRADOR --> PUBLICADO: publicar
  }
  state Propuesta {
    [*] --> PENDIENTE
    PENDIENTE --> APROBADA: Wapsell aprueba
    PENDIENTE --> RECHAZADA: Wapsell rechaza con motivo
  }
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Catálogo — contexto
  Person(duenio, "Dueño o encargado", "Carga mercadería y precios")
  Person(cliente, "Comprador", "Ve la tienda y las ofertas")
  Person(wapsell, "Administrador de Wapsell", "Arma catálogos base")
  System(sys, "Wapsell", "Panel, App Cliente, consola y API")
  System_Ext(files, "Almacenamiento de archivos", "Fotos")
  System_Ext(web, "Sitios externos", "Fotos por link")
  Rel(duenio, sys, "Carga, importa, adopta, publica")
  Rel(cliente, sys, "Compra productos publicados")
  Rel(wapsell, sys, "Publica catálogos base, revisa propuestas")
  Rel(sys, files, "Guarda fotos")
  Rel(sys, web, "Descarga fotos con límites")
```

```mermaid
C4Container
  title Catálogo — contenedores
  Container(panel, "Panel PWA", "Remix", "Mercadería y sus 11 pestañas")
  Container(app, "App Cliente", "Remix", "Tienda y ofertas")
  Container(consola, "Consola", "Remix", "Catálogos base y propuestas")
  Container(api, "API", "NestJS", "catalog, offers, store")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Producto, Presentacion, Oferta, CatalogoBase")
  Container(files, "Archivos", "Storage", "Fotos")
  Rel(panel, api, "JWT del personal")
  Rel(app, api, "Tienda pública por slug")
  Rel(consola, api, "JWT de plataforma")
  Rel(api, db, "SQL por negocio")
  Rel(api, files, "storageKey")
```

```mermaid
C4Component
  title Catálogo — componentes
  Container_Boundary(api, "API") {
    Component(cc, "CatalogController", "/catalogo/productos", "Alta, edición, publicación, precio sugerido, fotos")
    Component(hc, "CatalogHierarchyController", "/catalogo/jerarquia", "Categorías y orden")
    Component(pc, "PresentationsController", "/catalogo/productos/:id/presentaciones", "Packs")
    Component(prc, "CatalogPricesController", "/catalogo/precios", "Actualización masiva")
    Component(oc, "OffersController", "/ofertas", "Ofertas")
    Component(ic, "CatalogImportController", "/catalogo/importaciones", "Excel y fotos")
    Component(bc, "BaseCatalogController", "/catalogo/base y /platform-admin/catalogos-base", "Adoptar, actualizar, armar")
    Component(bp, "BaseCatalogProposalsController", "base-propuestas", "Proponer y revisar")
    Component(bestp, "best-price.ts", "Función pura", "Precio de la línea")
    Component(cost, "product-cost.ts", "Función pura", "Costo y precio sugerido")
  }
  Rel(oc, bestp, "ofertas vigentes")
  Rel(cc, cost, "sugerencia")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `CatalogController` | `catalog/catalog.controller.ts` | EXISTENTE |
| `CatalogHierarchyController`, `CatalogStructureService` | `catalog/catalog-hierarchy.controller.ts`, `catalog-structure.service.ts` | EXISTENTE |
| `PresentationsController`, `PresentationsService` | `catalog/presentations.*` | EXISTENTE |
| `CatalogPricesController` | `catalog/catalog-prices.controller.ts` + `bulk-pricing.ts` | EXISTENTE |
| `ProductPhotosService` | `catalog/product-photos.*` | EXISTENTE |
| Reglas puras | `gtin.ts`, `quantities.ts`, `catalog-flags.ts`, `catalog-codes.ts`, `product-cost.ts`, `presentations.ts` | EXISTENTE |
| `CatalogImportController`, `CatalogImportService` | `catalog/import/*` (xlsx, fotos por ZIP y por link) | EXISTENTE |
| Catálogo base | `catalog/base/*` (admin, adopt, updates, proposals, sheet) | EXISTENTE |
| `OffersController` | `offers/offers.controller.ts`, `best-price.ts`, `current-offers.ts`, `offer-price.ts` | EXISTENTE (D-CAT-03) |
| Tienda | `store/store-catalog.service.ts`, `public-store.controller.ts` | EXISTENTE (otro módulo; lee CAT) |
| Guardias heredadas | `@RequirePermission` junto a `@CanonicalPermission` en todos los controladores | EXISTENTE; las decide D-IAM-07 |
| Publicación de eventos | — | PROPUESTO (D-CAT-02) |

## 24. APIs, DTOs y contratos

### 24.1 Productos — EXISTENTE

| Método y ruta | Permiso | Nota |
|---|---|---|
| `GET /catalogo/productos` | CATALOG_VIEW | Lista y búsqueda |
| `GET /catalogo/productos/:id` | CATALOG_VIEW | — |
| `POST /catalogo/productos` | CATALOG_MANAGE + PRICING_CHANGE | Alta con precio |
| `PATCH /catalogo/productos/:id` | `PRODUCT_UPDATE` | Suma PRICING_CHANGE si trae precios |
| `POST /catalogo/productos/publicacion` | CATALOG_MANAGE | Publicar, despublicar, destacar |
| `POST /catalogo/productos/:id/precio-sugerido` | PRICING_CHANGE | Aplicar o descartar |
| `GET`, `POST /catalogo/productos/:id/fotos`, `PATCH fotos/orden`, `DELETE fotos/:fotoId`, `GET fotos/:fotoId` | VIEW / MANAGE | Fotos |

### 24.2 Jerarquía, presentaciones y precios — EXISTENTE

| Método y ruta | Permiso |
|---|---|
| `GET /catalogo/jerarquia` | CATALOG_VIEW |
| `POST categorias`, `POST categorias/:familiaId/subcategorias`, `PATCH categorias/:familiaId`, `PATCH subcategorias/:subfamiliaId`, `POST subcategorias/:id/mover-productos`, `POST categorias/:id/orden`, `POST subcategorias/:id/orden` | CATALOG_MANAGE |
| `GET /catalogo/productos/:productoId/presentaciones` | CATALOG_VIEW |
| `POST`, `PATCH :presentacionId` | `PRESENTATION_WRITE` |
| `POST /catalogo/precios/vista-previa`, `POST /catalogo/precios/actualizacion` | PRICING_CHANGE |

### 24.3 Ofertas — EXISTENTE

| Método y ruta | Permiso |
|---|---|
| `GET /ofertas` | CATALOG_VIEW |
| `POST /ofertas` | PROMOTIONS_MANAGE |
| `POST /ofertas/:id/terminar` | PROMOTIONS_MANAGE |

### 24.4 Importación — EXISTENTE

`/catalogo/importaciones` (todo con CATALOG_MANAGE + PRICING_CHANGE): `GET plantilla`, `GET exportar`, `POST` (Excel y ZIP opcional), `GET :id`, `GET :id/fotos/:clave`, `POST :id/confirmar`.

### 24.5 Catálogo base — EXISTENTE

| Método y ruta | Permiso |
|---|---|
| `GET /catalogo/base`, `GET actualizaciones`, `GET :id/productos` | CATALOG_VIEW |
| `POST /catalogo/base/actualizaciones/:productoId` | CATALOG_MANAGE |
| `POST /catalogo/base/:id/adoptar` | CATALOG_MANAGE + PRICING_CHANGE |
| `GET`, `POST /catalogo/base-propuestas` | VIEW / MANAGE |
| `GET`, `POST`, `PATCH /platform-admin/catalogos-base`, `POST :id/productos` | PLATFORM_BUSINESSES_VIEW / MANAGE |
| `GET /platform-admin/catalogos-base-propuestas`, `POST :id/aprobar`, `POST :id/rechazar` | PLATFORM_BUSINESSES_VIEW / MANAGE |

### 24.6 Tienda (lectura) — EXISTENTE

`/:businessSlug/tienda`: `GET productos`, `GET catalogo`, `GET sugerencias`, `GET productos/:productoId`, `GET productos/:productoId/fotos/:fotoId`, `GET jerarquia` (`public-store.controller.ts`).

### 24.7 PROPUESTO

| Cambio | Decisión |
|---|---|
| `alicuotaIva` en el alta y la edición: EXISTENTE (2027-01-01). Columna `alicuota_iva` en la importación y la exportación, y filtro «IVA sin revisar» en la búsqueda: EXISTENTE (2027-01-02). En la adopción del catálogo base el producto entra con 21 % sin revisar | D-CAT-01 |
| `GET /catalogo/productos/:id/historial-precios` (lee auditoría) | D-CAT-04 |
| Cabecera `Idempotency-Key` en `POST /catalogo/productos` | PROPUESTO (BR-CAT-005) |

## 25. Eventos de dominio e integración

AS-IS: ningún evento; solo auditoría. v0.1 proponía PRODUCT_CREATED, PRODUCT_ADOPTED, PRODUCT_UPDATED, PRICE_CHANGED y PRODUCT_PUBLISHED.

| Evento (PROPUESTO) | Origen v0.1 | Payload |
|---|---|---|
| `ProductCreated` | PRODUCT_CREATED | productoId, origen (panel, importación) |
| `ProductAdopted` | PRODUCT_ADOPTED | productoId, catalogoBaseItemId, versión |
| `ProductUpdated` | PRODUCT_UPDATED | productoId, campos cambiados (sin valores de precio) |
| `PriceChanged` | PRICE_CHANGED | productoId o presentacionId, precio anterior, nuevo, motivo (manual, masivo, sugerencia) |
| `PriceSuggested` | — | productoId, costo anterior y nuevo |
| `ProductPublished` / `Unpublished` / `Activated` / `Deactivated` | PRODUCT_PUBLISHED | productoId |
| `OfferStarted` / `OfferEnded` | — | ofertaId, alcance (productos o categoría), canal |
| `CatalogImportConfirmed` | — | importacionId, filas aplicadas, errores |
| `BaseCatalogUpdateApplied` / `Kept` | — | productoId, versión |
| `BaseCatalogProposalSubmitted` / `Reviewed` | — | propuestaId, resultado |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.mercaderia.tsx` (830 líneas) | Lista, filtros, alta y edición, publicar, activar, revisar precio sugerido, categorías rápidas | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.categorias.tsx` | Renombrar, activar, ordenar | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.precios.tsx` | Actualización masiva con vista previa | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.ofertas.tsx` | Crear y terminar ofertas | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.presentaciones.tsx` | Packs | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.fotos.tsx` (+ `foto.$productoId.$fotoId`) | Fotos | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.importar.tsx` (+ `importar_.plantilla`, `importar_.foto.$id.$clave`, `exportar`) | Importar y exportar | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.catalogo-base.tsx` | Adoptar | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.actualizaciones.tsx` | Actualizaciones del catálogo base | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.propuestas.tsx` | Propuestas | EXISTENTE; marco 🟥 |
| `_business.panel.mercaderia_.actividad.tsx` | Actividad | EXISTENTE; marco 🟥 |
| `_customer.ofertas.tsx`, `_customer.tienda_.$slug.tsx` | Ofertas y tienda en la App Cliente | EXISTENTE |
| `_platform.$lang.platform-admin.catalogos-base.tsx`, `…catalogos-base-propuestas.tsx` | Consola | EXISTENTE |

Ninguna de las pantallas de Mercadería usa `PageHeader` (roadmap §3). Normalizarlas es la parte de `panel-layout` de la Ola 2.3 (D-CAT-07).

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel › Mercadería"]
    V01["CAT-V01 Productos"]
    V02["CAT-V02 Categorías"]
    V03["CAT-V03 Precios"]
    V04["CAT-V04 Ofertas"]
    V05["CAT-V05 Presentaciones"]
    V06["CAT-V06 Fotos"]
    V07["CAT-V07 Importar y exportar"]
    V08["CAT-V08 Catálogo base"]
    V09["CAT-V09 Actualizaciones"]
    V10["CAT-V10 Propuestas"]
    V11["CAT-V11 Actividad"]
  end
  subgraph Consola["Consola"]
    V12["CAT-V12 Catálogos base y propuestas"]
  end
  subgraph App["App Cliente"]
    V13["CAT-V13 Tienda y ofertas"]
  end
  V01 --> V02
  V01 --> V03
  V01 --> V04
  V01 --> V05
  V01 --> V06
  V01 --> V07
  V01 --> V08
  V08 --> V09
  V01 --> V10
  V01 --> V11
  V10 -. "revisión" .-> V12
  V01 -. "publicar" .-> V13
```

### 27.2 Flujo de navegación (cargar el catálogo del primer día)

```mermaid
flowchart LR
  A["Mercadería vacía"] --> B{"¿Cómo cargo?"}
  B -- "Catálogo base" --> C["CAT-V08 elegir catálogo"] --> D["Marcar productos y poner costo y precio"] --> E["Adoptar"]
  B -- "Excel" --> F["CAT-V07 bajar plantilla"] --> G["Subir y revisar análisis"] --> H["Confirmar"]
  B -- "A mano" --> I["CAT-V01 nuevo producto"]
  E --> J["CAT-V01 lista sin publicar"]
  H --> J
  I --> J
  J --> K["Publicar"] --> L["CAT-V13 tienda"]
```

### 27.3 User journey

```mermaid
journey
  title Un almacén nuevo carga su mercadería
  section Primer día
    Elige el catálogo base de su rubro: 4: Dueño
    Pone costo y precio a 200 productos: 2: Dueño
    Adopta: 4: Dueño
  section Segundo día
    Sube fotos de los destacados: 3: Dueño
    Publica: 5: Dueño
  section Primera compra
    Recibe mercadería con costo nuevo: 3: Encargado
    Revisa el precio sugerido: 4: Dueño
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V03["CAT-V03 Precios"]
    S["Elegir productos o categoría"] --> R["Regla: porcentaje o margen"] --> RD["Redondeo 1, 10 o 100"] --> P["Vista previa"]
  end
  P -- "Ver" --> VP["POST /catalogo/precios/vista-previa"]
  P -- "Aplicar" --> AP["POST /catalogo/precios/actualizacion"] --> OK["N productos actualizados"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Vacio: sin productos
  Cargando --> Lista: con productos
  Cargando --> Error: falla de la API
  Vacio --> Lista: alta, adopción o importación
  Lista --> Editando: abrir producto
  Editando --> Lista: guardar
  Editando --> ErrorCampo: 400 o 409
  ErrorCampo --> Editando
  Lista --> SinPermiso: acción sin permiso
```

### CAT-V01 — Productos

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia` |
| Contenido | Buscador, filtro por categoría, lista con precio, marcas de activo, publicado y destacado; aviso de precio sugerido |
| Acciones | Nuevo producto, editar, publicar o despublicar, destacar, activar o desactivar, revisar precio sugerido, crear categoría y subcategoría |
| Endpoints | `GET/POST/PATCH /catalogo/productos`, `POST publicacion`, `POST :id/precio-sugerido`, `POST /catalogo/jerarquia/categorias` |
| Permisos | Ver con CATALOG_VIEW; editar con CATALOG_MANAGE; precio con PRICING_CHANGE |
| Estados | Vacío con tres caminos (catálogo base, Excel, a mano); error de campo; sin permiso |
| Marco | 🟥 → `PageHeader` con «Nuevo producto» como acción principal; pestañas de Mercadería como subnavegación (D-CAT-07) |

### CAT-V02 — Categorías

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/categorias` |
| Acciones | Renombrar, activar o desactivar, ordenar, mover productos |
| Endpoints | `/catalogo/jerarquia/*` |
| Criterio | Solo se ven dos niveles; Tipo y Subtipo quedan «General» (D-CAT-06) |

### CAT-V03 — Precios

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/precios` |
| Acciones | Elegir alcance, regla, redondeo; vista previa; aplicar |
| Endpoints | `POST /catalogo/precios/vista-previa`, `POST actualizacion` |
| Permiso | PRICING_CHANGE |
| Criterio | Hasta 2.000 productos; la vista previa muestra antes y después |

### CAT-V04 — Ofertas

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/ofertas` |
| Acciones | Crear (productos o categoría, porcentaje o precio, fechas, solo tienda), terminar |
| Endpoints | `GET/POST /ofertas`, `POST :id/terminar` |
| Permiso | PROMOTIONS_MANAGE para crear y terminar |

### CAT-V05 — Presentaciones

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/presentaciones` |
| Acciones | Crear, editar, activar o desactivar |
| Endpoints | `/catalogo/productos/:productoId/presentaciones` |
| Criterio | Sin precio manual muestra el precio calculado |

### CAT-V06 — Fotos

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/fotos` |
| Acciones | Subir, poner primera, quitar |
| Criterio | Hasta 5; el panel achica la foto antes de enviarla |

### CAT-V07 — Importar y exportar

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/importar` |
| Pasos | Bajar plantilla → subir Excel (y ZIP de fotos) → revisar análisis con errores por fila → confirmar |
| Criterio | Hasta 10.000 filas; la confirmación por tandas se puede retomar |

### CAT-V08 — Catálogo base

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/catalogo-base` |
| Acciones | Elegir catálogo, marcar productos, cargar costo y precio, adoptar |
| Criterio | Los que ya están no se copian de nuevo |

### CAT-V09 — Actualizaciones

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/actualizaciones` |
| Acciones | Aplicar o quedarse con lo propio, por producto |
| Criterio | Nunca toca precio ni costo |

### CAT-V10 — Propuestas

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/propuestas` |
| Acciones | Proponer un producto con comentario; ver estado y motivo de rechazo |

### CAT-V11 — Actividad

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mercaderia/actividad` |
| Contenido | Acciones de auditoría de tema `precios` (D-PINV-05 B), con persona, acción y período |

### CAT-V12 — Catálogos base y propuestas (consola)

| Atributo | Especificación |
|---|---|
| Entrada | `/:lang/platform-admin/catalogos-base`, `…/catalogos-base-propuestas` |
| Acciones | Crear, editar, cargar planilla, publicar; aprobar o rechazar con motivo |

### CAT-V13 — Tienda y ofertas (App Cliente)

| Atributo | Especificación |
|---|---|
| Entrada | `/tienda/:slug`, `/ofertas` |
| Contenido | Solo productos activos y publicados; precio con la mejor oferta del canal online |
| Dueño de la pantalla | Módulo `store`; Catálogo define qué se muestra y a qué precio |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `CAT.ALTA` (caso: producto, de creado o adoptado a publicado), `CAT.PRECIO` (caso: producto, cada cambio de costo hasta la decisión sobre el precio sugerido), `CAT.IMPORTACION` (caso: importación, de analizada a confirmada) y `CAT.OFERTA` (caso: oferta, de creada a vencida o terminada). Catálogo de §25.

### 28.B Contrato canónico

`tenant_id` = negocio; `process_instance_id` según §28.A; `actor_id` = usuarioId o `system`; `correlation_id` = `importacionId` o la recepción de compra que movió el costo; `result` = `OK` o el motivo (`GTIN_INVALIDO`, `DUPLICADO`, `SIN_COSTO`); `source` = `api.catalog`, `api.offers`. Sin datos personales.

### 28.C Análisis

- Tiempo de alta a publicado y productos que nunca se publican.
- Tiempo entre costo nuevo y decisión sobre el precio sugerido; sugerencias descartadas.
- Importaciones: filas con error por motivo, confirmaciones retomadas.
- Ofertas: productos vendidos con oferta frente a sin oferta (con SAL).
- Cumplimiento: 0 productos inactivos en la tienda; 100 % con IVA cuando Billing esté activo.
- Anomalías: margen negativo (precio de lista menor que el costo).

### 28.D Data Mining

Agrupar productos por margen y rotación (con INV y SAL); sugerir categorías a partir del catálogo base; detectar precios atrasados contra el costo. Nada se aplica solo: todo vuelve como sugerencia.

### 28.E Process Mining

Discovery de los cuatro procesos; conformidad: un precio de lista que cambió sin `PRICING_CHANGE` no debería existir; un producto adoptado a $0 no debería existir.

### 28.F Visualización

El panel muestra la actividad del catálogo (CAT-V11). La analítica de margen y rotación va en Reportes (RPT) y en el módulo PI.

### 28.G Gobierno de datos

Retención según SPEC-PI-001; outbox en la misma transacción; las actualizaciones masivas emiten un evento por producto con el mismo `correlation_id`.

## 29. Seguridad y aislamiento multi-tenant

- Cliente Prisma por negocio (`prismaFactory.forCompany`) y RLS por `businessId` (migración `rls_por_negocio`); un id de otro negocio no se encuentra (`offers.controller.ts`).
- Claves compuestas `[businessId, id]` en las tablas de catálogo (ADR-DAT-020).
- Fotos: el tipo se lee de los bytes, nunca de lo que dice el navegador.
- Fotos por link: tiempo, tamaño, redirecciones y cantidad limitados (`photo-url.ts`) (A verificar el bloqueo de direcciones internas).
- Excel: límite de tamaño descomprimido (`XLSX_MAX_UNZIPPED_BYTES`, 60 MB) contra archivos bomba; ZIP de fotos hasta 300 MB descomprimidos.
- Las propuestas al catálogo base nunca llevan precio ni costo del negocio.
- El precio exige `PRICING_CHANGE` aunque se tenga `CATALOG_MANAGE`.

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Dos altas con el mismo código interno | Índice único → 409 |
| Dos altas con el mismo código de barras | Gana una: el índice único entre productos; el bloqueo por código entre producto y presentación (D-CAT-08) |
| Adopción concurrente | 409 «Otro producto se creó al mismo tiempo; probá de nuevo.» |
| Actualización masiva | Una transacción con su auditoría |
| Importación | Tandas de 100 filas por transacción; una falla pierde a lo sumo una tanda, que se reintenta |
| Oferta | Alta en una transacción con su auditoría |
| Línea de venta | El precio y la oferta quedan copiados en la línea (BR-CAT-007) |

## 31. Auditoría y trazabilidad

Hoy se auditan: `PRODUCTO_CREADO`, `PRODUCTO_EDITADO`, `PRODUCTO_PRECIO_CAMBIADO`, `PRODUCTO_COSTO_CAMBIADO`, `PRODUCTO_PRECIO_SUGERIDO_DESCARTADO`, `PRODUCTO_ACTIVADO`, `PRODUCTO_DESACTIVADO`, `PRODUCTO_PUBLICADO`, `PRODUCTO_DESPUBLICADO`, `CATEGORIA_EDITADA`, `CATEGORIA_ACTIVADA`, `CATEGORIA_DESACTIVADA`, `PRODUCTOS_MOVIDOS`, `PRESENTACION_CREADA`, `PRESENTACION_EDITADA`, `OFERTA_CREADA`, `OFERTA_TERMINADA` (`auditoria/audit-catalog.ts`). La adopción, la actualización del catálogo base, la importación y las fotos también llaman a `recordAudit` (A verificar con qué acción). No hay tabla de historial de precios: la auditoría es el historial (D-CAT-04).

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `cat_products_unpublished_total` (gauge) | — |
| `cat_price_suggestions_pending` (gauge) | Alerta si crece una semana seguida |
| `cat_negative_margin_products` (gauge) | Alerta ante cualquiera |
| `cat_import_rows_failed_total{motivo}` | — |
| `cat_import_stale_total` | Alerta ante cualquiera |
| `cat_photo_link_failures_total` | — |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-CAT-01 | Lista de Mercadería p95 < 500 ms con 10.000 productos | A verificar |
| RNF-CAT-02 | Importación de 10.000 filas sin cortar la petición | EXISTENTE (tandas) |
| RNF-CAT-03 | Tienda con productos publicados p95 < 300 ms | A verificar |
| RNF-CAT-04 | Accesibilidad AA en Mercadería y tienda; texto alternativo en fotos | Parcial |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `p19-1-catalogo`, `s-v1-04-catalog-http`, `s-v1-04-catalog-business-context`, `t12-3-business-id-catalogo`, `p18-6-claves-compuestas-catalogo` | Alta, aislamiento, claves | EXISTENTE |
| `b3-producto-familia`, `-subfamilia`, `-tipo`, `-subtipo`, `store-api-catalog-hierarchy` | Jerarquía | EXISTENTE |
| `p20-1-costo-promedio-precio-sugerido`, `p20-2-actualizacion-masiva-precios`, `p20-3-ofertas-con-fecha` | Precio y ofertas | EXISTENTE |
| `p41-presentaciones-f1a`, `p42-presentaciones-api`, `p43-presentaciones-pedido`, `p44-presentaciones-mostrador-compras` | Presentaciones | EXISTENTE |
| `p39-importacion-mercaderia` | Importación | EXISTENTE |
| `p45` a `p48` (catálogo base, adoptar, actualizaciones, propuestas) | Catálogo base | EXISTENTE |
| Unitarios de `gtin`, `quantities`, `catalog-flags`, `bulk-pricing`, `best-price` | Reglas puras | A verificar nombres de archivo |
| Código de barras concurrente | — | PROPUESTO (D-CAT-08) |

## 35. Criterios UAT

UAT-CAT-001..010 de v0.1 se conservan. Nuevos:

- UAT-CAT-011: un GESTOR_DE_STOCK edita el nombre de un producto pero no su precio.
- UAT-CAT-012: un producto inactivo no aparece en la tienda aunque estuviera publicado.
- UAT-CAT-013: una recepción con costo nuevo deja el precio sugerido y no cambia el de lista.
- UAT-CAT-014: con una oferta del 10 % y un descuento por medio de pago del 15 %, el cliente paga con 15 %, no con 25 %.
- UAT-CAT-015: adoptar un producto sin precio no se permite.
- UAT-CAT-016: aplicar una actualización del catálogo base no cambia el precio.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| `alicuotaIva` (D-CAT-01) | Sí | Con valor por defecto y revisión del negocio antes de facturar |
| Outbox (D-CAT-02) | Sí (tabla de D2) | Con Process Platform |
| Historial de precios (D-CAT-04) | No si lee auditoría | — |
| Código de barras único por base (D-CAT-08) | Sí | Medir duplicados antes en producción, solo lectura y con el OK del Owner |
| Permisos del alta y de la publicación (D-CAT-09) | No (catálogo en código) | Cambia la matriz |
| Normalizar pantallas (D-CAT-07) | No | PRs de `panel-layout` |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-CAT-01 | Facturar sin alícuota de IVA por producto | D-CAT-01 |
| R-CAT-02 | Dos productos con el mismo código de barras por una carrera | D-CAT-08 |
| R-CAT-03 | Margen negativo sin aviso cuando el costo sube y nadie revisa la sugerencia | Métrica de §32 y aviso en CAT-V01 |
| R-CAT-04 | La pantalla Mercadería concentra 830 líneas y 11 pestañas sin marco común | D-CAT-07 |
| R-CAT-05 | Las ofertas y el precio de la línea no tienen dueño documentado fuera de este SSD | D-CAT-03 |
| R-CAT-06 | Las decisiones «F1» y «F1e» solo están citadas en el código | Registrarlas (§1) |

### 37.2 Decisiones

Heredadas: ADR-004, ADR-006, ADR-015; OR-B4-011, 028, 046, 051; decisiones del Owner del 2026-12-11 citadas como F1 y F1e (A verificar su registro).

Decisión del Owner del 2026-12-25 (chat de trabajo): «no se puede publicar nada sin colocar una foto». Elegidas: los ya publicados sin foto **se ocultan** hasta tener una, y la regla alcanza solo a **publicar en la tienda** (BR-CAT-026).

Nuevas, **APROBADAS** por el Owner el 2026-12-21 con la opción A («Catálogo, apruebo las A», 2026-12-21 05:06 UTC). La columna «Sugerida» queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-CAT-01 | ¿Dónde va la categoría de IVA que pide Billing? | Columna `alicuotaIva` en `Producto` (21 %, 10,5 %, 27 %, exento…), con valor por defecto y revisión del negocio antes de emitir la primera factura | Se deriva de la categoría del producto | Se define en Billing por producto, sin tocar Catálogo | **A** (el dato es del producto y lo usan pedidos, ventas y facturas) |
| D-CAT-02 | ¿Cómo llegan los cambios del catálogo a PI y a otros módulos? | Eventos de §25 por el outbox de D2 | Solo auditoría | Nada hasta D2 | **A** |
| D-CAT-03 | ¿Quién es dueño de ofertas y del precio de la línea? | Catálogo (este SSD), con Fidelización y medios de pago como candidatos que leen | Un dominio aparte de Promociones con su propio SSD | Ventas | **A** (hoy ya vive junto al precio de lista) |
| D-CAT-04 | ¿Cómo se ve el historial de precios? | Leer la auditoría (`PRODUCTO_PRECIO_CAMBIADO`) en una vista por producto | Tabla nueva de historial | Como hoy, sin vista | **A** |
| D-CAT-05 | ¿Qué ciclo de vida tiene el producto? | Las tres marcas actuales (activo, publicado, destacado); v0.1 (`DRAFT`, `ARCHIVED`) queda DEPRECADO | Un estado único `DRAFT → ACTIVE → INACTIVE → ARCHIVED` con migración | Las marcas más un archivo para ocultar productos viejos | **A** |
| D-CAT-06 | ¿Qué hacemos con los cuatro niveles de jerarquía? | Mantener cuatro en datos y dos en el panel, como hoy, documentado | Reducir a dos con migración | Abrir los cuatro niveles en el panel | **A** |
| D-CAT-07 | ¿Cómo se normalizan las 12 pantallas de Mercadería al marco `panel-layout`? | `PageHeader` en todas y las pestañas como subnavegación, en PRs chicos por grupo (productos; precios y ofertas; carga: importar, catálogo base, actualizaciones, propuestas; resto) | Un solo PR grande | Dejarlas como están | **A** |
| D-CAT-08 | ¿Cómo se garantiza el código de barras único? | Índice único parcial `(businessId, codigoBarras)` en `Producto` más el control actual contra presentaciones dentro de la misma transacción | Una tabla de códigos de barras compartida por productos y presentaciones | Como hoy | **A** (medir duplicados antes) |
| D-CAT-09 | ¿Qué permisos piden el alta y la publicación? | Como hoy: el alta pide `CATALOG_MANAGE` y `PRICING_CHANGE` (el GESTOR_DE_STOCK no da altas); publicar pide `CATALOG_MANAGE` | El alta pide solo `CATALOG_MANAGE` y el precio inicial queda en 0 hasta que lo ponga alguien con `PRICING_CHANGE`, sin publicar | Sumar `CATALOG_PUBLISH` (propuesto en v0.1) para OWNER y ADMIN | **A** (la matriz es fija, AUTH-04; B solo si el Owner quiere que el gestor de stock cargue productos) |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-CAT-001, 021 | v0.1 inv. 1, F1e E2 | P-CAT-11 | `POST /catalogo/base/:id/adoptar` | CAT-V08 | `p46-catalogo-base-adoptar` |
| BR-CAT-008..010 | F1 D5 | P-CAT-01 | `POST/PATCH /catalogo/productos` | CAT-V01 | `p19-1-catalogo` |
| BR-CAT-012..014 | OR-B4-046 | P-CAT-02 | `POST publicacion` | CAT-V01, V13 | `s-v1-04-catalog-http` (A verificar) |
| BR-CAT-015 | ADR-DAT-009, D10 | P-CAT-05 | `POST :id/precio-sugerido` | CAT-V01 | `p20-1-costo-promedio-precio-sugerido` |
| BR-CAT-016 | OR-B4-046 C2 | P-CAT-06 | `/catalogo/precios/*` | CAT-V03 | `p20-2-actualizacion-masiva-precios` |
| BR-CAT-017 | F1 | P-CAT-04 | `/presentaciones` | CAT-V05 | `p41`, `p42` |
| BR-CAT-018, 019 | OR-B4-051, 046 C3 | P-CAT-07, 08 | `/ofertas` | CAT-V04, V13 | `p20-3-ofertas-con-fecha` |
| BR-CAT-022 | D-F1e-5 | P-CAT-12 | `POST actualizaciones/:productoId` | CAT-V09 | `p47-catalogo-base-actualizaciones` |
| BR-CAT-023 | F1e E5 | P-CAT-13 | `/catalogo/base-propuestas` | CAT-V10, V12 | `p48-catalogo-base-propuestas` |

## 39. Diagramas de secuencia

### 39.1 Adoptar del catálogo base

```mermaid
sequenceDiagram
  actor D as Dueño
  participant V as Catálogo base (panel)
  participant S as BaseCatalogAdoptService
  participant DB as PostgreSQL
  D->>V: marca productos y pone costo y precio
  V->>S: POST /catalogo/base/:id/adoptar
  S->>DB: lee catálogo publicado e ítems
  alt algún ítem ya no está
    S-->>V: 400 Algún producto ya no está en el catálogo base
  else
    S->>DB: saltea los ya copiados (mismo GTIN o ítem)
    S->>DB: busca o crea la categoría por nombre
    S->>DB: crea Producto sin publicar, presentaciones, ítem y versión
    S->>DB: auditoría
    S-->>V: adoptados y salteados
  end
```

### 39.2 Costo nuevo y precio sugerido

```mermaid
sequenceDiagram
  participant C as Recepción de compra (PROC)
  participant P as product-cost.ts
  participant DB as PostgreSQL
  actor D as Dueño
  participant V as Mercadería
  C->>P: entrada con costo
  P->>DB: costo = último, costoPromedio recalculado
  alt cambió el costo
    P->>DB: precioSugerido con el mismo margen
  end
  D->>V: ve «precio sugerido»
  V->>DB: POST /catalogo/productos/:id/precio-sugerido
  alt aplicar
    DB-->>V: precio de lista nuevo, PRODUCTO_PRECIO_CAMBIADO
  else descartar
    DB-->>V: PRODUCTO_PRECIO_SUGERIDO_DESCARTADO
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-CAT-001-bpmn/CAT-alta-y-adopcion.bpmn`](SSD-CAT-001-bpmn/CAT-alta-y-adopcion.bpmn) | P-CAT-01, 02, 10 y 11: cargar a mano, importar o adoptar, y publicar | Dueño o encargado, Sistema | Conceptual |
| [`SSD-CAT-001-bpmn/CAT-precios.bpmn`](SSD-CAT-001-bpmn/CAT-precios.bpmn) | P-CAT-05 y 06: costo nuevo, precio sugerido y actualización masiva | Compras, Sistema, Dueño | Conceptual |
