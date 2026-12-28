# SSD-CHK-001 — Carrito y checkout: del carrito abierto al pedido pagado

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CHK-001. El archivo conserva el nombre `SPEC-CHK-001_Cart_Checkout_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.4 (decisiones aprobadas) — sucede a 0.3 |
| Estado | **DRAFT**. D-CHK-02 **APROBADA** (opción A, OR-B4-063, Owner 2026-12-23); D-CHK-01 y D-CHK-03..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-005, ADR-006, ADR-007, OR-B4-014, OR-B4-029, OR-B4-030, OR-B4-046 (regla 3), OR-B4-051, OR-B4-053, OR-B4-054 (envío y retiro, Owner 2026-11-27) y OR-B4-055 (todo pedido online se paga antes de existir) |
| Fecha | 2026-12-23 |
| Dominio | Cart & Checkout |
| Se usa en | **App Cliente** (tienda) y, desde el chat, el carrito que arma el negocio |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | CAT (precio y presentaciones), INV (disponible), CUS (cliente), IAM (sesión del cliente y comprador), PAY (Mercado Pago), ORD (pedido), MSG (carrito del chat), negocio (pedidos pausados, CUIT, envío) |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19; «Tu carrito», 2026-12-23 |
| BPMN | [`SSD-CHK-001-bpmn/`](SSD-CHK-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (carrito por cliente y negocio, precio en el servidor, checkout congelado de 30 minutos, pago con Mercado Pago antes del pedido, envío y retiro, direcciones del comprador, seguimiento), 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-CHK-01..09` |
| 0.3 | 2026-12-23 | «Tu carrito» con todas las tiendas y el «+» en las tarjetas (OR-B4-063): D-CHK-02 pasa a **APROBADA** (A). P-CHK-11, UC-CHK-08..10, BR-CHK-016..020, §24.1, §26, CHK-V05, §34, UAT-CHK-015..017 y R-CHK-03 resuelto |
| 0.4 | 2026-12-28 | El Owner aprueba D-CHK con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC): 01 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO (o FUERA DEL MVP, DESCARTADO o EXISTENTE donde la opción lo dice) |

## 2. Resumen ejecutivo

Carrito y checkout responde tres preguntas: **qué quiere comprar el cliente**, **cuánto le sale de verdad** y **cuándo eso se vuelve un pedido**.

Analogía: el carrito es el changuito que se llena tranquilo; el checkout es la caja, donde se congelan los precios y el envío; y el pedido recién existe cuando el pago pasó.

Dónde está hoy (verificado en `26c3d9f`):
- **Carrito** (`Cart`), uno por cliente y negocio, con ítems por producto y presentación; crece libremente y valida disponible al agregar.
- **Precio en el servidor:** nunca se toma del pedido del cliente; compiten descuento del producto, oferta, mayorista y fidelización, y gana el menor (OR-B4-051).
- **Checkout congelado** (`CheckoutPedido`): líneas con precio y origen, total, envío o retiro, y 30 minutos para pagar (OR-B4-055).
- **Pago antes del pedido:** con Mercado Pago aprobado, el checkout se vuelve un pedido `RECIBIDO` una sola vez, aunque haya vencido (el cliente ya pagó). El viejo pedido sin cuenta ni pago responde 410.
- **Envío y retiro** (OR-B4-054): retiro en el local o envío dentro del radio, a $ 2.500 + $ 500 por km en línea recta (el negocio puede subirlo, nunca bajarlo), calculado por el servidor.
- **Direcciones del comprador:** hasta 10, en su cuenta universal; una cuenta solo de tienda escribe la dirección para ese pedido.
- **Desde el chat:** el negocio arma el carrito del cliente y le manda el link de pago (`canalOrigen = messaging`).
- **«Tu carrito»** (`/carrito`, OR-B4-063): junta lo elegido en todas las tiendas, cada una con su subtotal y su pago. Se llena con el «+» de las tarjetas, sin entrar a la tienda y sin cuenta.
- **Huecos:** abrir el checkout no es idempotente (un doble toque crea dos); el carrito no vence ni se marca abandonado; sin cupones; sin eventos de dominio.

## 3. Contexto del negocio

El comercio chico no quiere pedidos fantasma: OR-B4-055 decidió que todo pedido online se paga antes de existir. El cliente arma su carrito sin apuro y paga cuando cierra; el negocio recibe solo pedidos pagos y tiene 3 minutos para aceptarlos (ORD).

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-CHK-01 | Que el cliente pague lo que vio | Precio congelado en el checkout; calculado por el servidor |
| O-CHK-02 | Que no haya pedidos sin pagar | Todo pedido online nace de un checkout pagado |
| O-CHK-03 | Que un pago no cree dos pedidos | `@@unique([businessId, pedidoId])` y clave `checkout:<id>` |
| O-CHK-04 | Que el envío no lo ponga el cliente | Costo calculado en el servidor |
| O-CHK-05 | Medir el abandono | Carritos y checkouts sin pagar (D-CHK-01) |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- carritos por cliente y negocio (`EXISTENTE`), cantidades (`EXISTENTE`, con las reglas de unidad de CAT);
- cotización (`EXISTENTE`: precio por unidad para el cliente, OR-B4-053);
- promociones (`EXISTENTE` vía `best-price.ts`; cupones `no existen`, D-CHK-07);
- validaciones (`EXISTENTE`: publicado, activo, disponible, presentación, pedidos pausados, CUIT, envío);
- snapshot (`EXISTENTE`: `CheckoutPedido.lineas`);
- idempotency key (`EXISTENTE` al cerrar el pago; `no existe` al abrir el checkout: D-CHK-03);
- expiración (`EXISTENTE`: checkout de 30 minutos; carrito sin vencimiento, D-CHK-01).

**Excluye:**
- el cobro y la conciliación (PAY, SSD-PAY-001);
- el pedido desde que nace (ORD, SSD-ORD-001);
- el stock y su reserva (INV), que empieza cuando el negocio confirma el pedido;
- el carrito que arma el vendedor en el mostrador (SAL).

## 6. Actores, roles y permisos

| Actor | Qué hace |
|---|---|
| Cliente con sesión en la tienda | Carrito, checkout, pago, direcciones, sus pedidos (`CUSTOMER_POLICY`) |
| Visitante | Ve la tienda, los productos y el seguimiento de un pedido por su id (`@Public`) |
| Vendedor (chat) | Arma el carrito del cliente (`MESSAGING_USE` + `SALES_CREATE`) y crea el checkout del chat |
| Sistema | Vence checkouts, crea el pedido al aprobar el pago |

