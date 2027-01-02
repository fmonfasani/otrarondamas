# Matriz de procesos por módulo — Wapsell (v0.1)

**Estado:** DRAFT. Archivo **generado** por `scripts/process-matrix/build-matrix.mjs`: no se edita a mano.
Para cambiarlo se corrige el SPEC/SSD del módulo (§13, §14, §17) o `scripts/process-matrix/config.json`, y se vuelve a generar.
Este documento no aprueba nada: refleja lo que dicen los SPEC y dónde está el código.

## 1. Cómo se lee

- **Proceso**: fila del catálogo §13 del SPEC/SSD del módulo. Los módulos o documentos sin catálogo (M13, M36, M38, M41, M42, M43, M44 y la cuenta corriente de M33, SSD-CTA-001) se cargan a mano en `config.json`, citando su fuente; M41 y M42 salen del código porque no tienen SPEC. Un módulo puede sumar varios documentos (M10 suma SSD-INV-QR-001 y SSD-PINV-001; M11 suma SSD-CAT-FOTO-001).
- **Caso**: fila de §14. Cada caso se abre en **variantes**: `.V0` es el escenario principal (camino feliz) y `.V1…Vn` son los alternativos y las excepciones del mismo caso, en el orden del SPEC.
- **Tipo de variante**: `principal`, `alternativa`, `error`, `permiso`, `aislamiento`, `idempotencia`, `concurrencia`. Se infiere del texto: es una ayuda para elegir tests, no una clasificación aprobada.
- **Errores y validaciones**: filas de §17 con código HTTP o de error, `VAL-` o tablas de validación y respuesta (y el párrafo de excepciones de §14 de Ventas, como `EXC14-SAL-NN`). Son variantes de error que el SPEC no ata a un caso: un test las etiqueta con el caso más cercano y las nombra en el título.
- **Test**: archivo `*.spec.ts` que tiene la etiqueta de esa variante en el título (ver §4).
- **Estado** de procesos y casos: el que pone el SPEC (`EXISTENTE`, `PROPUESTO`, `PENDIENTE`…). Los SPEC lo verificaron contra el código cuando se escribieron; esta matriz no lo vuelve a verificar fila por fila. Las diferencias encontradas al escribir los tests están en §5.

## 2. Resumen

**44 módulos · 316 procesos · 339 casos · 731 variantes de caso · 299 errores y validaciones de §17 · 37 variantes con test etiquetado.**

