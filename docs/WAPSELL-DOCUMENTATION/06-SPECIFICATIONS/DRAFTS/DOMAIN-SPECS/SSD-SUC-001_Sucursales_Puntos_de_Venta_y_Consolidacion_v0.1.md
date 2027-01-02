# SSD-SUC-001 — Sucursales, puntos de venta y contabilidad consolidada

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el código), **PROPUESTO** (diseño) o **PENDIENTE** (falta una decisión). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones ni despliegues. Las reglas contables y fiscales las tiene que validar un contador antes de programarlas.

## 1. Identificación

| Campo | Valor |
|---|---|
| Versión | 0.1, 2027-01-01 |
| Estado | **DRAFT**. Decisiones D-SUC-01..14 **APROBADAS** por el Owner el 2027-01-01, todas con la opción A (OR-B4-084). Nada implementado |
| Código verificado | `origin/main` `1ee92a98` |
| Por qué no es SPEC-ORG-001 | Ese código ya es Organización: equipo, legajo e identidad. Este documento no lo reemplaza |
| Amplía | SPEC-INV-001 (stock), SPEC-CASH-001 (caja), SPEC-ACC-001 (contabilidad), SSD-FIN-001 (finanzas), SPEC-PLT-001 (planes), `05b-PERFILES-FUNCIONALES-PROPUESTA.md` (perfiles) |
| BPMN | [`SSD-SUC-001-bpmn/SUC-transferir-mercaderia.bpmn`](SSD-SUC-001-bpmn/SUC-transferir-mercaderia.bpmn) |

## 2. Resumen

Un negocio con varios locales tiene que poder operar cada uno por separado y ver el total sin sumar planillas. La idea central: **cada hecho se guarda una sola vez y lleva escrita su sucursal**. Ver una sucursal es filtrar; ver la empresa es no filtrar. Así el consolidado no puede duplicar nada.

Wapsell tiene hoy la mitad de la base de stock (cada lote está en una ubicación) y nada del resto: hay una sola caja por negocio, las ventas no dicen en qué local se hicieron y no existe contabilidad.

Parte de lo pedido contradecía decisiones ya aprobadas (§4). El Owner las resolvió el 2027-01-01 (§20).

## 3. Alcance

**Entra:** sucursales, puntos de venta, varias cajas, depósitos, transferencias de mercadería y de dinero, alcance de las personas por sucursal, compras para varias sucursales, precios y disponibilidad por sucursal, resultados y contabilidad por sucursal y consolidados, gastos centrales distribuidos, cierres, límites por plan.

**No entra:** varias empresas legales con CUIT distinto (se deja preparado, §7.4), emisión de facturas (SPEC-BIL-001), liquidación de sueldos y varias monedas (D-ACC-06 A).

## 4. Conflictos con decisiones aprobadas

| # | Lo pedido | Lo que rige | Se resuelve en |
|---|---|---|---|
| C1 | Varias cajas por negocio | D-CASH-01 A: una sola. En la base, `Caja.businessId` es único | D-SUC-02 |
| C2 | Varios depósitos y transferencias | D-INV-03 A: una ubicación «hasta que un negocio necesite sucursales». La condición se cumpliría ahora | D-SUC-03 |
| C3 | El encargado ve el resultado de su sucursal | D-FIN-16 C: Finanzas solo para el Owner | D-SUC-08 |
| C4 | Plan «Business» de segundo nivel, y «Starter» | D-PLT-03: los planes son Negocio, Cadena, Franquicia y Holding | D-SUC-01 |
| C5 | Stock por sucursal en el segundo nivel | `planes.ts` promete «Stock por local» recién en Franquicia | D-SUC-01 |
| C6 | Acento terracota `#E07A5F` | El Owner retiró terracota y marrón; rige la paleta de `08-WAPSELL-DESIGN-SYSTEM-2.0.md` (coral `#F68677`) | Sin decisión: se usa la paleta vigente |
| C7 | Un permiso distinto por persona y sucursal | AUTH-04: se asignan perfiles, nunca permisos sueltos | D-SUC-07 |
| C8 | Depósitos bancarios y conciliación en Caja | D-CASH-12 A (la caja es solo efectivo) y D-CASH-18 (bancos, en Finanzas) | Sin decisión: van en SSD-FIN-001 F2 |
| C9 | Varias empresas legales, cada una con su CUIT | `Empresa.cuit` es único y D-TEN-03 B: una persona, un negocio | D-SUC-04 |

## 5. AS-IS verificado