| Permiso | Para qué |
|---|---|
| `CUSTOMER_POLICY` | Carrito, checkout, pago, direcciones, mis pedidos, mis compras (OR-B4-029, 030) |
| `@Public` | Tienda, catálogo, producto, foto, jerarquía, envío, sugerencias, seguimiento |
| `ORDERS_VIEW` | El equipo ve los pedidos que salen de aquí (ORD) |

## 7. Contexto del dominio y DDD

Subdominio **central** para la venta online. Lenguaje: carrito, ítem, presentación, checkout, congelado, vence, pagar, retiro, envío, radio, dirección, seguimiento.

v0.1 decía «Cart/Checkout es owner del carrito y del snapshot; no es owner de stock ni de saldos de pago». El AS-IS lo cumple: el disponible se lee de INV y el pago es de PAY; el pedido lo crea `StoreService.closeCheckout` en ORD.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CHK["Carrito y checkout (CHK)<br/>Cart, CartItem, CheckoutPedido"]
  CAT["Catálogo (CAT)<br/>best-price, presentaciones"]
  INV["Inventario (INV)<br/>disponible"]
  CUS["Clientes (CUS)<br/>nivel, mayorista"]
  IAM["IAM<br/>sesión del cliente, comprador, direcciones"]
  PAY["Pagos (PAY)<br/>Mercado Pago"]
  ORD["Pedidos (ORD)"]
  MSG["Mensajería (MSG)<br/>carrito del chat"]
  NEG["Negocio<br/>pausa, CUIT, envío"]
  CAT -->|"precio"| CHK
  INV -->|"disponible"| CHK
  CUS -->|"nivel y mayorista"| CHK
  IAM -->|"cliente y direcciones"| CHK
  NEG -->|"pausa, CUIT, radio, tarifa"| CHK
  CHK -->|"preferencia"| PAY
  PAY -->|"pago aprobado"| CHK
  CHK -->|"crea pedido RECIBIDO"| ORD
  MSG -->|"carrito y link de pago"| CHK
