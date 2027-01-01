# SSD-CAT-COMBO-001 — Combos: varios productos a un precio, armados en Gestión de Inventario y vendidos en la tienda

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión del Owner), **IMPLEMENTADO** o **DEPRECADO**. Este documento extiende SSD-CAT-001 (Catálogo y precios) y OR-B4-046/OR-B4-051 (Ofertas y competencia de descuentos) sin modificarlos.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CAT-COMBO-001 |
| Versión | 0.3 (esqueleto `ssd-modulo`, vistas con `panel-layout` v1.3 del PR 872) |
| Estado | **DRAFT**. D-COMBO-01..14 **PENDIENTES** de revisión del Owner. Implementación con las opciones sugeridas en el PR `feat/combos` (borrador, sin mergear): API, migración, checkout de la tienda y el chat, tab Combos y franja de la tienda. Pendiente: la página «Tu carrito» (OR-B4-063) todavía no muestra el ahorro del combo (lo muestra el carrito de la tienda y lo cobra el checkout) |
| Fecha | 2027-01-01 |
| Dominio | Catálogo y precios (Mercadería). Toca Tienda y carrito (SPEC-CHK-001) y Pedidos (SPEC-ORD-001) solo en el precio de las líneas |
| Se usa en | **Panel del negocio**: Gestión de Inventario › Combos (tab nueva, al lado de Ofertas). **App Cliente**: tienda del negocio (franja «Combos») y pago del pedido. Chat (el pago desde el chat usa el mismo checkout) |
| AS-IS verificado | `origin/main` `6b90783` (merge de #870), 2026-12-31 |
| BPMN | [`SSD-CAT-COMBO-001-bpmn/`](SSD-CAT-COMBO-001-bpmn/) |

Pedido del Owner (2027-01-01, textual): «quiero agregar en el modulo de gestion de inventario, una solapa que diga combos, y que tenga la posibilidad (siempre teniendo en cuenta tomando el costo si se vendiera por unidad, y que tengas los filtros, tags, y selectores inteligentes que tienen todos los layouts), l idea es que pueda elegir disntintos tipos de productos, y cantidades, ejemplo 3 speed con un voda, y que te de el precio determinado, a ese precio, tenes varias opciones, o le pones un precio total, y automaticamente, te saca el descuento que haces dle combo, o le pones el descuento que le haces y te saca el precio, tiene que ser una solapa paarte de ofertas, esto es importante para vender a l tienda».

Lectura del pedido (a confirmar en D-COMBO-01, -02 y -08):
- «una solapa que diga combos … aparte de ofertas» → una tab propia, **Combos**, en Gestión de Inventario, separada de la tab Ofertas.
- «tomando el costo si se vendiera por unidad» → el punto de partida es lo que saldría comprar cada producto suelto (precio de lista × cantidad) y, al lado, lo que le cuesta al negocio (costo × cantidad), para ver la ganancia del combo.
- «o le pones un precio total … o le pones el descuento» → dos formas de fijar el precio; la otra se calcula sola.
- «para vender a la tienda» → el combo se muestra y se vende en la tienda online.

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2027-01-01 | Primer SSD: AS-IS de Ofertas, precios, costos, carrito y checkout; combo como regla de precio sobre productos existentes que se vende explotado en líneas por producto; 4 vistas; catálogo de eventos; D-COMBO-01..14 con tres opciones y una sugerida |
| 0.2 | 2027-01-01 | Implementado en borrador con las opciones sugeridas. Ajustes al diseño: el listado del panel pide `GET /combos?estado=todos` y filtra en el loader para que los KPIs cuenten todo; el carrito de la tienda estima el ahorro con los precios que muestra y el checkout es el que cobra; con productos por peso (kg, l, m) el reparto puede diferir en un centavo (BR-COMBO-012) |
| 0.3 | 2027-01-01 | Owner: «falto cuando agregas el combo, publicarlo en la tienda». BR-COMBO-018: columna `publicado`, casilla al armar, botones en el detalle, filtro «Tienda», `POST /combos/:id/publicar` y `/despublicar` con auditoría (`COMBO_PUBLICADO`, `COMBO_DESPUBLICADO`); la tienda y el cobro usan solo los publicados |

## 2. Resumen ejecutivo

Hoy Wapsell tiene **Ofertas** (un % o un precio por producto, entre dos fechas) y **Presentaciones** (packs del mismo producto, por ejemplo Speed x6). No hay forma de vender **varios productos distintos juntos a un precio**, como «3 Speed + 1 vodka».

Propuesta:
- **Tab Combos** en Gestión de Inventario, al lado de Ofertas. Lista de combos con filtros y un detalle a la derecha, como el resto del panel.
- **Armar un combo** con el buscador inteligente de Productos (texto, chips, categoría, marca, proveedor…): se agregan productos y cantidades.
- **Calculadora**: muestra lo que sale por separado y lo que cuesta. La persona pone **el precio total** (y ve el descuento) **o el descuento** (y ve el precio). Se ve la ganancia y cuántos combos alcanzan con el stock de hoy.
- **El combo no es un producto nuevo ni tiene stock propio**: es un precio para un grupo de productos. Cuando se vende, cada producto sale como su propia línea, con su parte del precio, y descuenta su propio stock. Es el mismo criterio que ya usa Wapsell con los combos de proveedor (D-DOC-11).
- **En la tienda**: una franja «Combos» con su precio, lo que se ahorra y un botón «Agregar combo», que pone los productos en el carrito. Al pagar, el sistema arma los combos que se completan y cobra el precio del combo.

Analogía: es el cartel «3 Speed + 1 vodka a $X» pegado en la heladera del kiosco. Las latas y la botella siguen siendo las mismas del estante; lo único que cambia es lo que se cobra cuando se llevan juntas.

## 3. Contexto del negocio

Otra Ronda Más vende bebidas. Los combos («fernet + 2 cocas», «3 Speed + vodka», «picada para 4») son la forma habitual de subir el ticket y mover stock en fin de semana. El cliente de la tienda online compara contra el precio suelto: el combo tiene que mostrar **cuánto se ahorra**. El dueño necesita ver **cuánto gana** con ese precio antes de publicarlo, porque el combo baja el margen.

## 4. Problema y objetivos

Problemas (verificados):
- P1. No existe un modelo de combo de venta. `Oferta`/`OfertaProducto` (`apps/api/prisma/schema.prisma:1683-1720`) aplica el mismo % o el mismo precio **a cada producto por separado**; no puede expresar «este grupo junto vale $X».
- P2. `Presentacion` (`schema.prisma:1561`) agrupa unidades **del mismo producto** (`factorConversion`), no productos distintos.
- P3. `ComboProveedor` (`schema.prisma:1884-1917`, D-DOC-11) existe, pero es para **compras**: traduce un código de proveedor a sus componentes al cargar un documento. No tiene precio de venta ni se ve en la tienda.
- P4. La pantalla de Ofertas (`_business.panel.mercaderia_.ofertas.tsx`) busca productos con un filtro de texto simple (`NewOffer`, l. 180-190) y no usa el buscador inteligente de Productos (`ListSearch` + `PRODUCT_SEARCH`).

Objetivos:
- O1. Armar y publicar un combo en menos de 1 minuto, con el buscador de Productos.
- O2. Ver, antes de guardar, precio por separado, costo, descuento, ganancia y cuántos combos alcanzan con el stock.
- O3. Que el cliente de la tienda vea el combo, el ahorro, y pague el precio del combo sin pasos extra.
- O4. Que stock, reportes, devoluciones y facturación sigan funcionando por producto, sin un caso especial.

## 5. Alcance funcional y exclusiones

En alcance (v1, según las opciones sugeridas):
- Alta, edición, pausa, reactivación y fin de combos en el panel.
- Componentes: productos activos en su unidad base, con cantidad entera o decimal según su unidad.
- Precio por **total** o por **% de descuento** (D-COMBO-05).
- Vigencia opcional con fechas (D-COMBO-07).
- Franja de combos en la tienda, botón «Agregar combo», y precio de combo en el checkout de la tienda y del chat (D-COMBO-06).
- Registro en auditoría y eventos de negocio.

Fuera de alcance v1 (con decisión o fase posterior):
- Combos en el **mostrador** (POS de Ventas): fase 2 (D-COMBO-06).
- Presentaciones (packs) como componente: fase 2 (D-COMBO-10).
- Foto propia del combo: fase 2; v1 muestra el mosaico de fotos de los componentes (D-COMBO-13).
- Combos «elegí 2 de estos 5» (componentes a elección): no pedido; queda como idea.
- Combos de proveedor (D-DOC-11): no cambian.

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso (EXISTENTE) |
|---|---|---|
| Owner, Admin | Crea, edita, pausa, reactiva y termina combos; ve costo y ganancia | `PROMOTIONS_MANAGE` (crear y cambiar, como Ofertas: `offers.controller.ts:76`); `PURCHASES_VIEW` para ver costos (`catalog/cost-visibility.ts:11`) |
| Gestor de stock | Ve combos, costos y cuántos alcanzan con el stock | `CATALOG_VIEW` + `PURCHASES_VIEW` |
| Vendedor, Asistente local | Ve combos y precios, sin costos | `CATALOG_VIEW` |
| Cliente de la tienda | Ve la franja de combos, los agrega al carrito y paga | Público (tienda) y cliente con cuenta (checkout) |
| Sistema | Arma los combos al pagar y reparte el precio entre las líneas | — |

La tab se muestra a todos los que ven Ofertas (D-COMBO-14).

## 7. Contexto del dominio y DDD

El combo pertenece al subdominio **Precios** del Catálogo, junto a Ofertas y Descuento % del producto. No es inventario: no tiene stock propio (D-COMBO-02). Es una **regla de precio** sobre un conjunto de productos.

Agregado `Combo` (PROPUESTO): raíz `Combo`, entidades `ComboComponente`. Invariantes:
- Al menos 2 unidades en total entre sus componentes (un combo de 1 unidad es una oferta).
- Cada producto aparece una sola vez (se suma la cantidad).
- Todos los componentes son del mismo negocio (cliente con alcance de empresa).
- Precio mayor que 0; % entre 1 y 90.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph CAT[Catálogo y precios]
    P[Producto]
    O[Oferta]
    C[Combo]
  end
  subgraph INV[Inventario]
    S[Stock consolidado]
  end
  subgraph CHK[Tienda y checkout]
    K[Carrito]
    CK[CheckoutPedido]
  end
  subgraph ORD[Pedidos y ventas]
    PI[PedidoItem]
    VI[VentaItem]
  end
  C -- componentes --> P
  C -- cuántos alcanzan --> S
  K -- «Agregar combo» suma productos --> K
  CK -- priceLines arma combos --> C
  CK --> PI
  PI -- sale-from-order --> VI
  PI -. comboId .-> C
```

Relaciones: Catálogo es **upstream** de Checkout (Checkout consulta combos vigentes al fijar precios, como hoy consulta ofertas con `currentOffers`). Inventario es upstream de Catálogo para el dato «cuántos alcanzan» (solo lectura).

## 9. Dependencias con otros dominios

| Dominio | Dependencia | Tipo |
|---|---|---|
| Inventario | `InventoryService.consolidatedStock` para cuántos combos alcanzan | Lectura EXISTENTE |
| Checkout | `StoreService.priceLines` (`store/store.service.ts:209`) fija el precio de cada línea en el servidor (INV-12); se agrega el paso «armar combos» | Cambio PROPUESTO |
| Ofertas | `bestLinePrice` (`offers/best-price.ts`) da el mejor precio de cada producto suelto, que el combo tiene que mejorar (D-COMBO-04) | Lectura EXISTENTE |
| Pedidos y ventas | `PedidoItem`, `VentaItem`, `sale-from-order.ts` copian `comboId` y `origenPrecio = COMBO` | Cambio PROPUESTO |
| Devoluciones | `devoluciones.service.ts:144` reembolsa `precioUnitario × cantidad`: con el precio repartido, cada componente se devuelve a lo que pagó (D-COMBO-09) | Sin cambio |
| Reportes | Reportes por producto siguen igual; un reporte por combo es PI/fase 2 | Sin cambio |
| Auditoría | `recordAudit` con acciones nuevas en `auditoria/audit-catalog.ts` | Cambio PROPUESTO |

## 10. Glosario y conceptos del negocio

| Término | Significado |
|---|---|
| Combo | Grupo de productos con cantidades que se vende junto a un precio |
| Componente | Un producto del combo y cuántas unidades lleva |
| Precio por separado | Suma de precio de lista × cantidad de cada componente |
| Costo del combo | Suma de último costo × cantidad (D-COMBO-08) |
| Descuento del combo | 1 − precio del combo / precio por separado |
| Ganancia | Precio del combo − costo del combo; el % es sobre el costo, igual que en Precios |
| Combos que alcanzan | Cuántos combos se pueden armar con el stock disponible de hoy |
| Armar combos (al pagar) | Paso del checkout que agrupa las unidades del carrito en combos completos |

## 11. Procesos AS-IS

Hoy, para vender «3 Speed + 1 vodka» más barato, el negocio puede:
1. Crear una Oferta por **precio** para cada producto (Speed a $a, vodka a $b), que rige aunque el cliente compre uno solo. No hay forma de exigir que vayan juntos.
2. Crear un **producto** «Combo Speed + vodka» con su propio stock, cargado a mano. El stock de Speed y del vodka no baja cuando se vende el combo (queda descuadrado).
3. Hacer un descuento manual en el mostrador (`descuentoItem`, D-SAL-06), que no existe en la tienda.

```mermaid
flowchart TD
  A[Quiere vender 3 Speed + 1 vodka más barato] --> B{¿Cómo?}
  B -->|Oferta por producto| C[Cada producto baja solo, aunque se compre suelto]
  B -->|Producto inventado| D[Stock propio a mano: Speed y vodka no bajan]
  B -->|Descuento manual| E[Solo en mostrador, no en la tienda]
```

## 12. Procesos TO-BE

```mermaid
flowchart TD
  A[Owner abre Gestión de Inventario › Combos] --> B[Armar combo]
  B --> C[Buscar productos con el buscador inteligente]
  C --> D[Agregar productos y cantidades]
  D --> E[La calculadora muestra precio por separado, costo y cuántos alcanzan]
  E --> F{¿Cómo fija el precio?}
  F -->|Precio total| G[Calcula el descuento]
  F -->|% de descuento| H[Calcula el precio]
  G --> I[Guardar: combo ACTIVO]
  H --> I
  I --> J[La tienda muestra el combo con el ahorro]
  J --> K[Cliente toca «Agregar combo»: los productos van al carrito]
  K --> L[Cliente paga]
  L --> M[Checkout arma los combos completos y reparte el precio entre las líneas]
  M --> N[Pedido con una línea por producto, origen COMBO]
  N --> O[El stock baja por producto, como siempre]
```

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | Estado |
|---|---|---|---|
| PR-COMBO-01 | Armar un combo | Owner, Admin | PROPUESTO |
| PR-COMBO-02 | Cambiar, pausar, reactivar o terminar un combo | Owner, Admin | PROPUESTO |
| PR-COMBO-03 | Mostrar combos en la tienda | Sistema | PROPUESTO |
| PR-COMBO-04 | Agregar un combo al carrito | Cliente | PROPUESTO |
| PR-COMBO-05 | Armar combos y fijar precios al pagar | Sistema | PROPUESTO |
| PR-COMBO-06 | Devolver un componente de un combo | Negocio | EXISTENTE (sin cambio, D-COMBO-09) |

## 14. Casos de uso y escenarios

- CU-COMBO-01 Armar «3 Speed + 1 vodka»: busca «speed» → agrega, cantidad 3; filtra por categoría Destilados → agrega el vodka; ve por separado $12.600 y costo $8.100; pone precio total $10.900 → descuento 13 %, ganancia $2.800 (35 %); guarda.
- CU-COMBO-02 Fijar por %: elige «Descuento», escribe 15 → precio $10.710.
- CU-COMBO-03 Cliente compra 2 combos: agrega el combo dos veces → 6 Speed + 2 vodka; paga → 2 combos armados, total 2 × $10.900.
- CU-COMBO-04 Cliente carga los productos sueltos: 3 Speed + 1 vodka sin tocar el combo → al pagar el combo se arma igual (D-COMBO-03).
- CU-COMBO-05 Cliente compra 4 Speed + 1 vodka → 1 combo + 1 Speed a su mejor precio suelto.
- CU-COMBO-06 Hay una oferta que deja el Speed tan barato que el combo no conviene → se cobran sueltos (D-COMBO-04).
- CU-COMBO-07 No hay stock de vodka → la tienda no muestra el combo; el panel lo marca «Sin stock para armar».
- CU-COMBO-08 Sube el precio de lista del vodka: combo por % → su precio sube solo; combo por total → el descuento crece y el panel lo recalcula.

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-COMBO-01 | Como Owner quiero armar un combo eligiendo productos con los mismos filtros de Productos | Dado que abro «Armar combo», veo el buscador de Productos con chips, categoría, marca y proveedor; al tocar «Agregar» el producto entra con cantidad 1; si ya estaba, suma 1 |
| HU-COMBO-02 | Como Owner quiero poner el precio total y ver el descuento | Al escribir el precio, el % se recalcula al instante con 1 decimal |
| HU-COMBO-03 | Como Owner quiero poner el % y ver el precio | Al escribir el %, el precio se recalcula al centavo |
| HU-COMBO-04 | Como Owner quiero ver cuánto gano | Con `PURCHASES_VIEW` veo costo, ganancia en pesos y % sobre el costo; si el precio queda debajo del costo lo veo en rojo |
| HU-COMBO-05 | Como Owner quiero saber cuántos combos puedo vender hoy | Veo «Alcanzan para N combos» con el stock disponible |
| HU-COMBO-06 | Como cliente quiero ver los combos y cuánto ahorro | En la tienda veo la franja Combos con precio, precio por separado tachado y «Ahorrás $X» |
| HU-COMBO-07 | Como cliente quiero agregar el combo con un toque | «Agregar combo» pone todos sus productos en el carrito |
| HU-COMBO-08 | Como cliente quiero pagar el precio del combo | El total del pago tiene el precio del combo por cada combo completo |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-COMBO-001 | Un combo tiene al menos 2 unidades en total y cada producto aparece una vez | PROPUESTO |
| BR-COMBO-002 | Los componentes son productos activos del negocio, en su unidad base (D-COMBO-10) | PROPUESTO |
| BR-COMBO-003 | Precio por separado = Σ precio de lista × cantidad; costo = Σ último costo × cantidad (D-COMBO-08) | PROPUESTO |
| BR-COMBO-004 | El combo guarda la forma que eligió la persona: precio total **o** % de descuento; el otro dato se calcula con los precios de lista del momento (D-COMBO-05) | PROPUESTO |
| BR-COMBO-005 | % entre 1 y 90; precio total mayor que 0. Un combo por total que hoy sale igual o más caro que por separado se marca «A revisar» y no se aplica | PROPUESTO |
| BR-COMBO-006 | Vender por debajo del costo se permite, pero se advierte y el combo se marca «A revisar» | PROPUESTO |
| BR-COMBO-007 | Rige si está ACTIVO y, si tiene fechas, entre el primer día a las 00:00 y el último a las 24:00 de Argentina (mismo criterio que `offerWindow`) | PROPUESTO |
| BR-COMBO-008 | La tienda muestra un combo solo si rige, todos sus productos están publicados, con foto y a la venta, y alcanza el stock para al menos uno | PROPUESTO |
| BR-COMBO-009 | «Agregar combo» agrega al carrito la cantidad de cada componente; el carrito sigue teniendo líneas por producto | PROPUESTO |
| BR-COMBO-010 | Al pagar, el servidor arma combos con las unidades de unidad base del pedido: primero el combo que más ahorra, tantas veces como alcancen las unidades; lo que sobra se cobra suelto (D-COMBO-03) | PROPUESTO |
| BR-COMBO-011 | Un combo solo se arma si el precio del combo es menor que la suma de los mejores precios sueltos de sus componentes para ese cliente (ofertas, descuento del producto, mayorista, fidelización). Nunca se suma a otro descuento (D5 de OR-B4-046) (D-COMBO-04) | PROPUESTO |
| BR-COMBO-012 | El precio del combo se reparte entre sus unidades en proporción al precio de lista, al centavo; si el redondeo deja centavos, se suman de a uno a las primeras unidades y la línea se parte en dos (D-COMBO-11). Con un producto por peso, su línea se redondea al centavo y el total puede diferir en un centavo | IMPLEMENTADO (borrador) |
| BR-COMBO-013 | Cada línea de un combo lleva `origenPrecio = COMBO` y `comboId`; el stock baja por producto como cualquier línea | PROPUESTO |
| BR-COMBO-014 | Cambiar un combo no cambia pedidos ya pagados: las líneas guardan su precio (INV-12) | PROPUESTO |
| BR-COMBO-015 | Crear, cambiar, pausar, reactivar y terminar queda en la auditoría con el antes y el después | PROPUESTO |
| BR-COMBO-016 | Costos y ganancia solo se muestran a quien tiene `PURCHASES_VIEW` | PROPUESTO (usa `canSeeCost`, EXISTENTE) |
| BR-COMBO-018 | Un combo se muestra y se cobra en la tienda solo si está **publicado**. Se publica al armarlo (casilla «Publicar en la tienda», marcada por defecto) o después desde «Tus combos» («Publicar en la tienda» / «Sacar de la tienda»). Los combos que ya existían quedan publicados. Pedido del Owner, 2027-01-01 | IMPLEMENTADO (PR) |
| BR-COMBO-017 | Canal v1: tienda online y pago desde el chat; el mostrador no arma combos hasta la fase 2 (D-COMBO-06) | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Dónde | Respuesta |
|---|---|---|
| Sin nombre o nombre > 80 | Front y API | 400 «Poné un nombre de hasta 80 letras» |
| Menos de 2 unidades en total | Front y API | 400 «Un combo lleva al menos 2 unidades» |
| Producto inactivo o de otro negocio | API | 404 «Producto no encontrado» |
| Cantidad no entera en un producto por unidad | API | 400 «{producto}: la cantidad va entera» |
| % fuera de 1–90 / precio ≤ 0 | Front y API | 400 |
| Último día antes del primero | Front y API | 400 «El combo termina antes de empezar» |
| Cambiar un combo TERMINADO | API | 409 «Ese combo ya terminó: armá uno nuevo» |
| Stock insuficiente al pagar | API (EXISTENTE) | 400 «Stock insuficiente…», igual que hoy |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Combo {
    +id: uuid
    +nombre: string
    +descripcion: string?
    +tipo: TipoOferta (PRECIO | PORCENTAJE)
    +precio: decimal?
    +descuentoPorcentaje: decimal?
    +estado: EstadoCombo
    +desde: datetime?
    +hasta: datetime?
    +precioPorSeparado(): decimal
    +precioVigente(): decimal
    +rige(ahora): bool
  }
  class ComboComponente {
    +productoId: uuid
    +cantidad: decimal
  }
  class Producto
  Combo "1" *-- "2..*" ComboComponente
  ComboComponente "*" --> "1" Producto
```

## 19. Modelo de datos conceptual y lógico

| Entidad | Estado | Nota |
|---|---|---|
| `Combo` | PROPUESTO | Cabecera del combo |
| `ComboComponente` | PROPUESTO | Producto y cantidad |
| `EstadoCombo` (ACTIVO, PAUSADO, TERMINADO) | PROPUESTO | Enum |
| `TipoOferta` | EXISTENTE | Se reusa para «precio total» o «porcentaje» |
| `OrigenPrecio.COMBO` | PROPUESTO | Valor nuevo del enum EXISTENTE (`schema.prisma:2828`) |
| `PedidoItem.comboId`, `VentaItem.comboId` | PROPUESTO | FK opcional a `Combo` |
| `CheckoutPedido.lineas[].comboId` | PROPUESTO | Campo nuevo dentro del JSON EXISTENTE |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Combo : tiene
  Combo ||--|{ ComboComponente : lleva
  Producto ||--o{ ComboComponente : "es componente"
  Combo ||--o{ PedidoItem : "precio de"
  Combo ||--o{ VentaItem : "precio de"
  Combo {
    uuid id PK
    uuid businessId FK
    string nombre
    string descripcion "nullable"
    enum tipo "TipoOferta"
    decimal precio "18,2 nullable; PRECIO"
    decimal descuentoPorcentaje "5,2 nullable; PORCENTAJE"
    enum estado "ACTIVO PAUSADO TERMINADO"
    datetime desde "nullable"
    datetime hasta "nullable; exclusivo"
    datetime terminadoEn "nullable"
    uuid usuarioId "nullable"
    datetime createdAt
    datetime updatedAt
  }
  ComboComponente {
    uuid id PK
    uuid businessId FK
    uuid comboId FK
    uuid productoId FK
    decimal cantidad "18,4; unidad base"
  }
  PedidoItem {
    uuid comboId FK "nullable, nuevo"
  }
  VentaItem {
    uuid comboId FK "nullable, nuevo"
  }
```

Diccionario (PROPUESTO): `Combo.precio` solo con `tipo = PRECIO`; `Combo.descuentoPorcentaje` solo con `tipo = PORCENTAJE` (CHECK en la migración). `ComboComponente` único por (`comboId`, `productoId`). Todas las FK compuestas con `businessId`, `onDelete: Restrict`, como el resto del esquema.

## 21. Estados y transiciones

```mermaid
stateDiagram-v2
  [*] --> ACTIVO: Guardar (Owner/Admin)
  ACTIVO --> PAUSADO: Pausar
  PAUSADO --> ACTIVO: Reactivar
  ACTIVO --> TERMINADO: Terminar
  PAUSADO --> TERMINADO: Terminar
  TERMINADO --> [*]
```

| Transición | Actor | Condición | Efecto | Evento |
|---|---|---|---|---|
| → ACTIVO | `PROMOTIONS_MANAGE` | Pasa BR-001..005 | Rige según fechas | `ComboCreado` |
| ACTIVO → PAUSADO | `PROMOTIONS_MANAGE` | — | Deja de mostrarse y de armarse | `ComboPausado` |
| PAUSADO → ACTIVO | `PROMOTIONS_MANAGE` | Componentes siguen activos | Vuelve a regir | `ComboReactivado` |
| → TERMINADO | `PROMOTIONS_MANAGE` | — | Final; no se edita más | `ComboTerminado` |
| Editar | `PROMOTIONS_MANAGE` | No TERMINADO | Nuevos componentes o precio | `ComboEditado` |

«Programado», «Vencido», «Sin stock» y «A revisar» no son estados guardados: se calculan al leer (como `offerState`).

## 22. Arquitectura C4

```mermaid
C4Context
  title Combos — contexto
  Person(owner, "Owner / Admin", "Arma combos")
  Person(cliente, "Cliente", "Compra en la tienda")
  System(wapsell, "Wapsell", "Panel, tienda y API")
  System_Ext(mp, "Mercado Pago", "Cobra el checkout")
  Rel(owner, wapsell, "Gestión de Inventario › Combos")
  Rel(cliente, wapsell, "Tienda › Combos, carrito, pago")
  Rel(wapsell, mp, "Preferencia de pago con el total ya con combos")
```

```mermaid
C4Container
  title Combos — contenedores
  Container(panel, "Panel (Remix)", "React Router", "_business.panel.mercaderia_.combos.tsx")
  Container(tienda, "Tienda (Remix)", "React Router", "_customer.tienda_.$slug.tsx")
  Container(api, "API (NestJS)", "Node", "combos/, store/, offers/")
  ContainerDb(db, "PostgreSQL", "Prisma", "Combo, ComboComponente, PedidoItem.comboId")
  Rel(panel, api, "/combos")
  Rel(tienda, api, "/tienda/:slug/combos, checkout")
  Rel(api, db, "cliente con alcance de empresa")
```

```mermaid
C4Component
  title API — componentes de Combos
  Component(ctrl, "CombosController", "NestJS", "CRUD y estados")
  Component(price, "combo-price.ts", "puro", "totales, reparto al centavo, armado de combos")
  Component(current, "currentCombos()", "lectura", "combos que rigen")
  Component(store, "StoreService.priceLines", "existente", "agrega el paso de armar combos")
  Component(pub, "PublicStoreController", "existente", "GET combos de la tienda")
  Rel(ctrl, price, "usa")
  Rel(store, current, "lee")
  Rel(store, price, "arma y reparte")
  Rel(pub, current, "lee")
```

## 23. Arquitectura backend

- Módulo nuevo `apps/api/src/combos/` (PROPUESTO): `combos.controller.ts`, `combo-price.ts` (puro, con tests), `current-combos.ts`, `dto/`.
- `StoreService.priceLines` (EXISTENTE) recibe los combos que rigen y, después de calcular el mejor precio suelto de cada producto, llama a `armarCombos()`; devuelve líneas partidas con `comboId` y `origenPrecio = COMBO`.
- `sale-from-order.ts` copia `comboId` (EXISTENTE, +1 campo).
- Todo se lee con `CompanyScopedPrismaService.forCompany` (aislamiento multi-tenant EXISTENTE).

## 24. APIs, DTOs y contratos

| Método y ruta | Permiso | Cuerpo / respuesta | Estado |
|---|---|---|---|
| `GET /combos?estado=&q=` | `CATALOG_VIEW` | `ComboRow[]` (costos solo con `PURCHASES_VIEW`) | PROPUESTO |
| `POST /combos` | `PROMOTIONS_MANAGE` | `ComboInput` → `ComboRow` | PROPUESTO |
| `PUT /combos/:id` | `PROMOTIONS_MANAGE` | `ComboInput` → `ComboRow` | PROPUESTO |
| `POST /combos/:id/pausar` · `/reactivar` · `/terminar` | `PROMOTIONS_MANAGE` | — → `ComboRow` | IMPLEMENTADO |
| `POST /combos/:id/publicar` · `/despublicar` | `PROMOTIONS_MANAGE` | — → `ComboRow` (BR-COMBO-018) | IMPLEMENTADO |
| `GET /tienda/:slug/combos` | Público | `StoreCombo[]` | PROPUESTO |

```ts
type ComboInput = {
  nombre: string;                  // 1..80
  descripcion?: string | null;     // ..300
  tipo: 'PRECIO' | 'PORCENTAJE';
  precio?: number;                 // PRECIO
  descuentoPorcentaje?: number;    // PORCENTAJE, 1..90
  desde?: string | null;           // YYYY-MM-DD
  hasta?: string | null;
  componentes: Array<{ productoId: string; cantidad: number }>; // 1..20 productos
};

type ComboRow = {
  id: string; nombre: string; descripcion: string | null;
  tipo: 'PRECIO' | 'PORCENTAJE'; precio: string; descuentoPorcentaje: number;
  estado: 'ACTIVO' | 'PAUSADO' | 'TERMINADO';
  vigencia: 'rige' | 'programado' | 'vencido' | 'pausado' | 'terminado';
  desde: string | null; hasta: string | null;
  precioPorSeparado: string; ahorro: string;
  costo?: string; ganancia?: string; gananciaPorcentaje?: number | null; // PURCHASES_VIEW
  alcanzan: number;               // combos con el stock de hoy
  aRevisar: string[];             // motivos: 'mas-caro', 'bajo-costo', 'producto-inactivo'
  componentes: Array<{ productoId: string; nombre: string; codigo: string; cantidad: number;
    unidadBase: string; precio: string; costo?: string; disponible: number; foto: string | null }>;
};

type StoreCombo = {
  id: string; nombre: string; descripcion: string | null;
  precio: string; precioPorSeparado: string; ahorro: string; descuentoPorcentaje: number;
  alcanzan: number;
  componentes: Array<{ productoId: string; nombre: string; cantidad: number; precio: string; foto: string | null }>;
};
```

## 25. Eventos de dominio e integración

| Evento | Cuándo | Payload mínimo | Registro v1 |
|---|---|---|---|
| `CatalogComboCreated` | Guardar un combo nuevo | comboId, componentes, tipo, precio/% | `recordAudit` `COMBO_CREADO` |
| `CatalogComboUpdated` | Editar | antes/después | `COMBO_EDITADO` |
| `CatalogComboPaused` / `Reactivated` / `Ended` | Cambio de estado | comboId, estado anterior/nuevo | `COMBO_PAUSADO`, `COMBO_REACTIVADO`, `COMBO_TERMINADO` |
| `CheckoutComboApplied` | Al abrir un checkout con combos | checkoutId, comboId, veces, ahorro | Líneas con `comboId` (se deriva al leer) |

En v1 los eventos se registran como filas de auditoría (el mismo mecanismo que Ofertas). La publicación al outbox de PI (`ProcessOutbox`, D2 de Process Platform) queda para cuando Catálogo emita eventos (no emite hoy).

## 26. Arquitectura frontend

- Ruta nueva `apps/wapsell-remix/app/routes/_business.panel.mercaderia_.combos.tsx` con `handle.pageHeader`.
- Tab «Combos» en `AppShell.tsx` (grupo `inventario`), después de Ofertas, icono `Boxes` de lucide.
- Utilidades `app/utils/combos.ts` (tipos, cálculo espejo del servidor para la calculadora, textos).
- El buscador reusa `ListSearch` y `PRODUCT_SEARCH` (EXISTENTES, SSD-SRC-001) contra `/catalogo/productos/buscar`.
- Tienda: franja `StoreCombos` en `_customer.tienda_.$slug.tsx`; el botón agrega con los helpers del carrito EXISTENTES (`addToCart`, `saveStoreCart`).

## 27. Especificación de vistas y navegación

```mermaid
flowchart LR
  T[Tab Combos · COMBO-V01] -->|Armar combo| A[COMBO-V02 Armar]
  T -->|Elegir fila| D[Detalle en el panel derecho]
  D -->|Editar| A
  A -->|Guardar| T
  S[Tienda · COMBO-V03] -->|Agregar combo| K[Carrito EXISTENTE]
  K -->|Pagar| P[COMBO-V04 Resumen del pago]
```

### COMBO-V01 — Combos (listado y detalle)

| Campo | Especificación |
|---|---|
| Objetivo | Ver todos los combos, su estado, precio, ahorro, ganancia y si alcanzan con el stock |
| Proceso | PR-COMBO-02 |
| Actor | Todos los que ven Ofertas; acciones solo `PROMOTIONS_MANAGE` |
| Entrada | Sidebar › Gestión de Inventario › tab Combos (`/panel/mercaderia/combos`) |
| Layout | `ws-page ws-page--wide`; `PageHeader` (eyebrow «Gestión de Inventario», título «Combos», lead de una línea, acción «Armar combo»); tabs; `KpiCards` (4); `ws-workspace` 7+5 |
| KPIs | Combos activos (`blue`), Sin stock para armar (`red`), A revisar (`yellow`), Pausados (`neutral`). Cada tarjeta filtra la lista |
| Filtros | `FilterBar`: búsqueda por nombre o producto; select Estado (Activos, Pausados, Terminados, Todos) |
| Tabla | Combo (nombre + productos), Precio (`is-num`), Ahorro (`is-num`, % y $), Ganancia (solo `PURCHASES_VIEW`), Alcanzan, Estado (`StatusPill`: Rige `success`, Programado `secondary`, Pausado `muted`, Vencido `muted`, Terminado `muted`, A revisar `warning`); fila seleccionada `is-selected` |
| Detalle (derecha) | Nombre, estado, productos con cantidad, precio suelto y stock; Por separado, Precio del combo, Ahorro, Costo, Ganancia, Alcanzan; motivos «A revisar»; acciones Editar, Pausar/Reactivar, Terminar (confirmación) |
| Estados | Carga: `aria-busy`; vacío: `.ws-empty` «Todavía no armaste combos. Tocá «Armar combo» para el primero»; error parcial: `.ws-alert` con `settle()`; éxito: `ResultNote` |
| Endpoints | `GET /combos`, `POST /combos/:id/pausar|reactivar|terminar` |
| Responsive | < 1280 el detalle va debajo; < 1024 tabla con scroll dentro de `.ws-table-wrap` |
| Aceptación | Se ve el combo recién creado primero; un VENDEDOR no ve Ganancia ni botones |

Flujo «Pausar»: Tocar Pausar → (sin validación front) → `POST /combos/:id/pausar` → BR estado ≠ TERMINADO → update + auditoría → 200 `ComboRow` → `ResultNote` «Combo pausado: la tienda deja de mostrarlo» → evento `CatalogComboPaused`.

### COMBO-V02 — Armar o editar combo

| Campo | Especificación |
|---|---|
| Objetivo | Elegir productos y cantidades y fijar el precio |
| Proceso | PR-COMBO-01 |
| Actor | `PROMOTIONS_MANAGE` |
| Entrada | «Armar combo» (`?armar=1`) o «Editar» (`?editar=<id>`) en la misma ruta |
| Layout | Mismo `PageHeader` y KPIs ocultos; `ws-workspace`: izquierda **Buscar productos** (`ListSearch` con `PRODUCT_SEARCH`, resultados con foto, precio, stock y botón «Agregar»); derecha **Tu combo** |
| Tu combo | Nombre; lista de productos con cantidad (−/+ y campo), precio suelto × cantidad, quitar; calculadora: «Por separado», «Costo» (con permiso); selector «Precio total» / «Descuento %» y su campo; resultado: «Descuento» o «Precio», «Ahorro del cliente», «Ganancia» (pesos y %), «Alcanzan para N combos»; fechas opcionales; descripción opcional; Guardar y Cancelar |
| Validaciones | BR-COMBO-001, -005; botón Guardar deshabilitado hasta que haya nombre, ≥ 2 unidades y precio válido |
| Avisos | Rojo si la ganancia es negativa («Vendés por debajo del costo»); amarillo si el precio ≥ por separado («Así no conviene: el cliente paga lo mismo o más») |
| Estados | El buscador cambia la dirección (`?q=…&categoria=…`) y mantiene el combo en memoria; «Cancelar» pide confirmar si hay cambios |
| Endpoints | `GET /catalogo/productos/buscar` (EXISTENTE), `POST /combos`, `PUT /combos/:id` |
| Aceptación | HU-COMBO-01..05 |

Flujo «Guardar»: Tocar Guardar → validación front → `POST /combos` → BR-001..005 + productos del negocio → insert en transacción + auditoría → 201 `ComboRow` → vuelve a V01 con el combo seleccionado y `ResultNote` «Combo «X» guardado» → evento `CatalogComboCreated`.

### COMBO-V03 — Tienda: franja Combos

| Campo | Especificación |
|---|---|
| Objetivo | Que el cliente vea los combos y los agregue con un toque |
| Actor | Cliente (sin cuenta también) |
| Entrada | Página de la tienda, arriba de los productos, solo si hay combos que cumplen BR-COMBO-008 |
| Layout | Título «Combos»; tarjetas en fila con scroll horizontal: mosaico de hasta 4 fotos, nombre, «3 × Speed · 1 × Vodka», precio grande, precio por separado tachado, «Ahorrás $X»; botón «Agregar combo» |
| Acción | Agrega cada componente al carrito local (y al de la cuenta si hay sesión) con los helpers EXISTENTES; aviso «Combo agregado al carrito» |
| Endpoints | `GET /tienda/:slug/combos` |
| Accesibilidad | Botón con nombre «Agregar combo {nombre}»; fotos decorativas con `alt=""` |
| Aceptación | HU-COMBO-06, -07 |

### COMBO-V04 — Resumen del pago

El resumen del checkout (EXISTENTE) muestra las líneas que devolvió el servidor; las líneas con `comboId` se agrupan bajo «Combo {nombre}» con el ahorro. El total es el del servidor. Aceptación: HU-COMBO-08.

```mermaid
journey
  title Cliente compra un combo
  section Tienda
    Ve la franja Combos: 4: Cliente
    Toca Agregar combo: 5: Cliente
  section Carrito
    Ve los productos del combo: 4: Cliente
  section Pago
    Ve «Combo 3 Speed + vodka, ahorrás $X»: 5: Cliente
    Paga con Mercado Pago: 4: Cliente
```

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Vacio: sin combos
  Cargando --> Lista: con combos
  Cargando --> Error: la API no respondió
  Lista --> Armando: Armar / Editar
  Armando --> Lista: Guardar ok
  Armando --> Armando: error de validación
```

```mermaid
sequenceDiagram
  participant U as Owner
  participant P as Panel (Remix)
  participant A as API /combos
  participant D as PostgreSQL
  U->>P: Guardar combo
  P->>P: valida nombre, ≥2 unidades, precio
  P->>A: POST /combos
  A->>D: productos del negocio (forCompany)
  A->>D: tx: insert Combo + ComboComponente + auditoría
  A-->>P: 201 ComboRow
  P-->>U: lista con el combo y «guardado»
```

## 28. Integración con Process Intelligence & Data Mining

### A. Captura de eventos
`CatalogComboCreated`, `CatalogComboUpdated`, `CatalogComboPaused`, `CatalogComboReactivated`, `CatalogComboEnded`, `CheckoutComboApplied`.

### B. Contrato canónico
| Campo | Valor |
|---|---|
| `tenant_id` | `businessId` |
| `process_id` | `CAT-COMBO` (ciclo del combo) / `CHK` (el pago, proceso EXISTENTE) |
| `process_instance_id` | `comboId` / `checkoutId` |
| `process_version` | `1` |
| `activity_id` | `crear`, `editar`, `pausar`, `reactivar`, `terminar`, `aplicar` |
| `event_id` | id de la fila de auditoría |
| `entity_type` / `entity_id` | `Combo` / `comboId` |
| `previous_state` / `current_state` | estados de §21 |
| `occurred_at` / `recorded_at` | hora del cambio / hora de la fila |
| `actor_id` | `usuarioId` (null en `aplicar`) |
| `correlation_id` | `comboId` |
| `causation_id` | `checkoutId` en `aplicar` |
| `result` | `ok` |
| `source` | `api.combos` / `api.store` |

Los logs técnicos y las métricas de infraestructura no son eventos de proceso.

### C. Casos de análisis
Duración de cada combo (creado → terminado); combos vendidos por día, por canal y por combo; tasa de «Agregar combo» → pago; combos que se arman solos (el cliente cargó los productos sueltos) contra los agregados con el botón; ahorro total entregado y ganancia resignada; combos pausados por falta de stock; variantes (combos editados muchas veces).

### D. Data Mining
Asociación de productos que se compran juntos para **sugerir combos** (canasta de mercado); predicción de combos sin stock el fin de semana; detección de combos que venden a pérdida. Son asociaciones, no causas. Nada de puntajes sobre personas (antecedente D-CASH-20).

### E. Process Mining
Discovery del ciclo del combo con la auditoría; conformance contra el BPMN de §40 (por ejemplo, combos que se venden estando «A revisar»); cuellos de botella: combos creados y nunca vendidos.

### F. Visualización
En la pantalla de Combos solo el dato operativo (alcanzan, a revisar). Los análisis (canasta, ahorro entregado) van en el módulo transversal de PI/Reportes.

### G. Gobierno de datos
Idempotencia: la auditoría se escribe en la misma transacción que el cambio; el checkout tiene su propia idempotencia EXISTENTE (`checkout:<id>`). Retención: la de auditoría. Multi-tenant: `businessId` en todo. Versionado: `process_version`. Outbox: cuando Catálogo emita a `ProcessOutbox`, se reprocesa desde la auditoría.

## 29. Seguridad y aislamiento multi-tenant

- Todo se lee y escribe con `forCompany(businessId)`; un `productoId` de otro negocio da 404.
- El precio lo fija el servidor (INV-12); la tienda nunca manda precios ni `comboId`.
- Los costos se ocultan sin `PURCHASES_VIEW` (`hideCost`, EXISTENTE).
- El endpoint público de la tienda solo expone productos publicados.

## 30. Integridad transaccional y concurrencia

- Crear y editar: una transacción (cabecera + reemplazo de componentes + auditoría).
- Editar usa `updatedAt` como control optimista: el panel manda el `updatedAt` leído; si cambió, 409 «Alguien cambió este combo; recargá».
- El checkout congela líneas y precios en `CheckoutPedido.lineas` (EXISTENTE); un combo editado después no cambia lo que ya se está pagando.
- El reparto al centavo garantiza Σ líneas = precio × veces (test de propiedad).

## 31. Auditoría y trazabilidad

Acciones nuevas en `audit-catalog.ts`, tema `precios`: `COMBO_CREADO` «Armó un combo», `COMBO_EDITADO` «Cambió un combo», `COMBO_PAUSADO`, `COMBO_REACTIVADO`, `COMBO_TERMINADO`. Cada línea de pedido y venta guarda `comboId`.

## 32. Observabilidad y métricas

Log de `priceLines` con `combosAplicados` y `ahorro` por checkout (sin datos del cliente). Métrica: tiempo de `priceLines` con combos (objetivo < 50 ms extra con 50 combos activos).

## 33. Requisitos no funcionales

- Hasta 200 combos por negocio y 20 productos por combo.
- `GET /combos` < 300 ms con 200 combos.
- Armado de combos en el checkout: orden O(combos × componentes), sin consultas por combo.

## 34. Testing y estrategia QA

- Unitarios de `combo-price.ts`: totales, % ↔ precio, reparto al centavo (Σ exacta, líneas partidas), armado greedy, combo que no conviene, sobrantes, unidades de presentaciones que no cuentan.
- Controlador: permisos (`PROMOTIONS_MANAGE`), aislamiento (producto de otro negocio), validaciones, costos ocultos.
- `priceLines`: pedido con combo y sobrante; combo más caro que la oferta; dos combos que compiten por un producto.
- Front: utilidades de la calculadora (vitest).
- E2E (fase posterior): armar combo → tienda → pagar en el sandbox.

## 35. Criterios UAT

1. Armo «3 Speed + 1 vodka» con el buscador, pongo un precio y veo el descuento y la ganancia.
2. Cambio a «Descuento %» y veo el precio.
3. Guardo; el combo aparece en la lista con su estado y cuántos alcanzan.
4. En la tienda veo el combo con el ahorro y lo agrego.
5. Pago y el total tiene el precio del combo; el pedido muestra una línea por producto.
6. El stock de Speed baja 3 y el del vodka 1.
7. Pauso el combo y la tienda deja de mostrarlo.

## 36. Migración y compatibilidad

Migración aditiva: 2 tablas, 1 enum, 1 valor de enum (`OrigenPrecio.COMBO`), 2 columnas nulas con FK. Sin datos que mover. Las líneas viejas tienen `comboId` nulo. El merge a `main` corre la migración en producción (despliegue automático): queda como último paso, con el sí del Owner.

## 37. Riesgos y decisiones pendientes

Riesgos: R1 el cliente no entiende por qué el carrito muestra precios sueltos hasta el pago (mitiga: aviso «El precio del combo se aplica al pagar» en el carrito); R2 combos que compiten por un mismo producto (mitiga: greedy por ahorro, determinista); R3 inflación: combos por total quedan viejos (mitiga: D-COMBO-05 y el aviso «A revisar»).

Cada decisión trae tres opciones y la sugerida. **Todas PENDIENTES.** El PR de implementación sigue la sugerida.

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-COMBO-01 | ¿Dónde va la solapa? | Tab **Combos** en Gestión de Inventario, al lado de Ofertas (`/panel/mercaderia/combos`) | Una sección dentro de la tab Ofertas | Un tipo de producto dentro de Productos | **A**: es lo que pidió («aparte de ofertas») y cada tab abre su pantalla (panel-layout §6.2) |
| D-COMBO-02 | ¿Qué es un combo para el sistema? | Un precio para un grupo de productos; sin stock propio; al venderse, cada producto sale como su línea y baja su stock | Un producto «kit» con código propio cuyo stock se explota al venderlo | Un producto armado físicamente, con stock propio que se arma descontando componentes | **A**: stock, reportes, devoluciones y facturación siguen por producto; mismo criterio que D-DOC-11. C sirve si un día arman cajas físicas (picadas) |
| D-COMBO-03 | ¿Cuándo se cobra el precio del combo? | Al pagar, el servidor arma los combos que se completan, aunque el cliente haya cargado los productos sueltos | Solo si el cliente tocó «Agregar combo» (una línea «combo» en el carrito) | Solo con un cupón | **A**: no cambia el carrito ni su base de datos, y el cliente siempre paga lo más barato. B obliga a cambiar carrito, línea y checkout |
| D-COMBO-04 | ¿Cómo convive con ofertas y otros descuentos? | El combo se arma solo si el cliente paga menos que la suma de los mejores precios sueltos; nunca se suma a otro descuento | El combo siempre gana | El combo se suma a las ofertas | **A**: respeta D5 de OR-B4-046 («nunca se suman, gana el más bajo») |
| D-COMBO-05 | ¿Qué se guarda cuando cambian los precios de lista? | Lo que eligió la persona: precio total **o** %; el otro se recalcula | Siempre el precio total | Siempre el % | **A**: por total el cliente ve un precio fijo; por % el combo sigue la inflación. El panel avisa si uno por total queda más caro que suelto |
| D-COMBO-06 | ¿En qué canales? | v1 tienda online y pago desde el chat; el mostrador en la fase 2 | Todos ya, incluido el POS | Solo la tienda online | **A**: es lo que pidió («para vender a la tienda») y el chat usa el mismo checkout; el POS está congelado hasta después del lanzamiento (panel-layout §9) |
| D-COMBO-07 | ¿Vigencia? | Fechas opcionales + pausar y reactivar | Siempre con fechas, como Ofertas | Sin fechas, solo activo o pausado | **A**: hay combos de todo el año y combos de fin de semana |
| D-COMBO-08 | ¿Qué costo se usa? | Último costo (`Producto.costo`), como la tab Precios | Costo promedio (`costoPromedio`) | Mostrar los dos | **A**: coincide con Precios («último costo más tu ganancia») |
| D-COMBO-09 | Devolución de un solo producto del combo | Se devuelve al precio que pagó dentro del combo | Se recalcula el combo entero y se descuenta el ahorro perdido | El combo solo se devuelve entero | **A**: funciona hoy sin cambios (`devoluciones.service.ts:144`) |
| D-COMBO-10 | ¿Packs (presentaciones) como componente? | v1 solo unidad base; packs en la fase 2 | Permitirlos ya | Nunca | **A**: un pack ya es un precio propio; mezclarlo complica el armado |
| D-COMBO-11 | ¿Cómo se reparte el precio entre las líneas? | Proporcional al precio de lista, al centavo | Proporcional al costo | Todo el descuento en el producto más caro | **A**: cada producto conserva su peso y la devolución es justa |
| D-COMBO-12 | ¿Cuándo se muestra en la tienda? | Si rige, sus productos están publicados con foto y alcanza el stock para uno | Siempre que rija, con «sin stock» | Solo si alcanza para 5 o más | **A**: la tienda no ofrece lo que no puede vender (regla del 2026-12-25 sobre fotos) |
| D-COMBO-13 | Foto del combo | v1 mosaico con las fotos de sus productos; foto propia en la fase 2 | Foto propia obligatoria | Las dos ya | **A**: no suma trabajo para publicar |
| D-COMBO-14 | ¿Quién ve y quién cambia? | Lo ven todos los que ven Ofertas; lo cambian Owner y Admin (`PROMOTIONS_MANAGE`); costos con `PURCHASES_VIEW` | Solo Owner | Owner, Admin y Gestor de stock | **A**: mismo criterio que Ofertas |

## 38. Matriz de trazabilidad

| Requisito | Regla | Vista | Endpoint | Test | Estado |
|---|---|---|---|---|---|
| HU-COMBO-01 | BR-001, -002 | V02 | `/catalogo/productos/buscar`, `POST /combos` | `combos.controller.spec` | PROPUESTO |
| HU-COMBO-02/03 | BR-004, -005 | V02 | `POST/PUT /combos` | `combo-price.spec`, `combos.spec` (front) | PROPUESTO |
| HU-COMBO-04 | BR-003, -006, -016 | V01, V02 | `GET /combos` | `combos.controller.spec` | PROPUESTO |
| HU-COMBO-05 | BR-008 | V01, V02 | `GET /combos` | `combo-price.spec` | PROPUESTO |
| HU-COMBO-06/07 | BR-008, -009 | V03 | `GET /tienda/:slug/combos` | — | PROPUESTO |
| HU-COMBO-08 | BR-010..014 | V04 | checkout EXISTENTE | `combo-price.spec`, `store.service` | PROPUESTO |

## 39. Diagramas de secuencia

```mermaid
sequenceDiagram
  participant C as Cliente
  participant T as Tienda (Remix)
  participant A as API (StoreService)
  participant D as PostgreSQL
  C->>T: Agregar combo
  T->>T: suma 3 Speed + 1 vodka al carrito
  C->>T: Pagar
  T->>A: abrir checkout (productos y cantidades)
  A->>D: productos, stock, ofertas, combos que rigen
  A->>A: mejor precio suelto de cada producto (bestLinePrice)
  A->>A: armarCombos (greedy por ahorro, BR-010/011)
  A->>A: repartir precio al centavo (BR-012)
  A->>D: CheckoutPedido con líneas (comboId, COMBO)
  A-->>T: checkout con total
  T-->>C: resumen con «Combo …, ahorrás $X»
```

## 40. BPMN 2.0 y diagramas complementarios

- [`SSD-CAT-COMBO-001-bpmn/COMBO-armar-y-vender.bpmn`](SSD-CAT-COMBO-001-bpmn/COMBO-armar-y-vender.bpmn): modelo **conceptual** (no ejecutable) del ciclo: armar el combo en el panel → publicarse en la tienda → agregar → pagar → armar combos → pedido.
