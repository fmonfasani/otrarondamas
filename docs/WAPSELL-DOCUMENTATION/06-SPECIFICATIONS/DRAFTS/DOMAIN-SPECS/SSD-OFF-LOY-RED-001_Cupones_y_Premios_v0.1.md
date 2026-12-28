# SSD-OFF-LOY-RED-001 — Cupones de creador y premios en cupón

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-OFF-LOY-RED-001 (la «adenda OFF/LOY» del plan maestro, escrita como SSD completo) |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-OFL-01..07 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Respeta como aprobadas D-ATR-03 A («el código solo mide, por ahora; el descuento en una segunda etapa, por Ofertas») y OR-B4-046 D5 («los descuentos nunca se suman») |
| Fecha | 2026-12-21 |
| Módulo | Extensión de `offers/` y `loyalty/` (EXISTENTES) para la Red |
| Se usa en | **Ambos**: Panel (Mercadería → Ofertas) y tienda o mostrador (aplicar el cupón); App del creador (su cupón y sus premios) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-ATR-001, SPEC-SAL-001 |
| Depende de | SSD-ATR-001 (códigos de creador), SSD-BST-001 (premios), Ofertas y precio final EXISTENTES (`best-price.ts`) |
| Bloquea | Nada |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-OFF-LOY-RED-001-bpmn/`](SSD-OFF-LOY-RED-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, con las 40 secciones. **Hallazgo:** no hay SPEC de Ofertas ni de Fidelización a los que agregar la adenda; se escribe como SSD completo. Ofertas, reglas de fidelización y el cálculo del mejor precio EXISTEN; los cupones son TO-BE. Es la «segunda etapa» que D-ATR-03 dejó para después |
| 0.2 | 2026-12-28 | El Owner aprueba D-OFL con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Define dos cosas que usan Ofertas para la Red:

1. **Cupón de creador**: el código de atribución de un creador puede, además de medir, **dar un descuento** al comprador, armado como una oferta común del comercio.
2. **Premio en cupón**: cuando un creador gana un desafío de Impulsa con premio en cupón, recibe un **cupón personal** para usar en la tienda del sponsor.

Analogía: el cupón de creador es el «decí que venís de parte de Juana y te hacemos 10 %». El premio en cupón es el vale de compra que el sponsor le regala a la ganadora.

**Lo que existe:** ofertas por porcentaje o precio, con fechas, solo-tienda y por familia (`model Oferta`); reglas de fidelización por nivel del cliente; y el cálculo del precio de cada línea, donde **todos los descuentos compiten y gana el menor precio, nunca se suman** (`best-price.ts`). **No existe:** ningún código, cupón ni vínculo entre una oferta y un creador (`Oferta` no tiene código, SSD-ATR-001 §11).

D-ATR-03 A sigue vigente: hoy el código **solo mide**. Este SSD diseña la segunda etapa, que arranca solo si el Owner la activa (D-OFL-01).

## 3. Contexto del negocio

Los creadores venden mejor cuando pueden ofrecer algo a su audiencia. El comercio quiere controlar cuánto descuenta. Ofertas ya resuelve el «cuánto» y el «cuándo»; falta el «con qué código».

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-OFL-01 | El comercio vincula una oferta a un código de creador | Campo nuevo en el formulario de ofertas |
| O-OFL-02 | El comprador ve el descuento al usar el código | Precio de línea con origen CUPON_CREADOR |
| O-OFL-03 | Los descuentos siguen sin sumarse | Mismo cálculo de mejor precio (D5) |
| O-OFL-04 | El premio en cupón es personal y de un solo uso | Canje único por el `User` ganador |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Oferta vinculada a uno o más códigos de creador | Códigos de descuento genéricos sin creador |
| Cupón como candidato del mejor precio | Sumar descuentos (D5) |
| Límite de usos por código y por comprador | Puntos de fidelización por comprar con código |
| Cupón personal de premio | Premios en dinero (van a Liquidaciones) |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Dueño o administrador | Vincula ofertas a códigos | Permiso de Ofertas EXISTENTE + `ATTRIBUTION_MANAGE` (SSD-ATR-001) |
| Vendedor | Escribe el código en el mostrador | `SALES_*` EXISTENTE |
| Comprador | Usa el código en la tienda | — |
| Creador | Ve su cupón y sus premios | Capacidad CREADOR |
| Sistema (Impulsa) | Emite cupones de premio | — |

## 7. Contexto del dominio y DDD

No es un bounded context nuevo. Ofertas suma un **vínculo** entre una oferta y códigos de creador, y un tipo de oferta **personal** para premios. Atribución sigue siendo dueña del código; Ofertas solo pregunta si un código es válido.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ATR[Atribución: códigos PROPUESTO] -. valida código .-> OFF[Ofertas EXISTENTE con cupones PROPUESTO]
  OFF --> BP[Mejor precio EXISTENTE]
  BP --> SAL[Ventas EXISTENTE]
  BP --> CHK[Checkout EXISTENTE]
  BST[Impulsa PROPUESTO] -- PrizeAwarded tipo CUPON --> OFF
  LOY[Fidelización EXISTENTE] --> BP
```

