# SSD-FUL-001 — Entregas: retiro en el local y envío con repartidor

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-FUL-001. El archivo conserva el nombre `SPEC-FUL-001_Fulfillment_v0.1.md` (ver D-ORD-07 en SSD-ORD-001) |
| Versión | 0.7 (trayecto probable por las calles) — sucede a 0.6 |
| Estado | **DRAFT**. Decisiones nuevas D-FUL-01..06 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2). **Implementadas: D-FUL-01, D-FUL-03, D-FUL-04 y D-FUL-06. Faltan: D-FUL-02 y D-FUL-05.** Hereda como aprobadas ADR-005, ADR-008, ADR-009, R8-ORD-002 (D1, E1, K1) y OR-B4-054 |
| Fecha | 2026-12-19 |
| Dominio | Fulfillment (Entregas) |
| Se usa en | **Ambos**: panel (Entregas del negocio, asignación en En vivo, pago a repartidores, «Mis entregas» del repartidor) y App Cliente (código de entrega y mapa en el seguimiento) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-ORD-001 |
| Depende de | SSD-ORD-001 (el pedido y sus estados), INV (salida y vuelta de stock), ORG (legajo aprobado del repartidor) |
| AS-IS verificado | `origin/main` `b4c55d9`, 2026-12-19 |
| BPMN | [`SSD-FUL-001-bpmn/`](SSD-FUL-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508): 16 secciones, modelo conceptual en inglés (picking, paquetes, prueba de entrega) |
| 0.2 | 2026-12-19 | Evolución al esqueleto `ssd-modulo`: 40 secciones, AS-IS verificado, 4 vistas, Process Intelligence, Mermaid, 2 BPMN con DI y decisiones `D-FUL-01..06`. Lo no implementado de 0.1 (picking, empaquetado, sustituciones) queda como TO-BE pendiente de decisión |
| 0.3 | 2026-12-28 | El Owner aprueba D-FUL con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO (o FUERA DEL MVP, DESCARTADO o EXISTENTE donde la opción lo dice) |
| 0.4 | 2026-12-29 | Estado real de las seis decisiones contra el código. Seguimiento en el mapa: tiempo estimado, tramo que falta, aviso de ubicación vieja y pantalla del repartidor encendida; nueva vista FUL-V05, mapa en vivo del negocio (rama `feat/seguimiento-mapa`). Nueva decisión pendiente D-FUL-07 |
| 0.5 | 2026-12-30 | D-FUL-04 A: el pago en efectivo al repartidor sale de la caja abierta (BR-FUL-021); opción «por otro medio» |
| 0.6 | 2026-12-30 | En los mapas, el local y el destino se distinguen por dibujo y color (FUL-V03, V04 y V05) |
| 0.7 | 2026-12-30 | D-FUL-07 B: el Owner elige el motor de rutas propio. El tramo que falta sigue las calles y su sentido; sin motor o si falla, línea recta como antes. Instalado en producción el 2026-12-30 con `infra/maps/update-argentina-routes.sh` (contenedor `wapsell-rutas`) |

## 2. Resumen ejecutivo

Entregas lleva el pedido aceptado hasta el cliente. Hay dos caminos: **retiro en el local**, que el equipo marca como entregado, y **envío**, donde el negocio asigna un repartidor del equipo, el repartidor sale, comparte su posición y entrega **solo con el código de 4 dígitos que le dicta el cliente**. El costo de envío es 100 % del repartidor y el negocio se lo paga desde el panel.

Analogía: es el remito con firma, pero la firma es un código que solo tiene el cliente. Sin el código, el paquete no se entrega.

Dónde está hoy (verificado en `b4c55d9`):
- **Asignar, salir, posición, entregar con código, no entregado y pago a repartidores**, `EXISTENTE` (OR-B4-054, fases 2b a 5).
- **Retención de posiciones de 30 días**, `EXISTENTE`.
- **Pantallas:** Entregas del negocio, asignación y pago en En vivo, «Mis entregas» del repartidor, mapa y código en el seguimiento del cliente, `EXISTENTE`.
- **Huecos:**
  - la tabla `Entrega` no se usaba y ya se borró;
  - lo que v0.1 llamaba picking, empaquetado, sustituciones y prueba de entrega no existe;
  - el pago al repartidor no toca la caja;
  - los permisos que proponía v0.1 no coinciden con los implementados.
  Cada hueco queda como decisión.

## 3. Contexto del negocio

Los comercios de Wapsell no usan empresas de logística: el que lleva el pedido es alguien del equipo (un repartidor, o un vendedor que sale con la moto). Lo que importa es que el pedido llegue a la persona correcta, que el cliente vea dónde está y que el negocio sepa cuánto le debe a cada repartidor.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-FUL-01 | Que ningún envío se entregue a la persona equivocada | 0 entregas sin código correcto |
| O-FUL-02 | Que el cliente vea dónde está su pedido | Posición cada 5 s como máximo mientras está en camino |
| O-FUL-03 | Que una entrega fallida no pierda la mercadería | El stock vuelve reservado (BR-ORD-014) |
| O-FUL-04 | Que cada envío se pague una sola vez al repartidor | 1 `PagoRepartidor` por pedido como máximo |
| O-FUL-05 | Que la ubicación del repartidor no se guarde de más | Posiciones de más de 30 días borradas |

## 5. Alcance funcional y exclusiones

**Incluye (con su estado):**
- retiro en el local (`EXISTENTE`, por el ciclo de SSD-ORD-001);
- asignación de repartidor y reasignación (`EXISTENTE`);
- salida, posición en vivo y entrega con código (`EXISTENTE`);
- entrega fallida con motivo y reintento (`EXISTENTE`);
- lo que se le debe a cada repartidor y su pago (`EXISTENTE`);
- direcciones y geolocalización tomadas del pedido (`EXISTENTE`);
- picking parcial, faltantes, sustituciones y empaquetado (v0.1): `PENDIENTE` (D-FUL-02);
- prueba de entrega con foto o firma (v0.1): `PENDIENTE` (D-FUL-02); hoy la prueba es el código.

**Excluye:**
- el pedido comercial y sus estados (ORD);
- los movimientos de stock (INV): Entregas los dispara por el pedido;
- la venta (SAL);
- empresas de logística externas (INT, no planificado);
- el cálculo del costo de envío y el radio (CHK).

## 6. Actores, roles y permisos

| Actor | Puede | Permiso | Estado |
|---|---|---|---|
| OWNER, ADMIN | Ver entregas, asignar y reasignar, pagar a repartidores | `ORDERS_VIEW`, `ORDERS_MANAGE`, `COURIER_PAYOUTS` | EXISTENTE |
| GESTOR_DE_STOCK | Ver entregas y asignar | `ORDERS_VIEW`, `ORDERS_MANAGE` | EXISTENTE |
| VENDEDOR | Ver, asignar y llevar un pedido | `ORDERS_VIEW`, `ORDERS_MANAGE`, `DELIVERIES_OWN` | EXISTENTE |
| REPARTIDOR | Solo sus entregas: salir, posición, entregar, no entregado | `DELIVERIES_OWN` (`canonical-permissions.ts:165`) | EXISTENTE |
| Cliente | Ver su código, el repartidor y el mapa en el seguimiento | Política de cliente | EXISTENTE |

