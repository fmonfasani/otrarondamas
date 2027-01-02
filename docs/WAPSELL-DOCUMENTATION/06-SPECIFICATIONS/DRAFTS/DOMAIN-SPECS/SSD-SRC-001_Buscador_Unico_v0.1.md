# SSD-SRC-001 — Buscador único de Wapsell

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el código), **PROPUESTO** (diseño sin código), **APROBADO** (decisión del Owner) o **PENDIENTE** (falta la decisión del Owner). Este documento no autoriza migraciones, despliegues ni cambios en producción.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-SRC-001 |
| Versión | 0.3, 2027-01-02. El nombre del archivo no cambia, para no romper los enlaces |
| Estado | **DRAFT**. D-SRC-01..07 aprobadas por el Owner el 2026-12-30 (§13). Etapa 1 publicada el 2026-12-30 (#850). Etapa 2 publicada el 2027-01-02 (#911). Etapa 3 escrita y probada en la rama `feat/buscador-unico-compras-ventas`, sin publicar |
| Alcance | Transversal: panel del negocio, administración de Wapsell y app del cliente. No crea un dominio nuevo |
| Se apoya en | SPEC-CAT-001 (catálogo), SPEC-INV-001 (stock), SSD-INV-QR-001 (QR e inventarios), SPEC-PROC-001 (compras), SPEC-IAM-001 (permisos), DSM-WAPSELL-001 (piezas visuales), skill `panel-layout` |
| Código verificado | `origin/main` `9809fe04`, 2026-12-30 |
| Formato | Compacto: reúne solo las secciones de `ssd-modulo` que aplican. Al ser transversal no define estados de negocio ni eventos nuevos, así que no lleva BPMN; el recorrido está en §6 |

## 2. Resumen

Todas las pantallas con un listado usan **el mismo buscador**: las mismas piezas, en el mismo lugar y con el mismo comportamiento. De una pantalla a otra solo cambian los filtros propios de lo que se lista.

El usuario puede buscar por cualquier dato, aunque lo escriba mal, combinar filtros, ver qué está filtrando, quitarlo de un toque, guardar la combinación y aplicar una acción a todo lo que encontró.

![Productos, con dos categorías y tres marcas elegidas](SSD-SRC-001-img/01-productos.png)

*Figura 1. Productos, con dos categorías y tres marcas elegidas. Las imágenes son de una maqueta, con datos inventados.*

## 3. Situación actual (EXISTENTE)

| # | Qué pasa hoy | Dónde | Consecuencia |
|---|---|---|---|
| A1 | La barra compartida `FilterBar` tiene una caja y listas de un solo valor, sin cantidades ni filtros puestos | `components/panel/PageParts.tsx` | No se pueden elegir dos marcas ni ver qué está filtrado |
| A2 | Nueve pantallas usan esa barra. Productos, Ventas, Mensajes, la administración y la tienda tienen la suya | `apps/wapsell-remix/app/routes` | Cada pantalla se aprende de nuevo |
| A3 | Categorías, Fotos, Actividad, Compras, Proveedores, Facturas, A pagar, Equipo y Auditoría no tienen buscador propio | ídem | Hay que recorrer la lista |
| A4 | Productos y Stock buscan solo por nombre y código interno | `catalog.controller.ts`, `inventory.service.ts` | No se encuentra por marca, código de barras, proveedor ni característica |
| A5 | **Falla.** Productos corta la búsqueda en 50 resultados y después aplica los filtros | `catalog.controller.ts` (`take: 50`), `_business.panel.mercaderia.tsx` | Puede dejar productos afuera y mostrar totales equivocados |
| A6 | **Falla.** Stock corta en 50 y después aplica «stock bajo» | `inventory.service.ts` | Buscar y pedir «stock bajo» puede omitir productos |
| A7 | Productos muestra 200 filas como máximo, sin páginas | `_business.panel.mercaderia.tsx` (`PAGE_SIZE`) | En un catálogo grande el resto solo se alcanza buscando |
| A8 | Los nombres en el enlace varían: `q`, `buscar`, `search`, `numero`; `pagina`, `page` | varias rutas | No se pueden conservar los filtros entre pantallas |
| A9 | El buscador del cliente ya perdona acentos, palabras pegadas, sonidos parecidos y errores de tipeo | `apps/api/src/explorer/explorer-search.ts` | Es la base que se reutiliza |
| A10 | En el celular, Etiquetas y QR se desplaza hacia el costado | captura del Owner, 2026-12-30 | Causa sin investigar; se corrige en la etapa 2 |

## 4. Objetivos

| ID | Objetivo | Cómo se comprueba |
|---|---|---|
| O-SRC-01 | Encontrar un producto por cualquiera de sus datos | Pruebas de búsqueda por cada campo de §7.1 |
| O-SRC-02 | Una sola forma de buscar en todo Wapsell | Ninguna pantalla con listado fuera del componente compartido (§11) |
| O-SRC-03 | Totales siempre correctos | El total coincide con un conteo directo en la base |
| O-SRC-04 | Respuesta rápida | Meta: 300 ms o menos en el 95 % de las búsquedas, con 5.000 productos |
| O-SRC-05 | Uso completo en el celular | Sin desplazamiento lateral de la página a 360 px |

**Fuera de alcance:** búsqueda por foto o por voz, sugerencias con inteligencia artificial y búsqueda de datos de otros negocios desde el panel.

## 5. Las piezas

Cada pieza tiene un solo uso. Celeste con borde significa siempre «elegido».

| Pieza | Nombre técnico | Uso | ¿Se toca? | Regla |
|---|---|---|---|---|
| Tarjeta de número | KPI Card | Resume la pantalla | Sí, filtra | Cuatro por pantalla. El número es del total, no de lo filtrado |
| Caja de búsqueda | Search Input | Busca en todos los datos | Sí | Una por pantalla, con sugerencias y, en productos, lector de códigos |
| Chip de filtro | Filter Chip | Los filtros más usados | Sí, se combinan | De dos a cuatro, con su cantidad |
| Chip de opción | Choice Chip | Una sola entre pocas, como el período | Sí, reemplaza | Hasta cinco; si hay más, lista desplegable |
| Lista desplegable | Dropdown Select | Muchas opciones | Sí, permite varias | Con buscador adentro y cantidades. En el celular se abre desde abajo |
| Panel de filtros | Filter Sheet | Todos los filtros de la pantalla | Sí | Primero los propios, después los comunes. En el celular ocupa toda la pantalla |
| Filtro puesto | Removable Chip | Muestra lo que filtra ahora | Sí, lo quita | Debajo de los filtros, junto a «Limpiar todo» |
| Estado | Status Pill | Dice cómo está algo | No | Redondeado y con punto. Verde bien, amarillo atención, rojo problema, celeste en curso, gris inactivo. Siempre con texto |
| Etiqueta | Tag | Una característica | Sí, filtra | De esquinas rectas suaves y sin punto |
| Vista guardada | Saved View | Repite una combinación | Sí | Guarda pantalla, texto, filtros y orden |
| Barra de elegidos | Bulk Action Bar | Acción sobre varias filas | Sí | Aparece solo si hay algo elegido |
| Aviso con acción | Notice | Algo por resolver | Sí, filtra | Uno por pantalla |
| Tarjeta de opción | Option Card | Elegir cómo hacer algo | Sí | Solo en formularios; nunca como filtro |

**Orden en la pantalla:** encabezado, solapas, tarjetas, aviso, caja con «Filtros», chips y listas, filtros puestos, vistas guardadas, total con orden, lista, páginas. Respeta el marco de `panel-layout`.

## 6. Cómo se usa

```mermaid
flowchart LR
  A[Abre una solapa] --> B{¿Qué sabe?}
  B -->|Un dato| C[Escribe o escanea]
  B -->|Una característica| D[Toca tarjeta, chip, lista o etiqueta]
  C --> E[Lista, total y cantidades actualizados]
  D --> E
  E --> F{¿Es lo que buscaba?}
  F -->|No| G[Agrega o quita filtros]
  G --> E
  F -->|Sí, una fila| H[Abre la ficha]
  F -->|Sí, varias| I[Las elige y aplica una acción]
  E -.-> J[Guarda la vista]
  E -.-> K[Cambia de solapa y conserva los filtros comunes]
```

![Celular: búsqueda con error, Stock filtrado, panel de filtros e Inventarios](SSD-SRC-001-img/05-celular.png)

*Figura 2. En el celular: búsqueda con un error de tipeo, Stock filtrado desde una tarjeta, panel de filtros e Inventarios.*

## 7. Filtros

### 7.1 Comunes a toda pantalla de productos

En la pantalla se dice «Categoría» y «Subcategoría»; en el código y en la base siguen siendo `familia` y `subfamilia` (D-SRC-01).

| Filtro | En el enlace | Dato | Se busca por texto |
|---|---|---|---|
| Nombre | — | `Producto.nombre` | Sí |
| Código interno, de barras y QR | — | `codigoInterno`, `codigoBarras`, `IdentificadorProducto.valor`, `Presentacion.codigoBarras` | Sí; los códigos leídos con el lector, exactos |
| Código del proveedor | — | `ProductoProveedor` | Sí, con permiso de compras |
| Categoría y Subcategoría | `categoria`, `subcategoria` | `familiaId`, `subfamiliaId` | Sí |
| Tipo y subtipo (opcionales) | `tipo`, `subtipo` | `tipoId`, `subtipoId` | Sí |
| Marca, con «Sin marca» | `marca` | `marca` | Sí |
| Proveedor, cualquiera o habitual | `proveedor` | `ProductoProveedor` | Sí, con permiso de compras |
| Característica | `atributo` | `atributos` | Sí |
| Unidad | `unidad` | `unidadBase` | No |
| Tienda: publicado, sin publicar, destacado, suspendido | `tienda` | `publicado`, `destacado`, `suspendidoAt` | No |
| Situación: activo, inactivo, para revisar | `estado` | `activo`, `revisarDesdeDocumento` | No |
| Precio, desde y hasta | `precio_min`, `precio_max` | `precioMinorista` | No |
| Fecha de alta y de modificación | `alta`, `modificado` | `createdAt`, `updatedAt` | No |

### 7.2 Propios de cada solapa de Productos e Inventario

| Solapa | Tarjetas | Filtros propios | Acciones sobre lo elegido |
|---|---|---|---|
| **Productos** | todos, en la tienda, sin publicar, sin foto | sin foto, sin código de barras, sin marca, stock | publicar, activar, cambiar categoría |
| **Stock** | todos, sin stock, bajo mínimo, vence pronto | nivel de stock, vencimiento, último conteo | armar conteo, sugerir compra |
| **Etiquetas y QR** | todos, con QR, sin QR, sin código de barras | QR, etiqueta impresa | imprimir etiquetas |
| **Inventarios** | todos, contando, por aprobar, con diferencias | estado, período, quién contó, diferencias, categoría contada | ninguna: cada uno se sigue o se revisa por separado |
| **Categorías** | todas, activas, vacías, sin subcategorías | nivel, activa, con o sin productos | activar, ordenar |
| **Ofertas** | todos, en oferta, sin oferta, en la tienda | vigente, programada, terminada, tipo, descuento | sumar a una oferta, terminar |
| **Precios** | todos, cambió el costo, ganancia baja, en la tienda | costo cambiado, ganancia, sin precio | cambiar precios con vista previa |
| **Fotos** | todos, con foto, sin foto, sin publicar | con o sin foto, cantidad | subir fotos |
| **Actividad** (una en Productos y otra en Inventario, D-PINV-05 B) | todo, hoy, 7 días, 30 días | persona, acción, período | ninguna: solo consulta |

«Bajo mínimo» conserva la regla actual (mínimo mayor que cero y disponible menor o igual al mínimo), pero deja aparte los que están en cero, que se muestran como «Sin stock».

![Stock, con la tarjeta Bajo mínimo elegida y seis productos marcados](SSD-SRC-001-img/02-stock.png)

*Figura 3. Stock: la tarjeta «Bajo mínimo» filtra la lista. Con las filas elegidas aparece la barra de acciones.*

![Inventarios de los últimos siete días](SSD-SRC-001-img/03-inventarios.png)

*Figura 4. Inventarios: misma barra, con filtros propios (período, estado, quién contó) y un aviso de lo que espera aprobación.*

![Panel con todos los filtros](SSD-SRC-001-img/04-filtros.png)

*Figura 5. Panel de filtros: primero los propios de la solapa y después los comunes.*

### 7.3 Resto de Wapsell

| Módulo | Filtros propios |
|---|---|
| Compras y facturas | proveedor, número, período, estado, pago, vencimiento, producto |
| Proveedores | CUIT, con deuda, activo |
| Ventas | número, cliente, vendedor, medio de pago, estado de cobro, producto, importe, período |
| Pedidos y entregas | canal, estado, repartidor, zona, período |
| Devoluciones y reembolsos | motivo, estado, venta, período |
| Caja y cobros | caja, turno, tipo, medio, persona, importe, período |
| Clientes | nivel, última compra, total comprado |
| Mensajes | etiqueta, sin leer, archivado, persona |
| Colaboradores y auditoría | rol, estado, persona, acción, período |
| Creadores | red, rubro, estado |
| Reportes | los de producto y período |
| Administración de Wapsell | negocio, plan, estado, período |
| App del cliente y tiendas | rubro, precio, cercanía, oferta, marca |

Los campos exactos de cada módulo se confirman contra el código al empezar su etapa.

## 8. Reglas

| ID | Regla |
|---|---|
| BR-SRC-001 | Todo filtro se aplica **antes** de cortar la lista en páginas. El total y las cantidades salen del mismo conjunto |
| BR-SRC-002 | Varios valores de un filtro suman («Coca-Cola» o «Quilmes»). Filtros distintos se combinan (esa marca **y** sin stock) |
| BR-SRC-003 | La cantidad junto a una opción cuenta lo que quedaría al elegirla con los demás filtros puestos |
| BR-SRC-004 | Una opción con cantidad cero se ve apagada, pero no desaparece |
| BR-SRC-005 | La búsqueda ignora acentos y mayúsculas, y admite palabras pegadas, sonidos parecidos y uno o dos errores en palabras largas. Todas las palabras tienen que aparecer |
| BR-SRC-006 | Una coincidencia exacta de código va siempre primera. Los números no admiten errores de tipeo |
| BR-SRC-007 | Los filtros viven en el enlace. Volver atrás, recargar o compartirlo da el mismo resultado |
| BR-SRC-008 | Al cambiar de solapa se conservan los filtros comunes que existan en la nueva, siempre a la vista. Los propios no se trasladan (D-SRC-02) |
| BR-SRC-009 | Cambiar un filtro vuelve a la página 1 |
| BR-SRC-010 | «Elegir todos» abarca todos los resultados, no solo la página. Antes de aplicar una acción se muestra cuántos son |
| BR-SRC-011 | Al aplicar una acción masiva el servidor vuelve a calcular el conjunto y controla los permisos. Se mantiene el tope actual de 500 al publicar |
| BR-SRC-012 | Sin resultados, la pantalla lo dice y ofrece «Limpiar todo» |
| BR-SRC-013 | Una vista guardada es personal. El Owner puede compartir las suyas con el equipo (D-SRC-03) |
| BR-SRC-014 | Una vista compartida nunca muestra datos que quien la abre no puede ver |
| BR-SRC-015 | Los enlaces con nombres viejos siguen funcionando y pasan a los nuevos |

## 9. Diseño técnico (etapas 1 a 3 escritas; el resto PROPUESTO)

### 9.1 Interfaz

- **Componente único** `ListSearch` en `components/panel/`, junto a `PageParts.tsx`. Reemplaza a `FilterBar`; reutiliza `KpiCards`, `Pagination` y `StatusPill`.
- **Una ficha por pantalla** con sus tarjetas, chips, filtros, orden y acciones. Sumar un filtro es agregar un renglón a la ficha.
- La caja de búsqueda, los chips, las tarjetas, las etiquetas y las páginas son formulario y enlaces comunes: sirven aunque falle el JavaScript. Las listas desplegables y el panel de filtros lo necesitan.
- Colores y medidas solo de los tokens del sistema de diseño.

### 9.2 Servidor

- Las reglas de texto (`plain`, `searchable`, `wordScore`, `queryScore`) pasan de `explorer/` a un lugar común y las usan el panel y el cliente, sin cambiar el resultado del cliente.
- La base arma en una sola consulta una fila liviana por producto del negocio. Los filtros, las cantidades, el orden y la página se calculan sobre esas filas (`product-search.ts`, sin acceso a datos); después se leen completos solo los productos de la página.
- **Medición de la etapa 1** (computadora de desarrollo, 20 pedidos por búsqueda, 8 búsquedas):

| Catálogo | Mediana por búsqueda | 95 % de los pedidos |
|---|---|---|
| Copia del negocio real, 231 productos | 34 a 57 ms | 64 ms |
| 5.082 productos (la misma copia, repetida) | 238 a 301 ms | 353 ms |

  Con 5.000 productos queda 53 ms por encima de O-SRC-04. No se proponen índices: el tiempo se va en leer y comparar todo el catálogo, no en encontrar filas. Se vuelve a medir en el servidor antes de extenderlo (D-SRC-06).

- **Medición de la etapa 2** (misma computadora, 5.082 productos, 4 búsquedas de 8 pedidos por pantalla, 2027-01-02):

| Pantalla | Mediana | 95 % de los pedidos |
|---|---|---|
| Productos | 225 ms | 290 ms |
| Stock | 197 ms | 229 ms |
| Etiquetas y QR | 197 ms | 241 ms |
| Ofertas | 205 ms | 237 ms |
| Precios | 215 ms | 250 ms |
| Fotos (sin fotos cargadas) | 226 ms | 310 ms |
| Actividad (678 cambios) | 77 ms | 100 ms |
| Categorías (9) | 41 ms | 51 ms |

  Fotos queda 10 ms por encima de la meta y falta medirla con fotos cargadas. Inventarios no tenía datos para medir. Falta medir en el servidor de producción.

- **Medición de la etapa 3** (misma computadora, 2027-01-02). El mostrador se midió con la versión anterior y la nueva funcionando a la vez, con 5.082 productos:

| Mostrador | Antes, mediana (95 %) | Ahora, mediana (95 %) |
|---|---|---|
| «co» | 27 ms (34) | 30 ms (38) |
| «cerveza» | 26 ms (32) | 31 ms (38) |
| «coca» | 26 ms (43) | 32 ms (44) |
| «fernet» | 24 ms (34) | 31 ms (41) |
| Código de barras completo | 22 ms (28) | 26 ms (37) |

  Son entre 3 y 7 ms más, que no se perciben, y ahora encuentra aunque se escriba mal. Para lograrlo, los nombres y códigos de cada negocio quedan en memoria (`counter-search.ts`): hasta 30 negocios y 5 minutos. En cada búsqueda se controla si cambió algo. El precio, las ofertas y el stock se leen siempre de la base.

| Lista | Datos | Mediana | 95 % de los pedidos |
|---|---|---|---|
| Compras | 66 compras | 37 ms | 45 ms |
| Proveedores | 15 | 19 ms | 20 ms |
| Facturas y remitos | 67 | 57 ms | 65 ms |
| A pagar | sin deudas | 20 ms | 36 ms |
| Historial sin filtros | 60.000 ventas | 873 ms | 1.053 ms |
| Historial con texto | 60.000 ventas | 690 ms | 1.168 ms |
| Historial con tres filtros | 60.000 ventas | 943 ms | 2.577 ms |

  **El historial no cumple la meta con 60.000 ventas** (unas 200 por día durante un año): el anterior tardaba 418 ms sin filtros, pero no daba cantidades. Con esa cantidad de ventas, el anterior daba error al filtrar por cobro; el nuevo responde. Alrededor de la mitad del tiempo se va en contar las ventas de cada producto. Si un negocio se acerca a ese volumen, lo primero es pedir esa cuenta aparte.

### 9.3 Contrato

`GET /catalogo/productos/buscar` (nuevo). `GET /catalogo/productos` se conserva mientras haya pantallas que lo usen.

```
?q=koka&categoria=<id>&marca=coca+cola&marca=quilmes&stock=sin&orden=nombre&pagina=1
```

```json
{
  "filas": [],
  "total": 14,
  "pagina": 1,
  "porPagina": 50,
  "paginas": 1,
  "tarjetas": { "activos": 232, "enTienda": 180, "sinPublicar": 52, "sinFoto": 40, "faltaFoto": 3, "precioARevisar": 1 },
  "opciones": { "marca": [{ "valor": "coca cola", "etiqueta": "Coca-Cola", "cantidad": 9 }] },
  "sugerencias": [{ "filtro": "marca", "valor": "coca cola", "etiqueta": "Coca-Cola", "cantidad": 9 }]
}
```

Los demás listados devuelven la misma forma. Un filtro desconocido o un valor inválido se ignora, para que un enlace viejo nunca deje la pantalla en error. `sin-dato` pide los que no tienen ese valor («Sin marca»).

**Etapa 2.** Cada pantalla pide la suya y todas responden con esa misma forma:

| Pantalla | Dirección | Quién filtra |
|---|---|---|
| Stock | `GET /inventario/stock/buscar` | `ProductSearchService.view` |
| Etiquetas y QR | `GET /catalogo/identificacion` | `ProductSearchService.view` |
| Ofertas | `GET /ofertas/productos` | `ProductSearchService.view` |
| Precios | `GET /catalogo/precios/productos` | `ProductSearchService.view`; solo quien puede cambiar precios |
| Fotos | `GET /catalogo/fotos` | `PhotoGalleryService`, con las reglas de productos |
| Inventarios | `GET /inventario/sesiones` | `SessionSearchService` |
| Categorías | `GET /catalogo/jerarquia/buscar` | `CategorySearchService` |
| Actividad | `GET /auditoria/mercaderia` (Productos) y `GET /auditoria/inventario` (Inventario) | `ActivitySearchService`, con el tema de cada sección; filtra y cuenta en la base, porque el historial solo crece |

**Etapa 3.**

| Pantalla | Dirección | Quién filtra |
|---|---|---|
| Mostrador | `GET /ventas/productos` (la misma de antes) | `counterSearch`, con las reglas de texto comunes |
| Historial | `GET /ventas/buscar` | `SaleSearchService`; filtra, cuenta y pagina en la base |
| Compras | `GET /compras/buscar` | `PurchaseSearchService` |
| Proveedores | `GET /proveedores/buscar` | `PurchaseSearchService` |
| Facturas y remitos | `GET /compras/documentos/buscar` | `PurchaseSearchService` |
| A pagar | `GET /compras/a-pagar/buscar` | `PurchaseSearchService` |

Las de compras piden `PURCHASES_VIEW` y las de ventas, `SALES_VIEW`.

Los filtros propios de cada pantalla de productos son un renglón en `product-views.ts`; los comunes no se repiten.

`GET /catalogo/productos/buscar/ids` recibe los mismos filtros y devuelve los identificadores de todos los resultados, hasta 500, para las acciones masivas (BR-SRC-010 y 011).

### 9.4 Nombres del enlace

| Nuevo | Reemplaza |
|---|---|
| `q` | `buscar`, `search`, `numero` |
| `pagina` | `page` |
| `categoria` | `cat`, `familia`, `rubro` (solo donde significa categoría) |
| `orden` | — |
| `cliente` | `clienteId` (historial de ventas) |
| `cobro` | `estadoCobro` (historial de ventas) |

Las fechas usan `desde` y `hasta`, que son días de Argentina, o `periodo` (`hoy`, `7d`, `30d`, `90d`, `1a`). Los importes usan `importe_min` e `importe_max`.

### 9.5 Datos

Las etapas 1 a 6 no necesitan tablas nuevas. Las vistas guardadas sí: una tabla con negocio, persona, pantalla, nombre, filtros y si está compartida. Esa migración se consulta aparte (D-SRC-07).

## 10. Seguridad y permisos

- Cada consulta queda limitada al negocio del usuario, igual que hoy (`prismaFactory.forCompany`). Las sugerencias y las cantidades también.
- Buscar no otorga permisos: cada pantalla mantiene el suyo.
- Proveedor y código del proveedor exigen `PURCHASES_VIEW`.
- **Costo (D-SRC-05 A).** Solo lo recibe quien tiene `PURCHASES_VIEW`. Para el Vendedor el servidor quita costo, costo promedio y precio sugerido de los productos, y el costo del historial de precios y de los movimientos de stock. Antes de la etapa 1 los recibía.
- El cliente nunca recibe costo, proveedor ni stock interno. La respuesta pública se arma con una lista cerrada de campos.
- El texto buscado en el panel no se guarda.

## 11. Pruebas

| Tipo | Qué comprueba |
|---|---|
| Unidad | Reglas de texto, combinación de filtros, cantidades, nombres viejos del enlace |
| Integración | Más de 50 resultados con filtros (A5 y A6), aislamiento entre negocios, permisos por rol |
| Pantalla | Computadora y celular de 360 px, teclado, lector de pantalla |
| Velocidad | 5.000 productos, con y sin texto |
| Control permanente | Falla si una pantalla nueva con listado no usa `ListSearch` |

**Aceptación del Owner**

| ID | Prueba | Resultado esperado |
|---|---|---|
| UAT-SRC-01 | Escribir «koka» en Productos | Aparece Coca-Cola |
| UAT-SRC-02 | Buscar por código de barras, marca y proveedor | Se encuentra el producto con cada uno |
| UAT-SRC-03 | Elegir dos marcas y «Sin stock» | Solo productos de esas marcas sin stock, con el total correcto |
| UAT-SRC-04 | Filtrar una marca en Productos y pasar a Precios | La marca sigue elegida y a la vista |
| UAT-SRC-05 | Tocar la tarjeta «Bajo mínimo» | La lista coincide con el número |
| UAT-SRC-06 | Compartir el enlace con un colaborador | Ve los mismos filtros, sin datos que su rol no permite |
| UAT-SRC-07 | Repetir lo anterior en el celular | Todo funciona sin moverse hacia el costado |

## 12. Etapas

Cada etapa va en su propio pedido de cambios y se publica con autorización del Owner.

| Etapa | Incluye | Termina cuando |
|---|---|---|
| **1. Base y Productos** | reglas comunes, servidor, `ListSearch`, solapa Productos | se cumplen UAT-SRC-01 a 03 y A5 y A7 están corregidos |
| **2. Resto de inventario** | Stock, Etiquetas y QR, Inventarios, Categorías, Ofertas, Precios, Fotos, Actividad | se cumplen UAT-SRC-04, 05 y 07; A6 y A10 corregidos |
| **3. Compras y Ventas** | compras, proveedores, facturas, venta de mostrador, historial | el mostrador no es más lento que hoy |
| **4. Operación** | pedidos, entregas, devoluciones, caja, cobros, clientes, mensajes | no queda ningún uso de `FilterBar` en esos módulos |
| **5. Resto del panel** | colaboradores, auditoría, creadores, reportes, administración | `FilterBar` se elimina |
| **6. Cliente** | app, tiendas, explorar | mismas reglas de texto y mismas piezas |
| **7. Extras** | vistas guardadas y buscador general | con D-SRC-07 aprobada |

### 12.1 Etapa 1: qué quedó para después

- **Lector con la cámara** en la caja de búsqueda: hoy funciona el lector que escribe como un teclado; D-INVQR-08 limitó la cámara al conteo.
- **Activar o cambiar de categoría en grupo:** sigue solo publicar y sacar de la tienda.
- **Proveedor habitual:** se filtra por cualquier proveedor del producto, sin distinguir el habitual.
- **Conservar los filtros al cambiar de solapa** (BR-SRC-008) empieza en la etapa 2, cuando haya otra solapa que los entienda. Hecho en la etapa 2.

### 12.2 Etapa 2: qué cambió y qué quedó para después

**Cambió**

- Las ocho pantallas usan `ListSearch`, con tarjetas que filtran y cantidades que coinciden con la lista. A6 y A10 están corregidos.
- **Precios:** la regla se aplica a lo que muestra la búsqueda, en todas sus páginas. El servidor vuelve a buscar y controla que cada precio siga siendo el que se vio (BR-SRC-011).
- **Stock:** la lista aparte «Lotes por vencer» pasó a ser una tarjeta y un filtro.
- **Productos:** salieron del encabezado los botones Ofertas, Actualizar precios e Importar Excel, que repetían solapas.
- En el celular, la solapa en uso queda siempre a la vista.
- **Aislamiento:** Actividad agrupa datos con el acceso limitado al negocio. Para eso `companyScopeExtension` ahora admite `groupBy`, con el mismo filtro obligatorio que `count`.

**Efecto de separar el menú (SSD-PINV-001, #887):** Stock e Inventarios están en «Inventario» y el resto en «Productos». Los filtros se conservan entre las solapas de un mismo grupo; al pasar de grupo por el menú, se empieza de cero.

**Quedó para después**

- **Stock:** «armar conteo» y «sugerir compra» con lo elegido. Hoy Stock no permite elegir filas.
- **Categorías:** activar varias a la vez.
- **Ofertas:** filtrar por descuento y terminar varias ofertas a la vez.
- **Combos y Stock por modelo:** nacieron después de esta especificación y siguen con `FilterBar`.

### 12.3 Etapa 3: qué cambió y qué quedó para después

**Cambió**

- Compras, Proveedores, Facturas y remitos, A pagar e Historial de ventas usan `ListSearch`, con tarjetas que filtran.
- **Facturas y remitos:** la lista completa tiene su propia pantalla, `/panel/compras/documentos/lista`. La de carga muestra los 10 últimos y un enlace a la lista.
- **Mostrador:** busca con las mismas reglas que el resto. Un código completo trae solo su producto.
- **Historial:** una venta anulada no tiene estado de cobro, porque nadie la debe. Se encuentra con el filtro «Situación».
- **Comprado en los últimos 30 días:** cuenta hoy y los 29 días anteriores, sin compras canceladas. Antes sumaba las canceladas y un día más.
- En el celular, la ficha de una compra o de un proveedor se abre arriba de la lista y queda a la vista.

**Quedó para después**

- **Historial:** bajar el tiempo con decenas de miles de ventas (§9.2).
- **Ventas de hoy**, al costado del mostrador, conserva su filtro simple por cobro.
- **Sugerencia y Comparar** son herramientas de cálculo, sin listado para buscar.

## 13. Decisiones y riesgos

| ID | Decisión | Estado |
|---|---|---|
| D-SRC-01 | Mostrar «Categoría» y «Subcategoría»; tipo y subtipo, opcionales. El código conserva `familia` y `subfamilia` | **APROBADA** 2026-12-30 |
| D-SRC-02 | Conservar los filtros comunes al cambiar de solapa, a la vista | **APROBADA** 2026-12-30 |
| D-SRC-03 | Vistas personales, que el Owner puede compartir | **APROBADA** 2026-12-30 |
| D-SRC-04 | Orden de las etapas, empezando por Productos | **APROBADA** 2026-12-30 |
| D-SRC-05 | ¿El Vendedor puede ver el costo? **A (sugerida):** no; el servidor deja de enviarlo a quien no tiene permiso de compras. **B:** sí, como hoy. **C:** lo elige cada negocio | **APROBADA A** 2026-12-30 |
| D-SRC-06 | Índices o extensión en la base. **A (sugerida):** medir primero y pedirlos solo si hacen falta. **B:** agregarlos desde el inicio. **C:** no tocar la base | **APROBADA A** 2026-12-30 |
| D-SRC-07 | Tabla de vistas guardadas. **A (sugerida):** crearla en la etapa 7. **B:** guardarlas solo en cada dispositivo, sin compartir. **C:** no hacer vistas | **APROBADA A** 2026-12-30; la migración se consulta en su etapa |

| Riesgo | Cómo se reduce |
|---|---|
| Búsqueda lenta en catálogos grandes | Medir con 5.000 productos en la etapa 1, antes de extenderla |
| Datos incompletos: sin marca o sin código | Filtros «Sin marca» y «Sin código» para completarlos |
| El mostrador pierde velocidad | Ventas se cambia recién en la etapa 3 y se compara con la medición actual |
| Conviven dos buscadores durante el cambio | Se avanza por módulo completo, no por pantalla suelta |