```

| Relación | Tipo | Estado |
|---|---|---|
| CAT → CHK | `best-price.ts` y reglas de presentación | EXISTENTE |
| CHK → PAY | `MercadoPagoCheckoutService` crea la preferencia del checkout | EXISTENTE |
| PAY → CHK → ORD | `closeCheckout` crea el pedido una sola vez | EXISTENTE |
| MSG → CHK | Checkout con `canalOrigen = messaging` y `conversationId` | EXISTENTE |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| CAT | Producto publicado y activo, presentaciones, precio | EXISTENTE |
| INV | `consolidatedStock` para disponible | EXISTENTE |
| CUS, IAM | Cliente de la tienda, comprador, direcciones (`CompradorDireccion`) | EXISTENTE |
| PAY | Mercado Pago (`MERCADOPAGO_NOTIFICATION_URL`) | EXISTENTE |
| ORD | Pedido `RECIBIDO` y aviso al negocio | EXISTENTE |
| Negocio | Horario de pedidos online, envío (`negocio/envio.ts`), ubicación | EXISTENTE |
| Process Platform D2 | Outbox | PROPUESTO (D-CHK-08 A, aprobada 2026-12-28) |

## 10. Glosario

| Término | Significado |
|---|---|
| Carrito | Lo que el cliente va juntando en una tienda; uno por tienda |
| Checkout | El carrito cerrado para pagar: precios, envío y total congelados |
| Vence | A los 30 minutos sin pagar |
| Retiro | El cliente busca el pedido en el local |
| Envío | Lo lleva el repartidor de la tienda dentro de su radio |
| Tarifa de envío | $ 2.500 + $ 500 por km en línea recta, o más si el negocio la sube |
| Seguimiento | Estado del pedido por su id, sin iniciar sesión |

## 11. Procesos AS-IS

**P-CHK-01 Armar el carrito.** `/cart` (`CUSTOMER_POLICY`): crear u obtener el carrito del cliente en el negocio, agregar (`POST :id/items`), cambiar cantidad (`PATCH :id/items/:itemId`), quitar (`DELETE`), vaciar (`DELETE :id`). Valida cliente activo del negocio, producto activo, presentación activa, cantidad > 0 según la unidad, y disponible («Stock insuficiente. Disponible: N»). Un ítem por producto y presentación.

**P-CHK-02 Ver precio.** `/:slug/tienda/productos` y `productos/:productoId`: solo publicados y activos; un publicado sin stock dice «Sin stock», salvo que el negocio oculte esos (`hideOutOfStock`, OR-B4-046 regla 3). Precio por unidad para este cliente con la misma competencia de descuentos que un pedido (OR-B4-053).

**P-CHK-03 Elegir envío o retiro.** `GET /:slug/tienda/envio`: retiro si el negocio lo ofrece; envío si la dirección cae dentro del radio (hasta 50 km), con la tarifa calculada por el servidor. Direcciones guardadas del comprador: `mis-direcciones` (hasta 10).

**P-CHK-04 Abrir el checkout.** `POST /:slug/tienda/mis-pedidos` (`CUSTOMER_POLICY`): rechaza si el negocio no toma pedidos online por no validar el CUIT a tiempo (OR-B4-058) o si pausó los pedidos hasta una hora (`pedidosPausadosHasta`, «…Probá de nuevo después de las HH:MM»). No hay control de horario de atención: `horario` es texto libre del negocio; precia las líneas en el servidor (publicado, disponible, presentación); congela líneas, total, envío, dirección y observaciones en `CheckoutPedido` `PENDIENTE` con `venceAt` = ahora + 30 min. Nada llega al negocio todavía.

**P-CHK-05 Pagar.** Mercado Pago con la preferencia del checkout (productos y envío), solo para el cliente que lo abrió y mientras espera. Volver al pago: `POST mis-checkouts/:id/pagar`; desde el link del chat: `/tienda/:slug/pagar/:checkoutId`.

**P-CHK-06 Cerrar el checkout.** Al aprobarse el pago, `closeCheckout` crea el pedido `RECIBIDO` exactamente una vez (clave `checkout:<id>`, `pedidoId` único), también si el checkout ya había vencido; vacía el carrito del chat si vino de ahí. El negocio tiene 3 minutos para aceptarlo (ORD).

**P-CHK-07 Vencer.** Cada minuto, los checkouts `PENDIENTE` con `venceAt` pasado pasan a `VENCIDO` (`mercadopago-checkout.service.ts:130`).

**P-CHK-08 Seguimiento.** `GET /:slug/tienda/pedidos/:id` (`@Public`): estado del pedido por su UUID, sin datos de otros clientes ni campos internos. Mis pedidos (`GET mis-pedidos`), pagar un pedido (`POST mis-pedidos/:id/pagar`, A verificar si sigue en uso con OR-B4-055), mis compras y pedir una devolución (`mis-compras/:ventaId/devolucion`).

**P-CHK-09 Carrito desde el chat.** El vendedor arma el carrito del cliente en la conversación y crea el checkout (`canalOrigen = messaging`, `conversationId`); el cliente paga con el link (SSD-MSG-001 P-MSG-09).

**P-CHK-10 Pedido viejo.** `POST /:slug/tienda/pedidos` responde 410: «Para pedir, entrá con tu cuenta y pagá el pedido con Mercado Pago.» (OR-B4-055).

**P-CHK-11 «Tu carrito» de todas las tiendas** (OR-B4-063). El carrito sigue siendo uno por cliente y negocio; `/carrito` los muestra juntos.
1. **Agregar:** el «+» de una tarjeta suma uno en el navegador, sin llamar al servidor. El número de la barra sale de ahí y de lo último que se vio en la cuenta.
2. **Ver:** lee los carritos de la cuenta (`GET /auth/comprador/carrito`) y les suma lo que tiene el navegador. Cada tienda vuelve con precio, stock, horario, entrega y, si no cobra online, el motivo.
3. **Cambiar:** cada cambio se ve en el momento, queda en el navegador y se guarda atrás, una tienda por vez y siempre la última versión. Donde el comprador ya es cliente se guarda en su cuenta (`PUT /auth/comprador/carrito`) y se borra la copia del navegador; en las demás tiendas solo se consulta el precio (`POST /explorar/carrito`).
4. **Pagar:** «Ir a pagar» de una tienda entra con la cuenta de Wapsell, abre esa tienda con su carrito y sigue en P-CHK-03. Recién ahí el negocio nuevo recibe el nombre y el email. Al volver de un pago se avisa si quedan productos de otras tiendas.

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-CHK-01 | Carrito abandonado | PROPUESTO (D-CHK-01 A, aprobada 2026-12-28) |
| App | «Tu carrito» con todas las tiendas | HECHO: P-CHK-11 (D-CHK-02 A, OR-B4-063) |
| P-CHK-04 | Abrir el checkout sin duplicar | PROPUESTO (D-CHK-03 A, aprobada 2026-12-28) |
| P-CHK-04 | Formato de las líneas congeladas | PROPUESTO (D-CHK-04 A, aprobada 2026-12-28) |
| P-CHK-05 | Intentos de pago (v0.1) | FUERA DE CHK (D-CHK-05 A, aprobada 2026-12-28: los intentos de pago son de PAY) |
| P-CHK-10 | Retirar el endpoint 410 | PROPUESTO (D-CHK-06 A, aprobada 2026-12-28) |
| Promociones | Cupones | PROPUESTO (D-CHK-07 A, aprobada 2026-12-28) |
| Todos | Eventos por outbox | PROPUESTO (D-CHK-08 A, aprobada 2026-12-28) |
| P-CHK-08 | Seguimiento público por id | EXISTENTE (D-CHK-09 A, aprobada 2026-12-28: como hoy) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-CHK-01 | Armar el carrito | Cliente | `CHK-del-carrito-al-pedido.bpmn` |
| P-CHK-02 | Ver precio | Visitante, cliente | — |
| P-CHK-03 | Envío o retiro | Cliente | `CHK-del-carrito-al-pedido.bpmn` |
| P-CHK-04 | Abrir el checkout | Cliente | `CHK-del-carrito-al-pedido.bpmn` |
| P-CHK-05 | Pagar | Cliente, Mercado Pago | `CHK-pago-y-vencimiento.bpmn` |
| P-CHK-06 | Cerrar el checkout | Sistema | `CHK-pago-y-vencimiento.bpmn` |
| P-CHK-07 | Vencer | Sistema | `CHK-pago-y-vencimiento.bpmn` |
| P-CHK-08 | Seguimiento y mis pedidos | Visitante, cliente | — |
| P-CHK-09 | Carrito desde el chat | Vendedor | — |
| P-CHK-10 | Pedido viejo | — | — |
| P-CHK-11 | «Tu carrito» de todas las tiendas | Visitante, comprador | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-CHK-01 | Agregar al carrito | Ítem con cantidad | Sin stock → 400; presentación inactiva → 404 |
| UC-CHK-02 | Cerrar y pagar | Pedido RECIBIDO | Pedidos pausados → 409 con la hora; CUIT sin validar a tiempo → 409 |
| UC-CHK-03 | Pedir con envío | Tarifa del servidor | Fuera del radio → no se ofrece envío |
| UC-CHK-04 | Pagar a los 40 minutos | Igual crea el pedido | — (el cliente pagó) |
| UC-CHK-05 | Doble toque en «Pagar» | — | Hoy crea dos checkouts; uno vence (D-CHK-03) |
| UC-CHK-06 | Seguir el pedido | Estado por id | Id inexistente → 400 «Pedido no encontrado» |
| UC-CHK-07 | Pagar desde el link del chat | Abre Mercado Pago | Ya pagado o vencido → lo dice |
| UC-CHK-08 | Juntar productos de varias tiendas | «Tu carrito» con un bloque por tienda | Sin conexión → queda en el navegador y ofrece probar de nuevo |
| UC-CHK-09 | Ingresar con el carrito lleno | Lo del navegador se suma a la cuenta | Sesión vencida → sigue como visitante, sin perder el carrito |
| UC-CHK-10 | Un producto ya no se vende o queda menos | Lo dice en su renglón; se saca con un toque | Queda menos → baja la cantidad y lo dice |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-CHK-01 | Como cliente quiero pagar lo que vi | Dado un checkout abierto, cuando cambia el precio, entonces pago el congelado |
| HU-CHK-02 | Como dueño quiero recibir solo pedidos pagos | Dado un checkout sin pagar, entonces no aparece en mis pedidos |
| HU-CHK-03 | Como cliente quiero saber cuánto sale el envío antes de pagar | Dado mi dirección, entonces veo la tarifa o que no llegan |
| HU-CHK-04 | Como cliente quiero que si pagué, el pedido exista | Dado un pago aprobado aunque haya vencido el checkout, entonces el pedido se crea |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-CHK-001 | CHK es dueño del carrito y del snapshot; no del stock ni del pago (v0.1 inv. 1) | `cart/`, `store/`; INV y PAY aparte | EXISTENTE |
| BR-CHK-002 | Toda operación valida negocio, cliente y sesión (v0.1 inv. 2) | `CUSTOMER_POLICY`; `MODELS_WITH_BUSINESS_ID` incluye `Cart` y `CartItem` | EXISTENTE |
| BR-CHK-003 | Un carrito por cliente y negocio; un ítem por producto y presentación | `@@unique([customerId, businessId])`, `@@unique([cartId, productoId, presentacionId])` | EXISTENTE |
| BR-CHK-004 | El precio se calcula en el servidor, nunca se toma del cliente (INV-12) | `store.service.ts:203-206` | EXISTENTE |
| BR-CHK-005 | Gana el menor precio entre descuento del producto, oferta, mayorista y fidelización | OR-B4-051 | EXISTENTE |
| BR-CHK-006 | Solo productos publicados y activos (desde el chat, todo activo) | `store.service.ts:204-206` | EXISTENTE |
| BR-CHK-007 | Todo pedido online se paga antes de existir; solo un cliente con sesión paga | OR-B4-055 | EXISTENTE |
| BR-CHK-008 | El checkout congela líneas, total y envío, y vence a los 30 minutos | `CHECKOUT_MINUTES` | EXISTENTE |
| BR-CHK-009 | Un pago aprobado crea el pedido una sola vez, aunque el checkout haya vencido | `closeCheckout`, `pedidoId` único | EXISTENTE |
| BR-CHK-010 | El envío lo calcula el servidor: retiro ofrecido, o envío dentro del radio | OR-B4-054 fase 2b | EXISTENTE |
| BR-CHK-011 | Tarifa: $ 2.500 + $ 500 por km o fracción en línea recta; el negocio puede subirla, nunca bajarla; radio hasta 50 km | `negocio/envio.ts` | EXISTENTE |
| BR-CHK-012 | Con los pedidos pausados o sin pedidos online por el CUIT, no se abre el checkout | `store.service.ts:395-425` | EXISTENTE |
| BR-CHK-013 | Hasta 10 direcciones por comprador, en su cuenta universal | `MAX_ADDRESSES` | EXISTENTE |
| BR-CHK-014 | El seguimiento por id no expone datos de otros clientes ni campos internos | `tracking` | EXISTENTE |
| BR-CHK-015 | Reintentos sin duplicar (v0.1 inv. 4) | Al cerrar, sí; al abrir, no | EXISTENTE parcial (D-CHK-03) |
| BR-CHK-016 | «Tu carrito» junta las tiendas para verlas; cada una se paga por separado | OR-B4-063, `buyer-cart.service.ts` | EXISTENTE |
| BR-CHK-017 | Un negocio conoce al comprador cuando va a pagar: antes, su carrito solo se guarda donde ya es cliente | OR-B4-063, `buyer-cart.service.ts` | EXISTENTE |
| BR-CHK-018 | Nada sale solo del carrito: lo que no se vende o no tiene stock queda y lo dice, y esa tienda se paga cuando se saca | OR-B4-063, `cart-stock.ts` | EXISTENTE |
| BR-CHK-019 | La cantidad vista en pantalla es la que se guarda; un «+» sin ver el carrito suma a lo que ya había en la cuenta | OR-B4-063, `mergeCarts` | EXISTENTE |
| BR-CHK-020 | El motivo por el que una tienda no cobra online se dice en el carrito con las mismas palabras que al abrir el checkout | `orders-closed.ts` | EXISTENTE |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 404 | Cliente inactivo o de otro negocio | «Cliente no encontrado o inactivo en este negocio» |
| 400 | Cantidad no positiva | «Cantidad debe ser mayor a 0» |
| 404 | Producto o presentación inactivos | «Producto no encontrado o inactivo en este negocio» · «Presentación no encontrada o inactiva» |
| 400 | Sin stock al agregar | «Stock insuficiente. Disponible: N» |
| 403 | Carrito de otro cliente | «El carrito no pertenece a este cliente» |
| 409 | Tienda sin pedidos online | «Este negocio no está tomando pedidos online por ahora. Podés escribirle por el chat.» |
| 409 | Pedidos pausados | «El negocio no está tomando pedidos ahora. Probá de nuevo después de las HH:MM.» |
| 400 | Producto no disponible al abrir | «Producto … no disponible» · «La presentación pedida de «…» no está disponible» |
| 400 | Stock insuficiente al abrir | «Stock insuficiente para …: disponible N, solicitado M» |
| 410 | Pedido sin cuenta | «Para pedir, entrá con tu cuenta y pagá el pedido con Mercado Pago.» |
| 400 | Seguimiento de un id inexistente | «Pedido no encontrado» |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Cart {
    <<Aggregate Root>>
    +customerId
    +businessId
    +agregar()
    +cambiarCantidad()
    +quitar()
    +vaciar()
  }
  class CartItem {
    +productoId
    +presentacionId
    +factor
    +cantidad
  }
  class CheckoutPedido {
    <<Aggregate Root>>
    +canalOrigen
    +estado
    +lineas
    +total
    +costoEnvio
    +tipoEntrega
    +direccionEntrega
    +venceAt
    +pedidoId
    +cerrar(pago)
    +vencer()
  }
  class LineaCongelada {
    <<Valor en JSON>>
    +productoId
    +presentacionId
    +factor
    +cantidad
    +precioUnitario
    +ofertaId
    +origenPrecio
    +fidelizacion
  }
  Cart "1" --> "*" CartItem
  CheckoutPedido *-- "*" LineaCongelada
  CheckoutPedido "1" --> "0..1" Pedido : crea al pagar
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `Cart`, `CartItem` | CHK | Por negocio | EXISTENTE |
| `CheckoutPedido` | CHK | Por negocio | EXISTENTE |
| `CompradorDireccion` | IAM (cuenta del comprador) | Sin negocio, cliente de sistema | EXISTENTE |

**Equivalencias con v0.1:** `Cart` y `CartItem` = ídem; `Checkout` y `CheckoutSnapshot` = `CheckoutPedido` con `lineas` en JSON; `AppliedPromotion` = `ofertaId`, `origenPrecio` y fidelización dentro de cada línea; `CheckoutAttempt` = no existe en CHK (los intentos de pago son de PAY, D-CHK-05).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Cliente ||--o| Cart : "uno por negocio"
  Cart ||--o{ CartItem : "ítems"
  Producto ||--o{ CartItem : "producto"
  Presentacion |o--o{ CartItem : "presentación"
  Cliente ||--o{ CheckoutPedido : "checkouts"
  CheckoutPedido |o--o| Pedido : "pedidoId único"
  Conversation |o--o{ CheckoutPedido : "del chat"
  CheckoutPedido {
    string id PK
    string businessId
    string clienteId
    string canalOrigen "web o messaging"
    string estado "PENDIENTE PAGADO VENCIDO"
    json lineas
    decimal total "18,2 sin envío"
    decimal costoEnvio "18,2"
    string tipoEntrega "RETIRO o ENVIO"
    string direccionEntrega
    float kmEntrega
    datetime venceAt
    string pedidoId
  }
  CartItem {
    string id PK
    string cartId
    string productoId
    string presentacionId
    decimal factor "18,4"
    decimal cantidad "18,4"
  }
```

