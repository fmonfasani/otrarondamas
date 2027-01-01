# SSD-CTA-001 — Cuenta corriente de los clientes

> Cada elemento lleva su clasificación: **EXISTENTE** (en el código de `main`), **PROGRAMADO** (escrito en esta propuesta de cambio, sin publicar), **APROBADO** (decisión del Owner) o **PENDIENTE** (falta la decisión del Owner). Este documento no autoriza cargar deudas ni cambiar datos en producción. Los nombres y montos de los ejemplos son inventados.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CTA-001 |
| Versión | 0.1, 2026-12-31 |
| Estado | **DRAFT**. Las cuatro reglas las aprobó el Owner el 2026-12-31 (OR-B4-082). Los cuatro detalles de §18 los confirmó el 2027-01-01, con la opción A |
| Dominio | Cuentas por Cobrar (SPEC-ACC-001), dentro de la sección Clientes del panel |
| Se apoya en | OR-B4-081, SPEC-SAL-001 (venta fiada), SPEC-CUS-001 (cliente), SPEC-CASH-001 (cobro en efectivo), SPEC-IAM-001 (permisos), skill `panel-layout` |
| Código verificado | `origin/main` `423404ea`, 2026-12-31 |
| Formato | Compacto: reúne las secciones de `ssd-modulo` que aplican, sin repetir lo que ya dicen los SPEC en los que se apoya |

## 2. Resumen

OR-B4-081 permitió fiar, ver quién debe y cobrar, sin ningún límite. Este módulo agrega la respuesta a la pregunta del mostrador: **¿a esta persona le puedo fiar más?**

Wapsell mira lo que cada cliente llevó y lo que pagó, y de ahí sale cuánto más puede llevar. El negocio decide si eso frena las ventas o es solo un consejo. El dueño siempre puede decidir a mano por una persona, fiar igual o arreglar una deuda vieja en cuotas.

## 3. Problema y objetivos

| ID | Objetivo | Cómo se comprueba |
|---|---|---|
| O-CTA-01 | Fiarle más a quien paga bien y no agrandar la deuda de quien no paga | Pruebas RF-01 y RF-02 |
| O-CTA-02 | Que quien vende lo sepa antes de vender | El aviso aparece al elegir el cliente (CTA-V04) |
| O-CTA-03 | Que el número nunca quede viejo | No se guarda: se calcula cada vez (BR-CTA-001) |
| O-CTA-04 | No cambiarle nada a los demás negocios | Las reglas nacen apagadas (BR-CTA-009) |
| O-CTA-05 | Que la excepción quede anotada | Auditoría `FIADO_AUTORIZADO` |

**Fuera de alcance:** intereses y recargos, mensajes automáticos para reclamar, compartir datos de deudores entre negocios y cargar las deudas de los cuadernos (es otra tarea, con su propia autorización).

## 4. Situación actual (EXISTENTE, OR-B4-081)

| # | Qué hay | Dónde |
|---|---|---|
| A1 | «Lo paga después» en la venta, con cliente obligatorio y una parte paga si se quiere | `sales.service.ts`, `_business.panel.ventas.tsx` |
| A2 | Lista de quién debe, cuánto y desde cuándo | `GET /cuenta-corriente` |
| A3 | Cobro de todo o una parte, empezando por lo más viejo | `cuenta-corriente.service.ts` (`collect`) |
| A4 | Deudas de antes de usar Wapsell | `DeudaAnterior`, `CobroDeudaAnterior` |
| A5 | Sin límite, sin historial por persona y sin cuotas | — |

## 5. Actores y permisos

| Acción | Permiso | Roles |
|---|---|---|
| Ver las cuentas y las reglas | `RECEIVABLES_VIEW` | Los que ya ven Cuenta corriente |
| Cobrar | `PAYMENTS_REGISTER` | Los que ya cobran |
| Prender las reglas, decidir por una persona, anotar o anular cuotas | `RECEIVABLES_MANAGE` | Dueño y Administrador |
| Fiar aunque la regla diga que no | `RECEIVABLES_MANAGE` | Dueño y Administrador |

No se crean permisos nuevos.

## 6. Glosario

