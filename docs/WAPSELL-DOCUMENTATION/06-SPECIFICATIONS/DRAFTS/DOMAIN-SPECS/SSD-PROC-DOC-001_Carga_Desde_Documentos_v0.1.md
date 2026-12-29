# SSD-PROC-DOC-001 — Carga desde documentos del proveedor: de la foto de la factura al stock

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE sin código), **PENDIENTE** (requiere decisión del Owner) o **DEPRECADO**. Este documento no autoriza código, migraciones contra bases compartidas, despliegues ni contratos con proveedores de IA. Nada marcado PROPUESTO está implementado. Que una decisión esté aprobada no prueba que esté implementada.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-PROC-DOC-001 |
| Versión | 0.1 (esqueleto `ssd-modulo`, vistas con `panel-layout` marco v1.1) |
| Estado | **DRAFT** con decisiones aprobadas: D-DOC-01..17 **APROBADAS** por el Owner el 2026-12-28, todas con la opción sugerida (registro de decisiones §18) |
| Fecha | 2026-12-28 |
| Dominio | Compras (Procurement). Extiende SPEC-PROC-001 (D-PROC-05 documento del proveedor, D-PROC-11 lista de precios) y usa SSD-CAT-ALTA-001 (alta rápida, lectura con IA) y SSD-INV-QR-001 (identificadores, lector de códigos) |
| Se usa en | **Panel del negocio**: módulo Compras (ítem propio de la barra lateral desde el PR #712) |
| AS-IS verificado | Rama `claude/project-thread-swspak` sobre `origin/main` `7e08638`, 2026-12-28 |
| Evidencia de formatos | `/mnt/project-files/carga-documentos/catalogo-formatos.md` (carpeta del proyecto, **no** en el repositorio porque las fotos tienen datos fiscales reales) |
| BPMN | [`SSD-PROC-DOC-001-bpmn/`](SSD-PROC-DOC-001-bpmn/) |

Pedido del Owner (2026-12-28, textual, extractos):

> «quiero mejorar la rapidez de la creacion de productos nuevos y catalogos, tengo en mi poder una series de facturas, remitos, y demas documentos de proveedores […] quiero que separes la parte de gestion de inventarios, con gestion de compras, proveedores […] aplicando los skils de ssd module y layout»

> «crear un sistema de conteo, analisis de productos, de tal forma que escaneando la factura, se genera la compra y control de stock, creacion de productos, inventariado de productos y todo lo relacionado con el proceso desde el pedido a proveedores hasta el control de stock de los pedidos con las facturas […] el ciclo de vida tiene que ser el mismo, salvo que haya un nuevo producto a agregar al inventario (llamese inventario a los productos potenciales a comercializar, que tenga o no stock, catalogo lo podemos llamar a todos los productos que tienen los proveedores o los que vamos a publicar en la tienda)»

Decisión del Owner tomada en la conversación (2026-12-28, tarjeta): «Compras aparte + SSD en paralelo»: separar Compras del menú de Inventario y seguir con los pasos de SPEC-PROC-001 mientras se escribe este SSD.

## 2. Resumen ejecutivo

Hoy cargar una compra es tipear: se elige el proveedor, se busca cada producto, se escriben la cantidad y el costo, se emite y se recibe. Si el producto no existe, primero hay que darlo de alta en Mercadería. El control de lo que llegó contra la factura se hace en papel: tildes, «no está», «S/S» y totales corregidos a mano (las 31 fotos de muestra lo muestran en 6 de 11 proveedores).

Este SSD propone **cargar el documento del proveedor con una foto**. El encabezado se lee del QR de ARCA, sin IA. Los renglones se leen de la imagen con IA, solo si el negocio activó «Sugerencias con IA». Cada renglón se empareja con un producto del negocio (por el código del proveedor, por EAN o, si no, con una sugerencia que la persona confirma). La persona revisa la lectura junto al pedido, si lo hubo, marca lo que no llegó y confirma. Esa confirmación hace en un paso lo que hoy son cinco pantallas: crea los productos nuevos (fuera de la tienda), arma o completa la compra, registra la recepción (lotes, stock y costos, como hoy), guarda el documento con su foto y deja la deuda con su vencimiento.

El ciclo es el mismo haya habido pedido o no: si no lo hubo, el documento hace de pedido (D-DOC-09).

## 3. Contexto del negocio

Otra Ronda Más es un almacén y bebidas de Río Cuarto, monotributista, que compra a unos 15 proveedores: distribuidoras de bebidas, lácteos, golosinas y cigarrillos, mayoristas y bodegas. Los documentos llegan en papel, salvo algún pedido armado como imagen (ABC). Tipos observados: factura A y B (con CAE y QR de ARCA), remito X, nota de crédito, nota de pedido X, presupuesto X, solicitud de pedido a mano y el pedido de ABC.

Analogía para el Owner: el documento es el **ticket de lo que el proveedor dice que te mandó**. El pedido es lo que le pediste, la recepción es lo que contaste al bajar del camión, y el control es poner los tres papeles uno al lado del otro. Hoy eso se hace con una birome sobre la factura.

## 4. Problema y objetivos

**Problema.** Cargar una compra lleva tiempo, los productos nuevos se dan de alta aparte, el control contra la factura queda en papel y la deuda real (lo facturado menos lo que no llegó) no queda en el sistema.

| ID | Objetivo | Medida |
|---|---|---|
| OBJ-DOC-01 | Cargar una factura en minutos | Factura de 10 renglones, de la foto a confirmada, en menos de 3 minutos |
| OBJ-DOC-02 | No volver a tipear lo que ya está impreso | ≥ 90 % de los renglones con cantidad y costo bien leídos en el set de prueba (§34) |
| OBJ-DOC-03 | Aprender de cada proveedor | La segunda factura de un proveedor empareja sola ≥ 80 % de los renglones que ya aparecieron |
| OBJ-DOC-04 | Que el control quede registrado | 0 faltantes anotados solo en papel: cada «no llegó» queda en la recepción y baja la deuda |
| OBJ-DOC-05 | No cargar dos veces | 0 documentos repetidos (proveedor + tipo + punto de venta + número) |
| OBJ-DOC-06 | Crear productos al vuelo | Un renglón sin producto se convierte en producto nuevo, sin salir de la carga |

## 5. Alcance funcional y exclusiones

| Capacidad | Etapa | Estado |
|---|---|---|
| Documento del proveedor (factura, remito, NC, ND) ligado a compras | E0 = paso 6 de SPEC-PROC-001 | PROPUESTO (D-PROC-05, aprobada) |
| Leer el QR de ARCA para el encabezado | E1 | IMPLEMENTADO en el PR #717 (`arca-qr.ts`, `POST /compras/documentos/qr`) |
| Cargar los renglones a mano con ayuda (emparejamiento, productos nuevos, comparación con el pedido) | E1 | IMPLEMENTADO en el PR #717; crear el producto en el renglón y DOC-V04 en el PR #718 |
| Marcar faltantes, rechazos y cantidades corregidas | E1 | IMPLEMENTADO en el PR #717: «Llegó» por renglón; un rechazo se carga como no llegado |
| Leer los renglones de la foto con IA | E2 | IMPLEMENTADO en el PR de la E2 (rama `claude/compras-carga-documentos-e2-1798435458`): «Leer renglones con IA» en DOC-V03, con «Sugerencias con IA» y cupo; falta medir el modelo con las fotos reales (D-ALTA-03) |
| Aprender cómo escribe cada proveedor (cantidades en bultos, columnas) | E2 | IMPLEMENTADO (D-DOC-07, PR de formato por proveedor); el precio con o sin IVA sigue por documento |
| Combos del proveedor que entran como componentes | E3 | IMPLEMENTADO (D-DOC-11): `ComboProveedor` y `ComboProveedorComponente` (migración `20261228110000_combo_proveedor`, RLS por negocio) guardan una vez el código del combo y sus productos con cantidades (`GET`/`POST /proveedores/:id/combos`, `DELETE /proveedores/:id/combos/:comboId`, auditados `COMBO_PROVEEDOR_GUARDADO`/`_BORRADO`). Un código que ya es de un producto de ese proveedor no puede ser combo (409 `COMBO_CODIGO_DE_PRODUCTO`). Al emparejar, el renglón con ese código llega con `via: COMBO` y sus componentes, y la pantalla lo reemplaza por un renglón por componente (cantidad = combos × cantidad del componente); en un renglón con código sin producto, «Es un combo» lo define. Los componentes no se quedan con el código del combo (BR-DOC-009). **Reparto del precio: decisión del coordinador, no aprobada por el Owner y cambiable antes de mergear:** el precio del combo se reparte según el costo actual de cada componente (costo × cantidad); si algún componente no tiene costo cargado (o es 0), se reparte en partes iguales por unidad. Si el renglón no tiene precio, los componentes quedan sin costo para escribirlo. Un renglón separado muestra «Del combo X» con un botón para borrar el combo (los renglones del documento quedan como están). |
| Documentos de pedido (nota de pedido, presupuesto, pedido en imagen) como orden de compra | E3 | IMPLEMENTADO (D-DOC-14): en «Cargar factura o remito», Documento «Pedido o presupuesto» crea la orden de compra emitida con `POST /compras` y `POST /compras/:id/emitir`, sin stock ni deuda; la factura después se compara eligiendo esa orden (D-DOC-09). Las fotos del pedido no se guardan: `DocumentoProveedorAdjunto` cuelga de un documento del proveedor |
| Pago de varias facturas juntas | Después | D-PROC-06=A (aprobada para después del 1/1) |

**Excluye:** contabilidad (SPEC-ACC-001), retenciones y percepciones (se leen y se guardan, no se calculan), validación del CAE contra el web service de ARCA (D-DOC-15), integración con sistemas de los proveedores y el motor BPMN (por indicación del Owner, los BPMN son conceptuales, `isExecutable="false"`).

## 6. Actores, roles y permisos

| Actor | Rol | Permiso | Qué hace |
|---|---|---|---|
| Dueño | OWNER | `PURCHASES_MANAGE` (EXISTENTE, `purchases.controller.ts`) | Todo |
| Encargado | ADMIN | `PURCHASES_MANAGE` | Todo |
| Gestor de stock | GESTOR_DE_STOCK | `PURCHASES_MANAGE` | Sube la foto, revisa y confirma (es quien recibe la mercadería) |
| Vendedor | VENDEDOR | — | No ve Compras (EXISTENTE, `AppShell.tsx`) |
| Crear productos al confirmar | — | `CATALOG_MANAGE` (EXISTENTE, alta rápida) | Si quien confirma no lo tiene, los renglones nuevos quedan pendientes (D-DOC-10) |
| Proveedor de IA | Sistema externo | — | Lee la imagen, solo con «Sugerencias con IA» activado (D-ALTA-08) |

## 7. Contexto del dominio y DDD

El documento del proveedor es un **agregado de Compras** (D-PROC-05). Su lectura (borrador con renglones leídos y emparejados) es un agregado nuevo, `LecturaDocumento`, que vive hasta que se confirma o se descarta. Al confirmar, Compras usa por contrato a Catálogo (crear producto, identificador del proveedor) y a Inventario (lotes y movimientos, por la recepción existente). La lectura con IA es un servicio de infraestructura compartido con SSD-CAT-ALTA-001.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph Compras
    DOC[Documento del proveedor]
    LEC[Lectura del documento]
    OC[Orden de compra]
    REC[Recepción]
    PP[Catálogo del proveedor]
  end
  subgraph Catálogo
    PROD[Producto]
    ID[Identificador del producto]
  end
  subgraph Inventario
    LOTE[Lote y movimiento]
  end
  IA[(Lectura con IA)]
  ARCA[(QR de ARCA)]
  LEC -->|encabezado| ARCA
  LEC -->|renglones| IA
  LEC -->|confirma| DOC
  LEC -->|crea o completa| OC
  OC --> REC
  REC -->|Customer/Supplier| LOTE
  LEC -->|alta rápida| PROD
  LEC -->|código del proveedor| ID
  REC --> PP
```

## 9. Dependencias con otros dominios

| Dominio | Uso | Estado |
|---|---|---|
| Catálogo | Alta rápida (`POST /catalogo/productos/alta-rapida`, `catalog.controller.ts:212`), identificador del proveedor (`IdentificadorProducto` tipo `PROVEEDOR` con `proveedorId`, `schema.prisma`) | EXISTENTE |
| Inventario | La recepción crea lotes y movimientos (`purchases.service.ts`, `receivePurchase`) | EXISTENTE |
| Costos | `applyEntryCosts` (último costo, promedio, precio a revisar; `catalog/product-cost.ts`) | EXISTENTE |
| IA | Cliente de IA compartido (`apps/api/src/ai/`: `AiService`, `AnthropicProvider`, `AiReadingsService`) | IMPLEMENTADO en la E2: proveedor y modelo por configuración (`AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`), «Sugerencias con IA» por negocio (D-ALTA-08), cupo mensual (D-ALTA-07) y registro `LecturaIA`. El alta rápida (SSD-CAT-ALTA-001) todavía no lo usa |
| Archivos | Almacenamiento de las fotos de producto (`catalog/product-photos.service.ts`) | EXISTENTE, se reutiliza para la foto del documento (D-DOC-12) |
| Auditoría | `recordAudit` (`auditoria/audit-catalog.ts`), tema «Compras y proveedores» | EXISTENTE (PR #712) |

## 10. Glosario

| Término | Definición |
|---|---|
| Documento del proveedor | Papel que emite el proveedor: factura, remito, nota de crédito o de débito. Con su tipo, letra, punto de venta y número |
| Lectura | Borrador de la carga de un documento: encabezado y renglones leídos, cada uno con su producto emparejado o propuesto |
| Renglón | Una línea del documento: código del proveedor, descripción, cantidad, precio, descuento, impuestos e importe |
| Emparejar | Decir a qué producto del negocio corresponde un renglón |
| Faltante | Lo que figura en el documento y no llegó. Hoy se anota «no está» o «S/S» |
| Bulto | La caja del proveedor (x6, x12, x24). Algunos escriben la cantidad como `bultos.unidades` |
| Inventario | Según el Owner: los productos que el negocio puede vender, tengan stock o no. En el código es `Producto` (pantalla «Productos», antes «Mercadería») |
| Catálogo | Según el Owner: lo que ofrecen los proveedores, o lo que se publica en la tienda. En el código son dos cosas: `ProductoProveedor` (catálogo del proveedor) y `Producto.publicado` (la tienda). Ver D-DOC-02 |

## 11. Procesos AS-IS (verificados en código)

1. **Alta de producto:** una pantalla aparte (`_business.panel.mercaderia_.nuevo.tsx`) o la importación de planillas (`catalog/import/`, modelo `ImportacionCatalogo`). No se puede crear un producto desde una compra.
2. **Compra:** formulario con proveedor y renglones (`PurchasesPage.tsx`, `NewPurchase`), que se guarda como borrador y se emite. `CompraItem` guarda la cantidad en unidades base y el costo por la presentación elegida.
3. **Recepción:** por renglón, la cantidad recibida, el lote y el vencimiento (`POST /compras/:id/recepciones`). Crea `Lote` y `MovimientoStock`, suma a `saldo` (D-PROC-04), actualiza costos y el catálogo del proveedor (`recordSupplierCosts`), es idempotente (D-PROC-13) y queda auditada (D-PROC-17).
4. **Factura:** no existe. `Compra.numeroFactura` y `fechaVencimientoPago` están sin uso (SPEC-PROC-001 H-09).
5. **Control:** fuera del sistema, en papel.
6. **Código del proveedor:** `ProductoProveedor.codigoProveedor` y `IdentificadorProducto` (tipo `PROVEEDOR`). Ninguno se carga desde un documento.

## 12. Procesos TO-BE

```mermaid
flowchart TD
  A[Llega la mercadería con su documento] --> B[Foto o QR del documento]
  B --> C{¿Factura con QR de ARCA?}
  C -->|Sí| D[Encabezado del QR: CUIT, tipo, PV, número, fecha, total]
  C -->|No| E[Encabezado a mano o leído de la foto]
  D --> F{¿Ya cargado?}
  E --> F
  F -->|Sí| X[Aviso: documento repetido]
  F -->|No| G[Renglones: IA si está activada, si no a mano]
  G --> H[Emparejar: código del proveedor, EAN, sugerencia]
  H --> I{¿Hay pedido abierto del proveedor?}
  I -->|Sí| J[Comparar pedido, documento y recibido]
  I -->|No| K[El documento hace de pedido]
  J --> L[Marcar faltantes, rechazos y cantidades corregidas]
  K --> L
  L --> M{¿Suma de renglones = total?}
  M -->|No| N[Revisar: aviso con la diferencia]
  N --> L
  M -->|Sí| O[Confirmar]
  O --> P[Productos nuevos fuera de la tienda]
  O --> Q[Compra emitida y recepción: lotes, stock, costos]
  O --> R[Documento con foto, deuda y vencimiento]
```

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Subprocesos |
|---|---|---|
| PR-DOC-01 | Capturar el documento | Foto (una o varias hojas), QR de ARCA, detectar repetido |
| PR-DOC-02 | Leer los renglones | IA o a mano, normalizar números y cantidades, validar contra el total |
| PR-DOC-03 | Emparejar | Código del proveedor, EAN, catálogo base, sugerencia por nombre, producto nuevo |
| PR-DOC-04 | Controlar | Contra el pedido, faltantes, rechazos, precio distinto, renglones sin cargo |
| PR-DOC-05 | Confirmar | Productos nuevos, compra, recepción, documento, deuda, aprendizaje del proveedor |
| PR-DOC-06 | Crédito | Nota de crédito aplicada a una factura o a la cuenta del proveedor |

## 14. Casos de uso y escenarios

| ID | Caso | Escenario de las muestras |
|---|---|---|
| UC-DOC-01 | Factura A con QR, todo llegó | DMG 0002-00088604 |
| UC-DOC-02 | Factura con faltante | Córdobadrinks 0008-00010294: el Malbec no llegó, $546.678 → $513.600 |
| UC-DOC-03 | Remito sin CUIT del proveedor | Distribuidor de Fargo, Remito X 0001-00000850 |
| UC-DOC-04 | Cantidades en bultos.unidades | Junival 0005-00089818, Delinter 0008-00463227 |
| UC-DOC-05 | Documento repetido | Don Bosco 0012-00059393, dos fotos |
| UC-DOC-06 | Documento de dos hojas | Saffadi 0005-00080857 |
| UC-DOC-07 | Producto nuevo | Primer renglón de un proveedor nuevo |
| UC-DOC-08 | Nota de crédito | Impersur 0005-00002506 sobre la 42461 |
| UC-DOC-09 | Factura sin CAE | Impersur 42809 «SIN CAE … Bloqueado» |
| UC-DOC-10 | Renglón con descuento negativo o sin cargo | Córdobadrinks 8069 (−13,33 %), Impersur 39441 (0,01) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-DOC-01 | Como encargado, quiero sacar una foto de la factura y que se carguen los renglones | CA-01-1: con IA activada, la lectura propone todos los renglones. CA-01-2: sin IA, la pantalla ofrece cargarlos a mano con el encabezado ya leído del QR |
| HU-DOC-02 | Como encargado, quiero ver el pedido y la factura lado a lado | CA-02-1: cada renglón muestra pedido, facturado y recibido. CA-02-2: un renglón pedido y no facturado se ve como «no vino en la factura» |
| HU-DOC-03 | Como encargado, quiero marcar lo que no llegó | CA-03-1: «No llegó» deja recibido 0 y baja la deuda. CA-03-2: el total recibido se recalcula en pantalla |
| HU-DOC-04 | Como dueño, quiero que un producto nuevo se cree desde la factura | CA-04-1: queda activo, sin publicar, con el código del proveedor y el costo. CA-04-2: aparece en «Productos nuevos para revisar» |
| HU-DOC-05 | Como dueño, quiero que no se cargue dos veces la misma factura | CA-05-1: misma combinación de proveedor, tipo, PV y número → «Ya la cargaste el <fecha>» con el enlace |
| HU-DOC-06 | Como encargado, quiero que la segunda factura del proveedor se empareje sola | CA-06-1: un código del proveedor confirmado antes empareja sin preguntar |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-DOC-001 | El proveedor es quien **emite** el documento. El CUIT del receptor (el negocio) nunca se toma como el del proveedor | PROPUESTO |
| BR-DOC-002 | Un documento es único por proveedor + tipo + letra + punto de venta + número (BR-PROC-028) | PROPUESTO |
| BR-DOC-003 | Un código del proveedor solo empareja dentro de ese proveedor (13327 es un producto en Don Bosco y otro en Impersur) | EXISTENTE en el modelo (`IdentificadorProducto.proveedorId`) |
| BR-DOC-004 | Por nombre solo se sugiere; nunca se empareja ni se cambia un costo sin confirmar (BR-PROC-040) | EXISTENTE como regla en SPEC-PROC-001 |
| BR-DOC-005 | La suma de los renglones más impuestos y percepciones tiene que dar el total del pie, con una tolerancia de $1. Si no da, no se confirma sin revisar | PROPUESTO |
| BR-DOC-006 | Al stock entra solo lo recibido; lo marcado «no llegó» queda como faltante | PROPUESTO |
| BR-DOC-007 | El costo que se guarda depende de la condición frente al IVA del negocio (D-DOC-03) | APROBADA |
| BR-DOC-008 | Un producto creado desde un documento queda sin publicar en la tienda | PROPUESTO (D-DOC-10) |
| BR-DOC-009 | Al confirmar, cada renglón emparejado guarda el código del proveedor para la próxima vez | PROPUESTO |
| BR-DOC-010 | Una factura con «SIN CAE» o con un error de autorización impreso se marca como no autorizada y se avisa | PROPUESTO |
| BR-DOC-011 | Las fotos se mandan a la IA solo si el negocio activó «Sugerencias con IA» (D-ALTA-08) | APROBADA en SSD-CAT-ALTA-001 |

## 17. Validaciones y excepciones

| Código | Cuándo | Mensaje |
|---|---|---|
| `DOC_REPETIDO` | BR-DOC-002 | «Ya cargaste esta factura el <fecha>.» |
| `DOC_TOTAL_NO_CIERRA` | BR-DOC-005 | «Los renglones suman $X y la factura dice $Y. Revisá los marcados.» |
| `DOC_CUIT_ES_DEL_NEGOCIO` | BR-DOC-001 | «Ese CUIT es el tuyo. Elegí el proveedor.» |
| `DOC_SIN_AUTORIZACION` | BR-DOC-010 | «La factura no tiene CAE. Pedile al proveedor una autorizada.» |
| `DOC_IA_DESACTIVADA` | BR-DOC-011 | «Activá Sugerencias con IA para leer la foto, o cargá los renglones a mano.» |
| `DOC_LECTURA_ILEGIBLE` | IA sin confianza | «No se lee bien. Sacá otra foto con más luz y el papel derecho.» |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class LecturaDocumento {
    id
    proveedorId?
    estado: CAPTURADA|LEIDA|REVISADA|CONFIRMADA|DESCARTADA
    origen: QR|IA|MANUAL
    encabezado
    totalLeido
    compraId?
  }
  class RenglonLectura {
    orden
    codigoProveedor
    descripcion
    cantidadTexto
    cantidadUnidades
    precioUnitario
    importe
    productoId?
    accion: EMPAREJAR|CREAR|IGNORAR
    recibido
    faltante
  }
  class DocumentoProveedor {
    tipo
    letra
    puntoVenta
    numero
    fecha
    vencimiento
    importe
    cae?
    adjuntos
  }
  class FormatoProveedor {
    proveedorId
    cantidad: UNIDADES|BULTOS_PUNTO_UNIDADES|COLUMNA_UNIDAD
    precioIncluyeIva
  }
  LecturaDocumento "1" --> "*" RenglonLectura
  LecturaDocumento --> DocumentoProveedor : al confirmar
  LecturaDocumento --> Compra : crea o completa
  FormatoProveedor --> Proveedor
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Campos | Origen | Estado |
|---|---|---|---|
| `DocumentoProveedor`, `DocumentoProveedorCompra` | Los de SPEC-PROC-001 §19 más `cae`, `caeVencimiento`, `autorizado` (BR-DOC-010) | D-PROC-05 | PROPUESTO (paso 6) |
| `DocumentoProveedorAdjunto` | id, businessId, documentoId, orden (hoja), storageKey, mimeType, sizeBytes, hash | D-DOC-12 | PROPUESTO |
| `LecturaDocumento` | id, businessId, usuarioId, proveedorId?, estado, origen, encabezado Json, renglones Json, totalLeido Decimal, compraId?, documentoId?, imagenHash, createdAt, confirmadaAt | Este SSD | PROPUESTO (mismo patrón que `ImportacionCatalogo`: filas en Json y punto de reanudación) |
| `FormatoProveedor` | proveedorId (único por negocio), cantidad (`UNIDADES`, `BULTOS_PUNTO_UNIDADES`, `COLUMNA_UNIDAD`), origen (`APRENDIDO`, `MANUAL`), ejemplos Json (hasta 5) | D-DOC-07 | IMPLEMENTADO (migración `20261228100000_formato_proveedor`, RLS `negocio`). `precioIncluyeIva` no se guardó: «Precios sin IVA» se marca por documento (D-DOC-03) |
| `IdentificadorProducto` | Se reutiliza con tipo `PROVEEDOR` y `proveedorId` | SSD-INV-QR-001 | EXISTENTE |
| `ProductoProveedor` | Se reutiliza (código, caja, costo, fecha de lista) | OR-B4-052 | EXISTENTE |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Proveedor ||--o{ DocumentoProveedor : emite
  DocumentoProveedor ||--o{ DocumentoProveedorAdjunto : fotos
  DocumentoProveedor ||--o{ DocumentoProveedorCompra : cubre
  Compra ||--o{ DocumentoProveedorCompra : "es cubierta"
  LecturaDocumento }o--|| Proveedor : "de"
  LecturaDocumento |o--o| DocumentoProveedor : "confirma"
  LecturaDocumento |o--o| Compra : "crea o completa"
  Proveedor ||--o| FormatoProveedor : "escribe así"
  Producto ||--o{ IdentificadorProducto : "códigos"
```

Diccionario (lo nuevo): `LecturaDocumento.estado` CAPTURADA (hay foto), LEIDA (hay renglones), REVISADA (todos emparejados y el total cierra), CONFIRMADA, DESCARTADA. `RenglonLectura.cantidadTexto` se guarda tal como se leyó (`0.003`) y `cantidadUnidades` es la interpretación (3). Así se puede auditar la lectura.

## 21. Estados y transiciones

```mermaid
stateDiagram-v2
  [*] --> CAPTURADA: foto o QR
  CAPTURADA --> LEIDA: IA o carga a mano
  LEIDA --> REVISADA: emparejado y total cierra
  REVISADA --> LEIDA: cambia un renglón
  REVISADA --> CONFIRMADA: confirmar
  CAPTURADA --> DESCARTADA
  LEIDA --> DESCARTADA
  REVISADA --> DESCARTADA
  CONFIRMADA --> [*]
  DESCARTADA --> [*]
```

## 22. Arquitectura C4

- **Contexto:** el panel (Remix) habla con la API (NestJS), y la API con Postgres, el almacenamiento de archivos y, si está activada, la IA.
- **Contenedores:** sin contenedores nuevos.
- **Componentes nuevos en `apps/api/src/purchases/`:** `SupplierDocumentsService` (D-PROC-05), `DocumentReadingService` (lecturas, normalización y emparejamiento) y `ArcaQr` (decodificar el QR, función pura). La IA va detrás de una interfaz compartida con el alta rápida (`ProductVision`, propuesto en SSD-CAT-ALTA-001), para no duplicarla.

## 23. Arquitectura backend

- La confirmación es **una transacción**: crea los productos (por el mismo camino que el alta rápida), crea o actualiza la compra, la emite si hace falta, llama a la recepción existente con los renglones recibidos y su `idempotencyKey`, crea el documento con sus compras y deja la lectura en CONFIRMADA. Así no se duplica la lógica de stock ni de costos.
- **Normalización pura y con pruebas:** números en los tres formatos observados, cantidades `bultos.unidades` y columna «unidad», descuentos negativos y renglones sin cargo.
- **Concurrencia:** bloqueo de la lectura (`FOR UPDATE`) al confirmar; idempotencia por `lecturaId`.

## 24. APIs, DTOs y contratos

| Método | Ruta | Permiso | Entrada | Salida | Estado |
|---|---|---|---|---|---|
| POST | `/compras/lecturas` | `PURCHASES_MANAGE` | `multipart` fotos (1..4) y/o `qr` texto | lectura | PROPUESTO |
| POST | `/compras/lecturas/:id/leer` | `PURCHASES_MANAGE` | — | lectura con renglones (IA) | PROPUESTO (E2) |
| PATCH | `/compras/lecturas/:id` | `PURCHASES_MANAGE` | encabezado y renglones editados | lectura | PROPUESTO |
| POST | `/compras/lecturas/:id/confirmar` | `PURCHASES_MANAGE` | `{ compraId?, idempotencyKey }` | `{ documento, compra, recepcion, productosNuevos }` | PROPUESTO |
| POST | `/compras/lecturas/:id/descartar` | `PURCHASES_MANAGE` | `{ motivo }` | lectura | PROPUESTO |
| GET | `/proveedores/:id/documentos` | `PURCHASES_VIEW` | — | documentos | PROPUESTO (D-PROC-05) |

## 25. Eventos de dominio e integración

`PurchasesDocumentCaptured`, `PurchasesDocumentRead` (origen, renglones, confianza, segundos), `PurchasesDocumentLineMatched` (por código, EAN, sugerencia o nuevo), `PurchasesDocumentShortageRecorded`, `PurchasesDocumentConfirmed`, `PurchasesDocumentDiscarded` y `CatalogProductCreatedFromDocument`. Hasta que exista el outbox (D-PROC-16=C), se reconstruyen desde las tablas.

## 26. Arquitectura frontend

Rutas hermanas del módulo Compras (marco `panel-layout` §6), con loader y action en `app/services/purchases.server.ts`, como quedó en el PR #712. La foto se toma con `<input type="file" accept="image/*" capture="environment" multiple>`. El QR se lee con el lector universal existente (SSD-INV-QR-001).

## 27. Especificación de vistas y navegación

Pestañas del módulo Compras propuestas: Compras · **Documentos** · Proveedores · Sugerencia · A pagar (las existentes vienen del PR #712; «Documentos» unifica V11 de SPEC-PROC-001 con este SSD).

```mermaid
flowchart LR
  V01[DOC-V01 Documentos] -->|Cargar documento| V02[DOC-V02 Capturar]
  V02 --> V03[DOC-V03 Revisar lectura]
  V03 -->|Productos nuevos| V04[DOC-V04 Nuevos para revisar]
  V03 -->|Confirmar| V05[DOC-V05 Detalle del documento]
  V05 --> OC[Compra]
  V01 --> V05
  V05 -->|Proveedor| V06[DOC-V06 Cómo escribe el proveedor]
```

### DOC-V01 — Documentos

| Atributo | Especificación |
|---|---|
| Objetivo | Ver lo cargado y lo pendiente de revisar |
| Actor | `PURCHASES_VIEW`; cargar, `PURCHASES_MANAGE` |
| Layout (marco v1.1) | Encabezado del módulo con «Cargar documento» como acción primaria; KPIs: Para revisar, Cargados este mes, Con faltante, Sin autorizar; listado 7 col (proveedor, tipo y número, fecha, total, estado) + detalle 5 col |
| Estados | Vacío: «Todavía no cargaste documentos. Sacale una foto a la próxima factura.» |
| Criterios | CA-V01-1: una lectura sin confirmar aparece en «Para revisar» |

### DOC-V02 — Capturar

| Atributo | Especificación |
|---|---|
| Objetivo | Subir la foto (una o varias hojas) o escanear el QR |
| Layout | Botón grande «Sacar foto», «Escanear QR», «Agregar otra hoja»; miniaturas |
| Validaciones | Hasta 4 hojas, JPG o PNG, hasta 10 MB cada una |
| Estados | Leyendo (con progreso), repetido (`DOC_REPETIDO` con enlace), ilegible |
| Flujo | Foto → `POST /compras/lecturas` → QR si se ve → ¿repetido? → (IA activada) `POST …/leer` → V03 |
| Implementado (2026-12-28) | El QR de ARCA también se busca dentro de las fotos elegidas (la cámara del teléfono hace foco mejor que el video en vivo), y el escáner pide 1920×1080 y foco continuo donde existe. «Leer la factura con IA» funciona sin elegir el proveedor: `POST /compras/documentos/leer` lee también el encabezado (tipo, letra, punto de venta y número, fecha, vencimiento, CUIT del emisor y del receptor, CAE), busca el proveedor por el CUIT del emisor dentro del negocio (si la IA tomó el CUIT del propio negocio, usa el otro), sugiere hasta 3 por nombre cuando no hay CUIT, y avisa si el documento ya se cargó. El encabezado leído solo completa lo que está en blanco. Un CUIT con dígito verificador mal leído no busca nada. |
| Implementado (2026-12-28), propuesta sin aprobar | Factura A de Delinter: los renglones sumaban $245.623,71 contra $273.821,02 porque los impuestos internos no entraban. Ahora el documento guarda `impuestosInternos`, `percepciones` y `caeVencimiento` (migración `20261228120000_documento_impuestos`). Los impuestos internos son costo con cualquier regla de IVA y se suman fuera del IVA (`lineCost`); si la factura los imprime solo en el pie, la pantalla los reparte entre los renglones según su importe neto (propuesta). Las percepciones no son costo: suman a la deuda y explican la diferencia con su motivo («Percepciones por $X»). La IA lee impuestos internos (pie y renglón), percepciones y vencimiento del CAE; la fecha impresa reemplaza la del día mientras el número esté en blanco o sea el leído. Desde «Crear producto» se puede crear una categoría o subcategoría nueva (OR-B4-028, mismo permiso que el catálogo). |
| Implementado (2026-12-29), decisión del Owner | Plan v2, etapa A. **Bonificación por renglón**: la IA lee el porcentaje impreso («Bonif.», «Dto.») aparte del precio de lista, y el costo de la línea es el precio después de la bonificación (`netPrice`). **Documento a nombre de un tercero**: no se bloquea nada (Owner, 2026-12-29: «no bloquees nada, que pase todo, luego se categoriza»; «si el CUIT es de un 3ro, consultar si agrega esa factura al inventario, pero con una observación»). La lectura y el QR dicen si el receptor es el negocio, otro CUIT o no hay con qué comparar (`receiverStatus`: NEGOCIO, OTRO, SIN_DATO); con otro CUIT la pantalla pide marcar «Agregarla al inventario igual», y la carga guarda «A nombre de otro CUIT (X)» en las notas del documento, aparte del motivo de diferencia de importe. Sin CUIT del receptor («Consumidor Final», DNI) no se avisa nada. Sin decidir: qué categorías usa la clasificación posterior. |
| Implementado (2026-12-29), decisión del Owner | Plan v2, etapa B. **Proveedor nuevo desde la factura**: si el QR o la lectura traen un CUIT de emisor que no es proveedor, el panel ofrece «Crear proveedor» (`POST /compras/documentos/proveedor`). El padrón de ARCA (`ws_sr_constancia_inscripcion`, manual v3.5) da el nombre, el domicilio fiscal y la condición de IVA (impuesto 30 = RI; `datosMonotributo` = Monotributo); sin respuesta de ARCA se usa el nombre leído. Lo que diga ARCA (inactivo, desconocido) es un aviso, nunca un bloqueo (Owner, 2026-12-29). Un CUIT ya cargado devuelve el proveedor existente; el CUIT del propio negocio se rechaza (BR-DOC-001). |
| Implementado (2026-12-29), decisión del Owner | Plan v2, etapa C. **Productos que faltan, de una vez**: el botón «Crear los N productos que faltan» crea todos los renglones sin producto en una categoría (o una nueva), con el nombre del renglón, sin publicar y en «Nuevos para revisar» para completar código, foto y precio después. Uno que falla se informa y los demás se crean. **Precio de venta opcional**: sin precio escrito, el costo con IVA más 30 % (Owner, 2026-12-29: «sí, un 30% (editable)»); el margen se cambia en la misma pantalla y en el alta de a uno el campo vacío usa ese precio (`suggestedPrice`). Los renglones sin costo quedan para después. |
| Implementado (2026-12-29), propuesta del plan v2 aprobada por el Owner (orden de etapas) | Plan v2, etapa D. **Orden de búsqueda de un renglón**: código del proveedor, código de barras, descripción aprendida de ese proveedor y, último, hasta 3 sugerencias por nombre, que nunca emparejan solas (BR-DOC-003/004); la pantalla muestra «Por su código», «Por código de barras» o «Por su descripción». **Descripción aprendida**: al confirmar, cada renglón guarda la descripción impresa para ese proveedor (`ProductoProveedor.descripcionProveedor`, sin acentos y en mayúsculas); un documento sin códigos (remito X a mano) empareja solo la vez siguiente. Ningún otro producto del proveedor conserva la misma descripción. Las partes de un combo no la aprenden. **Mismo código, otro producto**: si un código aprendido llega con una descripción que no comparte ninguna palabra con la aprendida (medidas aparte), el renglón avisa «El código X era «…». Revisá que sea el mismo producto.» antes de confirmar; no bloquea. **Caja del proveedor**: un renglón leído en caja («x12», «0.012») cuyo producto ya tiene esa presentación deja esa caja como la del proveedor (`ProductoProveedor.presentacionId`), y sus documentos siguientes cuentan las unidades solos (D-DOC-07). Una caja elegida a mano (F2b) no se pisa. Si el producto no tiene esa presentación, no se crea desde Compras: se carga en Mercadería (dominio de Catálogo). |
| Implementado (2026-12-29), propuesta del plan v2 aprobada por el Owner (orden de etapas); Q-ACC-10 de SPEC-ACC-001 sigue sin respuesta formal | Plan v2, etapa E. **Pie fiscal del documento** para el libro de compras (SPEC-ACC-001 §37.3): neto e IVA por alícuota (`DocumentoProveedorIva`, una fila por alícuota; una alícuota cargada dos veces se suma), no gravado y exento (`DocumentoProveedor.netoNoGravado`, `exento`) y percepciones por tipo IVA, IIBB (con jurisdicción), Ganancias u Otra (`DocumentoProveedorPercepcion`). La IA los lee del pie; la pantalla los muestra en «Pie fiscal para el libro de compras (opcional)» para corregirlos. Nada de esto es obligatorio ni frena la carga (Owner, 2026-12-29: «no bloquees nada»): si las percepciones por tipo no suman el total, la pantalla lo avisa y el documento se guarda con las dos cosas y la nota «Las percepciones por tipo suman $X y el total dice $Y: revisarlas»; si solo viene el detalle, el total es su suma. Sin hacer: el CSV del libro de compras (paso 1 de §37.3) y mostrar el pie en el detalle del documento. |
| Implementado (2026-12-29), propuesta del plan v2 aprobada por el Owner (orden de etapas); falta que el Owner asocie el certificado de la plataforma al servicio `wscdc` en el Administrador de Relaciones de ARCA | Plan v2, etapa F. **Constatación con ARCA (WSCDC, método `ComprobanteConstatar`, manual del desarrollador v0.4 del 01-12-2025)**: después de confirmar la carga, sin hacer esperar a la persona, se manda a ARCA el encabezado (CUIT del proveedor, punto de venta, tipo, número, fecha, total y CAE; modo CAE) con el certificado de la plataforma (WSAA, servicio `wscdc`). La respuesta queda en el documento (`DocumentoProveedor.arcaConstatacion`, `arcaConstatadaEn`, `arcaDetalle`): «Verificada en ARCA» (resultado A, con sus observaciones si las hay), «Rechazada en ARCA» (resultado R, con las observaciones o errores de ARCA) o «Sin consultar en ARCA» con el motivo (ARCA no respondió, falta el CAE o el CUIT del proveedor, o ARCA no autorizó el servicio: errores 600 a 602 o WSAA `notAuthorized`). Nada de esto frena ni deshace la carga (Owner, 2026-12-29: «no bloquees nada»): stock, deuda y costos quedan igual. No se consultan remitos, letra X ni comprobantes sin autorización. «Consultar» en Últimos documentos repite la consulta (`POST /proveedores/:id/documentos/:documentoId/arca`, PURCHASES_MANAGE, solo documentos del negocio). Límites: las facturas de crédito MiPyME (tipos 201 y siguientes) y el modo CAEA se consultan como factura común con CAE. |
| Implementado (2026-12-29), propuesta del plan v2 aprobada por el Owner (orden de etapas) | Plan v2, etapa G. **Bandeja «Por revisar»**: las fotos se suben (`POST /compras/bandeja`), se guardan enseguida en la misma carpeta que los adjuntos y la respuesta no espera a la IA; la lectura y el emparejamiento corren en segundo plano (`BandejaDocumento`: LEYENDO, POR_REVISAR, FALLO, EN_ESPERA, CARGADO, DESCARTADO). Si la lectura falla (IA apagada, cupo, proveedor caído, foto ilegible) el documento queda «No se pudo leer» con el motivo y la foto, y se puede «Leer de nuevo»; una lectura que quedó «Leyendo» más de 10 minutos (la API se reinició) se muestra como fallida. **Revisión por excepción**: cada documento muestra solo lo que no cierra (proveedor desconocido o de baja, nota de crédito o débito, otro CUIT, documento repetido, renglones sin producto o con cantidad dudosa, costo más de 15 % distinto del actual según la regla de costo del negocio, suma de renglones que no da el total con tolerancia de $1 o 0,5 %); sin excepciones queda «Lista para confirmar». La constatación con ARCA (etapa F) corre después de cargar, así que su rechazo no está entre estas excepciones. «Revisar y cargar» abre la lectura en la carga, y al confirmar el documento sale de la bandeja con sus fotos como adjuntos (`bandejaId`), una sola vez. **En espera**: con un motivo obligatorio, sin stock ni deuda, hasta que alguien decida (lo acordado para la factura de un tercero que no se agrega). «Descartar» la saca de la bandeja sin borrar las fotos. El 15 % es la suba sugerida en el plan v2; el Owner no la confirmó. |
| Implementado (2026-12-29), propuesta del plan v2 aprobada por el Owner (orden de etapas) | Plan v2, etapa H (parte 1). **Recepción escaneando**: en la carga, «Escanear lo que llegó» pone «Llegó» en cero en cada renglón con producto y suma cada código escaneado con la cámara o escrito (`POST /compras/documentos/escanear`, mismo buscador de códigos del conteo: código de barras de la unidad o de la caja, QR de Wapsell, código interno o del proveedor, solo dentro del negocio). La caja suma su factor (pack x6 suma 6). Un producto que no está en el documento avisa «apartalo y avisale al proveedor» y no suma; una caja de más avisa y no suma. Lo que no se escanea se carga como que no llegó (D-DOC-08: el faltante baja la deuda). **Fecha de recepción**: el día que llegó la mercadería queda aparte de la fecha del documento (`fechaRecepcion` en la carga y en la recepción de una orden; vacío es hoy; un día anterior se guarda al mediodía de Argentina; no se acepta un día por venir ni de hace más de un año). La IA lee la nota escrita a mano («Recibido 14/11») y su fecha solo si tiene día y mes, con el año de la factura; una nota sin fecha («el viernes») solo se muestra junto al campo «Llegó el». El conteo diario sugerido va en la parte 2. |
| Implementado (2026-12-29), propuesta del plan v2 aprobada por el Owner (orden de etapas) | Plan v2, etapa H (parte 2). **Conteo diario sugerido**: «Para contar hoy» arriba de la planilla de Conteo físico, con 5 productos activos por día (`GET /inventario/conteo/sugerido`, INVENTORY_ADJUST): primero lo que entró por una compra después de su último conteo (lo más nuevo primero, compras de los últimos 90 días), después lo que tuvo diferencia en un conteo de los últimos 60 días y se contó hace 7 días o más, y por último lo nunca contado o contado hace más tiempo, con stock. Lo contado hoy no aparece. Cada conteo guarda `Producto.contadoEn` para todo lo contado, con o sin diferencia (también al aprobar una sesión de inventario). Cada producto de la tarjeta abre la planilla filtrada por su código. Los plazos (5, 7, 60 y 90 días) son propuesta, sin confirmar por el Owner. |
| Implementado (2026-12-29), etapa del plan v2 encargada por el coordinador a partir del pedido del Owner de sumar otros proveedores | Plan v2, etapa I (parte 1). **Estado de cada proveedor**: cada carga leída con IA guarda cuántos renglones corrigió la persona (`DocumentoProveedor.correccionesLectura`; null si no se leyó con IA). Cuenta como corrección una cantidad o un costo cambiado (también completar una cantidad dudosa), un producto emparejado que se cambió por otro, o un renglón agregado a mano. Elegir un producto que la IA no pudo emparejar no cuenta, porque es aprender un código. La ficha del proveedor (`GET /proveedores/:id/estado`) muestra los documentos cargados, cuántos leídos con IA entraron sin corregir y lo aprendido (códigos, descripciones, combos y formato de cantidades). Pasa a «Ya entra solo» con 3 cargas seguidas leídas con IA y sin correcciones; si no, queda «Aprendiendo». Las 3 cargas son propuesta, sin confirmar por el Owner. |

### DOC-V03 — Revisar lectura (pantalla central)

| Atributo | Especificación |
|---|---|
| Objetivo | Dejar cada renglón emparejado, controlado y con el total cerrando |
| Layout | Arriba: proveedor, tipo, número, fecha, total leído vs. suma (verde si cierra). Izquierda 7 col: renglones (código, descripción, cantidad leída → interpretada, precio, importe, producto emparejado, recibido). Derecha 5 col: la foto con zoom, con el renglón resaltado |
| Acciones por renglón | Cambiar producto · Crear producto · No llegó · Llegó otra cantidad · Ignorar (sin cargo o descuento) |
| Con pedido | Columnas Pedido · Facturado · Recibido, y renglones pedidos que no vinieron |
| Validaciones | No confirma con `DOC_TOTAL_NO_CIERRA` sin una marca de revisión, ni con renglones sin acción |
| Confirmación | «Vas a sumar N productos al stock, crear M productos nuevos y dejar una deuda de $X con <proveedor>, que vence el <fecha>.» |
| Accesibilidad | El estado de cada renglón también en texto, no solo en color |
| Criterios | CA-V03-1: Córdobadrinks 10294 con el Malbec marcado «No llegó» deja $513.600 de deuda y no suma el Malbec al stock. CA-V03-2: Junival `0.003` se muestra «3 unidades» y `1.000` «1 bulto = 24 unidades» |

### DOC-V04 — Productos nuevos para revisar

Lista de los productos creados desde documentos (sin publicar), con foto, precio sugerido y «Publicar». Reutiliza la ficha del alta rápida (SSD-CAT-ALTA-001).

### DOC-V05 — Detalle del documento

Encabezado, hojas (fotos), renglones con lo recibido, faltantes, compra y pagos asociados, y la auditoría.

### DOC-V06 — Cómo escribe el proveedor

Muestra y deja corregir lo aprendido: cómo viene la cantidad, si el precio incluye IVA y los códigos ya emparejados. Opcional para la etapa 2.

**Implementado (D-DOC-07)**: en «Cargar factura o remito», al elegir el proveedor aparece «Cómo escribe las cantidades» (todavía no sé / en unidades / bultos.unidades / bultos y unidades en dos columnas). Se aprende en la primera carga confirmada cuyos renglones lo distinguen (`learnFormat`: el único formato que explica todas las cantidades confirmadas; una carga con solo `20` no enseña nada); elegido a mano queda `MANUAL` y una carga posterior no lo reemplaza; «todavía no sé» lo borra para aprenderlo de nuevo. Cada cambio se audita (`PROVEEDOR_FORMATO`). Las unidades del bulto salen de la presentación del vínculo producto-proveedor (F2b) o, si no hay, de la descripción («X12»; nunca «X 85G»). En cada renglón leído se ve «Leído: 1.000 · 1 bulto = 24 unidades» (CA-V03-2). API: `GET` y `PUT /proveedores/:id/formato`; la lectura devuelve por renglón `cantidades` en los tres formatos, `porBulto` y `cantidadIA`. Si el importe del renglón solo cierra con el precio dividido por el bulto (Delinter: 6 unidades de «X12» a $38.164,04 la caja dan $19.082,02), ese precio dividido es el costo por unidad (`unitCostOf`, tolerancia el mayor entre $1 y 1 %) y el renglón lo avisa. Falta: mostrar los códigos ya emparejados y una vista propia del proveedor.

## 28. Integración con Process Intelligence & Data Mining

Con los eventos del §25 se mide: tiempo de la foto a confirmada, porcentaje de renglones emparejados solos por proveedor, faltantes por proveedor (frecuencia e importe), cambios de costo entre facturas (el sifón de Impersur subió 6 % en 26 días) y documentos sin autorización. No se crean reportes sueltos: se publican al modelo de SPEC-PI-001.

## 29. Seguridad y aislamiento multi-tenant

Todo con `forCompany` y claves compuestas `[businessId, id]`. Las fotos tienen datos fiscales de terceros: se guardan privadas y se sirven con autorización, como las fotos de producto. A la IA va solo la imagen, tal cual: lo impreso en ella (razón social y CUIT del negocio, por ejemplo) también llega, y el panel lo avisa al activar «Sugerencias con IA». Wapsell no agrega otros datos del negocio a la consulta (D-ALTA-08), salvo lo aprendido del proveedor elegido antes de leer (plan v2, etapa I, aprobado por el Owner el 2026-12-29): su formato de cantidades con hasta 3 ejemplos, hasta 40 códigos ya emparejados con la descripción que imprime y hasta 15 combos. Son datos que ese proveedor imprime en sus propios comprobantes; nunca precios, costos ni nombres de productos del negocio. El panel lo avisa al activar «Sugerencias con IA». La comparación de modelos (D-ALTA-03) se corre en el servidor con `dist/src/ai/eval/compare-document-models.js`, que primero estima el costo.

## 30. Integridad transaccional y concurrencia

La confirmación es atómica (§23). Si se corta, la lectura sigue en REVISADA y se puede volver a confirmar con la misma clave sin duplicar.

## 31. Auditoría y trazabilidad

`DOCUMENTO_CARGADO`, `DOCUMENTO_CONFIRMADO` (con renglones, faltantes y productos nuevos), `DOCUMENTO_DESCARTADO` (con motivo), además de lo que ya auditan la compra y la recepción (PR #712).

## 32. Observabilidad y métricas

Duración y costo de cada lectura con IA, tasa de ilegibles y tasa de totales que no cierran, por proveedor. Las alertas se configuran sobre la tasa de error de la IA.

## 33. Requisitos no funcionales

Lectura con IA en menos de 20 s por hoja. Pantalla de revisión usable en el celular. Fotos de hasta 10 MB. Cupo de IA por negocio igual que el alta rápida (D-ALTA-07).

## 34. Testing y estrategia QA

- **Set de prueba:** las muestras del catálogo de formatos, con lo que debería leerse escrito a mano (renglones esperados), guardado **fuera del repositorio** por los datos fiscales. En el repositorio va una versión anonimizada.
- **Unitarias:** normalización de números y cantidades con los casos reales (`3.000`, `0.003`, `817,09`, `$4,556.198`, `-13.33%`, `0,01`).
- **Integración:** confirmar crea productos, compra, recepción y documento en una transacción; repetido; total que no cierra; idempotencia.
- **IA:** precisión por campo sobre el set de prueba, que es también el que elige el modelo (D-ALTA-03).

## 35. Criterios UAT

1. Cargar con una foto la próxima factura de un proveedor de las muestras, de punta a punta, en menos de 3 minutos.
2. Marcar un faltante y ver la deuda correcta.
3. Intentar cargar la misma factura dos veces.
4. Ver un producto nuevo creado desde la factura, fuera de la tienda.

## 36. Migración y compatibilidad

Tablas nuevas, sin cambiar las existentes. Las compras viejas siguen igual. `Compra.numeroFactura` queda DEPRECADO cuando exista el documento (SPEC-PROC-001).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-DOC-01 | La IA lee mal una cantidad en bultos y entra 1000 en vez de 1 | Cantidad leída e interpretada lado a lado, total que tiene que cerrar, formato aprendido por proveedor |
| R-DOC-02 | Emparejar por nombre al producto equivocado cambia su costo | BR-DOC-004: por nombre nunca sin confirmar |
| R-DOC-03 | Fotos con datos fiscales en el repositorio | El set de prueba va anonimizado; las fotos quedan en la carpeta del proyecto |
| R-DOC-04 | Costo de la IA | Cupo por negocio (D-ALTA-07) y sin IA para el encabezado |
| R-DOC-05 | Facturas a nombre de otra persona o «Consumidor Final» | El receptor no se usa para validar (BR-DOC-001); se pregunta si hay duda |

### 37.2 Decisiones (APROBADAS 2026-12-28, todas con la opción sugerida; registro de decisiones §18)

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-DOC-01 | ¿Renombrar el archivo al aprobar? | Al aprobar, como D-PROC-01 | Ahora | Nunca | **A** |
| D-DOC-02 | ¿Cómo se llaman las cosas? | Inventario = tus productos (con o sin stock), Catálogo del proveedor = lo que ofrece cada uno, Tienda = lo publicado; cambiar los textos del panel en consecuencia | Dejar «Productos» y «Catálogo base» como hoy | Llamar «Catálogo» a todo | **A** (son tus definiciones del 2026-12-28) |
| D-DOC-03 | ¿Qué costo se guarda? | Según tu condición de IVA: monotributo o exento → con IVA e impuestos internos; responsable inscripto → neto más impuestos internos | Siempre con IVA | Siempre neto | **A** (hoy, monotributo: con IVA, lo que te cuesta de verdad) |
| D-DOC-04 | ¿Un remito X genera deuda? | Sí, al recibir (D-PROC-04); si después llega la factura, ajusta | No, solo stock; la deuda la fija la factura | Preguntar en cada remito | **A** |
| D-DOC-05 | ¿Cómo se leen los renglones? | QR sin IA para el encabezado; IA para los renglones solo con «Sugerencias con IA» activado | Todo con IA | Sin IA: a mano con ayuda | **A** |
| D-DOC-06 | ¿Cómo se empareja? | Código del proveedor → EAN → catálogo base → sugerencia por nombre que confirmás; lo confirmado se recuerda | Solo código y EAN | Todo a mano | **A** |
| D-DOC-07 | ¿Cómo se interpretan las cantidades? | Se aprende por proveedor en la primera carga confirmada (unidades, bultos.unidades o columna unidad) y se puede corregir en DOC-V06 | Preguntar siempre | Que decida la IA cada vez | **A** |
| D-DOC-08 | ¿Qué pasa con un faltante? | No entra al stock, baja la deuda y queda registrado en la recepción; con pedido, la orden queda pendiente o se cierra con faltante (D-PROC-09) | Solo una nota | Bloquear la carga hasta la nota de crédito | **A** |
| D-DOC-09 | ¿Sin pedido previo? | La carga crea la compra ya emitida y la recibe en el mismo paso | Crea un borrador para revisar después | Solo stock, sin compra | **A** (es el ciclo igual que pediste) |
| D-DOC-10 | ¿Producto nuevo desde un documento? | Se crea activo y sin publicar, con código del proveedor y costo, y va a «Nuevos para revisar» | Se crea publicado | No se crea: queda pendiente para darlo de alta | **A** |
| D-DOC-11 | ¿Combos del proveedor? | Se mapean una vez a sus componentes y al stock entran los componentes | Entran como un producto «combo» | Se ignoran | **A** |
| D-DOC-12 | ¿Se guarda la foto? | Sí, como adjunto del documento, privada | Solo los datos | Solo hasta confirmar | **A** |
| D-DOC-13 | ¿Documento repetido? | Se bloquea por proveedor + tipo + PV + número, y la misma foto avisa | Solo aviso | Nada | **A** |
| D-DOC-14 | ¿Documentos de pedido (nota de pedido, presupuesto, pedido en imagen)? | Etapa 3: se cargan como orden de compra emitida, para compararla después con la factura | Ya en la etapa 1 | Nunca | **A** |
| D-DOC-15 | ¿Validar el CAE contra ARCA? | No por ahora: se marca «sin autorización» lo que lo dice impreso o no trae QR | Sí, con el web service de ARCA | Nunca | **A** |
| D-DOC-16 | ¿Números a mano por producto (6500, 5900)? | Preguntarte qué son antes de leerlos | Tomarlos como precio de venta | Ignorarlos | **A** |
| D-DOC-17 | ¿Cómo cambia la deuda de una orden al cargar factura o nota de crédito? | La factura fija la deuda (con motivo si difiere de lo recibido) y reemplaza al remito; la NC baja la deuda salvo lo que ya bajó una devolución | La deuda es lo recibido; la factura solo se guarda | Como A, pero la NC queda como saldo a favor del proveedor | **A** (aprobada aparte, 2026-12-28) |

### 37.3 Orden de implementación propuesto

| Etapa | Qué entrega | Depende de |
|---|---|---|
| E0 | Documento del proveedor y vencimientos (paso 6 de SPEC-PROC-001). **Implementado en el PR #715**, sin la foto adjunta (D-DOC-12 pasa a E1) | D-PROC-05, D-PROC-20, D-DOC-17 (aprobadas) |
| E1 | DOC-V01 a V05 sin IA: QR de ARCA, renglones a mano con emparejamiento, comparación con el pedido, faltantes, productos nuevos y confirmación en un paso. **Implementado en el PR #717** (pestaña Compras · «Facturas y remitos»): QR de ARCA, emparejamiento por código del proveedor, código de barras o sugerencia por nombre, renglones traídos de la orden, confirmación en una transacción (crea la orden emitida si no había, recibe lo que llegó, aprende el código del proveedor y registra el documento con el faltante descontado) y la foto adjunta privada (D-DOC-12, hasta 5 hojas, aviso si la misma foto ya está en otro documento). **PR #718**: producto nuevo creado en el mismo renglón con el alta rápida, sin publicar y en DOC-V04 «Nuevos para revisar» (D-DOC-10), y costo según la condición de IVA del legajo del Owner (D-DOC-03: responsable inscripto neto, el resto con IVA; precios sin IVA con alícuota por renglón). **Falta**: la pantalla de detalle DOC-V05 (hoy la lista con sus fotos) y los textos de D-DOC-02 | D-DOC-02, 03, 04, 06, 08, 09, 10, 12, 13 |
| E2 | Lectura de la foto con IA y formato por proveedor (DOC-V06). **Implementado (PR de la E2)**: cliente de IA compartido y cambiable de proveedor (`src/ai`), «Sugerencias con IA» que activa solo el Owner (auditado `NEGOCIO_IA`), cupo mensual por negocio (`Empresa.cupoLecturasIA`, 200, mes calendario de Argentina), registro de solo agregar `LecturaIA` (tiempo agotado o error del proveedor no consumen cupo; una respuesta inútil sí), `POST /proveedores/:id/documentos/leer` (hasta 5 hojas, fotos reducidas a 1568 px en el navegador) que devuelve los renglones emparejados como en E1, y la pantalla que los suma al borrador (si el producto ya estaba por la orden, actualiza ese renglón) mostrando la cantidad leída cuando no es clara. **Implementación**: un solo registro `LecturaIA` con `uso` (DOCUMENTO_PROVEEDOR, ETIQUETA) en lugar de `LecturaEtiquetaIA` de SSD-CAT-ALTA-001 §19, para que el cupo sea uno por negocio. `LecturaDocumento` (borrador guardado) sigue PROPUESTO: la lectura vive en la pantalla hasta confirmar. El formato por proveedor (D-DOC-07, DOC-V06) quedó en un PR aparte, con `FormatoProveedor`. **Falta**: medir Haiku 5.5 contra Sonnet 5.6 con las fotos reales (D-ALTA-03) | D-DOC-05, 07; D-ALTA-01, 03, 07, 08 |
| E3 | Combos, documentos de pedido y notas de crédito sobre la cuenta | D-DOC-11, 14; D-PROC-06=A |

### 37.4 Diseño propuesto: cuenta corriente del proveedor (D-PROC-06=A)

Estado: **PROPUESTO, sin implementar.** D-PROC-06 está APROBADA como «B para el 1/1 y A después» (SPEC-PROC-001 §18, 2026-12-19). Diseñarla ahora y programarla en enero lo decidió el coordinador el 2026-12-28; no es una aprobación del Owner. Las preguntas Q-CC-01 a 03 esperan su respuesta.

**AS-IS (código, rama main):**
- `PagoProveedor` cuelga de una sola `Compra` (`compraId` obligatorio). `Compra.saldo` y `Compra.totalPagado` se recalculan por orden.
- `DocumentoProveedorCompra` reparte un documento entre órdenes con `importeAplicado`. Una nota de crédito baja el saldo de las órdenes que cubre, salvo lo que ya bajó una devolución (D-DOC-17).
- Si un documento dejaría una orden a favor del negocio, se rechaza con 409 `DOCUMENT_EXCEEDS_BALANCE` («Por ahora no se puede dejar saldo a favor», `supplier-documents.service.ts`).

**TO-BE propuesto:**
- Un pago se registra **al proveedor**, no a una orden, y se imputa a sus órdenes con saldo (modelo nuevo `ImputacionPago`: pago, orden, importe; FK compuestas `Restrict`, RLS por negocio). `PagoProveedor.compraId` pasa a opcional y los pagos actuales se migran como una imputación cada uno, sin cambiar ningún saldo.
- Una nota de crédito sin orden, o con más importe que el saldo de sus órdenes, deja el resto **a cuenta** del proveedor en vez de rechazarse.
- El saldo del proveedor es la suma de los saldos de sus órdenes menos lo que tiene a cuenta. Se muestra en Proveedores y en «A pagar».
- Todo dentro de una transacción con `Decimal`; pago idempotente (D-PROC-13); en efectivo, la caja abierta y el egreso como hoy (D-PROC-07); auditado.

**Preguntas abiertas para el Owner (con la propuesta):**

| ID | Pregunta | Propuesta | Alternativas |
|---|---|---|---|
| Q-CC-01 | ¿Cómo se imputa un pago a las órdenes? | Automático por vencimiento, la más vieja primero; la persona puede cambiar el reparto antes de confirmar | Solo a mano; proporcional entre órdenes |
| Q-CC-02 | ¿Cómo se imputa una nota de crédito? | A las órdenes que nombra (como hoy); si no nombra ninguna o le sobra, el resto queda a cuenta | Siempre a cuenta; siempre a la orden más vieja |
| Q-CC-03 | ¿Qué pasa con el saldo a favor (lo que queda a cuenta)? | Se usa solo en el próximo pago o documento del proveedor, avisando; nunca se devuelve en efectivo desde el sistema | Se imputa solo a la próxima factura sin preguntar; se puede registrar un reintegro del proveedor |

Fuera de este diseño: cheques diferidos, retenciones y conciliación bancaria.

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Vistas | Pruebas |
|---|---|---|---|
| OBJ-DOC-01 | BR-DOC-005 | V02, V03 | UAT 1 |
| OBJ-DOC-02 | BR-DOC-011 | V03 | Set de prueba (§34) |
| OBJ-DOC-03 | BR-DOC-003, 009 | V03, V06 | Integración: segunda factura |
| OBJ-DOC-04 | BR-DOC-006 | V03, V05 | CA-V03-1 |
| OBJ-DOC-05 | BR-DOC-002 | V02 | CA-05-1 |
| OBJ-DOC-06 | BR-DOC-008 | V03, V04 | CA-04-1 |

## 39. Diagramas de secuencia

```mermaid
sequenceDiagram
  actor E as Encargado
  participant P as Panel
  participant A as API
  participant IA as IA
  participant DB as Postgres
  E->>P: Saca la foto
  P->>A: POST /compras/lecturas (foto)
  A->>A: Lee el QR de ARCA
  A->>DB: ¿Documento repetido?
  A-->>P: Lectura CAPTURADA
  P->>A: POST /compras/lecturas/:id/leer
  A->>IA: Imagen (si está activada)
  IA-->>A: Renglones
  A->>A: Normaliza y empareja
  A-->>P: Lectura LEIDA
  E->>P: Marca faltantes y confirma
  P->>A: POST /compras/lecturas/:id/confirmar (idempotencyKey)
  A->>DB: Transacción: productos, compra, recepción, documento
  A-->>P: Documento, compra, recepción
```

## 40. BPMN 2.0 y diagramas complementarios

[`SSD-PROC-DOC-001-bpmn/DOC-carga-documento.bpmn`](SSD-PROC-DOC-001-bpmn/DOC-carga-documento.bpmn): proceso TO-BE de la carga, conceptual (`isExecutable="false"`), con DI para abrirlo en un visor.