| Tema | Qué hay | Evidencia |
|---|---|---|
| Empresa | `Empresa` es a la vez el tenant y la empresa legal (tiene el CUIT) | `schema.prisma`, modelo `Empresa` |
| Sucursal | No existe | Ningún modelo ni columna |
| Depósito | `Ubicacion` con una «Principal» por negocio, creada por un trigger. No hay pantalla ni API para crear otra | Migración `20261120010000_ubicacion_principal` |
| Stock | Es la suma de `Lote.cantidad`. Todo lote tiene ubicación | `schema.prisma`, modelo `Lote` |
| Lecturas de stock | Ninguna filtra por ubicación. Hay unas 20 consultas de `Lote` en inventario, catálogo, tienda, pedidos, combos, compras y reportes | `git grep lote.findMany` |
| Escrituras de stock | En 6 servicios: inventario (2), compras, ventas, pedidos y devoluciones. D-INV-01 A pide una sola puerta de entrada y no está hecha | `tx.lote.create/updateMany` |
| Número de lote | Único por producto y negocio: **el mismo lote no puede estar en dos depósitos** | `@@unique([productoId, numeroLote, businessId])` |
| Costo | Costo de reposición y promedio ponderado, uno por producto y negocio | `Producto.costo`, `costoPromedio` |
| Caja | Una por negocio. Ventas, devoluciones, compras, repartidores y cuenta corriente la buscan por negocio | `cash-lock.ts`, `lockCashRegister(tx, companyId)` |
| Ventas, pedidos, compras | No guardan local | Modelos `Venta`, `Pedido`, `Compra` |
| Roles | Una matriz fija decide. Los roles guardados (`RolNegocio`) solo se comparan | `permissions.guard.ts`, `business-roles.ts` |
| Permiso de transferencias | `INVENTORY_MOVE` existe, sin uso y reservado para esto | D-INV-09 A |
| Planes | Límites centralizados y aplicados, salvo `locales` | `planes.ts`, `plan-limits.ts` |
| Contabilidad | No existe. Diseñada y aprobada (D-ACC-01..09), sin construir | SPEC-ACC-001 |
| Eventos (outbox) | No existe | `attribution-recorder.service.ts:31` |
| Punto de venta fiscal | No existe. `DocumentoProveedor.puntoVenta` es el del proveedor | `schema.prisma` |

## 6. Glosario

| Término | Qué es |
|---|---|
| Negocio (tenant) | La cuenta en Wapsell. Nadie ve datos de otro negocio |
| Empresa legal | Quien tiene el CUIT. Hoy es lo mismo que el negocio |
| Sucursal | Un local físico, o la «Administración central», que no vende |
| Punto de venta | Un puesto donde se vende: mostrador 1, barra, tienda online |
| Punto de venta fiscal | El número habilitado en ARCA. Varios puestos pueden usar el mismo |
| Caja | El cajón con efectivo. Tiene turnos y arqueos |
| Terminal | El equipo desde el que se opera |
| Depósito | Donde está la mercadería (`Ubicacion`). Cada uno es de una sucursal |
| En tránsito | Mercadería que salió y no llegó. Sigue siendo de la empresa, pero no se puede vender |

## 7. TO-BE: modelo de datos

### 7.1 Estructura

```mermaid
erDiagram
  Empresa ||--|{ Sucursal : tiene
  Sucursal ||--|{ PuntoVenta : tiene
  Sucursal ||--|{ Ubicacion : "guarda en"
  Sucursal ||--o{ PuntoVentaFiscal : "factura con"
  PuntoVentaFiscal |o--o{ PuntoVenta : usa
  PuntoVenta ||--o{ Caja : tiene
  PuntoVenta ||--o{ Terminal : "se opera desde"
  Caja ||--o{ AperturaCaja : turnos
  Ubicacion ||--o{ Lote : contiene
  Sucursal ||--o{ Venta : registra
  PuntoVenta ||--o{ Venta : origina
  Sucursal ||--o{ Pedido : prepara
  Sucursal ||--o{ SucursalProducto : ajusta
  Sucursal ||--o{ PerfilAlcance : limita
  Transferencia ||--|{ TransferenciaItem : lleva
  Transferencia ||--o{ TransferenciaRecepcion : recibe
  Ubicacion ||--o{ Transferencia : "origen y destino"
  Sucursal {
    string id
    string businessId
    string codigo "unico por negocio"
    string nombre
    enum tipo "LOCAL CENTRAL"
    enum estado "ACTIVA SUSPENDIDA CERRADA"
    boolean principal
    string responsableId
    json direccionYHorario
  }
  PuntoVenta {
    string codigo "comercial, no es el de ARCA"
    string sucursalId
    string puntoVentaFiscalId
    boolean activo
  }
  PuntoVentaFiscal {
    int numero "el de ARCA, unico por CUIT"
    string sucursalId
  }
```