| Palabra en pantalla | Qué es | En el código |
|---|---|---|
| Llevó | Lo que se fio: la venta menos lo que pagó en el mostrador ese día, o una deuda anterior | `CreditDebt.monto` |
| Cómo paga | El grupo que sale de comparar lo pagado con lo que llevó | `grado` |
| Puede llevar | Cuánto más se le puede fiar ahora | `disponible` |
| Tope | Lo máximo que puede deber | `tope` |
| Suspendido | No se le fía más hasta que el dueño lo cambie | `suspendidoAt` |
| Arreglo en cuotas | Acuerdo para pagar una deuda en partes | `AcuerdoPago` |

## 7. Las reglas

| ID | Regla | Origen | Estado |
|---|---|---|---|
| BR-CTA-001 | Cómo paga y cuánto puede llevar se calculan siempre desde las ventas y los pagos. No se guardan | Diseño | PROGRAMADO |
| BR-CTA-002 | **Buen pagador** (pagó 70 % o más): puede deber hasta lo que paga en promedio cada día que viene a pagar, redondeado para arriba a $1.000 | OR-B4-082 | APROBADO |
| BR-CTA-003 | **Paga una parte** (de 35 % a menos de 70 %): su deuda no crece. Puede llevar lo que pagó desde la última vez que llevó | OR-B4-082 | APROBADO |
| BR-CTA-004 | **Paga poco** (menos de 35 %): paga en el momento, y la deuda vieja se arregla en cuotas | OR-B4-082 | APROBADO |
| BR-CTA-005 | **Suspendido**: no se le fía. Lo pone y lo saca el dueño a mano, con motivo; pagar todo no lo saca solo | OR-B4-082 | APROBADO; el modo de sacarlo, D-CTA-04 A |
| BR-CTA-006 | **Pocos datos**: con menos de 5 deudas contadas no hay grupo ni tope | D-CTA-02 A | APROBADO |
| BR-CTA-007 | Una deuda sin ningún pago cuenta recién a los 30 días. Una con algún pago, y menos de 30 días, cuenta por lo que ya pagó | D-CTA-02 A | APROBADO |
| BR-CTA-008 | Lo decidido a mano gana: primero suspendido, después el tope puesto a mano (0 es «nunca») y al final las reglas | OR-B4-082 | PROGRAMADO |
| BR-CTA-009 | Las reglas automáticas nacen apagadas: se muestran como consejo y no frenan ventas. Lo decidido a mano frena siempre | D-CTA-01 A | APROBADO |
| BR-CTA-010 | Una venta que deja más de lo permitido no se guarda, salvo que un Dueño o Administrador la autorice. Queda en la auditoría | OR-B4-082 | APROBADO |
| BR-CTA-011 | Lo que se paga en el momento no es fiado y no pasa por las reglas. Un cambio por devolución tampoco | Diseño | PROGRAMADO |
| BR-CTA-012 | Un arreglo en cuotas no supera lo que debe, va de 1 a 60 cuotas, no tiene interés y no mueve plata. Hay uno solo vigente por persona | D-CTA-03 A | APROBADO |
| BR-CTA-013 | Las cuotas se cubren solas con lo que paga desde que se hizo el arreglo, de la primera a la última | Diseño | PROGRAMADO |
| BR-CTA-014 | Cómo paga una persona se ve solo dentro del negocio, para los roles que ven cuentas. Nunca se comparte con otro negocio ni se le muestra a otro cliente | Privacidad | PROGRAMADO |

### 7.1 Ejemplo

Una persona llevó cinco veces $10.000 hace meses y pagó $40.000 en un solo día.

- Pagó 80 %: buen pagador.
- Paga $40.000 cada vez que viene: ese es su tope.
- Todavía debe $10.000: puede llevar $30.000 más.

### 7.2 Sobre calificar personas

D-CASH-20 fijó «alertas sobre procesos, nunca sobre personas» para los empleados y la caja. Acá el Owner pidió expresamente mirar cómo paga cada cliente para decidir a quién fiarle. Por eso el módulo se limita a esto: usa solo las compras y los pagos en ese negocio, muestra la cuenta que hizo, no usa inteligencia artificial, el dueño puede cambiar cualquier resultado y nada sale del negocio.

## 8. Procesos

| ID | Proceso | Diagrama |
|---|---|---|
| PR-CTA-01 | Saber cómo paga y cuánto puede llevar | §8.1 |
| PR-CTA-02 | Vender fiado con reglas | §8.2 y [BPMN](SSD-CTA-001-bpmn/CTA-vender-fiado.bpmn) |
| PR-CTA-03 | Decidir a mano por una persona | §10, CTA-V02 |
| PR-CTA-04 | Arreglar en cuotas | [BPMN](SSD-CTA-001-bpmn/CTA-arreglo-en-cuotas.bpmn) |

