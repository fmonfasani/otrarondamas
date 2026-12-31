# WAPSELL — SPEC-PAY-001 → SSD-PAY-001
## Payments (Pagos / Cobros) — Software Solution Design integral

| Campo | Valor |
|---|---|
| Identificador | `SPEC-PAY-001` (evolución SSD: `SSD-PAY-001`; el renombre del archivo es la decisión pendiente D-PAY-01) |
| Dominio | Payments (Pagos / Cobros) |
| Versión | 0.7 — aviso al equipo de transferencias y pedidos nuevos, D-PAY-28 (sobre 0.6) |
| Estado | **DRAFT** — 14 decisiones `D-PAY-NN` aprobadas por el Owner el 2026-12-17 con la opción sugerida (§37.3), más 6 decisiones de cobro con tarjeta `D-PAY-15..20` aprobadas el mismo día (§37.4); el documento sigue en DRAFT hasta su aprobación (D-PAY-01 B) |
| Fecha | 2026-12-30 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 + Owner Rulings R8-PAY-002, R8-PAY-003, OR-B4-016, OR-B4-025, OR-B4-032, OR-B4-033, OR-B4-034, OR-B4-055 + ADR-007, ADR-010, ADR-013 |
| AS-IS | Verificado en código el 2026-12-17 sobre `origin/main` `d5b905f9` (rutas y líneas citadas en §11) |
| Documentos hermanos | `SPEC-SAL-001` (ventas, SSD), `SPEC-CASH-001` (caja, SSD), `SPEC-ORD-001` (pedidos), `SPEC-CHK-001` (carrito y checkout), `SPEC-CUS-001` (clientes y cuenta corriente), `SPEC-INT-001` (integraciones), `SPEC-ACC-001` (contabilidad), `SPEC-PI-001` (Process Intelligence), `08-TOBE/07-SALES-PAYMENTS-AR.md`, `08-TOBE/09-RETURNS-REFUNDS.md` |

> Esta especificación define el comportamiento objetivo del dominio. Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

---

## 1. Identificación, versión y estado

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC de dominio inicial (17 secciones conceptuales). Su contenido válido se conserva: propósito (§2), invariantes (§16), vocabulario de estados (§21), permisos (§6), UAT-PAY-001..010 (§35), modelo lógico TO-BE (§19-§20, reubicado y reclasificado). |
| 0.3 | 2026-12-17 | El Owner aprueba las 14 decisiones `D-PAY-01..14` con la opción recomendada (§37.3). |
| 0.4 | 2026-12-17 | El Owner aprueba las 6 decisiones de cobro con tarjeta en mostrador `D-PAY-15..20` (§37.4). Solo especificación: nada implementado. |
| 0.5 | 2026-12-30 | El Owner aprueba el pago por transferencia en la tienda online `D-PAY-21..27` (§37.5). Solo especificación: nada implementado. |
| 0.6 | 2026-12-30 | El Owner aprueba cómo se anota la devolución manual (BR-PAY-040): un `ReembolsoPedido` en `PENDIENTE_MANUAL`, no un `Reembolso`, porque `Reembolso` exige una devolución de mercadería (`devolucionClienteId`) y un pedido cancelado no la tiene. |
| 0.7 | 2026-12-30 | El Owner decide cómo se entera el negocio de un «Ya transferí» y de un pedido pagado nuevo (D-PAY-28, BR-PAY-041). |
| 0.2 | 2026-12-17 | Evolución a SSD integral: AS-IS verificado en código y schema, procesos AS-IS/TO-BE, frontend vista por vista, Process Intelligence, diagramas Mermaid y BPMN (`SSD-PAY-001-bpmn/`), 14 decisiones `D-PAY-NN`. |

Estado de aprobación: DRAFT. Ninguna decisión `D-PAY-NN` está tomada. Las reglas que citan un Owner Ruling o ADR valen por ese ruling.

## 2. Resumen ejecutivo

**Propósito (v0.1, conservado):** administrar intentos, pagos, autorizaciones, capturas, reembolsos, contracargos y conciliación con proveedores.

**Qué es un cobro en Wapsell hoy (AS-IS).** Hay tres caminos que terminan en la misma tabla `Pago`:

1. **Cobro en el mostrador** (efectivo, transferencia, QR): lo registra el vendedor contra una venta, en el mismo momento de la venta (D-SAL-04) o después desde el detalle. Si es efectivo exige la caja abierta y deja un movimiento de caja.
2. **Cobro online con Mercado Pago**: cada negocio conecta su propia cuenta por OAuth (OR-B4-032); el cliente paga un pedido confirmado o un checkout de la tienda; el pago se registra **solo** desde el webhook firmado de Mercado Pago.
3. **Crédito de cambio** (`medio = 'cambio'`): el saldo a favor de una devolución usado en la venta nueva de un cambio (OR-B4-035).

Los reembolsos viven en dos tablas distintas según su origen: `ReembolsoPedido` (pedidos pagados por Mercado Pago que el negocio no tomó, devueltos automáticamente con reintentos) y `Reembolso` (devoluciones de clientes: efectivo por caja, el resto queda manual).

Además existe un **módulo heredado** (`Payment`, `PaymentIntent`, `Refund`, `PaymentWebhook` y las rutas `/pagos/*`) con proveedores simulados de Stripe y Mercado Pago, que ningún flujo real usa y cuyos webhooks están detrás del guard de JWT. Se propone retirarlo (D-PAY-02).

**Brechas principales:**
- El cobro vive dentro de `SalesService` (Payments no es dueño de su propio comando) y escribe directamente en Caja.
- La cuenta corriente tiene tablas (`CuentaCorriente`, `Deuda`, `AplicacionPago`) pero ningún servicio ni pantalla (brecha P1 del TO-BE; D-SAL-05, D-CASH-09).
- No hay pantalla de cobros: no se puede ver, filtrar ni conciliar lo cobrado por medio.
- No hay conciliación con Mercado Pago (liquidaciones, comisiones, contracargos).
- Los reembolsos manuales (`PENDIENTE_MANUAL`) no tienen bandeja ni confirmación.

**TO-BE en una frase:** Payments pasa a ser el dueño del comando «registrar cobro» (que Ventas, Pedidos, Devoluciones y Cuenta corriente invocan), con un solo modelo de cobro (`Pago`, evolucionado), un solo modelo de reembolso, conciliación con el proveedor, una pantalla de cobros y eventos `Payments*` para Process Intelligence.

Analogía para el Owner: el cobro es **el recibo**. La venta dice qué se llevó el cliente; el recibo dice cuánta plata entró, por dónde y cuándo. La caja es solo el cajón donde entra el efectivo; Mercado Pago es la cuenta del banco donde entra lo online. Un recibo no se borra: si hubo que devolver plata, se hace otro papel (el reembolso) que lo referencia.

## 3. Contexto del negocio

Wapsell es un ERP SaaS multi-tenant para comercios minoristas y mayoristas chicos de Argentina. El primer negocio real es Otra Ronda Más. Los medios de cobro dominantes son efectivo, transferencia bancaria, QR de billeteras y Mercado Pago. El negocio necesita:

- cobrar rápido en el mostrador sin errores de vuelto;
- cobrar online sin que la plata de una tienda entre en la cuenta de otra (OR-B4-032);
- saber al cerrar el día cuánto entró por cada medio y que coincida con la caja y con Mercado Pago;
- devolver plata cuando corresponde (pedido no tomado, devolución, anulación) sin perder el rastro.

## 4. Problema y objetivos

| # | Problema (AS-IS) | Objetivo (TO-BE) | Medida |
|---|---|---|---|
| P1 | El cobro se registra en `SalesService` y escribe `MovimientoCaja` directo | Payments dueño del comando; Caja recibe un comando o evento | 0 escrituras de Ventas en tablas de Caja |
| P2 | Tres modelos de pago coexisten (`Pago`, `Payment`, `CheckoutPedido` como intención) | Un modelo canónico (`Pago`) y el heredado retirado | 0 referencias a `Payment*` en código vivo |
| P3 | Dos modelos de reembolso sin vista común | Un registro de reembolsos con bandeja | 100 % de reembolsos visibles en PAY-V06 |
| P4 | No hay conciliación con Mercado Pago | Conciliación diaria con diferencias explicadas | diferencias abiertas > 48 h = 0 |
| P5 | Cuenta corriente sin cobranza | Cobro aplicado a deudas (AplicacionPago) | cobros de deuda registrados = cobros reales |
| P6 | Transferencia/QR se aceptan sin evidencia | Referencia obligatoria o verificación (D-PAY-07) | % de cobros con referencia |
| P7 | Sin eventos de proceso | Eventos `Payments*` reconstruibles | completitud diaria de eventos = 100 % |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1, conservado):** Mercado Pago y futuros proveedores (Stripe después, OR-B4-016); webhooks, reintentos, idempotencia, reembolsos, contracargos, liquidación (settlement) y conciliación.

**Incluye (v0.2, detallado):**
- Registro de cobro manual (efectivo, transferencia, QR) — EXISTENTE (dentro de Ventas).
- Conexión de la cuenta de Mercado Pago del negocio (OAuth) — EXISTENTE.
- Checkout de Mercado Pago para pedidos y checkouts de la tienda — EXISTENTE.
- Recepción de notificaciones firmadas de Mercado Pago — EXISTENTE.
- Reembolso automático de pedidos no tomados — EXISTENTE.
- Reasignación de los pagos de un pedido a la venta que nace al entregarlo — EXISTENTE (D-SAL-07).
- Pantalla de cobros, detalle, bandeja de reembolsos — PROPUESTO.
- Conciliación con Mercado Pago — PENDIENTE (D-PAY-06).
- Aplicación de cobros a deudas de cuenta corriente — PENDIENTE (D-PAY-08).
- Contracargos — PENDIENTE (D-PAY-10).
- Comisión o suscripción de Wapsell sobre los cobros — PENDIENTE (D-PAY-09).

**Excluye:** el movimiento de caja y el arqueo (Cash, SPEC-CASH-001); la venta, su saldo y su anulación (Sales); la devolución como proceso (Returns); la deuda y su vencimiento (Cuenta corriente, SPEC-CUS-001); el comprobante fiscal (Billing); los asientos (Accounting); el transporte HTTP con cada proveedor (Integrations, aunque hoy vive en `payments/mercadopago/`); pagos a proveedores (`PagoProveedor`, Procurement) y a repartidores (`PagoRepartidor`, Fulfillment). Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 6. Actores, roles y permisos

Permisos del catálogo canónico (`apps/api/src/authorization/canonical-permissions.ts:42-47`; OR-B4-024, OR-B4-025, OR-B4-033):

| Actor | Rol | PAYMENTS_VIEW | PAYMENTS_REGISTER | PAYMENTS_REFUND | PAYMENTS_CONFIGURE | RECEIVABLES_VIEW / MANAGE |
|---|---|---|---|---|---|---|
| Dueño | OWNER | ✓ | ✓ | ✓ | ✓ (único, OR-B4-033) | ✓ |
| Administrador | ADMIN | ✓ | ✓ | ✓ | — | ✓ |
| Vendedor / cajero | VENDEDOR | ✓ | ✓ | — | — | según matriz |
| Repartidor | REPARTIDOR | — | — | — | — | — |
| Cliente | (token de cliente) | solo sus pedidos | paga online sus pedidos | — | — | — |
| Mercado Pago | sistema externo | — | notifica (webhook firmado) | — | — | — |
| Proceso del sistema | job | — | — | ejecuta reembolsos de pedidos | — | — |

Permiso nuevo propuesto en v0.1 (requiere alta en el catálogo y la matriz antes de usarse, OR-B4-007): `PAYMENTS_RECONCILE` — PENDIENTE (D-PAY-06).

`PAYMENTS_REGISTER` incluye cancelar pagos pendientes (OR-B4-025). Las plantillas de rol por negocio (`role-templates.ts`) se comparan en modo shadow; la decisión efectiva sigue siendo la matriz por rol.

## 7. Contexto del dominio y DDD

- **Subdominio:** de soporte crítico (la plata del negocio), con un núcleo propio: el ciclo de vida del cobro y su conciliación.
- **Lenguaje ubicuo:** cobro (= `Pago`), medio, referencia, intención de pago (checkout / preferencia), notificación del proveedor, reembolso, contracargo, liquidación, conciliación, aplicación a deuda.
- **Agregados TO-BE:** `Cobro` (raíz `Pago`, con sus reembolsos y su aplicación a deudas), `CuentaDeCobro` (conexión con el proveedor), `Liquidacion` (conciliación con el proveedor, PENDIENTE).
- **Invariantes clave:** un cobro aprobado nunca se edita ni se borra (se compensa); la suma de cobros aprobados de una obligación no supera su total (R8-PAY-002 E1); el mismo cobro externo no se registra dos veces.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph PAY["Payments (este SSD)"]
    P1[Registrar cobro]
    P2[Cuenta de cobro MP]
    P3[Notificaciones del proveedor]
    P4[Reembolsos]
    P5[Conciliación]
  end
  SAL[Sales] -- "comando registrarCobro (Customer/Supplier)" --> P1
  ORD[Orders / Checkout] -- "intención de pago" --> P2
  RET[Returns] -- "solicitar reembolso" --> P4
  CUS[Cuenta corriente] -- "aplicar cobro a deuda (PENDIENTE)" --> P1
  P1 -- "PaymentsPaymentRegistered (efectivo)" --> CASH[Cash]
  P3 -- "ACL: firma, collector, referencia" --> MP[(Mercado Pago)]
  P4 -- "ACL: API de reembolsos" --> MP
  P1 -- eventos --> PI[Process Intelligence]
  P1 -- eventos --> ACC[Accounting]