| Campo | Tabla | Regla | Estado |
|---|---|---|---|
| `lineas` | CheckoutPedido | Precio congelado por el servidor; los checkouts anteriores a F1c no tienen presentación | EXISTENTE (D-CHK-04) |
| `total` | CheckoutPedido | Solo productos; el envío va aparte | EXISTENTE |
| `venceAt` | CheckoutPedido | Alta + 30 min | EXISTENTE |
| `pedidoId` | CheckoutPedido | Único por negocio | EXISTENTE |
| `canalOrigen` | CheckoutPedido | Texto: `web` o `messaging` | EXISTENTE |

## 21. Estados y transiciones

### 21.1 Checkout

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: el cliente cierra el carrito
  PENDIENTE --> PAGADO: Mercado Pago aprueba (crea el pedido)
  PENDIENTE --> VENCIDO: 30 minutos sin pagar
  VENCIDO --> PAGADO: llega igual un pago aprobado
  PAGADO --> [*]
```

| Transición | Actor | Efecto | Evento (PROPUESTO) |
|---|---|---|---|
| → PENDIENTE | Cliente | Líneas, total y envío congelados | `CheckoutOpened` |
| → PAGADO | Sistema (PAY) | Pedido RECIBIDO una vez | `CheckoutConfirmed` |
| → VENCIDO | Sistema (cada minuto) | Ya no se ofrece el pago | `CheckoutExpired` |

### 21.2 Carrito

```mermaid
stateDiagram-v2
  [*] --> Vacio
  Vacio --> ConItems: agregar
  ConItems --> ConItems: cambiar o quitar
  ConItems --> Vacio: vaciar o pagar desde el chat
  ConItems --> Abandonado: sin cambios N días (D-CHK-01)