### 8.1 Cómo se decide

```mermaid
flowchart TD
  A[Un cliente] --> B{¿Suspendido?}
  B -->|Sí| S[No se le fía]
  B -->|No| C{¿Tope a mano?}
  C -->|Sí| T[Tope menos lo que debe]
  C -->|No| D{¿5 deudas contadas?}
  D -->|No| N[Sin tope]
  D -->|Sí| E{¿Cuánto pagó?}
  E -->|70 % o más| G[Lo que paga cada vez, menos lo que debe]
  E -->|35 % a 70 %| P[Lo que pagó desde la última vez]
  E -->|Menos de 35 %| X[Paga en el momento]
```

### 8.2 Vender fiado

```mermaid
sequenceDiagram
  actor V as Quien vende
  participant P as Pantalla de Ventas
  participant A as API
  participant B as Base
  V->>P: «Lo paga después» y elige el cliente
  P->>A: GET /cuenta-corriente/:clienteId
  A-->>P: Cuánto debe y cuánto puede llevar
  P-->>V: Aviso; «Fiarle igual» si es dueño o administrador
  V->>P: Vender
  P->>A: POST /ventas (autorizarFiado si lo marcó)
  A->>B: Traba al cliente y vuelve a calcular
  alt La regla lo permite o está autorizado
    A->>B: Guarda la venta y, si hizo falta, la autorización
    A-->>P: 201
  else No lo permite
    A-->>P: 422 con el motivo; no se guarda nada
  end
```

## 9. Datos

```mermaid
erDiagram
  Cliente ||--o{ Venta : lleva
  Cliente ||--o{ DeudaAnterior : debia
  Cliente ||--o| CreditoCliente : "decidido a mano"
  Cliente ||--o{ AcuerdoPago : arregla
  Venta ||--o{ Pago : cobra
  DeudaAnterior ||--o{ CobroDeudaAnterior : cobra
```

| Tabla | Campo | Qué guarda |
|---|---|---|
| `CreditoCliente` (nueva, una por cliente) | `limite` | Tope puesto a mano; vacío = lo dicen las reglas |
| | `suspendidoAt`, `motivo` | Desde cuándo está suspendido y por qué |
| | `usuarioId` | Quién lo decidió por última vez |
| `AcuerdoPago` (nueva) | `total`, `cuotas`, `frecuencia`, `primerVencimiento`, `nota` | Lo acordado |
| | `anuladoAt`, `anuladoPorId`, `motivoAnulacion` | Si se anuló |
| `Empresa.configuracion` | `cuentaCorriente.reglas` | Si las reglas frenan ventas |

Las dos tablas llevan `businessId`, claves compuestas (ADR-DAT-020) y la política `negocio`. `Cliente.limiteCredito` sigue sin uso (D-CUS-08 A).

**Migración:** `20270117010000_cuenta_corriente_reglas` solo agrega tablas vacías. No toca datos existentes.

### 9.1 Estados

| Qué | Estados | Cómo cambia |
|---|---|---|
| Cliente | Lo dicen las reglas · Tope a mano · Suspendido | A mano, en CTA-V02 |
| Arreglo | Al día · Atrasado · Cumplido · Anulado | Se calcula con los pagos y la fecha; solo «Anulado» se guarda |
| Cuota | Pendiente · Vencida · Pagada | Se calcula |

## 10. Pantallas

Todas siguen el marco de `panel-layout`: encabezado, solapas, tarjetas de números, contenido 7/5.

```mermaid
flowchart LR
  V1[CTA-V01 Cuenta corriente] -->|nombre| V2[CTA-V02 Cuenta del cliente]
  V1 -->|cobrar| V3[CTA-V03 Cobrar]
  V2 -->|Cobrarle| V3
  V2 -->|venta| SV[Detalle de la venta]
  V4[CTA-V04 Venta, «Lo paga después»] --> SV
```

### CTA-V01 — Cuenta corriente