### 7.2 Cambios sobre lo que existe

| Tabla | Cambio | Riesgo |
|---|---|---|
| `Ubicacion` | `sucursalId` y `tipo` (`DEPOSITO`, `TRANSITO`) | Bajo |
| `Lote` | El único pasa a incluir `ubicacionId` | Medio: toda búsqueda por número de lote debe decir dónde |
| `Caja` | `puntoVentaId`; se quita el único de `businessId` | **Alto**: todo uso de «la caja del negocio» tiene que elegir una |
| `Venta` | `sucursalId`, `puntoVentaId`, `cajaId` | Medio |
| `Pedido` | `sucursalId` (prepara), `sucursalEntregaId`; historial de reasignaciones | Medio |
| `Compra`, `RecepcionCompra` | `sucursalId` que pide; `ubicacionId` que recibe | Bajo |
| `MovimientoStock` | `ubicacionId` y `transferenciaId` | Bajo |
| `Producto` | No cambia: el catálogo es uno. Las excepciones van en `SucursalProducto` | Bajo |

**Tablas nuevas:** `Sucursal`, `PuntoVenta`, `PuntoVentaFiscal`, `Terminal`, `SucursalProducto` (disponible, mínimo, máximo, seguridad, precio propio), `Transferencia` con ítems y recepciones, `TransferenciaFondos`, `PerfilAlcance`. Las contables están en §10.

**Nombres pedidos que no se crean:** `BranchStock` (el stock ya es la suma de lotes; otra tabla sería una segunda verdad), `BranchRole` y `BranchPermission` (es el mismo perfil con alcance) y `ConsolidationView` (es una consulta).

### 7.3 Reglas para todas

- `businessId`, RLS y claves foráneas compuestas con el negocio, como ADR-DAT-020.
- Índices por `(businessId, sucursalId, createdAt)` en ventas, pedidos y asientos.
- Una sucursal, un punto de venta o una caja con historia se cierran, nunca se borran.

### 7.4 Varias empresas legales, más adelante

`Sucursal` podrá apuntar a una `EmpresaLegal`. No se crea ahora: sería una tabla de una sola fila por negocio. Mover mercadería entre CUIT distintos sí es una operación comercial con factura, cuentas recíprocas y eliminaciones, y pide su propia especificación.

## 8. Arquitectura

```mermaid
flowchart LR
  O([Owner]) --> P[Panel React]
  E([Encargado / Cajero]) --> P
  C([Cliente]) --> T[Tienda]
  P --> API[API NestJS]
  T --> API
  API --> DB[(PostgreSQL con RLS)]
  API -.-> ARCA[ARCA]
  API -.-> MP[Mercado Pago]
```

```mermaid
flowchart TB
  G[PermissionsGuard: qué puede] --> S[SucursalScope: dónde puede]
  S --> ORG[Sucursales y puntos de venta]
  S --> TR[Transferencias]
  S --> V[Ventas] & CJ[Caja] & CO[Compras] & PE[Pedidos]
  TR & V & CO & PE --> INV[InventoryService: única puerta de stock]
  V & CJ & CO & TR --> OB[(Outbox)]
  OB --> ACC[Contabilidad]
  ACC --> R[Resultados por sucursal y consolidados]
  ENT[Planes y funciones] --> ORG & TR & ACC
```

**El selector de sucursal es comodidad, no seguridad.** El panel manda la sucursal elegida en cada pedido. La API calcula a cuáles tiene acceso la persona y responde 404 si pide otra. «Todas» significa «todas las que puedo ver».

## 9. Procesos

### 9.1 Transferir mercadería

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> REQUESTED: pedir
  REQUESTED --> APPROVED: aprobar
  REQUESTED --> REJECTED: rechazar con motivo
  APPROVED --> PREPARING: preparar
  PREPARING --> IN_TRANSIT: despachar
  IN_TRANSIT --> RECEIVED: llega todo
  IN_TRANSIT --> PARTIALLY_RECEIVED: llega una parte
  PARTIALLY_RECEIVED --> RECEIVED: llega el resto
  PARTIALLY_RECEIVED --> DISCREPANCY: se declara diferencia
  IN_TRANSIT --> DISCREPANCY: daño o faltante
  DISCREPANCY --> CLOSED: se resuelve
  RECEIVED --> CLOSED
  DRAFT --> CANCELLED
  REQUESTED --> CANCELLED
  APPROVED --> CANCELLED
  PREPARING --> CANCELLED
  CLOSED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