| Relación | Patrón | Contrato |
|---|---|---|
| Ofertas → Atribución | Cliente / proveedor | `AttributionCodePort.resolve(businessId, codigo)` (el mismo que usa la captura) |
| Impulsa → Ofertas | Publicador | `boost.PrizeAwarded` con tipo CUPON |
| Ofertas → Mejor precio | Mismo módulo | Candidato nuevo `CUPON_CREADOR` |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Ofertas | `Oferta`, `OfertaProducto`, ofertas vigentes | EXISTENTE |
| Mejor precio | Candidatos y origen del precio | EXISTENTE (`best-price.ts`, `enum OrigenPrecio`) |
| Fidelización | `ReglaFidelizacion` por nivel | EXISTENTE |
| Atribución | Códigos y su estado | PROPUESTO |
| Impulsa | Premios en cupón | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| Cupón de creador | Oferta del comercio que se activa con el código de un creador |
| Premio en cupón | Oferta personal de un solo uso para el ganador de un desafío |
| Mejor precio | Regla EXISTENTE: entre todos los descuentos posibles, el comprador paga el menor |

## 11. Procesos AS-IS

Verificado en `a4a2ebd`:

| Hecho | Evidencia |
|---|---|
| Ofertas por porcentaje o precio fijo, con fechas, solo tienda y por familia | `model Oferta`, `enum TipoOferta` (PORCENTAJE, PRECIO) |
| Se crean y se terminan desde el panel | `offers.controller.ts` (`GET/POST /ofertas`, `POST /ofertas/:id/terminar`); `_business.panel.mercaderia_.ofertas.tsx` |
| El comprador ve las ofertas vigentes | `_customer.ofertas.tsx` |
| Reglas de fidelización por nivel (NUEVO, FRECUENTE, VIP) con porcentaje | `model ReglaFidelizacion`, `enum NivelFidelidad`, `/reglas-fidelizacion` |
| Los descuentos compiten y gana el menor precio; nunca se suman | `best-price.ts:5-13` (OR-B4-046 D5, D6) |
| La línea guarda qué descuento ganó | `VentaItem.origenPrecio` y `PedidoItem.origenPrecio`; `enum OrigenPrecio` (LISTA, DESCUENTO_PRODUCTO, OFERTA, MAYORISTA, MEDIO_PAGO, FIDELIZACION) |
| `Oferta` no tiene código ni cupón | `model Oferta`; SSD-ATR-001 §11 |
| No hay SPEC de Ofertas ni de Fidelización | No existen en `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/` |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-OFL-01 | Vincular oferta a código | El comercio arma una oferta y la vincula a uno o más códigos de creador |
| P-OFL-02 | Aplicar el cupón | Al escribir el código (tienda o mostrador), la oferta entra como candidato del mejor precio; el código también se captura para Atribución |
| P-OFL-03 | Premio en cupón | Impulsa emite una oferta personal de un solo uso para el ganador |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-OFL-01, 02 | Cupón de creador | `OFL-cupon-de-creador.bpmn` |
| P-OFL-03 | Premio en cupón | `OFL-premio-en-cupon.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-OFL-01 | Vincular | Oferta del 10 % vinculada al código JUANA10 | Código pausado o en baja: no se puede vincular |
| CU-OFL-02 | Comprar con código | La línea paga el menor precio; si gana el cupón, origen CUPON_CREADOR | Otra oferta da mejor precio: gana esa, y el código igual se atribuye |
| CU-OFL-03 | Límite de usos | Al llegar al tope, el cupón deja de dar descuento | El código sigue midiendo |
| CU-OFL-04 | Premio | La ganadora recibe un cupón personal | Otro comprador lo intenta usar: no aplica |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-OFL-01 | Como comercio quiero darle a una creadora un código con descuento | El código aplica la oferta solo a los productos elegidos |
| HU-OFL-02 | Como comprador quiero ver cuánto me ahorro con el código | El carrito muestra el precio con el cupón |
| HU-OFL-03 | Como ganadora quiero usar mi premio | Mi cupón funciona una vez en la tienda del sponsor |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-OFL-001 | Mientras D-ATR-03 A siga vigente, ningún código da descuento; este SSD se activa con D-OFL-01 | PROPUESTO |
| BR-OFL-002 | El cupón es un candidato más del mejor precio: nunca se suma a otros descuentos (D5) | PROPUESTO |
| BR-OFL-003 | Solo un código ACTIVO de Atribución activa el cupón | PROPUESTO |
| BR-OFL-004 | Usar el código siempre lo captura para Atribución, gane o no el cupón | PROPUESTO |
| BR-OFL-005 | Tope de usos por código y por comprador, opcional (D-OFL-03) | PROPUESTO (D-OFL-03 A, aprobada 2026-12-28) |
| BR-OFL-006 | El premio en cupón es personal (el `User` ganador como comprador), de un solo uso y vence a los 90 días (D-OFL-04) | PROPUESTO (D-OFL-04 A, aprobada 2026-12-28) |
| BR-OFL-007 | El premio en cupón no se atribuye (es autocompra del creador, BR-ATR-008) | PROPUESTO |
| BR-OFL-008 | La línea guarda `origenPrecio = CUPON_CREADOR` y la oferta aplicada | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Código inexistente o pausado | Sin descuento; la venta sigue (BR-ATR-005) |
| Cupón agotado | Sin descuento; aviso «El código ya no tiene descuento» |
| Premio usado por otra persona | Sin descuento |
| Vincular oferta a código de otro negocio | 404 |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Oferta {
    tipo
    descuentoPorcentaje
    precioOferta
    desde
    hasta
  }
  class OfertaCodigo {
    attributionCodeId
    topeUsos
    topePorComprador
  }
  class OfertaPersonal {
    userId
    usadaEn
    venceAt
  }
  Oferta "1" o-- "0..*" OfertaCodigo
  Oferta "1" o-- "0..1" OfertaPersonal
```