```

Relaciones: Sales, Orders, Returns y Cuenta corriente son **clientes** del comando de cobro (Customer/Supplier). Mercado Pago se integra por una **capa anticorrupción** (estado de MP → `EstadoPago`, `pagoStateFor`, `mercadopago-checkout.service.ts:34`). Cash es **conformista** del evento de cobro en efectivo. AS-IS: Payments no es un contexto separado en código: el comando vive en `SalesService` y Cash recibe escrituras directas.

## 9. Dependencias con otros dominios

| Dominio | Qué necesita Payments | Qué ofrece Payments | Tipo | Estado |
|---|---|---|---|---|
| Sales | venta, saldo, medio exigido por descuento | registrar cobro, cancelar cobros al anular | comando sincrónico | EXISTENTE (dentro de `SalesService`) |
| Orders / Checkout | pedido confirmado o checkout vigente, monto pendiente | checkout MP, cobro registrado, aviso al chat | comando + webhook | EXISTENTE |
| Cash | caja abierta para efectivo | movimiento `Venta` por el monto (no por lo recibido) | escritura directa | EXISTENTE / DEPRECADO como forma |
| Returns | devolución procesada, método original | reembolso (efectivo por caja; resto manual) | comando | EXISTENTE parcial |
| Cuenta corriente | deuda, saldo | aplicación del cobro a deudas | comando | PENDIENTE (D-PAY-08, D-CASH-09) |
| Identity / Business | negocio, rol, membresía Owner | — | lectura | EXISTENTE |
| Integrations (MP) | OAuth, preferencias, consulta de pago, reembolsos | — | HTTP | EXISTENTE (en `payments/mercadopago/`) |
| Messaging | — | aviso «tu pago llegó» y «te devolvimos» | servicio | EXISTENTE |
| Accounting | — | hechos de cobro y reembolso | evento | PROPUESTO |
| Process Intelligence | — | eventos `Payments*` | evento / backfill | PROPUESTO |
| Billing | — | cobro asociado a comprobante | evento | PROPUESTO |

## 10. Glosario

| Término | Definición |
|---|---|
| Cobro (`Pago`) | Plata recibida por un medio, contra una venta, un pedido o una deuda. Tabla `Pago`. |
| Medio | `efectivo`, `transferencia`, `QR` (mostrador), `MERCADOPAGO` (online), `cambio` (crédito de devolución). PROPUESTO (D-PAY-15): `tarjeta_debito` y `tarjeta_credito` (mostrador, con posnet). |
| Cupón | Número del comprobante que imprime el posnet al cobrar con tarjeta; se guarda como `referencia` del cobro (D-PAY-16). |
| Referencia | Identificador externo: N.º de operación de una transferencia, `mercadopago:<id>` en MP. |
| Monto recibido / vuelto | Solo efectivo: lo que entrega el cliente y lo que se le devuelve. |
| Cuenta de cobro | La cuenta de Mercado Pago conectada del negocio (`Empresa.configuracion.mercadoPago`). |
| Preferencia / checkout | Intención de pago creada en MP por lo que falta cobrar; el cliente paga ahí. |
| `CheckoutPedido` | Carrito cerrado para pagar (30 min), que se convierte en pedido al pagarse. |
| Notificación (webhook) | Aviso firmado de MP; la única forma de registrar un cobro online. |
| Reembolso | Devolución de plata de un cobro. `ReembolsoPedido` (pedido no tomado) o `Reembolso` (devolución). |
| Contracargo | El cliente desconoce el pago con su tarjeta y MP revierte la plata (`charged_back`). |
| Liquidación (settlement) | Lo que MP efectivamente acredita, neto de comisiones, en una fecha. |
| Conciliación | Comparar cobros registrados con lo liquidado por el proveedor y explicar diferencias. |
| Aplicación a deuda | Cuánto de un cobro cancela cada deuda (`AplicacionPago`). |

## 11. Procesos AS-IS (verificados en código)

### 11.1 PR-PAY-01 — Cobro en el mostrador

Entradas: `POST /ventas/:ventaId/pagos` (`payments/payments.controller.ts:14-50`, delega en `SalesService.createPayment`) y `POST /ventas` con `pagos[]` (D-SAL-04, `sales.service.ts:422` `assertPaymentsFit`).

1. DTO `CreateSalePaymentDto` (`sales/dto/create-sale-payment.dto.ts:3-30`): `medio ∈ {efectivo, transferencia, QR}`, `monto > 0`, `montoRecibido?` (efectivo), `referencia?`, `idempotencyKey?` (8-100).
2. Reglas (`sales.service.ts` `registerPayment`/`recordPayment`, ~632-860):
   - la venta es del negocio y no está anulada;
   - si la venta ganó un descuento por medio de pago, se cobra con ese medio (`MEDIO_PAGO_DEL_DESCUENTO`, OR-B4-051);
   - `monto ≤ saldo + 0,001` (`PAGO_EXCEDE_SALDO`, R8-PAY-002 E1);
   - efectivo: caja abierta (`CAJA_CERRADA`) y `montoRecibido ≥ monto` (`MONTO_RECIBIDO_INSUFICIENTE`); calcula el vuelto.
3. Transacción: crea `Pago` en estado `APROBADO` (cobro manual aprobado al registrarse, R8-PAY-002 B1); si es efectivo bloquea la caja (`lockOpenRegisterForCash`, `cash-register/cash-lock.ts:20`) y crea `MovimientoCaja` tipo `Venta` por el **monto** (`sales.service.ts:926-935`); `AuditLog` `PAGO`.
4. Idempotencia por `(businessId, idempotencyKey)` con manejo de carrera `P2002`.
5. Una venta sin cliente identificado debe quedar cobrada completa (D-SAL-05, PR #555).

### 11.2 PR-PAY-02 — Conexión de la cuenta de Mercado Pago

`payments/mercadopago/mercadopago-account.controller.ts` (`/cobros/mercadopago`) y `mercadopago-account.service.ts`:

1. `GET /cobros/mercadopago` (PAYMENTS_CONFIGURE): estado de la conexión.
2. `POST /cobros/mercadopago/conectar`: arma la URL de OAuth con `state` firmado (10 min, `STATE_TTL_MS`).
3. `GET /cobros/mercadopago/callback` (`@Public`): valida el `state`, vuelve a verificar que quien conecta es Owner con membresía activa (`completeAuthorization`, :122-137), cambia el `code` por tokens, rechaza si esa cuenta MP ya está en otro negocio (:148-156), guarda los tokens **cifrados** (AES-256-GCM, `mercadopago-crypto.ts`) en `Empresa.configuracion.mercadoPago` (`StoredConnection`, :20-29).
4. `DELETE /cobros/mercadopago`: desconecta.
5. El token se renueva cuando falta menos de 7 días (`REFRESH_MARGIN_MS`).

### 11.3 PR-PAY-03 — Cobro online de un pedido o checkout

`payments/mercadopago/mercadopago-checkout.service.ts`, llamado desde `store/public-store.controller.ts:353,378,479`:

1. Pedido: solo en estados pagables (`PAYABLE_ORDER_STATES`, :22-30: CONFIRMADO en adelante; OR-B4-032 «el cliente paga después de que el negocio confirma»). Cobra **lo que falta** (total − pagos aprobados); si ya está pago → 409.
2. Checkout de la tienda (`CheckoutPedido`): vence a los 30 min (`store.service.ts:457`, `CHECKOUT_MINUTES`); un barrido lo pasa a `VENCIDO` (`expireUnpaid`, :140).
3. Crea una preferencia en la cuenta del negocio con `external_reference` = id de pedido o `checkout:<id>` y `notification_url`.
4. La URL de retorno **nunca** registra nada.

### 11.4 PR-PAY-04 — Notificación de Mercado Pago

`POST /cobros/mercadopago/webhook` (`@Public`, autenticado por firma) → `handleNotification` (:326):

1. Valida `x-signature` (manifest `id;request-id;ts`, HMAC-SHA256, `validMercadoPagoSignature`, :48-70) → si falla, 401.
2. Ubica el negocio por el `user_id` de la cuenta MP; consulta el pago en MP con el token del negocio.
3. Exige `collector_id` = cuenta del negocio y `external_reference` presente (:369).
4. Checkout: si el pago está aprobado y cubre total + envío, cierra el checkout y crea el pedido (`payCheckout`, :405-431); si es menor, no lo cierra (`short_payment`).
5. Registra el `Pago` (`recordPayment`, :434-492): `medio = MERCADOPAGO`, `referencia = mercadopago:<id>`, estado mapeado (`pagoStateFor`), en transacción **Serializable** con reintento (una notificación repetida actualiza el mismo cobro, no crea otro).
6. Al pasar a aprobado por primera vez, avisa al cliente en el chat (OR-B4-037).

### 11.5 PR-PAY-05 — Reembolsos

- **Pedido pagado que el negocio no toma** (rechazado a los 3 min, cancelado por la tienda o por el cliente antes de aceptarlo; OR-B4-055): `ReembolsoPedido` + barrido cada 20 s (`order-refunds.service.ts`), reintentos a 1, 5, 15, 60, 180 y 720 min (`REFUND_BACKOFF_MINUTES`); después queda `FALLIDO`. Uno por pago (`@@unique([businessId, pagoId])`).
- **Devolución de cliente** (OR-B4-034): `Reembolso` por devolución (`devoluciones.service.ts:637-690`): efectivo sale de la caja abierta y queda `EXITO`; otros medios quedan `PENDIENTE_MANUAL` para que el equipo los haga a mano. No hay pantalla que los liste ni los confirme.
- **Cambio con diferencia a cobrar**: se cobra con `SalesService.createPayment` (`devoluciones.service.ts:1007`); si falla, la diferencia queda como saldo de la venta nueva.
- **Anulación de venta** (D-SAL-02): los cobros aprobados pasan a `CANCELADO`; el efectivo sale de la caja; los demás medios se informan como reintegro manual.

### 11.6 PR-PAY-06 — Pagos de un pedido que se vuelve venta

Al entregar un pedido, la venta que nace toma los cobros aprobados del pedido (`sale-from-order.ts:56-58`, `pago.updateMany … ventaId = sale.id`). El cobro no se duplica; cambia de dueño (pedido → venta).

### 11.7 Módulo heredado `/pagos` — DEPRECADO

`payments/payment.controller.ts` (`/pagos`: `intents`, `confirm`, `:id`, `:id/refund`, `webhooks/stripe`, `webhooks/mercadopago`, `analytics/*`, `:id/retry`, `:id/cancel`) y `payment.service.ts` usan los modelos `Payment`, `PaymentIntent`, `Refund` y `PaymentWebhook` (`schema.prisma:2594-2685`) con proveedores simulados (`providers/*`, `mock-payment.provider.ts`). Los webhooks siguen detrás del guard de JWT, así que un proveedor real no puede entregar (nota en `payment.controller.ts:173-177`). `RefundQueueModule` está comentado en `app.module.ts:46,99` («schema mismatch - post-MVP»). Ningún flujo del panel ni de la tienda llama a `/pagos`.

### 11.8 Cuenta corriente — sin proceso

`CuentaCorriente`, `Deuda`, `AplicacionPago` y `Pago.deudaId` existen en el schema (`schema.prisma:31,475,492,1093`) pero ningún servicio los usa (solo los lista `platform-admin/development/architecture.service.ts`). La caja cuenta las cobranzas de deuda en 0 (D-CASH-09).

### 11.9 Modelo físico AS-IS de `Pago` (`schema.prisma:1093`)

`id`, `businessId`, `usuarioId?`, `ventaId?`, `deudaId?`, `pedidoId?`, `monto` Decimal(18,2), `medio` texto, `estado` `EstadoPago` (default PENDIENTE), `comision` Decimal default 0, `montoRecibido?`, `vuelto?`, `referencia?`, `idempotencyKey?`, `createdAt`, `updatedAt`; únicos `(businessId, id)` y `(businessId, idempotencyKey)`.

`EstadoPago` (`schema.prisma:2036`): PENDIENTE, EN_PROCESO, APROBADO, RECHAZADO, CANCELADO, REEMBOLSADO_PARCIAL, REEMBOLSADO_TOTAL.

## 12. Procesos TO-BE

| Proceso | Cambio TO-BE | Estado |
|---|---|---|
| PR-PAY-01 Cobro manual | El comando `RegisterPayment` vive en Payments (`PaymentRecorder`), Ventas lo invoca dentro de su transacción. Caja recibe `RecordCashMovement` (comando de Caja) en la misma transacción, no una escritura directa. Referencia obligatoria para transferencia/QR según D-PAY-07. | PROPUESTO |
| PR-PAY-02 Cuenta de cobro | Igual; se agregan eventos `PaymentsAccountConnected/Disconnected` y aviso al Owner si el token no pudo renovarse. | PROPUESTO |
| PR-PAY-03 Checkout online | Igual (OR-B4-032); evento `PaymentsCheckoutCreated` y `PaymentsCheckoutExpired`. | PROPUESTO |
| PR-PAY-04 Notificación | Igual; se guarda el id de notificación procesada para deduplicar y auditar (sin el payload personal, D-PAY-14); contracargo con estado propio (D-PAY-10). | PROPUESTO / PENDIENTE |
| PR-PAY-05 Reembolsos | Un solo registro de reembolsos (D-PAY-05) con bandeja PAY-V06: los automáticos fallidos y los manuales pendientes se resuelven y confirman ahí. | PROPUESTO |
| PR-PAY-06 Reasignación | Igual; evento `PaymentsPaymentReassigned`. | PROPUESTO |
| PR-PAY-07 Conciliación | Lectura diaria de las liquidaciones de MP; cada cobro queda conciliado, con diferencia o faltante (D-PAY-06). | PENDIENTE |
| PR-PAY-08 Cobro de deuda | Cobro sin venta aplicado a una o varias deudas (`AplicacionPago`); efectivo genera `MovimientoCaja` `DeudaCobro` (D-CASH-09). | PENDIENTE (D-PAY-08) |

El ciclo del cobro sigue siendo independiente del de la venta (R8-PAY-002 C1): anular una venta no borra sus cobros, los compensa (R8-PAY-003).

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Subprocesos | Disparador | Fin |
|---|---|---|---|---|
| PR-PAY-01 | Cobro manual | validar, bloquear caja, registrar, auditar | vendedor cobra | cobro APROBADO o rechazo |
| PR-PAY-02 | Cuenta de cobro | iniciar OAuth, callback, guardar tokens, renovar, desconectar | Owner en Cobros | conectada / desconectada |
| PR-PAY-03 | Checkout online | validar estado, calcular pendiente, crear preferencia, vencer | cliente toca «Pagar» | preferencia creada / vencida |
| PR-PAY-04 | Notificación | firma, negocio, consulta, validar collector, registrar, avisar | webhook de MP | cobro registrado / ignorado |
| PR-PAY-05 | Reembolso | solicitar, ejecutar, reintentar, confirmar manual | pedido no tomado, devolución, anulación | REALIZADO / FALLIDO / manual confirmado |
| PR-PAY-06 | Reasignación | mover cobros del pedido a la venta | pedido entregado | cobros con `ventaId` |
| PR-PAY-07 | Conciliación | leer liquidación, cruzar, marcar diferencias | diario | conciliado / con diferencias |
| PR-PAY-08 | Cobro de deuda | elegir deudas, aplicar, caja | cliente paga su cuenta | deudas canceladas |

## 14. Casos de uso y escenarios

| ID | Caso de uso | Actor | Escenario principal | Alternativos / excepciones |
|---|---|---|---|---|
| UC-PAY-01 | Cobrar en efectivo | Vendedor | elige efectivo, carga lo que entrega, ve el vuelto, cobra | caja cerrada → 409; entrega menos → 400; supera saldo → 400 |
| UC-PAY-02 | Cobrar por transferencia o QR | Vendedor | elige medio, carga referencia, cobra | descuento por efectivo → 409 `MEDIO_PAGO_DEL_DESCUENTO` |
| UC-PAY-03 | Cobrar el saldo de una venta | Vendedor | desde el detalle de la venta | doble clic → misma clave, un solo cobro |
| UC-PAY-04 | Conectar Mercado Pago | Owner | Cobros → Conectar → MP → vuelve conectado | Admin → 403; cuenta ya usada → 409; `state` vencido → 400 |
| UC-PAY-05 | Pagar un pedido online | Cliente | pedido confirmado → «Pagar» → MP → aviso en el chat | pedido sin confirmar → 409; ya pago → 409; MP caído → 503 |
| UC-PAY-06 | Recibir un pago de MP | Mercado Pago | webhook firmado → cobro registrado | firma inválida → 401; otra cuenta → ignorado; repetido → actualiza |
| UC-PAY-07 | Devolver un pedido no tomado | Sistema | reembolso automático en MP | MP falla → reintento; agotado → FALLIDO a bandeja |
| UC-PAY-08 | Confirmar un reembolso manual | Owner/Admin | bandeja → «Ya lo devolví» con referencia | PROPUESTO |
| UC-PAY-09 | Ver lo cobrado por medio | Owner/Admin/Vendedor | Cobros → filtro por fecha y medio | PROPUESTO |
| UC-PAY-10 | Conciliar con MP | Owner/Admin | ver diferencias del día | PENDIENTE |
| UC-PAY-11 | Cobrar una deuda | Vendedor | cliente → cuenta → cobrar → aplicar | PENDIENTE |

## 15. Historias de usuario y criterios de aceptación

- **HU-PAY-01** Como vendedor quiero cobrar en efectivo y ver el vuelto. CA: el vuelto = recibido − total; la caja suma el total, no lo recibido; sin caja abierta no deja cobrar en efectivo. (EXISTENTE)
- **HU-PAY-02** Como vendedor quiero que un doble clic no cobre dos veces. CA: misma `idempotencyKey` → mismo cobro. (EXISTENTE)
- **HU-PAY-03** Como dueño quiero que la plata online de mi tienda entre en mi cuenta de MP. CA: el cobro se registra solo si `collector_id` = mi cuenta. (EXISTENTE)
- **HU-PAY-04** Como cliente quiero pagar mi pedido cuando el negocio lo confirma. CA: antes de confirmar no aparece «Pagar»; se cobra lo que falta. (EXISTENTE)
- **HU-PAY-05** Como dueño quiero que un pedido pagado que no tomé se devuelva solo. CA: reembolso automático con reintentos; si falla, lo veo. (EXISTENTE salvo la vista: PROPUESTO)
- **HU-PAY-06** Como dueño quiero ver todos los cobros del día por medio. CA: filtro por fecha, medio, estado; total por medio coincide con Reportes. (PROPUESTO)
- **HU-PAY-07** Como dueño quiero una lista de devoluciones de plata pendientes. CA: manuales y fallidas, con botón de confirmar y referencia. (PROPUESTO)
- **HU-PAY-08** Como dueño quiero saber si lo que MP me acreditó coincide con lo cobrado. CA: diferencias explicadas por comisión, reembolso o contracargo. (PENDIENTE)
- **HU-PAY-09** Como vendedor quiero cobrar la cuenta de un cliente. CA: el cobro se aplica a sus deudas más viejas primero (o las que elija). (PENDIENTE)

## 16. Reglas de negocio

Invariantes de v0.1 conservados como BR-PAY-001..007; reglas verificadas y propuestas a continuación.

| ID | Regla | Fuente | Estado | Dónde |
|---|---|---|---|---|
| BR-PAY-001 | `Pago` es la fuente canónica del cobro; `Payment`/`PaymentIntent` heredados quedan en compatibilidad hasta retirarse. La aprobación del proveedor no implica liquidación. | v0.1, R8-PAY-002 A1 | EXISTENTE / D-PAY-02,03 | `Pago` |
| BR-PAY-002 | Toda operación valida negocio, actor, permiso y estado en el servidor. | v0.1, INV-SEC | EXISTENTE | guards + servicio |
| BR-PAY-003 | Los cambios confirmados conservan actor, momento, motivo y correlación; se corrigen por compensación. | v0.1 | EXISTENTE parcial | `AuditLog` |
| BR-PAY-004 | Los reintentos no duplican efectos. | v0.1 | EXISTENTE | `idempotencyKey`, `referencia` |
| BR-PAY-005 | Ninguna transición se hace por actualización arbitraria desde la interfaz. | v0.1 | EXISTENTE | no hay endpoint de edición |
| BR-PAY-006 | El histórico aceptado no cambia por datos maestros posteriores. | v0.1 | EXISTENTE | monto congelado |
| BR-PAY-007 | Reglas financieras, fiscales y legales requieren validación especializada antes de implementarse. | v0.1 | vigente | — |
| BR-PAY-008 | El pago parcial es válido. | R8-PAY-002 D1 | EXISTENTE | `registerPayment` |
| BR-PAY-009 | El sobrepago se rechaza (`PAGO_EXCEDE_SALDO`, tolerancia 0,001). | R8-PAY-002 E1 | EXISTENTE | `sales.service.ts` |
| BR-PAY-010 | Un cobro manual queda APROBADO al registrarse; uno del proveedor es asincrónico. | R8-PAY-002 B1 | EXISTENTE | — |
| BR-PAY-011 | El ciclo del cobro es independiente del de la venta. | R8-PAY-002 C1 | EXISTENTE | `ventaId?` nullable |
| BR-PAY-012 | Efectivo exige caja abierta y suma a la caja el monto, no lo recibido. | SSD-CASH-001 | EXISTENTE | `sales.service.ts:926` |
| BR-PAY-013 | Si la venta ganó un descuento por medio de pago, todo cobro va por ese medio. | OR-B4-051 | EXISTENTE | `MEDIO_PAGO_DEL_DESCUENTO` |
| BR-PAY-014 | Cada negocio cobra online en su propia cuenta de MP; una cuenta MP sirve a un solo negocio. | OR-B4-032 | EXISTENTE | `completeAuthorization` |
| BR-PAY-015 | Solo el Owner conecta o desconecta la cuenta de cobro, verificado al iniciar y al volver de MP. | OR-B4-033 | EXISTENTE | `PAYMENTS_CONFIGURE` |
| BR-PAY-016 | El cliente paga un pedido solo desde CONFIRMADO; se cobra lo que falta. | OR-B4-032 | EXISTENTE | `PAYABLE_ORDER_STATES` |
| BR-PAY-017 | Un cobro online se registra solo desde un webhook firmado, cobrado por la cuenta del negocio y con referencia a algo suyo. El retorno del navegador no registra nada. | OR-B4-032 | EXISTENTE | `handleNotification` |
| BR-PAY-018 | El mismo pago de MP se registra una sola vez (`referencia = mercadopago:<id>`). | OR-B4-032 | EXISTENTE (sin índice único: D-PAY-03) | `recordPayment` |
| BR-PAY-019 | Un pedido pagado que el negocio no toma se reembolsa automáticamente. | OR-B4-055 | EXISTENTE | `OrderRefundsService` |
| BR-PAY-020 | La devolución de un cliente se reintegra por el método original. | OR-B4-034 | EXISTENTE parcial (no efectivo = manual) | `Reembolso` |
| BR-PAY-021 | Anular una venta no borra cobros: los cancela y compensa (caja para efectivo). | R8-PAY-003, D-SAL-02 | EXISTENTE | `annul` |
| BR-PAY-022 | Cobro y aplicación a deuda son hechos distintos; un cobro puede existir sin deuda y aplicarse a varias. | R8-PAY-002 G1, R8-PAY-003 | PENDIENTE (sin implementar) | `AplicacionPago` |
| BR-PAY-023 | La conciliación del proveedor es distinta de la de caja y de la de cuenta corriente. | R8-PAY-002 H1 | PENDIENTE | — |
| BR-PAY-024 | Una venta sin cliente identificado no queda con saldo. | D-SAL-05 | EXISTENTE (PR #555) | `create` |
| BR-PAY-025 | Los tokens del proveedor se guardan cifrados; Wapsell nunca ve la clave del Owner. | OR-B4-032 | EXISTENTE | `mercadopago-crypto.ts` |
| BR-PAY-026 | Transferencia/QR llevan referencia (obligatoria u opcional según D-PAY-07). | — | PENDIENTE | DTO |
| BR-PAY-027 | Un contracargo no se confunde con un reembolso pedido por el negocio. | — | PENDIENTE (D-PAY-10) | `pagoStateFor` |
| BR-PAY-028 | Débito y crédito son dos medios distintos (`tarjeta_debito`, `tarjeta_credito`) y se informan por separado en cobros, cierre de caja y reportes. | D-PAY-15 | PROPUESTO | DTOs de venta y cobro, `NON_CASH_METHODS` |
| BR-PAY-029 | Un cobro con tarjeta en mostrador se registra a mano y exige el número de cupón del posnet como referencia. Wapsell no habla con el posnet. | D-PAY-16 | PROPUESTO | DTO + panel |
| BR-PAY-030 | Un cobro con tarjeta no guarda cuotas ni recargo; el monto cobrado es el total de la venta o el saldo. | D-PAY-17 | PROPUESTO | DTO |
| BR-PAY-031 | `Pago.comision` queda en 0 para tarjeta hasta que exista la conciliación (D-PAY-06). | D-PAY-18 | PROPUESTO | `PaymentRecorder` |
| BR-PAY-032 | Un cobro con tarjeta no exige caja abierta ni genera `MovimientoCaja`; Caja lo muestra en «Cobros no efectivo». | D-PAY-19, D-CASH-28 | PROPUESTO | `sales.service.ts`, `non-cash-summary.ts` |
| BR-PAY-033 | Al anular o devolver, un cobro con tarjeta se reintegra a mano en el posnet, nunca en efectivo. Al devolver queda como reembolso manual pendiente en la bandeja de reembolsos; al anular, la respuesta de la anulación lo lista como reintegro manual (`reintegrosManuales`) y no pasa por la bandeja, igual que transferencia y QR. | D-PAY-20, OR-B4-034 | PROPUESTO | anulación, devoluciones, PAY-V06 |
| BR-PAY-034 | El negocio puede aceptar transferencias en su tienda online cargando alias y/o CBU o CVU y el titular de la cuenta. El CBU/CVU tiene 22 dígitos con sus dos dígitos verificadores válidos; el formato del alias se fija en el PR 1 contra las reglas vigentes del alias bancario. Solo quien tiene `PAYMENTS_CONFIGURE` lo cambia. | D-PAY-21 | PROPUESTO | `Empresa.configuracion.transferencia` |
| BR-PAY-035 | Una tienda que acepta transferencias recibe pedidos aunque no tenga Mercado Pago conectado. El cliente elige el medio al pagar entre los que el negocio ofrece. | D-PAY-22 | PROPUESTO | `pagosOnline` de la tienda, `noCobra` del carrito |
| BR-PAY-036 | Al elegir transferencia, el cliente ve el total exacto, alias, CBU/CVU y titular con botón Copiar, y un QR que contiene solo el alias. Ese QR no es un QR de pago interoperable (Transferencias 3.0): sirve para copiar el alias desde otro dispositivo. | D-PAY-23, D-PAY-26 | PROPUESTO | vista de pago de la tienda |
| BR-PAY-037 | El cliente avisa «Ya transferí» con el n.º de operación y la foto del comprobante, los dos opcionales. Desde ese aviso, el negocio tiene 30 minutos para confirmar; el checkout queda esperando la confirmación y no vence a los 30 minutos de creado mientras espera. | D-PAY-23, D-PAY-24, D-PAY-25 | PROPUESTO | `CheckoutPedido` |
| BR-PAY-038 | Mientras el checkout espera la confirmación de la transferencia, sus unidades quedan reservadas como las de un pedido confirmado: nadie más las vende en el mostrador, el chat o la tienda. Al confirmarse, rechazarse o vencer, la reserva del checkout se libera. | D-PAY-25 | PROPUESTO | `reservedByProduct` |
| BR-PAY-039 | El negocio confirma «Me llegó» o «No me llegó». «Me llegó» convierte el checkout en pedido una sola vez (`closeCheckout`), ya aceptado (CONFIRMADO, sin los 3 minutos de OR-B4-055), y registra un `Pago` `transferencia` APROBADO por el total más el envío, con la referencia que informó el cliente. «No me llegó» o el vencimiento cierran el checkout sin pedido y le avisan al cliente por el chat. | D-PAY-24, D-PAY-27 | PROPUESTO | `closeCheckout`, `Pago` |
| BR-PAY-040 | Wapsell no devuelve una transferencia: si el negocio cancela un pedido pagado por transferencia, el pago queda como un `ReembolsoPedido` en `PENDIENTE_MANUAL` por lo que corresponde devolver (el envío queda para el repartidor si ya salió, como en OR-B4-055). El barrido de Mercado Pago no lo toma. Aparece en Cobros › Reembolsos como «Para devolver a mano»; el negocio transfiere desde su banco a la cuenta de la que vino el pago (o a la que el cliente le pase por el chat) y lo confirma una vez con el N.º de operación (`PAYMENTS_REFUND`): pasa a `REALIZADO`, el `Pago` a `REEMBOLSADO_TOTAL` o `_PARCIAL`, queda en la auditoría (`REEMBOLSO_CONFIRMADO`) y el cliente recibe el aviso con el número. Al cancelar, el aviso al cliente dice cuánto le van a devolver y por qué medio. | D-PAY-27 | PROPUESTO | `OrderRefundsService`, `RefundsTrayService`, `ReembolsoPedido` |
| BR-PAY-041 | Cuando un cliente avisa «Ya transferí», la transferencia aparece en Pedidos en vivo con «Me llegó» y «No me llegó», y la pantalla suena mientras haya alguna esperando, como un pedido nuevo. Además, el «Ya transferí» y cada pedido pagado nuevo que espera ser aceptado (con plazo `aceptarAntes`) mandan un aviso al celular de cada miembro activo con `ORDER_CONFIRM` que activó los avisos, tenga o no Wapsell abierto. Un pedido que nace de confirmar una transferencia no avisa (ya está aceptado). Sin las claves VAPID no se manda nada. | D-PAY-28 | PROPUESTO | `OrderEventsService`, `MessagingAlertsService.pushOrderToTeam`, Pedidos en vivo |

## 17. Validaciones y excepciones

| Código | HTTP | Cuándo | Recuperación |
|---|---|---|---|
| `CAJA_CERRADA` | 409 | efectivo sin caja abierta (o en arqueo) | abrir caja; cobrar por otro medio |
| `PAGO_EXCEDE_SALDO` | 400 | monto > saldo | ajustar monto |
| `MONTO_RECIBIDO_INSUFICIENTE` | 400 | entregado < monto | corregir |
| `MEDIO_PAGO_DEL_DESCUENTO` | 409 | otro medio que el del descuento | cobrar con ese medio |
| `IDEMPOTENCY_KEY_REUSED` | 409 | la clave ya se usó en otra venta | recargar |
| `VENTA_CON_SALDO_REQUIERE_CLIENTE` | 422 | consumidor final sin cobrar todo | cobrar total o elegir cliente |
| «El pedido ya está pagado» | 409 | checkout sin pendiente | — |
| «Pasaron 30 minutos sin pagar» | 409 | checkout vencido | armar de nuevo |
| «Los pagos online todavía no están habilitados» | 503 | falta configuración de plataforma | configurar app MP |
| «El negocio todavía no conectó su cuenta» | 409 | sin cuenta de cobro | Owner conecta |
| «Firma de Mercado Pago inválida» | 401 | webhook no firmado | MP reintenta; alerta si se repite |
| «No pudimos consultar el pago en Mercado Pago» | 503 | MP caído | MP reintenta la notificación |
| «Esa cuenta ya está conectada a otro negocio» | 409 | OAuth | usar otra cuenta |
| «Solo el Owner…» | 403 | callback sin Owner | — |
| Concurrencia `P2034` | — | dos notificaciones a la vez | reintento interno (`retryOnConflict`, 4 intentos) |

Excepciones de v0.1 que siguen OPEN y se resuelven en las decisiones: dependencia no disponible (MP) → reintento por MP + bandeja; evento fuera de orden → la consulta a MP manda (estado actual del pago, no el del aviso); tenant suspendido → PENDIENTE; operación parcial (checkout pagado sin pedido creado, `without_order`) → log de advertencia hoy, bandeja TO-BE.

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Cobro {
    +id
    +businessId
    +monto
    +medio
    +estado: EstadoPago
    +referencia
    +idempotencyKey
    +registrar()
    +aprobar()
    +rechazar()
    +cancelar()
    +reembolsar(monto)
  }
  class Obligacion {
    <<referencia>>
    ventaId
    pedidoId
    deudaId
  }
  class Reembolso {
    +monto
    +motivo
    +estado
    +intentos
    +confirmarManual(referencia)
  }
  class AplicacionADeuda {
    +deudaId
    +montoAplicado
  }
  class CuentaDeCobro {
    +proveedor
    +cuentaExterna
    +tokensCifrados
    +conectar()
    +renovar()
    +desconectar()
  }
  class Liquidacion {
    <<PENDIENTE>>
    +fecha
    +bruto
    +neto
    +conciliar()
  }
  Cobro "1" --> "0..1" Obligacion : cobra
  Cobro "1" *-- "0..*" Reembolso
  Cobro "1" *-- "0..*" AplicacionADeuda
  CuentaDeCobro "1" ..> "0..*" Cobro : recibe online
  Liquidacion "1" --> "0..*" Cobro : concilia
```

Raíz `Cobro` (`Pago`): los reembolsos y las aplicaciones solo cambian a través de su cobro. `CuentaDeCobro` es un agregado aparte (hoy un JSON en `Empresa.configuracion`). `Liquidacion` PENDIENTE.

## 19. Modelo de datos conceptual y lógico

**AS-IS (EXISTENTE):** `Pago`, `ReembolsoPedido`, `Reembolso`, `CheckoutPedido`, `CuentaCorriente`, `Deuda`, `AplicacionPago`, `Empresa.configuracion.mercadoPago` (JSON). **DEPRECADO:** `Payment`, `PaymentIntent`, `Refund`, `PaymentWebhook`.

**TO-BE (PROPUESTO, sujeto a D-PAY-03/05/06):**
- `Pago` evoluciona: índice único `(businessId, referencia)` para cobros de proveedor; `moneda` (hoy implícita ARS); `proveedorEstado` crudo para auditoría; `aprobadoAt`.
- Reembolso unificado (D-PAY-05): `ReembolsoPago` (`pagoId`, `origen` PEDIDO_NO_TOMADO / DEVOLUCION / ANULACION, `monto`, `estado`, `intentos`, `referenciaExterna`, `confirmadoPorId`).
- `NotificacionProveedor` (`proveedor`, `eventoId` único, `recibidaAt`, `procesadaAt`, `resultado`) sin payload personal (D-PAY-14).
- `LiquidacionProveedor` y `ItemConciliacion` (v0.1 `SETTLEMENT`, `PAYMENT_RECONCILIATION_ITEM`) — PENDIENTE (D-PAY-06).

El modelo lógico de v0.1 (`PAYMENT`, `PAYMENT_TRANSACTION`, `PAYMENT_ALLOCATION`, `REFUND`, `SETTLEMENT`, `PAYMENT_RECONCILIATION_ITEM`) se conserva como referencia conceptual en §20.3 y se mapea a los nombres AS-IS/TO-BE.

## 20. ERD y diccionario de datos

### 20.1 ERD AS-IS + TO-BE

```mermaid
erDiagram
  EMPRESA ||--o{ PAGO : "cobra"
  VENTA |o--o{ PAGO : "ventaId (EXISTENTE)"
  PEDIDO |o--o{ PAGO : "pedidoId (EXISTENTE)"
  DEUDA |o--o{ PAGO : "deudaId (EXISTENTE, sin uso)"
  PAGO ||--o{ APLICACION_PAGO : "aplica (EXISTENTE, sin uso)"
  DEUDA ||--o{ APLICACION_PAGO : "recibe"
  PAGO ||--o| REEMBOLSO_PEDIDO : "reembolso automático (EXISTENTE)"
  PEDIDO ||--o{ REEMBOLSO_PEDIDO : "origen"
  DEVOLUCION_CLIENTE ||--o| REEMBOLSO : "reintegro (EXISTENTE)"
  EMPRESA ||--o{ CHECKOUT_PEDIDO : "intención de pago (EXISTENTE)"
  CHECKOUT_PEDIDO |o--o| PEDIDO : "se convierte en"
  PAGO ||--o{ REEMBOLSO_PAGO : "TO-BE unificado (PROPUESTO)"
  EMPRESA ||--o{ NOTIFICACION_PROVEEDOR : "PROPUESTO"
  EMPRESA ||--o{ LIQUIDACION_PROVEEDOR : "PENDIENTE"
  LIQUIDACION_PROVEEDOR ||--o{ ITEM_CONCILIACION : "PENDIENTE"
  ITEM_CONCILIACION }o--o| PAGO : "concilia"
  PAGO {
    uuid id PK
    text businessId FK
    text usuarioId "nullable, actor"
    text ventaId "nullable"
    text pedidoId "nullable"
    text deudaId "nullable"
    decimal monto "18,2"
    text medio "efectivo|transferencia|QR|MERCADOPAGO|cambio"
    enum estado "EstadoPago"
    decimal comision "default 0"
    decimal montoRecibido "efectivo"
    decimal vuelto "efectivo"
    text referencia "mercadopago:id, N de operacion"
    text idempotencyKey "unique por negocio"
    timestamp createdAt
  }
  REEMBOLSO_PEDIDO {
    uuid id PK
    text businessId FK
    text pedidoId FK
    text pagoId FK "unique por negocio"
    decimal monto
    text motivo
    enum estado "PENDIENTE|REALIZADO|FALLIDO"
    int intentos
    timestamp proximoIntento
    text referenciaMp
  }
  REEMBOLSO {
    uuid id PK
    text businessId FK
    text devolucionClienteId FK "unique"
    enum estado "PENDIENTE|EN_PROCESO|EXITO|FALLIDO|RECHAZADO|PENDIENTE_MANUAL"
    decimal montoReembolsable
    decimal montoActual
    text metodoReembolso
    int intentos
  }
  CHECKOUT_PEDIDO {
    uuid id PK
    text businessId FK
    text clienteId FK
    enum estado "PENDIENTE|PAGADO|VENCIDO"
    decimal total
    decimal costoEnvio
    timestamp venceAt "30 min"
    text pedidoId "unique por negocio"
  }
  REEMBOLSO_PAGO {
    uuid id PK
    text businessId FK
    text pagoId FK
    text origen "PEDIDO_NO_TOMADO|DEVOLUCION|ANULACION"
    decimal monto
    text estado
    text referenciaExterna
    text confirmadoPorId "manual"
  }
  NOTIFICACION_PROVEEDOR {
    text businessId FK
    text proveedor
    text eventoId "unique"
    timestamp recibidaAt
    text resultado
  }
```

### 20.2 Diccionario de datos (campos AS-IS de `Pago`)

| Campo | Tipo | Nulo | Regla | Estado |
|---|---|---|---|---|
| `id` | uuid | no | PK | EXISTENTE |
| `businessId` | text | no | negocio; RLS por `app.business_id` | EXISTENTE |
| `usuarioId` | text | sí | quien registró (null en cobros del proveedor) | EXISTENTE |
| `ventaId` / `pedidoId` / `deudaId` | text | sí | la obligación que cobra; un pedido entregado pasa su cobro a la venta | EXISTENTE |
| `monto` | Decimal(18,2) | no | > 0; ≤ saldo | EXISTENTE |
| `medio` | text | no | catálogo de §10; texto libre en schema (D-PAY-03 propone enum) | EXISTENTE |
| `estado` | EstadoPago | no | transiciones de §21 | EXISTENTE |
| `comision` | Decimal(18,2) | no | hoy siempre 0; candidato para la comisión de MP (D-PAY-06). Para tarjeta sigue en 0 hasta la conciliación (D-PAY-18) | EXISTENTE sin uso |
| `montoRecibido` / `vuelto` | Decimal(18,2) | sí | solo efectivo | EXISTENTE |
| `referencia` | text | sí | `mercadopago:<id>` o N.º de operación | EXISTENTE |
| `idempotencyKey` | text | sí | único por negocio | EXISTENTE |

`ReembolsoPedido`, `Reembolso`, `CheckoutPedido`, `CuentaCorriente`, `Deuda`, `AplicacionPago`: campos según §20.1 y `schema.prisma` (líneas en §11). Datos personales: ninguno de estos modelos guarda datos del pagador más allá del cliente del negocio; el payload de MP no se persiste en el flujo vivo (sí en el heredado `PaymentWebhook.payload`, DEPRECADO).

### 20.3 Modelo lógico de v0.1 (referencia conceptual) → mapeo

| v0.1 | AS-IS / TO-BE |
|---|---|
| `PAYMENT` | `Pago` (EXISTENTE) |
| `PAYMENT_TRANSACTION` | `referencia` + `NotificacionProveedor` (PROPUESTO) |
| `PAYMENT_ALLOCATION` | `AplicacionPago` (EXISTENTE, sin uso) |
| `REFUND` | `ReembolsoPedido` + `Reembolso` → `ReembolsoPago` (PROPUESTO, D-PAY-05) |
| `SETTLEMENT` | `LiquidacionProveedor` (PENDIENTE, D-PAY-06) |
| `PAYMENT_RECONCILIATION_ITEM` | `ItemConciliacion` (PENDIENTE) |

Montos: Decimal(18,2) en ARS (v0.1 proponía 19,4 con moneda; la moneda explícita queda en D-PAY-03).

## 21. Estados y transiciones

### 21.1 `EstadoPago` (vocabulario AS-IS, R8-PAY-002 A1)

```mermaid
stateDiagram-v2
  [*] --> APROBADO : cobro manual (vendedor, PAYMENTS_REGISTER)
  [*] --> PENDIENTE : aviso MP pending
  [*] --> EN_PROCESO : aviso MP in_process / authorized
  PENDIENTE --> EN_PROCESO : aviso MP
  PENDIENTE --> APROBADO : aviso MP approved
  EN_PROCESO --> APROBADO : aviso MP approved
  EN_PROCESO --> RECHAZADO : aviso MP rejected
  PENDIENTE --> CANCELADO : aviso MP cancelled
  APROBADO --> CANCELADO : anulación de la venta (SALES_CANCEL)
  APROBADO --> REEMBOLSADO_TOTAL : aviso MP refunded / charged_back
  APROBADO --> REEMBOLSADO_PARCIAL : PROPUESTO
  REEMBOLSADO_PARCIAL --> REEMBOLSADO_TOTAL : PROPUESTO
  RECHAZADO --> [*]
  CANCELADO --> [*]
  REEMBOLSADO_TOTAL --> [*]
```

| Transición | Actor | Condición | Validaciones | Efectos | Evento |
|---|---|---|---|---|---|
| → APROBADO (manual) | vendedor con PAYMENTS_REGISTER | venta viva con saldo | BR-PAY-009/012/013 | `Pago`, caja si efectivo, auditoría | `PaymentsPaymentRegistered` |
| → PENDIENTE / EN_PROCESO / APROBADO / RECHAZADO (MP) | Mercado Pago | firma válida, collector propio | BR-PAY-017/018 | crea o actualiza el `Pago`; aviso al chat al aprobar | `PaymentsProviderPaymentNotified`, `PaymentsPaymentApproved` / `PaymentsPaymentFailed` |
| APROBADO → CANCELADO | Owner/Admin (SALES_CANCEL) | anulación del mismo día | D-SAL-02 | caja −efectivo; reintegro manual otros | `PaymentsPaymentCancelled` |
| APROBADO → REEMBOLSADO_TOTAL | MP (refunded/charged_back) | aviso | — | estado | `PaymentsRefundCompleted` / `PaymentsChargebackReceived` (D-PAY-10) |
| APROBADO → REEMBOLSADO_PARCIAL | sistema / Owner | reembolso parcial | D-PAY-13 | — | `PaymentsRefundCompleted` | 

Hallazgo: el reembolso automático de un pedido (`ReembolsoPedido` REALIZADO) no cambia el estado del `Pago`; el cambio llega después por el aviso `refunded` de MP. TO-BE: el reembolso confirmado marca el cobro (D-PAY-05).

### 21.2 Reembolso de pedido (`EstadoReembolsoPedido`)

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE : pedido pagado no tomado
  PENDIENTE --> PENDIENTE : intento fallido (backoff 1-720 min)
  PENDIENTE --> REALIZADO : MP confirma
  PENDIENTE --> FALLIDO : intentos agotados
  FALLIDO --> REALIZADO : confirmación manual (PROPUESTO)
```

### 21.3 Checkout (`EstadoCheckout`)

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE : cliente cierra el carrito
  PENDIENTE --> PAGADO : aviso MP aprobado y completo
  PENDIENTE --> VENCIDO : 30 min sin pagar
```

## 22. Arquitectura C4

### 22.1 Contexto

```mermaid
C4Context
  title Payments - Contexto
  Person(vendedor, "Vendedor / Owner", "Cobra en el mostrador y administra cobros")
  Person(cliente, "Cliente", "Paga online sus pedidos")
  System(wapsell, "Wapsell", "ERP: ventas, pedidos, caja, cobros")
  System_Ext(mp, "Mercado Pago", "OAuth, preferencias, pagos, reembolsos, liquidaciones")
  Rel(vendedor, wapsell, "Registra cobros, conecta MP")
  Rel(cliente, wapsell, "Toca Pagar")
  Rel(cliente, mp, "Paga en el checkout")
  Rel(wapsell, mp, "Crea preferencias, consulta pagos, reembolsa")
  Rel(mp, wapsell, "Webhook firmado")
```

### 22.2 Contenedores

```mermaid
C4Container
  title Payments - Contenedores
  Person(user, "Usuario del panel")
  Person(cliente, "Cliente")
  System_Ext(mp, "Mercado Pago")
  System_Boundary(w, "Wapsell") {
    Container(panel, "Panel", "Remix", "POS, detalle de venta, Cobros")
    Container(store, "Tienda / app cliente", "Remix", "Pagar pedido")
    Container(api, "API", "NestJS", "Sales, Payments, Cash, Store")
    ContainerDb(db, "PostgreSQL", "RLS por negocio", "Pago, ReembolsoPedido, Reembolso, CheckoutPedido")
  }
  Rel(user, panel, "usa")
  Rel(cliente, store, "usa")
  Rel(panel, api, "REST")
  Rel(store, api, "REST")
  Rel(api, db, "Prisma, cliente con RLS")
  Rel(api, mp, "HTTPS con token del negocio")
  Rel(mp, api, "POST /cobros/mercadopago/webhook")
```

### 22.3 Componentes (TO-BE)

```mermaid
C4Component
  title Payments - Componentes TO-BE
  Container_Boundary(api, "API") {
    Component(salesSvc, "SalesService", "Sales", "Crea la venta e invoca el cobro")
    Component(recorder, "PaymentRecorder", "Payments", "RegisterPayment: reglas, Pago, auditoría")
    Component(account, "MercadoPagoAccountService", "Payments", "OAuth y tokens cifrados")
    Component(checkout, "MercadoPagoCheckoutService", "Payments", "Preferencias y webhook")
    Component(refunds, "RefundService", "Payments", "Reembolsos unificados y bandeja")
    Component(recon, "ReconciliationService", "Payments", "Liquidaciones (PENDIENTE)")
    Component(cash, "CashMovementCommand", "Cash", "Movimiento de caja por comando")
    Component(events, "PaymentsEvents", "Payments", "Outbox / backfill PI")
  }
  Rel(salesSvc, recorder, "registrarCobro(tx)")
  Rel(recorder, cash, "efectivo: movimiento(tx)")
  Rel(checkout, recorder, "cobro del proveedor")
  Rel(refunds, cash, "reintegro efectivo")
  Rel(recorder, events, "append(tx)")
```

## 23. Arquitectura backend

AS-IS:
- `apps/api/src/payments/payments.controller.ts` (`/ventas/:ventaId/pagos`) → `SalesService.createPayment` / `findPaymentsBySale`.
- `apps/api/src/payments/mercadopago/` (`MercadoPagoModule`): `mercadopago-account.*`, `mercadopago-checkout.service.ts`, `order-refunds.service.ts`, `mercadopago-crypto.ts`.
- `apps/api/src/payments/payment.*`, `providers/*`, `mock-payment.provider.ts`, `payment-provider.module.ts` — DEPRECADO.
- `apps/api/src/refunds/` — no cargado (`app.module.ts:46,99`).
- Clientes Prisma: el cobro de mostrador usa el cliente con RLS (`CompanyScopedPrismaService.forCompany`); los servicios de MP usan `PrismaService` filtrando por `businessId` a mano, y el barrido de reembolsos usa el cliente de sistema (ADR-DAT-019).

TO-BE (PROPUESTO, D-PAY-04):
1. `PaymentRecorder` en `payments/` con la lógica de `registerPayment`/`recordPayment`/`assertPaymentsFit`, que recibe la transacción del llamador.
2. Ventas, Devoluciones (cambio) y Cuenta corriente lo invocan; `SalesService.createPayment` queda como fachada mientras se migran los llamadores.
3. Caja expone `recordCashMovement(tx, …)`; Payments deja de escribir `MovimientoCaja`.
4. Los servicios de MP pasan al cliente con RLS donde el negocio ya está resuelto (no el webhook antes de identificar el negocio).
5. `PaymentsEvents.append(tx, evento)` cuando exista `ProcessOutbox` (D2); hasta entonces, backfill desde tablas (D-PAY-12).

## 24. APIs, DTOs y contratos

| Método | Ruta | Permiso | Request | Response | Estado |
|---|---|---|---|---|---|
| POST | `/ventas/:ventaId/pagos` | PAYMENTS_REGISTER (`ventas.crear`) | `CreateSalePaymentDto` | `{ pago, saldo, vuelto }` | EXISTENTE |
| GET | `/ventas/:ventaId/pagos` | PAYMENTS_VIEW | — | `Pago[]` | EXISTENTE |
| POST | `/ventas` (`pagos[]`) | SALES_CREATE | `CreateSaleDto` | venta con pagos | EXISTENTE (D-SAL-04) |
| GET | `/cobros/mercadopago` | PAYMENTS_CONFIGURE | — | `{ conectado, cuenta, liveMode, … }` | EXISTENTE |
| POST | `/cobros/mercadopago/conectar` | PAYMENTS_CONFIGURE | — | `{ url }` | EXISTENTE |
| DELETE | `/cobros/mercadopago` | PAYMENTS_CONFIGURE | — | `{ ok }` | EXISTENTE |
| GET | `/cobros/mercadopago/callback` | público + `state` firmado | `code`, `state` | redirect al panel | EXISTENTE |
| POST | `/cobros/mercadopago/webhook` | público + `x-signature` | aviso MP | `{ handled }` | EXISTENTE |
| POST | tienda: pagar pedido / checkout (`public-store.controller.ts:353,378,479`) | cliente dueño | — | `{ url }` | EXISTENTE |
| `*` | `/pagos/*` | varios | — | — | DEPRECADO (D-PAY-02) |
| GET | `/cobros` | PAYMENTS_VIEW | `ListPaymentsDto`: `desde`, `hasta`, `medio[]`, `estado[]`, `origen` (venta/pedido/deuda), `page`, `pageSize ≤ 50` | `{ data[], total, totalesPorMedio[] }` | PROPUESTO |
| GET | `/cobros/:id` | PAYMENTS_VIEW | — | cobro + obligación + reembolsos + auditoría | PROPUESTO |
| GET | `/cobros/reembolsos` | PAYMENTS_REFUND | `estado[]`, `origen` | lista unificada | PROPUESTO |
| POST | `/cobros/reembolsos/:id/confirmar` | PAYMENTS_REFUND | `{ referencia, nota? }` | reembolso confirmado | PROPUESTO |
| POST | `/cobros/reembolsos/:id/reintentar` | PAYMENTS_REFUND | — | reembolso PENDIENTE | PROPUESTO |
| GET | `/cobros/conciliacion` | PAYMENTS_RECONCILE | `fecha` | ítems y diferencias | PENDIENTE |
| POST | `/cuenta-corriente/:clienteId/cobros` | PAYMENTS_REGISTER | `{ medio, monto, montoRecibido?, referencia?, idempotencyKey? }` | cobrado, vuelto y cuenta | EXISTENTE (OR-B4-081) |

`CreateSalePaymentDto` (EXISTENTE): `{ medio: 'efectivo'|'transferencia'|'QR', monto: number>0, montoRecibido?: number>0, referencia?: string, idempotencyKey?: string(8..100) }`.

Errores tipados: §17. Toda respuesta de lista está acotada al negocio por RLS y por el filtro explícito.

## 25. Eventos de dominio e integración

| Evento | Cuándo | Datos (sin datos personales) | Consumidores | Estado |
|---|---|---|---|---|
| `PaymentsPaymentRegistered` | cobro manual aprobado | pagoId, obligación (tipo+id), medio, monto, saldo | Cash, PI, Accounting | PROPUESTO |
| `PaymentsPaymentRejected` | regla frena un cobro | código, medio | PI (hoy solo total diario, D-SAL-13) | PROPUESTO |
| `PaymentsCheckoutCreated` | preferencia creada | obligación, monto pendiente | PI | PROPUESTO |
| `PaymentsCheckoutExpired` | checkout vencido | checkoutId | PI, Store | PROPUESTO |
| `PaymentsProviderPaymentNotified` | aviso MP procesado | proveedor, estado proveedor, pagoId | PI | PROPUESTO |
| `PaymentsPaymentApproved` | cobro de proveedor aprobado | pagoId, pedidoId, monto | Orders, Messaging, PI | PROPUESTO |
| `PaymentsPaymentFailed` | rechazado por el proveedor | pagoId | PI | PROPUESTO |
| `PaymentsPaymentCancelled` | anulación | pagoId, motivo de origen | Cash, PI, Accounting | PROPUESTO |
| `PaymentsPaymentReassigned` | pedido → venta | pagoId, pedidoId, ventaId | PI | PROPUESTO |
| `PaymentsRefundRequested` | reembolso creado | reembolsoId, origen, monto | PI | PROPUESTO |
| `PaymentsRefundCompleted` | reembolso confirmado | reembolsoId, manual/automático | PI, Accounting, Messaging | PROPUESTO |
| `PaymentsRefundFailed` | intentos agotados | reembolsoId | PI, alertas | PROPUESTO |
| `PaymentsChargebackReceived` | contracargo | pagoId | PI, Owner | PENDIENTE (D-PAY-10) |
| `PaymentsAccountConnected` / `Disconnected` | OAuth | proveedor | auditoría, PI | PROPUESTO |
| `PaymentsSettlementReconciled` | conciliación del día | fecha, diferencias | Accounting, PI | PENDIENTE |

Nombres v0.1 equivalentes: PAYMENT_INTENT_CREATED → `PaymentsCheckoutCreated`; PAYMENT_AUTHORIZED / CAPTURED → `PaymentsPaymentApproved`; PAYMENT_FAILED → `PaymentsPaymentFailed`; REFUND_ISSUED → `PaymentsRefundCompleted`; SETTLEMENT_RECONCILED → `PaymentsSettlementReconciled`. Se publican solo después de confirmar el cambio (outbox); los consumidores deduplican.

## 26. Arquitectura frontend

- **Panel** (`apps/wapsell-remix`, Remix, Design System 2.0): el cobro de mostrador vive en `routes/_business.panel.ventas.tsx` (checkout del POS) y en `routes/_business.panel.ventas_.$id.tsx` (cobrar saldo); la conexión de MP en `routes/_business.panel.cobros.tsx` (junto con el CUIT de ARCA). Helpers en `app/utils/sales.ts` (`paymentFrom`, `paymentBody`, `changeFor`, `saleErrorMessage`).
- **Tienda / app cliente**: botón «Pagar» del pedido y del checkout, que redirige a MP; el resultado llega al chat del pedido.
- **TO-BE**: rutas nuevas `_business.panel.cobros_.movimientos.tsx` (PAY-V01), `_business.panel.cobros_.$id.tsx` (PAY-V02), `_business.panel.cobros_.reembolsos.tsx` (PAY-V06), `_business.panel.cobros_.conciliacion.tsx` (PAY-V07, PENDIENTE). La página actual `/panel/cobros` pasa a tener solapas: Movimientos · Reembolsos · Cuenta de cobro · (Conciliación). Helpers en `app/utils/payments.ts`; loaders con `settle()` para no romper la página si una parte falla; textos en castellano con los códigos traducidos.

## 27. Especificación de vistas y navegación

### 27.1 Catálogo

| ID | Vista | Proceso | Necesidad | Estado |
|---|---|---|---|---|
| PAY-V01 | Cobros: movimientos del período | PR-PAY-01/04 | necesaria | PROPUESTO |
| PAY-V02 | Detalle de cobro | todos | necesaria | PROPUESTO |
| PAY-V03 | Registrar cobro (POS y detalle de venta) | PR-PAY-01 | necesaria | EXISTENTE |
| PAY-V04 | Cuenta de cobro (Mercado Pago) | PR-PAY-02 | necesaria | EXISTENTE |
| PAY-V05 | Pagar pedido (cliente) | PR-PAY-03/04 | necesaria | EXISTENTE |
| PAY-V06 | Reembolsos | PR-PAY-05 | necesaria | PROPUESTO |
| PAY-V07 | Conciliación | PR-PAY-07 | opcional | PENDIENTE (D-PAY-06) |
| PAY-V08 | Cobrar cuenta corriente | PR-PAY-08 | depende | PENDIENTE (D-PAY-08) |

### 27.2 Mapa de navegación

```mermaid
flowchart TD
  NAV[Menú del panel] --> VENTAS[Ventas / POS]
  NAV --> COBROS[Cobros]
  VENTAS --> V03[PAY-V03 Registrar cobro]
  VENTAS --> DET[Detalle de venta] --> V03
  COBROS --> V01[PAY-V01 Movimientos]
  COBROS --> V06[PAY-V06 Reembolsos]
  COBROS --> V04[PAY-V04 Cuenta de cobro]
  COBROS -.-> V07[PAY-V07 Conciliación PENDIENTE]
  V01 --> V02[PAY-V02 Detalle de cobro]
  V06 --> V02
  V02 --> DET
  CLI[App cliente: pedido] --> V05[PAY-V05 Pagar]
  V05 --> MP[(Checkout MP)] --> CHAT[Chat del pedido]
  CUENTA[Cliente: cuenta corriente] -.-> V08[PAY-V08 PENDIENTE]
```

### 27.3 PAY-V01 — Cobros: movimientos

- **Objetivo:** ver todo lo cobrado en un período, por medio y estado, y que coincida con caja y Reportes.
- **Proceso / actor:** PR-PAY-01/04; Owner, Admin, Vendedor (PAYMENTS_VIEW).
- **Entrada:** menú «Cobros» → solapa «Movimientos» (por defecto hoy).
- **Layout:** encabezado (eyebrow COBROS), tarjetas KPI (cobrado, por medio, pendientes del proveedor, reembolsado), filtros (período, medio, estado, origen), tabla.
- **Componentes:** `PageHeader`, `KpiCards`, chips de filtro, `ws-table--list`, `StatusPill`, paginación.
- **Campos:** fecha/hora, medio, monto, estado, origen (venta N.º / pedido N.º / deuda), referencia (recortada), registrado por (solo como dato del cobro, nunca ranking, D-SAL-14).
- **Acciones:** filtrar; abrir detalle; exportar CSV (PROPUESTO, sin datos personales).
- **Validaciones:** período ≤ 366 días; `pageSize ≤ 50`.
- **Estados:** carga (esqueleto de tabla); vacío «No hubo cobros en este período»; error «No pudimos cargar los cobros» con reintentar; sin permiso → aviso del rol.
- **Habilitado/deshabilitado:** exportar solo con datos.
- **Endpoints:** `GET /cobros` (PROPUESTO).
- **Eventos de negocio:** ninguno (lectura). **PI:** ninguno (lectura; el uso de pantallas no se registra como evento de proceso).
- **Responsive:** en móvil la tabla pasa a tarjetas (medio + monto + estado); filtros en un drawer.
- **Accesibilidad:** tabla con `<thead>`; estados con texto además del color; foco visible en filas.
- **CA:** (1) la suma por medio coincide con `/reportes/resumen` `porMedio` del mismo período; (2) un vendedor ve los cobros del negocio sin columna de agrupación por persona; (3) un cobro de otro negocio nunca aparece.

### 27.4 PAY-V02 — Detalle de cobro

- **Objetivo:** todo sobre un cobro: obligación, estado, reembolsos, rastro.
- **Entrada:** fila de PAY-V01 o PAY-V06; link desde el detalle de venta.
- **Layout:** cabecera (monto grande, medio, estado), tarjeta «De qué es» (link a venta/pedido/deuda), tarjeta «Reembolsos», tarjeta «Historial» (auditoría y avisos del proveedor, sin payload).
- **Acciones:** ir a la obligación; pedir reembolso (PAYMENTS_REFUND, PROPUESTO, D-PAY-13); copiar referencia.
- **Estados:** no encontrado → 404 «Ese cobro no existe»; error de carga.
- **Endpoints:** `GET /cobros/:id`.
- **Eventos:** `PaymentsRefundRequested` al pedir reembolso.
- **CA:** muestra el vuelto solo en efectivo; un cobro reasignado de pedido a venta muestra ambos.

### 27.5 PAY-V03 — Registrar cobro (EXISTENTE)

- **Dónde:** checkout del POS (`_business.panel.ventas.tsx`, «Cómo paga», «Paga con», «Referencia», botón «Cobrar $X») y tarjeta «Cobrar saldo» del detalle de venta.
- **Flujo efectivo:** `Elige Efectivo → (front) caja abierta, recibido ≥ total → POST /ventas {pagos[]} o POST /ventas/:id/pagos → BR-PAY-009/012/013 → Pago + MovimientoCaja + AuditLog → 201 {pago, saldo, vuelto} → redirige al ticket / recarga el detalle → PaymentsPaymentRegistered`.
- **Flujo transferencia/QR:** igual sin caja; referencia opcional hoy (D-PAY-07).
- **Flujo tarjeta (PROPUESTO, D-PAY-15..19):** `Elige Débito o Crédito → cobra en el posnet → carga el número de cupón (obligatorio) → POST /ventas {pagos[]} o POST /ventas/:id/pagos → Pago APROBADO sin MovimientoCaja → 201 {pago, saldo}`. Sin caja abierta, sin vuelto, sin cuotas ni recargo.
- **Validaciones front:** monto > 0 y ≤ saldo; recibido ≥ monto; medio exigido por el descuento.
- **Mensajes:** traducción de §17 en `saleErrorMessage`.
- **Habilitado:** «Cobrar» deshabilitado sin líneas o con efectivo y caja cerrada (con link a Caja).
- **Idempotencia:** una clave por venta en pantalla.
- **CA:** HU-PAY-01/02; con descuento por efectivo el selector queda fijo en efectivo (PROPUESTO, hoy lo rechaza el servidor).

### 27.6 PAY-V04 — Cuenta de cobro (EXISTENTE)

- **Dónde:** `/panel/cobros` (`_business.panel.cobros.tsx`).
- **Actor:** Owner (PAYMENTS_CONFIGURE); Admin ve el estado sin botones.
- **Campos:** estado (conectada / no), cuenta (id MP), modo (producción/prueba), fecha de conexión; CUIT del negocio (ARCA).
- **Acciones:** «Conectar Mercado Pago» → `POST /cobros/mercadopago/conectar` → redirige a MP → callback → vuelve con aviso; «Desconectar» con confirmación dentro de la página (no `confirm()`).
- **Estados:** plataforma sin configurar → aviso; error del callback → mensaje en la vuelta.
- **Eventos:** `PaymentsAccountConnected/Disconnected` (PROPUESTO).
- **CA:** un Admin no puede conectar (403 también en el servidor); una cuenta ya usada por otro negocio muestra el motivo.

### 27.7 PAY-V05 — Pagar pedido (EXISTENTE, app cliente)

- **Flujo:** `Toca Pagar → (front) pedido confirmado → POST tienda → BR-PAY-016 → preferencia en la cuenta del negocio → {url} → MP → webhook → Pago → aviso en el chat → PaymentsCheckoutCreated, PaymentsPaymentApproved`.
- **Estados:** sin confirmar → botón oculto; ya pago → «Pagado»; MP no habilitado → mensaje; checkout vencido → «Armá el pedido de nuevo».
- **CA:** volver de MP sin webhook no marca pagado; el monto es lo pendiente.

### 27.8 PAY-V06 — Reembolsos (PROPUESTO)

- **Objetivo:** que ninguna devolución de plata quede olvidada.
- **Actor:** Owner, Admin (PAYMENTS_REFUND).
- **Layout:** chips «Para hacer» (manuales + fallidos) · «En curso» · «Hechos»; tabla con origen (pedido no tomado / devolución / anulación), cliente, monto, medio original, intentos, último error legible.
- **Acciones:** «Reintentar» (automáticos fallidos) → `POST …/reintentar`; «Ya lo devolví» → modal con referencia obligatoria y nota → `POST …/confirmar`.
- **Validaciones:** referencia 3-100.
- **Estados:** vacío «No hay devoluciones de plata pendientes».
- **Eventos:** `PaymentsRefundCompleted` (manual), `PaymentsRefundRequested` (reintento).
- **CA:** un `Reembolso` `PENDIENTE_MANUAL` y un `ReembolsoPedido` `FALLIDO` aparecen en «Para hacer»; confirmar uno lo pasa a «Hechos» con quién y cuándo.

### 27.9 PAY-V07 — Conciliación (PENDIENTE D-PAY-06) y PAY-V08 — Cobrar cuenta corriente (PENDIENTE D-PAY-08)

Se especifican al decidir. Esqueleto: PAY-V07 lista por día lo cobrado por MP vs. lo liquidado, con comisión, reembolsos y contracargos, y marca diferencias; PAY-V08 se abre desde la ficha del cliente, muestra deudas abiertas, aplica el cobro a las más viejas por defecto y deja elegir.

### 27.10 Diagramas frontend

**Flujo de navegación de un reembolso pendiente:**

```mermaid
flowchart LR
  A[PAY-V06 Para hacer] --> B{Tipo}
  B -->|automático fallido| C[Reintentar]
  B -->|manual| D[Modal Ya lo devolví]
  C --> E[En curso]
  D --> F[Hechos]
  E -->|MP confirma| F
  E -->|vuelve a fallar| A
```

**User journey:**

```mermaid
journey
  title Cobrar y cerrar el día
  section Mostrador
    Cobrar en efectivo: 5: Vendedor
    Cobrar por transferencia: 4: Vendedor
  section Online
    Cliente paga su pedido: 4: Cliente
    Llega el aviso al chat: 5: Cliente
  section Cierre
    Ver cobros por medio: 3: Owner
    Revisar reembolsos pendientes: 3: Owner
```

**Wireflow del cobro en el mostrador:**

```mermaid
flowchart TD
  S1[POS con líneas] --> S2[Elige medio]
  S2 -->|Efectivo| S3[Paga con: monto recibido]
  S3 --> S4[Vuelto calculado]
  S2 -->|Transferencia o QR| S5[Referencia]
  S4 --> S6[Cobrar total]
  S5 --> S6
  S6 -->|201| S7[Ticket de la venta]
  S6 -->|409 o 400| S8[Mensaje en el carrito, sin cobrar]
```

**Estados de pantalla (PAY-V01):**

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> ConDatos : 200 con filas
  Cargando --> Vacio : 200 sin filas
  Cargando --> Error : 5xx o red
  Cargando --> SinPermiso : 403
  Error --> Cargando : reintentar
  ConDatos --> Cargando : cambia filtro
  Vacio --> Cargando : cambia filtro
```

Secuencias frontend/backend críticas: §39.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura de eventos

Catálogo de §25. Procesos y actividades:

| Proceso | Caso (`process_instance_id`) | Actividades |
|---|---|---|
| PR-PAY-01 Cobro manual | `Pago.id` | PAY-A01 Cobro registrado · PAY-A02 Cobro rechazado (agregado diario) |
| PR-PAY-03/04 Cobro online | pedido o checkout | PAY-A10 Checkout creado · PAY-A11 Aviso recibido · PAY-A12 Cobro aprobado · PAY-A13 Cobro fallido · PAY-A14 Checkout vencido |
| PR-PAY-05 Reembolso | reembolso | PAY-A20 Reembolso pedido · PAY-A21 Intento fallido · PAY-A22 Reembolso hecho · PAY-A23 Reembolso agotado · PAY-A24 Confirmado a mano |
| PR-PAY-06 | `Pago.id` | PAY-A30 Cobro reasignado a venta |
| Vida del cobro | `Pago.id` | PAY-A40 Cancelado por anulación · PAY-A41 Reembolsado · PAY-A42 Contracargo |

### 28.B Contrato canónico

| Campo | Fuente |
|---|---|
| `tenant_id` | `businessId` |
| `process_id` | `PR-PAY-0N` |
| `process_instance_id` | id del caso de la tabla de arriba |
| `process_version` | versión del BPMN (`SSD-PAY-001-bpmn/`, `1`) |
| `activity_id` | `PAY-Ann` |
| `event_id` | uuid; para backfill, `tabla:id:actividad` (determinístico) |
| `entity_type` / `entity_id` | `Pago`, `ReembolsoPedido`, `Reembolso`, `CheckoutPedido` |
| `previous_state` / `current_state` | `EstadoPago` / estado del reembolso o checkout |
| `occurred_at` | `createdAt` / `realizadoAt` / `procesadoEn` / momento del aviso |
| `recorded_at` | momento de escritura en outbox o de la corrida de backfill |
| `actor_id` | `usuarioId` (seudonimizado en el log analítico) o `system:mercadopago` / `system:refund-sweep` |
| `correlation_id` | venta o pedido (une el cobro con PR-SAL-01 y Order to Cash) |
| `causation_id` | evento que lo causó (p. ej. `SalesSaleVoided` → `PaymentsPaymentCancelled`) |
| `result` | `ok` / código de rechazo |
| `source` | `panel`, `tienda`, `webhook:mercadopago`, `job:refunds`, `backfill` |

Distinción: **eventos de dominio** (§25, hechos del negocio); **eventos de proceso** (esta tabla, para mining); **logs técnicos** (JSON `mercadopago.payment.recorded`, `refund.sweep.failed`, ya existentes); **métricas de infraestructura** (latencia del webhook, errores 5xx de MP, §32).

### 28.C Casos de análisis

Generales: duración de cada etapa (checkout → aviso → aprobado; reembolso pedido → hecho), volumen por medio y hora, rechazos y su resolución, reversiones (cancelaciones, reembolsos, contracargos), patrones por negocio y punto de venta, variantes, cumplimiento (BR-PAY-016/017), anomalías.

Propios de Pagos:
- tiempo desde que el negocio confirma un pedido hasta que el cliente paga;
- tasa de checkouts vencidos sin pagar;
- tiempo de acreditación del aviso de MP;
- reembolsos automáticos que agotan reintentos, por motivo técnico;
- reembolsos manuales: días hasta que el negocio los confirma;
- proporción de efectivo vs. digital por franja (insumo para caja y fondo fijo);
- cobros de transferencia sin referencia (D-PAY-07);
- diferencias de conciliación por causa (D-PAY-06).

### 28.D Data Mining

Anomalías (picos de rechazos, reembolsos inusuales en un día), patrones recurrentes (medio preferido por franja y canal), clustering de días operativos por mezcla de medios, asociación medio ↔ ticket ↔ canal, predicción de tiempo de pago tras confirmar el pedido y de probabilidad de checkout vencido (riesgo de proceso), retrabajo (cobro → cancelación → cobro nuevo de la misma obligación). Las asociaciones no son causalidad. Cobertura mínima propuesta: 90 días con ≥ 30 cobros diarios por negocio, evaluación de sesgo por canal. **No** se calculan puntajes de riesgo sobre vendedores ni clientes (antecedentes D-CASH-20, D-SAL-14); cualquier puntaje sobre personas es decisión ética y legal pendiente.

### 28.E Process Mining

- **Discovery:** reconstruir PR-PAY-03/04 desde `CheckoutPedido` + `Pago` (backfill) y desde eventos `Payments*` después.
- **Variant analysis:** pagado al primer intento vs. con rechazo previo vs. vencido.
- **Performance:** tiempos de §28.C.
- **Conformance:** comparar contra `SSD-PAY-001-TO-BE-cobro.bpmn`; desvíos esperables: cobro de pedido no confirmado (no debería existir), reembolso sin cobro aprobado, cobro registrado sin aviso del proveedor.
- **Actividades omitidas:** pedido no tomado con cobro aprobado y sin reembolso.
- **Transiciones inesperadas:** APROBADO → PENDIENTE (aviso fuera de orden).
- **Cuellos de botella:** reembolsos manuales que esperan días.

El patrón técnico es el ya usado para Caja, Pedidos y Ventas (`apps/api/src/process-intelligence/*-event-log.ts`, CSV sin montos ni texto libre).

### 28.F Visualización

En Pagos: KPIs operativos de PAY-V01 (cobrado por medio, pendientes del proveedor) y la bandeja PAY-V06. En Process Intelligence (módulo transversal): variantes, tiempos, conformidad y modelos. Pagos no es dueño de los modelos analíticos.

### 28.G Gobierno de datos

- **Idempotencia:** `event_id` determinístico; un aviso repetido de MP actualiza el mismo cobro (`referencia`).
- **Orden y correlación:** el estado actual se toma consultando a MP, no del orden de los avisos; `correlation_id` = venta/pedido.
- **Duplicados:** deduplicar por `event_id`; índice único `(businessId, referencia)` propuesto (D-PAY-03).
- **Eventos tardíos:** un aviso que llega días después se procesa igual; el log de proceso usa `occurred_at`.
- **Retención:** log analítico 24 meses (alineado con SSD-SAL-001, PENDIENTE de confirmar); los cobros, según la ley contable (≥ 10 años, a validar por especialista).
- **Calidad:** completitud diaria = #cobros = #`PaymentsPaymentRegistered` + aprobados de proveedor.
- **Multi-tenant:** todo evento lleva `tenant_id`; RLS en tablas; el CSV por negocio.
- **Auditoría:** `AuditLog` sigue siendo el registro legal; PI no lo reemplaza.
- **Versionado:** `schema_version` en cada evento; cambios incompatibles = evento nuevo.
- **Reprocesamiento:** el backfill es repetible y determinístico.
- **Consistencia operación ↔ evento:** outbox en la misma transacción del cobro (ProcessOutbox de D2); mientras no exista, backfill desde tablas (D-PAY-12, como D-SAL-11 A).

## 29. Seguridad y aislamiento multi-tenant

- **Autenticación:** JWT en el panel; token de cliente en la tienda; el webhook y el callback son públicos y se autentican por firma (`x-signature`) y por `state` firmado.
- **Autorización:** permisos canónicos de §6 en controlador (`@CanonicalPermission`) y re-verificación de Owner en el callback.
- **Scoping:** el cobro de mostrador usa el cliente con RLS (`forCompany`); los servicios de MP filtran por `businessId` a mano con `PrismaService` (TO-BE: cliente con RLS una vez resuelto el negocio); el webhook resuelve el negocio por la cuenta MP y exige que `collector_id` coincida; nunca toma un negocio de la URL.
- **Relaciones:** las FK compuestas `(businessId, id)` impiden que un cobro apunte a una venta o pedido de otro negocio (ADR-DAT-020).
- **Secretos:** tokens cifrados (AES-256-GCM, clave en el entorno de la API); nunca en logs; los logs JSON llevan ids, no tokens ni datos del pagador.
- **OWASP:** validación de DTO (`class-validator`), comparación de firma en tiempo constante (`timingSafeEqual`), `state` con vencimiento contra CSRF del OAuth, sin redirecciones abiertas (la vuelta va al panel del negocio).
- **Heredado:** `/pagos/webhooks/*` y `PaymentWebhook.payload` (guarda el payload completo) — retirar (D-PAY-02, D-PAY-14). Pendiente conocido: rutas de webhook heredadas no públicas y lectura del negocio por query en código viejo.

## 30. Integridad transaccional y concurrencia

- Cobro manual: una transacción con el `Pago`, el bloqueo de la caja (`SELECT … FOR UPDATE` en `Caja`) y el `MovimientoCaja`; si algo falla, no queda nada (D-SAL-04).
- Venta + cobro: la misma transacción (D-SAL-04); los pagos se validan antes de escribir.
- Idempotencia: única `(businessId, idempotencyKey)`; carrera `P2002` → devuelve el primero.
- Cobro de proveedor: transacción Serializable + reintento ante `P2034` (`retryOnConflict`, 4 intentos).
- Reembolsos automáticos: arriendo de 120 s por intento (`LEASE_MS`) para que dos barridos no tomen el mismo.
- Checkout: cerrar el checkout y crear el pedido es idempotente (`closeCheckout`); un pago menor al total no lo cierra.
- Riesgo abierto: no hay índice único por `referencia`; la unicidad del cobro MP depende de la transacción Serializable (D-PAY-03).

## 31. Auditoría y trazabilidad

- `AuditLog` `PAGO` en cada cobro manual (actor, venta, monto, medio); anulación con `VENTA_ANULADA` y los cobros afectados.
- Cobros de proveedor: log JSON `mercadopago.payment.recorded`; TO-BE: `AuditLog` con actor `system:mercadopago` y `NotificacionProveedor`.
- Reembolsos: intentos y último error en la fila; TO-BE: auditoría de confirmación manual con quién y referencia.
- Conexión MP: `connectedBy` y `connectedAt` en la conexión guardada; TO-BE: `AuditLog` `COBROS_CUENTA_CONECTADA/DESCONECTADA`.
- UAT-PAY-008 exige poder reconstruir actor, acción, momento, objeto y resultado.

## 32. Observabilidad y métricas

| Métrica | Tipo | Alerta |
|---|---|---|
| `payments_registered_total{medio}` | contador | — |
| `payments_rejected_total{codigo}` | contador (hoy total diario D-SAL-13) | pico vs. media 7 días |
| `mercadopago_webhook_total{resultado}` | contador | firma inválida > 5 en 10 min |
| `mercadopago_webhook_latency_seconds` | histograma | p95 > 5 s |
| `mercadopago_api_errors_total{operacion}` | contador | > 10 en 10 min |
| `refunds_pending{origen}` | gauge | FALLIDO > 0 por más de 1 h |
| `checkouts_expired_total` | contador | — |
| `mp_token_refresh_failures_total` | contador | > 0 (el negocio dejaría de cobrar) |

Logs JSON existentes (`mercadopago.*`, `refund.*`) se mantienen; se integran con el tablero de Rendimiento/Grafana existente.

## 33. Requisitos no funcionales

| ID | Requisito | Meta |
|---|---|---|
| NFR-PAY-01 | Latencia de cobro manual | p95 < 500 ms |
| NFR-PAY-02 | Procesamiento del webhook | p95 < 3 s (incluye consulta a MP) |
| NFR-PAY-03 | Disponibilidad del cobro manual | no depende de MP |
| NFR-PAY-04 | Cero cobros duplicados | por clave y por referencia |
| NFR-PAY-05 | Reembolso automático | intento en < 1 min; resuelto o FALLIDO en ≤ 17 h (suma del backoff) |
| NFR-PAY-06 | Precisión monetaria | Decimal(18,2), tolerancia 0,001 solo en comparaciones |
| NFR-PAY-07 | Privacidad | sin datos del pagador más allá del id de MP |
| NFR-PAY-08 | Accesibilidad | WCAG 2.1 AA en vistas del panel |

## 34. Testing y estrategia QA

EXISTENTE (evidencia): `s-v1-07-sales-http.integration-spec.ts` (cobros, D-SAL-04, D-SAL-05, idempotencia, caja cerrada, sobrepago), `s-v1-07-sales-business-context.integration-spec.ts`, pruebas de Mercado Pago en `payments/mercadopago/*.spec.ts` (firma, mapeo de estados, checkout, reembolsos), `p3-2-devoluciones.integration-spec.ts` (reintegros), CI con modos shadow y enforce.

PROPUESTO:
- Unit: `PaymentRecorder` (reglas BR-PAY-008..013), mapeo de estados de MP incluyendo `charged_back` (D-PAY-10).
- Integración: `GET /cobros` filtros y aislamiento; confirmación manual de reembolso; unicidad por referencia; webhook repetido y fuera de orden.
- Contrato: fixtures de avisos y pagos de MP reales anonimizados.
- E2E: Owner conecta (sandbox), cliente paga, aviso al chat; vendedor cobra en efectivo con caja abierta y cerrada.
- Seguridad: firma inválida, `collector_id` ajeno, `state` vencido, Admin intentando conectar.
- Regla operativa: antes de cambiar una regla de cobro, buscar todo spec que cree ventas o cobros (lección de D-SAL-05).

## 35. Criterios UAT

Conservados de v0.1: UAT-PAY-001..010 (flujo principal persistido en el negocio correcto; denegación sin permiso; aislamiento entre negocios; idempotencia; transición inválida rechazada; falla de dependencia recuperable; eventos correlacionados; auditoría reconstruible; proyecciones respetan permisos; compensaciones conservan historia).

Nuevos:
- UAT-PAY-011: cobrar en efectivo con caja cerrada no deja cobro ni movimiento.
- UAT-PAY-012: un pago de MP aprobado aparece una sola vez aunque MP avise tres veces.
- UAT-PAY-013: volver de MP sin aviso no marca el pedido pago.
- UAT-PAY-014: un pedido pagado que el negocio rechaza se reembolsa sin intervención.
- UAT-PAY-015: la suma por medio de PAY-V01 coincide con Reportes y con la caja (efectivo).
- UAT-PAY-016: un reembolso manual confirmado registra quién, cuándo y la referencia.

## 36. Migración y compatibilidad

1. Retiro del módulo heredado (D-PAY-02): quitar rutas `/pagos/*` y proveedores simulados; las tablas `Payment`, `PaymentIntent`, `Refund`, `PaymentWebhook` se vacían/archivan y se borran en una migración posterior, tras verificar en producción (solo lectura) que no tienen filas vivas. Rollback: la migración de borrado se hace al final y con backup.
2. Extracción de `PaymentRecorder` (D-PAY-04): sin cambio de contrato HTTP; `SalesService.createPayment` queda como fachada.
3. Índice único `(businessId, referencia)` (D-PAY-03): antes, consulta de duplicados existentes.
4. Reembolso unificado (D-PAY-05): primero vista unificada (sin migración), después tabla nueva con copia de las dos actuales y doble lectura.
5. Cuenta corriente (D-PAY-08): usa tablas existentes; requiere su propio SSD.
6. Toda migración nueva = archivo nuevo de migración (no `db push`), RLS en tablas nuevas, aplicada por el flujo normal de deploy.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R-PAY-01 | Cobro MP duplicado sin índice único | Baja | Alto | Serializable hoy; índice (D-PAY-03) |
| R-PAY-02 | Token MP vence sin renovarse y el negocio deja de cobrar | Media | Alto | alerta de renovación (§32) |
| R-PAY-03 | Reembolsos manuales olvidados | Alta | Medio | PAY-V06 |
| R-PAY-04 | Contracargo confundido con reembolso | Media | Medio | D-PAY-10 |
| R-PAY-05 | Código heredado reactivado por error (webhooks simulados) | Baja | Alto | D-PAY-02 |
| R-PAY-06 | Diferencias con MP no detectadas | Media | Medio | D-PAY-06 |
| R-PAY-07 | Transferencias falsas aceptadas | Media | Medio | D-PAY-07 |

### 37.2 Decisiones pendientes (tres opciones y una recomendada)

| ID | Pregunta | Opciones | Impacto | Recomendada |
|---|---|---|---|---|
| D-PAY-01 | ¿Se renombra el archivo a `SSD-PAY-001`? | A) Renombrar ya · B) Al aprobar el documento · C) No renombrar | Documental | **B**, como D-SAL-01 |
| D-PAY-02 | ¿Qué hacemos con el módulo heredado `/pagos` (`Payment`, `PaymentIntent`, `Refund`, `PaymentWebhook`, proveedores simulados)? | A) Retirarlo (rutas ya, tablas después de verificar) · B) Dejarlo apagado como base para Stripe · C) Migrarlo y hacerlo el modelo canónico | Código, schema, seguridad | **A**: no lo usa nadie y sus webhooks son un riesgo; Stripe se hace sobre `Pago` cuando llegue |
| D-PAY-03 | ¿Cuál es el modelo canónico del cobro? | A) `Pago` evolucionado (índice por referencia, medio como catálogo, moneda) · B) Tabla nueva `Payment` limpia y migrar · C) Ambos en paralelo | Schema | **A**: todo el negocio ya usa `Pago` (R8-PAY-002 A1) |
| D-PAY-04 | ¿Dónde vive el comando «registrar cobro»? | A) Extraer `PaymentRecorder` a Payments y que Ventas lo invoque · B) Dejarlo en Ventas · C) Servicio de cobros separado con su propia transacción | Arquitectura | **A**, en la misma transacción del llamador (no rompe D-SAL-04) |
| D-PAY-05 | ¿Unificamos los reembolsos? | A) Vista unificada primero, tabla única después · B) Tabla única ya · C) Dejar las dos | Schema, panel | **A** |
| D-PAY-06 | ¿Conciliación con Mercado Pago? | A) Reporte diario de solo lectura con la API de MP · B) Conciliación completa con estados y permiso `PAYMENTS_RECONCILE` · C) Postergar hasta tener volumen | Integración, permiso nuevo | **C y después A**: cuando haya cobros online reales en producción |
| D-PAY-07 | ¿Transferencia y QR necesitan referencia? | A) Opcional (hoy) · B) Obligatoria en el panel · C) Verificación con el banco o MP | Mostrador | **B**: costo cero y deja rastro |
| D-PAY-08 | ¿Cobro de cuenta corriente? | A) En Payments ahora (aplicación a deudas) · B) En el SSD de Cuenta corriente, con Payments dando el comando · C) Más adelante | Clientes, Caja (D-CASH-09), Ventas (D-SAL-05 A) | **B** |
| D-PAY-09 | ¿Comisión o suscripción de Wapsell sobre los cobros online? | A) Comisión por cobro con `marketplace_fee` de MP · B) Suscripción mensual aparte · C) Postergar | Negocio, legal, fiscal | **PENDIENTE del Owner** (ya expresó interés en ambas); recomendación técnica: **C** hasta definir el modelo comercial |
| D-PAY-10 | ¿Cómo tratamos un contracargo? | A) Igual que hoy (REEMBOLSADO_TOTAL) · B) Estado propio + aviso al Owner · C) Solo aviso | Estados, alertas | **B** |
| D-PAY-11 | ¿Pantalla de cobros (PAY-V01/V02)? | A) Sí, solo lectura · B) Dentro de Ventas · C) No por ahora | Panel | **A** |
| D-PAY-12 | ¿Eventos para PI? | A) Backfill desde tablas y después outbox · B) Solo outbox · C) Ambos en paralelo | Arquitectura | **A**, como D-SAL-11 |
| D-PAY-13 | ¿Reembolso parcial y reembolso pedido desde el panel? | A) Solo registrar los manuales (confirmación) · B) Pedir reembolsos MP desde el panel, parciales incluidos · C) Nada | Integración, permisos | **A**, después B |
| D-PAY-14 | ¿Qué datos del proveedor guardamos? | A) Solo ids y estados · B) Payload completo · C) Payload sin datos personales | Privacidad | **A** |
| D-PAY-15 | ¿Cómo se modela el cobro con tarjeta en mostrador? | A) Dos medios, débito y crédito · B) Un medio «tarjeta» · C) Un medio «tarjeta» con subtipo | Medios, Caja, reportes | **A**: el cierre y los reportes los separan sin campo nuevo |
| D-PAY-16 | ¿Cómo se registra? | A) A mano con número de cupón obligatorio · B) A mano sin cupón · C) Integración con posnet (Point, Clover) | Mostrador, integraciones | **A**; la integración con posnet es una decisión aparte |
| D-PAY-17 | ¿Cuotas y recargo? | A) No por ahora · B) Guardar cuotas sin recargo · C) Cuotas con recargo sobre el precio | Precios, facturación | **A**: el recargo toca el cálculo de precio y la factura |
| D-PAY-18 | ¿Comisión del procesador? | A) `comision` en 0 hasta la conciliación · B) Porcentaje fijo configurable · C) Carga manual por cobro | Payments, Contabilidad | **A**, ligado a D-PAY-06 |
| D-PAY-19 | ¿Qué pasa en Caja? | A) Sin `MovimientoCaja`, sin exigir caja, suma en «Cobros no efectivo» · B) Movimiento en caja como el efectivo · C) Exigir caja abierta sin movimiento | Caja | **A**: la tarjeta no es plata del cajón (ADR-010, INV-CASH-003) |
| D-PAY-20 | ¿Cómo se reintegra al anular o devolver? | A) En el posnet, confirmado a mano en la bandeja de reembolsos · B) En efectivo desde la caja · C) A elección del vendedor | Ventas, Devoluciones, Caja | **A**, como transferencia; nunca en efectivo |

### 37.3 Decisiones tomadas (Owner, 2026-12-17)

El Owner aprobó todas las opciones recomendadas. Ninguna está implementada: cada una se entrega por etapas, en PRs separados.

| ID | Decisión aprobada | Consecuencia |
|---|---|---|
| D-PAY-01 | B — renombrar a `SSD-PAY-001` al aprobar el documento | El archivo conserva su nombre mientras sea DRAFT |
| D-PAY-02 | A — retirar el módulo heredado `/pagos` | Primero rutas y proveedores simulados; tablas `Payment*`/`Refund`/`PaymentWebhook` en una migración posterior, tras verificar (solo lectura) que no tienen filas vivas |
| D-PAY-03 | A — `Pago` es el modelo canónico, evolucionado | Índice único `(businessId, referencia)` previa consulta de duplicados; medio como catálogo; moneda explícita |
| D-PAY-04 | A — `PaymentRecorder` en Payments | Ventas, Devoluciones y Cuenta corriente lo invocan en su transacción; Caja recibe un comando |
| D-PAY-05 | A — vista unificada de reembolsos, tabla única después | PAY-V06 sobre `Reembolso` + `ReembolsoPedido`; luego `ReembolsoPago` |
| D-PAY-06 | C y después A — conciliación postergada | Cuando haya cobros online reales: reporte diario de solo lectura; `PAYMENTS_RECONCILE` sigue sin alta |
| D-PAY-07 | B — referencia obligatoria para transferencia y QR en el panel | BR-PAY-026 pasa a regla de panel (y validación de API a definir en la etapa) |
| D-PAY-08 | B — cobro de cuenta corriente en el SSD de Clientes | Payments ofrece el comando; PAY-V08 se especifica allí |
| D-PAY-09 | C — comisión/suscripción postergada | Queda abierta la definición comercial del Owner |
| D-PAY-10 | B — contracargo con estado propio y aviso al Owner | Requiere migración del enum `EstadoPago` |
| D-PAY-11 | A — pantalla de cobros de solo lectura | PAY-V01 y PAY-V02 + `GET /cobros`, `GET /cobros/:id` |
| D-PAY-12 | A — backfill desde tablas, outbox después | `payments-event-log.ts` como en Caja/Ventas |
| D-PAY-13 | A, después B — confirmar reembolsos manuales | `POST /cobros/reembolsos/:id/confirmar`; reembolsos MP desde el panel en una etapa posterior |
| D-PAY-14 | A — guardar solo ids y estados del proveedor | Sin payload personal; `NotificacionProveedor` sin cuerpo |

Orden de implementación sugerido: D-PAY-07 → D-PAY-11 → D-PAY-13 (+ vista de D-PAY-05) → D-PAY-12 → D-PAY-02 → D-PAY-03 → D-PAY-04 → D-PAY-10 → D-PAY-14.

### 37.4 Decisiones de tarjeta en mostrador (Owner, 2026-12-17)

El Owner aprobó las 6 opciones recomendadas para cobrar con tarjeta en el mostrador. Ninguna está implementada. El checkout online no cambia: sigue cobrando tarjetas por Mercado Pago (BR-PAY-017).

**AS-IS verificado en código** (`origin/main` `b100a04`): los medios válidos del mostrador son `efectivo`, `transferencia` y `QR` (`create-sale.dto.ts`, `quote-sale.dto.ts`, `create-sale-payment.dto.ts`, `exchange-devolucion.dto.ts`); solo efectivo exige caja abierta; al anular, los cobros no efectivo pasan a reembolsos manuales; `Pago.comision` existe y no se usa; `NON_CASH_METHODS` de Caja es `['transferencia','QR']`; el panel exige referencia de 3 o más caracteres para los cobros no efectivo; los descuentos por medio de pago cubren solo efectivo y transferencia; no hay integración con posnet.

| ID | Decisión aprobada | Consecuencia |
|---|---|---|
| D-PAY-15 | A — débito y crédito son dos medios | `tarjeta_debito` y `tarjeta_credito` se suman a los `@IsIn` de venta, cotización, cobro, listado, reembolso y cambio; Caja y reportes los muestran por separado (BR-PAY-028) |
| D-PAY-16 | A — registro manual con número de cupón obligatorio | El cupón va en `Pago.referencia`; el panel lo pide como la referencia de transferencia/QR (BR-PAY-029). La integración con posnet queda para otra decisión |
| D-PAY-17 | A — sin cuotas ni recargo por ahora | Sin campos nuevos; tarjeta no entra en los descuentos por medio de pago (BR-PAY-030) |
| D-PAY-18 | A — `comision` en 0 hasta la conciliación | Se revisa junto con D-PAY-06 (BR-PAY-031) |
| D-PAY-19 | A — sin `MovimientoCaja` y sin exigir caja | `NON_CASH_METHODS` suma los dos medios; «Ventas del turno» ya los cuenta (BR-PAY-032, D-CASH-28) |
| D-PAY-20 | A — reintegro en el posnet, confirmado a mano | Mismo camino que transferencia: en una devolución, reembolso manual pendiente y confirmación en la bandeja; en una anulación, reintegro manual listado en la respuesta, sin bandeja (código en `b100a04`). Un cobro con tarjeta no se devuelve en efectivo (BR-PAY-033) |

Migraciones: ninguna. `Pago.medio` es texto y `comision` ya existe.

Orden de implementación sugerido: D-PAY-15 + D-PAY-16 + D-PAY-19 en un PR (API, panel y Caja) → D-PAY-20 (anulación y devoluciones) → reportes por medio.


### 37.5 Pago por transferencia en la tienda online (Owner, 2026-12-30)

El Owner pidió una forma de cobrar en la tienda online sin comisión de pasarela. Eligió el pago por transferencia a la cuenta del negocio, confirmado a mano por el negocio. Ninguna decisión está implementada.

**AS-IS verificado en código** (`origin/main` `9809fe0`): el cliente cierra el carrito y se crea un `CheckoutPedido` con precios congelados que vence a los 30 minutos (`CHECKOUT_MINUTES`, `store.service.ts`). Solo un pago aprobado de Mercado Pago lo convierte en pedido (`closeCheckout`, llamado desde `mercadopago-checkout.service.ts`), en RECIBIDO con 3 minutos para aceptarlo (`ACCEPT_MINUTES`); si no se acepta, se cancela y se reembolsa por Mercado Pago (`OrderDeadlineService`, `ReembolsoPedido`). Una tienda sin Mercado Pago conectado no recibe pedidos: el botón de pagar queda desactivado (`_customer.tienda_.$slug.tsx`) y el carrito informa `noCobra` (`buyer-cart.service.ts`). La reserva de stock se calcula desde los pedidos en `RESERVING_STATES` (`inventory/reservations.ts`), no desde los checkouts. `Pago.medio` ya admite `transferencia` (`Pago_medio_catalogo`). No hay datos bancarios del negocio en el modelo.

**Sobre el QR.** Un QR de pago interoperable (Transferencias 3.0 del BCRA) lo emiten participantes del sistema: entidades financieras o proveedores de servicios de pago inscriptos. Wapsell no lo es, así que el QR de esta sección contiene solo el alias, para copiarlo. Quién puede emitir un QR de comercio se confirma con el reglamento vigente del BCRA antes de prometer otra cosa.

| ID | Decisión aprobada | Consecuencia |
|---|---|---|
| D-PAY-21 | Los datos de la cuenta van en la configuración del negocio | `Empresa.configuracion.transferencia` = `{ activo, alias, cbu, titular }`; se cargan en el panel con `PAYMENTS_CONFIGURE` (BR-PAY-034). Sin migración |
| D-PAY-22 | Transferencia es un medio de la tienda online junto a Mercado Pago | La tienda cobra online si tiene Mercado Pago listo o transferencia activa (BR-PAY-035) |
| D-PAY-23 | Comprobante opcional | El cliente puede subir la foto, poner el n.º de operación, o solo avisar (BR-PAY-037) |
| D-PAY-24 | 30 minutos para confirmar | Cuentan desde el aviso «Ya transferí»; vencidos, el checkout se cierra sin pedido y se avisa al cliente (BR-PAY-037, BR-PAY-039) |
| D-PAY-25 | El stock se reserva mientras espera | Los checkouts que esperan confirmación suman a la reserva (BR-PAY-038) |
| D-PAY-26 | QR con el alias | Además de Copiar; no es un QR de pago (BR-PAY-036) |
| D-PAY-27 | Confirmado, el pedido entra aceptado; la devolución es manual | Sin los 3 minutos de OR-B4-055, porque el negocio ya lo revisó; un pedido por transferencia cancelado se reintegra a mano (BR-PAY-039, BR-PAY-040) |
| D-PAY-28 | El negocio se entera por la campana y por el celular | Un «Ya transferí» suena en Pedidos en vivo y llega al celular de quien puede confirmar pedidos; el mismo aviso al celular sale para cada pedido pagado nuevo con Mercado Pago (BR-PAY-041) |

D-PAY-21, D-PAY-22 y D-PAY-27 son parte del diseño que el Owner aceptó al pedir esta especificación. D-PAY-23 a D-PAY-26 son sus respuestas a las preguntas del mismo día. D-PAY-28 es la respuesta del Owner del 2026-12-30 («Campana y celular», «Sí, también» para los pedidos de Mercado Pago).

**Modelo propuesto.**
- `EstadoCheckout` suma `ESPERA_TRANSFERENCIA`. El checkout guarda `medioPago` (`MERCADOPAGO` o `transferencia`), `referenciaTransferencia`, el comprobante opcional y `confirmarAntes`.
- La reserva de stock lee además las líneas de los checkouts en `ESPERA_TRANSFERENCIA` con `confirmarAntes` futuro.
- El barrido que hoy vence los checkouts sin pagar cierra también los que pasaron `confirmarAntes`.
- El nombre exacto de los campos y dónde se guarda el comprobante se fijan en el PR 2, sobre el código de ese momento.

**Riesgos.**
- Un cliente puede avisar «Ya transferí» sin haber transferido: la confirmación del negocio es la que vale, y el aviso solo reserva el stock 30 minutos.
- Un negocio que no mira su cuenta deja vencer pedidos pagados. Wapsell avisa al negocio cuando llega un aviso de transferencia, y al cliente cuando vence, para que reclame por el chat.
- La plata la recibe el negocio directamente; Wapsell no la ve ni la concilia.

**Orden de implementación.**
1. Datos de la cuenta en el panel (D-PAY-21).
2. La tienda: elegir el medio, la pantalla de transferencia con QR, «Ya transferí», el comprobante y la reserva (D-PAY-22, 23, 25, 26).
3. El panel: avisos, «Me llegó» y «No me llegó», el vencimiento y el pago registrado (D-PAY-24, 27).

## 38. Matriz de trazabilidad

| Regla | Proceso | Entidad | Endpoint | Vista | Prueba / UAT |
|---|---|---|---|---|---|
| BR-PAY-004 | PR-PAY-01/04 | `Pago` | `POST /ventas/:id/pagos`, webhook | PAY-V03 | SV7-H idempotencia, UAT-PAY-004/012 |
| BR-PAY-009 | PR-PAY-01 | `Pago` | `POST /ventas/:id/pagos` | PAY-V03 | SV7-H-18d, UAT-PAY-005 |
| BR-PAY-012 | PR-PAY-01 | `Pago`, `MovimientoCaja` | idem | PAY-V03 | SV7-H-18c, UAT-PAY-011 |
| BR-PAY-013 | PR-PAY-01 | `Pago` | idem | PAY-V03 | P20-4 |
| BR-PAY-014/015 | PR-PAY-02 | `Empresa.configuracion` | `/cobros/mercadopago/*` | PAY-V04 | specs de cuenta MP |
| BR-PAY-016 | PR-PAY-03 | `Pedido`, `CheckoutPedido` | tienda pagar | PAY-V05 | specs de checkout |
| BR-PAY-017/018 | PR-PAY-04 | `Pago` | webhook | — | specs de webhook, UAT-PAY-012/013 |
| BR-PAY-019 | PR-PAY-05 | `ReembolsoPedido` | job | PAY-V06 | specs de reembolsos, UAT-PAY-014 |
| BR-PAY-020 | PR-PAY-05 | `Reembolso` | devoluciones | PAY-V06 | P3-2, UAT-PAY-016 |
| BR-PAY-021 | PR-SAL anulación | `Pago` | `POST /ventas/:id/anular` | PAY-V02 | SV7-H-18e |
| BR-PAY-022 | PR-PAY-08 | `AplicacionPago` | PENDIENTE | PAY-V08 | — |
| BR-PAY-024 | PR-PAY-01 | `Venta`, `Pago` | `POST /ventas` | PAY-V03 | SV7-H-18f |
| BR-PAY-028/029 | PR-PAY-01 | `Pago` | `POST /ventas`, `POST /ventas/:id/pagos` | PAY-V03 | PENDIENTE (PR de tarjeta) |
| BR-PAY-032 | PR-PAY-01 | `Pago` | idem, `GET /caja/turnos/:id` | PAY-V03, Caja | PENDIENTE (PR de tarjeta) |
| BR-PAY-033 | PR-SAL anulación, PR-PAY-05 | `Pago`, `Reembolso` | `POST /ventas/:id/anular`, devoluciones | PAY-V06 | PENDIENTE (PR de tarjeta) |
| BR-PAY-034 | PR transferencia 1 | `Empresa.configuracion` | configuración de cobros | panel de cobros | PENDIENTE |
| BR-PAY-035..038 | PR transferencia 2 | `CheckoutPedido` | tienda pagar | vista de pago de la tienda | PENDIENTE |
| BR-PAY-039/040 | PR transferencia 3 | `CheckoutPedido`, `Pedido`, `Pago`, `Reembolso` | confirmar transferencia | pedidos del panel | PENDIENTE |

## 39. Diagramas de secuencia

### 39.1 Cobro en efectivo (AS-IS)

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant UI as Panel POS
  participant API as SalesService
  participant DB as PostgreSQL
  V->>UI: Cobrar en efectivo (recibido)
  UI->>API: POST /ventas/:id/pagos {efectivo, monto, montoRecibido, idempotencyKey}
  API->>DB: venta del negocio, no anulada, saldo
  alt regla incumplida
    API-->>UI: 409 CAJA_CERRADA / 400 PAGO_EXCEDE_SALDO
  else ok
    API->>DB: BEGIN; SELECT Caja FOR UPDATE
    API->>DB: INSERT Pago APROBADO
    API->>DB: INSERT MovimientoCaja Venta (monto)
    API->>DB: INSERT AuditLog PAGO; COMMIT
    API-->>UI: 201 {pago, saldo, vuelto}
    UI-->>V: Vuelto y ticket
  end
```

### 39.2 Pago online con Mercado Pago (AS-IS)

```mermaid
sequenceDiagram
  actor C as Cliente
  participant S as Tienda
  participant API as MercadoPagoCheckoutService
  participant MP as Mercado Pago
  participant DB as PostgreSQL
  C->>S: Pagar pedido
  S->>API: checkoutUrl(pedido)
  API->>DB: pedido CONFIRMADO+, pagado hasta ahora
  API->>MP: crear preferencia (token del negocio, external_reference)
  MP-->>API: init_point
  API-->>C: redirect a MP
  C->>MP: paga
  MP->>API: POST /cobros/mercadopago/webhook (x-signature)
  API->>API: validar firma
  API->>MP: GET pago (token del negocio)
  API->>API: collector_id y referencia del negocio
  API->>DB: Serializable: upsert Pago por referencia
  API-->>MP: 200
  API->>C: aviso en el chat del pedido
```

### 39.3 Reembolso automático de pedido no tomado (AS-IS)

```mermaid
sequenceDiagram
  participant O as Orders
  participant R as OrderRefundsService
  participant MP as Mercado Pago
  participant DB as PostgreSQL
  O->>DB: pedido rechazado o cancelado con pago aprobado
  O->>DB: INSERT ReembolsoPedido PENDIENTE
  loop cada 20 s
    R->>DB: tomar vencidos con arriendo 120 s
    R->>MP: POST refund (token del negocio)
    alt ok
      R->>DB: REALIZADO, referenciaMp
    else error
      R->>DB: intentos+1, proximoIntento según backoff, o FALLIDO
    end
  end
```

### 39.4 Cobro con `PaymentRecorder` (TO-BE)

```mermaid
sequenceDiagram
  participant SAL as SalesService
  participant PR as PaymentRecorder
  participant CASH as Cash command
  participant OUT as ProcessOutbox
  SAL->>PR: registerPayment(tx, obligación, pago)
  PR->>PR: reglas BR-PAY-008..013
  PR->>CASH: recordCashMovement(tx) si efectivo
  PR->>OUT: append PaymentsPaymentRegistered
  PR-->>SAL: pago, saldo
```

## 40. BPMN 2.0 y diagramas complementarios

Archivos (modelos conceptuales, no ejecutables, con DI para abrir en un visor BPMN):
- `SSD-PAY-001-bpmn/SSD-PAY-001-AS-IS-cobro-online.bpmn` — PR-PAY-03/04 tal como funciona hoy.
- `SSD-PAY-001-bpmn/SSD-PAY-001-TO-BE-cobro.bpmn` — cobro unificado (manual y proveedor) con reembolso y conciliación PENDIENTE.

Flujo funcional principal (v0.1, conservado y precisado):

```mermaid
flowchart TD
  A([Inicio]) --> B{Origen}
  B -->|Mostrador| C[Registrar cobro manual]
  B -->|Online| D[Crear checkout]
  D --> E[Aviso firmado del proveedor]
  C --> F{Validaciones e invariantes}
  E --> F
  F -->|Válido| G[Confirmar cobro]
  F -->|Inválido| H[Rechazar y auditar]
  G --> I[Publicar evento]
  I --> J([Fin])
  H --> J
```