`DISPATCHED`, pedido como estado aparte, se guarda como fecha y persona del despacho: la mercadería que salió ya está en tránsito, y dos estados para lo mismo se desincronizan.

```mermaid
sequenceDiagram
  participant N as Norte (destino)
  participant C as Centro (origen)
  participant API
  participant DB
  N->>API: pide 100
  C->>API: aprueba
  Note over API,DB: se reservan 100 en Centro
  C->>API: despacha (clave de idempotencia)
  API->>DB: bloquea lotes, Centro −100, Tránsito +100
  N->>API: recibe 95
  API->>DB: Tránsito −95, Norte +95
  Note over DB: 5 siguen en Tránsito
  C->>API: resuelve la diferencia
  API->>DB: Tránsito −5 con motivo
```

**Cómo no se duplica el stock:** «En tránsito» es una ubicación más. Despachar mueve lotes ahí; recibir los saca. La suma de la empresa no cambia y, como esa ubicación no es vendible, nadie vende lo que está en el camión.

**Después del despacho no se cancela:** se hace una devolución, que es otra transferencia enlazada a la primera.

### 9.2 Mover dinero entre sucursales

Retiro en la caja de origen → `TransferenciaFondos` en camino → ingreso en la caja de destino, confirmado por quien la recibe. Una diferencia se resuelve con motivo. Nunca se mezcla con una transferencia de mercadería.

### 9.3 Pedido online

Al entrar, se asigna a una sucursal: la que eligió el cliente para retirar o la que define la regla del negocio para envíos (D-SUC-09). Reasignarlo libera la reserva en una y la toma en la otra, en una sola transacción, con motivo e historial. La venta es de la sucursal que lo preparó.

### 9.4 Compra central

Una compra, varias recepciones: cada una dice qué depósito recibe y cuánto. La deuda con el proveedor es una sola, de la empresa. El flete se reparte por el valor de lo recibido.

## 10. Modelo contable

### 10.1 Un libro, con la sucursal en cada línea

Hay un solo plan de cuentas y un solo diario (ADR-015, D-ACC-02 A). Las sucursales no son empresas: son una etiqueta obligatoria en la línea del asiento.

```mermaid
erDiagram
  PeriodoContable ||--o{ Asiento : contiene
  Asiento ||--|{ AsientoLinea : tiene
  CuentaContable ||--o{ AsientoLinea : imputa
  Sucursal ||--o{ AsientoLinea : "es de"
  AsientoLinea ||--o{ AsientoLineaDimension : clasifica
  Dimension ||--o{ AsientoLineaDimension : "centro de costo, canal..."
  ReglaDistribucion ||--o{ EjecucionDistribucion : aplica
  EjecucionDistribucion ||--|| Asiento : genera
  Asiento {
    string origenTipo
    string origenId
    string regla "unico con origen"
    string revierteId
  }
  AsientoLinea {
    decimal debe
    decimal haber
    string sucursalId "obligatorio"
  }
```

Sucursal es columna porque se consulta siempre. Las demás (punto de venta, centro de costo, departamento, proyecto, familia, canal) van en la tabla de dimensiones: agregar una no cambia el esquema. La empresa legal se deduce del negocio.

### 10.2 Invariantes

| ID | Regla |
|---|---|
| INV-SUC-01 | En todo asiento, Debe = Haber |
| INV-SUC-02 | Además, **Debe = Haber dentro de cada sucursal** del asiento. Por eso cada una tiene su propio balance de comprobación |
| INV-SUC-03 | La cuenta «Entre sucursales» suma cero en la empresa, siempre |
| INV-SUC-04 | Un hecho genera un solo asiento por regla: único `(businessId, origenTipo, origenId, regla)`. Un reintento no duplica |
| INV-SUC-05 | Un asiento contabilizado no se edita ni se borra; se revierte con otro |
| INV-SUC-06 | No se contabiliza en un período cerrado |
| INV-SUC-07 | Resultado de la empresa = suma de los resultados de todas las sucursales, incluida la Central |

### 10.3 Asientos tipo

«Inter» es la cuenta «Entre sucursales». Importes de ejemplo.

| Hecho | Sucursal | Debe | Haber |
|---|---|---|---|
| Venta de $ 12.100 en efectivo, costo $ 6.000 | Centro | Caja 12.100 | Ventas 10.000; IVA débito 2.100 |
| | Centro | Costo de ventas 6.000 | Mercaderías 6.000 |
| Gasto de luz $ 50.000 | Norte | Servicios 50.000 | Caja 50.000 |
| Despacho de 100 unidades a $ 1.000 | Centro | En tránsito 100.000 | Mercaderías 100.000 |
| Recepción de 95 | Centro | Inter 95.000 | En tránsito 95.000 |
| | Norte | Mercaderías 95.000 | Inter 95.000 |
| Faltan 5, se dan por perdidas | Centro | Faltantes 5.000 | En tránsito 5.000 |
| Se reparten $ 100.000 de gastos centrales, 60/40 | Central | Inter 100.000 | Gastos distribuidos 100.000 |
| | Centro | Gastos centrales asignados 60.000 | Inter 60.000 |
| | Norte | Gastos centrales asignados 40.000 | Inter 40.000 |