```

v0.1 proponía `ACTIVE → CHECKOUT_PENDING → CONFIRMED/EXPIRED/ABANDONED`. En el AS-IS el carrito no cambia de estado; el ciclo de pago vive en el checkout.

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Carrito y checkout — contexto
  Person(cliente, "Cliente de la tienda")
  Person(vendedor, "Vendedor (chat)")
  System(sys, "Wapsell", "App Cliente y API")
  System_Ext(mp, "Mercado Pago", "Cobro")
  Rel(cliente, sys, "Arma el carrito y paga")
  Rel(vendedor, sys, "Arma el carrito en el chat")
  Rel(sys, mp, "Preferencia y notificación")
```

```mermaid
C4Container
  title Carrito y checkout — contenedores
  Container(app, "App Cliente", "Remix", "Tienda, carrito, pago, seguimiento")
  Container(api, "API", "NestJS", "cart, store, payments/mercadopago")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Cart, CartItem, CheckoutPedido")
  System_Ext(mp, "Mercado Pago", "Checkout Pro")
  Rel(app, api, "Sesión del cliente")
  Rel(api, db, "SQL por negocio")
  Rel(api, mp, "Preferencia con X-Idempotency-Key")
  Rel(mp, api, "Notificación")
```

```mermaid
C4Component
  title Carrito y checkout — componentes
  Container_Boundary(api, "API") {
    Component(cc, "CartController y CartService", "/cart", "Carrito")
    Component(ps, "PublicStoreController", "/:slug/tienda", "Tienda, envío, mis pedidos, direcciones")
    Component(ss, "StoreService", "Servicio", "Precio, openCheckout, closeCheckout, seguimiento")
    Component(as, "AddressesService", "Servicio", "Direcciones del comprador")
    Component(mc, "MercadoPagoCheckoutService", "PAY", "Preferencia, vencimiento cada minuto")
    Component(env, "envio.ts", "Función", "Tarifa y radio")
  }
  Rel(ps, ss, "")
  Rel(ss, env, "")
  Rel(mc, ss, "closeCheckout")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `CartController`, `CartService` | `cart/*` (comentario de cabecera desactualizado: `Cart` ya está en `MODELS_WITH_BUSINESS_ID`) | EXISTENTE |
| `PublicStoreController` | `store/public-store.controller.ts` | EXISTENTE |
| `StoreService` | `store/store.service.ts` | EXISTENTE |
| `StoreCatalogService` | `store/store-catalog.service.ts` | EXISTENTE (CAT) |
| `AddressesService` | `store/addresses.service.ts` | EXISTENTE |
| `MercadoPagoCheckoutService` | `payments/mercadopago/mercadopago-checkout.service.ts` | EXISTENTE (PAY) |
| Envío | `negocio/envio.ts` | EXISTENTE |
| Eventos | — | PROPUESTO (D-CHK-08) |

## 24. APIs, DTOs y contratos

### 24.1 Carrito — EXISTENTE (`/cart`, `CUSTOMER_POLICY`)

`POST /`, `GET :id`, `POST :id/items`, `PATCH :id/items/:itemId`, `DELETE :id/items/:itemId`, `DELETE :id`.

«Tu carrito» de todas las tiendas (OR-B4-063) — EXISTENTE:

| Método y ruta | Acceso | Nota |
|---|---|---|
| `POST /explorar/carrito` | Público | Precio y stock de hoy de lo que tiene el navegador; no guarda nada |
| `GET /auth/comprador/carrito` | Sesión de comprador | Carritos abiertos en las tiendas donde es cliente |
| `PUT /auth/comprador/carrito` | Sesión de comprador | Deja cada tienda como está en la pantalla: la guarda donde es cliente, en las demás solo responde el precio |

Cuerpo: `{ tiendas: [{ slug, items: [{ productoId, presentacionId?, cantidad }] }] }`, hasta 20 tiendas y 50 renglones por tienda, sin precios. Respuesta por tienda: marca, `abiertoAhora`, `entrega`, `noCobra` (motivo o nulo), `guardado` y `lineas` con `estado` `OK`, `SIN_STOCK` o `NO_SE_VENDE`.

### 24.2 Tienda — EXISTENTE (`/:businessSlug/tienda`)

| Método y ruta | Acceso | Nota |
|---|---|---|
| `GET /`, `GET logo`, `GET productos`, `GET catalogo`, `GET sugerencias`, `GET productos/:productoId`, `GET productos/:productoId/fotos/:fotoId`, `GET jerarquia`, `GET envio` | Público | — |
| `POST pedidos` | Público | 410 (OR-B4-055) |
| `GET pedidos/:id` | Público | Seguimiento por UUID |
| `POST mis-pedidos` | CUSTOMER_POLICY | Abre el checkout |
| `POST mis-checkouts/:id/pagar` | CUSTOMER_POLICY | Volver al pago |
| `GET`/`POST mis-direcciones`, `PUT`/`DELETE mis-direcciones/:id` | CUSTOMER_POLICY | Hasta 10 |
| `GET mis-pedidos`, `POST mis-pedidos/:id/pagar` | CUSTOMER_POLICY | — |
| `GET mis-compras`, `POST mis-compras/:ventaId/devolucion` | CUSTOMER_POLICY | Devoluciones (SSD de devoluciones) |

### 24.3 PROPUESTO

| Cambio | Decisión |
|---|---|
| `Idempotency-Key` o reuso del checkout pendiente en `POST mis-pedidos` | D-CHK-03 |
| Versión del formato de `lineas` | D-CHK-04 |
| Quitar `POST pedidos` | D-CHK-06 |

## 25. Eventos de dominio e integración

AS-IS: ningún evento; el pedido creado avisa al negocio por ORD. v0.1 proponía CART_UPDATED, CHECKOUT_QUOTED, CHECKOUT_CONFIRMED, CHECKOUT_EXPIRED y CART_ABANDONED.

| Evento (PROPUESTO) | Origen v0.1 | Payload |
|---|---|---|
| `CartUpdated` | CART_UPDATED | cartId, productos (sin precio) |
| `CheckoutOpened` | CHECKOUT_QUOTED | checkoutId, canal, total, tipo de entrega |
| `CheckoutConfirmed` | CHECKOUT_CONFIRMED | checkoutId, pedidoId, vencido sí o no |
| `CheckoutExpired` | CHECKOUT_EXPIRED | checkoutId |
| `CartAbandoned` | CART_ABANDONED | Solo si D-CHK-01 A |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_customer.tienda_.$slug.tsx` (472 líneas) | Tienda con carrito y cierre | EXISTENTE |
| `_customer.tienda_.$slug_.producto.$id.tsx`, `listado`, `sugerencias`, `foto…`, `logo` | Catálogo de la tienda | EXISTENTE |
| `_customer.tienda_.$slug_.envio.tsx`, `direcciones.tsx` | Envío y direcciones | EXISTENTE |
| `_customer.tienda_.$slug_.pagar.$checkoutId.tsx` | Link de pago | EXISTENTE |
| `_customer.tienda_.$slug_.pedido.$id.tsx` | Seguimiento | EXISTENTE |
| `_customer.carrito.tsx`, `_customer.carrito_.datos.tsx` | «Tu carrito» con todas las tiendas, y sus datos sin página | EXISTENTE (OR-B4-063) |
| `_customer.tienda_.$slug_.carrito.tsx` | Guarda el carrito de la página de una tienda | EXISTENTE |
| `components/cart/`, `hooks/useCart*`, `utils/cart*` | El «+», el aviso, el bloque de cada tienda y lo que guarda el navegador | EXISTENTE |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph App["App Cliente"]
    V01["CHK-V01 Tienda y carrito"]
    V02["CHK-V02 Envío y direcciones"]
    V03["CHK-V03 Pagar"]
    V04["CHK-V04 Seguimiento del pedido"]
    V05["CHK-V05 Tu carrito (todas las tiendas)"]
  end
  V05 -- "Ir a pagar (una tienda)" --> V01
  V01 --> V02 --> V03
  V03 -. "Mercado Pago" .-> V04
```

### 27.2 Flujo de navegación (checkout)

```mermaid
flowchart LR
  A["Carrito"] --> B{"¿Sesión?"}
  B -- No --> C["Ingresar o registrarse"] --> A
  B -- Sí --> D["Retiro o envío"]
  D --> E{"¿Toma pedidos (sin pausa y con CUIT a tiempo)?"}
  E -- No --> F["Aviso con la hora"]
  E -- Sí --> G["Checkout congelado 30 min"]
  G --> H["Mercado Pago"]
  H --> I{"¿Aprobado?"}
  I -- Sí --> J["Pedido RECIBIDO"]
  I -- No --> K["Volver a pagar o dejar vencer"]
```

### 27.3 User journey

```mermaid
journey
  title Comprar en la tienda de un almacén
  section Explorar
    Busca y agrega productos: 4: Cliente
  section Cerrar
    Elige envío y ve la tarifa: 4: Cliente
    Paga con Mercado Pago: 3: Cliente
  section Después
    Ve el pedido aceptado: 5: Cliente
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["CHK-V01 Tienda y carrito"]
    P["Producto"] --> AG["Agregar"] --> CA["Carrito con total"] --> CE["Cerrar"]
  end
  AG -- "POST /cart/:id/items" --> API1["API"]
  CE -- "POST mis-pedidos" --> API2["Checkout"]
  API2 -- "preferencia" --> MP["Mercado Pago"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Navegando
  Navegando --> CarritoVacio
  Navegando --> CarritoConItems
  CarritoConItems --> Cerrando: cerrar
  Cerrando --> TiendaCerrada: pedidos pausados o CUIT vencido
  Cerrando --> EsperandoPago: checkout abierto
  EsperandoPago --> Pagado
  EsperandoPago --> Vencido: 30 min
```

### CHK-V01 — Tienda y carrito

| Atributo | Especificación |
|---|---|
| Entrada | `/tienda/:slug` |
| Contenido | Catálogo publicado, precio para este cliente, carrito |
| Acciones | Agregar, cambiar, quitar, cerrar |
| Sesión | Ver sin sesión; carrito con sesión de cliente |

### CHK-V02 — Envío y direcciones

| Atributo | Especificación |
|---|---|
| Entrada | `/tienda/:slug/envio`, `/tienda/:slug/direcciones` |
| Contenido | Retiro o envío con tarifa; direcciones guardadas (hasta 10) |

### CHK-V03 — Pagar

| Atributo | Especificación |
|---|---|
| Entrada | Cierre del carrito o `/tienda/:slug/pagar/:checkoutId` |
| Contenido | Resumen congelado; abre Mercado Pago |
| Estados | Ya pagado; vencido |

### CHK-V04 — Seguimiento del pedido

| Atributo | Especificación |
|---|---|
| Entrada | `/tienda/:slug/pedido/:id` |
| Contenido | Estado del pedido, sin iniciar sesión |

### CHK-V05 — Tu carrito

| Atributo | Especificación |
|---|---|
| Entrada | `/carrito`, desde la barra o el aviso del «+» |
| Contenido | Un bloque por tienda: abierto o cerrado, envío o retiro, renglones con precio de hoy, subtotal; total general con más de una |
| Acciones | Cambiar la cantidad, quitar, ir a pagar una tienda, escribirle a la que no cobra online |
| Estados | Vacío; abriendo; sin conexión (los cambios quedan en el teléfono); producto que ya no se vende, sin stock o con menos |
| Sesión | Sin sesión se usa igual; pagar la pide. Quien tiene cuenta de una sola tienda ve el acceso a ese carrito |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `CHK.COMPRA` (caso: checkout; de abierto a pagado o vencido) y `CHK.CARRITO` (caso: carrito; de primer ítem a checkout o abandono). `payments-process.service.ts` y `payments-event-log.ts` ya leen `CheckoutPedido` (VENCIDO incluido).

### 28.B Contrato canónico

`tenant_id` = negocio; `actor_id` = clienteId; `correlation_id` = checkoutId; `result` = `PAGADO`, `VENCIDO`, `TIENDA_CERRADA`, `SIN_STOCK`; `source` = `api.store`, `api.cart`.

### 28.C Análisis

- Conversión: carritos → checkouts → pagados.
- Vencidos por canal (web o chat) y por tipo de entrega.
- Rechazos por pausa, por CUIT y por stock.
- Pagos que llegan después de vencer.

### 28.D Data Mining

Productos que más se abandonan; tarifa de envío y abandono. Sugerencias, nunca cambios automáticos de precio.

### 28.E Process Mining

Conformidad: un pedido online sin checkout pagado no debería existir; dos pedidos del mismo checkout no deberían existir.

### 28.F Visualización

Analítica en Reportes y PI; el negocio ve sus pedidos en ORD.

### 28.G Gobierno de datos

Sin direcciones ni coordenadas en los eventos; retención según SPEC-PI-001.

## 29. Seguridad y aislamiento multi-tenant

- `Cart`, `CartItem` y `CheckoutPedido` en `MODELS_WITH_BUSINESS_ID`; además el servicio filtra por negocio en cada consulta.
- El precio y la tarifa nunca vienen del cliente.
- Solo el cliente que abrió el checkout lo paga.
- Seguimiento por UUID sin datos de otros clientes (D-CHK-09).
- Direcciones del comprador con el cliente de sistema, filtradas por comprador.
- Mercado Pago con `X-Idempotency-Key` y registro idempotente por id de pago.

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Pago aprobado dos veces | `checkout:<id>` y `pedidoId` único |
| Pago después de vencer | Igual crea el pedido |
| Doble toque al abrir | Sin protección: dos checkouts (D-CHK-03) |
| Ítems concurrentes | Único por carrito, producto y presentación (`c3-idempotency.functional.spec.ts`) |
| Stock entre el carrito y el pago | Se revisa al agregar y al abrir; la reserva empieza al confirmar el pedido (INV) |

## 31. Auditoría y trazabilidad

No hay auditoría de carrito ni de checkout. El checkout guarda sus líneas, total y envío, y el pedido guarda de qué checkout vino.

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `chk_checkouts_opened_total{canal}` | — |
| `chk_checkouts_expired_total` | Alerta si supera el 50 % |
| `chk_paid_after_expiry_total` | — |
| `chk_store_closed_rejections_total` | — |
| `chk_expire_sweep_failures_total` | Alerta ante cualquiera |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-CHK-01 | Abrir el checkout p95 < 800 ms | A verificar |
| RNF-CHK-02 | Pedido creado en segundos tras la notificación del pago | A verificar |
| RNF-CHK-03 | Tienda usable en celulares de gama baja | A verificar |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `c5b-cart-api`, `p6-cart-integration` | Carrito | EXISTENTE |
| `carrito-unico`, `buyer-cart.service.spec`, `cart-stock.spec`, `orders-closed.spec` | «Tu carrito»: precio, guardado, stock y motivos | EXISTENTE |
| `cart`, `cart-storage`, `cart-saver`, `cart-page`, `store-entry` (App) | Lo que guarda el navegador, la pantalla y la entrada a la tienda | EXISTENTE |
| `c3-idempotency.functional.spec` | Idempotencia y concurrencia | EXISTENTE |
| `checkout-envio`, `envios` | Envío | EXISTENTE |
| `p11-5-mercadopago-checkout` | Pago del checkout | EXISTENTE |
| `p19-2-tienda-practica`, `s-v1-store-01` a `05` | Tienda, cuenta, chat, pedido del chat | EXISTENTE |
| `store.service.spec`, `store-catalog.spec` | Servicio | EXISTENTE |

## 35. Criterios UAT

UAT-CHK-001..010 de v0.1 se conservan. Nuevos:

- UAT-CHK-011: un checkout sin pagar no aparece en los pedidos del negocio.
- UAT-CHK-012: un pago aprobado después de los 30 minutos crea el pedido.
- UAT-CHK-013: la tarifa de envío que manda el cliente se ignora.
- UAT-CHK-014: con los pedidos pausados no se abre el checkout y se informa la hora.
- UAT-CHK-015: con productos de dos tiendas, pagar una no toca la otra.
- UAT-CHK-016: un visitante llena el carrito, ingresa para pagar y sigue en el pago con todo lo que eligió.
- UAT-CHK-017: un negocio nuevo no ve al comprador hasta que va a pagarle.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| Carrito abandonado (D-CHK-01 A) | Sí (marca) o No (calculado) | — |
| Idempotencia al abrir (D-CHK-03) | No | — |
| Versión de `lineas` (D-CHK-04) | No | Los anteriores a F1c ya conviven sin presentación |
| Quitar `POST pedidos` (D-CHK-06) | No | — |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-CHK-01 | Checkouts duplicados por doble toque | D-CHK-03 |
| R-CHK-02 | Carritos viejos con productos que ya no están | D-CHK-01 |
| R-CHK-03 | «Tu carrito» de la App no mostraba nada útil | Resuelto (OR-B4-063) |
| R-CHK-04 | El formato JSON de las líneas cambia sin versión | D-CHK-04 |
| R-CHK-05 | Comentario de aislamiento desactualizado en `cart.service.ts` confunde | Corregir en el próximo cambio del módulo |

### 37.2 Decisiones

Heredadas: ADR-005, 006, 007; OR-B4-014, 029, 030, 046, 051, 053, 054, 055.

Nuevas: D-CHK-02 **APROBADA** el 2026-12-23 (OR-B4-063); las demás, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-CHK-01 | ¿El carrito se abandona? | Se considera abandonado sin cambios en 7 días (calculado, sin borrar) para medirlo y para avisar si hay consentimiento (D-CUS-05) | Se borra a los N días | Como hoy | **A — APROBADA 2026-12-28** |
| D-CHK-02 | ¿Cómo es «Tu carrito» de la App? | Lista de los carritos del comprador por tienda; cada uno se paga por separado | Un solo checkout con varias tiendas | Solo un acceso a la última tienda | **A — APROBADA** (un pago por tienda) |
| D-CHK-03 | ¿Cómo se evita el checkout duplicado? | Reusar el checkout `PENDIENTE` del mismo cliente con las mismas líneas y entrega si no venció | Cabecera `Idempotency-Key` desde la App | Como hoy (el duplicado vence) | **A — APROBADA 2026-12-28** |
| D-CHK-04 | ¿Las líneas congeladas siguen en JSON? | Sí, con un campo de versión del formato | Tabla de líneas del checkout | Como hoy | **A — APROBADA 2026-12-28** |
| D-CHK-05 | ¿Intentos de checkout, como pedía v0.1? | No en CHK: los intentos de pago son de PAY | Tabla de intentos en CHK | — | **A — APROBADA 2026-12-28** |
| D-CHK-06 | ¿Qué hacemos con `POST /tienda/pedidos` (410)? | Quitarlo cuando ninguna versión de la App lo llame | Dejarlo con 410 | — | **A — APROBADA 2026-12-28** |
| D-CHK-07 | ¿Cupones? | Esperar la adenda OFF/LOY (M37), que define cupones de creador | Cupones propios del negocio ahora | No | **A — APROBADA 2026-12-28** |
| D-CHK-08 | ¿Cómo llegan los hechos del checkout a PI? | Eventos de §25 por el outbox de D2 | Como hoy (PI lee las tablas) | Nada | **A — APROBADA 2026-12-28** |
| D-CHK-09 | ¿El seguimiento sigue siendo público por id? | Sí, como hoy (UUID sin datos personales) | Pedir sesión del cliente | Token propio en el link | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-CHK-003 | — | P-CHK-01 | `/cart/*` | CHK-V01 | `c5b-cart-api`, `c3-idempotency` |
| BR-CHK-004..006 | INV-12, OR-B4-051 | P-CHK-02, 04 | `mis-pedidos` | CHK-V01 | `p19-2-tienda-practica` |
| BR-CHK-007..009 | OR-B4-055 | P-CHK-04..07 | `mis-pedidos`, `mis-checkouts/:id/pagar` | CHK-V03 | `p11-5-mercadopago-checkout` |
| BR-CHK-010, 011 | OR-B4-054 | P-CHK-03 | `envio` | CHK-V02 | `checkout-envio`, `envios` |
| BR-CHK-014 | — | P-CHK-08 | `pedidos/:id` | CHK-V04 | `s-v1-store-01-characterization` (A verificar) |
| BR-CHK-016..020 | OR-B4-063 | P-CHK-11 | `/explorar/carrito`, `/auth/comprador/carrito` | CHK-V05 | `carrito-unico`, `cart-page` |

## 39. Diagramas de secuencia

### 39.1 Abrir el checkout y pagar

```mermaid
sequenceDiagram
  actor C as Cliente
  participant A as App
  participant S as StoreService
  participant M as MercadoPagoCheckoutService
  participant MP as Mercado Pago
  participant O as Pedidos
  C->>A: Cerrar carrito con envío
  A->>S: POST mis-pedidos
  S->>S: pausa y CUIT, precio del servidor, disponible, tarifa
  S-->>A: checkout PENDIENTE, vence en 30 min
  A->>M: preferencia del checkout
  M->>MP: preferencia con X-Idempotency-Key
  C->>MP: paga
  MP->>M: notificación
  M->>S: closeCheckout
  S->>O: pedido RECIBIDO una sola vez
```

### 39.2 Vencimiento

```mermaid
sequenceDiagram
  participant T as Reloj (cada minuto)
  participant M as MercadoPagoCheckoutService
  participant DB as PostgreSQL
  T->>M: expireUnpaid
  M->>DB: PENDIENTE con venceAt pasado → VENCIDO
  Note over M,DB: un pago que llega después igual crea el pedido
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-CHK-001-bpmn/CHK-del-carrito-al-pedido.bpmn`](SSD-CHK-001-bpmn/CHK-del-carrito-al-pedido.bpmn) | P-CHK-01, 03 y 04: carrito, entrega y checkout | Cliente, Sistema | Conceptual |
| [`SSD-CHK-001-bpmn/CHK-pago-y-vencimiento.bpmn`](SSD-CHK-001-bpmn/CHK-pago-y-vencimiento.bpmn) | P-CHK-05, 06 y 07: pago, pedido y vencimiento | Cliente, Sistema, Mercado Pago | Conceptual |
