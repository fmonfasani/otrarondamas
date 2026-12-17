# SSD-ATR-001 — Atribución de ventas a creadores (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-ATR-01..07 **APROBADAS por el Owner 2026-12-17** (opción recomendada) |
| Fecha | 2026-12-17 |
| Módulo | N4 `attribution` (nuevo) |
| Depende de | SSD-RED-000, SSD-PRF-001 (capacidad CREADOR), outbox (D-RED-14) |
| Requiere adenda | SSD-ORD/SAL: captura del código en el pedido y en la venta (D-RED-15) |
| Bloquea | SSD-COL-001 (campañas), SSD-STL-001 (liquidaciones), SSD-BST-001 (Impulsa) |
| Decisiones que aplica | D-RED-06 (último código, 7 días), D-RED-15 (`AttributionCapture`), D-RED-02 (sin dinero de terceros), R-RED-011..014 |

---

## 1. Resumen

Le dice al comercio **qué ventas trajo cada creador**. Funciona con dos herramientas:

- un **link** (`wapsell.com/tienda/<slug>?ref=CODIGO`) para compras online;
- un **código** que el comprador dice en el mostrador o escribe al pagar.

Cada venta se atribuye **como máximo una vez**, y si se anula o se devuelve, la atribución se descuenta.

Analogía: es el talonario de «¿quién te recomendó?». El comercio le da a cada creador su propio talonario. Cuando la compra se concreta, la caja anota de qué talonario vino. Si después la compra se devuelve, la anotación se tacha.

## 2. Alcance

**Incluye:**
- códigos por comercio y creador;
- el link con el código;
- la captura del código en la tienda online y en el mostrador;
- la regla de último código dentro de 7 días;
- el registro de la atribución sobre la venta;
- la reversión por anulación o devolución;
- el tablero del comercio y la vista del creador;
- Process Intelligence y antifraude por proceso.

**Excluye:**
- descuentos por código: van por Ofertas y quedan para D-ATR-03;
- honorarios y pagos (STL-001);
- campañas con acuerdo (COL-001), que reutilizan estos códigos;
- seguimiento de clics en redes externas.

## 3. Actores

| Actor | Hace |
|---|---|
| Comercio (OWNER, ADMIN) | Crea, pausa y da de baja códigos; ve el tablero |
| Personal de mostrador (VENDEDOR) | Carga el código que dice el comprador |
| Creador (persona con CREADOR activa y perfil publicado) | Acepta el código; ve sus ventas atribuidas, sin datos del comprador |
| Comprador | Entra por el link o dice el código |
| Sistema (worker) | Convierte la captura en atribución al nacer la venta y la revierte |

## 4. AS-IS (verificado)

| Hecho | Evidencia |
|---|---|
| Venta de mostrador: `SalesService.create` → `createSale` → `tx.venta.create`; canales `presencial` y `online` | `src/sales/sales.service.ts:349,360,443`; `dto/create-sale.dto.ts:18` |
| Pedido online: nace en `tx.pedido.create` dentro de la tienda | `src/store/store.service.ts:477` |
| El pedido se vuelve venta **al entregarse**, en la misma transacción (D-SAL-07, OR-B4-056); **una venta por pedido** | `src/sales/sale-from-order.ts`; `Venta @@unique([businessId, pedidoId])` |
| El envío del pedido va aparte del `total` (es del repartidor) | `Venta` (comentario OR-B4-054/056) |
| Estados de venta: `CONFIRMADA`, `ANULADA` | `enum EstadoVenta` |
| Las devoluciones de clientes existen, con ítems | `DevolucionCliente`, `DevolucionClienteItem`, `src/devoluciones/` |
| `Oferta` no tiene código ni cupón | `model Oferta` |
| No hay atribución, ni códigos, ni eventos publicados | búsqueda; SSD-RED-000 §2 |

## 5. Decisión de diseño central: se atribuye la **venta**

| Opción | Problema |
|---|---|
| Atribuir el pedido | El pedido puede cancelarse, rechazarse o no pagarse; un pedido abierto se agranda (OR-B4-053) |
| Atribuir el pedido y la venta | **Doble atribución** de una misma operación (prohibido, plan maestro §3.2) |
| **Atribuir la venta** ✅ | Es el único punto donde terminan el mostrador y lo online, ya está paga y es única por pedido |