Así queda la transferencia consolidada: Mercaderías −5.000 y Faltantes +5.000. Inter da 0. No hay venta, ni ingreso, ni ganancia.

La venta del ejemplo supone un responsable inscripto. Un monotributista no separa IVA.

**En tránsito es del origen** hasta que el destino confirma: quien despacha responde por lo que no llegó (D-SUC-06).

### 10.4 Costo

El costo promedio sigue siendo uno por producto en toda la empresa. Mover mercadería no lo cambia. El flete interno es gasto de la sucursal que recibe, y así se ve cuánto cuesta abastecerla sin inventar un costo por local (D-SUC-05).

En el resultado de gestión rige D-FIN-07 B: costo de reposición.

### 10.5 Distribución de gastos centrales

- Criterios: porcentaje fijo, ventas, personas, metros, operaciones, unidades u otro cargado a mano.
- Cada ejecución guarda la regla, la base usada, el período, el importe por sucursal y quién la corrió.
- El gasto original no se toca. Deshacer una distribución es revertir su asiento.
- El redondeo va a la sucursal de mayor importe, para que la suma dé exacta.
- El resultado se muestra **antes y después** de distribuir. Una sucursal no es mala por cargar con un costo que no maneja.

### 10.6 Cierres

| Cierre | Qué bloquea | Quién |
|---|---|---|
| Caja | El turno | Quien tiene `CASH_CLOSE`. Igual que hoy |
| Mes de una sucursal | Asientos de esa sucursal en ese mes | Owner |
| Mes de la empresa | Todos los asientos del mes | Owner; exige todas las sucursales cerradas |

Cerrar una sucursal no cierra la empresa. Un asiento que toca dos sucursales necesita el mes abierto en ambas. Reabrir pide motivo y queda en la auditoría (D-ACC-05 A). Antes de cerrar se controla que no haya turnos de caja abiertos ni hechos sin contabilizar; las transferencias en tránsito se listan, pero no bloquean.

### 10.7 De los hechos a los asientos

El hecho y su evento se guardan en la misma transacción. Un proceso toma el evento y escribe el asiento; INV-SUC-04 impide duplicar. Es la D-ACC-03 A. Hasta que exista el outbox corre un lote diario con la misma clave única.

## 11. Reglas de negocio

| ID | Regla |
|---|---|
| BR-SUC-01 | Todo negocio tiene una sucursal principal. Con una sola, el panel no muestra selector ni palabras nuevas |
| BR-SUC-02 | No se cierra una sucursal con stock, caja abierta, pedidos en curso o transferencias sin cerrar |
| BR-SUC-03 | No se cierra la sucursal principal sin elegir otra |
| BR-SUC-04 | Una venta descuenta stock de los depósitos vendibles de su sucursal, nunca de otra |
| BR-SUC-05 | La caja de la venta es la del turno abierto de quien vende |
| BR-SUC-06 | Origen y destino son distintos y del mismo negocio |
| BR-SUC-07 | Aprueba el origen. Quien pide no aprueba, salvo el Owner |
| BR-SUC-08 | No se recibe más de lo despachado. Un sobrante es una diferencia |
| BR-SUC-09 | Lo que llega dañado entra como diferencia con motivo, no como stock vendible |
| BR-SUC-10 | El vencimiento y el número de lote viajan con la mercadería |
| BR-SUC-11 | Precio: el de la sucursal si existe; si no, el general |
| BR-SUC-12 | Un producto no disponible en una sucursal no se vende ahí, aunque tenga stock |

## 12. Permisos

Perfiles de hoy más un **alcance**: dónde valen. Sin alcance cargado valen en todas, así nadie pierde acceso al migrar.