| Punto | Detalle |
|---|---|
| Ruta | `/panel/clientes/cuenta-corriente` |
| Objetivo | Ver de un vistazo quién debe, cómo paga y cuánto más puede llevar |
| Tarjetas | Te deben (azul), Personas (verde), La deuda más vieja (amarillo), Pagan poco o suspendidos (rojo) |
| Filtros | Nombre o teléfono; «Cómo paga» |
| Tabla | Cliente, Desde, Cómo paga, Puede llevar, Debe, Cobrar. De a 10 |
| Al costado | «Reglas para fiar» con el botón para prenderlas o dejarlas como consejo; al cobrar o anotar una deuda, su formulario |
| Vacío | «Nadie te debe nada» o «Nadie coincide con la búsqueda» |
| Error | Aviso si el rol no tiene acceso |

### CTA-V02 — Cuenta del cliente

| Punto | Detalle |
|---|---|
| Ruta | `/panel/clientes/cuenta-corriente/:clienteId` |
| Objetivo | Entender por qué puede o no llevar más, y decidir |
| Tarjetas | Debe, De lo que llevó pagó, Puede llevar, Paga cada vez, Tarda en pagar |
| Tabla | Lo que llevó y lo que pagó, con lo que quedó debiendo después de cada cosa. De a 15, lo último primero |
| «Cuánto puede llevar» | El grupo, la explicación en palabras, el motivo si lo hay y «Decidirlo a mano»: lo que digan las reglas, ponerle un tope o no fiarle más |
| «Pago en cuotas» | El arreglo con cada cuota y su estado; anotar uno nuevo o anularlo |
| Validaciones | Suspender pide motivo; el total no supera la deuda; la primera cuota no puede ser en el pasado |
| Sin permiso | Se ve todo, sin los formularios |
| No existe | «No encontramos esa cuenta» y el enlace para volver |

### CTA-V03 — Cobrar

El formulario de OR-B4-081, sin cambios.

### CTA-V04 — Venta con «Lo paga después»

| Situación | Qué se ve |
|---|---|
| Puede llevarlo | Cuánto debe y su regla en palabras |
| Se pasa | El motivo en rojo. Dueño y Administrador ven además «Fiarle igual» |
| La cuenta no carga | La venta sigue: la API controla igual |

### Criterios de aceptación

1. En el celular, el nombre del cliente lleva a su cuenta y desde ahí se puede cobrar.
2. Todo monto se muestra en pesos y ningún estado depende solo del color.
3. Ningún código interno llega a la pantalla: cada error tiene su explicación.

## 11. API

| Método | Ruta | Permiso | Respuesta o error propio |
|---|---|---|---|
| GET | `/cuenta-corriente` | `RECEIVABLES_VIEW` | Suma `reglas` y, por cliente, `grado`, `porcentaje`, `motivo`, `disponible` |
| GET | `/cuenta-corriente/configuracion` | `RECEIVABLES_VIEW` | `{ reglas }` |
| PUT | `/cuenta-corriente/configuracion` | `RECEIVABLES_MANAGE` | `{ reglas }` |
| GET | `/cuenta-corriente/:clienteId` | `RECEIVABLES_VIEW` | La cuenta completa |
| PUT | `/cuenta-corriente/:clienteId/credito` | `RECEIVABLES_MANAGE` | `MOTIVO_REQUERIDO` |
| POST | `/cuenta-corriente/:clienteId/acuerdos` | `RECEIVABLES_MANAGE` | `ACUERDO_EXCEDE_DEUDA`, `ACUERDO_VIGENTE`, `FECHA_PASADA`, `FECHA_INVALIDA` |
| POST | `/cuenta-corriente/:clienteId/acuerdos/:acuerdoId/anular` | `RECEIVABLES_MANAGE` | `ACUERDO_NO_ENCONTRADO`, `ACUERDO_ANULADO` |
| POST | `/ventas` | Sin cambio | Acepta `autorizarFiado`; 422 `FIADO_SUSPENDIDO` o `FIADO_SUPERA_DISPONIBLE:<monto>` |

## 12. Integridad y seguridad

- El control se repite dentro de la transacción de la venta, con el cliente trabado: dos ventas a la vez no usan el mismo tope (RF-04).
- Si la venta se frena no queda nada a medias: ni stock, ni pago, ni número de venta.
- `autorizarFiado` enviado por alguien sin permiso se ignora y la venta se frena.
- Todo se lee y se escribe por negocio; un cliente ajeno responde 404 (RF-06).

## 13. Auditoría y Process Intelligence