`Oferta` es EXISTENTE; `OfertaCodigo` y `OfertaPersonal` son PROPUESTOS.

## 19. Modelo de datos conceptual y lógico

| Tabla | Tipo de dueño | Aislamiento | Estado |
|---|---|---|---|
| `Oferta` | N | RLS por negocio | EXISTENTE |
| `OfertaCodigo` | N | RLS por negocio; FK compuesta a `Oferta` y al código de ATR | PROPUESTO |
| `OfertaPersonal` | N (del sponsor), con `userId` | RLS por negocio; la persona la ve por puerto | PROPUESTO |
| `OrigenPrecio` | Enum | Valor nuevo `CUPON_CREADOR` | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Oferta ||--o{ OfertaCodigo : "se activa con"
  AttributionCode ||--o{ OfertaCodigo : "código"
  Oferta ||--o| OfertaPersonal : "premio"
  User ||--o{ OfertaPersonal : "ganador"
  Oferta ||--o{ VentaItem : "aplicada"
  OfertaCodigo {
    string businessId
    string id PK
    string ofertaId FK
    string attributionCodeId FK
    int topeUsos
    int topePorComprador
    int usos
  }
  OfertaPersonal {
    string businessId
    string id PK
    string ofertaId FK
    string userId FK
    string challengeId
    datetime venceAt
    datetime usadaEn
  }
  Oferta {
    string businessId
    string id PK
    string tipo
    decimal descuentoPorcentaje
    datetime desde
    datetime hasta
  }
```

| Campo | Significado |
|---|---|
| `usos` | Contador; se incrementa en la transacción de la venta o el pedido |
| `challengeId` | Desafío de Impulsa que dio el premio |

## 21. Estados y transiciones

### 21.1 Cupón de creador (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> VIGENTE : oferta vigente y código ACTIVO
  VIGENTE --> AGOTADO : llega al tope
  VIGENTE --> TERMINADO : la oferta termina o el código se pausa
  AGOTADO --> TERMINADO : vence la oferta
```

### 21.2 Premio en cupón (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> EMITIDO : PrizeAwarded tipo CUPON
  EMITIDO --> USADO : la ganadora compra
  EMITIDO --> VENCIDO : pasan 90 días
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(shop, "Comercio", "Arma la oferta")
  Person(buyer, "Comprador", "Usa el código")
  Person(cre, "Creador", "Comparte el código o usa su premio")
  System(wapsell, "Wapsell", "Ofertas y precio")
  Rel(shop, wapsell, "Panel")
  Rel(buyer, wapsell, "Tienda")
  Rel(cre, wapsell, "App")
```

```mermaid
C4Container
  Container(remix, "wapsell-remix", "Remix", "Panel, tienda y App")
  Container(api, "api", "NestJS", "offers, sales, store, attribution")
  ContainerDb(pg, "PostgreSQL", "RLS por negocio")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "offers") {
    Component(ctrl, "OffersController", "NestJS EXISTENTE", "Suma el vínculo a códigos")
    Component(cand, "Candidatos de precio", "TS puro EXISTENTE", "Suma CUPON_CREADOR")
    Component(port, "AttributionCodePort", "Interfaz", "Valida el código")
    Component(prize, "Emisor de premios", "NestJS", "Escucha PrizeAwarded")
  }
  Rel(cand, port, "valida")
  Rel(prize, ctrl, "crea oferta personal")
```

## 23. Arquitectura backend

```
apps/api/src/offers/                    (EXISTENTE)
  best-price.ts                         # suma el candidato CUPON_CREADOR (PROPUESTO)
  current-offers.ts                     # filtra ofertas con código o personales (PROPUESTO)
  offer-codes.service.ts                # PROPUESTO
  prize-coupons.subscriber.ts           # PROPUESTO
```

Ventas y checkout ya pasan por el mejor precio; el código llega en el mismo campo `codigoAtribucion` que define la captura (SSD-ATR-001 §24.2).

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Estado |
|---|---|---|
| `GET/POST /ofertas`, `POST /ofertas/:id/terminar` | Panel | EXISTENTE |
| `POST /ofertas` con `codigos?: { attributionCodeId, topeUsos?, topePorComprador? }[]` | Panel | PROPUESTO (campo opcional) |
| `POST /ventas/cotizacion` (EXISTENTE) y checkout, con `codigoAtribucion` | Mostrador y tienda | PROPUESTO (el campo lo define ATR §24.2) |
| `GET /red/creador/premios` | Creador | PROPUESTO: cupones de premio con tienda, vencimiento y estado |

## 25. Eventos de dominio e integración

Consume: `boost.PrizeAwarded` (tipo CUPON).

Produce: `offers.CreatorCouponApplied { ofertaId, attributionCodeId, ventaId? , pedidoId? }` para PI; `offers.PrizeCouponIssued` y `PrizeCouponUsed`.

## 26. Arquitectura frontend

| Superficie | Cambio | Estado |
|---|---|---|
| Panel, Mercadería → Ofertas (EXISTENTE) | Sección «Activar con código de creador» en el formulario | PROPUESTO |
| Mostrador (Ventas EXISTENTE) | El campo «Código de creador» (ATR-V06) muestra el descuento si aplica | PROPUESTO |
| Checkout de la tienda | El campo «¿Te recomendó alguien?» (ATR-V07) muestra el ahorro | PROPUESTO |
| App del creador | Mis premios | PROPUESTO |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  M[Panel: Mercadería] --> O[Ofertas EXISTENTE]
  O --> V1[OFL-V01 Oferta con códigos de creador]
  S[Panel: Ventas EXISTENTE] --> V2[OFL-V02 Código con descuento en el mostrador]
  T[Tienda: checkout EXISTENTE] --> V3[OFL-V03 Código con ahorro]
  A[App: Mi cuenta, Red] --> V4[OFL-V04 Mis premios]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[Nueva oferta] --> B[Productos y porcentaje]
  B --> C[Activar con código de creador]
  C --> D[Elegir códigos y topes]
  D --> E[Guardar]
```

### 27.3 User journey

```mermaid
journey
  title Comprador que usa el código de una creadora
  section Descubrir
    Ve el posteo con el código: 4: Comprador
  section Comprar
    Escribe el código en el checkout: 4: Comprador
    Ve el ahorro en el carrito: 5: Comprador
    Paga: 4: Comprador
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[OFL-V01 Formulario de oferta] -->|Agregar código| W2[Selector de códigos activos]
  W3[OFL-V03 Checkout] -->|Escribe código| W4[Ahorro aplicado o aviso]
  W5[OFL-V04 Mis premios] -->|Usar| W6[Tienda del sponsor]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> SinCodigo
  SinCodigo --> Validando : escribe el código
  Validando --> ConDescuento : cupón gana
  Validando --> SinDescuento : otra oferta es mejor o agotado
  Validando --> NoValido : código inexistente
```

### OFL-V01 — Oferta con códigos de creador (PROPUESTO, Panel)

| Campo | Valor |
|---|---|
| Ubicación | Formulario de `_business.panel.mercaderia_.ofertas` |
| Campos nuevos | Códigos (solo ACTIVOS), tope total, tope por comprador |

### OFL-V02 — Código con descuento en el mostrador (PROPUESTO)

| Campo | Valor |
|---|---|
| Ubicación | Campo de ATR-V06 en Ventas |
| Estados | Sin código, con descuento («Código de @juana: 10 %»), sin descuento («Otra oferta es mejor»), no válido |

### OFL-V03 — Código con ahorro en la tienda (PROPUESTO)

| Campo | Valor |
|---|---|
| Ubicación | Campo de ATR-V07 en el checkout |
| Contenido | Ahorro por línea y total |

### OFL-V04 — Mis premios (PROPUESTO, App)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.premios` |
| Contenido | Tienda, descuento, vencimiento, estado |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
`offers.CreatorCouponApplied` y el `origenPrecio` de cada línea (EXISTENTE).

### 28.B Contrato canónico
Caso = venta o pedido; actividad = cupón aplicado.

### 28.C Análisis
Cuántas ventas atribuidas usaron cupón; descuento promedio por código.

### 28.D Data Mining
Agregados por negocio.

### 28.E Process Mining
Variantes: código con descuento frente a código que solo midió.

### 28.F Visualización
Se suma al log de ventas existente (`--sales-log`) como atributo de la línea.

### 28.G Gobierno de datos
El premio personal guarda el `userId` del ganador; no se expone a terceros.

## 29. Seguridad y aislamiento multi-tenant

- Todo por negocio (RLS existente); el código se resuelve con el `businessId` del contexto, nunca del cuerpo.
- El premio personal se valida contra el `User` del comprador autenticado.
- Límite de intentos de código en la tienda (SSD-ATR-001 §17).

## 30. Integridad transaccional y concurrencia

- El contador `usos` se incrementa con `updateMany` condicionado a `usos < topeUsos` dentro de la transacción de la venta o el pedido.
- El premio se marca usado con `updateMany` condicionado a `usadaEn IS NULL`.
- Reintentos con la misma `idempotencyKey` no vuelven a contar (patrón EXISTENTE de ventas).

## 31. Auditoría y trazabilidad

- `AuditLog` al vincular códigos y al emitir premios.
- Cada línea guarda la oferta aplicada (EXISTENTE) y su origen.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Cupones aplicados por día | Producto |
| Cupones agotados | Aviso al comercio |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-OFL-01 | Cotizar con código | Sin más de 20 ms extra sobre la cotización actual |
| NFR-OFL-02 | Compatibilidad | Sin código, el precio da exactamente lo mismo que hoy |

## 34. Testing y estrategia QA

- Unitarios de `best-price` con el candidato nuevo: gana el menor, nunca se suma.
- Integración: tope de usos con ventas concurrentes; premio de un solo uso.
- No regresión: `best-price.spec.ts` y `offer-price.spec.ts` sin cambios en sus casos.

## 35. Criterios UAT

- [ ] Con el código y una oferta del 10 %, la línea paga 10 % menos.
- [ ] Si otra oferta da 15 %, gana la de 15 % y el código igual se atribuye.
- [ ] El premio de la ganadora no le funciona a otra persona.
- [ ] Sin código, los precios no cambian.

## 36. Migración y compatibilidad

- Dos tablas nuevas y un valor nuevo en `OrigenPrecio`.
- Campo opcional en `POST /ofertas`.
- Orden: después de ATR; el premio, después de BST.
- Rollback: borrar tablas; el valor del enum queda sin uso.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Códigos que circulan sin control | Topes de uso y fechas de la oferta |
| Confusión entre medir y descontar | D-OFL-01 explícita; el código siempre mide |
| Romper el precio actual | NFR-OFL-02 y no regresión |

### 37.2 Decisiones

Respeta como aprobadas: D-ATR-03 A (por ahora el código solo mide) y OR-B4-046 D5 (los descuentos no se suman).

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-OFL-01 | ¿Se activa la segunda etapa de D-ATR-03 (el código puede dar descuento)? | A) Sí, opcional por oferta, cuando Atribución esté en producción · B) No, el código solo mide | **A — APROBADA 2026-12-28**, sin fecha: después de ATR |
| D-OFL-02 | ¿Cómo convive con otros descuentos? | A) Como un candidato más del mejor precio (D5) · B) Se suma | **A — APROBADA 2026-12-28** |
| D-OFL-03 | ¿Topes de uso? | A) Opcionales: total y por comprador · B) Sin topes | **A — APROBADA 2026-12-28** |
| D-OFL-04 | ¿Cómo es el premio en cupón? | A) Oferta personal del sponsor para el `User` ganador, un uso, 90 días · B) Código genérico transferible | **A — APROBADA 2026-12-28** |
| D-OFL-05 | ¿Puntos de fidelización por comprar con código? | A) No · B) Sí | **A — APROBADA 2026-12-28**: la fidelización hoy es por nivel, no por puntos |
| D-OFL-06 | ¿Dónde se vincula la oferta al código? | A) En el formulario de Ofertas · B) En la tab Atribución del ítem Red | **A — APROBADA 2026-12-28**: el descuento es una oferta |
| D-OFL-07 | ¿Hace falta un SPEC de Ofertas y Fidelización? | A) Sí, abrir una fila en el backlog · B) No | **A — APROBADA 2026-12-28**: hoy no tienen SPEC |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-OFL-01 | BR-OFL-003, 005 | P-OFL-01 | OFL-V01 | Vínculo |
| O-OFL-02 | BR-OFL-004, 008 | P-OFL-02 | OFL-V02, V03 | Precio con código |
| O-OFL-03 | BR-OFL-002 | P-OFL-02 | — | `best-price` |
| O-OFL-04 | BR-OFL-006, 007 | P-OFL-03 | OFL-V04 | Un solo uso |