| Acción | Permiso | Owner | Admin | Encargado | Cajero | Stock |
|---|---|---|---|---|---|---|
| Crear, editar o cerrar sucursales | Nuevo `BRANCHES_MANAGE` | Sí | No | No | No | No |
| Asignar personas a sucursales | `USERS_MANAGE` | Sí | Según `asignaRoles` | No | No | No |
| Pedir mercadería | `INVENTORY_MOVE` | Todas | Su alcance | Su alcance | No | Su alcance |
| Aprobar, despachar, recibir | `INVENTORY_MOVE` en esa sucursal | Todas | Su alcance | Su alcance | No | Su alcance |
| Resolver una diferencia | `INVENTORY_ADJUST`, y no haber despachado ni recibido esa transferencia | Sí | Su alcance | No | No | Su alcance |
| Abrir y cerrar caja | `CASH_OPEN`, `CASH_CLOSE` | Todas | Su alcance | Su alcance | Su alcance | No |
| Resultado por sucursal y consolidado | Rol Owner | Sí | No | No | No | No |

El Administrador tiene hoy todos los permisos salvo los excluidos a mano en `canonical-permissions.ts`: hay que excluir `BRANCHES_MANAGE` ahí, o lo recibiría solo. En un negocio donde nadie más puede resolver la diferencia, la resuelve el Owner.

Encargado y Cajero existen como plantilla y **nadie los puede tener todavía**: antes tienen que decidir los roles guardados (P1 de `05b`, D-PRO-01).

## 13. Planes

| Función | Negocio | Cadena | Franquicia | Holding |
|---|---|---|---|---|
| Sucursales (`locales`, ya definido) | 1 | 3 | 10 | A convenir |
| Puntos de venta | 1 | 6 | 30 | A convenir |
| Depósitos | 1 | 6 | 30 | A convenir |
| `MULTI_BRANCH`, `MULTI_POS`, `BRANCH_INVENTORY`, `BRANCH_CASH_MANAGEMENT`, `STOCK_TRANSFER` | — | Sí | Sí | Sí |
| `CENTRALIZED_PURCHASING`, `BRANCH_ANALYTICS` | — | Sí | Sí | Sí |
| `BRANCH_ACCOUNTING_VIEW`, `CONSOLIDATED_ACCOUNTING` | — | Sí | Sí | Sí |
| `ADVANCED_BRANCH_PERMISSIONS` | — | — | Sí | Sí |

Los números de puntos de venta y depósitos son propuestas (D-SUC-01). Cadena incluye 5 personas: **con 3 sucursales puede quedar corto**.

- Las funciones se agregan a `planes.ts` y se consultan por `plan-limits.ts`. Ningún módulo pregunta por el nombre del plan.
- Bajar de plan no borra nada. El Owner elige qué sucursales quedan activas; las otras pasan a solo lectura y se pueden vaciar por transferencia.
- Vencimiento, suspensión y gracia: lo que ya existe en SPEC-PLT-001, sin otro mecanismo.

## 14. API propuesta

| Método y ruta | Para qué |
|---|---|
| `GET/POST /sucursales`, `PATCH /sucursales/:id`, `POST /sucursales/:id/{suspender,reactivar,cerrar}` | Administrar sucursales |
| `GET/POST /sucursales/:id/puntos-venta`, `PATCH /puntos-venta/:id` | Puntos de venta |
| `GET/POST /sucursales/:id/depositos`, `PATCH /depositos/:id` | Depósitos |
| `GET/POST /cajas`, `PATCH /cajas/:id` | Cajas |
| `GET/POST /transferencias`, `GET /transferencias/:id` | Listar, pedir y ver |
| `POST /transferencias/:id/{aprobar,rechazar,preparar,despachar,recibir,resolver,cancelar,devolver}` | Avanzar |
| `GET/POST /transferencias-fondos`, `POST /transferencias-fondos/:id/recibir` | Dinero |
| `GET /reportes/sucursales?desde&hasta` | Comparación |
| `GET /contabilidad/{diario,mayor,balance,resultados}?sucursalId` | Sin `sucursalId`: consolidado |
| `POST /contabilidad/distribuciones`, `POST /contabilidad/distribuciones/:id/revertir` | Gastos centrales |
| `POST /contabilidad/periodos/:id/{cerrar,reabrir}` | Cierres |

Las rutas de hoy no cambian: sin sucursal usan la principal. Si el negocio tiene varias y el dato hace falta, responden 400 `SUCURSAL_REQUERIDA`. Despachar, recibir y mover dinero exigen clave de idempotencia.

## 15. Pantallas

- **Encabezado:** selector de sucursal, visible solo con dos o más.
- **Organización:** empresa, sucursales, puntos de venta, depósitos, asignaciones.
- **Inventario → Transferencias:** por recibir, por despachar, historial. Recibir se piensa para el celular, con el escáner que ya existe.
- **Contabilidad:** resumen, consolidado, por sucursal, diario, mayor, plan de cuentas, distribución, cierres.
- **Reportes:** comparación de sucursales, con enlace del número a la operación.

Todas contemplan vacío, carga, error, sin permiso y confirmación. Paleta vigente, sin terracota (C6).