Flujo: el código se **captura** donde empieza la compra (pedido o venta de mostrador). Se **convierte en atribución** cuando existe la `Venta CONFIRMADA`. Si la venta viene de un pedido, hereda la captura del pedido.

## 6. Modelo de datos (PROPUESTO)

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
    string origenTipo "PEDIDO|VENTA"
    string origenId "pedidoId o ventaId"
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
    decimal montoAtribuido "18,2 — productos, sin envío"
    string estado "VIGENTE|REVERTIDA"
    string eventId "evento que la creó (idempotencia)"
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
| `AttributionRecord` | **C** | Único `(businessId, ventaId)`: **una atribución por venta** (regla del plan maestro); único `eventId` |
| `AttributionAdjustment` | **C** | Único `eventId`; la suma de ajustes nunca supera `montoAtribuido` (servicio + test) |

FKs compuestas `(businessId, …)` con `Restrict` (ADR-DAT-020). RLS por negocio. El creador lee **por un puerto de persona** que filtra por `creadorUserId` y nunca devuelve datos del comprador.

## 7. Reglas de negocio

| ID | Regla |
|---|---|
| BR-ATR-001 | Un código pertenece a **un negocio y un creador**. Solo vale en su negocio |
| BR-ATR-002 | El comercio **propone** el código al @alias de un creador con CREADOR activa y perfil publicado. Queda `ACTIVO` solo cuando **el creador acepta** (D-ATR-01) |
| BR-ATR-003 | Link: la tienda guarda en el navegador `{codigo, vistoAt}` del **último** link visitado **de ese negocio**, durante **7 días** (D-RED-06). Si llega otro código del mismo negocio, reemplaza al anterior |
| BR-ATR-004 | En el checkout se captura el código guardado y vigente, o el que escriba el comprador. **El escrito a mano gana** sobre el link, porque es más reciente e intencional |
| BR-ATR-005 | En el mostrador, el vendedor escribe el código. Si no existe, está pausado o es de otro negocio, el sistema lo rechaza con un mensaje y **la venta sigue sin atribución**: nunca se bloquea una venta (R-RED-014) |
| BR-ATR-006 | La captura se escribe **en la misma transacción** que el pedido o la venta (D-RED-15) y en su propia tabla; `Venta` y `Pedido` **no cambian** (R-RED-012/013) |
| BR-ATR-007 | La atribución nace al recibir `sales.SaleCompleted`: busca la captura de la venta o, si la venta viene de un pedido, la del pedido. Sin captura no hay atribución |
| BR-ATR-008 | **Autocompra**: si el comprador de la venta es el mismo `User` que el creador, no se atribuye; se registra en PI como `AttributionRejected(SELF)` |
| BR-ATR-009 | `montoAtribuido` = total de productos de la venta, **sin envío** (OR-B4-054). Base exacta según D-ATR-04 |
| BR-ATR-010 | `SaleVoided` → ajuste por el total atribuido; la atribución pasa a `REVERTIDA` |
| BR-ATR-011 | Devolución completada → ajuste proporcional a lo devuelto |
| BR-ATR-012 | Pausar o dar de baja un código no toca atribuciones pasadas; solo deja de capturar nuevas. Una captura hecha con el código activo se respeta aunque el código se pause antes de la entrega |
| BR-ATR-013 | El creador ve fecha, monto atribuido y estado; **nunca** nombre, email, dirección ni los productos que compró una persona (D-ATR-05) |
| BR-ATR-014 | Si el código se pausa porque el creador suspendió su capacidad (SSD-PRF-001), deja de capturar al instante |

### 7.1 Estados

```mermaid
stateDiagram-v2
  state "Código" as C {
    [*] --> Propuesto: comercio lo crea para @alias
    Propuesto --> Activo: creador acepta
    Propuesto --> Baja: creador rechaza / comercio retira
    Activo --> Pausado: comercio / capacidad suspendida
    Pausado --> Activo: comercio
    Activo --> Baja
    Pausado --> Baja
  }
  state "Atribución" as A {
    [*] --> Vigente: SaleCompleted + captura
    Vigente --> Vigente: devolución parcial (ajuste)
    Vigente --> Revertida: anulación / devolución total
  }
```

## 8. Flujos

### 8.1 Online (link)