| Acción | Cuándo | Qué permite analizar |
|---|---|---|
| `FIADO_REGLAS` | Se prenden o apagan | Antes y después de usar las reglas |
| `FIADO_CLIENTE` | Se suspende, se pone o se saca un tope | Cuántas decisiones a mano hay |
| `FIADO_AUTORIZADO` | Se vende por encima de la regla | Cuánto de la deuda nace de excepciones |
| `ACUERDO_PAGO_ANOTADO`, `ACUERDO_PAGO_ANULADO` | Arreglos | Cuántos se cumplen |

El uso de «reglas» y «cuotas» entra en el mapa de uso (PLAN-PLT-USO-001). Los eventos de dominio esperan la bandeja de salida común (D2), igual que en Ventas.

## 14. Pruebas

| Prueba | Qué cubre |
|---|---|
| `credit-rules.spec.ts` | Grupos, bordes de 35 y 70 %, 30 días, pago en el mostrador, tope, cuotas y saldos |
| `or-b4-082-reglas-para-fiar.integration-spec.ts` | RF-01 a RF-06, contra la API y la base reales |
| `tests/cuenta-corriente.test.ts` | Pantallas, formularios, mensajes y autorización en la venta |

### Prueba del Owner

1. En Clientes › Cuenta corriente, abrir a una persona y leer si «Cuánto puede llevar» coincide con lo que uno haría.
2. Suspender a un cliente de prueba y venderle fiado con el usuario de un vendedor: tiene que frenar.
3. Vender lo mismo como dueño marcando «Fiarle igual»: tiene que dejar.
4. Prender las reglas recién cuando esos números convenzan.

## 15. Puesta en marcha

1. Publicar. Todo sigue igual: reglas apagadas y tablas vacías.
2. Cargar las cuentas de los cuadernos, con ensayo, copia de seguridad y autorización aparte. Conviene cargar **cada movimiento** y no solo el saldo: así Wapsell sabe desde el primer día cómo paga cada persona.
3. Revisar los grupos en pantalla.
4. Prender las reglas.

Para volver atrás alcanza con apagar las reglas y sacar lo decidido a mano.

## 16. Riesgos

| Riesgo | Qué se hizo |
|---|---|
| Frenar a un buen cliente por falta de datos | Con pocos datos no hay tope; el dueño puede fiar igual |
| Un pago grande y único deja un tope alto | El dueño puede ponerle uno a mano |
| Los precios suben y el tope queda chico | El tope sigue a lo que la persona va pagando |
| Cargar solo el saldo deja a todos en «Pocos datos» | §15, punto 2 |

## 17. Trazabilidad

| Regla | Código | Prueba | Pantalla |
|---|---|---|---|
| BR-CTA-001 a 007 | `customers/credit-rules.ts` | `credit-rules.spec.ts`, RF-01, RF-02 | V01, V02 |
| BR-CTA-008 a 011 | `customers/credit-state.ts`, `sales.service.ts` | RF-01, RF-03, RF-04 | V02, V04 |
| BR-CTA-012, 013 | `customers/payment-plan.ts`, `cuenta-corriente.service.ts` | RF-05 | V02 |
| BR-CTA-014 | Filtro por negocio y permisos | RF-06 | Todas |

## 18. Decisiones del Owner

El programa ya funcionaba con la opción sugerida. El Owner confirmó las cuatro el 2027-01-01 con «Confirmo las 4». No hizo falta cambiar código.

| ID | Pregunta | A (sugerida) | B | C | Estado |
|---|---|---|---|---|---|
| D-CTA-01 | ¿Las reglas frenan desde el primer día? | No: consejo hasta que el negocio las prenda | Prendidas para todos | Prendidas solo en Otra Ronda Más | APROBADA A, 2027-01-01 |
| D-CTA-02 | ¿Desde cuándo se juzga a alguien? | 5 deudas, y 30 días para las impagas | 3 deudas y 15 días | 10 deudas y 60 días | APROBADA A, 2027-01-01 |
| D-CTA-03 | ¿Las cuotas llevan interés? | No | Un recargo si se atrasa | Interés fijo por cuota | APROBADA A, 2027-01-01 |
| D-CTA-04 | ¿Cómo se levanta una suspensión? | A mano | Sola, al pagar todo | Sola, al pagar la mitad | APROBADA A, 2027-01-01 |