Quién puede llevar un pedido: un miembro activo del equipo con el legajo `APROBADO` (`deliveries.service.ts`, `couriers` y `assign`).

v0.1 decía que REPARTIDOR no es un rol de Membership (OR-B4-006) y proponía los permisos `FULFILLMENT_EXECUTE`, `DELIVERY_CONFIRM` y `DRIVER_ASSIGN`. El código tiene el rol REPARTIDOR y usa `DELIVERIES_OWN`, `COURIER_PAYOUTS` y `ORDERS_MANAGE` para asignar. La confirmación con el código de un solo uso sí se implementó (INV-FUL-002). Qué se adopta: D-FUL-03.

## 7. Contexto del dominio y DDD

Entregas es un **subdominio de soporte** que hoy vive **dentro del agregado Pedido**: los datos de la entrega son columnas de `Pedido` (`repartidorId`, `codigoEntrega`, `intentosCodigo`, `salioAt`, `entregadoAt`, `pagoRepartidorId`) y sus pasos se aplican con `OrdersService.updateStatus(…, { byCourier: true })`. El código está en `apps/api/src/orders/deliveries.*`.

v0.1 lo describía como un agregado propio (`Fulfillment`, `Delivery`, `DriverAssignment`, `ProofOfDelivery`). La tabla `Entrega`, creada con esa intención y nunca usada, se borró (D-FUL-01 A).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ORD["Pedidos (ORD)<br/>Pedido y sus estados"]
  FUL["Entregas (FUL)<br/>asignar, salir, código, pago"]
  INV["Inventario (INV)"]
  ORG["Organización (ORG)<br/>legajo aprobado"]
  CLI["Seguimiento del cliente"]
  CASH["Caja (CASH)"]
  FUL -->|"updateStatus byCourier (misma tx del pedido)"| ORD
  ORD -->|"takeOut, bringBack"| INV
  FUL -->|"quién puede llevar"| ORG
  FUL -->|"posición y código"| CLI
  FUL -.->|"egreso por pago a repartidor (PENDIENTE)"| CASH