```mermaid
sequenceDiagram
  autonumber
  actor Cr as Creador
  actor C as Comprador
  participant T as Tienda (Remix)
  participant S as store.service
  participant OB as Outbox
  participant SA as sales (entrega)
  participant A as attribution
  Cr->>C: comparte wapsell.com/tienda/slug?ref=JUANA10
  C->>T: abre el link
  T->>T: guarda {JUANA10, vistoAt} 7 días (solo ese negocio)
  C->>T: confirma el pedido
  T->>S: crea pedido + código
  S->>S: TX: pedido + AttributionCapture(PEDIDO)
  Note over S: código inválido → pedido sin captura, nunca falla
  SA->>SA: al entregar: TX: Venta desde pedido + SaleCompleted → Outbox
  OB->>A: SaleCompleted
  A->>A: busca captura (VENTA o PEDIDO de la venta) → AttributionRecord
  A->>OB: AttributionRecorded
```

### 8.2 Mostrador

```mermaid
flowchart LR
  V[Vendedor carga la venta] --> Q{¿El cliente dice un código?}
  Q -- No --> N[Venta sin captura]
  Q -- Sí --> W[Escribe JUANA10] --> X{¿Activo y de este negocio?}
  X -- No --> M[Aviso «Código no válido» · la venta sigue] --> N
  X -- Sí --> Y[TX: Venta + AttributionCapture VENTA + SaleCompleted]
  Y --> Z[Worker → AttributionRecord]
```

## 9. Contratos

### 9.1 Captura (adenda SSD-ORD/SAL, a aprobar en ese PR)

| Lugar | Cambio | Compatibilidad |
|---|---|---|
| `CreateSaleDto` | Campo opcional `codigoAtribucion?: string` (3–20, `[A-Za-z0-9]`, se pasa a mayúsculas) | Opcional: compatible |
| Creación del pedido en la tienda | Campo opcional `codigoAtribucion` (de la cookie o escrito) | Opcional: compatible |
| Respuesta de la venta | Campo opcional `atribucion?: { codigo, estado: 'CAPTURADA' \| 'NO_VALIDA' }` para mostrar el aviso | Campo nuevo: compatible |

La validación del código la hace `AttributionCapturePort.capture(tx, businessId, origen, codigo)`, que exporta `attribution` y llaman `sales` y `store` **dentro de su transacción**. Es la única dependencia síncrona del ERP hacia la Red. Devuelve `NO_VALIDA` en vez de lanzar error (BR-ATR-005).

### 9.2 Endpoints del módulo

| Método y ruta | Permiso | Descripción |
|---|---|---|
| `GET /red/atribucion/codigos` | `ATTRIBUTION_VIEW` (OWNER, ADMIN) | Lista los códigos del negocio |
| `POST /red/atribucion/codigos` | `ATTRIBUTION_MANAGE` (OWNER, ADMIN) | `{ creadorAlias, codigo }` → PROPUESTO. Errores: 404 `CREADOR_NO_ENCONTRADO`, 409 `CODIGO_EN_USO`, 409 `CREADOR_YA_TIENE_CODIGO` |
| `POST /red/atribucion/codigos/:id/{pausar,activar,baja}` | `ATTRIBUTION_MANAGE` | Cambios de estado |
| `GET /red/atribucion/resumen?desde&hasta` | `ATTRIBUTION_VIEW` | Por creador: ventas, monto atribuido neto, reversiones (suma en JS: la extensión no soporta `groupBy`) |
| `GET /red/atribucion/ventas?codigo&desde&hasta&page` | `ATTRIBUTION_VIEW` | Detalle por venta (N.º de venta, fecha, monto, estado) |
| `GET /red/creador/codigos` | persona con CREADOR | Sus códigos en todos los negocios, con su estado |
| `POST /red/creador/codigos/:businessId/:id/{aceptar,rechazar}` | persona dueña del código | Acepta o rechaza; verifica pertenencia (R-RED-008) |
| `GET /red/creador/atribuciones?desde&hasta` | persona con CREADOR | Por negocio: cantidad y monto; sin datos del comprador (BR-ATR-013) |

Periodo: el mismo patrón de `payments-query.service` (`desde`/`hasta` en `YYYY-MM-DD`, Argentina, máximo 366 días, errores `PERIODO_INVALIDO` y `PERIODO_DEMASIADO_LARGO`).

### 9.3 Eventos