## 39. Diagramas de secuencia

### 39.1 Compra con cupón de creador

```mermaid
sequenceDiagram
  autonumber
  actor B as Comprador
  participant CHK as Checkout
  participant OF as offers
  participant ATR as attribution
  participant DB as Postgres
  B->>CHK: escribe JUANA10
  CHK->>ATR: resuelve el código
  ATR-->>CHK: código ACTIVO
  CHK->>OF: candidatos de precio con el código
  OF-->>CHK: gana el menor precio
  B->>CHK: paga
  CHK->>DB: pedido, captura y usos más 1 en la misma transacción
```

### 39.2 Premio en cupón

```mermaid
sequenceDiagram
  autonumber
  participant BST as Impulsa
  participant OF as offers
  participant DB as Postgres
  actor C as Ganadora
  BST->>OF: PrizeAwarded tipo CUPON
  OF->>DB: Oferta y OfertaPersonal para el User
  C->>OF: compra en la tienda del sponsor
  OF->>DB: marca usada si usadaEn es nula
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`OFL-cupon-de-creador.bpmn`](SSD-OFF-LOY-RED-001-bpmn/OFL-cupon-de-creador.bpmn) | Vincular y aplicar el cupón de creador | TO-BE |
| [`OFL-premio-en-cupon.bpmn`](SSD-OFF-LOY-RED-001-bpmn/OFL-premio-en-cupon.bpmn) | Emitir y usar el premio en cupón | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