```

| Relación | Tipo | Estado |
|---|---|---|
| FUL → ORD | Partnership dentro del mismo módulo: FUL mueve el pedido por el servicio de ORD, que aplica `NEXT_STATES` y el stock | EXISTENTE |
| FUL → ORG | Customer/Supplier: legajo `APROBADO` y miembro activo | EXISTENTE |
| FUL → CASH | El pago en efectivo al repartidor registra un egreso en la caja abierta | EXISTENTE (D-FUL-04 A) |

## 9. Dependencias con otros dominios

| Dominio | Qué usa FUL | Estado |
|---|---|---|
| ORD | `Pedido`, `ASSIGNABLE_STATES`, `updateStatus` | EXISTENTE |
| INV | Salida y vuelta de stock vía ORD | EXISTENTE |
| ORG | `Usuario.activo`, `estadoLegajo` | EXISTENTE |
| Tiempo real | `OrderEventsService.changed(…, team: false)` para la posición | EXISTENTE |
| CASH | Egreso del pago, con el bloqueo de caja de BR-CASH-032 (`cash-lock.ts`) | EXISTENTE (D-FUL-04 A) |
| Process Platform D2 | Outbox | PENDIENTE |

## 10. Glosario

| Término | Significado |
|---|---|
| Asignar | Darle a un miembro del equipo un pedido LISTO de envío (→ ASIGNADO) |
| Código de entrega | 4 dígitos generados al primer asignar; el cliente lo ve en su seguimiento |
| Salgo | El repartidor retiró el pedido y salió (→ EN_CAMINO; sale el stock) |
| Posición | `PosicionRepartidor`: latitud y longitud del repartidor mientras lleva el pedido |
| No entregado | El repartidor no pudo entregar (→ ENTREGA_FALLIDA; vuelve el stock) |
| A pagar | Suma de `costoEnvio` de los envíos ganados y no pagados |
| Envío ganado | Entregado, o cancelado después de una entrega fallida |
| Pago a repartidor | `PagoRepartidor`: liquida todos los envíos ganados de un repartidor |

## 11. Procesos AS-IS

**P-FUL-01 Asignar.** En En vivo, el equipo elige un repartidor para un pedido de envío LISTO, ASIGNADO o ENTREGA_FALLIDA. `PUT /pedidos/:id/repartidor { usuarioId }` valida que el pedido sea de envío, que el estado permita asignar y que la persona esté activa con el legajo aprobado. Pasa a ASIGNADO, genera el código si no tenía y audita (`deliveries.service.ts`, `assign`).

**P-FUL-02 Salir.** El repartidor ve «Mis entregas» (`_business.panel.entregas.tsx`), toca «Salgo» → `POST /entregas/:id/salgo` → `updateStatus(EN_CAMINO, byCourier)`: sale el stock.

**P-FUL-03 Compartir la posición.** El teléfono del repartidor manda su posición con `watchPosition` → `POST /entregas/:id/posicion` (por `_business.panel.entregas_.posicion.tsx`, sin recargar la pantalla). La API guarda como máximo una posición cada 5 segundos, solo para el pedido propio en camino, y avisa a la pantalla del cliente.

**P-FUL-04 Entregar con código.** El repartidor escribe el código que le dicta el cliente → `POST /entregas/:id/entregar { codigo }`. Comparación en tiempo constante; cada error suma un intento; a los 5 intentos se bloquea con 423. Con el código correcto → `updateStatus(ENTREGADO, byCourier)`: venta en la misma transacción.

**P-FUL-05 No entregado.** `POST /entregas/:id/no-entregado { motivo }` → ENTREGA_FALLIDA; el stock vuelve reservado; se audita. El equipo reasigna, lo entrega en el local o cancela.

**P-FUL-06 Retiro en el local.** No pasa por FUL: el equipo marca LISTO → ENTREGADO en SSD-ORD-001 (un pedido de retiro no admite repartidor: 400).

**P-FUL-07 Pagar al repartidor.** En En vivo, «A pagar a cada repartidor» suma los `costoEnvio` ganados sin `pagoRepartidorId` (`GET /pedidos/repartidores/a-pagar`). «Pagar» → `POST /pedidos/repartidores/:usuarioId/pagar` crea el `PagoRepartidor`, marca los pedidos y audita. No toca la caja.

**P-FUL-08 Borrar posiciones viejas.** Un barrido borra las `PosicionRepartidor` de más de 30 días (`courier-positions-retention.service.ts`).

**P-FUL-09 Ver entregas (panel).** `_business.panel.pedidos_.entregas.tsx` lista las entregas recientes con KPIs y filtros.

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-FUL-04 | Entrega parcial con cantidades por ítem (habilita `PARCIALMENTE_ENTREGADO`) | PROPUESTO (D-FUL-02 A y D-ORD-01 A, aprobadas 2026-12-28) |
| Picking y empaquetado | Tareas de preparación y paquetes (modelo de v0.1) | FUERA DEL MVP (D-FUL-02 A, aprobada 2026-12-28: solo entrega parcial por ítem) |
| P-FUL-07 | Egreso en la caja abierta al pagar al repartidor | HECHO (D-FUL-04 A) |
| Todos | Eventos por outbox | PROPUESTO (D-FUL-05 A, aprobada 2026-12-28) |
| Modelo | Retirar `Entrega` | HECHO (D-FUL-01 A, migración `20270102010000_borrar_tabla_entrega`) |
| Datos del cliente al repartidor | El teléfono, solo mientras la entrega está en camino | HECHO (D-FUL-06 A, `7de82fc4`) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-FUL-01 | Asignar | Equipo | `FUL-envio.bpmn` |
| P-FUL-02 | Salir | Repartidor | `FUL-envio.bpmn` |
| P-FUL-03 | Posición | Repartidor, sistema | `FUL-envio.bpmn` |
| P-FUL-04 | Entregar con código | Repartidor, cliente | `FUL-envio.bpmn` |
| P-FUL-05 | No entregado | Repartidor | `FUL-envio.bpmn` |
| P-FUL-07 | Pagar al repartidor | OWNER, ADMIN | `FUL-pago-repartidor.bpmn` |
| P-FUL-08 | Retención | Sistema | — |
| P-FUL-09 | Ver entregas | Equipo | — |

## 14. Casos de uso y escenarios

| ID | Caso | Escenario principal | Alternativos y excepciones |
|---|---|---|---|
| UC-FUL-01 | Asignar | El equipo asigna a Juan un envío LISTO | Pedido de retiro → 400 «Este pedido se retira en el local…»; estado no asignable → 409; persona inactiva o sin legajo aprobado → 400; otro lo cambió → 409 |
| UC-FUL-02 | Reasignar | Cambia a otro repartidor sin cambiar el código | Ídem |
| UC-FUL-03 | Salir | El repartidor toca «Salgo» | Entrega de otro → 404 «Esa entrega no es tuya»; paso viejo → 409 |
| UC-FUL-04 | Posición | El teléfono manda la posición | Más de una cada 5 s → se ignora; pedido no en camino → no se guarda |
| UC-FUL-05 | Entregar | El cliente dicta el código correcto | Código incorrecto → 400 con intentos restantes; 5 errores → 423; sin código → 409 |
| UC-FUL-06 | No entregado | Motivo de 3 a 200 caracteres | — |
| UC-FUL-07 | Pagar al repartidor | Se liquidan sus envíos ganados | Nada para pagar → 409 «No hay envíos para pagarle.» |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-FUL-01 | Como cliente quiero que solo me entreguen a mí | Dado un envío en camino, cuando el repartidor escribe un código que no es el mío, entonces no se entrega |
| HU-FUL-02 | Como cliente quiero ver dónde viene mi pedido | Dado un envío en camino, entonces veo el mapa con la posición del repartidor |
| HU-FUL-03 | Como repartidor quiero ver solo mis entregas | Dado que tengo dos asignadas, entonces veo esas dos y la dirección de cada una |
| HU-FUL-04 | Como dueño quiero saber cuánto le debo a cada repartidor | Dado tres envíos entregados de Juan, entonces «A pagar» muestra la suma de sus costos de envío |
| HU-FUL-05 | Como dueño quiero que una entrega fallida no me haga perder la mercadería | Dado un «no entregado», entonces el stock vuelve y sigue reservado |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-FUL-001 | Orders es dueño del pedido; Entregas de la ejecución y la evidencia; Inventario de los movimientos. La entrega o el retiro confirmados habilitan la venta (ADR-009, v0.1 inv. 1) | SSD-ORD-001 BR-ORD-017 | EXISTENTE |
| BR-FUL-002 | Toda operación valida negocio, actor, permiso y estado en el servidor (v0.1 inv. 2) | `CompanyScopedPrismaService`; el repartidor solo alcanza sus pedidos (`own`) | EXISTENTE |
| BR-FUL-003 | Los cambios conservan actor, momento y motivo (v0.1 inv. 3) | Auditoría `PEDIDO_ASIGNADO`, `ENTREGA_NO_REALIZADA`, `REPARTIDOR_PAGADO` | EXISTENTE parcial: «Salgo» y «Entregado» quedan en la auditoría de `updateStatus` (`PEDIDO_ESTADO`) |
| BR-FUL-004 | Los reintentos no duplican efectos (v0.1 inv. 4) | `updateMany` condicionado por estado; pago con `pagoRepartidorId: null` | EXISTENTE |
| BR-FUL-005 | Ninguna transición arbitraria (v0.1 inv. 5) | Pasos por `updateStatus` con `NEXT_STATES` | EXISTENTE |
| BR-FUL-006 | La información aceptada no cambia por datos maestros (v0.1 inv. 6) | La dirección se copia al pedido | EXISTENTE |
| BR-FUL-007 | Reglas financieras y legales con validación especializada (v0.1 inv. 7) | — | Vigente |
| BR-FUL-008 | Solo un pedido de **envío** lleva repartidor | `assign` | EXISTENTE |
| BR-FUL-009 | Se asigna desde LISTO, ASIGNADO (reasignar) o ENTREGA_FALLIDA | `ASSIGNABLE_STATES` | EXISTENTE |
| BR-FUL-010 | Lleva pedidos un miembro activo con el legajo APROBADO | `assign` | EXISTENTE |
| BR-FUL-011 | El código de 4 dígitos se genera al primer asignar y no cambia al reasignar | `codigoEntrega ?? newCode()` | EXISTENTE |
| BR-FUL-012 | Sin código no hay entrega; la comparación es en tiempo constante | `sameCode` con `timingSafeEqual` | EXISTENTE |
| BR-FUL-013 | A los **5** códigos incorrectos la entrega se bloquea (423) | `CODE_ATTEMPTS = 5` | EXISTENTE |
| BR-FUL-014 | En un envío, EN_CAMINO, ENTREGADO y ENTREGA_FALLIDA solo los da el repartidor | BR-ORD-016 | EXISTENTE |
| BR-FUL-015 | Se guarda como máximo una posición cada **5 s**, solo del pedido propio en camino | `POSITION_EVERY_MS = 5_000` | EXISTENTE |
| BR-FUL-019 | El tiempo de llegada es una **estimación**: distancia en línea recta × 1,3 a 20 km/h; a 250 m o menos dice «Está llegando» | `arrivalOf` (`tracking.ts`, web) | EXISTENTE (0.4) |
| BR-FUL-020 | Con la última posición de hace 3 minutos o más no se promete un tiempo: se dice hace cuánto es la ubicación | `arrivalOf` (`tracking.ts`, web) | EXISTENTE (0.4) |
| BR-FUL-016 | Las posiciones se borran a los **30 días** | `POSITION_RETENTION_DAYS = 30` | EXISTENTE |
| BR-FUL-017 | El costo de envío es 100 % del repartidor; se gana al salir y entregar, o al salir y que después se cancele | `EARNED` | EXISTENTE |
| BR-FUL-018 | Un envío se paga una sola vez | `pagoRepartidorId: null` en el `updateMany` del pago | EXISTENTE |
| BR-FUL-021 | Pagar en efectivo con un turno abierto registra un movimiento `PagoRepartidor` (salida) en la misma transacción. Sin turno abierto, o con la caja en arqueo, queda solo el pago. Si se pagó por otro medio, la caja no se toca | `DeliveriesService.pay` | EXISTENTE (0.5) |
| BR-FUL-019 | Un pedido de retiro se entrega desde el panel sin repartidor | SSD-ORD-001 P-ORD-03 | EXISTENTE |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 404 | Pedido inexistente o de otro negocio (al asignar) | «Pedido no encontrado» |
| 400 | Pedido de retiro | «Este pedido se retira en el local: no lleva repartidor.» |
| 409 | Estado no asignable | «Se asigna cuando el pedido está listo para salir.» |
| 400 | Persona que no puede llevar | «Esa persona no puede llevar pedidos de este negocio.» |
| 409 | Carrera al asignar | «El pedido cambió mientras lo asignabas.» |
| 404 | Entrega de otro repartidor | «Esa entrega no es tuya» |
| 409 | Paso viejo | «La entrega ya no está en ese paso. Actualizá la pantalla.» |
| 409 | Pedido sin código | «Este pedido no tiene código de entrega.» |
| 400 | Código incorrecto | Mensaje con los intentos que quedan |
| 423 | Intentos agotados | «Se agotaron los intentos. Pedile al cliente que mire el código en su seguimiento, o marcá que no se pudo entregar.» |
| 409 | Carrera al validar el código | «El código cambió mientras lo validabas. Intentá nuevamente.» |
| 409 | Nada para pagar | «No hay envíos para pagarle.» |
| 400 | DTO inválido | Código: 4 dígitos; motivo: 3 a 200 caracteres; posición: latitud y longitud válidas; `usuarioId` uuid |

Excepciones de v0.1 §10: concurrencia (`updateMany` condicionado y transacciones serializables del pedido); reintento (idempotente por estado); dependencia caída (la posición se descarta si falla, la entrega no depende de ella); entrega parcial (no existe, D-FUL-02); compensación (entrega fallida devuelve el stock).

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Pedido {
    <<Aggregate Root (ORD)>>
    +tipoEntrega
    +repartidorId
    +codigoEntrega
    +intentosCodigo
    +salioAt
    +entregadoAt
    +costoEnvio
    +pagoRepartidorId
  }
  class PosicionRepartidor {
    +lat
    +lng
    +createdAt
  }
  class PagoRepartidor {
    <<Aggregate Root>>
    +repartidorId
    +monto
    +envios
  }
  class Entrega {
    <<DEPRECADO sin uso>>
    +preparadorId
    +repartidorId
    +resultado
    +medioCobro
  }
  class Usuario {
    <<ORG>>
    +activo
    +estadoLegajo
  }
  Pedido "1" --> "0..*" PosicionRepartidor
  PagoRepartidor "1" --> "1..*" Pedido : liquida
  Usuario "1" --> "0..*" Pedido : lleva
  Pedido "1" --> "0..1" Entrega
```

