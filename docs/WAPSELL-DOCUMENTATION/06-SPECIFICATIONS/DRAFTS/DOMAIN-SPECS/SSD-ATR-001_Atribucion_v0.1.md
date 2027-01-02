# SSD-ATR-001 — Atribución: qué ventas trajo cada creador

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-ATR-001. El archivo conserva el nombre `SSD-ATR-001_Atribucion_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. D-ATR-01..07 **APROBADAS por el Owner el 2026-12-17** (opción recomendada; sin cambios en esta versión). Nuevas D-ATR-08..11 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía |
| Fecha | 2026-12-19 |
| Módulo | N4 `attribution` (nuevo) |
| Se usa en | **Ambos**: Panel (ítem Red, tab Atribución; campo en Ventas) y PWA de la persona y la tienda (modo creador; captura en el checkout) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | SSD-RED-000, SSD-PRF-001 (capacidad CREADOR), SSD-CRE-001 (directorio y bloqueos), outbox (D-RED-14), SSD-ORD-SAL-ADENDA-RED-001 (captura y eventos) |
| Bloquea | SSD-COL-001 (campañas), SSD-STL-001 (liquidaciones), SSD-BST-001 (Impulsa) |
| Decisiones que aplica | D-RED-02 (sin dinero de terceros), D-RED-06 (último código, 7 días), D-RED-13b (tab en el ítem Red), D-RED-14 (outbox), D-RED-15 (`AttributionCapture`), R-RED-011..014 |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-ATR-001-bpmn/`](SSD-ATR-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-17 | SSD de 18 secciones (#584): modelo, reglas, flujos, contratos, vistas ATR-V01..V05 y decisiones D-ATR-01..07, aprobadas ese día |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS reverificado (la tienda crea el pedido recién al cerrar el checkout pagado; el ítem Red del panel ya existe con Creadores y Favoritos; los creadores pueden bloquear comercios; las devoluciones terminan en `PROCESADA`), 7 vistas con mapa y estados, Process Intelligence A–G, Mermaid, 2 BPMN y decisiones nuevas D-ATR-08..11. Las decisiones aprobadas y el modelo PROPUESTO no cambian |
| 0.3 | 2026-12-28 | El Owner aprueba D-ATR con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 08 A, 09 A, 10 A, 11 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Le dice al comercio **qué ventas trajo cada creador**. Funciona con dos herramientas:

- un **link** (`wapsell.com/tienda/<slug>?ref=CODIGO`) para compras online;
- un **código** que el comprador dice en el mostrador o escribe al pagar.

Cada venta se atribuye **como máximo una vez**, y si se anula o se devuelve, la atribución se descuenta.

Analogía: es el talonario de «¿quién te recomendó?». El comercio le da a cada creador su propio talonario. Cuando la compra se concreta, la caja anota de qué talonario vino. Si después la compra se devuelve, la anotación se tacha.

Hoy no existe nada de esto (EXISTENTE: ni códigos, ni capturas, ni eventos publicados). La versión 0.2 agrega lo que falta para construirlo sin sorpresas: **dónde vive el código de la tienda mientras el pedido todavía no existe** (D-ATR-08), qué pasa cuando un creador **bloqueó** al comercio (D-ATR-09), el **checkout del chat** (D-ATR-10) y qué estado de la devolución dispara el ajuste (D-ATR-11).

## 3. Contexto del negocio

La Red de Wapsell conecta comercios con creadores (SSD-RED-000). El directorio de creadores ya funciona (SSD-CRE-001): el comercio busca, guarda favoritos y contacta. Lo que falta es **medir el resultado**: sin atribución, el comercio no sabe si un creador le vende, y las campañas (COL), las liquidaciones (STL) y el impulso (BST) no tienen base.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| El comercio no sabe qué ventas trajo un creador | Tablero por creador con ventas y monto atribuido neto |
| El creador no tiene prueba de lo que genera | Vista propia con cantidad, monto y fecha, sin datos del comprador |
| Una misma operación podría contarse dos veces (pedido y venta) | Se atribuye solo la **venta**, una vez (§5) |
| Las devoluciones y anulaciones inflan los números | Ajustes automáticos que descuentan lo devuelto |
| Un código inválido podría frenar una venta | La venta sigue siempre; el código se ignora con aviso |

## 5. Alcance funcional y exclusiones

**Incluye:** códigos por comercio y creador; el link con el código; la captura en la tienda online y en el mostrador; la regla de último código dentro de 7 días; el registro de la atribución sobre la venta; la reversión por anulación o devolución; el tablero del comercio y la vista del creador; Process Intelligence y antifraude por proceso.

**Excluye:** descuentos por código (van por Ofertas, D-ATR-03); honorarios y pagos (STL-001); campañas con acuerdo (COL-001), que reutilizan estos códigos; seguimiento de clics en redes externas.

### 5.1 Decisión de diseño central: se atribuye la **venta** (aprobada en v0.1)

| Opción | Problema |
|---|---|
| Atribuir el pedido | El pedido puede cancelarse, rechazarse o no pagarse; un pedido abierto se agranda (OR-B4-053) |
| Atribuir el pedido y la venta | **Doble atribución** de una misma operación (prohibido, plan maestro §3.2) |
| **Atribuir la venta** ✅ | Es el único punto donde terminan el mostrador y lo online, ya está paga y es única por pedido |

El código se **captura** donde empieza la compra (checkout, pedido o venta de mostrador). Se **convierte en atribución** cuando existe la `Venta CONFIRMADA`. Si la venta viene de un pedido, hereda la captura del pedido.

## 6. Actores, roles y permisos

| Actor | Hace | Permiso |
|---|---|---|
| Comercio (OWNER, ADMIN) | Propone, pausa, activa y da de baja códigos; ve el tablero | `ATTRIBUTION_MANAGE`, `ATTRIBUTION_VIEW` (PROPUESTOS; hoy existen `CREATORS_VIEW` y `CREATORS_MANAGE`, EXISTENTES) |
| Personal de mostrador (VENDEDOR) | Carga el código que dice el comprador | El que ya tiene para vender (`SALES_*`) |
| Creador (persona con CREADOR activa y perfil publicado) | Acepta o rechaza el código; ve sus ventas atribuidas, sin datos del comprador | Token de persona y pertenencia (R-RED-008) |
| Comprador | Entra por el link o dice el código | Ninguno |
| Sistema (worker) | Convierte la captura en atribución al nacer la venta y la revierte | Cliente por negocio |

## 7. Contexto del dominio y DDD

Atribución es un módulo **N4 de la Red**, aguas abajo de Ventas, Pedidos, Checkout y Devoluciones. Es dueña de códigos, capturas, atribuciones y ajustes. **Nunca cambia** una venta ni un pedido (R-RED-012/013): escribe en sus propias tablas, y lo único síncrono es la captura dentro de la transacción del ERP (D-RED-15).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CRE["Creadores y Perfiles (PRF, CRE)"] -- "alias, capacidad, bloqueos" --> ATR["Atribución"]
  CHK["Checkout de la tienda"] -- "captura en la TX (puerto)" --> ATR
  SAL["Ventas"] -- "captura en la TX + SaleCompleted, SaleVoided" --> ATR
  DEV["Devoluciones"] -- "ReturnCompleted" --> ATR
  ATR -- "AttributionRecorded, Reversed" --> COL["Campañas (COL)"]
  ATR -- "base de cálculo" --> STL["Liquidaciones (STL)"]
  ATR -. "registros de proceso" .-> PI["Process Intelligence"]
```

Relación: con Ventas, Checkout y Devoluciones, Atribución es **conformista** con sus eventos y ofrece un **puerto de captura** (servicio abierto) que esos dominios llaman en su transacción. Con COL y STL, **proveedor** de eventos publicados.

## 9. Dependencias con otros dominios

| Dominio | Qué usa | Estado |
|---|---|---|
| PRF | `NetworkProfile` (alias, visibilidad, estado) y capacidad CREADOR | EXISTENTE |
| CRE | `CreatorProfile`, `CreatorBlock` (el creador bloquea un comercio) | EXISTENTE |
| CHK / Tienda | `openCheckout` crea el `CheckoutPedido`; `closeCheckout` crea el `Pedido` al pagarse | EXISTENTE |
| SAL | `SalesService.create` (mostrador) y `sale-from-order.ts` (pedido entregado) | EXISTENTE |
| DEV | `DevolucionCliente` con estados hasta `PROCESADA` | EXISTENTE |
| Outbox (D-RED-14, D2) | Publicación de `sales.*` y `returns.*` | PENDIENTE (no existe; plan B en §36) |

## 10. Glosario

| Término | Significado |
|---|---|
| Código | Palabra corta (3–20 caracteres, letras y números) que identifica a un creador en un comercio |
| Link | URL de la tienda con `?ref=CODIGO` |
| Captura | Registro de que una operación (checkout, pedido o venta) llegó con un código |
| Atribución | Registro de que una venta confirmada pertenece a un código; máximo una por venta |
| Ajuste | Descuento sobre una atribución por anulación o devolución |
| Monto atribuido | Total de productos de la venta, sin envío y neto de descuentos (D-ATR-04) |
| Autocompra | El comprador es el mismo usuario que el creador; no se atribuye |

## 11. Procesos AS-IS

| Hecho | Evidencia |
|---|---|
| Venta de mostrador: `SalesService.create` → `createSale` → `tx.venta.create`; canales `presencial` y `online` | `apps/api/src/sales/sales.service.ts:349,360,443`; `dto/create-sale.dto.ts:18` |
| La tienda no crea el pedido al confirmar: `openCheckout` crea un `CheckoutPedido` (líneas en JSON, `canalOrigen` `web` o `messaging`) y el `Pedido` nace en `closeCheckout`, que solo llama el cierre del pago de Mercado Pago | `src/store/store.service.ts:447,477`; `src/payments/mercadopago/mercadopago-checkout.service.ts:430`; `model CheckoutPedido` |
| El checkout también se arma desde el chat del negocio | `src/messaging/messaging.service.ts:3020` (`openCheckout`) |
| El pedido se vuelve venta **al entregarse**, en la misma transacción (D-SAL-07, OR-B4-056); **una venta por pedido** | `src/sales/sale-from-order.ts`; `Venta @@unique([businessId, pedidoId])` |
| El envío del pedido va aparte del `total` (es del repartidor) | `Venta.envio…` (comentario OR-B4-054/056) |
| Estados de venta: `CONFIRMADA`, `ANULADA`; la anulación escribe `VENTA_ANULADA` en el AuditLog | `enum EstadoVenta`; `sales.service.ts:872-887` |
| Devoluciones de clientes con ítems; estados `SOLICITADA`, `AUTORIZADA`, `RECIBIDA`, `PROCESADA` | `DevolucionCliente`, `enum EstadoDevolucion`, `src/devoluciones/` |
| `Oferta` no tiene código ni cupón | `model Oferta` |
| El panel ya tiene el ítem **Red** con las tabs Creadores y Favoritos (roles OWNER, ADMIN, VENDEDOR) | `components/panel/AppShell.tsx:151-159` |
| La persona ya tiene «Mi perfil en la Red» con capacidades CREADOR y CANDIDATO | `routes/_customer.cuenta_.red.tsx`; `src/network-profiles/network-profiles.controller.ts` |
| Un creador puede **bloquear** un comercio | `model CreatorBlock`; `POST/DELETE /red/creador/bloqueos/:businessId` |
| Permisos de la Red existentes: `CREATORS_VIEW`, `CREATORS_MANAGE`; no hay `ATTRIBUTION_*` | `src/authorization/role-catalog.ts:85-86` |
| No hay atribución, ni códigos, ni outbox, ni eventos publicados; la tienda no lee `?ref=` | búsqueda en `apps/api/src`, `prisma/schema.prisma` y `apps/wapsell-remix/app` |
| El período de consultas sigue el patrón de `payments-query.service` (máximo 366 días, `PERIODO_DEMASIADO_LARGO`) | `src/payments/payments-query.service.ts:6,22` |

## 12. Procesos TO-BE

| ID | Proceso | Disparador | Resultado |
|---|---|---|---|
| P-ATR-01 | Proponer y aceptar un código | El comercio elige un creador | Código `ACTIVO` cuando el creador acepta |
| P-ATR-02 | Capturar en la tienda | El comprador abre el checkout con código guardado o escrito | `AttributionCapture` en la TX del checkout y, al pagarse, en la del pedido (D-ATR-08) |
| P-ATR-03 | Capturar en el mostrador | El vendedor escribe el código | `AttributionCapture(VENTA)` en la TX de la venta, o aviso `NO_VALIDA` |
| P-ATR-04 | Atribuir | `sales.SaleCompleted` | `AttributionRecord` o rechazo registrado en PI |
| P-ATR-05 | Revertir | `sales.SaleVoided` o devolución procesada | `AttributionAdjustment`; `REVERTIDA` si llega al total |
| P-ATR-06 | Consultar | El comercio o el creador abre su tablero | Totales netos del período |

## 13. Catálogo de procesos y subprocesos

| Proceso | Subprocesos | BPMN |
|---|---|---|
| P-ATR-01 | Proponer, aceptar o rechazar, pausar, activar, dar de baja | — (estados en §21.1) |
| P-ATR-02, 03, 04 | Validar código, capturar, heredar la captura del pedido, atribuir, rechazar autocompra | `ATR-de-la-captura-a-la-atribucion.bpmn` |
| P-ATR-05 | Anulación total, devolución parcial o total, tope de ajustes | `ATR-reversion.bpmn` |
| P-ATR-06 | Resumen por creador, detalle por venta | — |

## 14. Casos de uso y escenarios

| ID | Escenario | Resultado esperado |
|---|---|---|
| CU-ATR-01 | El comercio propone `JUANA10` a @juana.cocina | Código `PROPUESTO`; Juana lo ve en Mis códigos |
| CU-ATR-02 | Juana acepta | `ACTIVO`; el comercio puede copiar el link |
| CU-ATR-03 | Un comprador entra por el link, paga con Mercado Pago, el pedido se entrega | Una atribución por el total de productos sin envío |
| CU-ATR-04 | En el mostrador el cliente dice `JUANA10` | Captura en la venta y atribución |
| CU-ATR-05 | El código escrito no existe | La venta se registra; aviso «El código no es válido» |
| CU-ATR-06 | La venta se anula | Atribución `REVERTIDA` |
| CU-ATR-07 | Se devuelve la mitad | Ajuste por la mitad; sigue `VIGENTE` |
| CU-ATR-08 | Juana compra con su propio código | No se atribuye; PI registra `AttributionRejected(SELF)` |
| CU-ATR-09 | Juana bloqueó al comercio | El comercio no puede proponerle códigos (D-ATR-09) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-ATR-01 | Como dueño, quiero saber qué me vende cada creador | El tablero muestra ventas y monto neto por creador en el período; coincide con la suma de atribuciones menos ajustes |
| HU-ATR-02 | Como creadora, quiero ver lo que generé en cada comercio | Veo cantidad, monto y fecha por venta; nunca nombre, email, dirección ni productos del comprador |
| HU-ATR-03 | Como vendedor, quiero cargar el código sin trabar la venta | Un código inválido muestra un aviso amarillo y la venta queda registrada |
| HU-ATR-04 | Como creadora, quiero decidir con qué comercios me asocio | Un código queda activo solo si lo acepto; si bloqueo al comercio no me puede proponer |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-ATR-001 | Un código pertenece a **un negocio y un creador**. Solo vale en su negocio | PROPUESTO (aprobado) |
| BR-ATR-002 | El comercio **propone** el código al @alias de un creador con CREADOR activa y perfil publicado. Queda `ACTIVO` solo cuando **el creador acepta** (D-ATR-01) | PROPUESTO (aprobado) |
| BR-ATR-003 | Link: la tienda guarda en el navegador `{codigo, vistoAt}` del **último** link visitado **de ese negocio**, durante **7 días** (D-RED-06, D-ATR-07). Si llega otro código del mismo negocio, reemplaza al anterior | PROPUESTO (aprobado) |
| BR-ATR-004 | En el checkout se captura el código guardado y vigente, o el que escriba el comprador. **El escrito a mano gana** sobre el link, porque es más reciente e intencional | PROPUESTO (aprobado) |
| BR-ATR-005 | En el mostrador, el vendedor escribe el código. Si no existe, está pausado o es de otro negocio, el sistema lo rechaza con un mensaje y **la venta sigue sin atribución**: nunca se bloquea una venta (R-RED-014) | PROPUESTO (aprobado) |
| BR-ATR-006 | La captura se escribe **en la misma transacción** que la operación (D-RED-15) y en su propia tabla; `Venta` y `Pedido` **no cambian** (R-RED-012/013) | PROPUESTO (aprobado) |
| BR-ATR-007 | La atribución nace al recibir `sales.SaleCompleted`: busca la captura de la venta o, si la venta viene de un pedido, la del pedido. Sin captura no hay atribución | PROPUESTO (aprobado) |
| BR-ATR-008 | **Autocompra**: si el comprador de la venta es el mismo `User` que el creador, no se atribuye; se registra en PI como `AttributionRejected(SELF)` | PROPUESTO (aprobado) |
| BR-ATR-009 | `montoAtribuido` = total de productos de la venta, **sin envío** y neto de descuentos (OR-B4-054, D-ATR-04) | PROPUESTO (aprobado) |
| BR-ATR-010 | `SaleVoided` → ajuste por el total atribuido; la atribución pasa a `REVERTIDA` | PROPUESTO (aprobado) |
| BR-ATR-011 | Devolución → ajuste proporcional a lo devuelto, al llegar al estado que fije D-ATR-11 | PROPUESTO (aprobado; el estado es PROCESADA por D-ATR-11 A, aprobada 2026-12-28) |
| BR-ATR-012 | Pausar o dar de baja un código no toca atribuciones pasadas; solo deja de capturar nuevas. Una captura hecha con el código activo se respeta aunque el código se pause antes de la entrega | PROPUESTO (aprobado) |
| BR-ATR-013 | El creador ve fecha, monto atribuido y estado; **nunca** nombre, email, dirección ni los productos que compró una persona (D-ATR-05) | PROPUESTO (aprobado) |
| BR-ATR-014 | Si el código se pausa porque el creador suspendió su capacidad (SSD-PRF-001), deja de capturar al instante | PROPUESTO (aprobado) |
| BR-ATR-015 | Un pedido que el comprador paga al recibir cuenta igual: se atribuye al nacer la venta, sin importar el medio (D-ATR-06). Hoy todo pedido de la tienda nace pago por Mercado Pago (§11) | PROPUESTO (aprobado) |
| BR-ATR-016 | La captura de la tienda se guarda al abrir el checkout y pasa al pedido en la misma transacción que lo crea (D-ATR-08) | PROPUESTO (D-ATR-08 A, aprobada 2026-12-28) |
| BR-ATR-017 | Un comercio que el creador bloqueó no puede proponerle códigos (D-ATR-09) | PROPUESTO (D-ATR-09 A, aprobada 2026-12-28) |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Código con formato inválido (fuera de 3–20 o con símbolos) | 400 en el panel; en la venta, `NO_VALIDA` y la venta sigue |
| Alias inexistente o perfil no público | 404 `CREADOR_NO_ENCONTRADO` |
| Código ya usado en el negocio | 409 `CODIGO_EN_USO` |
| El creador ya tiene un código activo en el negocio | 409 `CREADOR_YA_TIENE_CODIGO` (D-ATR-02) |
| El creador bloqueó al comercio | 404 `CREADOR_NO_ENCONTRADO`, para no revelar el bloqueo (PROPUESTO, D-ATR-09) |
| Aceptar un código ajeno | 404 (pertenencia, R-RED-008) |
| Período mal formado o mayor a 366 días | 400 `PERIODO_INVALIDO`, `PERIODO_DEMASIADO_LARGO` |
| Evento repetido | Se ignora por `eventId` único |
| Suma de ajustes mayor que lo atribuido | Se recorta al saldo y PI lo registra |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class AttributionCode {
    +codigo
    +estado
    +proponer()
    +aceptar()
    +rechazar()
    +pausar()
    +activar()
    +darDeBaja()
  }
  class AttributionCapture {
    +origenTipo
    +origenId
    +via
  }
  class AttributionRecord {
    +ventaId
    +montoAtribuido
    +estado
    +ajustar(monto)
  }
  class AttributionAdjustment {
    +motivo
    +monto
  }
  AttributionCode "1" --> "*" AttributionCapture
  AttributionCapture "1" --> "0..1" AttributionRecord
  AttributionRecord "1" --> "*" AttributionAdjustment
```

Agregados: **Código** (raíz `AttributionCode`) y **Atribución** (raíz `AttributionRecord`, con sus ajustes). La captura es un hecho inmutable escrito por el puerto.

## 19. Modelo de datos conceptual y lógico

Cuatro tablas nuevas, todas por negocio, con FKs compuestas `(businessId, …)` y `Restrict` (ADR-DAT-020) y RLS por negocio. `Venta`, `Pedido` y `CheckoutPedido` no cambian (con D-ATR-08 A). El creador lee **por un puerto de persona** que filtra por `creadorUserId` y nunca devuelve datos del comprador. Con D-ATR-08 A, `origenTipo` suma el valor `CHECKOUT`.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ AttributionCode : "emite"
  User ||--o{ AttributionCode : "creador"
  AttributionCode ||--o{ AttributionCapture : "usado en"
  AttributionCapture ||--o| AttributionRecord : "se convierte en"
  Venta ||--o| AttributionRecord : "atribuida (máx. 1)"
  AttributionRecord ||--o{ AttributionAdjustment : "reversiones"
  AttributionCode {
    string businessId PK
    string id PK
    string creadorUserId FK "User con CREADOR"
    string codigo "3-20 [A-Z0-9], único por negocio"
    string estado "PROPUESTO|ACTIVO|PAUSADO|BAJA"
    datetime aceptadoAt "el creador aceptó"
    string creadoPorUsuarioId FK
    datetime createdAt
  }
  AttributionCapture {
    string businessId PK
    string id PK
    string origenTipo "CHECKOUT|PEDIDO|VENTA"
    string origenId "checkoutId, pedidoId o ventaId"
    string codeId FK
    string via "LINK|CODIGO_MOSTRADOR|CODIGO_CHECKOUT"
    datetime capturadoAt
    datetime linkVistoAt "si via=LINK"
  }
  AttributionRecord {
    string businessId PK
    string id PK
    string ventaId FK "único por negocio"
    string codeId FK
    string creadorUserId FK
    decimal montoAtribuido "18,2, productos sin envío"
    string estado "VIGENTE|REVERTIDA"
    string eventId "evento que la creó"
    datetime createdAt
  }
  AttributionAdjustment {
    string businessId PK
    string id PK
    string recordId FK
    string motivo "ANULACION|DEVOLUCION"
    string origenId "ventaId o devolucionId"
    decimal monto "18,2, negativo"
    string eventId "único"
    datetime createdAt
  }
```

| Tabla | Dueño (R-RED-006) | Restricciones clave |
|---|---|---|
| `AttributionCode` | **C**: negocio + creador | `(businessId, id)`; único `(businessId, codigo)`; único `(businessId, creadorUserId)` activo (D-ATR-02) |
| `AttributionCapture` | **N**: negocio | Único `(businessId, origenTipo, origenId)`: **una captura por operación** |
| `AttributionRecord` | **C** | Único `(businessId, ventaId)`: **una atribución por venta**; único `eventId` |
| `AttributionAdjustment` | **C** | Único `eventId`; la suma de ajustes nunca supera `montoAtribuido` (servicio y test) |

## 21. Estados y transiciones

### 21.1 Código (PROPUESTO, aprobado)

```mermaid
stateDiagram-v2
  [*] --> Propuesto: comercio lo crea para @alias
  Propuesto --> Activo: creador acepta
  Propuesto --> Baja: creador rechaza o comercio retira
  Activo --> Pausado: comercio o capacidad suspendida
  Pausado --> Activo: comercio
  Activo --> Baja: comercio o bloqueo (D-ATR-09)
  Pausado --> Baja
  Baja --> [*]
```

### 21.2 Atribución (PROPUESTO, aprobado)

```mermaid
stateDiagram-v2
  [*] --> Vigente: SaleCompleted con captura
  Vigente --> Vigente: devolución parcial (ajuste)
  Vigente --> Revertida: anulación o devolución total
  Revertida --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Atribución — contexto
  Person(owner, "Comercio", "Owner o Admin")
  Person(cre, "Creador", "Persona con CREADOR")
  Person(comp, "Comprador")
  System(sys, "Wapsell", "Panel, tienda, PWA de la persona y API")
  System_Ext(mp, "Mercado Pago", "Cobra el checkout")
  Rel(owner, sys, "Propone códigos y mira el tablero")
  Rel(cre, sys, "Acepta y ve resultados")
  Rel(comp, sys, "Entra por el link o dice el código")
  Rel(mp, sys, "Aviso de pago que cierra el checkout")
```

```mermaid
C4Container
  title Atribución — contenedores
  Container(panel, "Panel", "Remix", "Tab Atribución y campo en Ventas (PROPUESTO)")
  Container(tienda, "Tienda y PWA", "Remix", "Captura de ?ref= y modo creador (PROPUESTO)")
  Container(api, "API", "NestJS", "attribution (PROPUESTO)")
  Container(worker, "Worker", "NestJS", "Consume eventos o lee ventas nuevas (plan B)")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Ventas, pedidos, checkouts y tablas de atribución")
  Rel(panel, api, "Bearer")
  Rel(tienda, api, "Bearer de persona o público")
  Rel(api, db, "Por negocio")
  Rel(worker, db, "Por negocio")
```

```mermaid
C4Component
  title Atribución — componentes (PROPUESTO)
  Container_Boundary(api, "API") {
    Component(port, "AttributionCapturePort", "Puerto", "Valida y escribe la captura en la TX del llamador")
    Component(codes, "CodeService", "Servicio", "Proponer, aceptar, pausar, baja")
    Component(rec, "AttributionRecorder", "Consumidor", "Captura a atribución y reversiones")
    Component(q, "AttributionQuery", "Consulta", "Tablero del comercio y del creador")
  }
  Rel(rec, port, "lee capturas")
  Rel(q, rec, "")
```

## 23. Arquitectura backend

| Pieza | Ubicación | Estado |
|---|---|---|
| Módulo `attribution` | `apps/api/src/attribution/` | PROPUESTO |
| `AttributionCapturePort.capture(tx, businessId, origen, codigo)` | Exportado por `attribution`; lo llaman `sales`, `store` (checkout y cierre) | PROPUESTO |
| Consumidor de eventos | Worker del outbox (D-RED-14) o lector de ventas nuevas (plan B) | PROPUESTO |
| Cliente de base | `forCompany(businessId)`; el lector del plan B usa el cliente de sistema, que requiere entrar en la lista de ADR-DAT-019 | PROPUESTO |
| Endpoints de la persona | Junto a `network-profiles` (`/red/creador/...`), con el mismo `person(authorization)` | PROPUESTO |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

- `POST /ventas` (`CreateSaleDto`), creación del checkout en la tienda (`public-store.controller.ts:349`) y en el chat, `closeCheckout` desde el pago.
- `/red/perfil`, `/red/capacidades/:tipo/*`, `/red/creadores/*`, `/red/creador/bloqueos/:businessId`.

### 24.2 PROPUESTO — captura (adenda SSD-ORD-SAL-ADENDA-RED-001)

| Lugar | Cambio | Compatibilidad |
|---|---|---|
| `CreateSaleDto` | Campo opcional `codigoAtribucion?: string` (3–20, `[A-Za-z0-9]`, se pasa a mayúsculas) | Opcional |
| Apertura del checkout de la tienda | Campos opcionales `codigoAtribucion`, `codigoVia`, `linkVistoAt` (la adenda los ubica en «la creación del pedido de tienda»; en el código ese paso es `openCheckout`, D-ATR-08) | Opcional |
| Respuesta de la venta | Campo opcional `atribucion?: { codigo, estado: 'CAPTURADA' \| 'NO_VALIDA' }` | Campo nuevo |

El puerto devuelve `NO_VALIDA` en vez de lanzar error (BR-ATR-005). Es la única dependencia síncrona del ERP hacia la Red.

### 24.3 PROPUESTO — endpoints del módulo

| Método y ruta | Permiso | Descripción |
|---|---|---|
| `GET /red/atribucion/codigos` | `ATTRIBUTION_VIEW` (OWNER, ADMIN) | Lista los códigos del negocio |
| `POST /red/atribucion/codigos` | `ATTRIBUTION_MANAGE` (OWNER, ADMIN) | `{ creadorAlias, codigo }` → `PROPUESTO`. Errores: 404 `CREADOR_NO_ENCONTRADO`, 409 `CODIGO_EN_USO`, 409 `CREADOR_YA_TIENE_CODIGO` |
| `POST /red/atribucion/codigos/:id/{pausar,activar,baja}` | `ATTRIBUTION_MANAGE` | Cambios de estado |
| `GET /red/atribucion/resumen?desde&hasta` | `ATTRIBUTION_VIEW` | Por creador: ventas, monto neto, reversiones (suma en JS: la extensión no soporta `groupBy`) |
| `GET /red/atribucion/alertas` | `ATTRIBUTION_VIEW` | Códigos activos para revisar (§28.D): desde 10 ventas en 30 días y 30% anuladas o devueltas |
| `GET /red/atribucion/ventas?codigo&desde&hasta&page` | `ATTRIBUTION_VIEW` | Detalle por venta (N.º, fecha, monto, estado) |
| `GET /red/creador/codigos` | Persona con CREADOR | Sus códigos en todos los negocios, con su estado |
| `POST /red/creador/codigos/:businessId/:id/{aceptar,rechazar}` | Persona dueña del código | Verifica pertenencia (R-RED-008) |
| `GET /red/creador/atribuciones?desde&hasta` | Persona con CREADOR | Por negocio: cantidad y monto; sin datos del comprador (BR-ATR-013) |

## 25. Eventos de dominio e integración

| Evento | Payload (sin datos personales, R-RED-019) | Estado |
|---|---|---|
| Consume `sales.SaleCompleted` v1 | `{ ventaId, pedidoId?, total, envio, compradorUserId? }` (el productor lo define en la adenda) | PROPUESTO |
| Consume `sales.SaleVoided` v1 | `{ ventaId }` | PROPUESTO |
| Consume `returns.ReturnCompleted` v1 | `{ devolucionId, ventaId, montoDevuelto }`; se emite al estado que fije D-ATR-11 | PROPUESTO |
| Emite `attribution.AttributionRecorded` v1 | `{ recordId, ventaId, codeId, creadorUserId, montoAtribuido }` | PROPUESTO |
| Emite `attribution.AttributionReversed` v1 | `{ recordId, adjustmentId, motivo, monto }` | PROPUESTO |

Idempotencia: `eventId` único en Record y Adjustment (R-RED-016). Hoy no existe outbox ni ningún evento publicado (EXISTENTE: ausencia).

## 26. Arquitectura frontend

| Superficie | Ruta | Estado |
|---|---|---|
| Panel · Red · Atribución | `_business.panel.atribucion.tsx` (tab nueva en el ítem `red` de `AppShell.tsx`, roles OWNER y ADMIN) | PROPUESTO |
| Panel · Ventas | `_business.panel.ventas.tsx`: campo «Código de creador» | EXISTENTE la pantalla; PROPUESTO el campo |
| Panel · Creadores | `_business.panel.creadores.tsx`: acción «Proponer código» en la ficha | EXISTENTE la pantalla; PROPUESTO la acción |
| Tienda | `_customer.tienda_.$slug.tsx`: lee `?ref=`, cookie por negocio, campo en el checkout | EXISTENTE la pantalla; PROPUESTO la captura |
| PWA de la persona | `_customer.cuenta_.red_.codigos.tsx` y `..._.resultados.tsx` junto a «Mi perfil en la Red» | PROPUESTO |

Las vistas del panel cumplen el skill `panel-layout` (encabezado, KPIs, filtros, listado 7 / detalle 5).

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel · Red"]
    CR["Creadores (EXISTENTE)"]
    V01["ATR-V01 Atribución"]
    V02["ATR-V02 Nuevo código"]
    V03["ATR-V03 Ventas atribuidas"]
  end
  subgraph Ventas["Panel · Ventas"]
    V06["ATR-V06 Campo Código de creador"]
  end
  subgraph Persona["PWA de la persona"]
    PR["Mi perfil en la Red (EXISTENTE)"]
    V04["ATR-V04 Mis códigos"]
    V05["ATR-V05 Mis resultados"]
  end
  subgraph Tienda["Tienda"]
    V07["ATR-V07 Captura del link y del código"]
  end
  CR -- "Proponer código" --> V02
  V01 --> V02
  V01 --> V03
  PR --> V04
  V04 --> V05
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Comercio: ATR-V02 propone"] --> B["Creador: ATR-V04 acepta"]
  B --> C["Comercio: copia el link en ATR-V01"]
  C --> D["Comprador: ATR-V07 tienda con ?ref="]
  D --> E["Venta al entregar"]
  E --> F["ATR-V01 y ATR-V05 muestran la venta"]
```

### 27.3 User journey

```mermaid
journey
  title Del código a la venta medida
  section Acordar
    Propone un código a un creador: 4: Comercio
    Acepta el código: 5: Creador
  section Vender
    Comparte el link: 5: Creador
    Compra por el link: 4: Comprador
    Dice el código en el mostrador: 4: Comprador
  section Medir
    Ve ventas por creador: 5: Comercio
    Ve sus resultados sin datos del comprador: 5: Creador
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["ATR-V01 Atribución"]
    K["KPIs: ventas, monto neto, creadores, % con código"] --> L["Listado de códigos"] --> D["Detalle: historial, Pausar, Copiar link"]
  end
  subgraph V02["ATR-V02 Nuevo código"]
    AL["@alias"] --> CO["Código sugerido"] --> PV["Vista previa del link"]
  end
  L -- "Nuevo código" --> AL
  PV -- "POST /red/atribucion/codigos" --> API["API"]
  D -- "POST .../pausar" --> API
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Vacio: sin códigos
  Cargando --> ConDatos
  Cargando --> Error
  Vacio --> ConDatos: código propuesto
  ConDatos --> Exito: acción hecha
  Exito --> ConDatos
  Error --> Cargando: reintentar
```

### ATR-V01 — Atribución (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Ruta | Panel · Red · Atribución |
| Encabezado | «RED · Atribución» con selector de período |
| KPIs (4) | Ventas atribuidas, monto atribuido neto, creadores activos, % de ventas con código |
| Filtros | Búsqueda por @alias o código; estado |
| Listado (7 col) | Código, @alias, estado, ventas, monto |
| Detalle (5 col) | Aceptación, historial, Pausar / Activar / Dar de baja, «Copiar link» |
| Estados | Vacío «Todavía no tenés creadores. Proponé un código a un creador para medir qué te vende»; carga; error; éxito |
| Permiso | `ATTRIBUTION_VIEW`; acciones con `ATTRIBUTION_MANAGE` |

### ATR-V02 — Nuevo código (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Forma | Drawer desde ATR-V01 o desde la ficha del creador en Creadores |
| Campos | @alias (autocompleta solo perfiles públicos con CREADOR y sin bloqueo al comercio), código sugerido y editable, vista previa del link |
| Errores | En línea: `CREADOR_NO_ENCONTRADO`, `CODIGO_EN_USO`, `CREADOR_YA_TIENE_CODIGO` |
| Éxito | «Código propuesto a @juana.cocina, espera que lo acepte» |

### ATR-V03 — Ventas atribuidas (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Forma | Tab interna o filtro de ATR-V01 |
| Columnas | N.º de venta (link a la venta), fecha, código, monto, estado (Vigente / Revertida) |
| Paginación | 20 por página, como el resto del panel |

### ATR-V04 — Mis códigos (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Ruta | PWA de la persona, junto a «Mi perfil en la Red» |
| Contenido | Propuestas pendientes (Aceptar / Rechazar) y códigos activos por comercio, con «Copiar link» |

### ATR-V05 — Mis resultados (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Por comercio y período: ventas y monto atribuido neto |
| Privacidad | Sin nombre, email, dirección ni productos del comprador (BR-ATR-013) |

### ATR-V06 — Campo «Código de creador» en Ventas (cambio chico en una pantalla EXISTENTE)

| Atributo | Especificación |
|---|---|
| Ubicación | `_business.panel.ventas.tsx`, debajo del medio de pago |
| Comportamiento | Opcional. Si la respuesta trae `NO_VALIDA`, aviso amarillo «El código no es válido; la venta se registró sin él». **No bloquea** |

### ATR-V07 — Captura en la tienda (cambio en una pantalla EXISTENTE)

| Atributo | Especificación |
|---|---|
| Link | La ruta de la tienda lee `?ref=`, lo guarda (cookie propia por negocio, 7 días, `SameSite=Lax`) y lo quita de la URL |
| Checkout | Campo «¿Te recomendó alguien? Código (opcional)», precargado si hay uno guardado y editable |
| Privacidad | La cookie se informa en la política de privacidad (D-ATR-07) |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Dos registros de eventos nuevos, siguiendo los cuatro que ya existen en `src/process-intelligence/` (pedido, caja, ventas, pagos): **Código** (case_id = codeId) y **Venta atribuida** (case_id = ventaId). Se agrega la bandera `--attribution-log` a `process-check.cli.ts` (EXISTENTE, sin script npm ni CI).

### 28.B Contrato canónico

| Caso | Actividades |
|---|---|
| Código | CodeProposed → CodeAccepted / CodeRejected → CodePaused / CodeResumed → CodeRetired |
| Venta atribuida | CaptureRecorded (via) → AttributionRecorded \| AttributionRejected(SELF / NO_CAPTURE) → AttributionAdjusted → AttributionReversed |

Columnas: `case_id`, `activity`, `timestamp`, `businessId`, `via`, `monto`. Sin datos personales del comprador.

### 28.C Análisis

- Tiempo desde que se propone un código hasta que se acepta.
- Proporción de link frente a código.
- Conversión de capturas en atribuciones (cuántos checkouts capturados llegan a venta).
- Tasa de reversión por código.

### 28.D Data Mining

Patrones de proceso por código: picos de ventas atribuidas seguidos de anulaciones; muchas ventas mínimas con un mismo código. Son **alertas al comercio sobre el código, nunca puntajes de personas** (D-CASH-20).

**Umbral (Owner, 2027-01-02):** se avisa de un código `ACTIVO` que en los últimos 30 días juntó 10 ventas o más y tiene el 30% o más revertidas. El aviso no pausa nada: decide el comercio.

### 28.E Process Mining

Descubrimiento del camino checkout → pedido → entrega → venta con captura, para medir cuántas capturas se pierden en pedidos cancelados o vencidos.

### 28.F Visualización

KPIs de ATR-V01; serie de capturas y atribuciones por semana en Reportes (a definir con SSD-RPT-001).

### 28.G Gobierno de datos

El creador nunca accede al registro de procesos. Retención igual que el AuditLog del negocio. Sin dimensión de persona compradora (D-SAL-14).

## 29. Seguridad y aislamiento multi-tenant

- El comercio A no ve códigos ni atribuciones de B; el creador solo ve lo suyo. Tests en modo `shadow` y `enforce`.
- Aceptar un código verifica `creadorUserId = persona del token`.
- Autocompra (BR-ATR-008).
- Fuerza bruta de códigos en la tienda: límite de uso en la validación del checkout; el mismo mensaje para inexistente, pausado o de otro negocio.
- Un bloqueo del creador (`CreatorBlock`) se respeta sin revelarlo (D-ATR-09).

## 30. Integridad transaccional y concurrencia

- La captura va en la misma transacción que el checkout, el pedido o la venta (D-RED-15). Si el código es inválido, la transacción sigue sin captura.
- Con D-ATR-08 A, `closeCheckout` copia la captura `CHECKOUT` a `PEDIDO` dentro de la TX que reclama el checkout (`updateMany` a `PAGADO`) y crea el pedido; un segundo cierre no crea nada porque el reclamo falla.
- Único `(businessId, ventaId)` en `AttributionRecord` y `eventId` único: un evento repetido no duplica.
- La suma de ajustes se calcula con bloqueo de la fila de la atribución.

## 31. Auditoría y trazabilidad

AuditLog: `ATRIBUCION_CODIGO_PROPUESTO`, `ATRIBUCION_CODIGO_ACEPTADO`, `ATRIBUCION_CODIGO_RECHAZADO`, `ATRIBUCION_CODIGO_PAUSADO`, `ATRIBUCION_CODIGO_BAJA` (PROPUESTOS). Las atribuciones y ajustes se rastrean por `eventId` hasta la venta, la anulación (`VENTA_ANULADA`, EXISTENTE) o la devolución.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Atraso del consumidor (segundos desde la venta) | Alerta si p95 > 60 s |
| Capturas `NO_VALIDA` por negocio y hora | Indicio de fuerza bruta |
| Eventos rechazados por idempotencia | Salud del outbox |
| Ajustes recortados | Inconsistencias a revisar |

## 33. Requisitos no funcionales

- La captura suma < 10 ms a la transacción (una lectura indexada y un insert).
- Atribución p95 < 60 s después de la venta (NFR-RED-02).
- Con el worker caído, las ventas siguen; las atribuciones se ponen al día solas cuando vuelve.
- Tablero del comercio < 1 s para 366 días y 10 000 ventas atribuidas.

## 34. Testing y estrategia QA

| Nivel | Casos |
|---|---|
| Unit | Normalización del código; regla de 7 días y último código; prioridad escrito sobre link; ajuste proporcional; suma de ajustes ≤ atribuido |
| Integración (DB tipo CI, ambos modos) | Venta de mostrador con código válido → captura y atribución; código inválido → venta OK sin captura; checkout con link → pago → pedido con captura → entrega → **una** atribución; checkout vencido → nada; anulación → revertida; devolución parcial → ajuste; autocompra → rechazada; evento duplicado → una sola atribución; aislamiento entre negocios; el creador no ve datos del comprador; comercio bloqueado no propone |
| Frontend (vitest) | ATR-V01 a V07; aviso `NO_VALIDA` en Ventas; captura de `?ref=` |
| E2E | Link → checkout → pago → entrega → aparece en el tablero del comercio y del creador |

## 35. Criterios UAT

1. El dueño propone un código y no queda activo hasta que el creador acepta.
2. Una compra por el link, entregada, aparece una sola vez en el tablero del comercio y en el del creador.
3. En el mostrador, un código inválido no frena la venta y muestra el aviso.
4. Al anular la venta, el tablero descuenta el monto.
5. El creador no ve quién compró ni qué compró.
6. Un comercio bloqueado por el creador no puede proponerle un código.

## 36. Migración y compatibilidad

1. **PR A (requiere outbox, D-RED-14):** los productores `sales.SaleCompleted`, `SaleVoided` y `returns.ReturnCompleted` emiten en sombra (SSD-RED-000 §16).
2. **PR B:** tablas de atribución, `AttributionCapturePort` y campos opcionales en `CreateSaleDto` y en el checkout. Captura activa; sin consumidor todavía.
3. **PR C:** consumidor, endpoints, panel (tab Atribución, campo en Ventas, acción en Creadores) y tienda (`?ref=`).
4. **PR D:** PWA de la persona (modo creador) y PI.

**Estado de PR B (2027-01-01), implementado:** migración `20270120010000_atribucion` y `apps/api/src/attribution/attribution-capture.ts`. Precisiones al programarlo, a confirmar por el Owner al revisar el PR:

- El puerto son funciones que reciben la transacción, como `recordAudit`, y no un servicio inyectado.
- Un código mal escrito responde `NO_VALIDA` también en la venta y en el checkout (§17, BR-ATR-005). La adenda ORD/SAL §3.2 pedía validarlo en el DTO, lo que habría frenado la venta con un 400.
- Un link con fecha futura (más de 5 minutos) cuenta como sin código, en vez de rechazar la compra.
- «Un código por creador» (D-ATR-02) se aplica a todo código que no esté en `BAJA`, también propuestos y pausados.
- Límite contra adivinar códigos (§29): 10 checkouts con código cada 10 minutos por cliente; pasado el límite la compra sigue y el código responde `NO_VALIDA`.

**Estado de PR C (2027-01-01), implementado:** API `/red/atribucion` y `/red/creador`, consumidor (`attribution-recorder.service.ts`), panel Red › Atribución, «Proponer código» en Creadores, campo en Ventas, `?ref=` y campo en la tienda, y política de privacidad. Se adelantaron de PR D las pantallas ATR-V04 y ATR-V05 (pedido del Owner, 2027-01-01): sin ellas nadie podría aceptar un código. Precisiones al programarlo, a confirmar por el Owner al revisar el PR:

- El consumidor corre cada 30 segundos y busca las capturas de ventas y pedidos que todavía no tienen atribución, en vez de guardar una marca de agua: una venta que se confirma tarde no se pierde. La fecha de la atribución es la de la venta.
- Una anulación revierte todo el saldo. Una devolución `PROCESADA` descuenta su monto, salvo que el reembolso esté `RECHAZADO`.
- Una autocompra (BR-ATR-008) no crea atribución; la captura queda.
- Una propuesta rechazada queda en `BAJA`, y el historial dice que la rechazó el creador. Un código en `BAJA` no se puede volver a usar en el mismo negocio: su historial sigue siendo de ese creador.
- Si el creador pausa su capacidad, sus códigos quedan `PAUSADO`; al volver, los reactiva el comercio.
- El vendedor consulta de quién es el código con `GET /red/atribucion/consulta` (permiso `SALES_CREATE`, D-ADS-01 A).
- Se agregaron el historial de cada código y su acción de auditoría al reactivarlo.
- El @alias se escribe, sin autocompletar; desde la ficha del creador llega cargado.
- El aviso al creador de que tiene una propuesta nueva y la parte de Process Intelligence (§28) quedan para PR D.

**Estado de PR D (2027-01-02), implementado:** aviso al creador y Process Intelligence. Las pantallas ATR-V04 y ATR-V05 ya estaban en PR C. Precisiones al programarlo, a confirmar por el Owner al revisar el PR:

- **Aviso de una propuesta:** email a la cuenta de Wapsell del creador (solo si confirmó su dirección), notificación en los navegadores donde activó los avisos y un cartel en «Mi perfil». Como mucho un aviso por día de cada negocio al mismo creador. Si falla el envío, la propuesta queda igual en «Mis códigos».
- Las notificaciones del navegador se guardan por tienda donde la persona es cliente: a un creador que no es cliente de ninguna le llega solo el email.
- **Registros de §28.A:** `attribution-event-log.ts` y `attribution-process.service.ts`, `--attribution-log` en `process-check.cli.ts`, el análisis de §28.C en su reporte y dos flujos («Códigos de creadores» y «Ventas con código») en Plataforma › Uso › Flujos.
- `AttributionRejected` no lleva motivo: no se guarda si fue autocompra o una cuenta borrada. `NO_CAPTURE` no se registra, porque sería cada venta sin código.
- **Alertas de §28.D (2027-01-02):** aviso en Inicio y en Atribución, para Owner y Admin. Cuenta las ventas que quedaron revertidas enteras (anuladas o devueltas del todo); una devolución parcial no suma. No se avisa por email. La alerta por muchas ventas mínimas con un mismo código no se hizo: no tiene umbral definido.
- **Queda pendiente:** la serie semanal en Reportes de §28.F (se define con SSD-RPT-001).

**Plan B si D2 se demora** (SSD-RED-000 §19): el consumidor de PR C lee las ventas nuevas desde la tabla, con una marca de agua por `createdAt` e id. Se cambia a eventos cuando exista el outbox, sin cambiar las tablas.

Todos los campos nuevos son opcionales: ninguna pantalla ni cliente actual se rompe.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-ATR-01 | Sin outbox no hay eventos | Plan B por marca de agua (§36) |
| R-ATR-02 | El código de la tienda se pierde entre el checkout y el pedido | D-ATR-08 |
| R-ATR-03 | Autocompra o ventas ficticias para inflar un código | BR-ATR-008 y alertas de proceso (§28.D) |
| R-ATR-04 | El comprador no sabe que se guarda una cookie | Política de privacidad (D-ATR-07) |
| R-ATR-05 | La adenda ORD/SAL describe la captura en «la creación del pedido de tienda», paso que en el código no recibe datos del navegador | D-ATR-08; la adenda se ajusta en su propio PR |

### 37.2 Decisiones

**Aprobadas por el Owner el 2026-12-17** (opción recomendada, sin cambios):

| ID | Pregunta | Opciones | Aprobada |
|---|---|---|---|
| D-ATR-01 | ¿El creador tiene que aceptar el código? | A) Sí, el comercio propone y el creador acepta · B) No, el comercio lo crea y listo · C) El creador lo pide y el comercio aprueba | **A** (nadie queda asociado a un comercio sin quererlo) |
| D-ATR-02 | ¿Cuántos códigos activos por creador en un mismo comercio? | A) Uno; las campañas (COL) reutilizan ese código · B) Varios · C) Uno por campaña | **A** para empezar |
| D-ATR-03 | ¿El código da descuento al comprador? | A) No por ahora; solo mide · B) Sí, vía una Oferta asociada al código · C) Sí, % fijo en el código | **A** (B en una segunda etapa, por Ofertas) |
| D-ATR-04 | Base del monto atribuido | A) Total de productos sin envío, neto de descuentos · B) Con envío · C) Margen | **A** |
| D-ATR-05 | ¿Qué ve el creador? | A) Cantidad, monto y fecha por venta, sin comprador ni productos · B) También los productos · C) Solo totales | **A** |
| D-ATR-06 | ¿Cuenta un pedido que el comprador paga en efectivo al recibirlo? | A) Sí: se atribuye al nacer la venta, sin importar el medio · B) Solo pagos online | **A** |
| D-ATR-07 | ¿El link guarda el código en el navegador del comprador? | A) Sí, cookie propia por negocio, 7 días, informada en la política de privacidad · B) Solo si el comprador está logueado · C) No guardar; solo el código escrito | **A** |

**Nuevas, APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC); salen de la reverificación del AS-IS. La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-ATR-08 | ¿Dónde vive el código de la tienda hasta que existe el pedido? (el pedido nace en `closeCheckout`, que llama el pago de Mercado Pago y no el navegador) | Captura con `origenTipo = CHECKOUT` al abrir el checkout; `closeCheckout` la pasa a `PEDIDO` en su misma TX. `CheckoutPedido` no cambia | Columna opcional `codigoAtribucion` en `CheckoutPedido` | Capturar solo en el pedido | **A — APROBADA 2026-12-28** (no toca tablas del ERP; C pierde el código porque el cierre no tiene la cookie) |
| D-ATR-09 | ¿Qué pasa si el creador bloqueó al comercio? | No se le puede proponer código y sus códigos en ese comercio pasan a `BAJA` | No se le puede proponer; los activos siguen | Ignorar el bloqueo | **A — APROBADA 2026-12-28** (respeta su decisión, igual que D-ATR-01) |
| D-ATR-10 | ¿Se captura el código en el checkout que arma el comercio en el chat? | No por ahora; solo tienda web y mostrador | Sí, el comercio escribe el código al armar el carrito | — | **A — APROBADA 2026-12-28** (primera etapa; B cuando se mida el uso del chat) |
| D-ATR-11 | ¿En qué estado de la devolución se descuenta la atribución? | `PROCESADA` (cuando la devolución terminó) | `RECIBIDA` (llegó la mercadería) | `AUTORIZADA` | **A — APROBADA 2026-12-28** (es el último estado; v0.1 decía «completada», que no existe) |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| Una venta, una atribución | Plan maestro §3.2 | P-ATR-04 | consumidor | ATR-V01 | Único `(businessId, ventaId)` y evento duplicado |
| BR-ATR-002 | D-ATR-01 | P-ATR-01 | `/red/creador/codigos/.../aceptar` | ATR-V02, V04 | Código activo solo tras aceptar |
| BR-ATR-003/004 | D-RED-06, D-ATR-07 | P-ATR-02 | checkout | ATR-V07 | Unit de la ventana y la prioridad |
| BR-ATR-005/006 | R-RED-012..014, D-RED-15 | P-ATR-03 | `POST /ventas` | ATR-V06 | Código inválido no frena la venta |
| BR-ATR-008 | Plan maestro §10 | P-ATR-04 | consumidor | — | Autocompra rechazada |
| BR-ATR-010/011 | v0.1, D-ATR-11 | P-ATR-05 | consumidor | ATR-V03 | Anulación y devolución parcial |
| BR-ATR-013 | R-RED-019, D-ATR-05 | P-ATR-06 | `/red/creador/atribuciones` | ATR-V05 | El creador no ve al comprador |
| BR-ATR-016 | D-ATR-08 | P-ATR-02 | `closeCheckout` | — | Checkout pagado → pedido con captura |
| BR-ATR-017 | D-ATR-09, SSD-CRE-001 | P-ATR-01 | `POST /red/atribucion/codigos` | ATR-V02 | Comercio bloqueado no propone |

## 39. Diagramas de secuencia

### 39.1 Online (link)

```mermaid
sequenceDiagram
  autonumber
  actor Cr as Creador
  actor C as Comprador
  participant T as Tienda
  participant S as store.service
  participant MP as Mercado Pago
  participant SA as sales
  participant A as attribution
  Cr->>C: comparte el link con ?ref=JUANA10
  C->>T: abre el link
  T->>T: guarda JUANA10 y vistoAt por 7 días (solo ese negocio)
  C->>T: confirma la compra
  T->>S: openCheckout con el código
  S->>S: TX: CheckoutPedido y captura CHECKOUT
  MP->>S: pago aprobado
  S->>S: TX closeCheckout: reclama, crea Pedido, captura PEDIDO
  SA->>SA: al entregar, TX: Venta desde el pedido y SaleCompleted
  SA-->>A: SaleCompleted
  A->>A: busca la captura y crea AttributionRecord
```

### 39.2 Mostrador

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant P as Panel Ventas
  participant SA as sales
  participant PT as AttributionCapturePort
  V->>P: carga la venta con JUANA10
  P->>SA: POST /ventas
  SA->>PT: capture(tx, negocio, VENTA, JUANA10)
  alt código activo de este negocio
    PT-->>SA: CAPTURADA
  else inválido
    PT-->>SA: NO_VALIDA
  end
  SA-->>P: venta registrada y estado del código
  P-->>V: aviso amarillo si NO_VALIDA
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-ATR-001-bpmn/ATR-de-la-captura-a-la-atribucion.bpmn`](SSD-ATR-001-bpmn/ATR-de-la-captura-a-la-atribucion.bpmn) | P-ATR-02, 03 y 04: captura en tienda o mostrador y atribución | Comprador, Comercio, Sistema | TO-BE conceptual |
| [`SSD-ATR-001-bpmn/ATR-reversion.bpmn`](SSD-ATR-001-bpmn/ATR-reversion.bpmn) | P-ATR-05: anulación y devolución | Comercio, Sistema | TO-BE conceptual |

Complementarios: estados en §21, C4 en §22, vistas en §27 y secuencias en §39.
