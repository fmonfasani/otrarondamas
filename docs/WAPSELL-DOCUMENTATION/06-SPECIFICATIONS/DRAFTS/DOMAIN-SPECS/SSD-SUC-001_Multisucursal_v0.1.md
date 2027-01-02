# SSD-SUC-001 — Multisucursal: sucursales, puntos de venta, stock y resultados por sucursal

> Cada elemento lleva su clasificación: **EXISTENTE** (estaba en el código antes de este documento), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión del Owner o de su contador) o **DEPRECADO** (existe y se propone retirar). **IMPLEMENTADO** marca lo que ya está en `main` (§36.5). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, merges, despliegues ni cambios de datos en producción. Las reglas contables requieren la revisión del contador antes de implementarse.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-SUC-001. El pedido sugería `SPEC-ORG-001`; ese código ya es de Organización (equipo y legajos), por eso se usa SUC |
| Versión | 0.1, 2027-01-01. Unificada el 2027-01-02: es el **único** documento de sucursales (§37.3) |
| Estado | **DRAFT**, con la etapa 1 en producción (PR #902, 2027-01-02). Decisiones **APROBADAS** por el Owner el 2027-01-01; D-SUC-10, el 2027-01-02 (§37.2) |
| Dominio | Organización comercial: sucursal, punto de venta, depósito. Atraviesa Caja, Ventas, Pedidos, Inventario, Compras, Finanzas, Contabilidad, IAM y Suscripción |
| Pedido del Owner | 2027-01-01: «ahora quiero implementar multisucursal, para la suscripcion que corresponda», con el prompt maestro «Wapsell Business» |
| Depende de | SPEC-CASH-001, SPEC-INV-001, SPEC-SAL-001, SPEC-ORD-001, SSD-PROC-001, SPEC-IAM-001, SSD-FIN-001, SSD-ACC-001, D-PLT-03 (planes) |
| AS-IS verificado | `origin/main` `1ee92a98` (merge del PR #886), 2027-01-01 |
| BPMN | [`SSD-SUC-001-bpmn/`](SSD-SUC-001-bpmn/) |

## 2. Resumen ejecutivo

Hoy un negocio en Wapsell es **un solo local**: una caja, un depósito y un equipo que ve todo. Multisucursal permite que el mismo dueño, con la misma cuenta y la misma suscripción, maneje varios locales. Cada uno vende, cobra y cuenta su stock por separado, y el dueño ve cada local y el total.

Analogía: hoy Wapsell es un cuaderno por negocio. La propuesta no es un cuaderno por local (después habría que sumarlos a mano y se contarían cosas dos veces), sino **un solo cuaderno con una columna «sucursal»**. El resultado de un local es filtrar la columna; el consolidado es no filtrar.

Lo que ya ayuda (EXISTENTE):
- La tabla `Ubicacion` y `Lote.ubicacionId`: el stock ya sabe en qué lugar está, aunque todos usan el lugar principal.
- El plan ya contempla locales: Cadena 3, Franquicia 10, Holding sin tope (`apps/api/src/negocio/planes.ts:38-86`). El tope no se aplica porque la función no existe.
- El aislamiento entre negocios (claves compuestas con `businessId`, RLS `negocio`, `companyScopeExtension`) se conserva sin cambios.

Lo que falta: sucursal, punto de venta, más de una caja, transferencias, permisos por sucursal, y toda la contabilidad.

Entrega en seis etapas, cada una en su PR y útil por sí sola (§36):

| Etapa | Qué gana el dueño | Depende de |
|---|---|---|
| E1 Sucursales y permisos (**IMPLEMENTADO**) | Crea sucursales, asigna personas, elige en qué sucursal trabaja; cada venta, pedido y compra guarda su sucursal | D-SUC-01, 02, 03, 04, 05 |
| E2 Cajas y puntos de venta | Cada sucursal abre, arquea y cierra sus cajas; pasa efectivo de una a otra | D-SUC-06, 07 |
| E3 Stock y transferencias | Cada sucursal vende su stock; envía mercadería a otra, con faltantes y dañados | D-SUC-08, 09, 16; antes, una sola puerta de entrada al stock (D-INV-01 A) |
| E4 Compras, pedidos y precios | Compra central o local; qué sucursal atiende la tienda; precios propios | D-SUC-10, 11, 18 |
| E5 Resultados por sucursal | Ventas, costo, gastos y resultado de cada local y del total | D-SUC-12; SSD-FIN-001 F1 a F3 |
| E6 Contabilidad | Diario, mayor, balance y cierre, por sucursal y consolidados | D-SUC-13; SSD-ACC-001 |

**Regla de habilitación:** nadie crea una segunda sucursal hasta que E1, E2 y E3 estén en producción. Antes, dos sucursales compartirían caja y stock y los números serían falsos (BR-SUC-004).

## 3. Contexto del negocio

Un comercio que abre su segundo local hoy tiene dos salidas: dar de alta otro negocio (catálogo duplicado, dos suscripciones, dos CUIT, que OR-B4-058 no permite repetir) o mezclar los dos locales en una caja y un stock. Ninguna sirve para saber qué local gana plata.

## 4. Problema y objetivos

| ID | Problema | Objetivo | Cómo se comprueba |
|---|---|---|---|
| O-SUC-01 | Un negocio es un solo local | Varias sucursales en una cuenta | UAT-SUC-01 |
| O-SUC-02 | Todos ven todo | Cada persona ve y opera solo sus sucursales, controlado en el servidor | UAT-SUC-02 y pruebas IDOR (§34) |
| O-SUC-03 | Una caja por negocio | Cajas independientes por sucursal | UAT-SUC-05 |
| O-SUC-04 | Un stock único | Stock por sucursal y transferencias con rastro | UAT-SUC-03, 04 |
| O-SUC-05 | No se sabe qué local gana | Resultado por sucursal y consolidado que cuadran | UAT-SUC-08 |
| O-SUC-06 | Los negocios actuales no deben notar el cambio | Compatibilidad total para quien tiene un local | UAT-SUC-10 |

## 5. Alcance funcional y exclusiones

**Incluye:** sucursales, puntos de venta, depósitos, cajas por sucursal, alcance de personas por sucursal, selector global, stock por sucursal, transferencias de mercadería y de efectivo, compras y pedidos con sucursal, precios por sucursal, resultados y contabilidad con dimensión sucursal, límites por plan y regularización al bajar de plan.

**Excluye:**
- Varias razones sociales o CUIT en una cuenta. Se deja previsto (§18.3), no se construye: OR-B4-058 fija «un CUIT, un negocio».
- Factura electrónica (SPEC-BIL-001). Solo se reserva el número de punto de venta de ARCA.
- Consolidación entre negocios distintos, moneda extranjera (D-ACC-06 A) y sueldos.
- Pasillos y estantes: `Ubicacion` es el depósito; su detalle interno queda para otra entrega.

## 6. Actores, roles y permisos

Las personas conservan **un rol** en el negocio (`Membership.role`). Lo nuevo es **dónde** pueden usarlo: todas las sucursales o una lista (D-SUC-04).

| Permiso | Para qué | Estado |
|---|---|---|
| `BRANCHES_VIEW` | Ver la lista de sucursales propias. Owner y Admin | IMPLEMENTADO |
| `BRANCHES_MANAGE` | Crear, editar, desactivar sucursales, puntos de venta y depósitos. Solo Owner (D-SUC-15) | IMPLEMENTADO |
| `BRANCH_ACCESS_MANAGE` | Asignar personas a sucursales. Solo Owner (D-SUC-15) | IMPLEMENTADO |
| `STOCK_TRANSFER_REQUEST` / `_APPROVE` / `_DISPATCH` / `_RECEIVE` | Pasos de una transferencia | PROPUESTO |
| `CASH_TRANSFER` | Pasar efectivo entre cajas | PROPUESTO |
| `CASH_*`, `SALES_*`, `ORDERS_*`, `INVENTORY_*`, `PURCHASES_*` | Los de hoy, ahora dentro de las sucursales permitidas | EXISTENTE (`authorization/role-catalog.ts`) |

| Acción | OWNER | ADMIN | VENDEDOR | GESTOR_DE_STOCK | REPARTIDOR |
|---|---|---|---|---|---|
| Alcance por defecto | Todas, fijo | Todas, editable | Todas, editable | Todas, editable | Todas, editable |
| Crear o desactivar sucursal | Sí | No | No | No | No |
| Editar datos y puntos de venta | Sí | No | No | No | No |
| Asignar personas a sucursales | Sí | No | No | No | No |
| Vender y cobrar | Sí | En las suyas | En las suyas | No | No |
| Pedir mercadería | Sí | En las suyas | No | En las suyas | No |
| Aprobar transferencia | Sí | Si opera el origen | No | No | No |
| Despachar | Sí | Si opera el origen | No | Si opera el origen | No |
| Recibir | Sí | Si opera el destino | No | Si opera el destino | No |
| Pasar efectivo | Sí | Si opera las dos | No | No | No |
| Ver consolidado comercial | Sí | Solo con alcance a todas | No | No | No |
| Resultados y contabilidad | Sí | No (D-FIN-16 C) | No | No | No |

El contador externo de D-ACC-07 lee contabilidad de todas las sucursales.

Un rol guardado (OR-B4-084) o un perfil listo (OR-B4-087) opera según sus permisos y dentro del alcance de la persona. Aunque liste `BRANCHES_MANAGE`, no administra sucursales: la API exige además el rol OWNER. Que un perfil valga solo en una sucursal (D-PRO-06 A) llega con varios perfiles por persona (D-PRO-03 A).

## 7. Contexto del dominio y DDD

- **Organización comercial** es dueña de `Sucursal`, `PuntoDeVenta` y del alcance de cada persona.
- Cada dominio sigue siendo dueño de sus hechos y les agrega `sucursalId`. Caja es dueña de la caja; Inventario, del depósito, el lote y la transferencia; Contabilidad, del asiento.
- Ningún dominio interpreta por su cuenta qué puede ver una persona: lo responde un único servicio, `BranchAccessService`.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  SUS["Suscripción<br/>plan y límites"] -->|"cuántas sucursales"| SUC["Organización comercial<br/>Sucursal, PuntoDeVenta"]
  IAM["IAM<br/>Membership, permisos"] -->|"rol"| SUC
  SUC -->|"alcance y contexto"| SAL["Ventas"]
  SUC --> CASH["Caja"]
  SUC --> INV["Inventario<br/>Ubicacion, Lote, Transferencia"]
  SUC --> ORD["Pedidos"]
  SUC --> PROC["Compras"]
  SAL -->|"hechos con sucursal"| FIN["Finanzas SSD-FIN-001"]
  CASH --> FIN
  INV --> FIN
  PROC --> FIN
  FIN --> ACC["Contabilidad SSD-ACC-001<br/>sucursal como dimensión"]
```

## 9. Dependencias con otros dominios

| Dominio | Qué cambia | Riesgo |
|---|---|---|
| CASH | `Caja.businessId @unique` (`schema.prisma:133`) deja de ser único | 5 búsquedas por `businessId` en 5 archivos de la API (`cash-lock.ts:21`, `cash-register.service.ts:121`, `sales.service.ts:345`, `process-intelligence/cash-process.service.ts:15`, `platform-admin/create-business.ts:48`) |
| INV | `deductStock` (`inventory.service.ts:403`) descuenta de **cualquier** lote del negocio | 16 archivos leen `Lote`; todos deben decidir sucursal o total (§36.3) |
| ORD | `reserve`, `takeOut` y `bringBack` (`orders.service.ts:773-843`) y `reservedByProduct` (`inventory/reservations.ts:30`) suman por negocio | Reservar en una sucursal lo que está en otra |
| Tienda | `store-catalog.service.ts` y `store-transfer.service.ts` ofrecen todo el stock | Vender online lo que no está en la sucursal que entrega |
| IAM | El permiso se decide con `Usuario.rol` (`permissions.guard.ts`); el corte a `Membership` (#164) está sin decidir | El alcance cuelga de `Membership`, que es la dirección aprobada; no adelanta el corte |
| FIN | `Gasto` e `IngresoAnotado` (PR #884, abierto) no tienen sucursal | Se agrega al construir E5 |
| PINV | El PR #887 (abierto) cambia el menú de Productos e Inventario | Integrar después de su merge |

## 10. Glosario

| Término | Significado |
|---|---|
| Negocio (tenant) | `Empresa`: la cuenta que se suscribe |
| Empresa legal | Quien tiene el CUIT. Hoy es el mismo negocio |
| Sucursal | Local físico donde se opera |
| Punto de venta | Lugar de la sucursal donde se vende («Mostrador 1») |
| Punto de venta ARCA | Número fiscal para facturar. Es un dato del punto de venta, no su identificador |
| Caja | El cajón de efectivo, con su apertura y su cierre |
| Terminal | El equipo (PC, celular, lector de tarjetas) |
| Depósito | `Ubicacion`: dónde está la mercadería |
| En tránsito | Despachado por el origen y todavía no recibido |
| Consolidado | Todas las sucursales, sin los movimientos internos |
| Alcance | Las sucursales donde una persona puede usar su rol |

## 11. Procesos AS-IS

| Proceso | Cómo es hoy | Dónde |
|---|---|---|
| Alta del negocio | Crea `Empresa`, una `Caja` y, por trigger, la ubicación «Principal» | `create-business.ts:31-49`; migración `20261120010000` |
| Venta | Exige caja abierta y descuenta FEFO/FIFO de todos los lotes | `sales.service.ts:345`, `inventory.service.ts:403` |
| Caja | Bloqueo de fila de la única caja por operación | `cash-lock.ts:19` |
| Pedido | Reserva al confirmar y descuenta al salir, por negocio | `orders.service.ts:773-843` |
| Conteo | La sesión guarda `ubicacionId`, siempre la principal | `inventory-sessions.service.ts:67` |
| Costo | Promedio ponderado por producto, del negocio | `catalog/product-cost.ts:28`, ADR-DAT-009 |
| Plan | Tope por plan con `assertWithinPlan`; `locales` declarado y sin aplicar | `plan-limits.ts:39` |
| Resultados | Rentabilidad del negocio, solo Owner | `reports/profitability.service.ts` |
| Contabilidad | No existe código | SSD-ACC-001 §2 |

## 12. Procesos TO-BE

| ID | Proceso | Pasos | Etapa |
|---|---|---|---|
| P-SUC-01 | Crear sucursal | Plan permite → datos → se crean en una transacción la sucursal, su depósito principal, un punto de venta y su caja → personas | E1 |
| P-SUC-02 | Asignar personas | Elegir persona → todas o lista → rige en el pedido siguiente | E1 |
| P-SUC-03 | Cambiar de sucursal | Selector → el servidor valida → toda la pantalla usa ese contexto | E1 |
| P-SUC-04 | Desactivar sucursal | Sin caja abierta, stock, transferencias ni pedidos pendientes → inactiva; su historia queda | E1 |
| P-SUC-05 | Operar cajas | Elegir caja → abrir, vender, arquear, cerrar, igual que hoy | E2 |
| P-SUC-06 | Pasar efectivo | Sale de una caja → en camino → la otra confirma lo recibido | E2 |
| P-SUC-07 | Transferir mercadería | Pedir → aprobar → preparar → despachar → recibir → resolver diferencia → cerrar | E3 |
| P-SUC-08 | Comprar | Central o local; la recepción define a qué depósito entra | E4 |
| P-SUC-09 | Atender un pedido online | La sucursal asignada reserva, prepara y entrega; reasignar queda registrado | E4 |
| P-SUC-10 | Repartir gastos centrales | Regla vigente → vista previa → confirmar → reversible | E5 |
| P-SUC-11 | Cerrar el período | Controles → cierre → asientos bloqueados | E6 |
| P-SUC-12 | Regularizar al bajar de plan | Elegir qué sucursales siguen → las demás quedan en solo lectura | E1 |

## 13. Catálogo de procesos y subprocesos

| ID | Disparador | Resultado | BPMN |
|---|---|---|---|
| P-SUC-01 | El dueño abre un local | Sucursal lista para vender | `SUC-alta-de-sucursal.bpmn` |
| P-SUC-07 | Falta mercadería en un local | Stock movido, con su diferencia resuelta | `SUC-transferencia-de-stock.bpmn` |
| P-SUC-11 | Fin de mes | Período cerrado, por sucursal y consolidado | `SUC-cierre-consolidado.bpmn` |
| Resto | §12 | §12 | Sin BPMN propio |

## 14. Casos de uso y escenarios

| ID | Caso | Camino alternativo |
|---|---|---|
| UC-SUC-01 | El dueño crea «Sucursal Centro» | El plan no alcanza: se explica y se ofrece el cambio de plan |
| UC-SUC-02 | Una vendedora de Centro cobra en su caja | Manda el id de la caja de Norte: 404 |
| UC-SUC-03 | Centro pide 100 y recibe 95 | 5 faltantes: la transferencia queda en diferencia hasta que se resuelven |
| UC-SUC-04 | El dueño mira el resultado de los dos locales | Sin gastos repartidos, se informa cuánto quedó «sin asignar» |
| UC-SUC-05 | Un negocio de 3 sucursales baja al plan Negocio | Elige una; las otras dos quedan en solo lectura |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-SUC-01 | Como dueño quiero abrir un local sin otra cuenta | Dado un plan con lugar, al crear la sucursal queda con depósito, punto de venta y caja cerrada |
| HU-SUC-02 | Como encargada quiero ver solo mi local | Dada una persona con alcance a A, ningún listado, detalle, búsqueda, exportación ni total incluye datos de B |
| HU-SUC-03 | Como gestor de stock quiero recibir menos de lo enviado | Dado un envío de 100, al recibir 95 el destino suma 95 y los 5 quedan en diferencia |
| HU-SUC-04 | Como dueño quiero un total que cuadre | La suma de las sucursales más «sin asignar» es igual al consolidado, al centavo |
| HU-SUC-05 | Como dueño de un solo local no quiero ver nada nuevo | Con una sucursal no aparece el selector ni un paso extra |

## 16. Reglas de negocio

| ID | Regla | Etapa |
|---|---|---|
| BR-SUC-001 | Todo negocio tiene exactamente una sucursal principal activa. La crea un trigger, como la ubicación principal | E1 |
| BR-SUC-002 | El código de la sucursal es único en el negocio y no se reutiliza | E1 |
| BR-SUC-003 | El tope del plan cuenta sucursales activas y se controla con la fila de `Empresa` bloqueada, para que dos altas simultáneas no lo superen | E1 |
| BR-SUC-004 | La segunda sucursal requiere la bandera `MULTISUCURSAL_HABILITADA`, que se prende con E1 a E3 en producción | E1 |
| BR-SUC-005 | Una sucursal con historia nunca se borra: se desactiva | E1 |
| BR-SUC-006 | No se desactiva con caja abierta, stock, pedidos pendientes o transferencias en curso. Tampoco la principal | E1 |
| BR-SUC-007 | La sucursal de un hecho se fija al crearlo y no se edita. Para corregir, se anula y se rehace | E1 |
| BR-SUC-008 | El servidor calcula el alcance en cada pedido desde la base, nunca desde el JWT ni desde el navegador | E1 |
| BR-SUC-009 | Lo que está fuera del alcance responde 404, igual que lo de otro negocio | E1 |
| BR-SUC-010 | «Todas las sucursales» sirve para mirar. Para vender, mover stock o caja hay que elegir una | E1 |
| BR-SUC-011 | El número de venta sigue único por negocio (D-SAL-03); se muestra junto a la sucursal | E1 |
| BR-SUC-020 | Una caja es de un punto de venta; un punto de venta, de una sucursal. No cambian si la caja tiene movimientos | E2 |
| BR-SUC-021 | El bloqueo RF-09 se toma sobre la caja elegida, no sobre «la caja del negocio» | E2 |
| BR-SUC-022 | Una venta en efectivo entra en la caja abierta de su mismo punto de venta | E2 |
| BR-SUC-023 | Pasar efectivo crea una salida y una entrada enlazadas. No es ingreso ni gasto. La diferencia al recibir exige motivo | E2 |
| BR-SUC-024 | Si una operación bloquea dos cajas, lo hace ordenando por `id`, para evitar bloqueos cruzados | E2 |
| BR-SUC-030 | Una venta descuenta solo del depósito de su punto de venta; si no alcanza, se rechaza y se informa qué sucursal tiene | E3 |
| BR-SUC-031 | Disponible de la sucursal = lotes de la sucursal menos reservas de sus pedidos | E3 |
| BR-SUC-032 | Origen y destino son depósitos distintos y activos del mismo negocio | E3 |
| BR-SUC-033 | Aprobar reserva en el origen; despachar descuenta; recibir suma en el destino. Cada paso ocurre una sola vez | E3 |
| BR-SUC-034 | Despachado = recibido + dañado + faltante + en tránsito, por ítem, siempre. Lo garantiza un CHECK | E3 |
| BR-SUC-035 | Lo que está en tránsito vive en la transferencia, no en un lote: ninguna venta puede tomarlo | E3 |
| BR-SUC-036 | La transferencia viaja al costo del despacho. No es venta, no genera ganancia y no cambia el costo promedio del producto | E3 |
| BR-SUC-037 | El stock en tránsito cuenta en la valuación del negocio y en el promedio ponderado de una compra | E3 |
| BR-SUC-038 | Un faltante se resuelve como pérdida, aparición o devolución al origen, con motivo y responsable. La resuelve alguien que no despachó ni recibió esa transferencia, salvo el OWNER | E3 |
| BR-SUC-039 | Quien despacha puede recibir solo si es OWNER; en los demás casos son personas distintas (D-SUC-09) | E3 |
| BR-SUC-043 | Quien pide mercadería no aprueba su propio pedido, salvo el OWNER | E3 |
| BR-SUC-044 | Lo que llega dañado entra como diferencia con motivo, no como stock vendible. El número de lote y el vencimiento viajan con la mercadería | E3 |
| BR-SUC-040 | El precio de una sucursal reemplaza al general solo si está cargado; las ofertas se calculan después | E4 |
| BR-SUC-041 | Reasignar un pedido libera la reserva de una sucursal y reserva en la otra en la misma transacción, y queda en su historial | E4 |
| BR-SUC-042 | Un producto marcado «no disponible» en una sucursal no se vende ahí, aunque tenga stock | E4 |
| BR-SUC-050 | Consolidado = todos los hechos del negocio. Nunca se calcula sumando reportes ya armados | E5 |
| BR-SUC-051 | Un gasto sin sucursal es «central» y se muestra como «sin asignar» hasta repartirlo | E5 |
| BR-SUC-052 | Repartir suma cero: lo que reciben las sucursales es lo que sale de central. El redondeo va a la última | E5 |
| BR-SUC-053 | El resultado de una sucursal se muestra antes y después de repartir los gastos centrales. El gasto original no se toca | E5 |
| BR-SUC-060 | Cada asiento cuadra en total **y dentro de cada sucursal**, usando la cuenta «Entre sucursales» | E6 |
| BR-SUC-061 | «Entre sucursales» suma cero en el consolidado. Si no, el período no se cierra | E6 |
| BR-SUC-062 | Un hecho genera a lo sumo un asiento por regla y versión: clave única `(businessId, origenTipo, origenId, evento)` | E6 |
| BR-SUC-063 | Un asiento confirmado no se edita ni se borra; se revierte | E6 |
| BR-SUC-064 | El mes se cierra por sucursal y después por negocio. Un asiento que toca dos sucursales necesita el mes abierto en las dos. Reabrir pide motivo (D-ACC-05 A) | E6 |
| BR-SUC-065 | Resultado del negocio = suma de las sucursales más lo central | E6 |

## 17. Validaciones y excepciones

| Situación | Respuesta | Mensaje |
|---|---|---|
| Supera el plan | 409 | «Tu plan Cadena incluye hasta 3 locales…» (mismo mensaje de `plan-limits.ts`) |
| Sucursal ajena o inexistente | 404 | «No encontramos esa sucursal.» |
| Operar con «Todas» | 400 | «Elegí en qué sucursal estás trabajando.» |
| Sucursal inactiva o fuera del plan | 409 | «Esta sucursal está en solo lectura.» |
| Desactivar con pendientes | 409 | Lista lo que falta: «Queda stock de 12 productos y 1 caja abierta.» |
| Stock insuficiente en la sucursal | 400 | «En Centro hay 2. En Norte hay 8.» Otra sucursal solo se nombra si la persona la puede ver |
| Recibir más de lo despachado | 400 | «Enviaron 100; no podés recibir 105.» |
| Otro usuario cambió la transferencia | 409 | «La transferencia cambió mientras la mirabas. Actualizá.» |
| Reintento con la misma clave | 200 | Devuelve la primera respuesta |

## 18. Modelo de dominio y agregados

### 18.1 Agregados

```mermaid
classDiagram
  class Sucursal {
    +id
    +codigo
    +nombre
    +estado
    +principal
    +desactivar()
  }
  class PuntoDeVenta {
    +codigo
    +nombre
    +puntoVentaArca
  }
  class Caja {
    +nombre
    +estado
  }
  class Ubicacion {
    +nombre
    +principal
  }
  class TransferenciaStock {
    +numero
    +estado
    +version
    +aprobar()
    +despachar()
    +recibir()
  }
  class TransferenciaStockItem {
    +solicitado
    +despachado
    +recibido
    +daniado
    +faltante
  }
  Sucursal "1" *-- "1..*" PuntoDeVenta
  Sucursal "1" *-- "1..*" Ubicacion
  PuntoDeVenta "1" *-- "0..*" Caja
  PuntoDeVenta "*" --> "1" Ubicacion : vende de
  TransferenciaStock "1" *-- "1..*" TransferenciaStockItem
  TransferenciaStock "*" --> "1" Ubicacion : origen
  TransferenciaStock "*" --> "1" Ubicacion : destino
```

### 18.2 Terminal

No se crea una tabla de terminales: hoy Wapsell no identifica equipos y nada la usaría. El lugar queda previsto colgando de `PuntoDeVenta`, para cuando se integre un lector de tarjetas.

### 18.3 Empresa legal

Hoy `Empresa` es a la vez cuenta y CUIT. El diseño no agrega una tabla intermedia sin uso. Queda preparado porque `Sucursal` es el único punto donde se colgaría `empresaLegalId`, y los asientos lo tomarían de ahí. Crear esa capa exige cambiar OR-B4-058.

## 19. Modelo de datos conceptual y lógico

| Elemento | Cambio | Clasificación |
|---|---|---|
| `Sucursal`, `PuntoDeVenta`, `MembershipSucursal` | Tablas nuevas | IMPLEMENTADO E1 |
| `Membership.todasLasSucursales` | Columna, por defecto `true` | IMPLEMENTADO E1 |
| `Venta`, `Pedido`, `Compra`, `DevolucionCliente`, `AuditLog` | `sucursalId` | IMPLEMENTADO E1 |
| `Ubicacion.sucursalId` | Columna. Pasa a obligatoria en otro despliegue (§36.1) | IMPLEMENTADO E1 |
| `Caja` | `sucursalId`, `puntoDeVentaId`; único `(businessId, nombre)` en lugar de `(businessId)` | PROPUESTO E2 (DM-CASH-10) |
| `TransferenciaEfectivo` | Tabla nueva | PROPUESTO E2 |
| `TransferenciaStock`, `TransferenciaStockItem`, `TransferenciaStockEvento` | Tablas nuevas | PROPUESTO E3 |
| `Lote` | Único `(productoId, numeroLote, businessId, ubicacionId)`: el mismo lote puede estar en dos depósitos | PROPUESTO E3 |
| `StockNivel` | Mínimo, máximo y seguridad por producto y depósito; sin fila rige `Producto.stockMinimo` | PROPUESTO E3 |
| `PrecioSucursal` | Precio propio y disponibilidad por producto | PROPUESTO E4 |
| `ReglaReparto`, `Reparto` | Reparto de gastos centrales | PROPUESTO E5 |
| `AsientoLinea.sucursalId` | Dimensión en el modelo de SSD-ACC-001 | PROPUESTO E6 |

No se crea una tabla de saldos de stock: el saldo sigue siendo la suma de los lotes (SPEC-INV-001 §20).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Sucursal : tiene
  Sucursal ||--o{ PuntoDeVenta : tiene
  Sucursal ||--o{ Ubicacion : guarda
  PuntoDeVenta ||--o{ Caja : usa
  Membership ||--o{ MembershipSucursal : alcanza
  Sucursal ||--o{ MembershipSucursal : admite
  Sucursal ||--o{ Venta : registra
  Sucursal ||--o{ Pedido : atiende
  Ubicacion ||--o{ Lote : contiene
  Ubicacion ||--o{ TransferenciaStock : origen
  Ubicacion ||--o{ TransferenciaStock : destino
  TransferenciaStock ||--|{ TransferenciaStockItem : lleva
  TransferenciaStock ||--o{ TransferenciaStockEvento : historial
  Lote ||--o{ TransferenciaStockItem : sale
  Caja ||--o{ TransferenciaEfectivo : origen

  Sucursal {
    string id PK
    string businessId FK
    string codigo "unico por negocio"
    string nombre "unico por negocio"
    string direccion
    float lat
    float lng
    string telefono
    string email
    json horario
    string responsableId FK "Membership"
    boolean principal
    boolean atiendeTienda
    string estado "ACTIVA SOLO_LECTURA INACTIVA"
    datetime createdAt
    datetime updatedAt
  }
  PuntoDeVenta {
    string id PK
    string businessId FK
    string sucursalId FK
    string ubicacionId FK "de donde vende"
    string codigo "unico por sucursal"
    string nombre
    int puntoVentaArca "opcional"
    boolean activo
  }
  MembershipSucursal {
    string businessId FK
    string membershipId PK
    string sucursalId PK
  }
  TransferenciaStock {
    string id PK
    string businessId FK
    int numero "unico por negocio"
    string origenId FK
    string destinoId FK
    string estado
    int version "control de cambios"
    string solicitadaPorId FK
    string aprobadaPorId FK
    string despachadaPorId FK
    string recibidaPorId FK
    string motivo
    string idempotencyKey "unica por negocio"
  }
  TransferenciaStockItem {
    string id PK
    string businessId FK
    string transferenciaId FK
    string productoId FK
    string loteOrigenId FK "al despachar"
    decimal solicitado
    decimal aprobado
    decimal despachado
    decimal recibido
    decimal daniado
    decimal faltante
    decimal costoUnitario "al despachar"
  }
  TransferenciaStockEvento {
    string id PK
    string businessId FK
    string transferenciaId FK
    string desde
    string hacia
    string usuarioId FK
    json detalle
    datetime createdAt
  }
  TransferenciaEfectivo {
    string id PK
    string businessId FK
    string cajaOrigenId FK
    string cajaDestinoId FK
    decimal enviado
    decimal recibido
    string estado "EN_CAMINO RECIBIDA CANCELADA"
    string motivoDiferencia
  }
```

Restricciones:
- Toda referencia lleva el negocio: clave foránea `[businessId, xId]` hacia `[businessId, id]`, `RESTRICT` (ADR-DAT-020), y política RLS `negocio`.
- Índice único parcial: una `principal` y una `atiendeTienda` por negocio.
- `CHECK (origenId <> destinoId)` y el CHECK de BR-SUC-034.
- Índices: `Venta (businessId, sucursalId, createdAt)`, `Pedido (businessId, sucursalId, estado)`, `Lote (businessId, ubicacionId, productoId)`, `TransferenciaStock (businessId, estado, updatedAt)`, `AsientoLinea (businessId, periodoId, cuentaId, sucursalId)`.

## 21. Estados y transiciones

### 21.1 Sucursal

```mermaid
stateDiagram-v2
  [*] --> ACTIVA : crear
  ACTIVA --> SOLO_LECTURA : bajar de plan
  SOLO_LECTURA --> ACTIVA : hay lugar en el plan
  ACTIVA --> INACTIVA : desactivar sin pendientes
  SOLO_LECTURA --> INACTIVA : desactivar sin pendientes
  INACTIVA --> ACTIVA : reactivar con lugar en el plan
```

### 21.2 Transferencia de mercadería

```mermaid
stateDiagram-v2
  [*] --> BORRADOR
  BORRADOR --> SOLICITADA : enviar
  BORRADOR --> CANCELADA : cancelar
  SOLICITADA --> APROBADA : aprobar y reservar
  SOLICITADA --> RECHAZADA : rechazar con motivo
  SOLICITADA --> CANCELADA : cancelar
  APROBADA --> PREPARANDO : empezar
  APROBADA --> CANCELADA : cancelar y liberar
  PREPARANDO --> CANCELADA : cancelar y liberar
  PREPARANDO --> EN_TRANSITO : despachar
  EN_TRANSITO --> RECIBIDA_PARCIAL : recibir una parte
  EN_TRANSITO --> RECIBIDA : recibir todo
  EN_TRANSITO --> CON_DIFERENCIA : faltante o daniado
  RECIBIDA_PARCIAL --> RECIBIDA : recibir el resto
  RECIBIDA_PARCIAL --> CON_DIFERENCIA : faltante o daniado
  CON_DIFERENCIA --> CERRADA : resolver
  RECIBIDA --> CERRADA : cerrar
  RECHAZADA --> [*]
  CANCELADA --> [*]
  CERRADA --> [*]
```

El pedido nombraba DISPATCHED e IN_TRANSIT por separado. Se unen en `EN_TRANSITO`: no hay un hecho que los distinga sin un transportista que avise. El momento del despacho queda en el historial.

| Transición | Quién | Efecto en stock | Evento |
|---|---|---|---|
| Aprobar | `STOCK_TRANSFER_APPROVE` en origen | Reserva en origen | `StockTransferApproved` |
| Despachar | `_DISPATCH` en origen | Salida FEFO/FIFO por lote, con su costo | `StockTransferDispatched` |
| Recibir | `_RECEIVE` en destino | Entrada en el depósito destino, mismo número de lote, vencimiento y costo | `StockTransferReceived` |
| Resolver | OWNER o ADMIN con alcance en los dos | Pérdida, aparición o regreso al origen | `StockTransferDiscrepancyResolved` |
| Cancelar | Quien pidió o aprueba | Libera la reserva. Después de despachar no se cancela: se devuelve con otra transferencia | `StockTransferCancelled` |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Contexto: Multisucursal
  Person(duenio, "Dueño", "Mira y administra todas las sucursales")
  Person(equipo, "Equipo", "Opera en sus sucursales")
  Person(contador, "Contador", "Lee la contabilidad")
  System(wapsell, "Wapsell", "Panel, API y tienda")
  System_Ext(mp, "Mercado Pago", "Cobros y suscripción")
  System_Ext(arca, "ARCA", "Padrón y, a futuro, factura")
  Rel(duenio, wapsell, "Administra")
  Rel(equipo, wapsell, "Vende y mueve stock")
  Rel(contador, wapsell, "Consulta")
  Rel(wapsell, mp, "Cobra")
  Rel(wapsell, arca, "Valida CUIT")
```

```mermaid
C4Container
  title Contenedores
  Person(equipo, "Equipo", "")
  Container(panel, "Panel", "React Router", "Selector de sucursal y pantallas")
  Container(api, "API", "NestJS", "Alcance, reglas y transacciones")
  ContainerDb(db, "PostgreSQL", "Prisma y RLS", "Datos por negocio y sucursal")
  Rel(equipo, panel, "Usa")
  Rel(panel, api, "Sesión y x-sucursal-id")
  Rel(api, db, "SQL con app.business_id")
```

```mermaid
C4Component
  title Componentes de la API
  Container(panel, "Panel", "React Router", "")
  Component(guard, "BranchScopeGuard", "Guard", "Resuelve y valida la sucursal")
  Component(access, "BranchAccessService", "Servicio", "Alcance de la persona")
  Component(branches, "BranchesService", "Servicio", "Sucursales y puntos de venta")
  Component(transfers, "StockTransfersService", "Servicio", "Transferencias")
  Component(inv, "InventoryService", "Servicio existente", "Lotes y movimientos")
  Component(limits, "plan-limits", "Módulo existente", "Topes y capacidades")
  ContainerDb(db, "PostgreSQL", "", "")
  Rel(panel, guard, "HTTP")
  Rel(guard, access, "Consulta")
  Rel(branches, limits, "Valida el plan")
  Rel(transfers, inv, "Mueve stock")
  Rel(access, db, "Lee")
  Rel(inv, db, "Escribe")
```

## 23. Arquitectura backend

- Módulo nuevo `apps/api/src/branches/`. Las transferencias van en `inventory/`; el efectivo, en `cash-register/`.
- **Construido en E1:** el alcance lo fija un interceptor global (`branch-scope.interceptor.ts`) y lo aplica `companyScopeExtension` a toda consulta de `forCompany`. Reemplaza al guard, al decorador y al ayudante de los dos puntos siguientes; la cobertura se prueba por modelo.
- **Contexto:** el panel manda `x-sucursal-id` (un id o `todas`). `BranchScopeGuard` corre después de `PermissionsGuard`, lee el alcance desde la base y deja `request.branch = { modo, sucursalId, permitidas[] }`. Sin encabezado y con una sola sucursal permitida, usa esa.
- **Cobertura:** cada endpoint declara `@BranchScope('REQUIRED' | 'FILTER' | 'NONE')`. Una prueba falla si alguno no lo declara, como `endpoint-policy-coverage.spec.ts`.
- **Consultas:** un ayudante único, `branchWhere(ctx)`, arma el filtro. La RLS sigue siendo por negocio; sumar una segunda RLS por sucursal es D-SUC-05.
- **Stock:** `deductStock` y `reservedByProduct` reciben el depósito o la sucursal como parámetro obligatorio, para que el compilador señale cada lugar sin decidir.
- **Capacidades:** `planes.ts` suma `capacidades: Capacidad[]` por plan y `assertCapability()`. Es la única fuente; el panel las recibe de la API.

| Capacidad del pedido | NEGOCIO | CADENA (sugerido) | FRANQUICIA | HOLDING |
|---|---|---|---|---|
| `MULTI_BRANCH` (sucursales) | 1 | 3 | 10 | Sin tope |
| `MULTI_POS` (puntos de venta por sucursal) | 1 | 3 | 10 | Sin tope |
| Depósitos por sucursal | 1 | 2 | 5 | Sin tope |
| Personas en el equipo (hoy) | 2 | 5 | 15 | Sin tope |
| `BRANCH_INVENTORY`, `BRANCH_CASH_MANAGEMENT`, `STOCK_TRANSFER` | — | Sí | Sí | Sí |
| `CENTRALIZED_PURCHASING`, `BRANCH_ANALYTICS` | — | Sí | Sí | Sí |
| `BRANCH_ACCOUNTING_VIEW`, `CONSOLIDATED_ACCOUNTING` | — | Sí | Sí | Sí |
| `ADVANCED_BRANCH_PERMISSIONS` (rol distinto por sucursal) | — | — | Sí | Sí |

Los topes de puntos de venta y depósitos son una propuesta (D-SUC-01). Cadena incluye 5 personas: con 3 locales es menos de 2 por local, y conviene revisarlo.

## 24. APIs, DTOs y contratos

| Endpoint | Permiso | Alcance | Etapa |
|---|---|---|---|
| `GET /sucursales` | `BRANCHES_VIEW` | FILTER | E1 |
| `POST /sucursales`, `PATCH /sucursales/:id` | `BRANCHES_MANAGE` | REQUIRED en el editar | E1 |
| `POST /sucursales/:id/desactivar`, `/reactivar` | `BRANCHES_MANAGE` | REQUIRED | E1 |
| `GET /sucursales/mi-contexto` | `AUTHENTICATED` | NONE | E1 |
| `GET /sucursales/personas`, `PUT /sucursales/personas/:membershipId` | `BRANCH_ACCESS_MANAGE` | NONE, con validación propia | E1 |
| `POST /sucursales/:id/tienda-online` | `BRANCHES_MANAGE` | REQUIRED | E1 |
| `POST /sucursales/:id/puntos-de-venta`, `PATCH /sucursales/:id/puntos-de-venta/:pointId` | `BRANCHES_MANAGE` | REQUIRED | E1 |
| `GET /cajas`, `POST /cajas` | `CASH_VIEW` / `BRANCHES_MANAGE` | FILTER / REQUIRED | E2 |
| `/caja/*` actuales | Los de hoy | REQUIRED; `cajaId` opcional si hay una sola | E2 |
| `POST /caja/transferencias`, `POST /caja/transferencias/:id/recibir` | `CASH_TRANSFER` | REQUIRED | E2 |
| `GET/POST /inventario/transferencias` | `INVENTORY_VIEW` / `STOCK_TRANSFER_REQUEST` | FILTER / REQUIRED | E3 |
| `POST /inventario/transferencias/:id/{aprobar,rechazar,preparar,despachar,recibir,resolver,cancelar}` | El de cada paso | Origen o destino | E3 |
| `GET /reportes/resultados?sucursal=…` | OWNER | FILTER | E5 |

```ts
interface CrearSucursalDto {
  codigo: string; // 1 a 10, A-Z, 0-9 y guion
  nombre: string; // 2 a 60
  direccion?: string;
  telefono?: string;
  email?: string;
  responsableId?: string;
  idempotencyKey: string;
}
interface RecibirTransferenciaDto {
  version: number;
  idempotencyKey: string;
  items: Array<{ itemId: string; recibido: string; daniado?: string; faltante?: string; motivo?: string }>;
}
```

Compatibilidad: ningún endpoint actual cambia de ruta ni pierde campos. Las respuestas suman `sucursal: { id, codigo, nombre }`.

## 25. Eventos de dominio e integración

No hay outbox general en el código (solo el registro de Atribución). Hasta que exista el de D2, los hechos se escriben en la misma transacción que la operación: `TransferenciaStockEvento` y `AuditLog`. Contabilidad los leerá por lote diario y después por evento, como aprobó D-ACC-03 A.

| Evento | Cuándo |
|---|---|
| `BranchCreated`, `BranchDeactivated`, `BranchSetReadOnly` | Ciclo de la sucursal |
| `BranchAccessChanged` | Cambió el alcance de una persona |
| `StockTransferRequested` … `StockTransferClosed` | §21.2 |
| `CashTransferSent`, `CashTransferReceived` | Efectivo entre cajas |
| `OrderBranchReassigned` | Un pedido cambió de sucursal |
| `CostAllocationPosted`, `CostAllocationReversed` | Reparto |

## 26. Arquitectura frontend

- Todas las pantallas siguen la skill `panel-layout` v1.3 y los tokens de `wapsell.css`.
- **Color:** el pedido nombra terracota `#E07A5F` como acento. El Owner decidió el 2026-12-29 no usar más marrón ni terracota, y ninguno de los dos colores del pedido está hoy en el panel. Se usan los tokens vigentes (D-SUC-14).
- El selector vive en el encabezado global. La elección se guarda en su propia cookie (`ws_sucursal`) y la API la valida en cada pedido.
- Con una sola sucursal, el selector no se dibuja.

```mermaid
flowchart TD
  SEL["Selector global"] --> TODAS["Todas las sucursales<br/>solo mirar"]
  SEL --> UNA["Una sucursal<br/>mirar y operar"]
  ORG["Organización"] --> V01["SUC-V01 Sucursales"]
  ORG --> V03["SUC-V03 Puntos de venta"]
  ORG --> V04["SUC-V04 Depósitos"]
  V01 --> V02["SUC-V02 Detalle"]
  V02 --> V05["SUC-V05 Personas"]
  INV["Inventario"] --> V06["SUC-V06 Transferencias"]
  V06 --> V07["SUC-V07 Detalle y recepción"]
  CAJA["Caja"] --> V08["SUC-V08 Pasar efectivo"]
  REP["Reportes"] --> V09["SUC-V09 Por sucursal"]
  CON["Contabilidad, etapa 6"] --> V10["SUC-V10 Consolidado"]
```

## 27. Especificación de vistas y navegación

Estados comunes: carga con esqueleto, vacío con una acción, error con «Reintentar» y sin permiso con explicación. Las tablas filtran por fecha, sucursal, estado y producto según corresponda, y pasan a tarjetas en el celular. Cada control tiene etiqueta y se maneja con teclado.

| Vista | Objetivo y contenido | Acciones | Vacío o bloqueo | Aceptación |
|---|---|---|---|---|
| Selector | Nombre y código de la sucursal; «Todas» si el alcance lo permite | Cambiar | Oculto con una sola | Al cambiar, la pantalla recarga con datos de esa sucursal; con un formulario a medio cargar pide confirmar |
| SUC-V01 Sucursales | Tarjetas con estado, responsable, ventas de hoy y caja abierta o cerrada; uso del plan «2 de 3» | Crear, ver, desactivar | En el tope: explica el plan y enlaza a «Tu plan» | El uso coincide con la base |
| SUC-V02 Detalle | Datos, puntos de venta, depósitos y personas | Editar, desactivar | Al desactivar, lista lo pendiente | No deja desactivar con pendientes |
| SUC-V03 Puntos de venta | Código, nombre, depósito, caja, número de ARCA | Crear, editar, desactivar | «Cada sucursal necesita al menos uno» | El número de ARCA es opcional y se ve aparte del código |
| SUC-V04 Depósitos | Nombre, sucursal, productos y valor a costo | Crear, renombrar, desactivar | No desactiva con stock | El valor suma lo mismo que Inventario |
| SUC-V05 Personas | Matriz persona por sucursal, con «Todas» | Guardar | El OWNER se ve marcado y fijo | El cambio rige en el pedido siguiente, sin volver a entrar |
| SUC-V06 Transferencias | Número, origen, destino, estado, unidades y antigüedad; pestañas «Para enviar», «Para recibir», «Todas» | Nueva | «Todavía no moviste mercadería entre sucursales» | Solo aparecen las que tocan el alcance |
| SUC-V07 Detalle y recepción | Ítems con pedido, enviado, recibido, dañado y faltante; historial | El paso que le toca a la persona | Solo lectura si no le toca | 100 enviados, 95 recibidos y 5 faltantes cuadran antes de guardar |
| SUC-V08 Pasar efectivo | Caja de origen y destino, monto y efectivo esperado | Enviar, recibir | Las dos cajas deben estar abiertas al operar | El esperado de cada caja cambia una vez |
| SUC-V09 Por sucursal | Ventas, ticket promedio, margen y resultado por local y total; «sin asignar» aparte | Filtrar, exportar | Antes de E5, solo lo comercial | Suma de locales más «sin asignar» = total |
| SUC-V10 Consolidado | Resultados, balance y mayor con filtro de sucursal; eliminaciones visibles | Abrir hasta el asiento y su origen | Aviso si el período está abierto | «Entre sucursales» da cero |

### 27.1 Lo que vale para todas

| Tema | Regla |
|---|---|
| Marco | Skill `panel-layout` v1.3: `PageHeader`, `KpiCards`, `.ws-workspace`, `StatusPill` y los tokens vigentes |
| Sucursal | La API aplica la sucursal elegida en el encabezado. Ninguna pantalla la manda por su cuenta ni filtra en el navegador |
| Carga | El panel dibuja en el servidor: la pantalla llega con sus datos. Mientras se guarda, los botones quedan deshabilitados |
| Error | El texto de la API, en un aviso con `role="alert"`, arriba o en la tarjeta que se usó. Lo escrito no se pierde |
| Éxito | Un aviso en la misma tarjeta, sin ventana |
| Fuera de alcance | 404, igual que lo que no existe (BR-SUC-009) |
| Dos clics o un reintento | Lo que mueve mercadería o plata lleva una clave en el formulario: se hace una vez |
| Celular | Debajo de 1280 px, una sola columna; las tablas se desplazan dentro de su tarjeta; controles de 44 px |
| Accesibilidad | Cada control tiene etiqueta visible o `aria-label`; todo se usa con teclado; el color nunca es la única señal |
| Process Intelligence | Ninguna pantalla manda eventos propios. Los hechos los escribe la API (§25, §28) y la visita la cuenta Uso de funciones |

Cada vista lleva su estado: **IMPLEMENTADO** (en `main`), **EN PR** (programado, sin mergear) o **PROPUESTO**.

### 27.2 Selector de sucursal — IMPLEMENTADO

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Elegir en qué sucursal se trabaja. P-SUC-03 |
| Quién | Todo el equipo que alcanza dos o más sucursales sin desactivar. Con una, no se dibuja |
| Dónde | Encabezado global, en todas las pantallas del panel (`BranchSelector.tsx`) |
| Datos | «Todas las sucursales» y las de la persona. La de solo lectura lo dice en su nombre. Las desactivadas no están: se miran desde «Todas» |
| Acción | Al cambiar, `POST /panel/sucursal` guarda la elección en la cookie `ws_sucursal` y vuelve a la lista de la sección, porque lo que estaba abierto puede ser de otra sucursal |
| Validación | La cookie es una preferencia. La API la valida en cada pedido (`x-sucursal-id`) |
| Casos | Si la sucursal guardada ya no es suya, el panel borra la elección y recarga |
| Falta | Con un formulario a medio cargar, pedir confirmación antes de cambiar |
| Endpoints | `GET /sucursales/mi-contexto` |
| Aceptación | La pantalla recarga con datos de esa sucursal. Con «Todas», vender, comprar o mover stock responde «Elegí en qué sucursal estás trabajando.» |

### 27.3 SUC-V01 Sucursales — IMPLEMENTADO

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Ver los locales y abrir otro. P-SUC-01 |
| Ruta y entrada | `/panel/sucursales`, desde Ajustes |
| Quién | La ven Owner y Admin (`BRANCHES_VIEW`). Abrir una, solo el Owner (D-SUC-15) |
| Layout | A la izquierda, la tabla; a la derecha, el detalle de la elegida (V02), sus puntos de venta (V03) y «Abrir una sucursal» |
| Datos | Uso del plan («2 de 3 sucursales»), código, nombre, si es la principal, si atiende la tienda, responsable y estado |
| Acción | Abrir: código, nombre, dirección, teléfono, email y responsable. Se crean juntos la sucursal, su depósito y el punto de venta 01 |
| Validaciones | Código de 1 a 10 letras, números o guiones, único y sin cambio posterior; nombre de 2 a 60, único; email válido; el responsable es del equipo |
| Bloqueos | En el tope del plan: lo explica y enlaza a «Tu plan». Con la bandera apagada: «Abrir más sucursales todavía no está disponible.» |
| Endpoints | `GET /sucursales`, `POST /sucursales` |
| Eventos | `BranchCreated`; auditoría `SUCURSAL_CREADA` |
| Falta | Ventas de hoy y caja abierta o cerrada de cada una: dependen de E2 |
| Aceptación | El uso coincide con la base. Dos altas a la vez no pasan el tope |

### 27.4 SUC-V02 Detalle — IMPLEMENTADO

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Corregir datos, elegir la que atiende la tienda y desactivar. P-SUC-04 |
| Ruta y entrada | `/panel/sucursales?sucursal=<id>`, desde la tabla de V01 |
| Quién | Edita el Owner. El Admin ve los datos de contacto |
| Datos | Nombre, dirección, teléfono, email, responsable y estado. En solo lectura, explica por qué |
| Acciones | Guardar datos; «Que atienda la tienda online» (D-SUC-10 A, exactamente una); desactivar; activar |
| Confirmación | Desactivar pregunta: no se va a poder vender desde ahí y su historial queda |
| Bloqueos | La principal y la que atiende la tienda no se desactivan. Con pendientes, la API los nombra: pedidos sin terminar, mercadería, transferencias (E3) y caja abierta (E2) |
| Endpoints | `PATCH /sucursales/:id`, `POST /sucursales/:id/{desactivar,reactivar,tienda-online}` |
| Eventos | `BranchDeactivated`, `BranchSetReadOnly`; auditoría `SUCURSAL_EDITADA`, `_ACTIVADA`, `_DESACTIVADA`, `_TIENDA_ONLINE` |
| Aceptación | No se desactiva con pendientes. Reactivar pide lugar en el plan |

### 27.5 SUC-V03 Puntos de venta — IMPLEMENTADO

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Los mostradores de un local. P-SUC-01 crea el primero |
| Ruta y entrada | Tarjeta del detalle, en `/panel/sucursales` |
| Quién | El Owner agrega, activa y desactiva. El Admin mira |
| Datos | Código, nombre y estado |
| Acciones | Agregar (código y nombre); activar o desactivar cada uno, con su nombre en la etiqueta del botón |
| Validaciones | Código único en la sucursal. Siempre queda uno activo: «Cada sucursal necesita al menos un punto de venta activo.» |
| Endpoints | `POST /sucursales/:id/puntos-de-venta`, `PATCH /sucursales/:id/puntos-de-venta/:pointId` |
| Eventos | Auditoría `PUNTO_VENTA_CREADO`, `PUNTO_VENTA_EDITADO` |
| Falta | Caja (E2), depósito (con V04) y número de ARCA, opcional y aparte del código (SPEC-BIL-001) |
| Aceptación | No se puede desactivar el último |

### 27.6 SUC-V04 Depósitos — PROPUESTO

Hoy cada sucursal tiene un depósito, que se crea con ella. Mientras sea uno solo, esta pantalla no agrega nada: el stock del depósito es el de la sucursal. Se hace cuando un negocio necesite dos depósitos en el mismo local.

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Ver y nombrar los depósitos de una sucursal. P-SUC-01 crea el primero |
| Quién | Crea, renombra y desactiva el Owner. El Gestor de stock mira los de sus sucursales |
| Datos | Nombre, si es el principal, productos con stock y valor a costo. El costo, solo para quien ve compras (D-SRC-05 A) |
| Acciones | Crear, renombrar, elegir el principal, desactivar |
| Validaciones | Nombre único en el negocio. No se desactiva con stock, con transferencias en curso ni si es el principal |
| Vacío | No existe: toda sucursal tiene al menos uno |
| Endpoints | Por diseñar junto con la pantalla |
| Aceptación | El valor suma lo mismo que Inventario |

### 27.7 SUC-V05 Personas — IMPLEMENTADO

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Decir quién trabaja en cada local. P-SUC-02 |
| Ruta y entrada | Tarjeta «Dónde trabaja cada persona», en `/panel/sucursales`. Aparece con dos o más sucursales |
| Quién | Solo el Owner (`BRANCH_ACCESS_MANAGE`) |
| Datos | Una fila por persona activa, con «Todas» y una casilla por sucursal. El Owner figura marcado y fijo |
| Acción | Guardar, persona por persona |
| Validaciones | Al menos una sucursal, o «Todas». «Todas» incluye las que se abran después |
| Endpoints | `GET /sucursales/personas`, `PUT /sucursales/personas/:membershipId` |
| Eventos | `BranchAccessChanged`; auditoría `SUCURSAL_PERSONAS`, con antes y después |
| Aceptación | Rige en el pedido siguiente, sin volver a entrar |

### 27.8 SUC-V06 Transferencias — EN PR (#934)

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Saber qué hay para enviar y para recibir, y pedir mercadería. P-SUC-07 |
| Ruta y entrada | `/panel/inventario/transferencias`, pestaña de Inventario. Solo en negocios con más de una sucursal, también para quien trabaja en una sola |
| Quién | Owner, Admin y Gestor de stock. Pedir: `STOCK_TRANSFER_REQUEST` |
| Layout | Tres tarjetas que filtran («Para enviar», «Para recibir», «Todas») y la lista |
| Datos | Número, origen → destino, antigüedad, estado, unidades y productos. Lo pendiente, de la más vieja a la más nueva; «Todas», al revés. De a 50 |
| Vacío | «No hay nada para enviar.», «No hay nada en camino.», «Todavía no moviste mercadería entre sucursales.» |
| Endpoints | `GET /inventario/transferencias?vista=&pagina=` |
| Aceptación | Solo aparecen las que tocan las sucursales que se están mirando |

**«Pedir mercadería»** (`/panel/inventario/transferencias/nueva`): buscar productos por nombre o código, agregarlos con su cantidad, elegir de dónde sale y a dónde va, nota opcional. Se puede pedir a una sucursal donde la persona no trabaja: se ve su nombre, no su stock.

`Pedir → el panel revisa sucursales distintas, un producto y cantidades → POST /inventario/transferencias → BR-SUC-032 y unidad de cada producto → transferencia SOLICITADA y su historial → abre V07 → StockTransferRequested`

### 27.9 SUC-V07 Detalle y recepción — EN PR (#934)

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Ver una transferencia y dar el paso que sigue. P-SUC-07 |
| Ruta y entrada | `/panel/inventario/transferencias/:id`, desde V06 |
| Quién | Quien trabaja en el origen o en el destino. La API devuelve en `pasos` lo que esa persona puede hacer ahora, y la pantalla ofrece solo eso |
| Layout | A la izquierda, la mercadería y el historial; a la derecha, una tarjeta por paso |
| Datos | Por producto: pedido, aprobado, enviado, recibido, dañado y no llegó. En el historial: quién, cuándo y motivo |
| Sin paso propio | «El paso que sigue es de otra persona.» |
| Choque | Si otro la movió: «La transferencia cambió mientras la mirabas. Actualizá.» |

| Paso | Qué carga la persona | Confirmación | Efecto |
|---|---|---|---|
| Aprobar | Cantidad por producto, hasta lo pedido | — | Reserva en el origen |
| Rechazar | Motivo, obligatorio | — | Termina |
| Preparar | Nada | — | Avisa que se está armando |
| Despachar | Nada: sale lo aprobado | Sí | Sale del stock, primero lo que vence antes |
| Recibir | Por lote: llegó bien, dañado, no llegó. Motivo si hay diferencia | La cuenta se ve antes de guardar | Entra lo bueno; lo no anotado sigue en camino |
| Resolver | Por lote: se perdió, apareció o volvió. Motivo, obligatorio | Sí | Cierra |
| Cancelar | Motivo, opcional | Sí | Libera lo reservado. Después de despachar no se ofrece |

`Recibir → el panel suma y avisa si no da → POST …/recibir con version y clave → BR-SUC-034, 039 y 044 → lotes, movimientos, historial y auditoría en una transacción → nuevo estado → la pantalla muestra el resultado → StockTransferReceived`

Estados de pantalla:

```mermaid
stateDiagram-v2
  [*] --> Leyendo
  Leyendo --> ConPaso : hay un paso para la persona
  Leyendo --> SoloMirar : el paso es de otra o terminó
  ConPaso --> Guardando : enviar
  Guardando --> Leyendo : guardado
  Guardando --> ConPaso : error, con lo escrito
  ConPaso --> Cambio : otro la movió
  Cambio --> Leyendo : actualizar
```

Aceptación: 100 enviados, 95 recibidos y 5 que no llegaron cuadran antes de guardar. Un doble clic no recibe dos veces.

### 27.10 SUC-V08 Pasar efectivo — PROPUESTO (E2)

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Mover efectivo de una caja a otra sin que parezca ingreso ni gasto. P-SUC-06 |
| Entrada | Caja |
| Quién | `CASH_TRANSFER`: Owner, y Admin si opera las dos sucursales (§6) |
| Datos | Caja de origen y de destino, efectivo esperado de cada una, monto y nota |
| Acciones | Enviar desde una caja; confirmar lo que llegó en la otra (D-SUC-07 A) |
| Validaciones | Las dos cajas abiertas; monto mayor a cero y hasta el efectivo esperado; si llega otro monto, motivo |
| Bloqueos | Una caja cerrada lo dice y no deja seguir |
| Endpoints | `POST /caja/transferencias`, `POST /caja/transferencias/:id/recibir` |
| Eventos | `CashTransferSent`, `CashTransferReceived` |
| Aceptación | El esperado de cada caja cambia una sola vez |

### 27.11 SUC-V09 Por sucursal — PROPUESTO (E5)

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Saber qué local gana plata |
| Entrada | Reportes |
| Quién | Solo el Owner (D-SUC-20) |
| Layout | Período, tarjetas del total y una tabla con una fila por sucursal, una «Sin asignar» y el total |
| Datos | Ventas, ticket promedio, margen, gastos propios, gastos repartidos y resultado, antes y después del reparto (BR-SUC-053). Si faltan costos cargados, lo dice |
| Acciones | Cambiar el período, abrir el detalle de un local, exportar, elegir la regla de reparto (D-SUC-12 A) |
| Vacío | «Todavía no hay ventas en este período.» |
| Endpoints | `GET /reportes/resultados?sucursal=…` |
| Aceptación | Suma de locales más «Sin asignar» = total |

### 27.12 SUC-V10 Consolidado — PROPUESTO (E6)

| Tema | Detalle |
|---|---|
| Objetivo y proceso | Resultados, balance y mayor, por sucursal y del negocio |
| Entrada | Contabilidad |
| Quién | El Owner y, para leer, el contador externo (D-ACC-07) |
| Datos | Estado del período, cuentas con filtro de sucursal y las eliminaciones «Entre sucursales» a la vista |
| Acciones | Filtrar, abrir una cuenta hasta el asiento y el hecho que lo originó, exportar, cerrar el período |
| Bloqueos | Con el período abierto, avisa que los números pueden cambiar. No se cierra si «Entre sucursales» no da cero (BR-SUC-061) |
| Endpoints | Los de SSD-ACC-001 |
| Aceptación | «Entre sucursales» da cero en el consolidado |

### 27.13 Recorrido principal

```mermaid
journey
  title Reponer Centro con mercadería de Norte
  section Centro
    Ve que le falta stock: 2: Gestor de Centro
    Pide mercadería en V06: 4: Gestor de Centro
  section Norte
    Aprueba en V07: 4: Admin de Norte
    Prepara y despacha: 4: Gestor de Norte
  section Centro
    Cuenta y anota lo que llegó: 4: Gestor de Centro
  section Diferencia
    Resuelve lo que faltó: 3: Owner
```

### 27.14 Indicadores

| Indicador | Fórmula |
|---|---|
| Ventas | Mismo conjunto «vendido» de Reportes (BR-FIN-023), filtrado por sucursal |
| Ticket promedio | Ventas / cantidad de operaciones |
| Margen bruto | Ventas − costo de lo vendido (D-FIN-07 B en Finanzas) |
| Resultado del local | Margen bruto − gastos propios − gastos repartidos |
| Rotación | Costo de lo vendido del período / stock promedio a costo |
| Diferencia de transferencias | (Faltante + dañado) / despachado |
| Días de stock | Días del período / rotación |
| Capital inmovilizado | Stock de la sucursal × costo |
| Costo de abastecer | (Flete interno + faltantes) / costo de lo recibido |

Si faltan costos cargados, el indicador lo dice, como ya hace Rentabilidad. EBITDA y resultado neto se muestran recién con asientos (E6).

## 28. Integración con Process Intelligence & Data Mining

- `TransferenciaStockEvento` ya trae caso (`transferenciaId`), actividad, momento y actor, que es lo que PI necesita para reconstruir el proceso.
- Cada evento de ventas, caja y pedidos suma `sucursalId` como atributo.
- Preguntas: demora entre despacho y recepción por par de sucursales, porcentaje con diferencia, transferencias aprobadas y nunca despachadas, pedidos reasignados.
- Conformidad: nadie recibe antes de despachar; quien despacha no recibe.
- Las alertas son sobre procesos y sucursales, nunca puntajes de personas (D-CASH-20).

## 29. Seguridad y aislamiento multi-tenant

| Amenaza | Control |
|---|---|
| Cambiar `x-sucursal-id` o un id en la URL | `BranchScopeGuard` y filtro por alcance; 404 |
| Inferir otra sucursal por totales, búsquedas o exportaciones | Mismo filtro en todos; prueba por endpoint |
| Referencia a una fila de otro negocio | FK compuesta y RLS, como hoy |
| Una ADMIN de A se da acceso a B | Solo el Owner asigna sucursales |
| Persona dada de baja con la pantalla abierta | El alcance se lee de la base en cada pedido |
| Endpoint nuevo sin alcance declarado | Falla la prueba de cobertura |

## 30. Integridad transaccional y concurrencia

- Transferencia: `SELECT … FOR UPDATE` sobre la cabecera y comparación de `version`.
- Despacho: el descuento condicional de `deductStock` (EXISTENTE) evita que dos operaciones tomen la misma unidad.
- Orden de bloqueo: `Empresa` → transferencia → cajas por `id` → lotes por `id`.
- Toda orden que crea o mueve algo lleva `idempotencyKey`, única por negocio.

## 31. Auditoría y trazabilidad

Acciones nuevas de `AuditLog`: `SUCURSAL_CREADA`, `SUCURSAL_EDITADA`, `SUCURSAL_DESACTIVADA`, `SUCURSAL_ALCANCE_CAMBIADO`, `PUNTO_VENTA_*`, `TRANSFERENCIA_*`, `CAJA_TRANSFERENCIA_*`, `PEDIDO_SUCURSAL_CAMBIADA`, `REPARTO_*`. Todas con antes, después, actor y sucursal.

## 32. Observabilidad y métricas

| Métrica | Alerta |
|---|---|
| `branch_scope_denied_total` | Un salto sobre lo normal |
| `stock_transfer_in_transit_age_days` | Más de 7 días |
| `interbranch_balance` | Distinto de 0 |
| `rows_without_branch` | Mayor a 0 después del backfill |

## 33. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-SUC-01 | El alcance agrega como máximo una consulta por pedido |
| RNF-SUC-02 | Los listados con sucursal no hacen consultas por fila |
| RNF-SUC-03 | Con una sola sucursal, las operaciones actuales dan el mismo resultado |
| RNF-SUC-04 | El consolidado de un mes con 10 sucursales responde en menos de 2 segundos |
| RNF-SUC-05 | Las migraciones son aditivas; el cambio a obligatorio va en otro despliegue |

## 34. Testing y estrategia QA

| Escenario del pedido | Prueba | Nivel | Etapa |
|---|---|---|---|
| 1 Aislamiento entre sucursales | Usuario de A contra cada endpoint con ids de B: 404 y sin datos en listados | Integración, generada desde la lista de endpoints | E1 |
| 2 Consolidación | Ventas A 1.000.000 y B 2.000.000 = 3.000.000; transferencia interna no cambia el total | Integración | E5, E6 |
| 3 Transferencia | Stock total igual antes y después; costo conservado | Integración | E3 |
| 4 Parcial | 100 despachados, 95 recibidos, 5 faltantes | Integración y E2E | E3 |
| 5 Caja | Dos cajas abiertas a la vez; cada arqueo con lo suyo | Integración y E2E | E2 |
| 6 Suscripción | Tope, alta simultánea, baja de plan sin pérdida de datos | Integración | E1 |
| 7 Concurrencia | Dos despachos del último stock: uno gana | Integración con dos conexiones | E3 |
| 8 Integridad contable | Propiedad: todo asiento cuadra en total y por sucursal | Unitaria con datos al azar | E6 |

Además, en cada etapa: toda la suite actual sin cambios de resultado con una sucursal.

**Línea base, 2027-01-01, `1ee92a98`:** en esta PC corrieron 36 grupos de la API (planes, caja, inventario, permisos, suscripción, Prisma): 34 pasaron y 2 fallaron. Los dos usan un cliente de Prisma local anterior a las tablas de Atribución y a `AlicuotaIva`. En GitHub, para el mismo commit, «B3 Tenant Isolation Candidate», «B4 Verification Infrastructure» y «Deploy to Hetzner» terminaron bien. No se corrió la suite completa ni las pruebas E2E.

## 35. Criterios UAT

| ID | Criterio | Criterios de aceptación del pedido |
|---|---|---|
| UAT-SUC-01 | Creo la sucursal Centro desde mi cuenta y vendo en ella | 1 |
| UAT-SUC-02 | La vendedora de Centro no ve nada de Norte | 12 |
| UAT-SUC-03 | Vendo en Centro y el stock de Norte no cambia | 2, 4 |
| UAT-SUC-04 | Mando 100, llegan 95, resuelvo 5 | 5, 6 |
| UAT-SUC-05 | Abro y cierro las cajas de los dos locales el mismo día | 2 |
| UAT-SUC-06 | Bajo de plan y no pierdo datos | 13, 14 |
| UAT-SUC-07 | Reparto el alquiler central y lo deshago | 11 |
| UAT-SUC-08 | La suma de los locales da el consolidado | 7, 8, 9, 10 |
| UAT-SUC-09 | Abro una venta vieja y veo su sucursal y quién la hizo | 3, 14 |
| UAT-SUC-10 | Con un solo local, todo sigue igual | 15 |

Los criterios 16 (pruebas críticas) y 17 (documentación) se verifican en cada PR.

## 36. Migración y compatibilidad

### 36.1 Pasos, iguales en cada etapa

1. Migración aditiva: tablas y columnas opcionales, con trigger que completa la sucursal principal (patrón de `20261120010000`).
2. Backfill: todo lo existente pasa a la sucursal principal. Es exacto: hasta hoy hubo un solo local.
3. El código empieza a escribir y leer la sucursal.
4. Control: cero filas sin sucursal.
5. En otro despliegue, la columna pasa a obligatoria.

### 36.2 Vuelta atrás

Mientras haya una sola sucursal, se vuelve al código anterior sin tocar datos. Con dos o más ya no hay vuelta atrás limpia: el código viejo mezclaría cajas y stock. Por eso la bandera de BR-SUC-004 se prende primero en un negocio de prueba.

### 36.3 Lectores de stock que hay que decidir en E3

| Lector | Qué debe usar |
|---|---|
| `inventory.service.ts`, `stock-entries.service.ts`, `inventory-sessions.service.ts`, `inventory.controller.ts` | Sucursal del contexto |
| `sales.service.ts`, `orders.service.ts`, `combo-reader.ts`, `devoluciones.service.ts` | Depósito de la operación |
| `store-catalog.service.ts`, `store-transfer.service.ts` | Sucursal que atiende la tienda |
| `purchases.service.ts` | Depósito de recepción |
| `product-search.service.ts`, `supplier-products.service.ts` | Sucursal del contexto, con el total como dato aparte |
| `product-cost.ts`, `profitability.service.ts` | Todo el negocio, más lo que está en tránsito |
| `order-integrity.service.ts` | Sucursal del pedido |

### 36.4 Baja de plan

Se apoya en el cambio de plan existente (OR-B4-076): al programarlo, el dueño elige qué sucursales siguen. Si no elige, sigue la principal. Al aplicarse, las demás pasan a `SOLO_LECTURA`: se puede mirar, cerrar sus cajas, recibir lo que estaba en camino y transferir su stock, pero no vender. Nada se borra y al subir de plan vuelven.

### 36.5 Estado de la etapa 1

En producción desde el 2027-01-02 (PR #902): §6, §16 (reglas E1), el selector y SUC-V01, V02, V03 y V05. Abrir una segunda sucursal sigue apagado (BR-SUC-004).

| Diferencia con lo diseñado | Queda para |
|---|---|
| Al bajar de plan siguen la principal y las más antiguas; el dueño todavía no elige | Antes de prender la bandera |
| Crear una sucursal no crea su caja, y desactivarla no mira la caja | E2 |
| El punto de venta no guarda su depósito ni su número de ARCA | E3 y SPEC-BIL-001 |
| La sucursal no guarda horario ni ubicación en el mapa | E4 |
| Crear no usa `idempotencyKey`: el código único evita el duplicado | No hace falta |
| Cambiar de sucursal con un formulario a medio cargar no pide confirmar | Antes de prender la bandera |
| El código del punto de venta es único en su sucursal, no en el negocio | Así queda |

### 36.6 Etapa 2, cajas por sucursal

Programada en una rama local, sin subir al 2027-01-02. Su estado y sus diferencias se anotan acá cuando abra su PR.

### 36.7 Estado de la etapa 3

Al 2027-01-02: el requisito D-INV-01 está en `main` (PR #929). El stock por sucursal (PR #930), la API de transferencias (PR #932) y sus pantallas (PR #934) están programados y sin mergear. §36.3 queda resuelta así en el #930.

| Diferencia con lo diseñado | Por qué, o queda para |
|---|---|
| Un depósito por sucursal: el principal | SUC-V04, cuando un negocio necesite dos |
| El stock mínimo y la fecha del último conteo siguen siendo del producto, no de la sucursal | Después de E3 |
| El valor del stock en Rentabilidad sigue a las sucursales que se miran; lo que está en camino cuenta en la que lo envió | D-SUC-16 A. El costo promedio sí pesa todo el negocio |
| Un pedido de la tienda toma siempre la sucursal que atiende la tienda, no la de quien confirma el pago | Corrige la etapa 1 (D-SUC-10 A) |
| La transferencia no tiene BORRADOR, y RECIBIDA es final | Nadie usaría esos dos pasos |
| Se envía y se recibe por lote (`TransferenciaStockLote`), no por producto | BR-SUC-044: el vencimiento viaja con la mercadería |
| Las columnas se llaman `cantidadSolicitada`, `cantidadRecibida`, etc. La API conserva los nombres cortos | ADR-DAT-017: toda cantidad empieza así y lleva 4 decimales |
| Se despacha lo aprobado | Para mandar menos, se cancela y se pide de nuevo |
| Lo perdido no genera otro movimiento de stock: ya salió al despachar. Queda en la transferencia | E5 lo toma de ahí como pérdida |
| La auditoría se llama `TRANSFERENCIA_STOCK_*` | `TRANSFERENCIA_*` ya es la transferencia bancaria de un cliente |

### 36.8 Roadmap por fases

Cada fase es un PR, o varios en orden. Mergear a `main` publica en producción con sus migraciones, y lo hace el Owner. Todas las migraciones previstas solo agregan (D-SUC-21).

| Fase | Entregable | Depende de | Migraciones | Cómo se prueba | Estado al 2027-01-02 |
|---|---|---|---|---|---|
| E1 Sucursales y permisos | Sucursal, punto de venta, alcance, selector | — | `20270124010000`, `20270124020000` | UAT-SUC-01, 02, 06, 10 | En producción |
| E2 Cajas y puntos de venta | Una caja por sucursal, pasar efectivo, V08 | E1 | `20270127020000`, `20270127030000`, en su rama | Dos cajas abiertas y cerradas el mismo día; UAT-SUC-05 | Programada, sin subir |
| E3a Stock por sucursal | Cada local vende, cuenta y carga lo suyo | E1, D-INV-01 | `20270129010000` | `ssd-suc-001-stock`; UAT-SUC-03 | PR #930 |
| E3b Transferencias | Pedir, aprobar, enviar, recibir, resolver | E3a | `20270129020000` a `20270129040000` | `ssd-suc-001-transferencias`; escenarios 3, 4 y 7 de §34 | PR #932 |
| E3c Pantallas | V06 y V07 | E3b | Ninguna | `stock-transfers.test.tsx`; UAT-SUC-04 | PR #934 |
| **Habilitación** | Abrir la segunda sucursal en un negocio de prueba | E2 y E3 en producción, y la lista de abajo | Ninguna | UAT-SUC-01 a 06 y 10, a mano, en ese negocio | Pendiente |
| E4 Compras, pedidos y precios | Recibir en una sucursal, reasignar un pedido, elegir dónde retirar, precio propio | E3 | Precio por sucursal y datos de retiro | BR-SUC-040 a 042: reasignar libera y reserva junto | Sin empezar |
| E5 Resultados por sucursal | V09 y reparto de gastos | E3; SSD-FIN-001 F1 a F3 | Sucursal en el gasto, reglas de reparto | Suma de locales más «sin asignar» = total; UAT-SUC-07, 08 | Sin empezar |
| E6 Contabilidad | V10, asientos y cierres por sucursal | E5; SSD-ACC-001; revisión del contador | Las de SSD-ACC-001 | Todo asiento cuadra en total y por sucursal | Sin empezar |

Antes de la habilitación faltan, además de E2 y E3:

1. El dueño elige qué sucursales siguen al bajar de plan (§36.4): en PR (#938).
2. Cambiar de sucursal con un formulario a medio cargar pide confirmar (§27.2): en PR (#937).
3. «Stock por local» pasa de Franquicia a Cadena en la lista de planes (D-SUC-01 A; `apps/api/src/negocio/planes.ts`).

E4 y E5 no dependen entre sí. Ninguna fase espera una decisión del Owner; E6 espera al contador.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-SUC-01 | Un lector de stock queda sumando todo el negocio | Parámetro obligatorio, tabla §36.3 y prueba con dos depósitos |
| R-SUC-02 | Un endpoint sin filtro muestra otra sucursal | Prueba de cobertura que falla sola |
| R-SUC-03 | La tienda vende stock de un local que no entrega | D-SUC-10 A: la tienda ofrece el stock de la sucursal que elige el Owner |
| R-SUC-04 | Dos contabilidades: la comercial y la contable | BR-SUC-050 y la conciliación de D-FIN-08 A |
| R-SUC-05 | Choque con #884 y #887, abiertos | Empezar desde `main` después de sus merges |
| R-SUC-06 | La contabilidad demora todo | E1 a E4 no dependen de ella |
| R-SUC-07 | Reglas contables equivocadas | El contador revisa E6 antes de programarla |

### 37.2 Decisiones

**APROBADAS** el 2027-01-01 con la columna «Sugerida»; D-SUC-10, el 2027-01-02. Las marcadas ⚠ cambian algo que el Owner ya había aprobado.

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-SUC-01 ⚠ | ¿En qué plan va? Hoy «Stock por local» se ofrece desde Franquicia (D-PLT-03) | Todo desde **Cadena** (3 locales); Franquicia suma cantidad (10) y roles por sucursal | Cadena: sucursales y cajas; stock y contabilidad por local desde Franquicia | Plan nuevo «Wapsell Business» | **A** |
| D-SUC-02 ⚠ | ¿Sucursal es una entidad propia? R8-INV-003 C1 decía que no en el MVP | Sí: `Sucursal`, con `Ubicacion` como su depósito | Usar `Ubicacion` como sucursal | — | **A** |
| D-SUC-03 | ¿Cuándo se puede crear la segunda? | Con E1 a E3 listas, primero en un negocio de prueba | Desde E1 | — | **A** |
| D-SUC-04 | ¿Rol por sucursal? | Un rol por persona y una lista de sucursales; rol distinto por sucursal después | Rol distinto por sucursal desde el inicio | — | **A** |
| D-SUC-05 | ¿Dónde se controla el alcance? | En la API, con prueba de cobertura; RLS por sucursal después | API y RLS desde E1 | — | **A** |
| D-SUC-06 ⚠ | ¿Varias cajas? D-CASH-01 A decía una por negocio | Una o más por punto de venta | Una por sucursal | — | **A** |
| D-SUC-07 | ¿Cómo pasa el efectivo? | En dos pasos: una caja envía y la otra confirma | En un paso | — | **A** |
| D-SUC-08 ⚠ | ¿Se abren los depósitos? D-INV-03 A decía «una sola hasta que un negocio necesite sucursales» | Sí, con transferencias | No | — | **A** |
| D-SUC-09 | ¿Quién aprueba una transferencia? | Siempre alguien del origen; recibe otra persona, salvo el OWNER | Sin aprobación | Aprobación según monto | **A** |
| D-SUC-10 | ¿Qué sucursal prepara los envíos de la tienda? | Una elegida por el dueño; reasignar a mano | La más cercana que tenga todo; cambiar a mano | — | **A**. Se habían aprobado A (acá) y B (en el documento retirado); el Owner resolvió el 2027-01-02: «sí, dejá la sucursal que elijo yo y anotalo en el #910» |
| D-SUC-11 | ¿Precios por sucursal? | Uno general, con precio propio opcional | Siempre iguales | Listas completas por sucursal | **A** |
| D-SUC-12 | ¿Cómo se reparten los gastos centrales? | Quedan «sin asignar» hasta que el dueño elija una regla: partes fijas o según ventas | Siempre según ventas | No se reparten | **A** |
| D-SUC-13 | ¿Orden con la contabilidad? D-ACC-01 A empieza por exportaciones | E1 a E4, resultados de gestión (E5) y después asientos (E6) | Contabilidad completa antes | — | **A** |
| D-SUC-14 ⚠ | ¿Terracota como acento? | No: colores actuales del panel | Sí, como dice el pedido | — | **A** |

Las siguientes vienen del documento que se retiró (§37.3), donde el Owner las aprobó el mismo día:

| ID | Decisión aprobada |
|---|---|
| D-SUC-15 | Solo el Owner crea, edita y cierra sucursales y dice quién trabaja en cada una |
| D-SUC-16 | La mercadería en tránsito es de la sucursal de origen hasta que el destino la recibe |
| D-SUC-17 | Un solo costo por producto en todo el negocio. El flete interno es gasto de la sucursal que recibe |
| D-SUC-18 | Una sola tienda online, donde el cliente elige en qué sucursal retirar (E4) |
| D-SUC-19 | Varias empresas legales: más adelante y con su propia especificación |
| D-SUC-20 | Los resultados los ve solo el Owner, como D-FIN-16 C |
| D-SUC-21 | Las migraciones que solo agregan se preparan en un PR en borrador. Aplicarlas en producción se autoriza aparte |

**Para el contador, antes de E6:** plan de cuentas modelo, cuenta «Entre sucursales», tratamiento de faltantes, documentación del traslado (remito) y puntos de venta de ARCA por local.

### 37.3 Unificación con el documento del PR #890

El 2027-01-01 dos sesiones escribieron un documento con este mismo código y la misma numeración D-SUC-01..14, con preguntas distintas. El Owner aprobó los dos. El 2027-01-02 pidió dejar uno solo. Queda este, porque el código publicado cita sus reglas y etapas. Se retiró `SSD-SUC-001_Sucursales_Puntos_de_Venta_y_Consolidacion_v0.1.md`, que sigue en el historial de git (commit `c6998798`).

Una cita a D-SUC de OR-B4-084 usa la numeración retirada. Equivalencias:

| Número retirado | Tema | Acá |
|---|---|---|
| D-SUC-01 | Plan Cadena | D-SUC-01 |
| D-SUC-02 | Varias cajas por punto de venta | D-SUC-06 |
| D-SUC-03 | Depósitos y transferencias | D-SUC-08 |
| D-SUC-04 | Varias empresas legales | D-SUC-19 |
| D-SUC-05 | Costo único | D-SUC-17 |
| D-SUC-06 | De quién es lo que está en tránsito | D-SUC-16 |
| D-SUC-07 | Alcance por persona | D-SUC-04 |
| D-SUC-08 | Quién ve resultados | D-SUC-20 |
| D-SUC-09 | Quién prepara un envío | D-SUC-10, **reemplazada**: la que elige el Owner |
| D-SUC-10 | Precio por sucursal | D-SUC-11 |
| D-SUC-11 | Una tienda, elegir dónde retirar | D-SUC-18 |
| D-SUC-12 | Gastos centrales | D-SUC-12 y BR-SUC-053 |
| D-SUC-13 | `BRANCHES_MANAGE` solo del Owner | D-SUC-15 |
| D-SUC-14 | Migraciones que solo agregan | D-SUC-21 |

| Etapa retirada | Acá |
|---|---|
| S0 Una puerta para el stock | Requisito de E3 |
| S1 Roles guardados | Hecha (PR #894, OR-B4-084) |
| S2 Sucursal y punto de venta | E1, hecha |
| S3 Cajas, selector y alcance | Selector y alcance en E1, hechos; cajas en E2 |
| S4 Depósitos y transferencias | E3 |
| S5 Pedidos, compras, precios; dinero | E4; el efectivo entre cajas, en E2 |
| S6 Resultado por sucursal | E5 |
| S7 y S8 Asientos, reparto y cierres | E6; el reparto, en E5 |

Diferencias técnicas, resueltas a favor de este documento:

| Tema | Queda | Por qué |
|---|---|---|
| Mercadería en tránsito | Dentro de la transferencia (BR-SUC-035), no en un depósito `TRANSITO` | Ninguna lectura de stock puede tomarla por error. De quién es no cambia: D-SUC-16 |
| Punto de venta fiscal | Un número opcional en el punto de venta, no una tabla | Varios puntos pueden repetirlo. SPEC-BIL-001 decide si necesita más |
| Permisos de transferencia | Uno por paso (§6), no solo `INVENTORY_MOVE` | Pedir, aprobar y recibir son de personas distintas |
| «Administración central» | Lo central es lo que no tiene sucursal (BR-SUC-051), no una sucursal más | No gasta un lugar del plan ni aparece para vender |

Sin cambios: un CUIT por negocio (OR-B4-058), Finanzas solo para el Owner (D-FIN-16 C), costo de lo vendido a reposición (D-FIN-07 B), solo pesos (D-ACC-06 A).

## 38. Matriz de trazabilidad

| Requisito del pedido | Reglas | Datos | Vista | Prueba |
|---|---|---|---|---|
| Administración de sucursales | BR-SUC-001..006 | `Sucursal` | V01, V02 | 1, 6 |
| Puntos de venta | BR-SUC-020 | `PuntoDeVenta` | V03 | 5 |
| Selector y permisos | BR-SUC-008..010 | `MembershipSucursal` | Selector, V05 | 1 |
| Stock por sucursal | BR-SUC-030, 031 | `Lote`, `StockNivel` | V04 | 3, 7 |
| Transferencias | BR-SUC-032..039 | `TransferenciaStock*` | V06, V07 | 3, 4, 7 |
| Caja por sucursal | BR-SUC-020..024 | `Caja`, `TransferenciaEfectivo` | V08 | 5 |
| Precios y pedidos | BR-SUC-040, 041 | `PrecioSucursal`, `Pedido` | Existentes | 1 |
| Contabilidad y consolidación | BR-SUC-050..063 | `AsientoLinea` | V09, V10 | 2, 8 |
| Suscripción | BR-SUC-003, 004, §36.4 | `planes.ts` | V01, «Tu plan» | 6 |

### 38.1 Modelo contable

Un solo plan de cuentas y un solo mayor por negocio (ADR-015 del registro TO-BE). La sucursal es una columna de cada línea. Ejemplo: Norte envía a Centro mercadería que costó $ 100.000.

| Momento | Cuenta | Sucursal | Debe | Haber |
|---|---|---|---|---|
| Despacho | Mercadería en tránsito | Norte | 100.000 | |
| Despacho | Mercadería | Norte | | 100.000 |
| Recepción | Mercadería | Centro | 100.000 | |
| Recepción | Entre sucursales | Centro | | 100.000 |
| Recepción | Entre sucursales | Norte | 100.000 | |
| Recepción | Mercadería en tránsito | Norte | | 100.000 |

Cada sucursal cuadra sola. En el consolidado, «Entre sucursales» suma cero, la mercadería vale lo mismo que antes y no hay venta ni ganancia. Si llegan 95 de 100 y los 5 se pierden, se carga «Pérdida de mercadería» por su costo en la sucursal de origen y se cancela el tránsito. En qué sucursal se carga lo confirma el contador.

Otros movimientos internos:

| Hecho | Tratamiento |
|---|---|
| Efectivo entre cajas | Caja contra «Efectivo en camino» y «Entre sucursales». Nunca ingreso |
| Compra central recibida en Centro | Mercadería en Centro; la deuda con el proveedor, en central; «Entre sucursales» por la diferencia |
| Gasto central | Línea en central; el reparto agrega líneas que suman cero |
| Venta de una sucursal a otra | No existe: es una transferencia |

Como es una sola empresa legal, no hay ganancias internas que eliminar: lo que viaja va al costo.

## 39. Diagramas de secuencia

```mermaid
sequenceDiagram
  actor P as Persona
  participant W as Panel
  participant G as BranchScopeGuard
  participant S as SalesService
  participant D as PostgreSQL
  P->>W: Cobrar en Centro
  W->>G: POST /ventas con x-sucursal-id
  G->>D: Alcance de la persona
  alt Sin alcance
    G-->>W: 404
  else Con alcance
    G->>S: branch = Centro
    S->>D: BEGIN y bloquear la caja elegida
    S->>D: Descontar lotes del depósito de Centro
    S->>D: Venta, pago y movimiento con sucursalId
    S->>D: COMMIT
    S-->>W: Venta
  end
```

```mermaid
sequenceDiagram
  actor N as Norte
  actor C as Centro
  participant T as StockTransfersService
  participant D as PostgreSQL
  C->>T: Pedir 100
  N->>T: Aprobar
  T->>D: Reservar 100 en Norte
  N->>T: Despachar
  T->>D: Salida de 100 de Norte con su costo
  C->>T: Recibir 95, faltan 5
  T->>D: Entrada de 95 en Centro
  T-->>C: CON_DIFERENCIA
  N->>T: Resolver 5 como pérdida
  T->>D: Registrar pérdida y cerrar
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`SUC-alta-de-sucursal.bpmn`](SSD-SUC-001-bpmn/SUC-alta-de-sucursal.bpmn) | P-SUC-01 | TO-BE conceptual |
| [`SUC-transferencia-de-stock.bpmn`](SSD-SUC-001-bpmn/SUC-transferencia-de-stock.bpmn) | P-SUC-07 | TO-BE conceptual |
| [`SUC-cierre-consolidado.bpmn`](SSD-SUC-001-bpmn/SUC-cierre-consolidado.bpmn) | P-SUC-11 | TO-BE conceptual |