| Agregado | Raíz | Invariantes |
|---|---|---|
| Entrega del pedido | `Pedido` (columnas de FUL) | BR-FUL-008..015, 017 |
| Pago a repartidor | `PagoRepartidor` | BR-FUL-018 |
| Posición | `PosicionRepartidor` (sin agregado, registro) | BR-FUL-015, 016 |

## 19. Modelo de datos conceptual y lógico

| Tabla o campo | Dueño | Estado |
|---|---|---|
| `Pedido.repartidorId`, `codigoEntrega`, `intentosCodigo`, `salioAt`, `entregadoAt`, `pagoRepartidorId`, `costoEnvio`, `direccionEntrega`, `latEntrega`, `lngEntrega`, `kmEntrega`, `indicacionesEntrega` | FUL dentro de `Pedido` | EXISTENTE |
| `PosicionRepartidor` | FUL | EXISTENTE (`schema.prisma`, tras `Pedido`) |
| `PagoRepartidor` | FUL | EXISTENTE |
| `Entrega` | FUL | BORRADA (D-FUL-01 A) |

**Equivalencias con v0.1** (modelo conceptual que se retira):

| v0.1 | AS-IS |
|---|---|
| `Fulfillment`, `Delivery` | Columnas de FUL en `Pedido` |
| `DriverAssignment` | `Pedido.repartidorId` + auditoría `PEDIDO_ASIGNADO` |
| `ProofOfDelivery` | El código de entrega validado (sin foto ni firma) |
| `FulfillmentItem`, `PickingTask`, `Package` | No existen (D-FUL-02) |
| Estados `PENDING…DELIVERED`, `PICKED_UP`, `EXCEPTION` | Los de `EstadoPedido` (SSD-ORD-001 §21) |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Pedido ||--o{ PosicionRepartidor : "posiciones"
  Usuario ||--o{ PosicionRepartidor : "repartidor"
  Usuario |o--o{ Pedido : "repartidorId"
  PagoRepartidor ||--o{ Pedido : "liquida"
  Usuario ||--o{ PagoRepartidor : "a quién"
  Pedido ||--o| Entrega : "sin uso"
  PosicionRepartidor {
    string id PK
    string businessId FK
    string pedidoId FK
    string usuarioId FK
    float lat
    float lng
    datetime createdAt "borrado a los 30 días"
  }
  PagoRepartidor {
    string id PK
    string businessId FK
    string repartidorId FK
    decimal monto "18,2"
    int envios
    datetime createdAt
  }
  Entrega {
    string id PK
    string pedidoId UK
    string preparadorId "nullable"
    string repartidorId "nullable"
    string resultado "nullable"
    string medioCobro "nullable"
  }
```

| Campo | Regla |
|---|---|
| `Pedido.codigoEntrega` | 4 dígitos, `randomInt(0, 10000)` con ceros a la izquierda; el cliente lo ve en su seguimiento. Si el panel del equipo lo muestra: A verificar |
| `Pedido.intentosCodigo` | 0..5 |
| `PosicionRepartidor` | Índices `(businessId, pedidoId, createdAt)` y `(createdAt)` para el barrido |
| `PagoRepartidor.envios` | Cantidad de pedidos liquidados |

## 21. Estados y transiciones

FUL no tiene estados propios: usa los del pedido (SSD-ORD-001 §21). Tramo de envío:

```mermaid
stateDiagram-v2
  LISTO --> ASIGNADO: asignar (ORDERS_MANAGE), genera código
  ASIGNADO --> ASIGNADO: reasignar
  ASIGNADO --> EN_CAMINO: Salgo (repartidor), sale el stock
  EN_CAMINO --> ENTREGADO: código correcto (repartidor), venta
  EN_CAMINO --> ENTREGA_FALLIDA: no entregado con motivo, vuelve el stock
  ENTREGA_FALLIDA --> ASIGNADO: reasignar
  ENTREGA_FALLIDA --> ENTREGADO: retiro en el local
  ENTREGA_FALLIDA --> CANCELADO: cancelar (ORD)
```

| Transición | Actor | Condición | Efectos | Auditoría | Evento (PROPUESTO) |
|---|---|---|---|---|---|
| → ASIGNADO | Equipo | BR-FUL-008..010 | Repartidor y código | `PEDIDO_ASIGNADO` | `DeliveryAssigned` |
| → EN_CAMINO | Repartidor | Su entrega, ASIGNADO | `salioAt`; sale el stock | `PEDIDO_ESTADO` | `DeliveryDispatched` |
| Posición | Repartidor | EN_CAMINO, cada 5 s | `PosicionRepartidor` | — | — (no se emite: dato de alta frecuencia) |
| → ENTREGADO | Repartidor | Código correcto | `entregadoAt`; venta | `PEDIDO_ESTADO` | `DeliveryConfirmed` |
| Código incorrecto | Repartidor | — | `intentosCodigo + 1` | — | `DeliveryCodeRejected` |
| → ENTREGA_FALLIDA | Repartidor | Motivo | Vuelve el stock | `ENTREGA_NO_REALIZADA` | `DeliveryFailed` |
| Pago | OWNER, ADMIN | Envíos ganados | `PagoRepartidor` | `REPARTIDOR_PAGADO` | `CourierPaid` |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Entregas — contexto
  Person(rep, "Repartidor", "Miembro del equipo")
  Person(equipo, "Equipo", "Asigna y paga")
  Person(cliente, "Cliente", "Dicta el código")
  System(wapsell, "Wapsell", "Panel, App y API")
  Rel(equipo, wapsell, "Asigna, paga")
  Rel(rep, wapsell, "Sale, posición, entrega")
  Rel(cliente, wapsell, "Ve código y mapa")
```

```mermaid
C4Container
  title Entregas — contenedores
  Person(rep, "Repartidor")
  Container(panel, "Panel PWA", "Remix", "Mis entregas, En vivo, Entregas")
  Container(app, "App Cliente", "Remix", "Seguimiento con mapa y código")
  Container(api, "API", "NestJS", "orders/deliveries")
  ContainerDb(db, "PostgreSQL", "RLS por negocio", "Pedido, PosicionRepartidor, PagoRepartidor")
  Rel(rep, panel, "Usa, comparte GPS")
  Rel(panel, api, "REST")
  Rel(app, api, "REST")
  Rel(api, db, "SQL")
```

```mermaid
C4Component
  title Entregas — componentes
  Container_Boundary(api, "API") {
    Component(dc, "DeliveriesController", "/entregas/*", "Repartidor")
    Component(oc, "OrdersController", "/pedidos/repartidor y /repartidores/*", "Equipo")
    Component(ds, "DeliveriesService", "Servicio", "assign, depart, position, deliver, failed, owed, pay")
    Component(os, "OrdersService", "ORD", "updateStatus byCourier")
    Component(rt, "CourierPositionsRetentionService", "Barrido", "30 días")
  }
  Rel(dc, ds, "usa")
  Rel(oc, ds, "usa")
  Rel(ds, os, "mueve el pedido")
```

## 23. Arquitectura backend

| Componente | Archivo | Responsabilidad | Estado |
|---|---|---|---|
| `DeliveriesController` | `orders/deliveries.controller.ts` | `GET /entregas/mias`, `POST /entregas/:id/{salgo,posicion,entregar,no-entregado}` con `DELIVERIES_OWN` | EXISTENTE |
| `OrdersController` (parte FUL) | `orders/orders.controller.ts` | Repartidores, asignar, a pagar, pagar | EXISTENTE |
| `DeliveriesService` | `orders/deliveries.service.ts` | Reglas BR-FUL-008..018 | EXISTENTE |
| `CourierPositionsRetentionService` | `orders/courier-positions-retention.service.ts` | Borrado a 30 días (con test) | EXISTENTE |
| `OrdersService.updateStatus(…, byCourier)` | `orders/orders.service.ts` | Aplica el paso del repartidor con stock y venta | EXISTENTE |
| Publicación de eventos | — | Outbox | PROPUESTO (D-FUL-05) |

## 24. APIs, DTOs y contratos

### 24.1 Repartidor — EXISTENTE

| Método y ruta | DTO | Respuesta y errores |
|---|---|---|
| `GET /entregas/mias` | — | Sus entregas ASIGNADO o EN_CAMINO con cliente (nombre, teléfono), dirección, ítems, intentos restantes y lo que se le debe |
| `POST /entregas/:id/salgo` | — | Pedido; 404, 409 |
| `POST /entregas/:id/posicion` | `CourierPositionDto { lat, lng }` | Descarta la posición si llega antes de 5 s (código de respuesta: A verificar) |
| `POST /entregas/:id/entregar` | `DeliveryCodeDto { codigo: /^\d{4}$/ }` | Pedido; 400, 409, 423 |
| `POST /entregas/:id/no-entregado` | `FailedDeliveryDto { motivo 3-200 }` | Pedido |

### 24.2 Equipo — EXISTENTE

| Método y ruta | Permiso | DTO |
|---|---|---|
| `GET /pedidos/repartidores` | `ORDERS_MANAGE` | Quiénes pueden llevar y quién está afuera |
| `PUT /pedidos/:id/repartidor` | `ORDERS_MANAGE` | `AssignCourierDto { usuarioId: uuid }` |
| `GET /pedidos/repartidores/a-pagar` | `COURIER_PAYOUTS` | Lo ganado por repartidor |
| `POST /pedidos/repartidores/:usuarioId/pagar` | `COURIER_PAYOUTS` | `{ deCaja? }` (sin dato, sí) → `{ envios, monto, deCaja }`; `deCaja` dice si salió de la caja |
| `GET /pedidos/entregas` | `ORDERS_VIEW` | Entregas recientes |

### 24.3 Cliente

El seguimiento (`GET /:slug/tienda/mis-pedidos/:id`) incluye el código, el nombre del repartidor y su última posición mientras está en camino (SSD-ORD-001 ORD-V07).

## 25. Eventos de dominio e integración

AS-IS: solo el aviso en memoria a las pantallas (`changed`, con `team: false` para la posición). v0.1 proponía FULFILLMENT_ACCEPTED, PICKING_STARTED, PACKAGE_READY, DELIVERY_DISPATCHED, DELIVERY_CONFIRMED, PICKUP_CONFIRMED y DELIVERY_FAILED. Se ajusta a lo que existe:

| Evento (PROPUESTO) | Equivalencia v0.1 | Payload |
|---|---|---|
| `DeliveryAssigned` | — | pedidoId, repartidorId, reasignación sí o no |
| `DeliveryDispatched` | DELIVERY_DISPATCHED | pedidoId |
| `DeliveryConfirmed` | DELIVERY_CONFIRMED | pedidoId, intentos usados |
| `PickupConfirmed` | PICKUP_CONFIRMED | pedidoId (retiro, emitido por ORD) |
| `DeliveryCodeRejected` | — | pedidoId, intento |
| `DeliveryFailed` | DELIVERY_FAILED | pedidoId (sin el texto del motivo) |
| `CourierPaid` | — | pagoRepartidorId, envios, monto |
| — | FULFILLMENT_ACCEPTED, PICKING_STARTED, PACKAGE_READY | Retirados: el pedido ya emite `OrderConfirmed`, `OrderPreparing` y `OrderReady` (SSD-ORD-001) |

## 26. Arquitectura frontend

| Ruta | Para quién | Marco `panel-layout` | Estado |
|---|---|---|---|
| `_business.panel.entregas.tsx` (289 líneas) | Repartidor: «Mis entregas» | 🟥 sin `handle` ni `PageHeader` (roadmap §3). Es la pantalla de trabajo en la calle, en el celular: decidir si le aplica el marco es D-UI-05 / auditoría de panel-layout | EXISTENTE |
| `_business.panel.entregas_.posicion.tsx` | Endpoint de recurso del teléfono | ➖ | EXISTENTE |
| `_business.panel.pedidos_.entregas.tsx` (154 líneas) | Equipo: Entregas | 🟩 | EXISTENTE |
| `_business.panel.pedidos_.vivo.tsx` | Equipo: asignar y pagar | 🟧 (SSD-ORD-001) | EXISTENTE |
| `_customer.tienda_.$slug_.pedido.$id.tsx` | Cliente: mapa y código | — | EXISTENTE |

Para el rol REPARTIDOR, el menú muestra solo «Mis entregas» (`AppShell.tsx:195`).

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Equipo["Panel: equipo"]
    P["Pedidos"] --> V01["FUL-V01 Entregas"]
    P --> VV["En vivo: asignar y pagar (FUL-V02)"]
    V01 --> D["Detalle del pedido (ORD-V03)"]
  end
  subgraph Repartidor["Panel: repartidor"]
    V03["FUL-V03 Mis entregas"]
  end
  subgraph Cliente["App Cliente"]
    V04["FUL-V04 Seguimiento: mapa y código"]
  end
  VV -. "asigna" .-> V03
  V03 -. "posición" .-> V04
```

### 27.2 Flujo de navegación (repartidor)

```mermaid
flowchart LR
  A["Abre Mis entregas"] --> B{"¿Tiene entregas?"}
  B -- No --> C["No tenés entregas ahora"]
  B -- Sí --> D["Ve dirección, mapa e ítems"]
  D --> E["Salgo"]
  E --> F["Comparte posición"]
  F --> G{"¿Pudo entregar?"}
  G -- Sí --> H["Escribe el código del cliente"]
  H --> I{"¿Código correcto?"}
  I -- Sí --> J["Entregado"]
  I -- "No, quedan intentos" --> H
  I -- "5 errores" --> K["Bloqueado: no entregado o llamar al cliente"]
  G -- No --> L["No entregado con motivo"]
```

### 27.3 User journey

```mermaid
journey
  title El envío visto por los tres
  section Negocio
    Asigna a Juan: 4: Equipo
  section Repartidor
    Retira y sale: 4: Repartidor
    Llega a la dirección: 3: Repartidor
    Pide el código: 4: Repartidor
  section Cliente
    Ve el mapa: 5: Cliente
    Dicta el código: 4: Cliente
    Recibe el pedido: 5: Cliente
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph W["FUL-V03 Mis entregas"]
    M["Mapa con destino"] --> I["Ítems y cliente"] --> A["Acciones según el paso"]
  end
  A -- "Salgo" --> S["POST salgo"] --> W
  A -- "Entregar" --> E["POST entregar con código"] --> W
  A -- "No entregado" --> N["POST no-entregado con motivo"] --> W
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinEntregas: lista vacía
  Cargando --> Asignada: entrega ASIGNADO
  Asignada --> EnCamino: Salgo
  EnCamino --> Entregada: código correcto
  EnCamino --> EnCamino: código incorrecto
  EnCamino --> Bloqueada: 5 errores
  EnCamino --> NoEntregada: motivo
  Bloqueada --> NoEntregada: motivo
```

### FUL-V01 — Entregas (panel, equipo)

| Atributo | Especificación |
|---|---|
| Objetivo | Ver quién lleva cada entrega, adónde y cuándo |
| Entrada | Pedidos › Entregas → `/panel/pedidos/entregas` |
| Layout | `PageHeader` «Entregas» con «Pedidos en vivo»; 5 KPIs (Entregas hoy con variación, Por asignar, En reparto, Entregadas hoy, Con inconveniente); `FilterBar` (período, repartidor, estado); tabla con link al pedido |
| Datos | `GET /pedidos/entregas` |
| Criterios | Los KPIs con link filtran; el link lleva al detalle del pedido |

### FUL-V02 — Asignar y pagar (dentro de En vivo, ORD-V02)

| Atributo | Especificación |
|---|---|
| Asignar | Selector de repartidor en la tarjeta de un envío LISTO, ASIGNADO o ENTREGA_FALLIDA (`intent=assign`) |
| Pagar | Sección «A pagar a cada repartidor» con el monto y los botones «Pagué en efectivo» y «Pagué por otro medio» (`intent=payCourier`), visible con `COURIER_PAYOUTS` |
| Mensajes | Resultado del pago con envíos y monto |
| Criterios | Un pedido de retiro no ofrece repartidor; pagar dos veces no paga dos veces |

### FUL-V03 — Mis entregas (panel, repartidor)

| Atributo | Especificación |
|---|---|
| Objetivo | Llevar los pedidos asignados |
| Actor | `DELIVERIES_OWN` |
| Entrada | Menú «Mis entregas» → `/panel/entregas` |
| Contenido | Mapa que encuadra al repartidor y el destino juntos, y se acerca a medida que llega; dirección e indicaciones, cliente con teléfono, ítems, acciones según el paso, intentos de código restantes |
| Acciones | `depart`, `deliver` (con código), `failed` (con motivo) |
| Pantalla | Queda encendida mientras lleva un pedido, si el teléfono lo permite (Wake Lock): con la pantalla apagada el navegador deja de mandar la ubicación. EXISTENTE (0.4) |
| GPS | `navigator.geolocation.watchPosition` mientras está en camino; manda a `/panel/entregas/posicion` sin recargar |
| Estados | «No tenés entregas ahora»; error del código con intentos; bloqueo a los 5 |
| Accesibilidad | Mapa con `label`; campo del código numérico |
| Criterios | (1) Solo ve sus entregas; (2) sin código correcto no puede entregar; (3) si deniega el GPS, igual puede entregar |

### FUL-V04 — Seguimiento con mapa y código (App Cliente)

Parte de ORD-V07: muestra el código con el texto «Decíselo a … cuando llegue. Sin el código no puede entregarte el pedido.», el nombre del repartidor y el mapa con su posición mientras está en camino.

Desde 0.4 suma el tiempo estimado (BR-FUL-019), los kilómetros que faltan, el tramo pendiente en línea de puntos, el aviso de ubicación vieja (BR-FUL-020) y el encuadre del recorrido completo. Desde 0.7 el tramo pendiente es el camino probable por las calles, respetando su sentido, y los kilómetros y el tiempo salen de ese camino. No incluye el tránsito. Se calcula una vez por entrega y de nuevo solo si el repartidor se aparta más de 60 m. Si el motor no está instalado (`ROUTES_URL`) o no responde, se dibuja la línea recta (D-FUL-07).

En todos los mapas de entregas el local es un pin coral con una tienda y el destino un pin azul con una casa: se distinguen también sin ver el color. El repartidor sigue siendo un punto redondo.

### FUL-V05 — En la calle ahora (panel, equipo)

Sección de FUL-V01 que aparece solo si hay envíos en camino. Muestra en un mapa el local, los destinos y dónde se vio por última vez a cada repartidor, y al lado una lista con lo mismo en texto: repartidor, pedido, dirección y tiempo estimado. Se actualiza cada 15 segundos con la pantalla visible. Lee `GET /pedidos/entregas/en-camino` (`ORDERS_VIEW`, hasta 50 envíos), que nunca devuelve el código de entrega ni el teléfono del cliente. Si esa lectura falla, la lista de entregas sigue funcionando.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura de eventos

Catálogo de §25. Los eventos de FUL se cuelgan del caso del pedido (`ORD.PEDIDO`, `process_instance_id = pedidoId`) como actividades del tramo de entrega, para no partir el proceso en dos. El pago al repartidor es un proceso aparte, `FUL.PAGO_REPARTIDOR`, con un caso por `PagoRepartidor`. Las posiciones no son eventos de proceso: son datos de seguimiento de alta frecuencia y se borran a los 30 días.

### 28.B Contrato canónico

| Campo | Valor |
|---|---|
| `tenant_id` | `businessId` |
| `process_id` | `ORD.PEDIDO` (tramo de entrega) o `FUL.PAGO_REPARTIDOR` |
| `process_instance_id` | `pedidoId` o `pagoRepartidorId` |
| `process_version` | `1` |
| `activity_id` | `DeliveryAssigned`, `DeliveryDispatched`, etc. |
| `entity_type` / `entity_id` | `Pedido` o `PagoRepartidor` |
| `previous_state` / `current_state` | Estados del pedido |
| `actor_id` | userId del equipo o del repartidor (nunca se analiza por persona, §28.D) |
| `correlation_id` | `checkoutId` del pedido (como en SSD-ORD-001) |
| `causation_id` | `DeliveryConfirmed` causa `OrderDelivered` |
| `result` | `OK`, `CODIGO_INCORRECTO`, `BLOQUEADO` |
| `source` | `api.deliveries` |

### 28.C Casos de análisis

- Tiempos: asignado → salió, salió → entregado, por zona (distancia `kmEntrega`).
- Frecuencia: envíos por día y hora; reasignaciones.
- Excepciones: entregas fallidas, códigos incorrectos y bloqueos; cuánto tarda en resolverse una fallida.
- Reversiones: fallida → reasignada → entregada.
- Patrones por negocio y por franja de distancia (nunca un ranking de repartidores).
- Cumplimiento: 0 entregas sin código; 0 pagos duplicados.
- Anomalías: muchos códigos incorrectos en un negocio (posible problema de comunicación del código al cliente).
- Propias: costo de envío pagado contra envíos realizados por período.

### 28.D Data Mining

| Caso | Uso | Cuidado |
|---|---|---|
| Predicción de tiempo de entrega | Mostrar al cliente una estimación | Sobre la entrega, no sobre el repartidor |
| Anomalías | Picos de entregas fallidas por zona | Alerta sobre el proceso (D-CASH-20) |
| Asociación | Distancia y fallas | No causal |
| Riesgo | **No** se califica a repartidores: medir personas con su ubicación es una decisión ética y legal pendiente, fuera de este SSD | — |

### 28.E Process Mining

Discovery del tramo de entrega; variantes (directa, con reasignación, con falla); conformidad: ENTREGADO en un envío sin `DeliveryConfirmed` del repartidor no debería existir; cuellos de botella entre ASIGNADO y EN_CAMINO.

### 28.F Visualización

FUL-V01 muestra KPIs operativos del día. Tiempos por zona y variantes son del módulo PI.

### 28.G Gobierno de datos

| Tema | Regla |
|---|---|
| Idempotencia | `event_id`; los pasos ya son idempotentes por estado |
| Orden | Por `pedidoId` |
| Datos personales | Las posiciones son datos personales del repartidor: retención 30 días (EXISTENTE); nunca van al outbox ni a PI |
| Multi-tenant | `tenant_id` obligatorio |
| Consistencia | Outbox en la misma transacción del paso del pedido |

## 29. Seguridad y aislamiento multi-tenant

- Todo acceso pasa por `CompanyScopedPrismaService` (RLS por negocio).
- El repartidor solo alcanza los pedidos que le asignaron (`own`): otro → 404.
- El código se compara en tiempo constante y tiene 5 intentos (evita adivinarlo: 10.000 combinaciones).
- La posición se guarda solo del pedido propio en camino y con frecuencia limitada.
- El repartidor ve nombre y teléfono del cliente y la dirección; no ve el email ni otros pedidos (D-FUL-06 revisa si el teléfono hace falta).
- Pruebas p28 (entregas del panel) en `shadow` y `enforce`.

## 30. Integridad transaccional y concurrencia

| Caso | Protección | Estado |
|---|---|---|
| Asignar dos veces a la vez | `updateMany` con el estado leído | EXISTENTE |
| Dos códigos a la vez | Incremento condicionado por `intentosCodigo < 5`; relectura | EXISTENTE |
| Salir y cancelar a la vez | Transacciones serializables del pedido | EXISTENTE |
| Pagar dos veces | `updateMany` con `pagoRepartidorId: null` en la misma transacción que crea el pago | EXISTENTE |
| Evento y paso | Outbox en la misma transacción | PROPUESTO |

## 31. Auditoría y trazabilidad

| Acción | Registro |
|---|---|
| Asignar y reasignar | `PEDIDO_ASIGNADO` con repartidor antes y después |
| Salir y entregar | `PEDIDO_ESTADO` (por `updateStatus`) |
| No entregado | `ENTREGA_NO_REALIZADA` con motivo |
| Pago | `REPARTIDOR_PAGADO` |
| Código incorrecto | No se audita: queda en `intentosCodigo` |

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `ful_delivery_minutes` (salió → entregado) | — |
| `ful_failed_total` | Alerta si > 10 % de los envíos del día |
| `ful_code_locked_total` | Alerta ante cualquier bloqueo |
| `ful_positions_written_total` | — |
| `ful_positions_purged_total` (barrido) | > 0 diario si hubo envíos hace 30 días |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-FUL-01 | Posición en la pantalla del cliente con menos de 10 s de atraso | EXISTENTE con una sola instancia de la API (bus en memoria) |
| RNF-FUL-02 | «Mis entregas» usable en un celular con una mano | A verificar: no hay auditoría de accesibilidad |
| RNF-FUL-03 | Retención de posiciones de 30 días | EXISTENTE |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `courier-positions-retention.service.spec.ts` | Borrado a 30 días | EXISTENTE |
| p28-entregas-panel | Entregas del panel | EXISTENTE |
| p19-6 | Salida y vuelta de stock | EXISTENTE |
| p24-seguimiento | Código y posición en el seguimiento | EXISTENTE |
| Código: 5 intentos y carrera | — | A verificar en qué suite está cubierto |
| Pago duplicado | — | PROPUESTO si no está cubierto |
| Outbox | — | PROPUESTO |

## 35. Criterios UAT

Se conservan UAT-FUL-001..010 de v0.1 (actor autorizado, sin permiso, otro negocio, idempotencia, transición inválida, falla de dependencia, eventos con correlación, auditoría, vistas por permiso, compensaciones que conservan el historial). UAT-FUL-007 requiere D-FUL-05. Nuevos:

- UAT-FUL-011: un repartidor no puede entregar sin el código del cliente.
- UAT-FUL-012: a los 5 códigos incorrectos la entrega queda bloqueada.
- UAT-FUL-013: pagar a un repartidor liquida sus envíos una sola vez.
- UAT-FUL-014: el cliente ve el mapa mientras el pedido está en camino.

## 36. Migración y compatibilidad

| Incremento | Migración |
|---|---|
| Retirar `Entrega` (D-FUL-01 A) | Sí: `DROP TABLE` en una migración nueva, después de verificar en producción que no tiene filas |
| Entrega parcial (D-FUL-02 A) | Sí: cantidades entregadas por ítem |
| Egreso en caja (D-FUL-04) | No en FUL; usa el movimiento de caja existente |
| Outbox (D-FUL-05) | En la migración de D2 |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-FUL-01 | Tabla `Entrega` sin uso confunde a quien lee el schema | RESUELTO (D-FUL-01 A) |
| R-FUL-02 | El pago al repartidor no sale de la caja: el arqueo no lo refleja | RESUELTO (D-FUL-04 A) |
| R-FUL-03 | Bus en memoria: con varias instancias, el mapa del cliente se congela | Pub/sub compartido al escalar |
| R-FUL-04 | El teléfono del cliente queda a la vista del repartidor | RESUELTO (D-FUL-06 A): solo en camino |
| R-FUL-05 | Los permisos propuestos en v0.1 nunca se crearon | D-FUL-03 |

### 37.2 Decisiones

Heredadas: ADR-005, ADR-008, ADR-009, R8-ORD-002 (D1, E1, K1), OR-B4-054 (repartidores, código de 5 intentos, envío 100 % del repartidor).

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-FUL-01 | ¿Qué hacemos con la tabla `Entrega`, que nadie usa? | Marcarla `DEPRECADO` y borrarla en una migración, después de verificar que no tiene filas | Usarla como agregado de Entregas y mover ahí las columnas de FUL que hoy están en `Pedido` | Dejarla como está | **A — APROBADA 2026-12-28**. HECHA |
| D-FUL-02 | ¿Picking, faltantes y sustituciones (v0.1)? | Solo entrega parcial con cantidades por ítem, junto con D-ORD-01 A | El modelo completo de v0.1: tareas de picking, paquetes y prueba con foto | Fuera de alcance | **A — APROBADA 2026-12-28**. FALTA |
| D-FUL-03 | ¿Qué permisos de entregas quedan? | Los implementados (`DELIVERIES_OWN`, `COURIER_PAYOUTS`, `ORDERS_MANAGE` para asignar, rol REPARTIDOR) y se retira la propuesta de v0.1 | Crear `FULFILLMENT_EXECUTE`, `DELIVERY_CONFIRM` y `DRIVER_ASSIGN` | Mezcla: sumar solo `DRIVER_ASSIGN` | **A — APROBADA 2026-12-28**. HECHA |
| D-FUL-04 | ¿El pago al repartidor sale de la caja? | Sí: si hay un turno de caja abierto, registrar un egreso con el monto; si no, queda solo el registro | No: es un registro informativo, como hoy | Pedir siempre un turno abierto para pagar | **A — APROBADA 2026-12-28**. HECHA; suma «por otro medio» para no descontar de la caja una transferencia |
| D-FUL-05 | ¿Cómo llegan las entregas a PI? | Eventos en el outbox de D2, dentro del caso del pedido | Proceso propio separado del pedido | Nada hasta D2 | **A — APROBADA 2026-12-28**. FALTA: espera el outbox de D2 |
| D-FUL-06 | ¿Qué datos del cliente ve el repartidor? | Nombre, dirección e indicaciones; el teléfono solo mientras la entrega está en camino | Como hoy: nombre y teléfono siempre | Sin teléfono: se comunica por el chat del negocio | **A — APROBADA 2026-12-28**. HECHA |
| D-FUL-07 | ¿El recorrido y el tiempo siguen las calles? | Estimación en línea recta, sin costo (lo implementado) | Motor de rutas propio (OSRM) en el servidor | Servicio pago de rutas | **APROBADA: B** (Owner, 2026-12-30). Implementada; motor en producción desde el 2026-12-30 |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Entidad | Endpoint | Vista | Test |
|---|---|---|---|---|---|---|
| BR-FUL-008..010 | OR-B4-054 | P-FUL-01 | `Pedido.repartidorId` | `PUT /pedidos/:id/repartidor` | FUL-V02 | p28 |
| BR-FUL-011..013 | OR-B4-054 #5, INV-FUL-002 | P-FUL-04 | `Pedido.codigoEntrega` | `POST /entregas/:id/entregar` | FUL-V03, V04 | A verificar |
| BR-FUL-014 | OR-B4-054 | P-FUL-02, 04, 05 | `Pedido.estado` | `/entregas/*` | FUL-V03 | p28 |
| BR-FUL-015, 016 | Privacidad | P-FUL-03, 08 | `PosicionRepartidor` | `POST /entregas/:id/posicion` | FUL-V03, V04 | Unit de retención |
| BR-FUL-017, 018 | OR-B4-054 | P-FUL-07 | `PagoRepartidor` | `POST /pedidos/repartidores/:id/pagar` | FUL-V02 | A verificar |

## 39. Diagramas de secuencia

### 39.1 Entregar con código

```mermaid
sequenceDiagram
  actor R as Repartidor
  participant P as Mis entregas
  participant DC as DeliveriesController
  participant DS as DeliveriesService
  participant OS as OrdersService
  participant DB as PostgreSQL
  R->>P: Escribe el código
  P->>DC: POST /entregas/:id/entregar
  DC->>DS: deliver(companyId, courierId, id, codigo)
  DS->>DB: lee su pedido en camino
  alt sin código o intentos agotados
    DS-->>P: 409 o 423
  else código incorrecto
    DS->>DB: intentosCodigo + 1 si menor que 5
    DS-->>P: 400 con intentos restantes
  else correcto
    DS->>OS: updateStatus ENTREGADO byCourier
    OS->>DB: salida de stock si falta, venta, auditoría
    OS-->>DS: pedido
    DS-->>P: Entregado
  end
```

### 39.2 Pagar al repartidor

```mermaid
sequenceDiagram
  actor U as OWNER o ADMIN
  participant P as En vivo
  participant DS as DeliveriesService
  participant DB as PostgreSQL
  U->>P: Pagar a Juan
  P->>DS: pay(companyId, courierId, actorId)
  DS->>DB: BEGIN, bloquea la caja si pagó en efectivo
  DS->>DB: envíos ganados sin pago
  alt ninguno
    DS-->>P: 409 No hay envíos para pagarle
  else
    DS->>DB: crea PagoRepartidor con monto y envíos
    DS->>DB: updateMany pedidos con pagoRepartidorId null
    opt efectivo y turno abierto
      DS->>DB: crea MovimientoCaja PagoRepartidor
    end
    DS->>DB: auditoría REPARTIDOR_PAGADO y COMMIT
    DS-->>P: envíos, monto y si salió de la caja
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-FUL-001-bpmn/FUL-envio.bpmn`](SSD-FUL-001-bpmn/FUL-envio.bpmn) | P-FUL-01 a 05: asignar, salir, posición, entregar o no entregado | Equipo, Repartidor, Sistema, Cliente | Conceptual, no ejecutable |
| [`SSD-FUL-001-bpmn/FUL-pago-repartidor.bpmn`](SSD-FUL-001-bpmn/FUL-pago-repartidor.bpmn) | P-FUL-07 | OWNER o ADMIN, Sistema | Conceptual, no ejecutable |

Los dos tienen diagram interchange (`bpmndi`).