## 16. Indicadores

| Indicador | Fórmula |
|---|---|
| Ventas netas | Ventas confirmadas − devoluciones − IVA, si corresponde |
| Margen bruto | Ventas netas − costo de lo vendido |
| Resultado de la sucursal | Margen bruto − gastos propios. Se muestra antes y después de los gastos centrales |
| Ticket promedio | Ventas netas ÷ cantidad de ventas |
| Rotación | Costo de lo vendido ÷ stock promedio valorizado |
| Días de stock | Días del período ÷ rotación |
| Capital inmovilizado | Stock de la sucursal × costo |
| Costo de abastecer | Flete interno + faltantes, sobre el costo recibido |
| EBITDA y resultado neto | Recién con asientos (etapa S7). Antes no se muestran |

Si faltan costos cargados, el indicador lo dice, como ya hace Rentabilidad.

## 17. Seguridad y concurrencia

| Riesgo | Control |
|---|---|
| Ver otra sucursal cambiando el id | Alcance calculado en el servidor; 404. Prueba por cada ruta |
| Ver otro negocio | RLS y cliente por negocio, como hoy |
| Consolidado que filtra datos | «Todas» se limita al alcance de la persona |
| Dos ventas por el último producto | Actualización condicional del lote, como hoy |
| Dos transferencias cruzadas que se bloquean | Lotes bloqueados siempre en orden de id |
| Doble clic al despachar o recibir | Clave de idempotencia y cambio de estado condicional |
| Aprobarse a uno mismo | BR-SUC-07, más las separaciones SOD de `05b` §5 |

El alcance por sucursal se aplica en la API y no con RLS: «Todas» y los reportes necesitan varias a la vez. RLS sigue separando negocios.

Todo cambio de sucursal, alcance, transferencia, distribución y cierre va a la auditoría existente.

## 18. Migración

1. **Agregar** tablas y columnas que admiten vacío. Nada cambia para nadie.
2. **Completar**: una sucursal «Principal» y un punto de venta por negocio; todo lo anterior apunta ahí. En lotes y medible.
3. **Escribir** en ambos sentidos; un trigger pone la principal si el código no la manda, igual que hoy con `Ubicacion`.
4. **Exigir** el dato cuando haya 0 filas vacías.
5. **Quitar** el único de `Caja` y abrir la segunda sucursal, con la función apagada por defecto.

Los pasos 1 a 3 se deshacen sin pérdida. El 5 no, desde que un negocio abre su segunda caja. Cada paso es un PR y cada migración en producción pide autorización.

## 19. Etapas y pruebas

| Etapa | Qué queda funcionando | Migración | Depende de |
|---|---|---|---|
| S0 | Una sola puerta para el stock (D-INV-01 A) | No | Ya aprobada |
| S1 | Los roles guardados deciden: Encargado y Cajero se pueden asignar | Posible | D-PRO-01 |
| S2 | Sucursal y punto de venta; todo cae en la principal. Sin cambios visibles | Sí | D-SUC-01, 04 |
| S3 | Varias cajas, ventas por sucursal, selector y alcance | Sí | S1, S2, D-SUC-02, 07 |
| S4 | Depósitos y transferencias de mercadería | Sí | S0, S3, D-SUC-03, 05, 06 |
| S5 | Pedidos, compras, precios y disponibilidad por sucursal; transferencias de dinero | Sí | S4, D-SUC-09, 10 |
| S6 | Resultado de gestión por sucursal y comparación | No | S5, SSD-FIN-001 F1 a F3 |
| S7 | Asientos, mayor, balances por sucursal y consolidado | Sí | SPEC-ACC-001, outbox, contador |
| S8 | Distribución de gastos y cierres | Sí | S7 |

| Escenario | Prueba de aceptación | Etapa |
|---|---|---|
| 1 Aislamiento | Con tres sucursales, una venta en Centro no mueve stock, caja ni reportes de Norte; el cajero de Norte recibe 404 en Centro | S3, S4 |
| 2 Consolidación | INV-SUC-01, 02, 03 y 07 con ventas y gastos al azar en tres sucursales | S7 |
| 3 Transferencia | La suma de stock y su valor no cambian en ningún paso; 0 ventas creadas | S4 |
| 4 Parcial | 100 enviadas, 95 recibidas: 5 en tránsito, diferencia, cierre con $ 5.000 en faltantes | S4, S7 |
| 5 Caja | Dos turnos abiertos a la vez; cada arqueo cuenta solo lo suyo | S3 |
| 6 Plan | Negocio no crea la segunda sucursal; Cadena no crea la cuarta; bajar de plan no borra | S2, S3 |
| 7 Concurrencia | 50 ventas y despachos simultáneos: stock nunca negativo, sin bloqueos mutuos | S4 |
| 8 Integridad | Reprocesar un evento no crea otro asiento; un período cerrado rechaza; una reversión deja saldo 0 | S7 |