| # | Módulo | Prioridad | Nivel SSD | Implementación (backlog) | Código API | Tests unitarios en esas carpetas | Procesos | Casos | Variantes | §17 | Variantes con test |
|---|---|---|---|---|---|---|---|---|---|---|---|
| M01 | [Pedidos](#m01) | P0 | 🟩 | IN_PROGRESS | `orders`, `pedidos-wapsell`, `store` | 15 | 8 | 13 | 33 | 17 | 13 |
| M02 | [Identidad y acceso](#m02) | P0 | 🟩 | IN_PROGRESS | `auth`, `authorization`, `authorizations`, `membership`, `invitations`, `users` | 28 | 11 | 11 | 32 | 21 | 0 |
| M03 | [Arquitectura y contrato de eventos](#m03) | P0 | 🟩 | IN_PROGRESS | `network-profiles` | 3 | 3 | 4 | 11 | 0 | 0 |
| M04 | [Identidad única](#m04) | P0 | ↪ | IN_PROGRESS | `auth` | 14 | 8 | 12 | 12 | 0 | 0 |
| M05 | [N1 Perfiles de la Red](#m05) | P0 | 🟩 | IN_PROGRESS | `network-profiles`, `profile-photo` | 4 | 7 | 9 | 18 | 12 | 0 |
| M06 | [N3 Colaboraciones](#m06) | P0 | 🟩 | IN_PROGRESS | — (sin código) | — | 5 | 8 | 20 | 8 | 0 |
| M07 | [Caja](#m07) | P1 | 🟩 | IN_PROGRESS | `cash-register` | 9 | 12 | 14 | 36 | 27 | 11 |
| M08 | [Ventas](#m08) | P1 | 🟩 | IN_PROGRESS | `sales`, `devoluciones` | 4 | 8 | 13 | 13 | 25 | 0 |
| M09 | [Pagos](#m09) | P1 | 🟩 | IN_PROGRESS | `payments` | 6 | 8 | 11 | 31 | 15 | 0 |
| M10 | [Inventario](#m10) | P1 | 🟩 | IN_PROGRESS | `inventory` | 4 | 38 | 31 | 47 | 36 | 0 |
| M11 | [Catálogo](#m11) | P1 | 🟩 | IN_PROGRESS | `catalog` | 21 | 21 | 19 | 43 | 33 | 0 |
| M12 | [N4 Atribución](#m12) | P1 | 🟩 | IN_PROGRESS | — (sin código) | — | 4 | 9 | 9 | 0 | 0 |
| M13 | [Captura en pedidos y ventas](#m13) | P1 | ↪ | IN_PROGRESS | — (sin código) | — | 1 | 1 | 5 | 0 | 0 |
| M14 | [N2 Creadores](#m14) | P1 | 🟩 | IN_PROGRESS | `network-profiles` | 3 | 8 | 10 | 30 | 21 | 0 |
| M15 | [N9 Comisiones de vendedores (ERP)](#m15) | P1 | 🟩 | NOT_STARTED | — (sin código) | — | 3 | 6 | 11 | 0 | 0 |
| M16 | [N8 Trabajo](#m16) | P1 | 🟩 | NOT_STARTED | — (sin código) | — | 2 | 6 | 11 | 0 | 0 |
| M17 | [Compras y proveedores](#m17) | P2 | 🟩 | IN_PROGRESS | `purchases` | 13 | 9 | 15 | 47 | 20 | 0 |
| M18 | [Mensajería](#m18) | P2 | 🟩 | IMPLEMENTED | `messaging` | 14 | 15 | 10 | 19 | 14 | 0 |
| M19 | [Clientes](#m19) | P2 | 🟩 | IN_PROGRESS | `customers` | 2 | 8 | 6 | 12 | 6 | 0 |
| M20 | [Carrito y checkout](#m20) | P2 | 🟩 | IMPLEMENTED | `cart` | 0 | 11 | 10 | 23 | 11 | 0 |
| M21 | [Entregas](#m21) | P2 | 🟩 | IN_PROGRESS | `orders` | 8 | 8 | 7 | 20 | 13 | 0 |
| M22 | [Process Intelligence](#m22) | P2 | 🟩 | IN_PROGRESS | `process-intelligence` | 6 | 9 | 4 | 8 | 0 | 0 |
| M23 | [Organización (equipo y legajo)](#m23) | P2 | 🟩 | IN_PROGRESS | `dossier`, `membership` | 7 | 9 | 6 | 12 | 8 | 0 |
| M24 | [N5 Liquidaciones de la Red](#m24) | P2 | 🟩 | NOT_STARTED | — (sin código) | — | 2 | 5 | 10 | 0 | 0 |
| M25 | [N6 Social](#m25) | P2 | 🟩 | NOT_STARTED | — (sin código) | — | 2 | 6 | 12 | 0 | 0 |
| M26 | [Descubrimiento en Explorer](#m26) | P2 | 🟩 | NOT_STARTED | `explorer` | 5 | 2 | 4 | 8 | 0 | 0 |
| M27 | [Reportes](#m27) | P3 | 🟩 | IMPLEMENTED | `reports`, `analytics`, `audit`, `auditoria` | 8 | 9 | 5 | 11 | 0 | 0 |
| M28 | [Facturación y fiscal](#m28) | P3 | 🟩 | IN_PROGRESS | `arca` | 6 | 10 | 5 | 11 | 0 | 0 |
| M29 | [Plataforma (admin)](#m29) | P3 | 🟩 | IMPLEMENTED | `platform-admin` | 17 | 8 | 5 | 9 | 0 | 0 |
| M30 | [Negocios (tenancy)](#m30) | P3 | 🟩 | IMPLEMENTED | `negocio`, `business-context` | 9 | 10 | 5 | 11 | 0 | 0 |
| M31 | [Integraciones](#m31) | P3 | 🟩 | IN_PROGRESS | `payments`, `arca` | 12 | 8 | 4 | 10 | 0 | 0 |
| M32 | [Workflow / BPM](#m32) | P3 | 🟩 | NOT_STARTED | — (sin código) | — | 3 | 6 | 6 | 0 | 0 |
| M33 | [Contabilidad](#m33) | P3 | 🟩 | IN_PROGRESS | `customers`, `cuenta-corriente` | 2 | 9 | 8 | 31 | 0 | 0 |
| M34 | [N7 Reputación](#m34) | P3 | 🟩 | IN_PROGRESS | `orders` | 8 | 2 | 5 | 9 | 0 | 0 |
| M35 | [N10 Impulsa](#m35) | P3 | 🟩 | NOT_STARTED | — (sin código) | — | 2 | 6 | 9 | 0 | 0 |
| M36 | [Event logs de la Red](#m36) | P3 | ↪ | NOT_STARTED | `process-intelligence` | 6 | 1 | 1 | 3 | 0 | 0 |
| M37 | [Cupones de creador y premios](#m37) | P3 | 🟩 | NOT_STARTED | — (sin código) | — | 2 | 4 | 8 | 0 | 0 |
| M38 | [Smart Inventory Vision (conteo por CCTV y visión clásica)](#m38) | P2 | 🟨 | NOT_STARTED | — (sin código) | — | 2 | 2 | 6 | 0 | 0 |
| M39 | [Alta rápida de productos (foto, sugerencia, código y QR)](#m39) | P1 | 🟩 | NOT_STARTED | `catalog` | 21 | 6 | 10 | 10 | 6 | 0 |
| M40 | [Carga desde documentos del proveedor (foto de la factura → compra, control y stock)](#m40) | P1 | 🟩 | IN_PROGRESS | `purchases` | 13 | 6 | 10 | 10 | 6 | 0 |
| M41 | [Explorar (marketplace AS-IS)](#m41) | P3 | ⬜ | IMPLEMENTED | `explorer` | 5 | 4 | 4 | 11 | 0 | 0 |
| M42 | [Ofertas y Fidelización](#m42) | P3 | ⬜ | IMPLEMENTED | `offers`, `loyalty` | 3 | 4 | 3 | 16 | 0 | 13 |
| M43 | [Correo de Plataforma (buzones, envíos masivos y automatizaciones)](#m43) | P2 | 🟧 | IMPLEMENTED | `platform-mail`, `mass-mail` | 12 | 5 | 3 | 11 | 0 | 0 |
| M44 | [Buscador único (búsqueda, filtros y piezas iguales en todas las pantallas)](#m44) | P1 | 🟧 | IN_PROGRESS | `catalog`, `search` | 21 | 3 | 3 | 16 | 0 | 0 |

## 3. Variantes transversales

Valen para todo proceso que las admita, aunque el SPEC no las repita en cada caso. Se etiquetan con el ID del caso: `[UC-CASH-01.X04]`.

| ID | Tipo | Variante |
|---|---|---|
| X01 | permiso | Sin sesión → 401 |
| X02 | permiso | Sin el permiso canónico o el rol que pide el endpoint → 403 |
| X03 | permiso | Persona con legajo pendiente o bloqueado (D-ORG-08) → 403 |
| X04 | aislamiento | Recurso de otro negocio → 404, nunca sus datos |
| X05 | idempotencia | Reintento con la misma clave → el mismo resultado, sin duplicar |
| X06 | concurrencia | Dos operaciones a la vez sobre lo mismo → una gana, la otra recibe 400/409 y relee |

## 4. Cómo un test se ata a una variante

El título del `describe` o del `it` lleva la etiqueta entre corchetes: `it('[UC-CASH-01.V1] ya hay una apertura → 409', …)`. Un test puede llevar varias. `build-matrix.mjs` las encuentra en el código y `collect-results.mjs` lee el resultado de cada corrida. Detalle y convención de datos de prueba: `apps/api/test/procesos/README.md`.

## 5. Diferencias entre SPEC y código encontradas al escribir los tests

Se lee el código como fuente del AS-IS (CLAUDE.md). Ninguna se corrige en este PR: quedan para el SPEC o para una decisión.

- **UC-CASH-01 / VAL-CASH-01**: el SPEC dice «monto inicial > 0»; el código acepta $0 (`OpenCashRegisterDto`: `@Min(0)`, D-CASH-06). Gana el código y la decisión D-CASH-06; el SPEC §14 y §17 quedaron viejos.
- **VAL-CASH-05**: el SPEC la marca `PROPUESTO`; el código ya la aplica (`cash-register.service.ts`, `REASON_REQUIRED_TYPES`: Gasto, Egreso y Retiro piden al menos 3 caracteres).
- **UC-CASH-08**: el SPEC lista dos rechazos del cierre (sin arqueo, diferencia sin autorizar); el código tiene un tercero: la diferencia del último arqueo fue rechazada → 400 «hay que volver a contar antes de cerrar». Y un arqueo sin relevo sobre el umbral cierra sin autorización (D-CASH-22).
- **UC-CASH-05**: el SPEC dice «entrante de otro negocio → 404»; el código responde 404 «Usuario entrante no encontrado» porque el cliente con alcance de negocio no lo encuentra. Coincide, pero además exige el PIN del entrante (D-CASH-05), que §14 no menciona.
- **CASH-P12**: el catálogo §13 de SPEC-CASH-001 sigue diciendo `PENDIENTE` (D-CASH-09), pero su §5 ya lo da por EXISTENTE desde OR-B4-081, y el código lo hace (`cuenta-corriente.service.ts` registra `DeudaCobro` en la caja). El SPEC se contradice: §13 quedó viejo.
- **M42 Ofertas**: no tiene SPEC (D-OFL-07 A). Sus procesos salen del código (`offers.controller.ts`); la regla de crear vive en el controlador, no en un servicio.
- **M39 Alta rápida**: el backlog dice `NOT_STARTED`, pero existe `apps/api/test/integration/p60-alta-rapida-sugerencia-codigo.integration-spec.ts` (el propio backlog lo marca «a verificar»). No se revisó qué parte cubre.

## 6. Detalle por módulo

### M01

**Pedidos** · Ambos · P0 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-ORD-001_Orders_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-ORD-01 | Comprar y pagar | Abrir checkout · Pagar · Cerrar checkout · Numerar · Avisar | Cliente, Mercado Pago, sistema |  | `ORD-ciclo-pedido.bpmn` |
| P-ORD-02 | Responder el pedido | Aceptar · Rechazar · Pedir cambio · Vencer | Equipo, sistema |  | `ORD-ciclo-pedido.bpmn` |
| P-ORD-03 | Preparar y despachar | Preparar · Listo · Asignar (FUL) | Equipo |  | `ORD-ciclo-pedido.bpmn` |
| P-ORD-04 | Entregar | Salida de stock · Venta | Equipo o repartidor |  | `ORD-ciclo-pedido.bpmn` |
| P-ORD-05 | Cancelar | Liberar reserva · Devolver stock · Reembolsar | Equipo o cliente |  | `ORD-cancelar-reembolsar.bpmn` |
| P-ORD-06 | Aceptar un cambio | Volver a RECIBIDO | Cliente |  | `ORD-ciclo-pedido.bpmn` |
| P-ORD-07 | Pausar | — | Equipo |  | — |
| P-ORD-08 | Seguir y valorar | — | Cliente |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-ORD-01.V0 | Comprar online |  | principal | El cliente paga y el pedido entra RECIBIDO con número | — |
| UC-ORD-01.V1 |  |  | alternativa | Tienda pausada o sin pagos online → no abre el checkout | — |
| UC-ORD-01.V2 |  |  | error | producto sin precio o no disponible → 400 | — |
| UC-ORD-01.V3 |  |  | alternativa | pago después de los 30 minutos → igual se crea (el cliente pagó) | — |
| UC-ORD-01.V4 |  |  | idempotencia | webhook repetido → el mismo pedido (`created: false`) | — |
| UC-ORD-02.V0 | Aceptar |  | principal | El equipo acepta con 20 minutos de preparación y se reserva el stock | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-02.V1 |  |  | error | Sin stock libre → 400 «Stock insuficiente…» | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-02.V2 |  |  | error | otro usuario lo movió antes → 400 «ya fue gestionado…» | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-02.V3 |  |  | error | minutos de preparación en otro paso → 400 | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-02.X* | | | transversal | X04, X06 | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-03.V0 | Rechazar |  | principal | El equipo rechaza con motivo y se encola el reembolso | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-03.V1 |  |  | error | Ya no está en RECIBIDO → 409 | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-04.V0 | Pedir un cambio |  | principal | El equipo explica qué falta; el cliente tiene 24 horas | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-04.V1 |  |  | error | Ya aceptado → 409 «Solo se puede pedir un cambio o rechazar…» | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-04.X* | | | transversal | X06 | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-05.V0 | Vencer |  | principal | Pasaron 3 minutos sin respuesta → RECHAZADO y reembolso | — |
| UC-ORD-05.V1 |  |  | alternativa | Cambio sin respuesta en 24 h → CANCELADO y reembolso | — |
| UC-ORD-06.V0 | Preparar y entregar en el local |  | principal | CONFIRMADO → LISTO → ENTREGADO; sale el stock y nace la venta | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-06.V1 |  |  | error | Paso inválido → 400 con el estado actual | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-07.V0 | Envío |  | principal | LISTO → ASIGNADO (FUL) → EN_CAMINO → ENTREGADO por el repartidor | — |
| UC-ORD-07.V1 |  |  | error | El equipo intenta EN_CAMINO en un envío → 400 «asignale un repartidor…» | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-08.V0 | Entrega fallida |  | principal | EN_CAMINO → ENTREGA_FALLIDA; el stock vuelve reservado | — |
| UC-ORD-08.V1 |  |  | alternativa | Se reasigna, se retira o se cancela | — |
| UC-ORD-09.V0 | Cancelar (negocio) |  | principal | Libera la reserva, devuelve lo que salió, encola el reembolso | — |
| UC-ORD-09.V1 |  |  | error | Mercadería en camino o entregada → 409 | — |
| UC-ORD-09.V2 |  |  | idempotencia | cancelar dos veces → 200 sin mover stock | — |
| UC-ORD-10.V0 | Cancelar (cliente) |  | principal | Antes de la aceptación | — |
| UC-ORD-10.V1 |  |  | error | Después → 409 | — |
| UC-ORD-11.V0 | Aceptar el cambio |  | principal | Vuelve a RECIBIDO con 3 minutos nuevos | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-11.V1 |  |  | error | Ya no espera respuesta → 409 | `apps\api\src\orders\orders.procesos.spec.ts` |
| UC-ORD-12.V0 | Pausar |  | principal | 30 minutos sin pedidos nuevos | — |
| UC-ORD-12.V1 |  |  | alternativa | 0 minutos la levanta | — |
| UC-ORD-13.V0 | Valorar |  | principal | Pedido ENTREGADO → una valoración | — |
| UC-ORD-13.V1 |  |  | error | No entregado → 409 | — |
| UC-ORD-13.V2 |  |  | error | segunda vez → 409 | — |

<details><summary>Errores y validaciones de §17 (17)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-ORD-01 | error | 404 | Pedido de otro negocio o inexistente | «Pedido no encontrado» |  |
| ERR-ORD-02 | error | 400 | Paso fuera de `NEXT_STATES` | «El pedido está en estado X, no se puede pasar a Y desde ahí.» |  |
| ERR-ORD-03 | error | 400 | Paso del repartidor dado por el equipo en un envío | «Este pedido es un envío: asignale un repartidor…» |  |
| ERR-ORD-04 | error | 400 | Carrera: otro usuario lo movió | «El pedido ya fue gestionado por otro usuario.» |  |
| ERR-ORD-05 | error | 400 | Carrera serializable (pedido o stock) | «…o su stock cambió al mismo tiempo. Actualizá y probá de nuevo.» |  |
| ERR-ORD-06 | error | 400 | Minutos de preparación fuera de la aceptación | «El tiempo de preparación se elige al aceptar el pedido.» |  |
| ERR-ORD-07 | error | 400 | Stock libre insuficiente al aceptar | «Stock insuficiente para «X»: disponible N, pedido M.» |  |
| ERR-ORD-08 | error | 409 | Pedir cambio o rechazar fuera de RECIBIDO | «Solo se puede pedir un cambio o rechazar un pedido antes de aceptarlo.» |  |
| ERR-ORD-09 | error | 409 | Carrera en pedir cambio o rechazar | «El pedido cambió de estado recién…» |  |
| ERR-ORD-10 | error | 409 | Cancelar con la mercadería afuera | «…no puede ser cancelado: su mercadería ya salió del local…» |  |
| ERR-ORD-11 | error | 409 | Cancelación concurrente | «El pedido cambió de estado mientras se cancelaba.» |  |
| ERR-ORD-12 | error | 409 | El cliente cancela después de la aceptación | Mensaje según el estado |  |
| ERR-ORD-13 | error | 403 | Cuenta de otra tienda | «Tu cuenta es de otra tienda» |  |
| ERR-ORD-14 | error | 409 | Tienda pausada o sin pedidos online | «El negocio no está tomando pedidos ahora. Probá de nuevo después de las HH:MM.» |  |
| ERR-ORD-15 | error | 400 | Producto no disponible o sin precio al abrir el checkout | «Producto X no disponible» |  |
| ERR-ORD-16 | error | 409 | Valorar antes de recibir o dos veces | «Podés calificar el pedido cuando te llegue.» · «Ya calificaste este pedido.» |  |
| ERR-ORD-17 | error | 410 | Pedido viejo sin cuenta ni pago | «Para pedir, entrá con tu cuenta y pagá el pedido con Mercado Pago.» |  |

</details>

### M02

**Identidad y acceso** · Ambos · P0 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-IAM-001_Identity_Access_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-IAM-01 | Alta de negocio |  | Persona |  | — |
| P-IAM-02 | Login del personal con MFA |  | Personal |  | `IAM-login-personal.bpmn` |
| P-IAM-03 | Elegir negocio |  | Personal |  | `IAM-login-personal.bpmn` |
| P-IAM-04 | Recuperar contraseña |  | Personal, comprador |  | — |
| P-IAM-05 | MFA |  | Personal |  | `IAM-login-personal.bpmn` |
| P-IAM-06 | Invitar y activar |  | OWNER/ADMIN, invitado |  | `IAM-equipo.bpmn` |
| P-IAM-07 | Gestionar el equipo |  | OWNER/ADMIN |  | `IAM-equipo.bpmn` |
| P-IAM-08 | Cuenta del comprador |  | Comprador |  | — |
| P-IAM-09 | Unir cuentas |  | Comprador o personal |  | — (IAM-002 §4) |
| P-IAM-10 | Cuenta por tienda |  | Cliente |  | — |
| P-IAM-11 | Autorizar |  | Sistema |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-IAM-01.V0 | Iniciar sesión (personal) |  | principal | Credenciales válidas → JWT | — |
| UC-IAM-01.V1 |  |  | alternativa | MFA requerido → ticket de 10 min | — |
| UC-IAM-01.V2 |  |  | alternativa | dispositivo recordado → entra | — |
| UC-IAM-01.V3 |  |  | permiso | contraseña inválida → 401 sin límite (D-IAM-01) | — |
| UC-IAM-02.V0 | Activar MFA |  | principal | Escanea el QR y confirma | — |
| UC-IAM-02.V1 |  |  | alternativa | 5 códigos malos → 15 min de bloqueo | — |
| UC-IAM-03.V0 | Recuperar contraseña |  | principal | Llega el link, cambia | — |
| UC-IAM-03.V1 |  |  | error | Link vencido o usado → error | — |
| UC-IAM-03.V2 |  |  | alternativa | email inexistente → misma respuesta | — |
| UC-IAM-04.V0 | Invitar |  | principal | Llega el link de 7 días | — |
| UC-IAM-04.V1 |  |  | error | Ya invitado → 400 | — |
| UC-IAM-04.V2 |  |  | error | email con cuenta → 400 o reutiliza el `User` de solo persona | — |
| UC-IAM-04.V3 |  |  | permiso | rol no asignable → 403 | — |
| UC-IAM-05.V0 | Activar invitación |  | principal | Pone contraseña y entra | — |
| UC-IAM-05.V1 |  |  | error | Usada, vencida o anulada → 400 | — |
| UC-IAM-06.V0 | Cambiar rol |  | principal | OWNER cambia a VENDEDOR | — |
| UC-IAM-06.V1 |  |  | error | Propio → 409 | — |
| UC-IAM-06.V2 |  |  | permiso | Owner → 403 | — |
| UC-IAM-06.V3 |  |  | permiso | quitar ADMIN sin ser Owner → 403 | — |
| UC-IAM-06.V4 |  |  | error | mismo rol → 409 | — |
| UC-IAM-07.V0 | Dar de baja con traspaso |  | principal | Pendientes a otra persona | — |
| UC-IAM-07.V1 |  |  | error | A sí mismo → 409 | — |
| UC-IAM-07.V2 |  |  | permiso | al Owner → 403 | — |
| UC-IAM-07.V3 |  |  | error | traspaso a alguien sin acceso → 400 | — |
| UC-IAM-08.V0 | Suspender y reactivar |  | principal | El acceso se corta y vuelve | — |
| UC-IAM-09.V0 | Registrarse como comprador |  | principal | Verifica el email | — |
| UC-IAM-09.V1 |  |  | alternativa | Email existente → misma respuesta (no revela) | — |
| UC-IAM-10.V0 | Unir cuentas |  | principal | Prueba con contraseña, link o Google | — |
| UC-IAM-10.V1 |  |  | alternativa | 5 intentos cada 15 min | — |
| UC-IAM-10.V2 |  |  | error | link vencido | — |
| UC-IAM-11.V0 | Borrar la cuenta del comprador |  | principal | Anonimiza | — |
| UC-IAM-11.V1 |  |  | alternativa | Pedidos abiertos → no se permite | — |

<details><summary>Errores y validaciones de §17 (21)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-IAM-01 | error | 401 | Credenciales del personal inválidas | «Credenciales inválidas» |  |
| ERR-IAM-02 | error | 401 | `Usuario` inactivo | «Usuario no encontrado o inactivo» |  |
| ERR-IAM-03 | error | 401 | Negocio sin acceso | «No tienes acceso a esta empresa» |  |
| ERR-IAM-04 | error | 423 o 401 | MFA bloqueado (5 errores) | Según `mfa.service.ts` (A verificar el código exacto) |  |
| ERR-IAM-05 | error | 403 | Sin USERS_MANAGE | «Requiere el permiso USERS_MANAGE para gestionar el equipo» |  |
| ERR-IAM-06 | error | 403 | Habilitar asignación sin ser Owner | «Solo el Owner habilita a un Administrador para asignar roles» |  |
| ERR-IAM-07 | error | 404 | Persona fuera del equipo | «Esa persona no es parte del equipo» |  |
| ERR-IAM-08 | error | 400 | Rol no asignable | «Ese rol no se puede asignar desde el equipo» |  |
| ERR-IAM-09 | error | 409 | Cambiar el propio rol | «No podés cambiar tu propio rol» |  |
| ERR-IAM-10 | error | 403 | Cambiar el rol del Owner | «El rol del Owner no se cambia desde el equipo» |  |
| ERR-IAM-11 | error | 403 | Quitar ADMIN sin ser Owner | «Solo el Owner quita el rol de Administrador» |  |
| ERR-IAM-12 | error | 409 | Mismo rol | «Esa persona ya tiene ese rol» |  |
| ERR-IAM-13 | error | 400 | Traspaso a sí mismo o sin acceso | «Elegí a otra persona para el traspaso» · «El traspaso va a alguien con acceso activo» |  |
| ERR-IAM-14 | error | 409 / 403 | Baja propia, del Owner o de un ADMIN sin ser Owner; ya dada de baja | Mensajes de `team-management.service.ts` |  |
| ERR-IAM-15 | error | 409 | Carrera al editar | «La persona cambió mientras la editabas; recargá» |  |
| ERR-IAM-16 | error | 400 | Invitación duplicada | «Ya hay una invitación pendiente para …» |  |
| ERR-IAM-17 | error | 400 | Email con cuenta | «Ya existe una cuenta con el email …» |  |
| ERR-IAM-18 | error | 400 | Invitación usada, vencida o cambiada | «Esa invitación ya fue usada…» · «…ya no está vigente» · «La invitación cambió; recargá la página» |  |
| ERR-IAM-19 | error | 400 | Activar sin contraseña | «La contraseña es obligatoria para activar la cuenta» |  |
| ERR-IAM-20 | error | 429 | Límites de la cuenta por tienda | Del `RateLimit` |  |
| ERR-IAM-21 | error | 409 | Red con comprador sin unir | `IDENTIDAD_SIN_UNIR` (IAM-002) |  |

</details>

### M03

**Arquitectura y contrato de eventos** · Transversal · P0 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-RED-000_Arquitectura_Red_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-RED-01 | Persona publica su perfil y activa una capacidad |  |  | AS-IS | `RED-capacidad-y-publicacion.bpmn` |
| P-RED-02 | Evento del ERP llega a la Red por el outbox |  |  | TO-BE | `RED-evento-erp-a-red.bpmn` |
| P-RED-03 | Alta de un módulo nuevo de la Red |  |  | TO-BE (gobierno) | — (lista de control, §34) |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-RED-01.V0 | Publicar perfil |  | principal | La persona completa el perfil, confirma el consentimiento y lo publica | — |
| CU-RED-01.V1 |  |  | alternativa | Sin consentimiento: `CONSENTIMIENTO_REQUERIDO` | — |
| CU-RED-01.V2 |  |  | alternativa | sin perfil activo: `PERFIL_INCOMPLETO` | — |
| CU-RED-01.V3 |  |  | alternativa | alias tomado | — |
| CU-RED-02.V0 | Activar CREADOR |  | principal | La persona activa la capacidad y arma su vidriera | — |
| CU-RED-02.V1 |  |  | error | Menor de 18 o sin fecha de nacimiento: `EDAD_INSUFICIENTE` (D-RED-08) | — |
| CU-RED-02.V2 |  |  | alternativa | capacidad suspendida: `CAPACIDAD_SUSPENDIDA` | — |
| CU-RED-03.V0 | Venta que llega a la Red |  | principal | Una venta cerrada genera `SaleCompleted` y Atribución lo procesa | — |
| CU-RED-03.V1 |  |  | alternativa | Worker caído: el evento espera | — |
| CU-RED-03.V2 |  |  | alternativa | la venta ya respondió | — |
| CU-RED-04.V0 | Ocultar perfil |  | principal | La persona lo oculta y su URL responde 404 | — |

### M04

**Identidad única** · Ambos · P0 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-IAM-002_Identidad_Unica_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-IAM2-01 | Registro y verificación | Formulario → Email probado o abandono |  | EXISTENTE |  |
| P-IAM2-02 | Login comprador | Credenciales → Sesión o rechazo |  | EXISTENTE |  |
| P-IAM2-03 | Login externo | Callback OAuth → Cuenta identificada/prueba pendiente |  | EXISTENTE |  |
| P-IAM2-04 | Garantizar persona global | Email probado → User vinculado/no elegible/error |  | EXISTENTE |  |
| P-IAM2-05 | Unión desde comprador | Solicitud desde perfil → Unido o fallo |  | EXISTENTE |  |
| P-IAM2-06 | Unión desde trabajo | Solicitud laboral → Unido o fallo |  | EXISTENTE; UI por IAM-003 |  |
| P-IAM2-07 | Baja/anonimización | Solicitud → Anonimizado o rechazo |  | EXISTENTE |  |
| P-IAM2-08 | Reconciliación | Hallazgo de no vinculado → Resultado auditado |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-IAM2-01.V0 | Registrar comprador |  | principal | Comprador creado; verificación enviada | — |
| UC-IAM2-02.V0 | Verificar email |  | principal | Token consumido una vez; sesión comprador | — |
| UC-IAM2-03.V0 | Login |  | principal | Sesión solo si cuenta activa/verificada y credenciales correctas | — |
| UC-IAM2-04.V0 | Crear persona global |  | principal | User creado y Comprador unido si no hay User previo | — |
| UC-IAM2-05.V0 | Email coincide con User laboral |  | principal | Sin unión automática; requiere prueba | — |
| UC-IAM2-06.V0 | Unión con contraseña laboral |  | principal | Vínculo único tras bcrypt válido | — |
| UC-IAM2-07.V0 | Unión por email |  | principal | Link 30 min, un uso, misma cuenta | — |
| UC-IAM2-08.V0 | Cuenta laboral dada de baja |  | principal | No usar contraseña laboral anterior | — |
| UC-IAM2-09.V0 | Cuenta Google-only |  | principal | Confirmación por email | — |
| UC-IAM2-10.V0 | Eliminar cuenta |  | principal | Rechazo con pedidos abiertos; anonimización en caso permitido | — |
| UC-IAM2-11.V0 | Solicitudes concurrentes |  | principal | Una asociación, resultado controlado | — |
| UC-IAM2-12.V0 | Token comprador en panel |  | principal | Rechazo | — |

### M05

**N1 Perfiles de la Red** · App Cliente · P0 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-PRF-001_Perfiles_Red_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| PR-PRF-01 | Crear perfil | Verificar identidad unida · Elegir alias · Guardar PRIVADO |  | PROPUESTO |  |
| PR-PRF-02 | Editar perfil | Cambiar alias (límite y reserva) · Nombre, bio, zona, fecha de nacimiento |  | PROPUESTO |  |
| PR-PRF-03 | Publicar y ocultar | Consentimiento · Registrar `publicadoAt` |  | PROPUESTO |  |
| PR-PRF-04 | Gestionar capacidades | Activar (18+) · Pausar · Reanudar |  | PROPUESTO |  |
| PR-PRF-05 | Ver perfil público | Resolver alias · Filtrar campos públicos · 404 indistinguible |  | PROPUESTO |  |
| PR-PRF-06 | Moderar | Buscar · Suspender con motivo · Reactivar |  | PROPUESTO |  |
| PR-PRF-07 | Anonimizar al borrar la cuenta | Dentro del borrado de IAM-002 (D-PRF-09 A) |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-PRF-01.V0 | Crear mi perfil |  | principal | Elige `@juana.cocina`, nombre «Juana», bio; queda privado | — |
| UC-PRF-01.V1 |  |  | alternativa | Alias en uso → sugerencias | — |
| UC-PRF-01.V2 |  |  | alternativa | sin unir → tarjeta de IAM-002 | — |
| UC-PRF-02.V0 | Publicar mi perfil |  | principal | Marca el consentimiento y publica; recibe el link | — |
| UC-PRF-02.V1 |  |  | alternativa | Falta alias o nombre → `PERFIL_INCOMPLETO` | — |
| UC-PRF-03.V0 | Ocultar mi perfil |  | principal | Toca Ocultar; el link da 404 | — |
| UC-PRF-04.V0 | Cambiar mi alias |  | principal | Cambia a `@juanacocina`; el anterior queda reservado 90 días | — |
| UC-PRF-04.V1 |  |  | alternativa | Menos de 30 días desde el último cambio → `ALIAS_CAMBIO_RECIENTE` | — |
| UC-PRF-05.V0 | Activar «Hago contenido» |  | principal | Con fecha de nacimiento cargada y 18+, queda ACTIVA | — |
| UC-PRF-05.V1 |  |  | error | Menor → `EDAD_INSUFICIENTE` | — |
| UC-PRF-05.V2 |  |  | alternativa | suspendida → `CAPACIDAD_SUSPENDIDA` | — |
| UC-PRF-06.V0 | Pausar una capacidad |  | principal | Se oculta en búsquedas; los datos de CRE y JOB quedan | — |
| UC-PRF-07.V0 | Ver un perfil |  | principal | Abre `/@juana.cocina` y ve los campos públicos | — |
| UC-PRF-07.V1 |  |  | error | Privado, suspendido o inexistente → mismo 404 | — |
| UC-PRF-08.V0 | Suspender un perfil |  | principal | Busca el alias y suspende con motivo; la persona ve el motivo | — |
| UC-PRF-08.V1 |  |  | alternativa | Reactivar → vuelve a PRIVADO | — |
| UC-PRF-09.V0 | Borrar la cuenta |  | principal | El perfil y sus capacidades se borran y el alias queda reservado sin dueño | — |
| UC-PRF-09.V1 |  |  | alternativa | D-PRF-09 A | — |

<details><summary>Errores y validaciones de §17 (12)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-PRF-01 | error | 409 | Comprador sin `userId` |  | Tarjeta de IAM-002 con «Unir mi cuenta» (`_customer.cuenta_.unir.tsx`, EXISTENTE) |
| ERR-PRF-02 | error | 400 | Falla BR-PRF-002 |  | Mensaje junto al campo con la regla que falló |
| ERR-PRF-03 | error | 409 | Alias tomado o reservado por otra persona |  | Sugerir variantes (`@alias1`, `@alias.ok`) |
| ERR-PRF-04 | error | 429 | Menos de 30 días desde `aliasCambiadoAt` |  | Muestra la fecha desde la que puede cambiarlo |
| ERR-PRF-05 | error | 400 | `consentimiento` distinto de `true` |  | El modal no deja enviar sin el checkbox |
| ERR-PRF-06 | error | 409 | Publicar sin alias o sin nombre visible |  | Lleva a PRF-V02 con el campo marcado |
| ERR-PRF-07 | error | 409 | Activar capacidad sin perfil o sin fecha de nacimiento (BR-PRF-011) |  | Lleva a PRF-V02 |
| ERR-PRF-08 | error | 403 | Menor de 18 (BR-PRF-004) |  | «Tenés que ser mayor de 18» |
| ERR-PRF-09 | error | 409 | La plataforma la suspendió |  | Muestra el motivo |
| ERR-PRF-10 | error | 409 | Publicar o editar un perfil suspendido |  | Muestra el motivo |
| ERR-PRF-11 | error | 429 | Límite de uso (§33) |  | «Probá de nuevo en un momento» |
| ERR-PRF-12 | error | 404 | Perfil público no visible |  | «Este perfil no existe o no es público» |

</details>

### M06

**N3 Colaboraciones** · Ambos · P0 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-COL-001_Colaboraciones_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| PR-COL-01 | Gestionar campaña | Crear, editar, abrir, cerrar, cancelar | Comercio |  |  |
| PR-COL-02 | Negociar acuerdo | Proponer, contraproponer, aceptar, rechazar, retirar | Comercio / Creador |  |  |
| PR-COL-03 | Ejecutar acuerdo | Enviar entregable, aprobar, pedir cambios, vencer, extender plazo | Creador / Comercio / Sistema |  |  |
| PR-COL-04 | Cerrar acuerdo | Cumplido, incumplido, cancelado | Sistema / Comercio / Creador |  |  |
| PR-COL-05 | Medir | Métricas por campaña y por acuerdo | Comercio / Creador |  |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-COL-01.V0 | Crear campaña |  | principal | El Dueño carga nombre, objetivo y fechas; queda BORRADOR | — |
| UC-COL-01.V1 |  |  | error | Fechas inválidas → error | — |
| UC-COL-02.V0 | Proponer acuerdo |  | principal | Desde la campaña o desde la vitrina, elige un creador y carga entregables y honorario | — |
| UC-COL-02.V1 |  |  | alternativa | Creador sin capacidad activa → no aparece | — |
| UC-COL-02.V2 |  |  | error | ya tiene acuerdo vivo en la campaña → 409 | — |
| UC-COL-03.V0 | Responder propuesta |  | principal | El creador ve la propuesta en la App y acepta | — |
| UC-COL-03.V1 |  |  | error | Rechaza con motivo opcional | — |
| UC-COL-03.V2 |  |  | alternativa | contrapropone (D-COL-01) | — |
| UC-COL-04.V0 | Enviar entregable |  | principal | El creador pega el link de la publicación | — |
| UC-COL-04.V1 |  |  | error | Link inválido → error | — |
| UC-COL-04.V2 |  |  | alternativa | fuera de plazo → se acepta y queda marcado como tarde | — |
| UC-COL-05.V0 | Revisar entregable |  | principal | El comercio aprueba | — |
| UC-COL-05.V1 |  |  | alternativa | Pide cambios con comentario | — |
| UC-COL-05.V2 |  |  | alternativa | vence la revisión (D-COL-07) | — |
| UC-COL-06.V0 | Ver métricas |  | principal | Ventas, monto y conversiones de la ventana | — |
| UC-COL-06.V1 |  |  | alternativa | Sin código → «Sin medición» | — |
| UC-COL-07.V0 | Cancelar acuerdo |  | principal | Cualquiera de las partes, con motivo | — |
| UC-COL-07.V1 |  |  | alternativa | El comercio no puede cancelar un acuerdo CUMPLIDO | — |
| UC-COL-08.V0 | Cerrar campaña |  | principal | Al terminar la ventana, automática o manual | — |
| UC-COL-08.V1 |  |  | alternativa | Con acuerdos vivos → se piden cerrar antes (BR-COL-012) | — |

<details><summary>Errores y validaciones de §17 (8)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-COL-01 | error | 400 | `nombre` 3–80, `objetivo` 0–500 | «El nombre tiene entre 3 y 80 caracteres» |  |
| ERR-COL-02 | error | 400 | `desde <= hasta`, ventana ≤ 180 días (D-COL-10) | «La campaña dura como máximo 180 días» |  |
| ERR-COL-03 | error | 409 | Creador sin capacidad o suspendido | «Esa persona no está disponible para campañas» |  |
| ERR-COL-04 | error | 409 | Acuerdo vivo duplicado o superposición (BR-002/003) | «Ya hay un acuerdo con ese creador en esas fechas» |  |
| ERR-COL-05 | error | 409 | `expectedVersion` distinto | «La propuesta cambió. Revisala de nuevo» |  |
| ERR-COL-06 | error | 409 | Transición no permitida | «Este acuerdo ya no admite esa acción» |  |
| ERR-COL-07 | error | **404** | Acuerdo ajeno (creador) o de otro negocio | — |  |
| ERR-COL-08 | error | 400 | URL de evidencia inválida | «Pegá el link de tu publicación (https)» |  |

</details>

### M07

**Caja** · Panel · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-CASH-001_Cash_Management_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| CASH-P01 | Apertura de sesión | El cajero empieza el turno → Sesión abierta | Cajero | `EXISTENTE` |  |
| CASH-P02 | Movimiento manual | Gasto, retiro o ingreso → Movimiento en la sesión | Cajero / Encargado | `EXISTENTE` |  |
| CASH-P03 | Cobro en efectivo | Cobro de una venta → Movimiento `Venta` | Sistema (Sales) | `EXISTENTE` |  |
| CASH-P04 | Devolución en efectivo | Reembolso o resto de un cambio → Movimiento `Devolucion` | Sistema (Returns) | `EXISTENTE` |  |
| CASH-P05 | Arqueo y cambio de turno | Fin de turno o antes de cerrar → Arqueo con diferencia | Saliente + entrante | `EXISTENTE` |  |
| CASH-P06 | Autorización de diferencia | Diferencia sobre umbral → Arqueo autorizado o rechazado | Autorizador | `EXISTENTE` en API (sin rechazo); `PROPUESTO` UI y rechazo |  |
| CASH-P07 | Cierre de sesión | Fin del día → Sesión cerrada | Cajero | `EXISTENTE` |  |
| CASH-P08 | Reversión de movimiento | Error de carga → Movimiento compensatorio | Autorizado | `PENDIENTE` D-CASH-08 |  |
| CASH-P09 | Consulta e historial | Revisión → — | Owner / Admin | `PROPUESTO` |  |
| CASH-P10 | Configuración de caja | Alta o ajuste → Umbral y fondo fijo | Owner | `PENDIENTE` D-CASH-02 |  |
| CASH-P11 | Transferencia entre cajas | Mover efectivo → Dos movimientos enlazados | Encargado | `PENDIENTE` D-CASH-01 |  |
| CASH-P12 | Cobro de cuenta corriente en efectivo | Cliente paga su deuda → Movimiento `DeudaCobro` | Sistema (AR) | `PENDIENTE` D-CASH-09 |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-CASH-01.V0 | Abrir la caja | CASH-P01 | principal | Monto inicial > 0 → sesión abierta | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-01.V1 |  |  | error | Ya abierta → 409 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-01.V2 |  |  | error | caja no configurada → 404 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-01.V3 |  |  | permiso | sin permiso → 403 | — |
| UC-CASH-01 | | | fuera del SPEC | Reglas del caso que §14 no lista (ver el título de cada test) | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-02.V0 | Registrar gasto, egreso o ingreso | CASH-P02 | principal | Tipo, monto, descripción → movimiento | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-02.V1 |  |  | error | Sin sesión → 400 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-02.V2 |  |  | error | en arqueo → 400 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-02.V3 |  |  | error | monto ≤ 0 → 400 | — |
| UC-CASH-02 | | | fuera del SPEC | Reglas del caso que §14 no lista (ver el título de cada test) | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-02.X* | | | transversal | X05 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-03.V0 | Registrar retiro | CASH-P02 | principal | Igual con `CASH_WITHDRAW` | — |
| UC-CASH-03.V1 |  |  | permiso | Sin permiso → 403 | — |
| UC-CASH-04.V0 | Ver la sesión en curso | CASH-P09 | principal | Estado, KPIs y movimientos | — |
| UC-CASH-04.V1 |  |  | alternativa | Caja cerrada → invitación a abrir | — |
| UC-CASH-05.V0 | Hacer el arqueo | CASH-P05 | principal | Entrante + contado → diferencia | — |
| UC-CASH-05.V1 |  |  | error | Entrante = saliente → 400 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-05.V2 |  |  | aislamiento | entrante de otro negocio → 404 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-05 | | | fuera del SPEC | Reglas del caso que §14 no lista (ver el título de cada test) | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-06.V0 | Autorizar diferencia | CASH-P06 | principal | Credenciales del autorizador → arqueo autorizado | — |
| UC-CASH-06.V1 |  |  | permiso | Credenciales inválidas, auto-autorización o sin permiso → rechazo | — |
| UC-CASH-06.V2 |  |  | error | ya autorizado → 400 | — |
| UC-CASH-07.V0 | Rechazar diferencia y pedir nuevo conteo | CASH-P06 | principal | Motivo → sesión vuelve a OPEN | — |
| UC-CASH-08.V0 | Cerrar la caja | CASH-P07 | principal | Con arqueo válido → cerrada | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-08.V1 |  |  | error | Sin arqueo → 400 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-08.V2 |  |  | error | diferencia sin autorizar → 400 | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-08 | | | fuera del SPEC | Reglas del caso que §14 no lista (ver el título de cada test) | `apps\api\src\cash-register\cash-register.procesos.spec.ts` |
| UC-CASH-09.V0 | Consultar sesiones anteriores | CASH-P09 | principal | Filtro por fecha → lista → detalle | — |
| UC-CASH-09.V1 |  |  | alternativa | Sin resultados → vacío | — |
| UC-CASH-10.V0 | Ver detalle de un movimiento | CASH-P09 | principal | Origen, actor, referencia | — |
| UC-CASH-10.V1 |  |  | aislamiento | Movimiento de otro negocio → 404 | — |
| UC-CASH-11.V0 | Revertir un movimiento manual | CASH-P08 | principal | Motivo → movimiento compensatorio | — |
| UC-CASH-11.V1 |  |  | error | Sesión cerrada → rechazo | — |
| UC-CASH-11.V2 |  |  | error | ya revertido → 409 | — |
| UC-CASH-12.V0 | Confirmar recepción del turno | CASH-P05 | principal | El entrante confirma con su sesión | — |
| UC-CASH-12.V1 |  |  | error | Rechaza el conteo → nuevo arqueo | — |
| UC-CASH-13.V0 | Configurar umbral y fondo fijo | CASH-P10 | principal | Valores válidos → guardado | — |
| UC-CASH-13.V1 |  |  | permiso | Sin permiso → 403 | — |
| UC-CASH-14.V0 | Cobro en efectivo con caja no disponible | CASH-P03 | principal | — | — |
| UC-CASH-14.V1 |  |  | error | Caja cerrada o en arqueo → 409 `CAJA_CERRADA` | — |
| UC-CASH-14.V2 |  |  | alternativa | no se registra el pago | — |

<details><summary>Errores y validaciones de §17 (27)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| VAL-CASH-01 | validación |  | `montoInicial` número > 0, coma decimal aceptada | 400 |  |
| VAL-CASH-02 | validación |  | `tipo` ∈ {Ingreso, Egreso, Gasto, Retiro} | 400 |  |
| VAL-CASH-03 | validación |  | `monto` > 0 | 400 |  |
| VAL-CASH-04 | validación |  | `descripcion` ≤ 200 caracteres | — |  |
| VAL-CASH-05 | validación |  | `descripcion` obligatoria en Gasto, Egreso y Retiro | 400 `CASH_REASON_REQUIRED` |  |
| VAL-CASH-06 | validación |  | `usuarioEntranteId` UUID, del negocio, distinto del saliente | 400 / 404 |  |
| VAL-CASH-07 | validación |  | `efectivoContado` ≥ 0 | 400 |  |
| VAL-CASH-08 | validación |  | Credenciales del autorizador: email válido, contraseña no vacía | 400 / 403 |  |
| VAL-CASH-09 | validación |  | `motivo` obligatorio al autorizar, rechazar o revertir | 400 `CASH_REASON_REQUIRED` |  |
| VAL-CASH-10 | validación |  | Importes con 2 decimales | — |  |
| VAL-CASH-11 | validación |  | Clave de idempotencia de 8 a 100 caracteres, como la de Sales | 400 |  |
| EXC-CASH-01 | error | 404 | El negocio no tiene caja | «La empresa no tiene una caja configurada…» | Revisar alta del negocio; no se reintenta |
| EXC-CASH-02 | error | 409 | Ya hay una sesión abierta | «Ya hay una apertura de caja vigente…» | Refrescar estado |
| EXC-CASH-03 | error | 400 | No hay sesión abierta | «No hay una apertura de caja vigente…» | Abrir la caja |
| EXC-CASH-04 | error | 400 (Cash) / 409 (Sales) | Caja en arqueo | «La caja no está abierta…» / `CAJA_CERRADA` | Cerrar o rechazar la diferencia |
| EXC-CASH-05 | error | 400 | Entrante igual al saliente | «El usuario entrante debe ser distinto…» | Elegir otra persona |
| EXC-CASH-06 | error | 404 | Entrante inexistente o de otro negocio | «Usuario entrante no encontrado» | — |
| EXC-CASH-07 | error | 400 | Cierre sin arqueo | «No se puede cerrar la caja sin un arqueo previo…» | Hacer arqueo |
| EXC-CASH-08 | error | 400 | Cierre con diferencia sin autorizar | «El último arqueo tiene una diferencia que supera el umbral…» | Autorizar (V06) |
| EXC-CASH-09 | error | 400 | Arqueo ya autorizado | «Este arqueo ya tiene una autorización registrada.» | — |
| EXC-CASH-10 | error | 401 / 403 | Autorizador inválido, sin permiso o él mismo | Mensajes de `AuthorizationsService` | Otra persona |
| EXC-CASH-11 | error | 409 | Nuevo arqueo con uno pendiente de autorización | — | `PROPUESTO` |
| EXC-CASH-12 | error | 409 | Reversión de movimiento automático, ya revertido o de sesión cerrada | — | `PROPUESTO` |
| EXC-CASH-13 | error | 409 | Clave de idempotencia reutilizada con otro contenido | — | `EXISTENTE` en el movimiento manual con el mensaje «Ese movimiento ya se registró con otros datos. Recargá la página y cargalo de nuevo.» (el módulo devuelve mensajes, no códigos); `PROPUESTO` el código |
| EXC-CASH-14 | error | 503 | Contención del bloqueo (espera larga) | — (hoy espera sin límite) | Reintentar con la misma clave; `PROPUESTO` `lock_timeout` |
| EXC-CASH-15 | error | — | Falla al publicar evento | — | El outbox reintenta; la operación ya confirmada no se deshace |
| EXC-CASH-16 | error | 403 | Sin permiso o legajo pendiente | — | — |

</details>

### M08

**Ventas** · Panel · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-SAL-001_Sales_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| PR-SAL-01 | Venta de mostrador | Buscar producto · Cotizar · Confirmar · Cobrar · Imprimir |  | EXISTENTE (cobro separado) / PROPUESTO (atómico) |  |
| PR-SAL-02 | Reconocer venta desde pedido | Copiar líneas · Reasignar pagos · Numerar |  | EXISTENTE |  |
| PR-SAL-03 | Cobrar saldo | Validar medio · Registrar pago · Movimiento de caja |  | EXISTENTE |  |
| PR-SAL-04 | Consultar ventas | Listar · Filtrar · Ver detalle · Comprobante |  | EXISTENTE |  |
| PR-SAL-05 | Anular venta | Validar · Reingresar stock · Reembolsar · Auditar |  | PROPUESTO |  |
| PR-SAL-06 | Reflejar devolución | Estado derivado · Evento |  | PROPUESTO |  |
| PR-SAL-07 | Vender a cuenta corriente | Límite · Deuda |  | PENDIENTE |  |
| PR-SAL-08 | Emitir comprobante fiscal | Solicitar a Billing · Guardar referencia |  | PENDIENTE (Billing) |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-SAL-01.V0 | Vender en mostrador y cobrar en efectivo | PR-SAL-01 | principal | Con Caja abierta: Venta CONFIRMADA cobrada, stock descontado, movimiento de caja | — |
| UC-SAL-02.V0 | Vender y cobrar por transferencia/QR | PR-SAL-01 | principal | Venta cobrada con referencia | — |
| UC-SAL-03.V0 | Vender con pago mixto | PR-SAL-01 | principal | Con Caja abierta si hay efectivo: Venta cobrada con 2+ pagos | — |
| UC-SAL-04.V0 | Vender a un cliente mayorista | PR-SAL-01 | principal | Con Cliente `esMayorista`: Precio MAYORISTA si gana | — |
| UC-SAL-05.V0 | Vender escaneando un pack | PR-SAL-01 | principal | Con Presentación con GTIN: Línea con presentación y factor | — |
| UC-SAL-06.V0 | Reintentar una venta tras corte de red | PR-SAL-01 | principal | Con Misma clave: Misma venta, sin doble stock | — |
| UC-SAL-07.V0 | Cobrar el saldo de una venta | PR-SAL-03 | principal | Con Saldo > 0: Pago aprobado | — |
| UC-SAL-08.V0 | Consultar el historial filtrado | PR-SAL-04 | principal | Con SALES_VIEW: — | — |
| UC-SAL-09.V0 | Imprimir comprobante no fiscal | PR-SAL-04 | principal | Con Venta existente: — | — |
| UC-SAL-10.V0 | Anular una venta por error de carga | PR-SAL-05 | principal | Con SALES_CANCEL: Venta ANULADA, stock y plata compensados | — |
| UC-SAL-11.V0 | Iniciar una devolución desde la venta | PR-SAL-06 | principal | Con Venta no anulada: Devolución SOLICITADA | — |
| UC-SAL-12.V0 | Pedido entregado se vuelve venta | PR-SAL-02 | principal | Con Pedido ENTREGADO: Venta online cobrada | — |
| UC-SAL-13.V0 | Fiar a un cliente | PR-SAL-07 | principal | Con Cliente con cuenta corriente: Deuda creada | — |

<details><summary>Errores y validaciones de §17 (25)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| EXC14-SAL-01 | error | 422 | producto inactivo (422) |  |  |
| EXC14-SAL-02 | error | 409 | stock insuficiente (409, venta no creada) |  |  |
| EXC14-SAL-03 | error | 409 | caja cerrada con efectivo (409) |  |  |
| EXC14-SAL-04 | error | 400 | pago mayor al saldo (400) |  |  |
| EXC14-SAL-05 | error | 409 | medio distinto al del descuento (409) |  |  |
| EXC14-SAL-06 | error | 409 | clave de idempotencia reusada para otra venta (409) |  |  |
| EXC14-SAL-07 | error | 409 | venta anulada (409) |  |  |
| ERR-SAL-01 | error | 404 | producto de otro negocio o inexistente |  | quitar la línea |
| ERR-SAL-02 | error | 422 | producto dado de baja |  | quitar la línea |
| ERR-SAL-03 | error | 422 | presentación inactiva o de otro producto |  | elegir otra |
| ERR-SAL-04 | error | 403 | `descuentoItem > 0` |  | quitar descuento |
| ERR-SAL-05 | error | 404 | cliente inactivo u otro negocio |  | elegir otro |
| ERR-SAL-06 | error | 409 | sin stock disponible no reservado |  | ajustar cantidades |
| ERR-SAL-07 | error | 409 | efectivo sin caja abierta o en arqueo |  | abrir caja o cambiar medio |
| ERR-SAL-08 | error | 400 | monto > saldo o saldo 0 |  | corregir monto |
| ERR-SAL-09 | error | 400 | efectivo recibido < monto |  | corregir |
| ERR-SAL-10 | error | 409 | medio distinto al del descuento |  | cobrar con ese medio |
| ERR-SAL-11 | error | 409 | clave de pago usada en otra venta |  | nueva clave |
| ERR-SAL-12 | error | 409 | cobrar una venta anulada |  | — |
| ERR-SAL-13 | error | 400 | búsqueda corta |  | — |
| ERR-SAL-14 | error | 409 | anular con devoluciones o ya anulada |  | devolución |
| ERR-SAL-15 | error | 400 | anular sin motivo |  | — |
| ERR-SAL-16 | error | 409 | reembolso efectivo de un turno cerrado |  | revisión manual |
| ERR-SAL-17 | error | 409 | fiado sobre el límite |  | autorización |
| ERR-SAL-18 | error | 409→reintento | colisión de numeración |  | reintento automático |

</details>

### M09

**Pagos** · Ambos · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-PAY-001_Payments_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| PR-PAY-01 | Cobro manual | validar, bloquear caja, registrar, auditar → cobro APROBADO o rechazo |  |  |  |
| PR-PAY-02 | Cuenta de cobro | iniciar OAuth, callback, guardar tokens, renovar, desconectar → conectada / desconectada |  |  |  |
| PR-PAY-03 | Checkout online | validar estado, calcular pendiente, crear preferencia, vencer → preferencia creada / vencida |  |  |  |
| PR-PAY-04 | Notificación | firma, negocio, consulta, validar collector, registrar, avisar → cobro registrado / ignorado |  |  |  |
| PR-PAY-05 | Reembolso | solicitar, ejecutar, reintentar, confirmar manual → REALIZADO / FALLIDO / manual confirmado |  |  |  |
| PR-PAY-06 | Reasignación | mover cobros del pedido a la venta → cobros con `ventaId` |  |  |  |
| PR-PAY-07 | Conciliación | leer liquidación, cruzar, marcar diferencias → conciliado / con diferencias |  |  |  |
| PR-PAY-08 | Cobro de deuda | elegir deudas, aplicar, caja → deudas canceladas |  |  |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-PAY-01.V0 | Cobrar en efectivo |  | principal | elige efectivo, carga lo que entrega, ve el vuelto, cobra | — |
| UC-PAY-01.V1 |  |  | error | caja cerrada → 409 | — |
| UC-PAY-01.V2 |  |  | error | entrega menos → 400 | — |
| UC-PAY-01.V3 |  |  | error | supera saldo → 400 | — |
| UC-PAY-02.V0 | Cobrar por transferencia o QR |  | principal | elige medio, carga referencia, cobra | — |
| UC-PAY-02.V1 |  |  | error | descuento por efectivo → 409 `MEDIO_PAGO_DEL_DESCUENTO` | — |
| UC-PAY-03.V0 | Cobrar el saldo de una venta |  | principal | desde el detalle de la venta | — |
| UC-PAY-03.V1 |  |  | idempotencia | doble clic → misma clave, un solo cobro | — |
| UC-PAY-04.V0 | Conectar Mercado Pago |  | principal | Cobros → Conectar → MP → vuelve conectado | — |
| UC-PAY-04.V1 |  |  | permiso | Admin → 403 | — |
| UC-PAY-04.V2 |  |  | error | cuenta ya usada → 409 | — |
| UC-PAY-04.V3 |  |  | error | `state` vencido → 400 | — |
| UC-PAY-05.V0 | Pagar un pedido online |  | principal | pedido confirmado → «Pagar» → MP → aviso en el chat | — |
| UC-PAY-05.V1 |  |  | error | pedido sin confirmar → 409 | — |
| UC-PAY-05.V2 |  |  | error | ya pago → 409 | — |
| UC-PAY-05.V3 |  |  | error | MP caído → 503 | — |
| UC-PAY-06.V0 | Recibir un pago de MP |  | principal | webhook firmado → cobro registrado | — |
| UC-PAY-06.V1 |  |  | permiso | firma inválida → 401 | — |
| UC-PAY-06.V2 |  |  | alternativa | otra cuenta → ignorado | — |
| UC-PAY-06.V3 |  |  | idempotencia | repetido → actualiza | — |
| UC-PAY-07.V0 | Devolver un pedido no tomado |  | principal | reembolso automático en MP | — |
| UC-PAY-07.V1 |  |  | error | MP falla → reintento | — |
| UC-PAY-07.V2 |  |  | alternativa | agotado → FALLIDO a bandeja | — |
| UC-PAY-08.V0 | Confirmar un reembolso manual |  | principal | bandeja → «Ya lo devolví» con referencia | — |
| UC-PAY-08.V1 |  |  | alternativa | PROPUESTO | — |
| UC-PAY-09.V0 | Ver lo cobrado por medio |  | principal | Cobros → filtro por fecha y medio | — |
| UC-PAY-09.V1 |  |  | alternativa | PROPUESTO | — |
| UC-PAY-10.V0 | Conciliar con MP |  | principal | ver diferencias del día | — |
| UC-PAY-10.V1 |  |  | alternativa | PENDIENTE | — |
| UC-PAY-11.V0 | Cobrar una deuda |  | principal | cliente → cuenta → cobrar → aplicar | — |
| UC-PAY-11.V1 |  |  | alternativa | PENDIENTE | — |

<details><summary>Errores y validaciones de §17 (15)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-PAY-01 | error | 409 | efectivo sin caja abierta (o en arqueo) |  | abrir caja; cobrar por otro medio |
| ERR-PAY-02 | error | 400 | monto > saldo |  | ajustar monto |
| ERR-PAY-03 | error | 400 | entregado < monto |  | corregir |
| ERR-PAY-04 | error | 409 | otro medio que el del descuento |  | cobrar con ese medio |
| ERR-PAY-05 | error | 409 | la clave ya se usó en otra venta |  | recargar |
| ERR-PAY-06 | error | 422 | consumidor final sin cobrar todo |  | cobrar total o elegir cliente |
| ERR-PAY-07 | error | 409 | checkout sin pendiente |  | — |
| ERR-PAY-08 | error | 409 | checkout vencido |  | armar de nuevo |
| ERR-PAY-09 | error | 503 | falta configuración de plataforma |  | configurar app MP |
| ERR-PAY-10 | error | 409 | sin cuenta de cobro |  | Owner conecta |
| ERR-PAY-11 | error | 401 | webhook no firmado |  | MP reintenta; alerta si se repite |
| ERR-PAY-12 | error | 503 | MP caído |  | MP reintenta la notificación |
| ERR-PAY-13 | error | 409 | OAuth |  | usar otra cuenta |
| ERR-PAY-14 | error | 403 | callback sin Owner |  | — |
| ERR-PAY-15 | error | — | dos notificaciones a la vez |  | reintento interno (`retryOnConflict`, 4 intentos) |

</details>

### M10

**Inventario** · Panel · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-INV-001_Inventory_v0.1.md` + `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-INV-QR-001_Identificacion_QR_Inventario_v0.1.md` + `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-PINV-001_Separacion_Productos_Inventario_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-INV-01 | Consultar stock |  | INVENTORY_VIEW |  | — |
| P-INV-02 | Salida automática |  | Sistema |  | `INV-salida-y-reserva.bpmn` |
| P-INV-03 | Reservar y liberar |  | Sistema (ORD) |  | `INV-salida-y-reserva.bpmn` |
| P-INV-04 | Entradas de otros módulos |  | Sistema |  | — |
| P-INV-05 | Ajuste manual |  | INVENTORY_ADJUST |  | `INV-correcciones.bpmn` |
| P-INV-06 | Carga inicial |  | INVENTORY_ADJUST |  | `INV-correcciones.bpmn` |
| P-INV-07 | Conteo físico |  | INVENTORY_ADJUST |  | `INV-correcciones.bpmn` |
| P-INV-08 | Alertas |  | INVENTORY_VIEW |  | — |
| P-INV-09 | Editar el mínimo |  | CATALOG_MANAGE |  | — |
| P-QR-01a | Generar QR |  | Gestor |  |  |
| P-QR-01b | Asociar código externo |  | Gestor |  |  |
| P-QR-01c | Desactivar código / reemplazar QR |  | Gestor |  |  |
| P-QR-01d | Resolver un código |  | Sistema |  |  |
| P-QR-02a | Preparar impresión |  | Gestor |  |  |
| P-QR-02b | Registrar resultado / reintentar |  | Gestor |  |  |
| P-QR-03a | Crear sesión |  | Gestor |  |  |
| P-QR-03b | Leer / cargar cantidad |  | Gestor |  |  |
| P-QR-03c | Corregir conteo |  | Gestor |  |  |
| P-QR-03d | Asociar un código desconocido y contar (v0.3) |  | Gestor |  |  |
| P-QR-04a | Finalizar conteo |  | Gestor |  |  |
| P-QR-04b | Ver diferencias |  | Gestor, Vendedor |  |  |
| P-QR-04c | Aprobar ajustes |  | Gestor |  |  |
| P-QR-04d | Volver a contar / anular |  | Gestor |  |  |
| P-QR-05 | Abrir el QR desde un celular |  | Cliente |  |  |
| P-PINV-01 | Navegar a una pestaña de Productos |  | Todos según rol |  |  |
| P-PINV-02 | Navegar a una pestaña de Inventario |  | Todos según rol |  |  |
| P-PINV-03 | Abrir una URL vieja y llegar a la nueva |  | Cualquier usuario del panel |  |  |
| P-PINV-04 | Consultar la actividad de stock |  | Owner, Admin, Gestor |  |  |
| P-PINV-05 | Exportar el stock a Excel |  | Owner, Admin, Gestor |  |  |
| P-PINV-06 | Importar stock desde Excel (carga inicial en lote) |  | Owner, Admin, Gestor |  |  |
| P-PINV-07 | Arqueo de stock en cada cambio de turno |  | Saliente y entrante; autoriza Owner, Admin o Gestor |  |  |
| P-CAT-01 crear y editar producto; P-CAT-02 publicar; P-CAT-04 presentaciones |  |  |  |  |  |
| P-CAT-05 aplicar o descartar precio sugerido |  |  |  |  |  |
| P-CAT-06 actualización masiva de precios |  |  |  |  |  |
| P-CAT-07, 08 crear y terminar ofertas |  |  |  |  |  |
| P-QR-01, 02 identificar e imprimir |  |  |  |  |  |
| P-QR-03, 04 inventario por escaneo y aprobación |  |  |  |  |  |
| P-INV-05, 06, 07 ajuste, carga inicial, conteo |  |  |  |  |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-INV-01.V0 | Vender en el mostrador |  | principal | Sale del lote que vence antes | — |
| UC-INV-01.V1 |  |  | error | No alcanza el disponible → 400 «Stock insuficiente… reservado para pedidos» | — |
| UC-INV-01.V2 |  |  | error | lote vencido → se vende con aviso | — |
| UC-INV-02.V0 | Confirmar un pedido online |  | principal | Reserva sus unidades | — |
| UC-INV-02.V1 |  |  | alternativa | El disponible no alcanza → no se confirma (ORD) | — |
| UC-INV-03.V0 | Despachar el pedido |  | principal | Sale por FEFO | — |
| UC-INV-04.V0 | Ajustar un lote roto |  | principal | −3 con motivo | — |
| UC-INV-04.V1 |  |  | error | Dejaría negativo → 400 | — |
| UC-INV-04.V2 |  |  | error | cantidad decimal → 400 (D-INV-05) | — |
| UC-INV-05.V0 | Cargar el stock inicial |  | principal | Lotes con fecha y costo | — |
| UC-INV-05.V1 |  |  | error | Producto con ventas → rechazado | — |
| UC-INV-05.V2 |  |  | error | fecha faltante o sobrante → 400 | — |
| UC-INV-06.V0 | Contar la góndola |  | principal | Diferencias ajustadas | — |
| UC-INV-06.V1 |  |  | error | Una venta en el medio → 409, recontar | — |
| UC-INV-07.V0 | Ver alertas |  | principal | Bajo mínimo y por vencer | — |
| UC-QR-01.V0 | Arroz a granel sin código: «Generar QR» |  | principal | `WPS-…` nuevo; un segundo clic devuelve el mismo | — |
| UC-QR-02.V0 | Coca-Cola con EAN; se agrega el UPC del proveedor |  | principal | El UPC se guarda con origen FABRICANTE; si ya es de otro producto → 409 nombrando el producto | — |
| UC-QR-03.V0 | Se imprimen 500 productos |  | principal | Los que no tenían QR lo reciben en la misma transacción; el trabajo queda «Lista para imprimir» | — |
| UC-QR-04.V0 | La ticketera se queda sin papel |  | principal | «No salieron» → FALLIDO → «Reintentar» con los mismos QR | — |
| UC-QR-05.V0 | Se escanea tres veces el QR |  | principal | Conteo 3 | — |
| UC-QR-06.V0 | Se escanea el pack x6 y se escribe 2 |  | principal | Suma 12 unidades base | — |
| UC-QR-07.V0 | La red reintenta la misma lectura |  | principal | Cuenta una vez (misma clave) | — |
| UC-QR-08.V0 | Después de finalizar se vende una unidad |  | principal | Aprobar → 409 «Volvé a abrir el inventario…»; reabrir y finalizar toma el nuevo teórico | — |
| UC-QR-09.V0 | Dos personas aprueban a la vez |  | principal | Una aplica; la otra recibe «ya fue aprobada» | — |
| UC-QR-10.V0 | Un cliente escanea la etiqueta con la cámara del celular |  | principal | Producto publicado → página del producto; si no → «no disponible» | — |
| UC-QR-11.V0 | En un iPhone se toca «Escanear con la cámara» y se apunta al QR |  | principal | ZXing lee el código; aparece «Leí WPS-…»; «Contar» suma 1 (v0.3) | — |
| UC-QR-12.V0 | La cámara pasa por un código que no se quería contar |  | principal | «Descartar»: no se cuenta; el mismo código no vuelve a aparecer por 1,5 s | — |
| UC-QR-13.V0 | Se escanea un EAN que ningún producto tiene |  | principal | «Código nuevo»: se busca «arroz», «Asociar y contar» → el EAN queda en el producto (EAN13, FABRICANTE) y se cuenta | — |
| UC-QR-14.V0 | Se escanea `granel-07` (texto propio) desconocido |  | principal | Se asocia como «Código propio» (OTRO, NEGOCIO) y se cuenta | — |
| UC-QR-15.V0 | Se escanea un QR Wapsell reemplazado o inexistente |  | principal | Error con el motivo; no se ofrece asociar (un QR Wapsell se genera, no se asocia) | — |
| UC-QR-16.V0 | El código que se quiere asociar ya es de otro producto |  | principal | 409 con el producto; no se cuenta; el panel «Código nuevo» sigue abierto para elegir otro | — |
| UC-QR-17.V0 | La página se abre por http (sin https) |  | principal | «La cámara solo se abre con la página en https…»; pistola y teclado siguen andando | — |
| UC-PINV-01.V0 | El Gestor cuenta el depósito |  | principal | Entra a Inventario › Conteo, filtra por categoría, carga lo contado, confirma | — |
| UC-PINV-01.V1 |  |  | alternativa | Sin `INVENTORY_ADJUST`: la pestaña no aparece | — |
| UC-PINV-02.V0 | El Gestor etiqueta productos nuevos |  | principal | Productos › Etiquetas y QR, elige productos, imprime | — |
| UC-PINV-02.V1 |  |  | alternativa | Producto inactivo: no se lista (BR-QR de SSD-INV-QR-001) | — |
| UC-PINV-03.V0 | El Vendedor busca si un producto está en oferta |  | principal | Productos › Ofertas, lee la oferta vigente | — |
| UC-PINV-03.V1 |  |  | alternativa | No puede crearla: no ve el formulario | — |
| UC-PINV-04.V0 | El Gestor abre un enlace guardado a `/panel/inventario/etiquetas?q=yerba` después de la fase 2 |  | principal | Recibe 301 a `/panel/mercaderia/etiquetas?q=yerba` | — |
| UC-PINV-04.V1 |  |  | alternativa | Rol sin `CATALOG_VIEW`: la pantalla responde lo mismo que hoy | — |
| UC-PINV-05.V0 | El Owner revisa quién ajustó stock ayer |  | principal | Inventario › Actividad, ve las acciones de tema `stock` | — |
| UC-PINV-05.V1 |  |  | alternativa | Admin: ve solo las suyas (OR-B4-041) | — |
| UC-PINV-06.V0 | El Admin baja el stock para revisarlo en Excel |  | principal | Inventario › Exportar, elige filtros, descarga | — |
| UC-PINV-06.V1 |  |  | alternativa | Vendedor: no ve la pestaña | — |
| UC-PINV-06.V2 |  |  | alternativa | sin costo para quien no tiene `PURCHASES_VIEW` | — |
| UC-PINV-07.V0 | Cambio de turno de la tarde |  | principal | La vendedora de la mañana y el de la tarde hacen el arqueo de caja; el panel los lleva a INV-V09; cuentan la lista; no hay diferencias; el turno queda recibido | — |
| UC-PINV-07.V1 |  |  | alternativa | Diferencia sobre el umbral: el arqueo queda «por autorizar» y el Owner lo ve en INV-V09 y en Inventario › Actividad | — |

<details><summary>Errores y validaciones de §17 (36)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-INV-01 | error | 400 | Stock insuficiente con reservas | «Stock insuficiente para el producto …: disponible N (M reservado para pedidos), requerido R» |  |
| ERR-INV-02 | error | 400 | Stock insuficiente | «Stock insuficiente para el producto …: disponible N, requerido R» |  |
| ERR-INV-03 | error | 400 | Carrera en la salida | «Stock insuficiente o modificado concurrentemente para el producto …» |  |
| ERR-INV-04 | error | 404 | Lote inexistente | «Lote no encontrado» |  |
| ERR-INV-05 | error | 400 | Ajuste que deja negativo | «El ajuste dejaría el lote con cantidad negativa (puede haber cambiado por otra operación concurrente) — verificá el stock actual y reintentá.» |  |
| ERR-INV-06 | error | 400 | Ajuste 0 o decimal | Validación del DTO |  |
| ERR-INV-07 | error | 400 | Carga inicial sin fecha o con fecha indebida | ««…» controla vencimiento: indicá la fecha del lote.» · ««…» no controla vencimiento: su stock entra sin fecha.» |  |
| ERR-INV-08 | error | 400 | Producto repetido en la carga | ««…» está dos veces: usá una sola fila por producto.» |  |
| ERR-INV-09 | error | 409 | Carga inicial de un producto con operaciones | Mensaje de `stock-entries.service.ts:243` |  |
| ERR-INV-10 | error | 409 | Carrera en carga o conteo | «Otra operación cambió el stock al mismo tiempo. Probá de nuevo.» |  |
| ERR-INV-11 | error | 409 | Número de lote repetido | «Ya hay un lote con ese número para ese producto. Usá otro número o dejalo vacío.» |  |
| ERR-INV-12 | error | 400 | Conteo con modo equivocado | ««…» no controla vencimiento: contalo sin lote.» · ««…» controla vencimiento: contalo lote por lote.» |  |
| ERR-INV-13 | error | 400 | Producto dos veces en el conteo | ««…» está dos veces en el conteo.» |  |
| ERR-INV-14 | error | 409 | El stock cambió desde la planilla | Mensajes de `stock-entries.service.ts:359-438` |  |
| ERR-INV-QR-01 | error | 400 | Código vacío | «Leé o escribí un código.» |  |
| ERR-INV-QR-02 | error | 400 | GTIN inválido o de otro largo | Mensajes de `gtinProblem` y «Un código EAN-13 tiene 13 números; este tiene 12.» |  |
| ERR-INV-QR-03 | error | 400 | Cantidad con decimales en una unidad entera | «Esta unidad se cuenta en números enteros.» (`quantities.ts`) |  |
| ERR-INV-QR-04 | error | 400 | Producto desactivado | «… está desactivado: no se cuenta.» / «activalo para generar su QR.» |  |
| ERR-INV-QR-05 | error | 400 | Finalizar sin lecturas | «Todavía no contaste nada en este inventario.» |  |
| ERR-INV-QR-06 | error | 404 `CODIGO_NO_ENCONTRADO` | Código no encontrado o de otro negocio (no es QR Wapsell) | «No encontramos un producto con ese código…» → el panel ofrece asociarlo (v0.3) |  |
| ERR-INV-QR-07 | error | 404 `QR_NO_ENCONTRADO` | `WPS-…` o URL de QR que no existe en el negocio | «No encontramos un producto con ese código…» (no se ofrece asociar) |  |
| ERR-INV-QR-08 | error | 404 `QR_REEMPLAZADO` | QR reemplazado | «Ese QR fue reemplazado: imprimí la etiqueta nueva del producto.» |  |
| ERR-INV-QR-09 | error | 400 | Asociar un QR Wapsell como código externo (v0.3) | «Ese es un QR de Wapsell: se genera desde el producto, no se asocia.» |  |
| ERR-INV-QR-10 | error | 409 | Código en dos productos | «Ese código está cargado en más de un producto (…)» |  |
| ERR-INV-QR-11 | error | 409 | Código ya asociado | «Ese código ya está asociado a «…».» |  |
| ERR-INV-QR-12 | error | 409 | Estado inválido | «No se puede aprobar este inventario: ya fue aprobada.» |  |
| ERR-INV-QR-13 | error | 409 | Stock movido | «El stock cambió mientras contabas: … Volvé a abrir el inventario, recontá esos productos y cerralo de nuevo.» |  |
| ERR-INV-QR-14 | error | 409 | Transición de impresión inválida | «La impresión está creado: no puede pasar a completado.» |  |
| ERR-INV-QR-15 | error | — (panel) | Sin https / sin cámara / permiso denegado (v0.3) | «La cámara solo se abre con la página en https…» / «Este navegador no deja usar la cámara…» / «No pudimos usar la cámara. Revisá el permiso…» |  |
| ERR-INV-QR-16 | error | — (panel) | Asociación hecha pero lectura rechazada (v0.3) | «El código quedó asociado, pero no se contó: … Escanealo de nuevo.» |  |
| ERR-PINV-01 | validación |  | Rol abre por URL una pestaña que el menú no le ofrece | La misma respuesta de hoy (la pantalla muestra el error de permiso) |  |
| ERR-PINV-02 | validación |  | URL vieja con query (`/panel/inventario/etiquetas?q=yerba&pagina=2`) | 301 a la nueva con `?q=yerba&pagina=2` |  |
| ERR-PINV-03 | validación |  | URL vieja con parámetro de ruta (`/panel/inventario/etiquetas/:productoId`) | 301 a `/panel/mercaderia/etiquetas/:productoId` |  |
| ERR-PINV-04 | validación |  | Exportar con más de N filas | Error con texto claro, sin archivo parcial |  |
| ERR-PINV-05 | validación |  | Exportar sin productos | Archivo con encabezados y aviso «No hay productos que coincidan» en la pantalla |  |
| ERR-PINV-06 | validación |  | Importar stock con un código inexistente (INV-V08) | Fila marcada, nada se aplica hasta confirmar |  |

</details>

### M11

**Catálogo** · Ambos · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-CAT-001_Catalog_v0.1.md` + `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-CAT-FOTO-001_Fotos_de_Productos_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-CAT-01 | Crear o editar producto |  | CATALOG_MANAGE |  | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-02 | Publicar, activar, destacar |  | CATALOG_MANAGE |  | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-03 | Categorías |  | CATALOG_MANAGE |  | — |
| P-CAT-04 | Presentaciones |  | CATALOG_MANAGE |  | — |
| P-CAT-05 | Costo y precio sugerido |  | Sistema, PRICING_CHANGE |  | `CAT-precios.bpmn` |
| P-CAT-06 | Actualización masiva |  | PRICING_CHANGE |  | `CAT-precios.bpmn` |
| P-CAT-07 | Ofertas |  | PROMOTIONS_MANAGE |  | — |
| P-CAT-08 | Precio de la línea |  | Sistema |  | — |
| P-CAT-09 | Fotos |  | CATALOG_MANAGE |  | — |
| P-CAT-10 | Importar y exportar |  | CATALOG_MANAGE + PRICING_CHANGE |  | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-11 | Adoptar del catálogo base |  | CATALOG_MANAGE + PRICING_CHANGE |  | `CAT-alta-y-adopcion.bpmn` |
| P-CAT-12 | Actualizaciones del catálogo base |  | CATALOG_MANAGE |  | — |
| P-CAT-13 | Proponer |  | CATALOG_MANAGE, Wapsell |  | — |
| P-CAT-14 | Armar catálogos base |  | Wapsell |  | — |
| P-CAT-15 | Actividad |  | CATALOG_VIEW |  | — |
| PR-FOTO-01 | Buscar y seleccionar | Abrir Fotos |  |  |  |
| PR-FOTO-02 | Etiquetar | Escribir etiqueta |  |  |  |
| PR-FOTO-03 | Quitar fondo | «Sacar fondo» |  |  |  |
| PR-FOTO-04 | Ajustar (manual / IA) | «Ajustar» / «Que la IA lo ajuste» |  |  |  |
| PR-FOTO-05 | Versión con estilo | Foto cambiada, estilo cambiado o pedido de uso |  |  |  |
| PR-FOTO-06 | Mostrar | Tienda, chat, compartir |  |  |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-CAT-01.V0 | Cargar un producto |  | principal | Queda activo y sin publicar | — |
| UC-CAT-01.V1 |  |  | error | Código interno repetido → 409 | — |
| UC-CAT-01.V2 |  |  | error | código de barras inválido → 400 con el motivo | — |
| UC-CAT-01.V3 |  |  | error | repetido en otro producto o presentación → 409 | — |
| UC-CAT-02.V0 | Publicar |  | principal | Se ve en la tienda | — |
| UC-CAT-02.V1 |  |  | error | Inactivo → rechazado | — |
| UC-CAT-03.V0 | Cambiar precio |  | principal | Nuevo precio y auditoría | — |
| UC-CAT-03.V1 |  |  | permiso | Sin `PRICING_CHANGE` → 403 | — |
| UC-CAT-04.V0 | Revisar el precio sugerido |  | principal | Aplicar o descartar | — |
| UC-CAT-04.V1 |  |  | alternativa | Sin sugerencia → nada que revisar | — |
| UC-CAT-05.V0 | Subir precios 10 % redondeando a $10 |  | principal | Vista previa y aplicación | — |
| UC-CAT-05.V1 |  |  | error | Más de 2.000 productos → 400 | — |
| UC-CAT-05.V2 |  |  | alternativa | regla por margen sin costo → ese producto queda afuera | — |
| UC-CAT-06.V0 | Crear oferta por categoría |  | principal | Porcentaje con fechas | — |
| UC-CAT-06.V1 |  |  | error | Con precio → 400 | — |
| UC-CAT-06.V2 |  |  | error | fechas pasadas → 400 | — |
| UC-CAT-07.V0 | Crear oferta por productos con precio |  | principal | Precio menor al de lista | — |
| UC-CAT-07.V1 |  |  | error | Precio mayor o igual → 400 con los productos | — |
| UC-CAT-08.V0 | Importar 500 productos con fotos |  | principal | Análisis, confirmación por tandas | — |
| UC-CAT-08.V1 |  |  | error | Más de 10.000 filas → 400 | — |
| UC-CAT-08.V2 |  |  | alternativa | link que no baja → la foto se informa, el producto entra | — |
| UC-CAT-09.V0 | Adoptar 30 productos del catálogo base |  | principal | Copias con costo y precio propios | — |
| UC-CAT-09.V1 |  |  | alternativa | Ya los tiene → se saltean | — |
| UC-CAT-09.V2 |  |  | error | otro producto creado a la vez → 409 «probá de nuevo» | — |
| UC-CAT-10.V0 | Aplicar una actualización del catálogo base |  | principal | Cambia nombre, marca o código | — |
| UC-CAT-10.V1 |  |  | error | El código ya existe en la Mercadería → 409 | — |
| UC-CAT-11.V0 | Proponer un producto |  | principal | Queda pendiente para Wapsell | — |
| UC-CAT-11.V1 |  |  | error | Ya hay una pendiente → 409 | — |
| UC-CAT-12.V0 | Agregar un pack x6 |  | principal | Precio = unitario × 6 | — |
| UC-CAT-12.V1 |  |  | alternativa | Precio manual → ese | — |
| UC-FOTO-01.V0 | Encontrar las fotos sin fondo de bebidas |  | principal | Filtro categoría «Bebidas» + «Versión: sin fondo» | — |
| UC-FOTO-01.V1 |  |  | alternativa | Ninguna → estado vacío con «Quitar filtros» | — |
| UC-FOTO-02.V0 | Etiquetar 30 fotos como «verano» |  | principal | Seleccionar, «Etiquetar», escribir, confirmar | — |
| UC-FOTO-02.V1 |  |  | error | Etiqueta de más de 30 letras → 400 | — |
| UC-FOTO-03.V0 | Sacar el fondo de una foto sobre la mesa |  | principal | Abrir, «Sacar fondo», ajustar barra, retocar con pincel, guardar | — |
| UC-FOTO-03.V1 |  |  | alternativa | Fondo con muchas cosas → aviso «Este fondo es difícil: usá el pincel» | — |
| UC-FOTO-04.V0 | Sacar el fondo de 20 fotos de estudio |  | principal | Seleccionar, «Sacar fondo» en lote (automático), revisar | — |
| UC-FOTO-04.V1 |  |  | alternativa | Una queda mal → se abre sola para retocar | — |
| UC-FOTO-05.V0 | Mejorar una foto oscura con IA |  | principal | «Que la IA lo ajuste», ver antes/después, aceptar | — |
| UC-FOTO-05.V1 |  |  | alternativa | Sin cupo → «Usaste los ajustes con IA del mes» | — |
| UC-FOTO-06.V0 | Mandar un producto por chat con el estilo |  | principal | El chat usa la versión con estilo | — |
| UC-FOTO-06.V1 |  |  | alternativa | Sin versión con estilo → original | — |
| UC-FOTO-07.V0 | Volver a la original |  | principal | «Usar la original en la tienda» | — |

<details><summary>Errores y validaciones de §17 (33)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-CAT-01 | error | 409 | Código interno repetido | «Ya existe un producto con ese código interno» |  |
| ERR-CAT-02 | error | 400 | Código de barras inválido | El motivo de `gtinProblem` (largo o dígito verificador) |  |
| ERR-CAT-03 | error | 409 | Código de barras de otro producto | «Ese código de barras ya lo usa el producto «…».» |  |
| ERR-CAT-04 | error | 409 | Código de barras de una presentación | «Ese código de barras ya lo usa una presentación.» |  |
| ERR-CAT-05 | error | 400 | Cantidad que no corresponde a la unidad | El motivo de `quantities.ts` |  |
| ERR-CAT-06 | error | 400 | Publicar un inactivo o destacar uno sin publicar | Mensaje de `catalog-flags.ts` (A verificar el texto) |  |
| ERR-CAT-07 | error | 403 | Precio sin `PRICING_CHANGE` | Respuesta del motor de autorización |  |
| ERR-CAT-08 | error | 400 | Oferta sin productos ni categoría o con ambos | «Elegí los productos o una categoría.» |  |
| ERR-CAT-09 | error | 400 | Oferta sin porcentaje o sin precio | «Indicá el porcentaje de descuento.» · «Indicá el precio de oferta.» |  |
| ERR-CAT-10 | error | 400 | Oferta por categoría con precio | «Una oferta por categoría va con porcentaje, no con un precio.» |  |
| ERR-CAT-11 | error | 400 | Fechas invertidas o pasadas | «La oferta termina antes de empezar.» · «Esa oferta ya habría terminado: elegí días que todavía no pasaron.» |  |
| ERR-CAT-12 | error | 404 | Producto inactivo o de otro negocio en la oferta | «Algún producto no existe o está inactivo.» |  |
| ERR-CAT-13 | error | 400 | Precio de oferta no menor | «El precio de oferta tiene que ser menor que el precio de «…».» |  |
| ERR-CAT-14 | error | 409 | Terminar una oferta terminada | «Esa oferta ya terminó.» |  |
| ERR-CAT-15 | error | 400 | Sexta foto | «Cada producto lleva hasta 5 fotos.» |  |
| ERR-CAT-16 | error | 400 | Excel con más de 10.000 filas | «El Excel tiene más de 10000 productos. Partilo en varios archivos.» |  |
| ERR-CAT-17 | error | 400 | Más de 100 links de fotos | «no se descargó: cada importación lleva hasta 100 links.» |  |
| ERR-CAT-18 | error | 404 | Catálogo base inexistente | «Catálogo base no encontrado» |  |
| ERR-CAT-19 | error | 400 | Producto ya fuera del catálogo base | «Algún producto ya no está en el catálogo base.» |  |
| ERR-CAT-20 | error | 409 | Carrera al adoptar | «Otro producto se creó al mismo tiempo; probá de nuevo.» |  |
| ERR-CAT-21 | error | 409 | Actualización que choca | «Ese código de barras o pack ya existe en tu Mercadería.» |  |
| ERR-CAT-22 | error | 409 | Propuesta repetida | «Ese producto ya tiene una propuesta esperando revisión.» |  |
| ERR-CAT-23 | error | 400 | Planilla de catálogo base con más de 20.000 filas o 10 MB | «Hasta 20000 productos por archivo.» · «El archivo supera los 10 MB…» |  |
| ERR-CAT-FOTO-01 | error | 400 | Etiqueta vacía o de más de 30 caracteres | «Cada etiqueta tiene de 1 a 30 letras.» |  |
| ERR-CAT-FOTO-02 | error | 400 | Más de 10 etiquetas | «Cada foto lleva hasta 10 etiquetas.» |  |
| ERR-CAT-FOTO-03 | error | 400 | Sin fondo que no es PNG o pesa más de 5 MB | «La foto sin fondo tiene que ser PNG de hasta 5 MB.» |  |
| ERR-CAT-FOTO-04 | error | 400 | Ajuste fuera de rango | «Ese ajuste no es válido.» |  |
| ERR-CAT-FOTO-05 | error | 400 | Lote de más de 100 | «Elegí hasta 100 fotos por vez.» |  |
| ERR-CAT-FOTO-06 | error | 403 | Sin `CATALOG_MANAGE` | Mensaje estándar de permisos |  |
| ERR-CAT-FOTO-07 | error | 404 | Foto de otro negocio o borrada | «No encontramos esa foto.» |  |
| ERR-CAT-FOTO-08 | error | 409 | La foto cambió mientras se editaba (`versionSinFondo` distinta) | «Esta foto cambió mientras la editabas. Volvé a abrirla.» |  |
| ERR-CAT-FOTO-09 | error | 429 | Sin cupo de IA | «Usaste los ajustes con IA del mes.» |  |
| ERR-CAT-FOTO-10 | error | 503 | IA no disponible | «La IA no está disponible ahora. Probá más tarde.» |  |

</details>

### M12

**N4 Atribución** · Ambos · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-ATR-001_Atribucion_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-ATR-01 | Proponer, aceptar o rechazar, pausar, activar, dar de baja |  |  |  | — (estados en §21.1) |
| P-ATR-02, 03, 04 | Validar código, capturar, heredar la captura del pedido, atribuir, rechazar autocompra |  |  |  | `ATR-de-la-captura-a-la-atribucion.bpmn` |
| P-ATR-05 | Anulación total, devolución parcial o total, tope de ajustes |  |  |  | `ATR-reversion.bpmn` |
| P-ATR-06 | Resumen por creador, detalle por venta |  |  |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-ATR-01.V0 | El comercio propone `JUANA10` a @juana.cocina |  | principal | Código `PROPUESTO`; Juana lo ve en Mis códigos | — |
| CU-ATR-02.V0 | Juana acepta |  | principal | `ACTIVO`; el comercio puede copiar el link | — |
| CU-ATR-03.V0 | Un comprador entra por el link, paga con Mercado Pago, el pedido se entrega |  | principal | Una atribución por el total de productos sin envío | — |
| CU-ATR-04.V0 | En el mostrador el cliente dice `JUANA10` |  | principal | Captura en la venta y atribución | — |
| CU-ATR-05.V0 | El código escrito no existe |  | principal | La venta se registra; aviso «El código no es válido» | — |
| CU-ATR-06.V0 | La venta se anula |  | principal | Atribución `REVERTIDA` | — |
| CU-ATR-07.V0 | Se devuelve la mitad |  | principal | Ajuste por la mitad; sigue `VIGENTE` | — |
| CU-ATR-08.V0 | Juana compra con su propio código |  | principal | No se atribuye; PI registra `AttributionRejected(SELF)` | — |
| CU-ATR-09.V0 | Juana bloqueó al comercio |  | principal | El comercio no puede proponerle códigos (D-ATR-09) | — |

### M13

**Captura en pedidos y ventas** · Ambos · P1 · Fuente: SSD-ORD-SAL-ADENDA-RED-001 §3 (BR-ADS-001..004) y §6

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-ADS-01 | Capturar el código de atribución en la venta o el pedido | Validar el código · guardar la captura en la misma transacción |  | PROPUESTO (NOT_STARTED) |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-ADS-01.V0 | Venta o pedido con código válido | P-ADS-01 | principal | La captura se guarda con la venta, en la misma transacción | — |
| UC-ADS-01.V1 |  |  | alternativa | Sin código → SIN_CODIGO, no escribe nada (BR-ADS-001) | — |
| UC-ADS-01.V2 |  |  | aislamiento | Código inexistente, pausado, en baja, propuesto o de otro negocio → NO_VALIDA, la venta sigue sin error (BR-ADS-002) | — |
| UC-ADS-01.V3 |  |  | error | Error inesperado del puerto (base) → la venta falla entera, sin venta a medias (BR-ADS-003) | — |
| UC-ADS-01.V4 |  |  | alternativa | Link visto hace más de 7 días → SIN_CODIGO (BR-ADS-004) | — |

### M14

**N2 Creadores** · Ambos · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-CRE-001_Creadores_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-CRE-01 | Armar y publicar la vidriera | Editar datos · Editar redes · ABM de servicios · ABM de trabajos · Publicar · Ocultar | Creador |  | `CRE-vidriera.bpmn` |
| P-CRE-02 | Encontrar un creador | Filtrar · Ver detalle | Comercio |  | `CRE-encontrar-contactar.bpmn` |
| P-CRE-03 | Contactar | Validar visibilidad · Validar propuestas · Límite diario · Abrir o reutilizar chat | Comercio, sistema |  | `CRE-encontrar-contactar.bpmn` |
| P-CRE-04 | Responder desde la App | Leer · Enviar · Adjuntar · Reaccionar | Creador |  | — (Mensajería) |
| P-CRE-05 | Favoritos | Guardar · Quitar | Comercio |  | — |
| P-CRE-06 | Pausar la capacidad | Ocultar vidriera | Creador, sistema |  | `CRE-vidriera.bpmn` |
| P-CRE-07 | Bloquear | Bloquear · Desbloquear | Creador |  | — |
| P-CRE-08 | Moderar | Denunciar · Revisar · Suspender · Reactivar | Plataforma |  | `CRE-vidriera.bpmn` (carril Plataforma) |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-CRE-01.V0 | Publicar la vidriera |  | principal | El creador completa titular, 1 rubro, 1 red y 1 servicio, y publica | — |
| UC-CRE-01.V1 |  |  | error | Perfil privado → 409 `PERFIL_NO_PUBLICO` | — |
| UC-CRE-01.V2 |  |  | error | falta algo → 409 `VIDRIERA_INCOMPLETA` con `faltan` | — |
| UC-CRE-01.V3 |  |  | error | suspendida → 409 `VIDRIERA_SUSPENDIDA` | — |
| UC-CRE-01.V4 |  |  | permiso | sin capacidad → 403 `CAPACIDAD_INACTIVA` | — |
| UC-CRE-02.V0 | Cargar redes |  | principal | Reemplaza la lista completa (≤ 6) | — |
| UC-CRE-02.V1 |  |  | error | Link fuera de la red o acortador → 400 `URL_NO_PERMITIDA` | — |
| UC-CRE-02.V2 |  |  | error | repetido → 400 `RED_REPETIDA` | — |
| UC-CRE-03.V0 | ABM de servicios |  | principal | Agrega «Reel 30 s, desde $ 40.000, 7 días» | — |
| UC-CRE-03.V1 |  |  | error | Más de 12 activos → 409 `LIMITE_SERVICIOS` | — |
| UC-CRE-03.V2 |  |  | error | sin título o formato → 400 `SERVICIO_INCOMPLETO` | — |
| UC-CRE-04.V0 | ABM de trabajos |  | principal | Agrega un link https | — |
| UC-CRE-04.V1 |  |  | error | Acortador → 400 | — |
| UC-CRE-04.V2 |  |  | error | más de 24 → 409 `LIMITE_PORTFOLIO` | — |
| UC-CRE-04.V3 |  |  | error | orden inválido → 400 `ORDEN_INVALIDO` | — |
| UC-CRE-05.V0 | Buscar creadores |  | principal | El comercio filtra Gastronomía, Instagram | — |
| UC-CRE-05.V1 |  |  | alternativa | Sin resultados → estado vacío | — |
| UC-CRE-06.V0 | Contactar |  | principal | Abre el chat y lo lleva a Mensajes | — |
| UC-CRE-06.V1 |  |  | error | No toma propuestas → 409 | — |
| UC-CRE-06.V2 |  |  | permiso | bloqueado u oculto → 404 | — |
| UC-CRE-06.V3 |  |  | error | más de 20 nuevos por día → 429 `LIMITE_CONTACTOS` | — |
| UC-CRE-06.V4 |  |  | alternativa | dos personas a la vez → una sola conversación | — |
| UC-CRE-07.V0 | Guardar favorito |  | principal | Estrella en el detalle | — |
| UC-CRE-07.V1 |  |  | idempotencia | Repetido → idempotente | — |
| UC-CRE-08.V0 | Pausar la capacidad |  | principal | La vidriera publicada queda oculta | — |
| UC-CRE-08.V1 |  |  | alternativa | Borrador o suspendida → no cambia | — |
| UC-CRE-09.V0 | Bloquear un comercio |  | principal | El comercio deja de verlo (404) | — |
| UC-CRE-09.V1 |  |  | error | Comercio inexistente → 404 | — |
| UC-CRE-10.V0 | Ver la vidriera pública |  | principal | `/@alias` muestra la sección Creador | — |
| UC-CRE-10.V1 |  |  | alternativa | Vidriera no publicada o capacidad no activa → sin sección | — |

<details><summary>Errores y validaciones de §17 (21)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-CRE-01 | error | 409 | La sesión de comprador no está unida a un `User` | El de PRF-001 |  |
| ERR-CRE-02 | error | 403 | Sin CREADOR ACTIVA | «Activá la función de creador…» |  |
| ERR-CRE-03 | error | 409 | Edita una vidriera suspendida | «Tu vidriera está suspendida. Escribinos a soporte.» |  |
| ERR-CRE-04 | error | 400 | Rubro fuera de la lista | «Elegí rubros de la lista.» |  |
| ERR-CRE-05 | error | 400 | Link fuera de dominio o acortador | — |  |
| ERR-CRE-06 | error | 400 | Mismo link dos veces | «Hay un link repetido.» |  |
| ERR-CRE-07 | error | 400 | Falta título o formato | «Poné un título y un formato.» |  |
| ERR-CRE-08 | error | 409 | Más de 12 activos | «Podés tener hasta 12 servicios activos.» |  |
| ERR-CRE-09 | error | 409 | Más de 24 trabajos | «Podés mostrar hasta 24 trabajos.» |  |
| ERR-CRE-10 | error | 400 | El orden no trae todos los ids una vez | «Mandá todos los trabajos, una vez.» |  |
| ERR-CRE-11 | error | 409 | Publica con el perfil privado o inactivo | — |  |
| ERR-CRE-12 | error | 409 | Falta algo del checklist; devuelve `faltan` | — |  |
| ERR-CRE-13 | error | 404 | Creador oculto, bloqueado o inexistente | «Este creador no existe o no está visible.» |  |
| ERR-CRE-14 | error | 409 | No toma propuestas | «Este creador no está tomando propuestas por ahora.» |  |
| ERR-CRE-15 | error | 409 | Esa cuenta de Instagram ya es de otra persona | «Ese Instagram ya está conectado a otra cuenta de Wapsell.» |  |
| ERR-CRE-16 | error | 409 | Instagram cortó el permiso | «Instagram nos pide que lo conectes de nuevo.» |  |
| ERR-CRE-17 | error | 404 | Actualiza sin tenerlo conectado | «No conectaste tu Instagram.» |  |
| ERR-CRE-18 | error | 502 | Instagram no contesta o contesta otra cosa | «No pudimos leer tu Instagram. Probá de nuevo en un rato.» |  |
| ERR-CRE-19 | error | 429 | Más de 10 intentos por hora | «Probaste muchas veces. Esperá una hora.» |  |
| ERR-CRE-20 | error | 429 | Más de 20 creadores nuevos en 24 h | «Podés contactar hasta 20 creadores nuevos por día.» |  |
| ERR-CRE-21 | error | 403 | Contacta alguien que no es del equipo | «Solo el equipo del negocio contacta creadores.» |  |

</details>

### M15

**N9 Comisiones de vendedores (ERP)** · Panel · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-SCM-001_Comisiones_Vendedores_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-SCM-01 | Definir reglas |  |  |  | — (formulario) |
| P-SCM-02 | Calcular desde ventas, anulaciones y devoluciones |  |  |  | `SCM-calculo.bpmn` |
| P-SCM-03 y 04 | Cerrar y liquidar el período |  |  |  | `SCM-cierre-y-liquidacion.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-SCM-01.V0 | Definir el porcentaje de un vendedor |  | principal | 3 % desde el 1 de enero | — |
| CU-SCM-01.V1 |  |  | alternativa | Familia con 5 %: gana la regla por familia | — |
| CU-SCM-02.V0 | Venta de mostrador |  | principal | Suma el porcentaje sobre la base de cada línea | — |
| CU-SCM-02.V1 |  |  | alternativa | Vendedor sin regla: asiento en cero, visible como «sin regla» | — |
| CU-SCM-03.V0 | Venta anulada en el mismo mes |  | principal | Asiento negativo igual al positivo | — |
| CU-SCM-03.V1 |  |  | alternativa | Anulada después del cierre: el negativo va al mes abierto (BR-SCM-007) | — |
| CU-SCM-04.V0 | Devolución parcial |  | principal | Resta proporcional a lo devuelto | — |
| CU-SCM-05.V0 | Venta nacida de un pedido |  | principal | Sin comisión, si se aprueba D-SCM-01 A | — |
| CU-SCM-05.V1 |  |  | alternativa | Con B, se acredita a quien marcó ENTREGADO | — |
| CU-SCM-06.V0 | Vendedor mira «Mis comisiones» |  | principal | Ve su total del mes y el detalle | — |
| CU-SCM-06.V1 |  |  | alternativa | No ve a los demás | — |

### M16

**N8 Trabajo** · Ambos · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-JOB-001_Trabajo_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-JOB-01, 02 | Publicar y postularse |  |  |  | `JOB-publicar-y-postularse.bpmn` |
| P-JOB-03, 04 | Elegir e incorporar |  |  |  | `JOB-elegir-e-incorporar.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-JOB-01.V0 | Publicar vacante |  | principal | Queda PUBLICADA 30 días | — |
| CU-JOB-01.V1 |  |  | alternativa | Se pausa o se cierra antes | — |
| CU-JOB-02.V0 | Postularse |  | principal | Postulación ENVIADA | — |
| CU-JOB-02.V1 |  |  | alternativa | Sin CANDIDATO: se ofrece activarla | — |
| CU-JOB-02.V2 |  |  | error | ya postulada: 409 | — |
| CU-JOB-03.V0 | Chatear |  | principal | Se abre un chat con la persona | — |
| CU-JOB-04.V0 | Elegir |  | principal | Invitación enviada; postulación ACEPTADA | — |
| CU-JOB-04.V1 |  |  | error | La persona ya es del equipo: 409 | — |
| CU-JOB-05.V0 | Activar |  | principal | La persona activa la invitación; INCORPORADA | — |
| CU-JOB-05.V1 |  |  | alternativa | La invitación vence: ACEPTADA sin incorporar, el comercio la reenvía | — |
| CU-JOB-06.V0 | Retirarse |  | principal | La persona retira su postulación | — |

### M17

**Compras y proveedores** · Panel · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-PROC-001_Procurement_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| PR-PROC-01 | Gestionar proveedor | Persona → Proveedor activo con datos fiscales |  | EXISTENTE |  |
| PR-PROC-02 | Mantener catálogo del proveedor | Persona o lista recibida → Vínculos producto↔proveedor con costo vigente |  | EXISTENTE (manual) |  |
| PR-PROC-03 | Sugerir compra | Persona → Borrador de orden por proveedor |  | EXISTENTE |  |
| PR-PROC-04 | Ciclo de la orden de compra | Persona o sugerencia → Orden recibida, cerrada o cancelada |  | Parcial |  |
| PR-PROC-05 | Recibir mercadería | Llega el camión → Stock, lotes, costos, deuda |  | EXISTENTE (sin deuda) |  |
| PR-PROC-06 | Registrar documento del proveedor | Llega la factura o NC → Deuda ajustada y vencimiento |  | No existe |  |
| PR-PROC-07 | Pagar al proveedor | Vencimiento o decisión → Saldo bajado; caja si es efectivo |  | Roto |  |
| PR-PROC-08 | Devolver al proveedor | Mercadería fallada o vencida → Stock bajado, deuda bajada, NC esperada |  | Parcial |  |
| PR-PROC-09 | Controlar lo que hay que pagar | Diario → Lista de vencimientos |  | No existe |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-PROC-01.V0 | Dar de alta un proveedor |  | principal | Carga nombre y CUIT → guardado | — |
| UC-PROC-01.V1 |  |  | error | CUIT inválido | — |
| UC-PROC-01.V2 |  |  | alternativa | CUIT ya existe (abrir el existente) | — |
| UC-PROC-01.V3 |  |  | idempotencia | nombre repetido | — |
| UC-PROC-02.V0 | Dar de baja / reactivar proveedor |  | principal | Baja con motivo → no aparece en nuevas órdenes | — |
| UC-PROC-02.V1 |  |  | alternativa | Tiene órdenes abiertas: aviso, se permite | — |
| UC-PROC-03.V0 | Asociar producto a proveedor |  | principal | Elige producto, caja, código, costo → guardado | — |
| UC-PROC-03.V1 |  |  | alternativa | Caja de otro producto | — |
| UC-PROC-03.V2 |  |  | alternativa | costo ≤ 0 | — |
| UC-PROC-04.V0 | Importar lista de precios |  | principal | Sube planilla → mapea → revisa → aplica | — |
| UC-PROC-04.V1 |  |  | alternativa | Archivo ilegible | — |
| UC-PROC-04.V2 |  |  | alternativa | columnas faltantes | — |
| UC-PROC-04.V3 |  |  | alternativa | renglones sin emparejar | — |
| UC-PROC-04.V4 |  |  | alternativa | costo con variación > umbral (se resalta) | — |
| UC-PROC-05.V0 | Comparar proveedores de un producto |  | principal | Abre comparación → marca habitual | — |
| UC-PROC-05.V1 |  |  | alternativa | Sin proveedores | — |
| UC-PROC-05.V2 |  |  | alternativa | lista vieja | — |
| UC-PROC-06.V0 | Armar orden desde la sugerencia |  | principal | Elige grupo → ajusta → arma borrador | — |
| UC-PROC-06.V1 |  |  | alternativa | Producto sin proveedor | — |
| UC-PROC-06.V2 |  |  | alternativa | proveedor inactivo | — |
| UC-PROC-07.V0 | Crear y editar orden |  | principal | Elige proveedor, agrega líneas → guarda borrador | — |
| UC-PROC-07.V1 |  |  | idempotencia | Producto repetido | — |
| UC-PROC-07.V2 |  |  | alternativa | presentación ajena | — |
| UC-PROC-08.V0 | Emitir orden |  | principal | Emitir → número asignado | — |
| UC-PROC-08.V1 |  |  | alternativa | Estado no BORRADOR | — |
| UC-PROC-08.V2 |  |  | alternativa | sin líneas | — |
| UC-PROC-09.V0 | Cancelar orden |  | principal | Cancelar con motivo | — |
| UC-PROC-09.V1 |  |  | alternativa | Ya tiene recepciones (debe cerrar con faltante) | — |
| UC-PROC-10.V0 | Recibir mercadería |  | principal | Carga cantidades, lotes, vencimientos → confirma | — |
| UC-PROC-10.V1 |  |  | alternativa | Más de lo pendiente | — |
| UC-PROC-10.V2 |  |  | alternativa | sin vencimiento | — |
| UC-PROC-10.V3 |  |  | idempotencia | lote repetido | — |
| UC-PROC-10.V4 |  |  | alternativa | doble envío (misma respuesta) | — |
| UC-PROC-11.V0 | Cerrar con faltante |  | principal | Cerrar con motivo → saldo queda por lo recibido | — |
| UC-PROC-11.V1 |  |  | alternativa | Nada recibido (debe cancelar) | — |
| UC-PROC-12.V0 | Registrar factura del proveedor |  | principal | Carga tipo, número, fecha, importe → vencimiento calculado | — |
| UC-PROC-12.V1 |  |  | idempotencia | Número repetido para el proveedor | — |
| UC-PROC-12.V2 |  |  | alternativa | importe distinto (ajuste con motivo) | — |
| UC-PROC-13.V0 | Pagar al proveedor |  | principal | Elige orden, medio, monto → pago | — |
| UC-PROC-13.V1 |  |  | alternativa | Supera saldo | — |
| UC-PROC-13.V2 |  |  | alternativa | efectivo sin caja abierta | — |
| UC-PROC-13.V3 |  |  | alternativa | doble envío | — |
| UC-PROC-14.V0 | Devolver al proveedor |  | principal | Elige ítems y motivo → devolución | — |
| UC-PROC-14.V1 |  |  | alternativa | Más de lo disponible | — |
| UC-PROC-14.V2 |  |  | alternativa | lote reservado | — |
| UC-PROC-15.V0 | Ver lo que hay que pagar |  | principal | Abre «A pagar» | — |
| UC-PROC-15.V1 |  |  | alternativa | Sin deudas | — |

<details><summary>Errores y validaciones de §17 (20)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-PROC-01 | error | 404 | proveedor de otro negocio o inexistente | «Proveedor no encontrado» |  |
| ERR-PROC-02 | error | 400 | verificador inválido | «El CUIT no es válido: son 11 números y el último es el verificador.» |  |
| ERR-PROC-03 | error | 409 | CUIT ya usado en el negocio | «Ya tenés un proveedor con ese CUIT» |  |
| ERR-PROC-04 | error | 409 | nombre repetido | «Ya tenés un proveedor con ese nombre» |  |
| ERR-PROC-05 | error | 409 | orden nueva a proveedor inactivo | «Ese proveedor está dado de baja» |  |
| ERR-PROC-06 | error | 404 | producto ajeno | «Producto … no encontrado» |  |
| ERR-PROC-07 | error | 404 | caja de otro producto | «Presentación no encontrada para ese producto» |  |
| ERR-PROC-08 | error | 400 | producto repetido en la orden | «El producto ya está en la orden» |  |
| ERR-PROC-09 | error | 409 | transición no permitida (emitir, editar, cancelar, cerrar, recibir, pagar) | «Esta orden está <estado> y no se puede …» |  |
| ERR-PROC-10 | error | 400 | recibido > pendiente | «Recibís más de lo que falta» |  |
| ERR-PROC-11 | error | 400 | sin vencimiento en producto que lo controla | «Indicá el vencimiento» |  |
| ERR-PROC-12 | error | 409 | número de lote repetido | «Ese número de lote ya existe para el producto» |  |
| ERR-PROC-13 | error | 400 | monto > saldo | «El monto supera el saldo pendiente» |  |
| ERR-PROC-14 | error | 409 | efectivo sin caja abierta | «Abrí la caja para pagar en efectivo» |  |
| ERR-PROC-15 | error | 400 | cheque o transferencia sin referencia | «Indicá el número de cheque u operación» |  |
| ERR-PROC-16 | error | 400 | lote sin disponible | «Stock insuficiente o lote inválido…» |  |
| ERR-PROC-17 | error | 409 | documento repetido | «Ya cargaste ese comprobante del proveedor» |  |
| ERR-PROC-18 | error | 400 | importe distinto sin motivo | «Indicá por qué el importe es distinto» |  |
| ERR-PROC-19 | error | 400 | archivo ilegible, sin columnas mínimas | «No pude leer la lista: falta la columna …» |  |
| ERR-PROC-20 | error | 409 | misma clave con otro contenido | «Esa operación ya se registró con otros datos» |  |

</details>

### M18

**Mensajería** · Ambos · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-MSG-001_Messaging_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-MSG-01 | Abrir conversación |  | Equipo, cliente |  | `MSG-conversacion-a-pedido.bpmn` |
| P-MSG-02 | Enviar |  | Participante |  | `MSG-conversacion-a-pedido.bpmn` |
| P-MSG-03 | Adjuntar |  | Participante |  | — |
| P-MSG-04 | Vista previa |  | Sistema |  | — |
| P-MSG-05 | Editar, borrar, reaccionar |  | Participante |  | — |
| P-MSG-06 | Leer |  | Participante |  | — |
| P-MSG-07 | Bandeja |  | Equipo |  | — |
| P-MSG-08 | Asignar y etiquetar |  | MESSAGING_MANAGE |  | `MSG-avisos-y-asignacion.bpmn` |
| P-MSG-09 | Venta en el chat |  | Equipo con SALES_CREATE u ORDERS_MANAGE |  | `MSG-conversacion-a-pedido.bpmn` |
| P-MSG-10 | Encuestas |  | Equipo crea, todos votan |  | — |
| P-MSG-11 | Programados |  | Participante, sistema |  | — |
| P-MSG-12 | Automáticos |  | Sistema |  | `MSG-avisos-y-asignacion.bpmn` |
| P-MSG-13 | Avisos |  | Sistema |  | `MSG-avisos-y-asignacion.bpmn` |
| P-MSG-14 | Grupos |  | Administrador del grupo |  | — |
| P-MSG-15 | Tiempo real |  | Sistema |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-MSG-01.V0 | El cliente pregunta por un producto |  | principal | Llega a la bandeja y avisa | — |
| UC-MSG-01.V1 |  |  | alternativa | Fuera de horario → mensaje de ausencia (cada 12 h) | — |
| UC-MSG-02.V0 | El vendedor contesta con la tarjeta |  | principal | Tarjeta con precio | — |
| UC-MSG-03.V0 | Armar el pedido en el chat |  | principal | Carrito y pedido | — |
| UC-MSG-03.V1 |  |  | permiso | Sin `ORDERS_MANAGE` → 403 | — |
| UC-MSG-04.V0 | Reintento por mala señal |  | principal | Un solo mensaje | — |
| UC-MSG-04.V1 |  |  | alternativa | Mismo `clientMessageId` → no duplica | — |
| UC-MSG-05.V0 | Editar un mensaje |  | principal | Dentro de 15 min | — |
| UC-MSG-05.V1 |  |  | error | Después → rechazado | — |
| UC-MSG-06.V0 | El Owner revisa un chat ajeno |  | principal | Lee | — |
| UC-MSG-06.V1 |  |  | permiso | Intenta escribir sin participar → 403 | — |
| UC-MSG-07.V0 | Asignar el chat a Ana |  | principal | Ana lo ve como suyo | — |
| UC-MSG-07.V1 |  |  | permiso | Sin `MESSAGING_MANAGE` → 403 | — |
| UC-MSG-08.V0 | Mandar un link |  | principal | Vista previa | — |
| UC-MSG-08.V1 |  |  | alternativa | Dirección interna → sin vista previa | — |
| UC-MSG-09.V0 | Programar un recordatorio |  | principal | Sale a la hora | — |
| UC-MSG-09.V1 |  |  | error | Más de 90 días o 50 pendientes → 400 | — |
| UC-MSG-10.V0 | Mensaje sin leer 10 minutos |  | principal | E-mail al equipo | — |
| UC-MSG-10.V1 |  |  | alternativa | Tiene Wapsell abierto → no hay e-mail | — |

<details><summary>Errores y validaciones de §17 (14)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-MSG-01 | error | 409 | Conversación sin participantes | «La conversación requiere participantes» |  |
| ERR-MSG-02 | error | 409 | `DIRECT` mal formada | «Una conversación DIRECT requiere exactamente otro participante» |  |
| ERR-MSG-03 | error | 409 | Grupo de más de 50 | «Una conversación GROUP no puede superar 50 participantes» |  |
| ERR-MSG-04 | error | 403 | Escribir sin participar | Desde `assertActiveParticipant` |  |
| ERR-MSG-05 | error | 404 | Conversación de otro negocio | Sin revelar que existe |  |
| ERR-MSG-06 | error | 400 | Archivo sobre el límite o de formato no permitido | Mensaje por tipo (`chat-files.ts`) |  |
| ERR-MSG-07 | error | 400 | Edición fuera de 15 minutos o borrado fuera de 2 días | Mensajes de `messaging.service.ts` (A verificar el texto) |  |
| ERR-MSG-08 | error | 400 | Reacción que no es un emoji | Ídem |  |
| ERR-MSG-09 | error | 409 | Entidad ya asociada | «La entidad ya está asociada a esta conversación» |  |
| ERR-MSG-10 | error | 400 | Programado fuera de límites | Ídem |  |
| ERR-MSG-11 | error | 400 | Cuarto chat fijado | Ídem |  |
| ERR-MSG-12 | error | 429 o 400 | Contactar más de 20 creadores en el día | Ídem (D-CRE-04) |  |
| ERR-MSG-13 | error | 403 | Carrito sin `SALES_CREATE` o pedido sin `ORDERS_MANAGE` | Motor de autorización |  |
| ERR-MSG-14 | error | 401 | Cliente sin sesión en el chat de la tienda | «Ingresá a tu cuenta» (ruta de eventos) |  |

</details>

### M19

**Clientes** · Panel · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-CUS-001_Customers_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-CUS-01 | Ver clientes |  | CUSTOMERS_VIEW |  | — |
| P-CUS-02 | Alta y edición |  | CUSTOMERS_MANAGE (+ PRICING_CHANGE) |  | — |
| P-CUS-03 | Fichas automáticas |  | Sistema |  | — |
| P-CUS-04 | Nivel |  | Sistema |  | `CUS-nivel-y-descuento.bpmn` |
| P-CUS-05 | Reglas de fidelización |  | PRICING_CHANGE |  | `CUS-nivel-y-descuento.bpmn` |
| P-CUS-06 | Mayorista por invitación |  | USERS_MANAGE, cliente, CUSTOMERS_MANAGE |  | `CUS-mayorista.bpmn` |
| P-CUS-07 | Etiquetas |  | MESSAGING_* |  | — |
| P-CUS-08 | Escribirle |  | MESSAGING_USE |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-CUS-01.V0 | Cargar un cliente |  | principal | Ficha creada | — |
| UC-CUS-01.V1 |  |  | error | Email repetido → 400 | — |
| UC-CUS-02.V0 | Marcarlo mayorista |  | principal | Paga precio mayorista | — |
| UC-CUS-02.V1 |  |  | permiso | Sin `PRICING_CHANGE` → 403 | — |
| UC-CUS-03.V0 | Ver su nivel |  | principal | VIP después de 10 compras | — |
| UC-CUS-03.V1 |  |  | alternativa | Ventas sin cliente no cuentan | — |
| UC-CUS-04.V0 | Regla «VIP 10 % en bebidas» |  | principal | Se aplica en la venta | — |
| UC-CUS-04.V1 |  |  | alternativa | Hay oferta mejor → gana la oferta | — |
| UC-CUS-05.V0 | Invitar un mayorista |  | principal | Activa y completa el legajo | — |
| UC-CUS-05.V1 |  |  | alternativa | Legajo incompleto → no se aprueba | — |
| UC-CUS-06.V0 | Dar de baja a un cliente |  | principal | — | — |
| UC-CUS-06.V1 |  |  | error | Hoy no se puede (D-CUS-01) | — |

<details><summary>Errores y validaciones de §17 (6)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-CUS-01 | error | 400 | Email repetido | «Ya existe un cliente con el email …» |  |
| ERR-CUS-02 | error | 404 | Cliente de otro negocio o inexistente | «Cliente no encontrado» |  |
| ERR-CUS-03 | error | 403 | Mayorista sin `PRICING_CHANGE` | Motor de autorización |  |
| ERR-CUS-04 | error | 400 | Email inválido | Validación del DTO |  |
| ERR-CUS-05 | error | 400 | Legajo incompleto al pedir aprobación | Mensaje de `dossier.service.ts` (A verificar el texto) |  |
| ERR-CUS-06 | error | 403 | Reglas de fidelización sin `PRICING_CHANGE` | Motor de autorización |  |

</details>

### M20

**Carrito y checkout** · App Cliente · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-CHK-001_Cart_Checkout_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-CHK-01 | Armar el carrito |  | Cliente |  | `CHK-del-carrito-al-pedido.bpmn` |
| P-CHK-02 | Ver precio |  | Visitante, cliente |  | — |
| P-CHK-03 | Envío o retiro |  | Cliente |  | `CHK-del-carrito-al-pedido.bpmn` |
| P-CHK-04 | Abrir el checkout |  | Cliente |  | `CHK-del-carrito-al-pedido.bpmn` |
| P-CHK-05 | Pagar |  | Cliente, Mercado Pago |  | `CHK-pago-y-vencimiento.bpmn` |
| P-CHK-06 | Cerrar el checkout |  | Sistema |  | `CHK-pago-y-vencimiento.bpmn` |
| P-CHK-07 | Vencer |  | Sistema |  | `CHK-pago-y-vencimiento.bpmn` |
| P-CHK-08 | Seguimiento y mis pedidos |  | Visitante, cliente |  | — |
| P-CHK-09 | Carrito desde el chat |  | Vendedor |  | — |
| P-CHK-10 | Pedido viejo |  | — |  | — |
| P-CHK-11 | «Tu carrito» de todas las tiendas |  | Visitante, comprador |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-CHK-01.V0 | Agregar al carrito |  | principal | Ítem con cantidad | — |
| UC-CHK-01.V1 |  |  | error | Sin stock → 400 | — |
| UC-CHK-01.V2 |  |  | error | presentación inactiva → 404 | — |
| UC-CHK-02.V0 | Cerrar y pagar |  | principal | Pedido RECIBIDO | — |
| UC-CHK-02.V1 |  |  | error | Pedidos pausados → 409 con la hora | — |
| UC-CHK-02.V2 |  |  | error | CUIT sin validar a tiempo → 409 | — |
| UC-CHK-03.V0 | Pedir con envío |  | principal | Tarifa del servidor | — |
| UC-CHK-03.V1 |  |  | alternativa | Fuera del radio → no se ofrece envío | — |
| UC-CHK-04.V0 | Pagar a los 40 minutos |  | principal | Igual crea el pedido | — |
| UC-CHK-04.V1 |  |  | alternativa | — (el cliente pagó) | — |
| UC-CHK-05.V0 | Doble toque en «Pagar» |  | principal | — | — |
| UC-CHK-05.V1 |  |  | alternativa | Hoy crea dos checkouts | — |
| UC-CHK-05.V2 |  |  | alternativa | uno vence (D-CHK-03) | — |
| UC-CHK-06.V0 | Seguir el pedido |  | principal | Estado por id | — |
| UC-CHK-06.V1 |  |  | error | Id inexistente → 400 «Pedido no encontrado» | — |
| UC-CHK-07.V0 | Pagar desde el link del chat |  | principal | Abre Mercado Pago | — |
| UC-CHK-07.V1 |  |  | error | Ya pagado o vencido → lo dice | — |
| UC-CHK-08.V0 | Juntar productos de varias tiendas |  | principal | «Tu carrito» con un bloque por tienda | — |
| UC-CHK-08.V1 |  |  | alternativa | Sin conexión → queda en el navegador y ofrece probar de nuevo | — |
| UC-CHK-09.V0 | Ingresar con el carrito lleno |  | principal | Lo del navegador se suma a la cuenta | — |
| UC-CHK-09.V1 |  |  | error | Sesión vencida → sigue como visitante, sin perder el carrito | — |
| UC-CHK-10.V0 | Un producto ya no se vende o queda menos |  | principal | Lo dice en su renglón; se saca con un toque | — |
| UC-CHK-10.V1 |  |  | alternativa | Queda menos → baja la cantidad y lo dice | — |

<details><summary>Errores y validaciones de §17 (11)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-CHK-01 | error | 404 | Cliente inactivo o de otro negocio | «Cliente no encontrado o inactivo en este negocio» |  |
| ERR-CHK-02 | error | 400 | Cantidad no positiva | «Cantidad debe ser mayor a 0» |  |
| ERR-CHK-03 | error | 404 | Producto o presentación inactivos | «Producto no encontrado o inactivo en este negocio» · «Presentación no encontrada o inactiva» |  |
| ERR-CHK-04 | error | 400 | Sin stock al agregar | «Stock insuficiente. Disponible: N» |  |
| ERR-CHK-05 | error | 403 | Carrito de otro cliente | «El carrito no pertenece a este cliente» |  |
| ERR-CHK-06 | error | 409 | Tienda sin pedidos online | «Este negocio no está tomando pedidos online por ahora. Podés escribirle por el chat.» |  |
| ERR-CHK-07 | error | 409 | Pedidos pausados | «El negocio no está tomando pedidos ahora. Probá de nuevo después de las HH:MM.» |  |
| ERR-CHK-08 | error | 400 | Producto no disponible al abrir | «Producto … no disponible» · «La presentación pedida de «…» no está disponible» |  |
| ERR-CHK-09 | error | 400 | Stock insuficiente al abrir | «Stock insuficiente para …: disponible N, solicitado M» |  |
| ERR-CHK-10 | error | 410 | Pedido sin cuenta | «Para pedir, entrá con tu cuenta y pagá el pedido con Mercado Pago.» |  |
| ERR-CHK-11 | error | 400 | Seguimiento de un id inexistente | «Pedido no encontrado» |  |

</details>

### M21

**Entregas** · Ambos · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-FUL-001_Fulfillment_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-FUL-01 | Asignar |  | Equipo |  | `FUL-envio.bpmn` |
| P-FUL-02 | Salir |  | Repartidor |  | `FUL-envio.bpmn` |
| P-FUL-03 | Posición |  | Repartidor, sistema |  | `FUL-envio.bpmn` |
| P-FUL-04 | Entregar con código |  | Repartidor, cliente |  | `FUL-envio.bpmn` |
| P-FUL-05 | No entregado |  | Repartidor |  | `FUL-envio.bpmn` |
| P-FUL-07 | Pagar al repartidor |  | OWNER, ADMIN |  | `FUL-pago-repartidor.bpmn` |
| P-FUL-08 | Retención |  | Sistema |  | — |
| P-FUL-09 | Ver entregas |  | Equipo |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-FUL-01.V0 | Asignar |  | principal | El equipo asigna a Juan un envío LISTO | — |
| UC-FUL-01.V1 |  |  | error | Pedido de retiro → 400 «Este pedido se retira en el local…» | — |
| UC-FUL-01.V2 |  |  | error | estado no asignable → 409 | — |
| UC-FUL-01.V3 |  |  | error | persona inactiva o sin legajo aprobado → 400 | — |
| UC-FUL-01.V4 |  |  | error | otro lo cambió → 409 | — |
| UC-FUL-02.V0 | Reasignar |  | principal | Cambia a otro repartidor sin cambiar el código | — |
| UC-FUL-02.V1 |  |  | alternativa | Ídem | — |
| UC-FUL-03.V0 | Salir |  | principal | El repartidor toca «Salgo» | — |
| UC-FUL-03.V1 |  |  | error | Entrega de otro → 404 «Esa entrega no es tuya» | — |
| UC-FUL-03.V2 |  |  | error | paso viejo → 409 | — |
| UC-FUL-04.V0 | Posición |  | principal | El teléfono manda la posición | — |
| UC-FUL-04.V1 |  |  | alternativa | Más de una cada 5 s → se ignora | — |
| UC-FUL-04.V2 |  |  | alternativa | pedido no en camino → no se guarda | — |
| UC-FUL-05.V0 | Entregar |  | principal | El cliente dicta el código correcto | — |
| UC-FUL-05.V1 |  |  | error | Código incorrecto → 400 con intentos restantes | — |
| UC-FUL-05.V2 |  |  | error | 5 errores → 423 | — |
| UC-FUL-05.V3 |  |  | error | sin código → 409 | — |
| UC-FUL-06.V0 | No entregado |  | principal | Motivo de 3 a 200 caracteres | — |
| UC-FUL-07.V0 | Pagar al repartidor |  | principal | Se liquidan sus envíos ganados | — |
| UC-FUL-07.V1 |  |  | error | Nada para pagar → 409 «No hay envíos para pagarle.» | — |

<details><summary>Errores y validaciones de §17 (13)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-FUL-01 | error | 404 | Pedido inexistente o de otro negocio (al asignar) | «Pedido no encontrado» |  |
| ERR-FUL-02 | error | 400 | Pedido de retiro | «Este pedido se retira en el local: no lleva repartidor.» |  |
| ERR-FUL-03 | error | 409 | Estado no asignable | «Se asigna cuando el pedido está listo para salir.» |  |
| ERR-FUL-04 | error | 400 | Persona que no puede llevar | «Esa persona no puede llevar pedidos de este negocio.» |  |
| ERR-FUL-05 | error | 409 | Carrera al asignar | «El pedido cambió mientras lo asignabas.» |  |
| ERR-FUL-06 | error | 404 | Entrega de otro repartidor | «Esa entrega no es tuya» |  |
| ERR-FUL-07 | error | 409 | Paso viejo | «La entrega ya no está en ese paso. Actualizá la pantalla.» |  |
| ERR-FUL-08 | error | 409 | Pedido sin código | «Este pedido no tiene código de entrega.» |  |
| ERR-FUL-09 | error | 400 | Código incorrecto | Mensaje con los intentos que quedan |  |
| ERR-FUL-10 | error | 423 | Intentos agotados | «Se agotaron los intentos. Pedile al cliente que mire el código en su seguimiento, o marcá que no se pudo entregar.» |  |
| ERR-FUL-11 | error | 409 | Carrera al validar el código | «El código cambió mientras lo validabas. Intentá nuevamente.» |  |
| ERR-FUL-12 | error | 409 | Nada para pagar | «No hay envíos para pagarle.» |  |
| ERR-FUL-13 | error | 400 | DTO inválido | Código: 4 dígitos; motivo: 3 a 200 caracteres; posición: latitud y longitud válidas; `usuarioId` uuid |  |

</details>

### M22

**Process Intelligence** · Panel · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-PI-001_Process_Intelligence_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-PI-01 | Control de integridad | El Owner (hoy) o un horario (D-PI-01) → JSON por negocio, CSV opcionales, código de salida |  | EXISTENTE |  |
| P-PI-01.1 | Armar el log de pedidos | P-PI-01 → `OrderEvent[]` |  | EXISTENTE |  |
| P-PI-01.2 | Armar el log de caja | P-PI-01 → `CashEvent[]` y variantes |  | EXISTENTE |  |
| P-PI-01.3 | Armar el log de ventas | P-PI-01 → `SalesEvent[]` y variantes |  | EXISTENTE |  |
| P-PI-01.4 | Armar el log de pagos | P-PI-01 → `PaymentsEvent[]` y variantes |  | EXISTENTE |  |
| P-PI-01.5 | Verificar invariantes | P-PI-01 → `Violation[]` |  | EXISTENTE |  |
| P-PI-02 | Consumir el outbox | Evento nuevo → Log incremental |  | PROPUESTO |  |
| P-PI-03 | Calcular métricas | Horario → Métricas por proceso y ventana |  | PROPUESTO |  |
| P-PI-04 | Proponer recomendación | Hallazgo → Recomendación pendiente de aprobación |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-PI-01.V0 | Verificar que la operación cierra |  | principal | Corre el control; todo da 0 | — |
| CU-PI-01.V1 |  |  | error | Una invariante falla: el JSON trae `detalle` con el id y la explicación | — |
| CU-PI-02.V0 | Exportar a una herramienta de Process Mining |  | principal | Pide `--log`; importa el CSV (caso, actividad, hora) | — |
| CU-PI-02.V1 |  |  | alternativa | Proceso sin casos: CSV solo con encabezado | — |
| CU-PI-03.V0 | Ver cómo corren mis pedidos |  | principal | Ve variantes y tiempos con la cantidad de casos | — |
| CU-PI-03.V1 |  |  | alternativa | Pocos casos: aviso de muestra chica (PROPUESTO) | — |
| CU-PI-04.V0 | Atender un hallazgo |  | principal | Lee la explicación y acepta o descarta la recomendación | — |
| CU-PI-04.V1 |  |  | permiso | Sin permiso: no la ve (PROPUESTO) | — |

### M23

**Organización (equipo y legajo)** · Panel · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-ORG-001_Organization_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-ORG-01 | Completar mi legajo |  | Colaborador |  | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-02 | Subir documentos |  | Colaborador |  | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-03 | Verificar identidad |  | Sistema |  | `ORG-identidad-arca.bpmn` |
| P-ORG-04 | Aprobar |  | USERS_MANAGE |  | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-05 | Rechazar |  | USERS_MANAGE |  | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-06 | Pendientes y descarga |  | USERS_MANAGE |  | — |
| P-ORG-07 | Bloquear la operación |  | Sistema |  | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-08 | Gestionar el equipo |  | USERS_MANAGE |  | `IAM-equipo.bpmn` (SSD-IAM-001) |
| P-ORG-09 | PIN de caja |  | Colaborador |  | — |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-ORG-01.V0 | Una vendedora nueva completa su legajo |  | principal | Datos y dos constancias | — |
| UC-ORG-01.V1 |  |  | error | Archivo de más de 10 MB → rechazado | — |
| UC-ORG-02.V0 | Intenta vender antes de la aprobación |  | principal | — | — |
| UC-ORG-02.V1 |  |  | permiso | 403 «Tu legajo todavía no fue aprobado…» | — |
| UC-ORG-03.V0 | El dueño aprueba |  | principal | Ya opera | — |
| UC-ORG-03.V1 |  |  | alternativa | Faltan campos → lista de faltantes | — |
| UC-ORG-04.V0 | El dueño rechaza con motivo |  | principal | Ve el motivo y corrige | — |
| UC-ORG-04.V1 |  |  | error | Rechazar al Owner → 400 | — |
| UC-ORG-05.V0 | ARCA no responde |  | principal | Queda pendiente y se reintenta | — |
| UC-ORG-05.V1 |  |  | alternativa | El DNI cambió mientras tanto → se descarta el resultado viejo | — |
| UC-ORG-06.V0 | La constancia vence |  | principal | — | — |
| UC-ORG-06.V1 |  |  | alternativa | Hoy nadie avisa (D-ORG-02) | — |

<details><summary>Errores y validaciones de §17 (8)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-ORG-01 | error | 403 | Operar con legajo pendiente | «Tu legajo todavía no fue aprobado por el dueño — completalo y esperá la aprobación antes de operar.» |  |
| ERR-ORG-02 | error | 403 | Operar con legajo rechazado | «Tu legajo fue rechazado — revisá el motivo en Mi legajo, corregilo y esperá la aprobación.» |  |
| ERR-ORG-03 | error | 400 | Formato de documento | «Formato de archivo no permitido — solo PDF, JPG o PNG.» |  |
| ERR-ORG-04 | error | 413 o 400 | Documento de más de 10 MB | Del interceptor |  |
| ERR-ORG-05 | error | 404 | Legajo, usuario o documento de otro negocio | «Legajo no encontrado» · «Usuario no encontrado» · «Documento no encontrado» |  |
| ERR-ORG-06 | error | 200 | Aprobar incompleto | `{ aprobado: false, faltantes: [...] }` |  |
| ERR-ORG-07 | error | 400 | Rechazar al Owner | «El legajo del Owner no se rechaza» |  |
| ERR-ORG-08 | error | 400 | Rechazar uno que no espera | «Solo se rechaza un legajo que está esperando aprobación» |  |

</details>

### M24

**N5 Liquidaciones de la Red** · Ambos · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-STL-001_Liquidaciones_Red_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-STL-01, 02 | Armar y cerrar la liquidación |  |  |  | `STL-armado-y-cierre.bpmn` |
| P-STL-03 | Pagar y confirmar |  |  |  | `STL-pago-y-confirmacion.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-STL-01.V0 | Acuerdo fijo cumplido |  | principal | Línea por el monto acordado en el mes del cumplimiento | — |
| CU-STL-01.V1 |  |  | alternativa | Acuerdo «a convenir»: línea sin monto que el comercio completa | — |
| CU-STL-02.V0 | Acuerdo por venta |  | principal | Línea por el porcentaje del monto neto atribuido del mes | — |
| CU-STL-02.V1 |  |  | alternativa | Reversión de un mes ya cerrado: línea negativa en el mes abierto | — |
| CU-STL-03.V0 | Pagar |  | principal | Comercio marca pagado con referencia | — |
| CU-STL-03.V1 |  |  | alternativa | Monto pagado distinto: queda la diferencia como saldo | — |
| CU-STL-04.V0 | Confirmar |  | principal | Creador confirma; PAGADA_CONFIRMADA | — |
| CU-STL-04.V1 |  |  | alternativa | No recibido: EN_DISPUTA y se abre el chat | — |
| CU-STL-05.V0 | Ajuste manual |  | principal | El comercio agrega una línea con motivo | — |
| CU-STL-05.V1 |  |  | alternativa | El creador la ve antes de confirmar | — |

### M25

**N6 Social** · App Cliente · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-SOC-001_Social_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-SOC-02 | Publicar con etiquetas |  |  |  | `SOC-publicar.bpmn` |
| P-SOC-04 | Denuncia y moderación |  |  |  | `SOC-denuncia-y-moderacion.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-SOC-01.V0 | Seguir |  | principal | Sigue; el contador sube | — |
| CU-SOC-01.V1 |  |  | alternativa | Seguido privado: no aparece en la búsqueda | — |
| CU-SOC-02.V0 | Publicar |  | principal | Publicación visible en el perfil y en el feed de seguidores | — |
| CU-SOC-02.V1 |  |  | alternativa | Perfil privado: se ofrece publicarlo | — |
| CU-SOC-03.V0 | Etiquetar |  | principal | Elige un producto de una tienda | — |
| CU-SOC-03.V1 |  |  | alternativa | Producto despublicado después: la etiqueta se oculta | — |
| CU-SOC-04.V0 | Comentar |  | principal | Comentario visible | — |
| CU-SOC-04.V1 |  |  | alternativa | El autor de la publicación lo borra | — |
| CU-SOC-05.V0 | Fueguito |  | principal | Uno por persona | — |
| CU-SOC-05.V1 |  |  | alternativa | Tocar otra vez lo quita | — |
| CU-SOC-06.V0 | Denunciar |  | principal | La plataforma recibe la denuncia | — |
| CU-SOC-06.V1 |  |  | idempotencia | Denuncia repetida de la misma persona: se ignora | — |

### M26

**Descubrimiento en Explorer** · App Cliente · P2 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-EXP-RED-001_Descubrimiento_Red_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-EXP-01 | Buscar en la Red |  |  |  | `EXP-buscar-en-la-red.bpmn` |
| P-EXP-02, 03 | Abrir y seguir |  |  |  | `EXP-abrir-y-seguir.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-EXP-01.V0 | Buscar «juana cocina» |  | principal | Aparece @juana.cocina | — |
| CU-EXP-01.V1 |  |  | alternativa | Perfil privado: no aparece | — |
| CU-EXP-02.V0 | Buscar «fotografía Rosario» |  | principal | Creadores del rubro en la zona | — |
| CU-EXP-02.V1 |  |  | alternativa | Sin resultados: sugerencias de rubros | — |
| CU-EXP-03.V0 | Buscar una publicación |  | principal | Publicaciones con ese texto o producto | — |
| CU-EXP-03.V1 |  |  | alternativa | Social sin construir: la tab no se muestra | — |
| CU-EXP-04.V0 | Abrir un perfil |  | principal | Perfil público EXISTENTE | — |
| CU-EXP-04.V1 |  |  | error | Perfil ocultado mientras tanto: 404 | — |

### M27

**Reportes** · Panel · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-RPT-001_Reporting_Analytics_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-RPT-01 | Resumen del período | Abrir Reportes → Totales, comparación, series y alertas |  | EXISTENTE |  |
| P-RPT-01.1 | Validar el período | P-RPT-01 → Rango [desde, hasta+1) en hora de Argentina, máx. 366 días |  | EXISTENTE |  |
| P-RPT-01.2 | Indicadores del mostrador | P-RPT-01 → `proceso` y `alertas` |  | EXISTENTE |  |
| P-RPT-02 | Lista de auditoría | Abrir Auditoría → Página de 50 |  | EXISTENTE |  |
| P-RPT-02.1 | Detalle | Abrir una entrada → Cambios campo por campo |  | EXISTENTE |  |
| P-RPT-03 | Descarga de auditoría | Botón del Owner → CSV |  | EXISTENTE |  |
| P-RPT-04 | Retención | Horario → Borrado de más de 5 años |  | EXISTENTE sin programar |  |
| P-RPT-05 | Descarga del resumen | Botón → CSV |  | PROPUESTO |  |
| P-RPT-06 | Reportes de operación | Pestaña → Resumen por dominio |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-RPT-01.V0 | Ver cómo fue la semana |  | principal | Elige «7 días» y ve neto, ticket y comparación | — |
| CU-RPT-01.V1 |  |  | error | Fechas inválidas: «Las fechas van como AAAA-MM-DD.» | — |
| CU-RPT-01.V2 |  |  | error | más de 366 días: rechazo | — |
| CU-RPT-02.V0 | Ver por qué medio entró la plata |  | principal | Ve «Cobrado por medio de pago» sin el crédito de cambio | — |
| CU-RPT-02.V1 |  |  | alternativa | Sin cobros: lista vacía | — |
| CU-RPT-03.V0 | Encontrar quién cambió un precio |  | principal | Filtra el tema «Productos y precios» y abre la entrada | — |
| CU-RPT-03.V1 |  |  | alternativa | Admin: solo ve lo suyo | — |
| CU-RPT-04.V0 | Llevarse la auditoría a Excel |  | principal | Descarga el CSV | — |
| CU-RPT-04.V1 |  |  | alternativa | Más de 5.000 filas: se corta y avisa (`X-Recortado`) | — |
| CU-RPT-05.V0 | Ver alertas del mostrador |  | principal | Ve «Se anuló el 8 % de las ventas…» | — |
| CU-RPT-05.V1 |  |  | alternativa | Poco volumen: sin alertas | — |

### M28

**Facturación y fiscal** · Panel · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-BIL-001_Billing_Fiscal_Documents_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-BIL-00 | Marcar sin comprobante | Venta creada → `PENDIENTE` |  | EXISTENTE |  |
| P-BIL-01 | Configurar emisor | Owner → Perfil y puntos de venta |  | PROPUESTO |  |
| P-BIL-02 | Emitir | Venta reconocida o pedido manual → Comprobante autorizado |  | PROPUESTO |  |
| P-BIL-02.1 | Determinar clase | P-BIL-02 → A, B o C |  | PROPUESTO |  |
| P-BIL-02.2 | Numerar y pedir CAE | P-BIL-02 → CAE o rechazo |  | PROPUESTO |  |
| P-BIL-03 | Conciliar | Corte → Estado cierto |  | PROPUESTO |  |
| P-BIL-04 | Nota de crédito | Devolución o corrección → NC autorizada |  | PROPUESTO |  |
| P-BIL-05 | Documento previo | Pedido del negocio → Facturado o anulado |  | PROPUESTO |  |
| P-BIL-06 | Lote de pendientes | Activar Billing → Ventas emitidas o sin corresponder |  | PROPUESTO |  |
| P-BIL-07 | Entregar PDF | Autorización → Cliente con su comprobante |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-BIL-01.V0 | Facturar una venta de mostrador a consumidor final |  | principal | Clase B o C, receptor 99 si está bajo el umbral, CAE en segundos | — |
| CU-BIL-01.V1 |  |  | idempotencia | ARCA caído: queda pendiente y reintenta | — |
| CU-BIL-02.V0 | Facturar a un responsable inscripto |  | principal | Clase A con CUIT y condición del receptor válidas | — |
| CU-BIL-02.V1 |  |  | error | Condición inválida para la clase: se rechaza antes de ARCA | — |
| CU-BIL-03.V0 | Corregir una factura |  | principal | Nota de crédito asociada | — |
| CU-BIL-03.V1 |  |  | error | Supera el saldo: rechazo | — |
| CU-BIL-04.V0 | Emitir las ventas pendientes |  | principal | Lote desde la bandeja | — |
| CU-BIL-04.V1 |  |  | alternativa | Venta que no lleva factura: `NO_CORRESPONDE` con motivo | — |
| CU-BIL-05.V0 | Presupuestar |  | principal | Documento previo con leyenda | — |
| CU-BIL-05.V1 |  |  | alternativa | Anular con venta: no se permite | — |
| CU-BIL-05.V2 |  |  | alternativa | se factura y se hace NC | — |

### M29

**Plataforma (admin)** · Plataforma · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-PLT-001_Platform_Administration_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-PLT-01 | Métricas y salud | Administrador → Agregados |  | EXISTENTE |  |
| P-PLT-02 | Ver negocio | Administrador → Detalle y auditoría |  | EXISTENTE |  |
| P-PLT-03 | Alta | Administrador con MFA → Negocio |  | EXISTENTE |  |
| P-PLT-04 | Roles | Administrador → Rol del negocio |  | EXISTENTE |  |
| P-PLT-05 | Pedidos a Wapsell | Owner → Respuesta |  | EXISTENTE |  |
| P-PLT-06 | Diseño | Administrador → Tokens publicados |  | EXISTENTE |  |
| P-PLT-07 | Desarrollo | Equipo → Tickets y releases |  | EXISTENTE |  |
| P-PLT-08..10 | Suspender, plan, soporte | — → — |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-PLT-01.V0 | Ver qué negocio necesita ayuda |  | principal | Salud ordenada por gravedad | — |
| CU-PLT-01.V1 |  |  | alternativa | Sin alertas | — |
| CU-PLT-02.V0 | Dar de alta un cliente asistido |  | principal | Alta con MFA | — |
| CU-PLT-02.V1 |  |  | error | Sin MFA: 423 | — |
| CU-PLT-03.V0 | Pedir un rol nuevo |  | principal | Pedido a Wapsell | — |
| CU-PLT-03.V1 |  |  | alternativa | Ya hay uno abierto (A verificar) | — |
| CU-PLT-04.V0 | Cambiar el color de la marca de Wapsell |  | principal | Borrador, contraste, publicar | — |
| CU-PLT-04.V1 |  |  | error | Contraste insuficiente: no publica | — |
| CU-PLT-05.V0 | Entrar sin estar en la lista |  | principal | 403 | — |

### M30

**Negocios (tenancy)** · Plataforma · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-TEN-001_Business_Tenancy_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-TEN-01 | Alta pública | Persona → Negocio con Owner |  | EXISTENTE |  |
| P-TEN-02 | Alta desde la plataforma | Administrador → Negocio con Owner |  | EXISTENTE |  |
| P-TEN-03 | Resolver contexto | Cada pedido a la API → `businessId` y rol |  | EXISTENTE |  |
| P-TEN-04.1 | Contacto y tienda | Owner → `configuracion.negocio`, `tienda` |  | EXISTENTE |  |
| P-TEN-04.2 | Descuentos por medio | Owner o Admin → `configuracion.precios` |  | EXISTENTE |  |
| P-TEN-04.3 | Ubicación | Owner → `configuracion.ubicacion` con Georef |  | EXISTENTE |  |
| P-TEN-04.4 | Envíos | Owner → `configuracion.envios` |  | EXISTENTE |  |
| P-TEN-04.5 | Marca | Owner → `configuracion.marca` y logo |  | EXISTENTE |  |
| P-TEN-05 | Pausa de pedidos | Equipo → `pedidosPausadosHasta` |  | EXISTENTE |  |
| P-TEN-06, 07, 08, 09 | Suspender, cerrar, elegir, horario | — → — |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-TEN-01.V0 | Abrir mi negocio |  | principal | Registra, recibe el link, crea su contraseña y entra | — |
| CU-TEN-01.V1 |  |  | error | Nombre o email ya usados: rechazo | — |
| CU-TEN-01.V2 |  |  | error | más de 20 altas por hora: 429 | — |
| CU-TEN-02.V0 | Poner la dirección |  | principal | Busca en Georef y elige | — |
| CU-TEN-02.V1 |  |  | alternativa | Sin resultados: carga manual (A verificar) | — |
| CU-TEN-03.V0 | Configurar el envío |  | principal | Radio y tarifa (OR-B4-054) | — |
| CU-TEN-03.V1 |  |  | alternativa | Sin ubicación: no hay envío | — |
| CU-TEN-04.V0 | Cambiar la marca |  | principal | Paleta, logo generado o subido (hasta 2 MB), pie | — |
| CU-TEN-04.V1 |  |  | error | Archivo grande: rechazo | — |
| CU-TEN-05.V0 | Trabajar en mi negocio |  | principal | La API sabe su negocio sin que lo elija | — |
| CU-TEN-05.V1 |  |  | error | Dos membresías activas: falla | — |

### M31

**Integraciones** · Panel · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-INT-001_Integrations_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-INT-01 | Conectar Mercado Pago | Owner → Cuenta conectada |  | EXISTENTE |  |
| P-INT-01.1 | Desconectar | Owner → Tokens borrados |  | EXISTENTE |  |
| P-INT-02 | Aviso de pago | Mercado Pago → Pago leído y checkout cerrado |  | EXISTENTE |  |
| P-INT-03 | ARCA | Otro dominio → Respuesta o `unavailable` |  | EXISTENTE |  |
| P-INT-04 | Correo | Otro dominio → Enviado por el primer proveedor que responde |  | EXISTENTE |  |
| P-INT-05 | Georef | Owner → Candidatos |  | EXISTENTE |  |
| P-INT-06 | Tareas | Reloj → Trabajo hecho |  | EXISTENTE |  |
| P-INT-07, 08 | WSFEv1, salud | — → — |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-INT-01.V0 | Cobrar online |  | principal | Conecta su cuenta y la tienda cobra | — |
| CU-INT-01.V1 |  |  | aislamiento | Cuenta ya usada en otro negocio: rechazo | — |
| CU-INT-02.V0 | Mercado Pago avisa un pago |  | principal | Se cierra el checkout una vez | — |
| CU-INT-02.V1 |  |  | error | Firma inválida: se ignora | — |
| CU-INT-02.V2 |  |  | alternativa | cuenta desconocida: se registra en el log | — |
| CU-INT-03.V0 | Validar el CUIT |  | principal | ARCA lo confirma | — |
| CU-INT-03.V1 |  |  | idempotencia | ARCA no responde: `PENDIENTE` y reintento | — |
| CU-INT-04.V0 | Mandar un correo |  | principal | Resend lo envía | — |
| CU-INT-04.V1 |  |  | error | Falla: SendGrid | — |
| CU-INT-04.V2 |  |  | error | falla: SES | — |

### M32

**Workflow / BPM** · Panel · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-BPM-001_Workflow_BPM_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-BPM-01, 02, 03 | Validar perfil, publicar, activar en sombra, pasar a `ON`, volver a sombra |  |  |  | `BPM-publicar-y-activar.bpmn` |
| P-BPM-04, 05, 06 | Reclamar job, ejecutar capacidad, registrar historial, reintentar, abrir incidente |  |  |  | `BPM-avance-e-incidente.bpmn` |
| P-BPM-X1 | Procesos de negocio a orquestar: PR-01 a PR-16 del mapa F1; orden propuesto PR-01 + PR-09, PR-02, PR-03 y PR-05, PR-04 y PR-13 |  |  |  | F1 §4 |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-BPM-01.V0 | El admin de plataforma sube una versión TO-BE de PR-01 |  | principal | Nueva `DevProcesoVersion` (EXISTENTE) | — |
| CU-BPM-02.V0 | La publica con un gateway paralelo |  | principal | Rechazo: fuera del perfil | — |
| CU-BPM-03.V0 | Activa PR-01 en sombra para un negocio piloto |  | principal | Cada pedido se compara; los desvíos aparecen como incidentes | — |
| CU-BPM-04.V0 | Un reembolso de Mercado Pago falla 5 veces |  | principal | Incidente visible, no un estado terminal mudo | — |
| CU-BPM-05.V0 | El servidor cae a mitad de un paso |  | principal | Al volver, el job con lease vencido se retoma sin duplicar efectos | — |
| CU-BPM-06.V0 | Se publica una versión nueva con instancias en curso |  | principal | Las instancias terminan con la versión con la que arrancaron | — |

### M33

**Contabilidad** · Panel · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SPEC-ACC-001_Accounting_v0.1.md` + SSD-CTA-001 §7, §8, §10 y §11 (cuenta corriente: reglas para fiar, OR-B4-082; sin catálogo §13)

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-ACC-01 | Exportación mensual | Owner o contador → Archivos |  | PROPUESTO |  |
| P-ACC-02 | Asiento automático | Hecho confirmado → Asiento |  | PROPUESTO |  |
| P-ACC-03 | Cierre | Owner → Período cerrado |  | PROPUESTO |  |
| P-ACC-04 | Reversa | Corrección → Asiento compensatorio |  | PROPUESTO |  |
| P-ACC-05 | Deuda del cliente | Consulta → Saldo |  | PROPUESTO |  |
| PR-CTA-01 | Saber cómo paga y cuánto puede llevar | GET /cuenta-corriente y /cuenta-corriente/:clienteId; se calcula, no se guarda (BR-CTA-001) |  | PROGRAMADO |  |
| PR-CTA-02 | Vender fiado con reglas | POST /ventas con «Lo paga después» y autorizarFiado |  | PROGRAMADO (reglas apagadas por defecto, D-CTA-01 A) | `CTA-vender-fiado.bpmn` |
| PR-CTA-03 | Decidir a mano por una persona | PUT /cuenta-corriente/:clienteId/credito: suspender o tope a mano, con motivo |  | PROGRAMADO |  |
| PR-CTA-04 | Arreglar en cuotas | POST /cuenta-corriente/:clienteId/acuerdos y …/anular |  | PROGRAMADO | `CTA-arreglo-en-cuotas.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-ACC-01.V0 | Mandar el mes al contador |  | principal | Descarga un archivo por libro | — |
| CU-ACC-01.V1 |  |  | alternativa | Mes abierto: avisa que puede cambiar | — |
| CU-ACC-02.V0 | Ver cuánto me debe un cliente |  | principal | Suma de sus ventas con saldo | — |
| CU-ACC-02.V1 |  |  | alternativa | Sin deuda: 0 | — |
| CU-ACC-03.V0 | Cerrar marzo |  | principal | Marzo cerrado | — |
| CU-ACC-03.V1 |  |  | alternativa | Hay ventas sin comprobante: aviso | — |
| CU-ACC-04.V0 | Corregir un asiento |  | principal | Reversa y asiento nuevo | — |
| CU-ACC-04.V1 |  |  | alternativa | Período cerrado: va al período abierto | — |
| UC-CTA-01.V0 | Calcular cuánto puede llevar | PR-CTA-01 | principal | Buen pagador (70 % o más): tope igual a lo que paga cada vez, menos lo que debe (BR-CTA-002) | — |
| UC-CTA-01.V1 |  |  | alternativa | Paga una parte (35 % a 70 %): puede llevar lo que pagó desde la última vez (BR-CTA-003) | — |
| UC-CTA-01.V2 |  |  | alternativa | Paga poco (menos de 35 %): paga en el momento (BR-CTA-004) | — |
| UC-CTA-01.V3 |  |  | alternativa | Pocos datos (menos de 5 deudas contadas): sin grupo ni tope (BR-CTA-006) | — |
| UC-CTA-01.V4 |  |  | alternativa | Deuda sin pagos de menos de 30 días: todavía no cuenta (BR-CTA-007) | — |
| UC-CTA-01.V5 |  |  | alternativa | Suspendido o tope a mano: gana lo decidido a mano (BR-CTA-008) | — |
| UC-CTA-02.V0 | Vender fiado | PR-CTA-02 | principal | La regla lo permite: la venta se guarda | — |
| UC-CTA-02.V1 |  |  | error | Cliente suspendido → 422 FIADO_SUSPENDIDO | — |
| UC-CTA-02.V2 |  |  | error | Se pasa del disponible → 422 FIADO_SUPERA_DISPONIBLE | — |
| UC-CTA-02.V3 |  |  | alternativa | Dueño o Administrador marca «Fiarle igual» → se guarda y queda en la auditoría (BR-CTA-010) | — |
| UC-CTA-02.V4 |  |  | alternativa | Reglas apagadas: se muestra el consejo y no frena (BR-CTA-009) | — |
| UC-CTA-02.V5 |  |  | alternativa | Paga en el momento o es un cambio por devolución: no pasa por las reglas (BR-CTA-011) | — |
| UC-CTA-02.V6 |  |  | alternativa | La cuenta no carga en pantalla: la venta sigue y la API controla igual | — |
| UC-CTA-02.V7 |  |  | permiso | Sin permiso para autorizar → 403 | — |
| UC-CTA-03.V0 | Suspender o poner un tope a mano | PR-CTA-03 | principal | Queda guardado con motivo y manda sobre las reglas | — |
| UC-CTA-03.V1 |  |  | alternativa | Sin motivo → MOTIVO_REQUERIDO | — |
| UC-CTA-03.V2 |  |  | alternativa | Tope 0: nunca se le fía | — |
| UC-CTA-03.V3 |  |  | alternativa | Pagar todo no saca la suspensión (BR-CTA-005) | — |
| UC-CTA-04.V0 | Arreglar en cuotas | PR-CTA-04 | principal | Arreglo de 1 a 60 cuotas sin interés; las cuotas se cubren solas con los pagos (BR-CTA-012, BR-CTA-013) | — |
| UC-CTA-04.V1 |  |  | alternativa | Supera lo que debe → ACUERDO_EXCEDE_DEUDA | — |
| UC-CTA-04.V2 |  |  | alternativa | Ya tiene uno vigente → ACUERDO_VIGENTE | — |
| UC-CTA-04.V3 |  |  | error | Fecha pasada o inválida → FECHA_PASADA / FECHA_INVALIDA | — |
| UC-CTA-04.V4 |  |  | alternativa | Anular uno inexistente → ACUERDO_NO_ENCONTRADO; uno ya anulado → ACUERDO_ANULADO | — |

### M34

**N7 Reputación** · Ambos · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-REP-001_Reputacion_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-REP-02 | Opinar de un creador al cerrar el acuerdo |  |  |  | `REP-opinion-profesional.bpmn` |
| P-REP-03, 04 | Responder y denunciar |  |  |  | `REP-respuesta-y-denuncia.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-REP-01.V0 | Comprador valora |  | principal | AS-IS | — |
| CU-REP-01.V1 |  |  | error | Pedido no entregado: rechazado (AS-IS) | — |
| CU-REP-02.V0 | Comercio opina de un creador |  | principal | Opinión visible en la vidriera | — |
| CU-REP-02.V1 |  |  | alternativa | Acuerdo cancelado antes de empezar: no se opina | — |
| CU-REP-03.V0 | Ver la vidriera |  | principal | Estrellas, cantidad y acuerdos cumplidos | — |
| CU-REP-03.V1 |  |  | alternativa | Menos de 3 opiniones: «Pocas opiniones todavía» (D-REP-03) | — |
| CU-REP-04.V0 | Creador responde |  | principal | Respuesta debajo de la opinión | — |
| CU-REP-04.V1 |  |  | error | Ya respondió: 409 | — |
| CU-REP-05.V0 | Denunciar una opinión |  | principal | La plataforma revisa | — |

### M35

**N10 Impulsa** · Ambos · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-BST-001_Impulsa_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-BST-02, 03 | Publicar e inscribirse |  |  |  | `BST-publicar-e-inscribirse.bpmn` |
| P-BST-04, 05 | Competir, cerrar y premiar |  |  |  | `BST-cierre-y-premios.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-BST-01.V0 | Crear desafío |  | principal | Borrador con métrica, período, premios y bases | — |
| CU-BST-01.V1 |  |  | error | Bases rechazadas por plataforma: vuelve a borrador con motivo | — |
| CU-BST-02.V0 | Inscribirse |  | principal | El creador acepta y aparece en el tablero | — |
| CU-BST-02.V1 |  |  | alternativa | Sin código de atribución con el sponsor: se le propone uno | — |
| CU-BST-03.V0 | Ver posición |  | principal | Posición propia y los primeros 10 por alias | — |
| CU-BST-04.V0 | Cerrar |  | principal | Termina el período, 14 días de revisión, ganadores | — |
| CU-BST-04.V1 |  |  | alternativa | Empate: gana quien llegó antes | — |
| CU-BST-05.V0 | Premio en dinero |  | principal | Línea PREMIO en Liquidaciones | — |
| CU-BST-06.V0 | Premio en cupón |  | principal | Cupón del sponsor a nombre del creador | — |

### M36

**Event logs de la Red** · Panel · P3 · Fuente: SPEC-PI-001 (P-PI-05, D-PI-09 A) y la §28 de cada SSD de la Red

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-PI-05 | Alta del event log de un proceso de la Red | Cada módulo agrega su event log y su bandera al comando de integridad (patrón RED-000 §14) |  | NOT_STARTED (ningún módulo de la Red emite event log) |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-PIR-01.V0 | Un módulo de la Red suma su event log | P-PI-05 | principal | El comando de integridad incluye el log con su bandera encendida | — |
| UC-PIR-01.V1 |  |  | alternativa | Bandera apagada → el log no se arma ni se informa | — |
| UC-PIR-01.V2 |  |  | alternativa | Módulo sin datos en la ventana → log vacío, sin violaciones | — |

### M37

**Cupones de creador y premios** · Ambos · P3 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-OFF-LOY-RED-001_Cupones_y_Premios_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-OFL-01, 02 | Cupón de creador |  |  |  | `OFL-cupon-de-creador.bpmn` |
| P-OFL-03 | Premio en cupón |  |  |  | `OFL-premio-en-cupon.bpmn` |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| CU-OFL-01.V0 | Vincular |  | principal | Oferta del 10 % vinculada al código JUANA10 | — |
| CU-OFL-01.V1 |  |  | error | Código pausado o en baja: no se puede vincular | — |
| CU-OFL-02.V0 | Comprar con código |  | principal | La línea paga el menor precio; si gana el cupón, origen CUPON_CREADOR | — |
| CU-OFL-02.V1 |  |  | alternativa | Otra oferta da mejor precio: gana esa, y el código igual se atribuye | — |
| CU-OFL-03.V0 | Límite de usos |  | principal | Al llegar al tope, el cupón deja de dar descuento | — |
| CU-OFL-03.V1 |  |  | alternativa | El código sigue midiendo | — |
| CU-OFL-04.V0 | Premio |  | principal | La ganadora recibe un cupón personal | — |
| CU-OFL-04.V1 |  |  | alternativa | Otro comprador lo intenta usar: no aplica | — |

### M38

**Smart Inventory Vision (conteo por CCTV y visión clásica)** · Panel · P2 · Fuente: WAP-INV-CV-001 §8.1 y §8.2 (iniciativa v0.1, TO-BE, sin SSD aprobado)

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-CV-01 | Conteo automatizado por cámara | Conectar cámara · capturar · detectar · contar · evento · registrar |  | PROPUESTO (TO-BE) |  |
| P-CV-02 | Conciliación con el stock teórico | Stock teórico · observado · diferencias · validación humana · movimientos por el mecanismo existente |  | PROPUESTO (TO-BE) |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-CV-01.V0 | Conteo por cámara | P-CV-01 | principal | Conteo válido → evento y registro en inventario | — |
| UC-CV-01.V1 |  |  | error | Cámara sin conexión → se registra el error y se reintenta | — |
| UC-CV-01.V2 |  |  | alternativa | Resultado no válido → pide revisión humana antes del evento | — |
| UC-CV-02.V0 | Conciliar | P-CV-02 | principal | Diferencias aprobadas → movimientos de stock con auditoría | — |
| UC-CV-02.V1 |  |  | error | Diferencia rechazada → no mueve stock | — |
| UC-CV-02.V2 |  |  | alternativa | SKU sin asociación válida → no se agrupa ni se concilia | — |

### M39

**Alta rápida de productos (foto, sugerencia, código y QR)** · Panel · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-CAT-ALTA-001_Alta_Rapida_Productos_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-ALTA-01a | Buscar por código |  | Owner/Admin |  |  |
| P-ALTA-01b | Sugerir por foto (IA) |  | Owner/Admin, Sistema |  |  |
| P-ALTA-01c | Crear categoría sugerida |  | Owner/Admin |  |  |
| P-ALTA-01d | Guardar el alta |  | Owner/Admin |  |  |
| P-ALTA-01e | Imprimir etiqueta |  | Owner/Admin |  |  |
| P-ALTA-02 | Configurar cupo IA |  | Plataforma |  |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-ALTA-01.V0 | Gaseosa con EAN que está en el catálogo base |  | principal | Sin IA: título, marca, categoría y «Contenido: 1,5 L» precargados; la persona aprueba | — |
| UC-ALTA-02.V0 | Vino con EAN que no está en el catálogo base pero sí en Open Food Facts |  | principal | Título y contenido de OFF; la categoría se mapea a la del negocio o se propone crear «Vinos» | — |
| UC-ALTA-03.V0 | Producto artesanal sin código |  | principal | IA con la foto: «Dulce de leche artesanal 450 g · Almacén › Dulces · Peso: 450 g»; QR Wapsell prendido por defecto | — |
| UC-ALTA-04.V0 | El EAN ya es de otro producto del negocio |  | principal | «Ese código ya es de «X»» con enlace; no se crea duplicado (BR-CAT-010) | — |
| UC-ALTA-05.V0 | Sin cupo de IA este mes |  | principal | «Llegaste a tus N sugerencias del mes»; el alta sigue a mano | — |
| UC-ALTA-06.V0 | El proveedor de IA tarda o falla |  | principal | A los 20 s: «No pudimos leer la etiqueta. Completá los datos.»; no consume cupo | — |
| UC-ALTA-07.V0 | La foto no es de un producto (una persona, un paisaje) |  | principal | La IA devuelve sin datos; «No encontramos una etiqueta en la foto» | — |
| UC-ALTA-08.V0 | La persona corrige la categoría sugerida |  | principal | Se guarda lo corregido; se registra «corregido» para medir aciertos | — |
| UC-ALTA-09.V0 | El celular está sin señal al guardar |  | principal | Error de red; los datos quedan en la pantalla para reintentar con la misma clave (no se duplica) | — |
| UC-ALTA-10.V0 | Un Gestor de stock abre la pestaña |  | principal | No ve el card (D-CAT-09 A) | — |

<details><summary>Errores y validaciones de §17 (6)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-CAT-ALTA-01 | error | 400 | Foto que no es imagen o > 5 MB | «Subí una foto JPG, PNG o WebP de hasta 5 MB.» |  |
| ERR-CAT-ALTA-02 | error | 409 | Código ya usado | «Ese código ya es de «X».» (+ enlace) |  |
| ERR-CAT-ALTA-03 | error | 400 | Validaciones de P-CAT-01 | Las mismas de hoy |  |
| ERR-CAT-ALTA-04 | error | 429 `CUPO_IA_AGOTADO` | Sin cupo | «Llegaste a tus N sugerencias con IA de este mes. Completá los datos a mano.» |  |
| ERR-CAT-ALTA-05 | error | 200 `fuente=NINGUNA` | IA sin datos o caída | «No pudimos leer la etiqueta. Completá los datos.» (no es error) |  |
| ERR-CAT-ALTA-06 | error | 403 | Sin permiso de alta | «No tenés permiso para crear productos.» |  |

</details>

### M40

**Carga desde documentos del proveedor (foto de la factura → compra, control y stock)** · Panel · P1 · Fuente: `docs\WAPSELL-DOCUMENTATION\06-SPECIFICATIONS\DRAFTS\DOMAIN-SPECS\SSD-PROC-DOC-001_Carga_Desde_Documentos_v0.1.md`

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| PR-DOC-01 | Capturar el documento | Foto (una o varias hojas), QR de ARCA, detectar repetido |  |  |  |
| PR-DOC-02 | Leer los renglones | IA o a mano, normalizar números y cantidades, validar contra el total |  |  |  |
| PR-DOC-03 | Emparejar | Código del proveedor, EAN, catálogo base, sugerencia por nombre, producto nuevo |  |  |  |
| PR-DOC-04 | Controlar | Contra el pedido, faltantes, rechazos, precio distinto, renglones sin cargo |  |  |  |
| PR-DOC-05 | Confirmar | Productos nuevos, compra, recepción, documento, deuda, aprendizaje del proveedor |  |  |  |
| PR-DOC-06 | Crédito | Nota de crédito aplicada a una factura o a la cuenta del proveedor |  |  |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-DOC-01.V0 | Factura A con QR, todo llegó |  | principal | DMG 0002-00088604 | — |
| UC-DOC-02.V0 | Factura con faltante |  | principal | Córdobadrinks 0008-00010294: el Malbec no llegó, $546.678 → $513.600 | — |
| UC-DOC-03.V0 | Remito sin CUIT del proveedor |  | principal | Distribuidor de Fargo, Remito X 0001-00000850 | — |
| UC-DOC-04.V0 | Cantidades en bultos.unidades |  | principal | Junival 0005-00089818, Delinter 0008-00463227 | — |
| UC-DOC-05.V0 | Documento repetido |  | principal | Don Bosco 0012-00059393, dos fotos | — |
| UC-DOC-06.V0 | Documento de dos hojas |  | principal | Saffadi 0005-00080857 | — |
| UC-DOC-07.V0 | Producto nuevo |  | principal | Primer renglón de un proveedor nuevo | — |
| UC-DOC-08.V0 | Nota de crédito |  | principal | Impersur 0005-00002506 sobre la 42461 | — |
| UC-DOC-09.V0 | Factura sin CAE |  | principal | Impersur 42809 «SIN CAE … Bloqueado» | — |
| UC-DOC-10.V0 | Renglón con descuento negativo o sin cargo |  | principal | Córdobadrinks 8069 (−13,33 %), Impersur 39441 (0,01) | — |

<details><summary>Errores y validaciones de §17 (6)</summary>

| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |
|---|---|---|---|---|---|
| ERR-PROC-DOC-01 | error | `DOC_REPETIDO` | BR-DOC-002 | «Ya cargaste esta factura el <fecha>.» |  |
| ERR-PROC-DOC-02 | error | `DOC_TOTAL_NO_CIERRA` | BR-DOC-005 | «Los renglones suman $X y la factura dice $Y. Revisá los marcados.» |  |
| ERR-PROC-DOC-03 | error | `DOC_CUIT_ES_DEL_NEGOCIO` | BR-DOC-001 | «Ese CUIT es el tuyo. Elegí el proveedor.» |  |
| ERR-PROC-DOC-04 | error | `DOC_SIN_AUTORIZACION` | BR-DOC-010 | «La factura no tiene CAE. Pedile al proveedor una autorizada.» |  |
| ERR-PROC-DOC-05 | error | `DOC_IA_DESACTIVADA` | BR-DOC-011 | «Activá Sugerencias con IA para leer la foto, o cargá los renglones a mano.» |  |
| ERR-PROC-DOC-06 | error | `DOC_LECTURA_ILEGIBLE` | IA sin confianza | «No se lee bien. Sacá otra foto con más luz y el papel derecho.» |  |

</details>

### M41

**Explorar (marketplace AS-IS)** · App Cliente · P3 · Fuente: Código: apps/api/src/explorer (sin SPEC; D-EXP-06 A)

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-EXP-01 | Buscar productos y tiendas | GET /explorar, /explorar/buscar, /explorar/sugerencias |  | EXISTENTE (sin SPEC) |  |
| P-EXP-02 | Guardar favoritos | GET/PUT/DELETE /auth/comprador/favoritos |  | EXISTENTE (sin SPEC) |  |
| P-EXP-03 | Carrito del comprador de todas las tiendas | POST /explorar/carrito · GET/PUT /auth/comprador/carrito |  | EXISTENTE (sin SPEC) |  |
| P-EXP-04 | Ver mis compras y mis chats | buyer-purchases, buyer-chats |  | EXISTENTE (sin SPEC) |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-EXP-01.V0 | Buscar | P-EXP-01 | principal | Resultados de productos y tiendas publicados | — |
| UC-EXP-01.V1 |  |  | alternativa | Sin resultados → lista vacía | — |
| UC-EXP-01.V2 |  |  | alternativa | Tienda suspendida o pausada por pago → no aparece | — |
| UC-EXP-02.V0 | Guardar un favorito | P-EXP-02 | principal | El producto queda en favoritos | — |
| UC-EXP-02.V1 |  |  | permiso | Sin sesión → 401 «Ingresá con tu cuenta.» | — |
| UC-EXP-02.V2 |  |  | error | Producto no publicado → 404 «Ese producto no está publicado.» | — |
| UC-EXP-02.V3 |  |  | error | Ya tiene el máximo → 400 «Podés guardar hasta N favoritos.» | — |
| UC-EXP-03.V0 | Usar el carrito de todas las tiendas | P-EXP-03 | principal | El carrito se guarda en la cuenta del comprador | — |
| UC-EXP-03.V1 |  |  | permiso | Sin sesión → 401 «Ingresá con tu cuenta.» | — |
| UC-EXP-04.V0 | Ver compras y chats | P-EXP-04 | principal | Lista propia del comprador | — |
| UC-EXP-04.V1 |  |  | permiso | Sin sesión → 401 «Ingresá con tu cuenta.» | — |

### M42

**Ofertas y Fidelización** · Panel · P3 · Fuente: Código: apps/api/src/offers y apps/api/src/loyalty (sin SPEC; D-OFL-07 A)

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-OFF-01 | Crear una oferta | POST /ofertas (offers.controller.ts create) |  | EXISTENTE (sin SPEC) |  |
| P-OFF-02 | Terminar una oferta | POST /ofertas/:id/terminar |  | EXISTENTE (sin SPEC) |  |
| P-OFF-03 | Aplicar el mejor precio | best-price.ts, offer-price.ts (D5) |  | EXISTENTE (sin SPEC) |  |
| P-LOY-01 | Gestionar reglas de fidelización | GET/POST/PATCH /reglas-fidelizacion |  | EXISTENTE (sin SPEC) |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-OFF-01.V0 | Crear una oferta | P-OFF-01 | principal | Oferta por productos con porcentaje o precio, o por categoría con porcentaje; queda auditada (OFERTA_CREADA) | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V1 |  |  | error | Productos y categoría a la vez, o ninguno → 400 «Elegí los productos o una categoría.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V2 |  |  | error | Porcentaje sin descuento → 400 «Indicá el porcentaje de descuento.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V3 |  |  | error | Precio sin precio de oferta → 400 «Indicá el precio de oferta.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V4 |  |  | error | Categoría con precio → 400 «Una oferta por categoría va con porcentaje, no con un precio.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V5 |  |  | error | Termina antes de empezar → 400 «La oferta termina antes de empezar.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V6 |  |  | error | Días que ya pasaron → 400 «Esa oferta ya habría terminado…» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V7 |  |  | aislamiento | Categoría de otro negocio o inexistente → 404 «Categoría no encontrada» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V8 |  |  | aislamiento | Producto inexistente, inactivo o de otro negocio → 404 «Algún producto no existe o está inactivo.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01.V9 |  |  | error | Precio de oferta mayor o igual al de lista → 400 «El precio de oferta tiene que ser menor…» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-01 | | | fuera del SPEC | Reglas del caso que §14 no lista (ver el título de cada test) | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-02.V0 | Terminar una oferta | P-OFF-02 | principal | La oferta queda terminada ahora y auditada (OFERTA_TERMINADA) | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-02.V1 |  |  | aislamiento | Oferta de otro negocio o inexistente → 404 «Oferta no encontrada» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-OFF-02.V2 |  |  | error | Ya terminada → 409 «Esa oferta ya terminó.» | `apps\api\src\offers\offers.controller.procesos.spec.ts` |
| UC-LOY-01.V0 | Crear o editar una regla de fidelización | P-LOY-01 | principal | Regla guardada | — |
| UC-LOY-01.V1 |  |  | error | Regla inexistente → 404 | — |
| UC-LOY-01.V2 |  |  | error | Familia, subfamilia, tipo o subtipo inexistente → 404 | — |

### M43

**Correo de Plataforma (buzones, envíos masivos y automatizaciones)** · Plataforma · P2 · Fuente: SSD-MAIL-001 §5.1 y §11 (fases 1 a 7)

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-MAIL-01 | Recibir correo | Webhook firmado (Svix) · guardar aviso idempotente · traer cuerpo y adjuntos |  | EXISTENTE |  |
| P-MAIL-02 | Redactar, responder y reenviar | Borradores · deshacer · programar · adjuntos |  | EXISTENTE |  |
| P-MAIL-03 | Plantillas | Crear y usar plantillas |  | EXISTENTE |  |
| P-MAIL-04 | Envíos masivos | Listas · campañas · baja de un clic · bienvenida y serie · aperturas y clics |  | EXISTENTE (aperturas y clics esperan D-MAIL-19) |  |
| P-MAIL-05 | Organizar la bandeja | Papelera · etiquetas · filtros |  | EXISTENTE |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-MAIL-01.V0 | Llega un correo | P-MAIL-01 | principal | Aviso guardado RECIBIDO y luego LISTO con cuerpo e hilo | — |
| UC-MAIL-01.V1 |  |  | error | Firma inválida → se rechaza sin guardar | — |
| UC-MAIL-01.V2 |  |  | alternativa | Mismo email_id otra vez → no se duplica | — |
| UC-MAIL-01.V3 |  |  | error | Falla al traer el cuerpo → reintento | — |
| UC-MAIL-02.V0 | Responder | P-MAIL-02 | principal | Sale con In-Reply-To y References y queda en el mismo hilo | — |
| UC-MAIL-02.V1 |  |  | permiso | Sin plataforma o sin MFA → 403 | — |
| UC-MAIL-02.V2 |  |  | alternativa | Envío programado → sale a la hora elegida | — |
| UC-MAIL-02.V3 |  |  | alternativa | Deshacer dentro del plazo → no sale | — |
| UC-MAIL-03.V0 | Enviar una campaña | P-MAIL-04 | principal | Sale a la lista sin los que se dieron de baja | — |
| UC-MAIL-03.V1 |  |  | alternativa | Baja de un clic → no recibe más de esa lista | — |
| UC-MAIL-03.V2 |  |  | alternativa | Campaña que se repite → vuelve a salir en su fecha | — |

### M44

**Buscador único (búsqueda, filtros y piezas iguales en todas las pantallas)** · Ambos · P1 · Fuente: SSD-SRC-001 §6, §8 y §10 (buscador único, transversal; sin catálogo §13)

| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |
|---|---|---|---|---|---|
| P-SRC-01 | Buscar y filtrar una lista de productos | Texto o escaneo, filtros comunes y propios de cada solapa, total y cantidades |  | Etapa 1 (base y Productos) IN_PROGRESS |  |
| P-SRC-02 | Actuar sobre varios resultados | «Elegir todos» y acciones masivas recalculadas en el servidor |  | Etapa 1 IN_PROGRESS |  |
| P-SRC-03 | Guardar y compartir vistas | Vistas personales; el Owner comparte las suyas (D-SRC-03) |  | PROPUESTO |  |

| Variante | Caso | Proceso | Tipo | Escenario | Test |
|---|---|---|---|---|---|
| UC-SRC-01.V0 | Buscar y filtrar | P-SRC-01 | principal | Lista, total y cantidades del mismo conjunto, con los filtros antes de paginar (BR-SRC-001) | — |
| UC-SRC-01.V1 |  |  | error | Búsqueda con acentos, mayúsculas o uno o dos errores en palabras largas: encuentra igual (BR-SRC-005) | — |
| UC-SRC-01.V2 |  |  | error | Código exacto: va primero; los números no admiten errores (BR-SRC-006) | — |
| UC-SRC-01.V3 |  |  | alternativa | Varios valores de un filtro suman; filtros distintos se combinan (BR-SRC-002) | — |
| UC-SRC-01.V4 |  |  | alternativa | Opción con cantidad cero: se ve apagada, no desaparece (BR-SRC-004) | — |
| UC-SRC-01.V5 |  |  | alternativa | Cambiar un filtro vuelve a la página 1 (BR-SRC-009) | — |
| UC-SRC-01.V6 |  |  | alternativa | Recargar, volver atrás o compartir el enlace da el mismo resultado (BR-SRC-007) | — |
| UC-SRC-01.V7 |  |  | alternativa | Cambiar de solapa conserva los filtros comunes, no los propios (BR-SRC-008) | — |
| UC-SRC-01.V8 |  |  | alternativa | Sin resultados: lo dice y ofrece «Limpiar todo» (BR-SRC-012) | — |
| UC-SRC-01.V9 |  |  | alternativa | Enlace con nombres viejos: sigue funcionando (BR-SRC-015) | — |
| UC-SRC-02.V0 | Aplicar una acción a varios | P-SRC-02 | principal | «Elegir todos» abarca todos los resultados y muestra cuántos son antes de aplicar (BR-SRC-010) | — |
| UC-SRC-02.V1 |  |  | error | El servidor recalcula el conjunto y controla permisos; tope de 500 al publicar (BR-SRC-011) | — |
| UC-SRC-02.V2 |  |  | permiso | Sin permiso → 403 | — |
| UC-SRC-03.V0 | Guardar una vista | P-SRC-03 | principal | La vista queda personal | — |
| UC-SRC-03.V1 |  |  | alternativa | El Owner la comparte con el equipo (BR-SRC-013) | — |
| UC-SRC-03.V2 |  |  | alternativa | Una vista compartida no muestra datos que quien la abre no puede ver (BR-SRC-014) | — |