| Evento | Payload (sin datos personales, R-RED-019) |
|---|---|
| Consume `sales.SaleCompleted` v1 | `{ ventaId, pedidoId?, total, envio, compradorUserId? }` (el productor lo define en la adenda SAL) |
| Consume `sales.SaleVoided` v1 | `{ ventaId }` |
| Consume `returns.ReturnCompleted` v1 | `{ devolucionId, ventaId, montoDevuelto }` |
| Emite `attribution.AttributionRecorded` v1 | `{ recordId, ventaId, codeId, creadorUserId, montoAtribuido }` |
| Emite `attribution.AttributionReversed` v1 | `{ recordId, adjustmentId, motivo, monto }` |

Idempotencia: `eventId` único en Record y Adjustment (R-RED-016).

## 10. Frontend

### 10.1 Panel del negocio: ítem «Red», tab **Atribución** (D-RED-13b; cumple el skill `panel-layout`)

| ID | Vista | Estructura según el marco |
|---|---|---|
| ATR-V01 | **Atribución** (principal) | Encabezado «RED · Atribución»; selector de período. **KPIs (4)**: ventas atribuidas, monto atribuido neto, creadores activos, % de ventas con código. Filtros: búsqueda por @alias o código, estado. **Listado (7 col)**: códigos (código, @alias, estado, ventas, monto). **Detalle (5 col)**: código seleccionado, con aceptación, historial, botones Pausar/Activar/Dar de baja y «Copiar link» |
| ATR-V02 | **Nuevo código** (drawer) | @alias (autocompletar solo perfiles públicos con CREADOR), código sugerido y editable, vista previa del link. Errores en línea |
| ATR-V03 | **Ventas atribuidas** (tab interna o filtro) | Tabla: N.º de venta (link a la venta), fecha, código, monto, estado (Vigente/Revertida) |

Estados: vacío («Todavía no tenés creadores. Proponé un código a un creador para medir qué te vende»), carga, error, éxito («Código propuesto a @juana.cocina, espera que lo acepte»).

### 10.2 Ventas de mostrador (cambio chico en una pantalla existente)

En `_business.panel.ventas.tsx`, un campo opcional **«Código de creador»** debajo del medio de pago. Si la respuesta trae `NO_VALIDA`, muestra un aviso amarillo «El código no es válido; la venta se registró sin él». **No bloquea.**

### 10.3 Tienda online

- La ruta de la tienda lee `?ref=`, lo guarda (cookie propia por negocio, 7 días, `SameSite=Lax`) y lo quita de la URL.
- En el checkout, campo «¿Te recomendó alguien? Código (opcional)», precargado si hay uno guardado y editable.

### 10.4 App de la persona: modo creador

| ID | Vista | Contenido |
|---|---|---|
| ATR-V04 | **Mis códigos** | Propuestas pendientes (Aceptar/Rechazar) y activos por comercio, con «Copiar link» |
| ATR-V05 | **Mis resultados** | Por comercio y período: ventas y monto atribuido neto. Sin datos de compradores |

## 11. Seguridad y antifraude

- Aislamiento: el comercio A no ve códigos ni atribuciones de B; el creador solo ve lo suyo. Tests en `shadow` y `enforce`.
- Pertenencia: aceptar un código verifica `creadorUserId = persona del token`.
- Autocompra (BR-ATR-008).
- Fuerza bruta de códigos en la tienda: límite de uso en la validación del checkout; el mismo mensaje para inexistente y pausado.
- PI detecta **patrones de proceso** (picos de ventas atribuidas seguidas de anulaciones, muchas ventas mínimas con un mismo código). Son alertas al comercio sobre el código, **nunca puntajes de personas** (D-CASH-20).
- AuditLog: `ATRIBUCION_CODIGO_PROPUESTO/ACEPTADO/PAUSADO/BAJA`.

## 12. Process Intelligence

| Caso (case_id) | Actividades |
|---|---|
| Código | CodeProposed → CodeAccepted/Rejected → CodePaused/Resumed → CodeRetired |
| Venta atribuida | CaptureRecorded (via) → AttributionRecorded \| AttributionRejected(SELF / NO_CAPTURE) → AttributionAdjusted → AttributionReversed |

Análisis:
- tiempo desde que se propone un código hasta que se acepta;
- proporción de link frente a código;
- conversión de capturas en atribuciones (cuántos pedidos capturados llegan a venta);
- tasa de reversión por código.

Se agrega la bandera `--attribution-log` a `process-check.cli.ts`.