Un negocio de una sola sucursal tiene que pasar todas las pruebas actuales sin cambios en cada etapa.

## 20. Decisiones

**APROBADAS** por el Owner el 2027-01-01, todas con la opción A («sí, apruebo las 14»). La columna «Sugerida» queda como registro. D-SUC-14 autoriza migraciones que solo agregan, en un PR en borrador; aplicarlas en producción se autoriza aparte.

| ID | Pregunta | A | B | Sugerida |
|---|---|---|---|---|
| D-SUC-01 | ¿Qué plan es «Business»? | El actual Cadena, con las funciones de §13 | Un plan nuevo | A: ya ofrece 3 locales |
| D-SUC-02 | ¿Varias cajas? Cambia D-CASH-01 | Sí, por punto de venta | Una por sucursal | A |
| D-SUC-03 | ¿Se abren depósitos y transferencias? D-INV-03 pasa de A a B | Sí | Todavía no | A |
| D-SUC-04 | ¿Varias empresas legales? | Después, con su especificación | Ahora | A |
| D-SUC-05 | ¿Costo por sucursal? | Uno para la empresa; flete aparte | Uno por sucursal | A |
| D-SUC-06 | ¿De quién es lo que está en tránsito? | Del origen hasta que se recibe | Del destino desde que sale | A |
| D-SUC-07 | ¿Cómo se limita a una persona? | Perfil con alcance; vacío es todas | Roles distintos por sucursal | A |
| D-SUC-08 | ¿Quién ve resultados? | Solo el Owner, como D-FIN-16 C | También el encargado, solo su sucursal | A al principio |
| D-SUC-09 | ¿Qué sucursal prepara un envío? | La más cercana que tenga todo | La que elija el Owner | A, con cambio a mano |
| D-SUC-10 | ¿Precio distinto por sucursal? | Sí, como excepción | Un precio para todas | A |
| D-SUC-11 | ¿La tienda online es una sola? | Sí, y se elige dónde retirar | Una por sucursal | A |
| D-SUC-12 | ¿Repartir gastos centrales? | Opcional; siempre se ve antes y después | Obligatorio | A |
| D-SUC-13 | ¿Permiso nuevo para sucursales? | `BRANCHES_MANAGE`, solo Owner | Usar el rol Owner sin permiso nuevo | A |
| D-SUC-14 | ¿Se autorizan las migraciones de S2? | Sí, las que solo agregan, en un PR en borrador | No | A |

**Para el contador:** plan de cuentas modelo, cuenta «Entre sucursales», tratamiento de faltantes, documentación del traslado (remito) y puntos de venta ARCA por local.

## 21. Riesgos

| Riesgo | Efecto | Qué se hace |
|---|---|---|
| La caja única se usa en 9 archivos: caja, ventas, compras, devoluciones, repartidores, cuenta corriente, alta de negocio y procesos | Un olvido mueve plata en la caja equivocada | Cambiar la función central para que exija la caja: lo que falte no compila |
| Unas 20 consultas suman stock sin mirar dónde | Vender lo que está en otro local o en camino | S0 primero, y una prueba que prohíba leer `Lote` fuera de Inventario |
| Hacer contabilidad sin contador | Libros que no sirven | S7 no arranca sin su visto bueno |
| PR abiertos que cambian el esquema (#884, #888) | Conflictos | S2 arranca después de que se resuelvan |
| Construir todo sin un negocio que lo use | Meses de trabajo sin ventas | Cada etapa sirve sola; S3 se prueba con un negocio real antes de S5 |

## 22. Trazabilidad con el pedido

| Pedido | Sección | Etapa |
|---|---|---|
| 3.1 a 3.3 Estructura, sucursales, puntos de venta | 7, 11 | S2, S3 |
| 3.4, 3.5 Consola y selector | 8, 15 | S3 |
| 3.6, 3.7 Inventario y transferencias | 7, 9.1 | S4 |
| 3.8 Caja | 9.2, 10.6 | S3, S5 |
| 3.9 Contabilidad | 10 | S7, S8 |
| 3.10 a 3.12 Precios, compras, pedidos | 9.3, 9.4, 11 | S5 |
| 3.13 Reportes | 16 | S6, S7 |
| 5 Suscripción | 13 | S2, S3 |
| 7, 8 Seguridad y pruebas | 17, 19 | Todas |