## 13. KPIs

- Ventas y monto atribuidos netos por período.
- Proporción de ventas con código.
- Tasa de reversión.
- Creadores activos por comercio.
- Tiempo de aceptación de códigos.

## 14. Requisitos no funcionales

- La captura suma < 10 ms a la transacción de la venta (una lectura indexada y un insert).
- Atribución p95 < 60 s después de la venta (NFR-RED-02).
- Con el worker caído, las ventas siguen. Las atribuciones se ponen al día solas cuando vuelve.

## 15. Migración y entrega

1. **PR A (requiere outbox, D-RED-14):** los productores `sales.SaleCompleted`, `SaleVoided` y `returns.ReturnCompleted` emiten en sombra (SSD-RED-000 §16).
2. **PR B:** tablas de atribución + `AttributionCapturePort` + campos opcionales en `CreateSaleDto` y en el pedido. Captura activa; sin consumidor todavía.
3. **PR C:** consumidor + endpoints + panel (tab Atribución, campo en Ventas) + tienda (`?ref=`).
4. **PR D:** App de la persona (modo creador) + PI.

**Plan B si D2 se demora** (SSD-RED-000 §19): el consumidor de PR C lee las ventas nuevas desde la tabla, con una marca de agua por `createdAt` e id. Se cambia a eventos cuando exista el outbox, sin cambiar las tablas.

## 16. Testing

| Nivel | Casos |
|---|---|
| Unit | Normalización del código; regla de 7 días y último código; prioridad escrito sobre link; ajuste proporcional; suma de ajustes ≤ atribuido |
| Integración (DB tipo CI, ambos modos) | Venta de mostrador con código válido → captura + atribución; código inválido → venta OK sin captura; pedido con link → entrega → **una** atribución; pedido cancelado → nada; anulación → revertida; devolución parcial → ajuste; autocompra → rechazada; evento duplicado → una sola atribución; aislamiento entre negocios; el creador no ve datos del comprador |
| Frontend (vitest) | ATR-V01 a V05; aviso `NO_VALIDA` en Ventas; captura de `?ref=` |
| E2E | Link → pedido → entrega → aparece en el tablero del comercio y del creador |

## 17. Decisiones (APROBADAS 2026-12-17, opción recomendada)

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-ATR-01 | ¿El creador tiene que aceptar el código? | A) Sí, el comercio propone y el creador acepta · B) No, el comercio lo crea y listo · C) El creador lo pide y el comercio aprueba | **A** (nadie queda asociado a un comercio sin quererlo) |
| D-ATR-02 | ¿Cuántos códigos activos por creador en un mismo comercio? | A) Uno; las campañas (COL) reutilizan ese código · B) Varios · C) Uno por campaña | **A** para empezar |
| D-ATR-03 | ¿El código da descuento al comprador? | A) No por ahora; solo mide · B) Sí, vía una Oferta asociada al código · C) Sí, % fijo en el código | **A** (B en una segunda etapa, por Ofertas) |
| D-ATR-04 | Base del monto atribuido | A) Total de productos sin envío, neto de descuentos · B) Con envío · C) Margen | **A** |
| D-ATR-05 | ¿Qué ve el creador? | A) Cantidad, monto y fecha por venta, sin comprador ni productos · B) También los productos · C) Solo totales | **A** |
| D-ATR-06 | ¿Cuenta un pedido que el comprador paga en efectivo al recibirlo? | A) Sí: se atribuye al nacer la venta, sin importar el medio · B) Solo pagos online | **A** |
| D-ATR-07 | ¿El link guarda el código en el navegador del comprador? | A) Sí, cookie propia por negocio, 7 días, informada en la política de privacidad · B) Solo si el comprador está logueado (en su cuenta) · C) No guardar; solo el código escrito | **A** |

## 18. Trazabilidad

| Regla | Origen | Test |
|---|---|---|
| Una venta, una atribución | Plan maestro §3.2 | Único `(businessId, ventaId)` + evento duplicado |
| BR-ATR-003/004 | D-RED-06 | Unit de la ventana y la prioridad |
| BR-ATR-005/006 | R-RED-012..014, D-RED-15 | Código inválido no frena la venta |
| BR-ATR-008 | Plan maestro §10 (riesgo de autocompra) | Autocompra rechazada |
| BR-ATR-013 | R-RED-019, D-ATR-05 | El creador no ve al comprador |
