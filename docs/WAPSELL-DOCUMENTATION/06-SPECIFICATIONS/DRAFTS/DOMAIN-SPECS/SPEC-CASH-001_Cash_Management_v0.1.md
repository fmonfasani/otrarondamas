# WAPSELL — SSD-CASH-001
## Cash Management — Software Solution Design

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Identificador | `SSD-CASH-001` (continúa `SPEC-CASH-001`; el archivo conserva su nombre para no romper enlaces, ver D-CASH-16) |
| Dominio | Cash Management (DOM-14) |
| Versión | 0.5 — decisión D-CASH-28, tarjeta en Caja (sobre la v0.4) |
| Estado | **DRAFT** — pendiente de revisión y aprobación del Owner |
| Fecha | 2026-12-17 |
| Base AS-IS | `fmonfasani/otrarondamas` `origin/main` `c659026b` (2026-12-15) |
| Fuente normativa | Decision Register TO-BE v0.1 (ADR-010, ADR-012, ADR-013, ADR-014); Decision Register (D-013, R8-PAY-003, OR-B4-023, OR-B4-024/025, OR-B4-034, OR-B4-041); Plan Maestro v1.0 (externo) |
| Implementación | **NO AUTORIZA IMPLEMENTACIÓN.** No autoriza código, cambios de schema, migraciones, cambios de contratos productivos, merges ni despliegues |

> **Cómo leer este documento.** Cada elemento lleva una de cuatro marcas:
> `EXISTENTE` (verificado en el código del baseline), `PROPUESTO` (diseño TO-BE), `PENDIENTE` (requiere decisión o validación) y `DEPRECADO` (existe y se propone retirarlo).
> La evidencia usa las etiquetas del proyecto: `VERIFIED BY CODE` (leído en el código), `PRESENT IN TESTS` (hay una prueba; no se ejecutó para este documento), `NOT VERIFIED` (deducido o sin reproducir), `DECISION REQUIRED`.
> Ninguna prueba se ejecutó para escribir este documento. El texto original de la v0.1 se conserva completo en el Anexo A.

### 1.1 Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-13/14 | SPEC TO-BE inicial con diagramas conceptuales y modelo lógico (§1–§17 de la v0.1, Anexo A) |
| 0.2 | 2026-12-15 | Evolución a SSD integral: AS-IS verificado, procesos, reglas, datos, API, eventos, frontend vista por vista, Process Intelligence, BPMN AS-IS y TO-BE |
| 0.3 | 2026-12-15 | El Owner decide las 21 decisiones de §37.2; D-CASH-02, 03, 04 y 06 implementadas en PRs #522–#525, el resto pendiente de implementación. Las demás filas del documento que dicen `PENDIENTE` por esas decisiones se leen según §37.2 |
| 0.4 | 2026-12-17 | El Owner decide D-CASH-22 a D-CASH-27 (§37.2), surgidas del análisis de la vista y el backend de Caja sobre `d5b905f`: arqueo sin relevo en negocio de una sola persona, pago a proveedor en efectivo como egreso de caja, el entrante no autoriza, continuidad del monto inicial, anulación en efectivo con caja cerrada y resumen informativo de medios no efectivo. Nuevas reglas BR-CASH-041 a 045; BR-CASH-015, 017 y 022 ajustadas. Ninguna está implementada |
| 0.5 | 2026-12-17 | El Owner decide D-CASH-28 junto con las decisiones de tarjeta de SPEC-PAY-001 (D-PAY-15..20): un cobro con tarjeta en mostrador (`tarjeta_debito`, `tarjeta_credito`) no exige caja abierta, no genera `MovimientoCaja` y se suma a «Cobros no efectivo» del arqueo y el cierre. BR-CASH-045 ajustada. No implementada |

### 1.2 Archivos de este SSD

| Archivo | Contenido |
|---|---|
| `SPEC-CASH-001_Cash_Management_v0.1.md` | Este documento |
| `SSD-CASH-001-bpmn/CASH-PR03-AS-IS.bpmn` | BPMN 2.0 del ciclo de caja como funciona hoy (no ejecutable, con diagram interchange) |
| `SSD-CASH-001-bpmn/CASH-PR03-TO-BE.bpmn` | BPMN 2.0 del ciclo de caja objetivo (conceptual, no ejecutable, con diagram interchange) |

## 2. Resumen ejecutivo

Cash Management controla el **efectivo físico** de cada negocio: abrir la caja con un monto inicial, registrar lo que entra y sale durante el turno, contar el cajón (arqueo), explicar las diferencias y cerrar.

**Hoy** (`EXISTENTE`) el ciclo completo funciona para **una caja por negocio**:
- apertura, movimientos manuales, arqueo con doble persona y cierre;
- las ventas cobradas en efectivo y las devoluciones en efectivo impactan la caja en la misma transacción;
- toda escritura bloquea la fila de la caja, así nada se cuela entre el arqueo y el cierre;
- cada operación queda en la auditoría.

**Falta o falla** (detalle en §37):
- no hay pantalla para autorizar una diferencia que supera el umbral, y un segundo arqueo puede esquivar esa autorización;
- quien recibe el turno no se autentica;
- el umbral es fijo ($5.000);
- no hay historial de sesiones ni detalle de movimientos;
- la pantalla calcula el efectivo esperado distinto que el servidor cuando hubo devoluciones en efectivo;
- no se emiten eventos de dominio, así que el proceso no se puede analizar de forma confiable.

**Este SSD propone** (`PROPUESTO`):
- cerrar esos huecos sin cambiar la base de lo que funciona;
- 12 vistas especificadas paso a paso;
- un catálogo de 14 eventos con el sobre común de ADR-013, publicados por outbox;
- una integración con Process Intelligence que arranca reconstruyendo el proceso desde lo que el sistema ya guarda, sin tablas nuevas.

Las ampliaciones grandes (varias cajas por negocio, transferencias, cobros de cuenta corriente en efectivo) quedan como `PENDIENTE` con su decisión identificada.

## 3. Contexto del negocio

- **Quién lo usa:** comercios minoristas (el primero es Otra Ronda Más) que venden en mostrador y online. El mostrador cobra en efectivo, transferencia, tarjeta o Mercado Pago.
- **Por qué importa:** el efectivo es el activo más fácil de perder. El comercio necesita saber cuánto debería haber en el cajón, quién lo tuvo en cada turno y por qué faltó o sobró.
- **Analogía:** la caja es la libreta del cajón. Al abrir se anota con cuánto se empieza; cada venta en efectivo, gasto o retiro es un renglón; al cambiar de turno dos personas cuentan los billetes y firman; si no coincide, un responsable da el visto bueno antes de cerrar la libreta, y una libreta cerrada ya no se tacha: se corrige con un renglón nuevo.
- **Separación clave (ADR-010):** un pago con tarjeta, transferencia o Mercado Pago **no es efectivo en el cajón**. Cash registra solo lo físico; el resto es de Payments.

## 4. Problema y objetivos

### 4.1 Problemas que resuelve este SSD

| ID | Problema | Evidencia |
|---|---|---|
| P-01 | La v0.1 era genérica: sin procesos, reglas, contratos ni pantallas concretas | Anexo A |
| P-02 | La autorización de diferencias existe en la API, pero no tiene pantalla y puede esquivarse con otro arqueo | R-02, R-09 (§37) |
| P-03 | El cambio de turno no autentica a quien recibe la caja | R-03 |
| P-04 | No hay historial ni trazabilidad navegable de sesiones cerradas | R-13 |
| P-05 | No hay eventos: el proceso solo se reconstruye leyendo la auditoría | §28 |
| P-06 | Cálculos de pantalla y servidor no coinciden | R-01 |

### 4.2 Objetivos

| ID | Objetivo | Medida de éxito |
|---|---|---|
| OBJ-01 | Toda sesión cierra con su efectivo explicado | 100 % de cierres con arqueo; 0 cierres con diferencia sobre umbral sin autorización (CTL-03-1) |
| OBJ-02 | Segregación de funciones en caja | Quien autoriza una diferencia no es quien la generó ni quien recibe el turno (BR-CASH-022) |
| OBJ-03 | Trazabilidad completa | Cada sesión reconstruible: quién abrió, cada movimiento, cada arqueo, autorización y cierre |
| OBJ-04 | Datos para Process Intelligence desde el primer día | 100 % de las actividades del ciclo con evento en el sobre ADR-013 |
| OBJ-05 | Una sola verdad numérica | Pantalla y servidor usan la misma fórmula de efectivo esperado (BR-CASH-030) |

## 5. Alcance funcional y exclusiones

### 5.1 Incluye

| Capacidad | Estado |
|---|---|
| Caja del negocio (una por negocio) con fondo fijo | `EXISTENTE` |
| Apertura de sesión con monto inicial | `EXISTENTE` |
| Movimientos manuales: ingreso, egreso, gasto, retiro | `EXISTENTE` |
| Movimientos automáticos: cobro de venta en efectivo, devolución en efectivo | `EXISTENTE` (escritos por Sales y Returns; ver §9) |
| Arqueo con persona saliente y entrante | `EXISTENTE` |
| Autorización de diferencias sobre umbral | `EXISTENTE` en API; `PROPUESTO` pantalla y reglas más estrictas |
| Cierre de sesión | `EXISTENTE` |
| Historial de sesiones y detalle de movimientos | `PROPUESTO` |
| Reversión de un movimiento manual por compensación | `PROPUESTO` (D-CASH-08) |
| Confirmación autenticada de quien recibe el turno | `PROPUESTO` (D-CASH-05) |
| Configuración del negocio: umbral de diferencia y fondo fijo | `PROPUESTO` (D-CASH-02) |
| Eventos de dominio y de proceso | `PROPUESTO` |
| Cobro de cuenta corriente en efectivo | EXISTENTE (D-CASH-09, OR-B4-081): «Venta» lo que cancela ventas, «DeudaCobro» lo que cancela deudas anteriores |
| Varias cajas por negocio, listado de cajas y transferencias entre cajas | `PENDIENTE` (D-CASH-01) |
| Desglose del arqueo por billetes y monedas | `PENDIENTE` (D-CASH-11) |
| Depósitos y retiros hacia el banco con conciliación externa | `PENDIENTE` (D-CASH-18) |

### 5.2 Excluye

- **Pagos digitales** (tarjeta, transferencia, Mercado Pago): pertenecen a Payments (ADR-010, INV-CASH-003).
- **Asientos contables y plan de cuentas:** Accounting (ADR-012). Cash emite hechos; no contabiliza.
- **Saldos de clientes y deudas:** Customer Accounts (ADR-011).
- **Comprobantes fiscales:** Billing (ADR-015).
- **Modelos analíticos y de minería de procesos:** Process Intelligence (ADR-013, SPEC-PI-001). Cash solo produce los datos.
- **Reportes generales de ventas:** Reporting.
- **Auditoría transversal** (pantalla de auditoría del negocio): plataforma (ADR-014, OR-B4-041). Cash escribe sus entradas.
- **Moneda distinta del peso argentino:** fuera de alcance (D-CASH-19).

## 6. Actores, roles y permisos

### 6.1 Actores

| Actor | Descripción |
|---|---|
| Cajero / Vendedor | Abre la caja, cobra, registra gastos, cuenta y entrega el turno |
| Encargado de local | Además retira dinero (rol plantilla `ENCARGADO_LOCAL`) |
| Owner / Admin | Todo lo anterior; autoriza diferencias; configura la caja |
| Persona entrante | Recibe el turno en un arqueo; hoy solo se la elige de una lista |
| Autorizador | Persona con permiso que da el visto bueno a una diferencia sobre el umbral |
| Sistema — Sales | Registra el cobro de una venta en efectivo |
| Sistema — Returns | Registra la devolución en efectivo de una devolución o un cambio |
| Process Intelligence | Consume eventos; no escribe en Cash |

### 6.2 Permisos canónicos (catálogo aprobado OR-B4-024/025, OR-B4-023)

| Permiso | Uso hoy | Estado |
|---|---|---|
| `CASH_VIEW` | Ver estado y movimientos de la sesión | `EXISTENTE` |
| `CASH_OPEN` | Abrir la caja | `EXISTENTE` |
| `CASH_EXPENSE` | Movimientos manuales Ingreso, Egreso y Gasto | `EXISTENTE` |
| `CASH_WITHDRAW` | Movimiento manual Retiro (alta sensibilidad) | `EXISTENTE` |
| `CASH_CLOSE` | Arqueo, candidatos al turno y cierre | `EXISTENTE` |
| `CASH_ADJUST` | En el catálogo («Corregir diferencias de caja»), alta sensibilidad, **ningún endpoint lo usa** | `EXISTENTE` sin uso; `PROPUESTO` para autorizar diferencias y reversiones (D-CASH-03) |
| `caja.gastos` (permiso legado) | Además del canónico en movimientos y cierre; es el permiso que exige el autorizador de una diferencia | `DEPRECADO` (equivale a `CASH_EXPENSE`, `canonical-permissions.ts`) |

### 6.3 Matriz rol → permiso de caja (AS-IS)

| Rol | VIEW | OPEN | EXPENSE | WITHDRAW | CLOSE | ADJUST |
|---|---|---|---|---|---|---|
| OWNER | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| ADMIN | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| VENDEDOR | ✔ | ✔ | ✔ | — | ✔ | — |
| CAJERO (plantilla) | ✔ | ✔ | ✔ | — | ✔ | — |
| ENCARGADO_LOCAL (plantilla) | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| GESTOR_DE_STOCK, REPARTIDOR | — | — | — | — | — | — |

Fuente: `apps/api/src/authorization/canonical-permissions.ts` (`ROLE_PERMISSIONS`) y `role-templates.ts`. `VERIFIED BY CODE`.

### 6.4 Permisos por operación (TO-BE)

| Operación | Permiso | Estado |
|---|---|---|
| Ver caja, sesión e historial | `CASH_VIEW` | `PROPUESTO` (historial nuevo) |
| Abrir | `CASH_OPEN` | `EXISTENTE` |
| Ingreso, egreso, gasto | `CASH_EXPENSE` | `EXISTENTE` |
| Retiro | `CASH_WITHDRAW` | `EXISTENTE` |
| Arqueo y cierre | `CASH_CLOSE` | `EXISTENTE` |
| Autorizar o rechazar una diferencia | `CASH_ADJUST` | `PENDIENTE` (D-CASH-03; hoy `caja.gastos`) |
| Revertir un movimiento manual | `CASH_ADJUST` | `PENDIENTE` (D-CASH-08) |
| Configurar umbral y fondo fijo | `CASH_ADJUST` o nuevo `CASH_CONFIGURE` | `PENDIENTE` (D-CASH-02) |
| Confirmar como entrante | `CASH_OPEN` (quien recibe debe poder operar la caja) | `PENDIENTE` (D-CASH-05) |

## 7. Contexto del dominio (DDD)

- **Subdominio:** de soporte, crítico por riesgo financiero.
- **Lenguaje ubicuo:** ver §10.
- **Agregados** (detalle en §18):
  - `CashRegister` (la caja);
  - `CashSession` (la apertura, con sus movimientos, arqueos y cierre).
  La sesión es la **frontera de consistencia**: todo lo que cambia el efectivo esperado ocurre dentro de la sesión abierta y bajo el bloqueo de la caja.
- **Invariantes del agregado** (`EXISTENTE` salvo marca):
  - una sola sesión abierta por caja;
  - no hay movimientos sin sesión abierta ni durante el arqueo;
  - no hay cierre sin arqueo;
  - no hay cierre con una diferencia sobre el umbral sin autorización;
  - una sesión cerrada no se modifica (D-013).

## 8. Bounded Context y Context Map

Cash es el **upstream** de Accounting, Reporting y Process Intelligence, que consumen sus hechos. Respecto de Sales y Returns es **proveedor de un servicio**: ellos piden registrar efectivo y Cash decide si se puede.

```mermaid
flowchart LR
    subgraph CASH[Cash Management]
      REG[CashRegister]
      SES[CashSession]
    end
    SAL[Sales] -->|"Customer/Supplier: registrar cobro en efectivo (sincrónico)"| SES
    RET[Returns] -->|"Customer/Supplier: registrar devolución en efectivo (sincrónico)"| SES
    AR[Customer Accounts] -.->|"PENDIENTE: cobro de cuenta corriente"| SES
    PAY[Payments] -->|"Conformist: el medio de pago decide si hay efectivo"| SES
    IAM[Identity & Access] -->|"Shared Kernel: permisos y Membership"| CASH
    TEN[Business & Tenancy] -->|"Shared Kernel: businessId"| CASH
    CASH -->|"Published Language: eventos CashSession*"| PI[Process Intelligence]
    CASH -->|"Published Language: eventos"| ACC[Accounting]
    CASH -->|"Open Host: consultas"| RPT[Reporting]
    CASH -->|"registro de acciones"| AUD[Audit]
```

| Relación | Patrón | Hoy | TO-BE |
|---|---|---|---|
| Sales → Cash | Customer/Supplier | Sales escribe `MovimientoCaja` directo, con el bloqueo de Cash (`lockOpenRegisterForCash`) | Sales llama al servicio de aplicación de Cash en la misma transacción; no escribe la tabla (INV-SEC-005) |
| Returns → Cash | Customer/Supplier | Igual que Sales | Igual que Sales |
| Cash → PI, Accounting | Published Language | No existe | Eventos por outbox (§25) |
| Cash → Reporting | Open Host | No existe API de lectura histórica | API de consultas (§24) |

## 9. Dependencias con otros dominios

| Dominio | Qué necesita Cash | Qué ofrece Cash | Tipo | Estado |
|---|---|---|---|---|
| Identity & Access | Usuario, Membership, permisos efectivos | — | Lectura sincrónica | `EXISTENTE` |
| Business & Tenancy | `businessId` del contexto | — | Lectura sincrónica | `EXISTENTE` |
| Sales | — | Registrar cobro en efectivo; rechazo `CAJA_CERRADA` | Comando sincrónico | `EXISTENTE` (escritura directa, `DEPRECADO` como forma) |
| Returns | — | Registrar devolución en efectivo | Comando sincrónico | `EXISTENTE` (escritura directa) |
| Payments | Medio de pago del cobro | — | Contrato | `EXISTENTE` implícito (solo `efectivo` impacta) |
| Customer Accounts | Cobro de deuda en efectivo | Registrar el cobro | Comando | `PENDIENTE` D-CASH-09 |
| Authorizations (plataforma) | Validar credenciales del autorizador | — | Servicio | `EXISTENTE` (`AuthorizationsService`) |
| Audit | — | Entradas `CAJA_*` | Escritura transversal | `EXISTENTE` |
| Process Intelligence | — | Eventos de proceso | Asíncrono | `PROPUESTO` |
| Accounting | — | Hechos de caja para asientos | Asíncrono | `PROPUESTO` (Accounting no existe hoy) |
| Reporting | — | Consultas de sesiones y movimientos | Lectura | `PROPUESTO` |

## 10. Glosario

| Término | Definición | Nombre técnico AS-IS |
|---|---|---|
| Caja | Cajón físico de un negocio | `Caja` |
| Fondo fijo | Monto de referencia para empezar el día | `Caja.fondoFijo` |
| Sesión o turno | Período entre una apertura y su cierre | `AperturaCaja` |
| Monto inicial | Efectivo con el que se abre la sesión | `AperturaCaja.montoInicial` |
| Movimiento | Entrada o salida de efectivo dentro de la sesión | `MovimientoCaja` |
| Ingreso | Entrada manual de efectivo | `tipo = Ingreso` |
| Egreso | Salida manual genérica | `tipo = Egreso` |
| Gasto | Salida para pagar algo del negocio | `tipo = Gasto` |
| Retiro | Salida de efectivo hacia el dueño o el banco | `tipo = Retiro` |
| Cobro en efectivo | Entrada por el cobro de una venta | `tipo = Venta` |
| Devolución en efectivo | Salida por reembolso a un cliente | `tipo = Devolucion` |
| Cobro de deuda | Entrada por cobro de cuenta corriente (aún no se genera) | `tipo = DeudaCobro` |
| Efectivo esperado | Monto inicial + entradas − salidas de la sesión | `ArqueoCaja.efectivoEsperado` |
| Arqueo | Conteo físico del cajón al cambiar de turno o antes de cerrar | `ArqueoCaja` |
| Diferencia | Contado − esperado; positiva si sobra | `ArqueoCaja.diferencia` |
| Umbral | Diferencia máxima sin autorización ($5.000, referencia) | `REFERENCE_DIFFERENCE_THRESHOLD` |
| Autorización | Visto bueno de un tercero con permiso a una diferencia | `Autorizacion` |
| Persona entrante | Quien recibe el turno en el arqueo | `ArqueoCaja.usuarioEntranteId` |
| Cierre | Fin de la sesión; fija el monto final | `CierreCaja` |
| Reversión | Movimiento compensatorio que anula el efecto de otro | `PROPUESTO` |

## 11. Procesos AS-IS

Fuente: `apps/api/src/cash-register/`, `apps/api/src/sales/sales.service.ts` (`createPayment`), `apps/api/src/devoluciones/devoluciones.service.ts`, `apps/wapsell-remix/app/routes/_business.panel.caja.tsx`. `VERIFIED BY CODE`; cubierto por `s-v1-13-cash-http.integration-spec.ts` (CH-01 a CH-30) `PRESENT IN TESTS`. BPMN: `SSD-CASH-001-bpmn/CASH-PR03-AS-IS.bpmn`.

```mermaid
flowchart TD
    S([Caja CERRADA]) --> A1[Abrir caja con monto inicial > 0]
    A1 -->|"ya hay apertura vigente"| X1[409: rechazo]
    A1 --> O{{Caja ABIERTA}}
    O --> M1[Movimiento manual: Ingreso / Egreso / Gasto / Retiro]
    O --> M2["Sales: cobro en efectivo (tipo Venta)"]
    O --> M3["Returns: devolución en efectivo (tipo Devolucion)"]
    M1 --> O
    M2 --> O
    M3 --> O
    O --> C1[Arqueo: elige persona entrante y carga el contado]
    C1 --> E{{Caja EN_ARQUEO}}
    E -->|"otro arqueo (permitido)"| C1
    E -->|"cobro o movimiento"| X2[Rechazo: CAJA_CERRADA / 400]
    E --> G{"¿|diferencia| > 5000?"}
    G -->|No| Z[Cerrar caja]
    G -->|Sí| AU[PATCH autorizar con email y contraseña del autorizador]
    AU --> Z
    G -->|"Sí, sin autorizar"| X3[400: no se puede cerrar]
    Z --> F([Caja CERRADA, sesión con fechaCierre])
```

**Puntos del AS-IS que el TO-BE corrige** (los IDs remiten a §37):
- el arqueo se puede repetir y el cierre usa **el último** (R-02);
- la persona entrante no se autentica (R-03);
- la autorización se crea fuera de la transacción del arqueo (R-04);
- no existe pantalla para autorizar (R-09).

### 11.1 Secuencia AS-IS: cobro de una venta en efectivo

```mermaid
sequenceDiagram
    actor V as Vendedor
    participant UI as Panel /ventas
    participant API as POST /ventas/:id/pagos
    participant S as SalesService.createPayment
    participant L as cash-lock (Cash)
    participant DB as PostgreSQL
    V->>UI: Cobrar $X en efectivo
    UI->>API: medio=efectivo, monto, montoRecibido
    API->>S: createPayment
    S->>DB: BEGIN, FOR UPDATE sobre Venta
    S->>DB: INSERT Pago APROBADO
    S->>L: lockOpenRegisterForCash
    L->>DB: SELECT Caja FOR UPDATE, apertura vigente
    alt sin apertura o EN_ARQUEO
      L-->>S: null
      S-->>API: 409 CAJA_CERRADA (rollback)
    else abierta
      S->>DB: INSERT MovimientoCaja tipo Venta, referenciaId = Pago.id
      S->>DB: INSERT AuditLog PAGO, COMMIT
      S-->>API: 201 pago y saldo
    end
```

## 12. Procesos TO-BE

BPMN: `SSD-CASH-001-bpmn/CASH-PR03-TO-BE.bpmn` (conceptual, no ejecutable; el ejecutable lo define Process Platform D2).

```mermaid
flowchart TD
    S([Caja cerrada]) --> A1[CASH-P01 Abrir sesión]
    A1 --> O{{Sesión OPEN}}
    O --> M1[CASH-P02 Movimiento manual]
    O --> M2[CASH-P03 Cobro en efectivo — Sales]
    O --> M3[CASH-P04 Devolución en efectivo — Returns]
    O -.-> M4[CASH-P12 Cobro de cuenta corriente — PENDIENTE]
    O --> R1[CASH-P08 Reversión de movimiento manual]
    M1 & M2 & M3 & R1 --> O
    O --> C1[CASH-P05 Arqueo]
    C1 --> G{"¿|diferencia| > umbral del negocio?"}
    G -->|No| C2{{Sesión COUNTED}}
    G -->|Sí| C3{{Sesión AWAITING_AUTHORIZATION}}
    C3 --> AU[CASH-P06 Autorizar o rechazar diferencia]
    AU -->|Autorizada| C2
    AU -->|Rechazada| O2[Vuelve a OPEN y exige nuevo arqueo]
    O2 --> C1
    C2 --> H{"¿Hay cambio de turno?"}
    H -->|Sí| T[Confirmación autenticada del entrante]
    T --> O3[Sesión siguiente: OPEN con el contado como monto inicial — PENDIENTE D-CASH-05]
    H -->|No| Z[CASH-P07 Cerrar sesión]
    Z --> F([Sesión CLOSED; inmutable])
```

**Cambios respecto del AS-IS:**

| Cambio | Regla | Estado |
|---|---|---|
| Un arqueo que requiere autorización bloquea nuevos arqueos hasta autorizar o rechazar | BR-CASH-021 | `PROPUESTO` |
| La autorización se registra en la misma transacción que la vincula al arqueo | BR-CASH-023 | `PROPUESTO` |
| Umbral por negocio | BR-CASH-020 | `PROPUESTO` |
| El entrante confirma con su propia sesión | BR-CASH-018 | `PENDIENTE` D-CASH-05 |
| Reversión compensatoria de movimientos manuales | BR-CASH-013 | `PENDIENTE` D-CASH-08 |
| Sales y Returns usan el servicio de Cash | BR-CASH-011 | `PROPUESTO` |
| Eventos por outbox | BR-CASH-040 | `PROPUESTO` |

## 13. Catálogo de procesos y subprocesos

Proceso padre: **PR-03 Caja** (nombre usado en `04-ASIS/15-PROCESS-PLATFORM-F1-MAPA-DE-PROCESOS-2026-12-13.md` y en D3 §4.3).

| ID | Subproceso | Disparador | Actor | Resultado | Estado |
|---|---|---|---|---|---|
| CASH-P01 | Apertura de sesión | El cajero empieza el turno | Cajero | Sesión abierta | `EXISTENTE` |
| CASH-P02 | Movimiento manual | Gasto, retiro o ingreso | Cajero / Encargado | Movimiento en la sesión | `EXISTENTE` |
| CASH-P03 | Cobro en efectivo | Cobro de una venta | Sistema (Sales) | Movimiento `Venta` | `EXISTENTE` |
| CASH-P04 | Devolución en efectivo | Reembolso o resto de un cambio | Sistema (Returns) | Movimiento `Devolucion` | `EXISTENTE` |
| CASH-P05 | Arqueo y cambio de turno | Fin de turno o antes de cerrar | Saliente + entrante | Arqueo con diferencia | `EXISTENTE` |
| CASH-P06 | Autorización de diferencia | Diferencia sobre umbral | Autorizador | Arqueo autorizado o rechazado | `EXISTENTE` en API (sin rechazo); `PROPUESTO` UI y rechazo |
| CASH-P07 | Cierre de sesión | Fin del día | Cajero | Sesión cerrada | `EXISTENTE` |
| CASH-P08 | Reversión de movimiento | Error de carga | Autorizado | Movimiento compensatorio | `PENDIENTE` D-CASH-08 |
| CASH-P09 | Consulta e historial | Revisión | Owner / Admin | — | `PROPUESTO` |
| CASH-P10 | Configuración de caja | Alta o ajuste | Owner | Umbral y fondo fijo | `PENDIENTE` D-CASH-02 |
| CASH-P11 | Transferencia entre cajas | Mover efectivo | Encargado | Dos movimientos enlazados | `PENDIENTE` D-CASH-01 |
| CASH-P12 | Cobro de cuenta corriente en efectivo | Cliente paga su deuda | Sistema (AR) | Movimiento `DeudaCobro` | `PENDIENTE` D-CASH-09 |

## 14. Casos de uso y escenarios

| ID | Caso de uso | Proceso | Vista | Escenario principal | Escenarios alternativos | Estado |
|---|---|---|---|---|---|---|
| UC-CASH-01 | Abrir la caja | P01 | V02 | Monto inicial > 0 → sesión abierta | Ya abierta → 409; caja no configurada → 404; sin permiso → 403 | `EXISTENTE` |
| UC-CASH-02 | Registrar gasto, egreso o ingreso | P02 | V04 | Tipo, monto, descripción → movimiento | Sin sesión → 400; en arqueo → 400; monto ≤ 0 → 400 | `EXISTENTE` |
| UC-CASH-03 | Registrar retiro | P02 | V04 | Igual con `CASH_WITHDRAW` | Sin permiso → 403 | `EXISTENTE` |
| UC-CASH-04 | Ver la sesión en curso | P09 | V01, V03 | Estado, KPIs y movimientos | Caja cerrada → invitación a abrir | `EXISTENTE` |
| UC-CASH-05 | Hacer el arqueo | P05 | V05 | Entrante + contado → diferencia | Entrante = saliente → 400; entrante de otro negocio → 404 | `EXISTENTE` |
| UC-CASH-06 | Autorizar diferencia | P06 | V06 | Credenciales del autorizador → arqueo autorizado | Credenciales inválidas, auto-autorización o sin permiso → rechazo; ya autorizado → 400 | `EXISTENTE` API, `PROPUESTO` vista |
| UC-CASH-07 | Rechazar diferencia y pedir nuevo conteo | P06 | V06 | Motivo → sesión vuelve a OPEN | — | `PROPUESTO` |
| UC-CASH-08 | Cerrar la caja | P07 | V07 | Con arqueo válido → cerrada | Sin arqueo → 400; diferencia sin autorizar → 400 | `EXISTENTE` |
| UC-CASH-09 | Consultar sesiones anteriores | P09 | V08, V09 | Filtro por fecha → lista → detalle | Sin resultados → vacío | `PROPUESTO` |
| UC-CASH-10 | Ver detalle de un movimiento | P09 | V10 | Origen, actor, referencia | Movimiento de otro negocio → 404 | `PROPUESTO` |
| UC-CASH-11 | Revertir un movimiento manual | P08 | V10 | Motivo → movimiento compensatorio | Sesión cerrada → rechazo; ya revertido → 409 | `PENDIENTE` |
| UC-CASH-12 | Confirmar recepción del turno | P05 | V11 | El entrante confirma con su sesión | Rechaza el conteo → nuevo arqueo | `PENDIENTE` |
| UC-CASH-13 | Configurar umbral y fondo fijo | P10 | V12 | Valores válidos → guardado | Sin permiso → 403 | `PENDIENTE` |
| UC-CASH-14 | Cobro en efectivo con caja no disponible | P03 | (Ventas) | — | Caja cerrada o en arqueo → 409 `CAJA_CERRADA`; no se registra el pago | `EXISTENTE` |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios de aceptación (Gherkin abreviado) |
|---|---|---|
| US-CASH-01 | Como cajero quiero abrir la caja con el efectivo que tengo para empezar a cobrar | Dado caja cerrada, cuando abro con $10.000, entonces la caja queda ABIERTA, se registra `CAJA_ABIERTA` y el monto inicial es $10.000. Dado caja abierta, cuando intento abrir, entonces recibo 409 y nada cambia |
| US-CASH-02 | Como cajero quiero anotar un gasto para que el esperado lo descuente | Dado sesión abierta, cuando registro Gasto $500, entonces el esperado baja $500 en pantalla y en el arqueo. Dado caja en arqueo, cuando registro un gasto, entonces se rechaza sin guardar |
| US-CASH-03 | Como encargado quiero retirar efectivo con un permiso que el cajero no tiene | Dado un usuario sin `CASH_WITHDRAW`, cuando registra Retiro, entonces recibe 403 |
| US-CASH-04 | Como cajero saliente quiero contar la caja con quien me recibe para dejar constancia de la entrega | Dado sesión abierta, cuando cargo contado y entrante distinto de mí, entonces se calcula esperado y diferencia en el servidor y la caja pasa a arqueo |
| US-CASH-05 | Como Owner quiero autorizar una diferencia grande desde la pantalla | Dado un arqueo que requiere autorización, cuando el autorizador ingresa sus credenciales y motivo, entonces el arqueo queda autorizado y se habilita el cierre. Quien autoriza no puede ser quien contó ni quien recibe |
| US-CASH-06 | Como Owner quiero que una diferencia no se pueda esquivar con otro conteo | Dado un arqueo pendiente de autorización, cuando se intenta un nuevo arqueo, entonces se rechaza hasta autorizar o rechazar |
| US-CASH-07 | Como Owner quiero ver los turnos anteriores para revisar diferencias | Dado sesiones cerradas, cuando filtro por mes, entonces veo cada sesión con apertura, esperado, contado, diferencia y autorizador |
| US-CASH-08 | Como cajero quiero corregir un gasto mal cargado sin borrar el original | Dado un gasto de la sesión abierta, cuando lo revierto con motivo, entonces aparece un movimiento opuesto enlazado y el original queda marcado como revertido |
| US-CASH-09 | Como persona entrante quiero confirmar el conteo con mi propia sesión | Dado un arqueo donde soy entrante, cuando confirmo, entonces queda registrado que acepté el monto |
| US-CASH-10 | Como Owner quiero fijar el umbral de diferencia de mi negocio | Dado `CASH_ADJUST`, cuando guardo $3.000, entonces los arqueos siguientes usan $3.000 y queda auditado |

## 16. Reglas de negocio

Cada regla se vincula con procesos (P), entidades (E), endpoints (API), vistas (V) y criterios (UAT).

| ID | Regla | P | E | API | V | UAT | Estado | Fuente |
|---|---|---|---|---|---|---|---|---|
| BR-CASH-001 | Cada negocio tiene sus propias cajas; hoy exactamente una | P01 | Caja | API-CASH-01 | V01 | 003 | `EXISTENTE` (`Caja.businessId @unique`) | D-013 |
| BR-CASH-002 | La caja se crea al dar de alta el negocio, con fondo fijo (0 si no se indica) | — | Caja | — | — | — | `EXISTENTE` (`platform-admin/create-business.ts`) | — |
| BR-CASH-003 | Solo una sesión abierta por caja | P01 | AperturaCaja | API-CASH-02 | V02 | 011 | `EXISTENTE` | D-013 |
| BR-CASH-004 | El monto inicial es mayor a cero | P01 | AperturaCaja | API-CASH-02 | V02 | 012 | `EXISTENTE` (`@IsPositive`); `PENDIENTE` permitir 0 (D-CASH-06) | — |
| BR-CASH-005 | Solo se registran movimientos con sesión abierta y caja ABIERTA | P02-P04 | MovimientoCaja | API-CASH-03 | V04 | 013 | `EXISTENTE` | INV-CASH-001 |
| BR-CASH-006 | Tipos manuales: Ingreso, Egreso, Gasto, Retiro | P02 | MovimientoCaja | API-CASH-03 | V04 | 014 | `EXISTENTE` | RF-09 |
| BR-CASH-007 | Retiro exige `CASH_WITHDRAW`; los demás manuales `CASH_EXPENSE` | P02 | — | API-CASH-03 | V04 | 002 | `EXISTENTE` | OR-B4-025 |
| BR-CASH-008 | Monto de movimiento > 0; el sentido lo da el tipo | P02 | MovimientoCaja | API-CASH-03 | V04 | 014 | `EXISTENTE` | — |
| BR-CASH-009 | Solo el efectivo impacta la caja; un pago digital nunca crea movimiento | P03 | MovimientoCaja, Pago | — | — | 015 | `EXISTENTE` (`createPayment` solo con `medio === 'efectivo'`) | ADR-010, INV-CASH-003 |
| BR-CASH-010 | El cobro en efectivo registra el monto cobrado, no el recibido (el vuelto no entra) | P03 | MovimientoCaja | — | — | 015 | `EXISTENTE` | RF-09 |
| BR-CASH-011 | Un cobro o devolución en efectivo exige caja abierta y fuera de arqueo, en la misma transacción que el pago o reembolso | P03, P04 | — | — | — | 016 | `EXISTENTE` (`lockOpenRegisterForCash`) | RF-09 |
| BR-CASH-012 | Todo movimiento automático referencia su origen (`referenciaId`: Pago o DevolucionCliente) | P03, P04 | MovimientoCaja | — | V10 | 017 | `EXISTENTE` | D-013 |
| BR-CASH-013 | Un movimiento no se edita ni se borra; se corrige con una reversión enlazada, solo en la sesión abierta | P08 | MovimientoCaja | API-CASH-12 | V10 | 010 | `PROPUESTO` (hoy no hay edición ni reversión) | D-013 |
| BR-CASH-014 | Los movimientos automáticos (Venta, Devolucion) no se revierten desde Cash; se revierten en su dominio | P08 | — | API-CASH-12 | V10 | 018 | `PROPUESTO` | R8-PAY-003 |
| BR-CASH-015 | Efectivo esperado = monto inicial + Venta + DeudaCobro + Ingreso − (Gasto + Retiro + Egreso + Devolucion + PagoProveedor + PagoRepartidor, D-FUL-04) ± reversiones | P05 | ArqueoCaja | API-CASH-06 | V03, V05 | 019 | `EXISTENTE` (sin reversiones ni `PagoProveedor`); `PROPUESTO` sumar `PagoProveedor` (D-CASH-23) | INV-CASH-002, D-CASH-23 |
| BR-CASH-016 | El esperado lo calcula el servidor con los movimientos, nunca lo declara el operador | P05 | ArqueoCaja | API-CASH-06 | V05 | 019 | `EXISTENTE` | INV-CASH-002 |
| BR-CASH-017 | En el arqueo intervienen dos personas distintas del mismo negocio: saliente y entrante, salvo el arqueo sin relevo de BR-CASH-041 | P05 | ArqueoCaja | API-CASH-06 | V05 | 020 | `EXISTENTE` (siempre dos personas); `PROPUESTO` la excepción (D-CASH-22) | RF-09, D-CASH-22 |
| BR-CASH-018 | La persona entrante confirma con su propia autenticación | P05 | ArqueoCaja | API-CASH-13 | V11 | 021 | `PENDIENTE` D-CASH-05 | F1 3-b, CTL-03-2 |
| BR-CASH-019 | Tras el arqueo la caja queda EN_ARQUEO: no acepta movimientos ni cobros, solo cierre o nuevo arqueo | P05 | Caja | — | V05 | 013 | `EXISTENTE` | RF-09 |
| BR-CASH-020 | Una diferencia requiere autorización si su valor absoluto supera el umbral del negocio | P05, P06 | ArqueoCaja | API-CASH-06 | V05, V06 | 022 | `EXISTENTE` con umbral fijo $5.000 y `>`; `PENDIENTE` por negocio | D-05, F1 3-d |
| BR-CASH-021 | Mientras un arqueo espera autorización no se admite otro arqueo | P05 | ArqueoCaja | API-CASH-06 | V05 | 023 | `PROPUESTO` (hoy se permite, R-02) | F1 3-a |
| BR-CASH-022 | Autoriza un tercero con permiso, distinto de quien contó y de quien recibe; nadie se autoriza a sí mismo | P06 | Autorizacion | API-CASH-07 | V06 | 024 | `EXISTENTE` parcial (se excluye a quien pide y a quien contó, `cash-register.service.ts` authorize/reject; no se valida contra el entrante); `PROPUESTO` excluir al entrante (D-CASH-24) | D-06, D-CASH-24 |
| BR-CASH-023 | La autorización y su vínculo con el arqueo se guardan en una sola transacción | P06 | Autorizacion, ArqueoCaja | API-CASH-07 | — | 025 | `PROPUESTO` (hoy dos transacciones, R-04) | F1 3-c |
| BR-CASH-024 | Una diferencia rechazada vuelve la sesión a OPEN y exige un nuevo arqueo | P06 | ArqueoCaja | API-CASH-08 | V06 | 023 | `PROPUESTO` | — |
| BR-CASH-025 | No se cierra sin arqueo en la sesión | P07 | CierreCaja | API-CASH-09 | V07 | 026 | `EXISTENTE` | INV-08 |
| BR-CASH-026 | No se cierra si el último arqueo supera el umbral sin autorización | P07 | CierreCaja | API-CASH-09 | V07 | 026 | `EXISTENTE` | INV-08 |
| BR-CASH-027 | El monto final del cierre es el contado del último arqueo | P07 | CierreCaja | API-CASH-09 | V07 | 026 | `EXISTENTE` | — |
| BR-CASH-028 | Una sesión cerrada es inmutable; no hay reapertura | P07 | todas | — | V09 | 010 | `EXISTENTE` (no hay endpoint) | D-013 |
| BR-CASH-029 | Toda operación queda en la auditoría con actor, fecha, valores y motivo | todos | AuditLog | todos | — | 008 | `EXISTENTE` (`CAJA_*`) | OR-B4-041 |
| BR-CASH-030 | La pantalla muestra el esperado que calcula el servidor (no lo recalcula con otra fórmula) | P05 | — | API-CASH-10 | V01, V03 | 019 | `PROPUESTO` (hoy difiere, R-01) | — |
| BR-CASH-031 | Todo comando de escritura acepta una clave de idempotencia; repetirlo devuelve el mismo resultado | todos | — | todos | — | 004 | `EXISTENTE` para el movimiento manual (Owner, 2026-12-17: `idempotencyKey` en el cuerpo, como el cobro de Sales; el panel la manda en cada formulario y un reintento devuelve el mismo movimiento aunque la caja ya esté en arqueo o cerrada). Abrir, revertir y cerrar ya rechazan la repetición por estado (409) y repetir el arqueo es un recuento sin efecto en el dinero, así que no la necesitan hoy. `PROPUESTO` el encabezado `Idempotency-Key` para el resto | ADR-006 |
| BR-CASH-032 | Toda escritura que cambia el efectivo toma el mismo bloqueo de la caja | todos | Caja | todos | — | 027 | `EXISTENTE` (`cash-lock.ts`) | RF-09 |
| BR-CASH-033 | El negocio sale siempre del contexto autenticado (Membership activa), nunca del cliente | todos | — | todos | — | 003 | `EXISTENTE` | INV-SEC-001 |
| BR-CASH-034 | Una cuenta con legajo PENDIENTE no opera la caja | todos | — | todos | — | 002 | `EXISTENTE` (`ApprovedDossierGuard`) | RF-17 |
| BR-CASH-035 | Los candidatos a recibir el turno son personas activas del negocio, sin quien cuenta, solo id y nombre | P05 | Usuario | API-CASH-05 | V05 | 020 | `EXISTENTE`; `PROPUESTO` filtrar a quienes tengan `CASH_OPEN` | — |
| BR-CASH-040 | Cada cambio confirmado publica su evento por outbox en la misma transacción | todos | CashOutbox | — | — | 007 | `PROPUESTO` | ADR-013 |
| BR-CASH-041 | Arqueo sin relevo: si no hay otra persona activa del negocio con `CASH_OPEN` además de quien cuenta, el mismo usuario arquea sin entrante ni PIN y puede cerrar. Si la diferencia supera el umbral, no hace falta autorización de un tercero pero el motivo es obligatorio (3–200), el arqueo queda marcado «sin relevo» y el historial lo muestra. Con otra persona habilitada rige BR-CASH-017 | P05, P07 | ArqueoCaja, CierreCaja | API-CASH-06, API-CASH-09 | V05, V07, V08, V09 | — | `PROPUESTO` (hoy el arqueo exige entrante distinto y PIN, `countCash`; un negocio de una sola persona no puede cerrar) | D-CASH-22 |
| BR-CASH-042 | Un pago a proveedor en efectivo exige caja abierta y fuera de arqueo y registra un movimiento `PagoProveedor` (salida) en la misma transacción que el pago, con el mismo bloqueo de la caja (BR-CASH-032) y `referenciaId` al `PagoProveedor`. Con la caja cerrada o en arqueo el pago en efectivo se rechaza con `CAJA_CERRADA`; los demás medios no tocan la caja | P04 | MovimientoCaja, PagoProveedor | — | V03 | — | `PROPUESTO` (hoy `purchases.service.ts` `createPayment` no crea movimiento de caja) | D-CASH-23, BR-PROC-034 |
| BR-CASH-043 | Al abrir, el monto inicial se precarga con el monto final del último cierre. Si quien abre lo cambia, el motivo es obligatorio (3–200) y queda en la apertura y en la auditoría. No bloquea la apertura | P01 | AperturaCaja | API-CASH-02 | V02, V09 | — | `PROPUESTO` (hoy el monto inicial es libre y no se compara con el cierre anterior) | D-CASH-25 |
| BR-CASH-044 | Anular una venta con pagos en efectivo exige una caja abierta y fuera de arqueo; el reembolso sale de la sesión abierta en ese momento aunque el pago sea de un turno ya cerrado. Con la caja cerrada o en arqueo responde `CAJA_CERRADA` con el texto «Abrí la caja para devolver el efectivo». No hay cola de revisión para el MVP | P04 | MovimientoCaja | — | — | — | `EXISTENTE` el bloqueo (`sales.service.ts` anulación, `lockOpenRegisterForCash`); `PROPUESTO` el texto del error | D-CASH-26, SPEC-SAL-001 |
| BR-CASH-045 | Al arquear y cerrar se muestra, solo como información, lo cobrado en el turno por medios no efectivo (transferencia, QR y, por D-CASH-28, `tarjeta_debito` y `tarjeta_credito`, cada uno en su fila) según los `Pago` aprobados; no suma al esperado ni a la diferencia | P05, P07 | Pago (lectura) | API-CASH-10 | V05, V07, V09 | — | `PROPUESTO` | D-CASH-27, D-CASH-12 |

## 17. Validaciones y excepciones

### 17.1 Validaciones

| ID | Campo / condición | Frontend | Backend | Error | Estado |
|---|---|---|---|---|---|
| VAL-CASH-01 | `montoInicial` número > 0, coma decimal aceptada | Sí (`parseArsNumber`) | `@IsNumber @IsPositive` | 400 | `EXISTENTE` |
| VAL-CASH-02 | `tipo` ∈ {Ingreso, Egreso, Gasto, Retiro} | Select | `@IsIn` | 400 | `EXISTENTE` |
| VAL-CASH-03 | `monto` > 0 | Sí | `@IsPositive` | 400 | `EXISTENTE` |
| VAL-CASH-04 | `descripcion` ≤ 200 caracteres | `maxLength` | Sin límite | — | `EXISTENTE` front; `PROPUESTO` backend ≤ 200 |
| VAL-CASH-05 | `descripcion` obligatoria en Gasto, Egreso y Retiro | — | — | 400 `CASH_REASON_REQUIRED` | `PROPUESTO` |
| VAL-CASH-06 | `usuarioEntranteId` UUID, del negocio, distinto del saliente | Select | `@IsUUID` + búsqueda | 400 / 404 | `EXISTENTE` |
| VAL-CASH-07 | `efectivoContado` ≥ 0 | Sí | `@Min(0)` | 400 | `EXISTENTE` |
| VAL-CASH-08 | Credenciales del autorizador: email válido, contraseña no vacía | — (sin vista) | `@IsEmail`, `@MinLength(1)` | 400 / 403 | `EXISTENTE` |
| VAL-CASH-09 | `motivo` obligatorio al autorizar, rechazar o revertir | Sí | — | 400 `CASH_REASON_REQUIRED` | `PROPUESTO` (hoy opcional al autorizar) |
| VAL-CASH-10 | Importes con 2 decimales | Sí | `Decimal(18,2)` en la base | — | `EXISTENTE` (columna); `PROPUESTO` rechazar más de 2 decimales en la API |
| VAL-CASH-11 | Clave de idempotencia de 8 a 100 caracteres, como la de Sales | — | — | 400 | `EXISTENTE` en `POST /caja/movimientos` (`idempotencyKey` del cuerpo); `PROPUESTO` ≤ 120 en el encabezado |

### 17.2 Excepciones y recuperación

Hoy los errores devuelven texto en español; los códigos `CASH_*` son `PROPUESTO` y conservan el texto actual como `message`.

| ID | Situación | HTTP | Código propuesto | Mensaje actual | Recuperación |
|---|---|---|---|---|---|
| EXC-CASH-01 | El negocio no tiene caja | 404 | `CASH_REGISTER_NOT_CONFIGURED` | «La empresa no tiene una caja configurada…» | Revisar alta del negocio; no se reintenta |
| EXC-CASH-02 | Ya hay una sesión abierta | 409 | `CASH_SESSION_ALREADY_OPEN` | «Ya hay una apertura de caja vigente…» | Refrescar estado |
| EXC-CASH-03 | No hay sesión abierta | 400 | `CASH_SESSION_NOT_OPEN` | «No hay una apertura de caja vigente…» | Abrir la caja |
| EXC-CASH-04 | Caja en arqueo | 400 (Cash) / 409 (Sales) | `CASH_SESSION_COUNTING` | «La caja no está abierta…» / `CAJA_CERRADA` | Cerrar o rechazar la diferencia |
| EXC-CASH-05 | Entrante igual al saliente | 400 | `CASH_HANDOVER_SAME_PERSON` | «El usuario entrante debe ser distinto…» | Elegir otra persona |
| EXC-CASH-06 | Entrante inexistente o de otro negocio | 404 | `CASH_HANDOVER_USER_NOT_FOUND` | «Usuario entrante no encontrado» | — |
| EXC-CASH-07 | Cierre sin arqueo | 400 | `CASH_COUNT_REQUIRED` | «No se puede cerrar la caja sin un arqueo previo…» | Hacer arqueo |
| EXC-CASH-08 | Cierre con diferencia sin autorizar | 400 | `CASH_AUTHORIZATION_REQUIRED` | «El último arqueo tiene una diferencia que supera el umbral…» | Autorizar (V06) |
| EXC-CASH-09 | Arqueo ya autorizado | 400 | `CASH_COUNT_ALREADY_AUTHORIZED` | «Este arqueo ya tiene una autorización registrada.» | — |
| EXC-CASH-10 | Autorizador inválido, sin permiso o él mismo | 401 / 403 | `CASH_AUTHORIZER_INVALID` | Mensajes de `AuthorizationsService` | Otra persona |
| EXC-CASH-11 | Nuevo arqueo con uno pendiente de autorización | 409 | `CASH_AUTHORIZATION_PENDING` | — | `PROPUESTO` |
| EXC-CASH-12 | Reversión de movimiento automático, ya revertido o de sesión cerrada | 409 | `CASH_MOVEMENT_NOT_REVERSIBLE` | — | `PROPUESTO` |
| EXC-CASH-13 | Clave de idempotencia reutilizada con otro contenido | 409 | `CASH_IDEMPOTENCY_CONFLICT` | — | `EXISTENTE` en el movimiento manual con el mensaje «Ese movimiento ya se registró con otros datos. Recargá la página y cargalo de nuevo.» (el módulo devuelve mensajes, no códigos); `PROPUESTO` el código |
| EXC-CASH-14 | Contención del bloqueo (espera larga) | 503 | `CASH_BUSY` | — (hoy espera sin límite) | Reintentar con la misma clave; `PROPUESTO` `lock_timeout` |
| EXC-CASH-15 | Falla al publicar evento | — | — | — | El outbox reintenta; la operación ya confirmada no se deshace |
| EXC-CASH-16 | Sin permiso o legajo pendiente | 403 | `FORBIDDEN` | — | — |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
    class CashRegister {
      +id: UUID
      +businessId: UUID
      +name: string
      +fixedFloat: Money
      +state: RegisterState
      +open(initialAmount, actor) CashSession
    }
    class CashSession {
      +id: UUID
      +openedBy: UserId
      +initialAmount: Money
      +openedAt: Instant
      +closedAt: Instant?
      +status: SessionStatus
      +recordMovement(type, amount, reason, source) CashMovement
      +reverse(movementId, reason) CashMovement
      +count(countedAmount, incomingUser) CashCount
      +close(actor) CashClosing
      +expectedCash() Money
    }
    class CashMovement {
      +id: UUID
      +type: MovementType
      +direction: IN|OUT
      +amount: Money
      +reason: string?
      +sourceRef: SourceRef?
      +reversesId: UUID?
    }
    class CashCount {
      +id: UUID
      +expected: Money
      +counted: Money
      +difference: Money
      +outgoingUser: UserId
      +incomingUser: UserId
      +incomingConfirmedAt: Instant?
      +requiresAuthorization(threshold) bool
    }
    class CashAuthorization {
      +id: UUID
      +authorizerId: UserId
      +decision: APPROVED|REJECTED
      +reason: string
    }
    class CashClosing {
      +id: UUID
      +finalAmount: Money
      +closedBy: UserId
    }
    class CashSettings {
      +differenceThreshold: Money
      +fixedFloat: Money
    }
    CashRegister "1" --> "0..*" CashSession : sesiones
    CashRegister "1" --> "0..1" CashSettings : configuración
    CashSession "1" *-- "0..*" CashMovement
    CashSession "1" *-- "0..*" CashCount
    CashCount "1" --> "0..1" CashAuthorization
    CashSession "1" *-- "0..1" CashClosing
    CashMovement "0..1" --> "0..1" CashMovement : revierte
```

| Agregado / objeto | Raíz | Invariantes | Estado |
|---|---|---|---|
| `CashRegister` | Sí | Una sesión abierta a la vez (BR-CASH-003) | `EXISTENTE` (`Caja`) |
| `CashSession` | Sí | BR-CASH-005, 019, 021, 025-028 | `EXISTENTE` (`AperturaCaja`); `status` explícito `PROPUESTO` (derivado, §21) |
| `CashMovement` | Entidad de la sesión | BR-CASH-008, 012, 013 | `EXISTENTE` (`MovimientoCaja`); `idempotencyKey` `EXISTENTE` (DM-CASH-02); `direction`, `reversesId` `PROPUESTO` |
| `CashCount` | Entidad de la sesión | BR-CASH-015-017, 020 | `EXISTENTE` (`ArqueoCaja`); `incomingConfirmedAt` `PENDIENTE` |
| `CashAuthorization` | Entidad compartida de plataforma | BR-CASH-022, 023 | `EXISTENTE` (`Autorizacion`, genérica); `decision` `PROPUESTO` |
| `CashClosing` | Entidad de la sesión | BR-CASH-027 | `EXISTENTE` (`CierreCaja`) |
| `CashSettings` | Valor de la caja | Umbral ≥ 0 | `PENDIENTE` D-CASH-02 |
| `CashDiscrepancy` (v0.1) | — | — | `PENDIENTE`: hoy la diferencia vive en `ArqueoCaja`; una entidad propia solo hace falta si la revisión tiene más pasos (D-CASH-04) |
| `CashHandover` (v0.1 §17) | — | — | `PENDIENTE`: hoy el traspaso es parte del arqueo (`usuarioEntranteId`) |
| `CashAccount` (v0.1) | — | — | `PENDIENTE`: sin necesidad identificada en el AS-IS; las cuentas de liquidación son de Payments (ADR-010) |

## 19. Modelo de datos conceptual y lógico

### 19.1 Conceptual

Un **negocio** tiene **una caja** (varias, `PENDIENTE`). Una caja tiene **sesiones**; cada sesión tiene **movimientos**, **arqueos** y como máximo **un cierre**. Un arqueo puede tener **una autorización**. Un movimiento puede **revertir** a otro y puede **referenciar** un hecho de otro dominio (pago, devolución) sin ser su dueño.

### 19.2 Lógico — cambios propuestos sobre el físico existente

Ningún cambio está autorizado. Todos requieren migración aprobada por el Owner.

| ID | Cambio | Tipo | Compatibilidad | Estado |
|---|---|---|---|---|
| DM-CASH-01 | `MovimientoCaja.tipo` de texto libre a catálogo cerrado (enum o tabla) | Restricción | Requiere verificar que los datos existentes solo usen los 7 tipos | `PROPUESTO` |
| DM-CASH-02 | `MovimientoCaja.idempotencyKey` único por `(businessId, idempotencyKey)` | Columna nueva nullable | Aditiva | `EXISTENTE` (migración `20261218030000_caja_movimiento_idempotencia`) |
| DM-CASH-03 | `MovimientoCaja.revierteId` (FK compuesta a sí misma, única) | Columna nueva nullable | Aditiva | `PENDIENTE` D-CASH-08 |
| DM-CASH-04 | `MovimientoCaja.origen` (`MANUAL`, `SALES`, `RETURNS`, `AR`) y `referenciaTipo` | Columnas nuevas | Aditiva con relleno de datos | `PROPUESTO` |
| DM-CASH-05 | `ArqueoCaja.entranteConfirmadoAt` | Columna nueva nullable | Aditiva | `PENDIENTE` D-CASH-05 |
| DM-CASH-06 | `ArqueoCaja.estadoAutorizacion` (`NO_REQUERIDA`, `PENDIENTE`, `AUTORIZADA`, `RECHAZADA`) y `umbralAplicado` | Columnas nuevas | Aditiva con relleno | `PROPUESTO` |
| DM-CASH-07 | `Caja.umbralDiferencia` | Columna nueva con valor inicial 5000 | Aditiva | `PENDIENTE` D-CASH-02 |
| DM-CASH-08 | `CashOutbox` (o el outbox común de la plataforma) | Tabla nueva | Aditiva | `PENDIENTE` D-CASH-13 |
| DM-CASH-09 | Índice `MovimientoCaja(businessId, aperturaCajaId, createdAt)` | Índice | Aditiva | `PROPUESTO` (validar plan de consulta antes) |
| DM-CASH-10 | `Caja.businessId @unique` pasa a `(businessId, nombre)` único | Restricción | Rompe la búsqueda por `businessId` en 5 lugares | `PENDIENTE` D-CASH-01 |
| DM-CASH-11 | Columnas `empresaId` heredadas en las 5 tablas | Borrado | Fase 6 del renombre T-12 | `DEPRECADO` (lo decide el plan T-12, no este SSD) |

## 20. ERD y diccionario de datos

### 20.1 ERD físico AS-IS

Fuente: `apps/api/prisma/schema.prisma`. Todas las relaciones internas usan claves compuestas `(businessId, id)` (ADR-DAT-020) y las 5 tablas tienen RLS. `VERIFIED BY CODE`.

```mermaid
erDiagram
    Empresa ||--|| Caja : "tiene (businessId único)"
    Caja ||--o{ AperturaCaja : "sesiones"
    Caja ||--o{ MovimientoCaja : "movimientos"
    Caja ||--o{ ArqueoCaja : "arqueos"
    AperturaCaja ||--o{ MovimientoCaja : "de la sesión"
    AperturaCaja ||--o{ ArqueoCaja : "de la sesión"
    AperturaCaja ||--o| CierreCaja : "cierra"
    Autorizacion |o--o{ ArqueoCaja : "autoriza"
    Usuario ||--o{ AperturaCaja : "abre"
    Usuario ||--o{ MovimientoCaja : "registra"
    Usuario ||--o{ ArqueoCaja : "saliente y entrante"
    Usuario ||--o{ CierreCaja : "cierra"
    Caja {
        uuid id PK
        uuid businessId UK "FK Empresa"
        string nombre "default Caja Principal"
        decimal fondoFijo "18,2"
        enum estado "CERRADA ABIERTA EN_ARQUEO"
        datetime createdAt
        datetime updatedAt
    }
    AperturaCaja {
        uuid id PK
        uuid businessId FK
        uuid cajaId FK
        uuid usuarioId FK
        decimal montoInicial "18,2"
        datetime fechaApertura
        datetime fechaCierre "null mientras está abierta"
    }
    MovimientoCaja {
        uuid id PK
        uuid businessId FK
        uuid cajaId FK
        uuid aperturaCajaId FK "nullable"
        uuid usuarioId FK
        string tipo "texto libre"
        decimal monto "18,2"
        string descripcion "nullable"
        string referenciaId "Pago o DevolucionCliente, sin FK"
        datetime createdAt
    }
    ArqueoCaja {
        uuid id PK
        uuid businessId FK
        uuid cajaId FK
        uuid aperturaCajaId FK
        uuid usuarioId FK "saliente"
        uuid usuarioEntranteId FK
        decimal fondoFijoContado "18,2 = montoInicial"
        decimal efectivoVentasContado "18,2"
        decimal efectivoDeudasContado "18,2 hoy 0"
        decimal gastosRetirosRegistrados "18,2"
        decimal efectivoEsperado "18,2"
        decimal efectivoContado "18,2"
        decimal diferencia "18,2"
        uuid autorizacionId FK "nullable"
        datetime fechaArqueo
    }
    CierreCaja {
        uuid id PK
        uuid businessId FK
        uuid aperturaCajaId UK
        uuid usuarioId FK
        decimal montoFinal "18,2"
        datetime fechaCierre
    }
    Autorizacion {
        uuid id PK
        uuid businessId FK
        uuid autorizadorId FK
        string operacion "caja.cierreConDiferencia"
        string entidadAfectada
        string entidadId
        string motivo
        datetime fechaAutorizacion
    }
```

### 20.2 ERD lógico TO-BE

Las columnas marcadas `PROP` o `PEND` no existen. Ver DM-CASH-01 a 10.

```mermaid
erDiagram
    CASH_REGISTER ||--o{ CASH_SESSION : "abre"
    CASH_SESSION ||--o{ CASH_MOVEMENT : "registra"
    CASH_SESSION ||--o{ CASH_COUNT : "arquea"
    CASH_SESSION ||--o| CASH_CLOSING : "cierra"
    CASH_COUNT |o--o| AUTHORIZATION : "autoriza o rechaza"
    CASH_MOVEMENT |o--o| CASH_MOVEMENT : "revierte (PEND)"
    CASH_SESSION ||--o{ CASH_OUTBOX : "publica (PEND)"
    CASH_REGISTER {
        uuid id PK "EXISTENTE"
        uuid business_id FK "EXISTENTE"
        string name "EXISTENTE"
        decimal fixed_float "EXISTENTE"
        enum state "EXISTENTE"
        decimal difference_threshold "PEND DM-CASH-07"
    }
    CASH_SESSION {
        uuid id PK "EXISTENTE"
        uuid register_id FK "EXISTENTE"
        uuid opened_by FK "EXISTENTE"
        decimal initial_amount "EXISTENTE"
        datetime opened_at "EXISTENTE"
        datetime closed_at "EXISTENTE"
    }
    CASH_MOVEMENT {
        uuid id PK "EXISTENTE"
        uuid session_id FK "EXISTENTE"
        uuid user_id FK "EXISTENTE"
        enum type "PROP DM-CASH-01"
        decimal amount "EXISTENTE"
        string reason "EXISTENTE"
        enum source "PROP DM-CASH-04"
        string source_ref "EXISTENTE referenciaId"
        uuid reverses_id FK "PEND DM-CASH-03"
        string idempotency_key UK "PROP DM-CASH-02"
        datetime created_at "EXISTENTE"
    }
    CASH_COUNT {
        uuid id PK "EXISTENTE"
        uuid session_id FK "EXISTENTE"
        uuid outgoing_user FK "EXISTENTE"
        uuid incoming_user FK "EXISTENTE"
        datetime incoming_confirmed_at "PEND DM-CASH-05"
        decimal expected "EXISTENTE"
        decimal counted "EXISTENTE"
        decimal difference "EXISTENTE"
        decimal threshold_applied "PROP DM-CASH-06"
        enum authorization_status "PROP DM-CASH-06"
        uuid authorization_id FK "EXISTENTE"
    }
    CASH_CLOSING {
        uuid id PK "EXISTENTE"
        uuid session_id UK "EXISTENTE"
        decimal final_amount "EXISTENTE"
        uuid closed_by FK "EXISTENTE"
    }
    AUTHORIZATION {
        uuid id PK "EXISTENTE plataforma"
        uuid authorizer_id FK "EXISTENTE"
        string operation "EXISTENTE"
        string reason "EXISTENTE"
    }
    CASH_OUTBOX {
        uuid id PK "PEND DM-CASH-08"
        uuid business_id "PEND"
        string event_type "PEND"
        json envelope "PEND"
        datetime published_at "PEND"
    }
```

### 20.3 Diccionario de datos AS-IS

| Tabla.campo | Tipo físico | Nulo | Clave | Significado | Escribe |
|---|---|---|---|---|---|
| `Caja.id` | uuid | No | PK | Identificador | Alta de negocio |
| `Caja.businessId` | uuid | No | UK, FK `Empresa` | Negocio dueño; único (una caja por negocio) | Alta de negocio |
| `Caja.nombre` | text | No | — | Nombre visible; default «Caja Principal» | Alta de negocio |
| `Caja.fondoFijo` | decimal(18,2) | No | — | Monto de referencia; sugerido al abrir | Alta de negocio |
| `Caja.estado` | `EstadoCaja` | No | — | `CERRADA`, `ABIERTA`, `EN_ARQUEO` | Cash |
| `AperturaCaja.montoInicial` | decimal(18,2) | No | — | Efectivo al abrir | Cash |
| `AperturaCaja.fechaApertura` | timestamp | No | — | Inicio de la sesión | Cash |
| `AperturaCaja.fechaCierre` | timestamp | Sí | — | `null` = sesión vigente | Cash (cierre) |
| `AperturaCaja.usuarioId` | uuid | No | FK `Usuario` | Quién abrió | Cash |
| `MovimientoCaja.tipo` | text | No | — | Ingreso, Egreso, Gasto, Retiro, Venta, Devolucion, DeudaCobro | Cash, Sales, Returns |
| `MovimientoCaja.monto` | decimal(18,2) | No | — | Siempre positivo; el sentido lo da el tipo | Cash, Sales, Returns |
| `MovimientoCaja.descripcion` | text | Sí | — | Motivo o texto automático («Cobro en efectivo de venta N») | Cash, Sales, Returns |
| `MovimientoCaja.referenciaId` | text | Sí | — (sin FK) | `Pago.id` (Venta) o `DevolucionCliente.id` (Devolucion) | Sales, Returns |
| `MovimientoCaja.aperturaCajaId` | uuid | Sí | FK | Sesión; nullable en el esquema aunque el código siempre lo completa | Cash, Sales, Returns |
| `ArqueoCaja.fondoFijoContado` | decimal(18,2) | No | — | Copia del monto inicial (el nombre confunde: no es el fondo fijo) | Cash |
| `ArqueoCaja.efectivoVentasContado` | decimal(18,2) | No | — | Suma de movimientos `Venta` (lo registrado, no lo contado) | Cash |
| `ArqueoCaja.efectivoDeudasContado` | decimal(18,2) | No | — | Suma de `DeudaCobro`; hoy siempre 0 | Cash |
| `ArqueoCaja.gastosRetirosRegistrados` | decimal(18,2) | No | — | Gasto + Retiro + Egreso + Devolucion | Cash |
| `ArqueoCaja.efectivoEsperado` | decimal(18,2) | No | — | BR-CASH-015 sin `Ingreso` en columna propia (sí en el total) | Cash |
| `ArqueoCaja.efectivoContado` | decimal(18,2) | No | — | Lo que se contó | Cash |
| `ArqueoCaja.diferencia` | decimal(18,2) | No | — | Contado − esperado | Cash |
| `ArqueoCaja.usuarioEntranteId` | uuid | No | FK `Usuario` | Quién recibe | Cash |
| `ArqueoCaja.autorizacionId` | uuid | Sí | FK `Autorizacion` | Visto bueno de la diferencia | Cash |
| `CierreCaja.aperturaCajaId` | uuid | No | UK | Una sesión, un cierre | Cash |
| `CierreCaja.montoFinal` | decimal(18,2) | No | — | Contado del último arqueo | Cash |

Notas:
- Las 5 tablas conservan una columna `empresaId` heredada, que completa un trigger (T-12 fase 3; `DEPRECADO`, DM-CASH-11).
- Los ingresos manuales (`Ingreso`) se suman al esperado pero no tienen columna propia en `ArqueoCaja`; para reconstruirlos hay que leer los movimientos. `VERIFIED BY CODE`

## 21. Estados y transiciones

### 21.1 Caja y sesión

`EXISTENTE`: `Caja.estado` con tres valores.
`PROPUESTO`: estado de sesión **derivado** (sin columna nueva en la primera etapa) a partir de `Caja.estado`, `AperturaCaja.fechaCierre` y el último arqueo.

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN : abrir [CASH_OPEN, sin sesión abierta]
    OPEN --> OPEN : movimiento / cobro / devolución / reversión
    OPEN --> COUNTED : arqueo [CASH_CLOSE] dentro del umbral
    OPEN --> AWAITING_AUTHORIZATION : arqueo [CASH_CLOSE] sobre el umbral
    AWAITING_AUTHORIZATION --> COUNTED : autorizar [CASH_ADJUST, tercero]
    AWAITING_AUTHORIZATION --> OPEN : rechazar [CASH_ADJUST] (PROPUESTO)
    COUNTED --> COUNTED : nuevo arqueo (EXISTENTE, ver D-CASH-04)
    COUNTED --> CLOSED : cerrar [CASH_CLOSE]
    CLOSED --> [*]
```

| Estado TO-BE | Equivale hoy a |
|---|---|
| `CLOSED` | `Caja.estado = CERRADA`, sin apertura vigente |
| `OPEN` | `ABIERTA` |
| `COUNTED` | `EN_ARQUEO` con el último arqueo dentro del umbral o autorizado |
| `AWAITING_AUTHORIZATION` | `EN_ARQUEO` con el último arqueo sobre el umbral y sin `autorizacionId` |

| Transición | Actor autorizado | Condición | Validaciones | Efectos | Evento |
|---|---|---|---|---|---|
| CLOSED → OPEN | `CASH_OPEN` | Sin sesión abierta | VAL-CASH-01 | Crea `AperturaCaja`; `Caja.estado = ABIERTA`; auditoría `CAJA_ABIERTA` | `CashSessionOpened` |
| OPEN → OPEN (movimiento) | `CASH_EXPENSE` / `CASH_WITHDRAW` / sistema | Caja ABIERTA | VAL-CASH-02/03 | Crea `MovimientoCaja`; auditoría `CAJA_MOVIMIENTO` (solo manuales) | `CashMovementRecorded` |
| OPEN → COUNTED / AWAITING_AUTHORIZATION | `CASH_CLOSE` | Sesión abierta | VAL-CASH-06/07 | Crea `ArqueoCaja`; `EN_ARQUEO`; auditoría `CAJA_ARQUEO` | `CashCountRecorded` (+ `CashDiscrepancyDetected` si supera) |
| AWAITING_AUTHORIZATION → COUNTED | `CASH_ADJUST` (hoy `caja.gastos`) | Tercero distinto de saliente y entrante | VAL-CASH-08/09 | `Autorizacion` + vínculo; auditoría `CAJA_ARQUEO_AUTORIZADO` | `CashDiscrepancyAuthorized` |
| AWAITING_AUTHORIZATION → OPEN | `CASH_ADJUST` | Igual | VAL-CASH-09 | Marca el arqueo como rechazado; `ABIERTA` | `CashDiscrepancyRejected` |
| COUNTED → CLOSED | `CASH_CLOSE` (+ `caja.gastos` hoy) | Último arqueo válido | — | `CierreCaja`; `fechaCierre`; `CERRADA`; auditoría `CAJA_CERRADA` | `CashSessionClosed` |

### 21.2 Movimiento

```mermaid
stateDiagram-v2
    [*] --> RECORDED
    RECORDED --> REVERSED : reversión [CASH_ADJUST, sesión abierta, manual] (PENDIENTE)
    RECORDED --> [*] : sesión cerrada
    REVERSED --> [*]
```

### 21.3 Diferencia del arqueo

```mermaid
stateDiagram-v2
    [*] --> NOT_REQUIRED : |dif| <= umbral
    [*] --> PENDING : |dif| > umbral
    PENDING --> AUTHORIZED : autorizar
    PENDING --> REJECTED : rechazar (PROPUESTO)
    NOT_REQUIRED --> [*]
    AUTHORIZED --> [*]
    REJECTED --> [*]
```

La v0.1 proponía para la diferencia `D_OPEN → REVIEWED → RESOLVED`. Este SSD lo reemplaza por `PENDING → AUTHORIZED | REJECTED`, que coincide con lo que existe. Se conserva la alternativa en el Anexo A y en D-CASH-04.

## 22. Arquitectura C4

### 22.1 Contexto

```mermaid
C4Context
    title Cash Management — Contexto
    Person(cajero, "Cajero / Vendedor", "Abre, cobra, cuenta y cierra")
    Person(owner, "Owner / Admin", "Autoriza diferencias y revisa")
    System_Boundary(w, "Wapsell") {
      System(cash, "Cash Management", "Caja, sesiones, movimientos, arqueos y cierres")
      System(sales, "Sales", "Cobra ventas; pide registrar efectivo")
      System(returns, "Returns", "Reembolsa; pide registrar efectivo")
      System(iam, "Identity & Access", "Membership y permisos")
      System(audit, "Audit", "Registro de acciones")
      System(pi, "Process Intelligence", "Minería de procesos y analítica")
      System(acc, "Accounting", "Asientos (futuro)")
    }
    Rel(cajero, cash, "Usa el panel /caja")
    Rel(owner, cash, "Autoriza y consulta")
    Rel(sales, cash, "Registrar cobro en efectivo (sincrónico)")
    Rel(returns, cash, "Registrar devolución en efectivo (sincrónico)")
    Rel(cash, iam, "Valida permisos")
    Rel(cash, audit, "Escribe CAJA_*")
    Rel(cash, pi, "Eventos ADR-013 (asíncrono)")
    Rel(cash, acc, "Eventos (asíncrono, futuro)")
```

### 22.2 Contenedores

```mermaid
C4Container
    title Cash Management — Contenedores
    Person(u, "Usuario del negocio")
    System_Boundary(w, "Wapsell") {
      Container(web, "Panel web", "React Router / Remix", "Ruta /panel/caja y vistas CASH-V*")
      Container(api, "API", "NestJS", "Módulo cash-register + servicios de Sales y Returns")
      ContainerDb(db, "PostgreSQL 15", "Prisma 5.22 + RLS", "Caja, AperturaCaja, MovimientoCaja, ArqueoCaja, CierreCaja, AuditLog, outbox")
      Container(worker, "Worker de outbox", "NestJS (PROPUESTO, D2 §6.4)", "Publica eventos confirmados")
      Container(pi, "Process Intelligence", "Módulo PI (PROPUESTO)", "Ingesta, case log, minería")
    }
    Rel(u, web, "HTTPS")
    Rel(web, api, "REST JSON con token")
    Rel(api, db, "Transacciones con bloqueo FOR UPDATE de Caja")
    Rel(worker, db, "Lee outbox pendiente")
    Rel(worker, pi, "Entrega eventos")
```

### 22.3 Componentes del módulo Cash

```mermaid
C4Component
    title Cash Management — Componentes de la API
    Container_Boundary(api, "API NestJS") {
      Component(ctrl, "CashRegisterController", "NestJS controller", "Rutas /caja; permisos canónicos; contexto de negocio")
      Component(svc, "CashRegisterService", "Servicio de aplicación", "Abrir, mover, arquear, autorizar, cerrar")
      Component(lock, "cash-lock", "Función", "Bloqueo FOR UPDATE de la caja; apertura vigente")
      Component(port, "CashLedgerPort", "Interfaz (PROPUESTO)", "recordSystemMovement para Sales, Returns y AR")
      Component(q, "CashQueryService", "Servicio de lectura (PROPUESTO)", "Historial, detalle, resumen")
      Component(pub, "CashEventPublisher", "Outbox writer (PROPUESTO)", "Escribe el sobre ADR-013 en la transacción")
      Component(authz, "AuthorizationsService", "Plataforma (EXISTENTE)", "Valida credenciales y permiso del autorizador")
      Component(aud, "recordAudit", "Plataforma (EXISTENTE)", "Escribe AuditLog")
      Component(sales, "SalesService", "Otro dominio", "Cobros")
      Component(ret, "DevolucionesService", "Otro dominio", "Reembolsos")
    }
    Rel(ctrl, svc, "Comandos")
    Rel(ctrl, q, "Consultas")
    Rel(svc, lock, "Bloquea")
    Rel(svc, authz, "Valida autorizador")
    Rel(svc, aud, "Audita")
    Rel(svc, pub, "Publica")
    Rel(sales, port, "Registra cobro")
    Rel(ret, port, "Registra devolución")
    Rel(port, svc, "Delegación")
```

## 23. Arquitectura backend

| Capa | Componente | Responsabilidad | Estado |
|---|---|---|---|
| Entrada | `CashRegisterController` (`@Controller('caja')`, `ApprovedDossierGuard`) | Rutas, permisos canónicos, resolución del negocio desde la Membership | `EXISTENTE` |
| Aplicación | `CashRegisterService` | Casos de uso; transacciones; auditoría | `EXISTENTE` |
| Concurrencia | `lockCashRegister`, `lockOpenRegisterForCash` (`cash-lock.ts`) | Bloqueo pesimista de la fila `Caja` | `EXISTENTE` |
| Puerto | `CashLedgerPort.recordSystemMovement(tx, businessId, {type, amount, source, sourceRef, userId, idempotencyKey})` | Única forma en que otro dominio crea movimientos | `PROPUESTO` (reemplaza las escrituras directas de Sales y Returns) |
| Lectura | `CashQueryService` | Historial, detalle, resumen con paginación | `PROPUESTO` |
| Eventos | `CashEventPublisher` | Inserta el evento en el outbox en la misma transacción | `PROPUESTO` |
| Persistencia | Prisma con `CompanyScopedPrismaService.forCompany` + extensión de alcance + RLS | Aislamiento por negocio | `EXISTENTE` |

**Decisiones de diseño:**

1. **Bloqueo pesimista.** Se mantiene el `SELECT … FOR UPDATE` sobre `Caja`, que ya garantiza el orden entre movimientos, arqueo y cierre (CH-18b). Es el único bloqueo explícito, así que no hay ciclos. Se propone un `lock_timeout` (EXC-CASH-14).
2. **Movimientos de otros dominios, sincrónicos.** El cobro en efectivo debe fallar si la caja está cerrada; por eso no puede ser un evento asíncrono.
   - Sales y Returns llaman al puerto **dentro de su transacción**. Cash conserva la regla y la escritura (INV-SEC-005).
   - Hoy la regla ya vive en Cash (`lockOpenRegisterForCash`), pero la escritura no.
3. **Cálculo único del esperado.**
   - `expectedCash(sessionId)` vive en el servicio. Lo usan el arqueo y una consulta nueva de resumen que consume la pantalla (BR-CASH-030).
   - **Sin cambios de base**, se puede sumar al `GET /caja/estado` un campo `resumen` con los totales que calcula el servidor (API-CASH-10).

## 24. APIs, DTOs y contratos

Convenciones:
- Base `/caja`; autenticación JWT.
- El negocio sale de la Membership activa: con varias Memberships la API responde 409 y sin ninguna, 403 (CH-08, CH-06).
- Importes en JSON como número (AS-IS); `PROPUESTO` como string decimal para no perder precisión.
- `Idempotency-Key` en encabezado para todo `POST`/`PATCH` (`PROPUESTO`).

### 24.1 Catálogo

| ID | Método y ruta | Permiso | Request | Response | Errores | Estado |
|---|---|---|---|---|---|---|
| API-CASH-01 | `GET /caja/estado` | `CASH_VIEW` | — | `{ caja, aperturaVigente }` | 404 EXC-01 | `EXISTENTE` |
| API-CASH-02 | `POST /caja/apertura` | `CASH_OPEN` | `OpenCashRegisterDto` | `AperturaCaja` | 400, 409 EXC-02 | `EXISTENTE` |
| API-CASH-03 | `POST /caja/movimientos` | `CASH_EXPENSE` o `CASH_WITHDRAW` según `tipo` + `caja.gastos` | `RegisterMovementDto` | `MovimientoCaja` | 400 EXC-03/04, 403 | `EXISTENTE` |
| API-CASH-04 | `GET /caja/movimientos` | `CASH_VIEW` | — | `MovimientoCaja[]` de la sesión vigente | 404 | `EXISTENTE` |
| API-CASH-05 | `GET /caja/turno/candidatos` | `CASH_CLOSE` | — | `{ id, nombre }[]` | — | `EXISTENTE` |
| API-CASH-06 | `POST /caja/arqueo` | `CASH_CLOSE` | `RegisterCashCountDto` | `{ arqueo, requiereAutorizacion }` | 400 EXC-03/05, 404 EXC-06 | `EXISTENTE` |
| API-CASH-07 | `PATCH /caja/arqueo/:id/autorizar` | Autenticado; el permiso se valida en el autorizador (`caja.gastos`) | `AuthorizeCashCountDto` | `ArqueoCaja` | 400 EXC-09, 401/403 EXC-10, 404 | `EXISTENTE`; `PROPUESTO` permiso `CASH_ADJUST` y una sola transacción |
| API-CASH-08 | `PATCH /caja/arqueo/:id/rechazar` | `CASH_ADJUST` | `{ motivo }` | `ArqueoCaja` | 409 | `PROPUESTO` |
| API-CASH-09 | `POST /caja/cierre` | `CASH_CLOSE` + `caja.gastos` | — | `CierreCaja` | 400 EXC-03/07/08 | `EXISTENTE`; `caja.gastos` `DEPRECADO` |
| API-CASH-10 | `GET /caja/estado` (ampliado) | `CASH_VIEW` | — | `+ resumen { esperado, entradas, salidas, porTipo, estadoSesion, arqueoPendiente }` | — | `PROPUESTO` (aditivo) |
| API-CASH-11 | `GET /caja/sesiones?desde&hasta&cursor&limite` | `CASH_VIEW` | query | `{ items: SesionResumen[], siguiente }` | 400 | `PROPUESTO` |
| API-CASH-12 | `POST /caja/movimientos/:id/reversion` | `CASH_ADJUST` | `{ motivo }` | `MovimientoCaja` (compensatorio) | 409 EXC-12 | `PENDIENTE` D-CASH-08 |
| API-CASH-13 | `POST /caja/arqueo/:id/confirmacion` | Usuario entrante autenticado (`CASH_OPEN`) | `{ acepta: boolean, motivo? }` | `ArqueoCaja` | 403, 409 | `PENDIENTE` D-CASH-05 |
| API-CASH-14 | `GET /caja/sesiones/:id` | `CASH_VIEW` | — | `SesionDetalle` | 404 | `PROPUESTO` |
| API-CASH-15 | `GET /caja/movimientos/:id` | `CASH_VIEW` | — | `MovimientoDetalle` | 404 | `PROPUESTO` |
| API-CASH-16 | `GET`/`PUT /caja/configuracion` | `CASH_VIEW` / `CASH_ADJUST` | `{ umbralDiferencia, fondoFijo }` | `CajaConfiguracion` | 400, 403 | `PENDIENTE` D-CASH-02 |
| API-AUTH-01 | `POST /autorizaciones` (plataforma) | Autenticado | `RequestAuthorizationDto` | `Autorizacion` | — | `EXISTENTE`; fuera de Cash (F1 3-e) |

### 24.2 DTOs

| DTO | Campo | Tipo | Regla | Estado |
|---|---|---|---|---|
| `OpenCashRegisterDto` | `montoInicial` | number | > 0 | `EXISTENTE` |
| `RegisterMovementDto` | `tipo` | `'Ingreso'∣'Egreso'∣'Gasto'∣'Retiro'` | `@IsIn` | `EXISTENTE` |
| | `monto` | number | > 0 | `EXISTENTE` |
| | `descripcion` | string? | ≤ 200; obligatoria salvo Ingreso | `EXISTENTE` opcional; regla `PROPUESTO` |
| `RegisterCashCountDto` | `usuarioEntranteId` | uuid | Del negocio; ≠ saliente | `EXISTENTE` |
| | `efectivoContado` | number | ≥ 0 | `EXISTENTE` |
| | `desglose` | `{ denominacion: number, cantidad: int }[]?` | Suma = contado | `PENDIENTE` D-CASH-11 |
| `AuthorizeCashCountDto` | `email` | string | Email | `EXISTENTE` |
| | `password` | string | No vacío; nunca se registra ni se loguea | `EXISTENTE` |
| | `motivo` | string? | Obligatorio | `EXISTENTE` opcional; `PROPUESTO` obligatorio |
| `RejectCashCountDto` | `motivo` | string | 1–500 | `PROPUESTO` |
| `ReverseMovementDto` | `motivo` | string | 1–500 | `PENDIENTE` |
| `SesionResumen` | `id, abiertaPor, abiertaEn, cerradaEn, montoInicial, esperado, contado, diferencia, autorizada, cantidadMovimientos` | — | Lectura | `PROPUESTO` |
| `SesionDetalle` | `SesionResumen + movimientos[], arqueos[], cierre` | — | Lectura | `PROPUESTO` |
| `MovimientoDetalle` | `id, tipo, sentido, monto, descripcion, usuario, creadoEn, origen, referencia {tipo, id, etiqueta}, revertidoPor?, revierteA?` | — | Lectura | `PROPUESTO` |

**Ejemplo `POST /caja/arqueo` (AS-IS):**

```json
{ "usuarioEntranteId": "0b6f…", "efectivoContado": 48250.5 }
```

```json
{
  "arqueo": {
    "id": "a1…", "efectivoEsperado": "54000", "efectivoContado": "48250.5",
    "diferencia": "-5749.5", "autorizacionId": null, "fechaArqueo": "2026-12-15T21:04:00.000Z"
  },
  "requiereAutorizacion": true
}
```

**Compatibilidad:** todo cambio es aditivo. `caja.gastos` se retira en una etapa posterior, cuando el catálogo canónico sea la única fuente (plan de autorización 05a).

## 25. Eventos de dominio e integración

### 25.1 Categorías (INV-EVT-001)

| Categoría | Para qué | Garantía | Dónde vive | Ejemplo |
|---|---|---|---|---|
| Evento de dominio | Hecho de negocio confirmado | Al menos una vez, por outbox en la misma transacción | Outbox | `CashSessionClosed` |
| Evento de integración | Contrato público hacia otros dominios (Accounting) | Igual; versionado | Outbox → consumidor | `cash.session.closed.v1` |
| Evento de proceso | Paso de una instancia de proceso, para PI | Derivado del de dominio (mismo `event_id`) + intentos rechazados | Ingesta de PI | actividad `CASH-A13 Cerrar caja` |
| Auditoría | Quién hizo qué, para personas | En la transacción | `AuditLog` (`CAJA_*`) | `CAJA_CERRADA` |
| Log técnico | Diagnóstico | Mejor esfuerzo | Logs de la API | Error 500 |
| Métrica de infraestructura | Salud del sistema | Muestreo | Prometheus / Grafana | Latencia de `/caja/arqueo` |

### 25.2 Catálogo de eventos de dominio (todos `PROPUESTO`)

| ID | Evento | Cuándo | Actividad PI | Payload (además del sobre) |
|---|---|---|---|---|
| EVT-CASH-01 | `CashSessionOpened` | Apertura confirmada | CASH-A01 | `registerId, initialAmount, fixedFloat` |
| EVT-CASH-02 | `CashMovementRecorded` | Movimiento manual o automático | CASH-A02…A07 según tipo | `movementId, type, direction, amount, source, sourceRef?` |
| EVT-CASH-03 | `CashMovementReversed` | Reversión confirmada | CASH-A14 | `movementId, reversedMovementId, amount, reason` |
| EVT-CASH-04 | `CashCountRecorded` | Arqueo guardado | CASH-A08 | `countId, expected, counted, difference, incomingUserId, thresholdApplied, requiresAuthorization, countNumberInSession` |
| EVT-CASH-05 | `CashDiscrepancyDetected` | Arqueo sobre el umbral | CASH-A09 | `countId, difference, threshold` |
| EVT-CASH-06 | `CashDiscrepancyAuthorized` | Autorización confirmada | CASH-A10 | `countId, authorizationId, authorizerId, reason` |
| EVT-CASH-07 | `CashDiscrepancyRejected` | Rechazo confirmado | CASH-A11 | `countId, rejectedBy, reason` |
| EVT-CASH-08 | `CashHandoverConfirmed` | El entrante confirma | CASH-A12 | `countId, incomingUserId, accepted` |
| EVT-CASH-09 | `CashSessionClosed` | Cierre confirmado | CASH-A13 | `closingId, finalAmount, lastDifference, authorized, movementsCount, durationSeconds` |
| EVT-CASH-10 | `CashSettingsChanged` | Configuración guardada | — | `before, after` |
| EVT-CASH-11 | `CashOperationRejected` | Comando rechazado por regla de negocio (caja cerrada, en arqueo, pendiente) | CASH-A15 | `command, reasonCode` — **evento de proceso**, no de dominio (§25.4) |
| EVT-CASH-12 | `CashTransferCreated` | Transferencia entre cajas | — | `PENDIENTE` D-CASH-01 |
| EVT-CASH-13 | `CashReceivableCollected` | Cobro de cuenta corriente en efectivo | — | `PENDIENTE` D-CASH-09 |
| EVT-CASH-14 | `CashCountStarted` | El cajero abre el formulario de arqueo | CASH-A08a | `PENDIENTE`: solo si se decide medir el tiempo de conteo (§28); lo emite el frontend como evento de proceso |

La v0.1 nombraba `CASH_SESSION_OPENED`, `CASH_MOVEMENT_RECORDED`, `CASH_COUNTED`, `CASH_SESSION_CLOSED` y `CASH_DISCREPANCY_RECORDED`. Equivalen a EVT-CASH-01, 02, 04, 09 y 05. Se adopta la forma PascalCase del prompt; la convención final es del contrato común de PI (D-CASH-13).

### 25.3 Sobre canónico (ADR-013)

| Campo | Tipo | Valor en Cash | Obligatorio |
|---|---|---|---|
| `event_id` | uuid v7 | Único; sirve de clave de deduplicación | Sí |
| `event_type` | string | `CashSessionClosed` | Sí |
| `event_version` | int | 1 | Sí |
| `tenant_id` | uuid | `businessId` | Sí |
| `process_id` | string | `PR-03` (Caja) | Sí |
| `process_version` | string | Versión del modelo TO-BE vigente, p. ej. `PR-03@2026-12-15` o el hash de `ProcessVersion` cuando exista el motor (D2 §3) | Sí |
| `process_instance_id` | uuid | `AperturaCaja.id` (la sesión es el caso) | Sí |
| `activity_id` | string | `CASH-A01`…`CASH-A15` (§28.2) | Sí |
| `entity_type` | string | `CashSession`, `CashMovement`, `CashCount`, `CashClosing` | Sí |
| `entity_id` | uuid | Id de esa entidad | Sí |
| `previous_state` | string? | Estado de sesión antes (§21.1) | Si cambia |
| `current_state` | string | Estado de sesión después | Sí |
| `occurred_at` | timestamptz UTC | Momento del hecho (hora del commit) | Sí |
| `recorded_at` | timestamptz UTC | Momento en que se escribió el outbox | Sí |
| `actor_id` | string | `Usuario.id` o `system:sales` / `system:returns` | Sí |
| `actor_type` | enum | `USER` / `SYSTEM` | Sí |
| `correlation_id` | string | Id de la petición HTTP; para movimientos de Sales, el del cobro | Sí |
| `causation_id` | string? | `event_id` o comando que lo causó (p. ej. el pago que originó el movimiento) | Si aplica |
| `result` | enum | `OK` / `REJECTED` / `BLOCKED` | Sí |
| `source` | string | `api/cash-register`, `api/sales`, `api/devoluciones` | Sí |
| `payload` | json | Según §25.2; **sin** datos personales ni credenciales | Sí |

### 25.4 Consistencia entre operación y evento

- **Eventos de dominio:**
  - se escriben en el outbox **dentro de la misma transacción** que el cambio (BR-CASH-040);
  - si la transacción hace rollback, el evento no existe;
  - un worker los publica en orden de `recorded_at` por `process_instance_id`.
- **Intentos rechazados** (`CashOperationRejected`): la transacción del comando se revierte, así que se registran **fuera** de ella, con garantía de mejor esfuerzo. PI los trata como evidencia de fricción, no como hechos contables.
- **Consumidores:** deduplican por `event_id` y toleran duplicados y desorden (INV-EVT-002).

## 26. Arquitectura frontend

| Aspecto | AS-IS | TO-BE |
|---|---|---|
| Framework | React Router (modo framework, ex Remix), render en servidor | Igual |
| Ruta | `_business.panel.caja.tsx` → `/panel/caja`: una página con loader (3 GET) y una `action` con 4 intents (`open`, `movement`, `count`, `close`) | `/panel/caja` (V01–V07), `/panel/caja/historial` (V08), `/panel/caja/sesiones/:id` (V09), `/panel/caja/arqueo/:id/confirmar` (V11), `/panel/caja/configuracion` (V12) |
| Navegación | Sección «Caja» del menú del panel con una pestaña (`AppShell.tsx`, roles `SELLING`) | Pestañas «Caja», «Historial» y «Configuración» (esta última solo con permiso) |
| Datos | `apiRequest` del servidor con el token; `settle` convierte errores en `null` | Igual; el resumen numérico viene del servidor (API-CASH-10) |
| Formularios | `<Form method="post">` con `intent`; mensajes en `useActionData` | Igual; modales y drawers con foco atrapado |
| Componentes | `PageHeader`, `KpiCards`, `StatusPill`, tabla `ws-table`, chips `ws-chip` (Design System 2.0) | Igual + `Modal`, `Drawer`, `ConfirmDialog`, `MoneyInput`, `EmptyState` del DS |
| Estados | Sin pantalla de carga (render en servidor); botones deshabilitados mientras `navigation.state === 'submitting'` | Igual + esqueletos en navegación cliente |
| Pruebas | `tests/cash-route.test.ts` (7 casos), `tests/cash-shift.test.ts` (2) | + casos por vista (§34) |
| Eventos de proceso | Ninguno | Solo los de §28.6, con `correlation_id` de la petición |

**Defecto a corregir:**
- `shiftTotals` trata como salida solo Egreso, Gasto y Retiro. Así **suma las devoluciones en efectivo como ingreso**, mientras el servidor las resta.
- Las tarjetas «Ingresos» y «Efectivo esperado» pueden mostrar números distintos de los que usa el arqueo (R-01).
- TO-BE: la pantalla muestra el `resumen` del servidor y deja de calcular (BR-CASH-030).

### 26.1 Mapa de navegación

```mermaid
flowchart TD
    MENU[Menú del panel: Caja] --> V01[CASH-V01 Caja: estado y resumen]
    V01 -->|caja cerrada| V02[CASH-V02 Abrir caja]
    V01 -->|caja abierta| V03[CASH-V03 Movimientos del turno]
    V03 --> V04[CASH-V04 Registrar movimiento — drawer]
    V03 --> V10[CASH-V10 Detalle de movimiento — drawer]
    V01 -->|caja abierta| V05[CASH-V05 Arqueo — modal]
    V05 -->|requiere autorización| V06[CASH-V06 Autorizar diferencia — modal]
    V05 -->|cambio de turno| V11[CASH-V11 Confirmación del entrante]
    V01 -->|arqueo válido| V07[CASH-V07 Cerrar caja — confirmación]
    MENU --> V08[CASH-V08 Historial de sesiones]
    V08 --> V09[CASH-V09 Detalle de sesión]
    V09 --> V10
    MENU --> V12[CASH-V12 Configuración]
    V09 -.->|enlace| AUD[Auditoría del negocio — fuera de Cash]
```

### 26.2 Flujo entre vistas según el estado de la caja

```mermaid
stateDiagram-v2
    [*] --> Cerrada
    Cerrada --> Abierta : V02 abrir
    Abierta --> Abierta : V04 movimiento / V10 reversión
    Abierta --> Contada : V05 arqueo dentro del umbral
    Abierta --> EsperaAutorizacion : V05 arqueo sobre el umbral
    EsperaAutorizacion --> Contada : V06 autorizar
    EsperaAutorizacion --> Abierta : V06 rechazar
    Contada --> Cerrada : V07 cerrar
    note right of EsperaAutorizacion : V01 muestra la alerta y el botón Autorizar
```

### 26.3 User journey: apertura y cierre

```mermaid
journey
    title Un turno en la caja
    section Apertura
      Entrar a Caja: 4: Cajero
      Contar el fondo y abrir: 3: Cajero
    section Operación
      Cobrar ventas en efectivo: 4: Cajero
      Anotar un gasto: 3: Cajero
      Retirar efectivo: 2: Encargado
    section Arqueo
      Contar el cajón: 2: Cajero
      Confirmar el entrante: 3: Entrante
      Autorizar una diferencia: 2: Owner
    section Cierre
      Cerrar la caja: 4: Cajero
      Revisar el historial: 4: Owner
```

### 26.4 Wireflow de operaciones principales

```mermaid
flowchart LR
    subgraph W1[V01 Caja abierta]
      K["Tarjetas: inicial · entradas · salidas · esperado · movimientos"]
      T[Tabla de movimientos]
      B1[Botón Registrar movimiento]
      B2[Botón Hacer arqueo]
    end
    subgraph W2[V04 Drawer movimiento]
      F1[Tipo · Monto · Motivo]
      S1[Guardar]
    end
    subgraph W3[V05 Modal arqueo]
      F2[Quién recibe · Efectivo contado]
      P2[Vista previa de la diferencia]
      S2[Registrar arqueo]
    end
    subgraph W4[V06 Modal autorización]
      F3[Email y contraseña del autorizador · Motivo]
      S3[Autorizar]
      R3[Rechazar y recontar]
    end
    subgraph W5[V07 Confirmar cierre]
      F4[Resumen del turno]
      S4[Cerrar caja]
    end
    B1 --> W2 --> S1 -->|201| W1
    B2 --> W3 --> S2 -->|dentro del umbral| W5
    S2 -->|sobre el umbral| W4
    S3 -->|200| W5
    R3 -->|vuelve a abierta| W1
    S4 -->|201| W6[V01 Caja cerrada]
```

### 26.5 Estados de pantalla (patrón común)

```mermaid
stateDiagram-v2
    [*] --> Cargando
    Cargando --> Error : API falla o 403
    Cargando --> Vacio : sin datos
    Cargando --> Listo : datos
    Listo --> Enviando : acción del usuario
    Enviando --> Exito : 2xx
    Enviando --> ErrorAccion : 4xx / 5xx
    Exito --> Listo : recarga del loader
    ErrorAccion --> Listo : mensaje visible, datos intactos
    Error --> Cargando : Reintentar
```

## 27. Especificación de vistas y navegación

### 27.0 Catálogo

| ID | Vista | Necesidad | Estado | Proceso | Caso de uso |
|---|---|---|---|---|---|
| CASH-V01 | Caja: estado y resumen | Necesaria | `EXISTENTE` (parcial) | P09 | UC-CASH-04 |
| CASH-V02 | Abrir caja | Necesaria | `EXISTENTE` | P01 | UC-CASH-01 |
| CASH-V03 | Movimientos del turno | Necesaria | `EXISTENTE` | P09 | UC-CASH-04 |
| CASH-V04 | Registrar movimiento | Necesaria | `EXISTENTE` (como tarjeta) | P02 | UC-CASH-02/03 |
| CASH-V05 | Arqueo y cambio de turno | Necesaria | `EXISTENTE` (como tarjeta) | P05 | UC-CASH-05 |
| CASH-V06 | Autorizar o rechazar diferencia | Necesaria | `PROPUESTO` (falta, R-09) | P06 | UC-CASH-06/07 |
| CASH-V07 | Cerrar caja | Necesaria | `EXISTENTE` | P07 | UC-CASH-08 |
| CASH-V08 | Historial de sesiones | Necesaria | `PROPUESTO` | P09 | UC-CASH-09 |
| CASH-V09 | Detalle de sesión | Necesaria | `PROPUESTO` | P09 | UC-CASH-09 |
| CASH-V10 | Detalle de movimiento y reversión | Detalle: necesaria. Reversión: depende de D-CASH-08 | `PROPUESTO` / `PENDIENTE` | P09, P08 | UC-CASH-10/11 |
| CASH-V11 | Confirmación del entrante | Depende de D-CASH-05 | `PENDIENTE` | P05 | UC-CASH-12 |
| CASH-V12 | Configuración de caja | Depende de D-CASH-02 | `PENDIENTE` | P10 | UC-CASH-13 |

**No se especifican**, por no corresponder al alcance aprobado:

| Grupo pedido | Motivo |
|---|---|
| Listado de cajas y puntos de operación | Hoy hay una caja por negocio; depende de D-CASH-01. Id reservado CASH-V13 |
| Transferencias entre cajas | Depende de D-CASH-01. Id reservado CASH-V14 |
| Conciliación de saldos | El arqueo es la conciliación del efectivo (V05/V06). La conciliación con el banco depende de D-CASH-18 |
| Gestión de diferencias como bandeja aparte | Hoy hay a lo sumo una diferencia pendiente por caja; se gestiona en V01/V06. Una bandeja solo hace falta con varias cajas |
| Reportes y métricas | Pertenecen a Reporting y a PI. V01 muestra solo indicadores operativos del turno; V08 tiene totales del período |
| Auditoría | Es transversal (`/panel/auditoria`). V09 enlaza a ella |

### 27.1 CASH-V01 — Caja: estado y resumen

| Atributo | Especificación |
|---|---|
| Objetivo | Saber en un vistazo si la caja está abierta, cuánto debería haber y qué falta hacer |
| Proceso / actor / permiso | P09 / cualquier rol con `CASH_VIEW` (OWNER, ADMIN, VENDEDOR, CAJERO, ENCARGADO) |
| Entrada | Menú «Caja» → `/panel/caja`. Desde Ventas, cuando un cobro en efectivo devuelve `CAJA_CERRADA`: enlace «Abrir caja» (`PROPUESTO`) |
| Layout | Encabezado: nombre de la caja, título «Caja», texto de guía según estado y chip de estado. Debajo, según estado: tarjetas KPI + V03 a la izquierda y panel de acciones a la derecha (≥ 1024 px); una columna en móvil |
| Componentes | `PageHeader`, `KpiCards`, chip de estado, `Alert` de pendiente, botones de acción |
| Datos | Nombre; estado; desde cuándo y con cuánto se abrió; KPIs: monto inicial, entradas, salidas, efectivo esperado, cantidad de movimientos; si hay arqueo: esperado, contado, diferencia y si requiere autorización |
| Acciones por estado | **Cerrada:** Abrir caja (V02). **Abierta:** Registrar movimiento (V04), Hacer arqueo (V05). **Contada:** Cerrar caja (V07), Hacer otro arqueo. **Espera autorización:** Autorizar o rechazar (V06); cerrar deshabilitado con explicación |
| Validaciones | No aplica (solo lectura) |
| Carga / vacío / error / éxito | Carga: render en servidor; esqueleto si la navegación es cliente. Error de API o 403: «No pudimos cargar la caja. Puede que tu rol no tenga acceso.» (`EXISTENTE`). Caja no configurada (404): «Tu negocio todavía no tiene caja. Contactá a soporte.» (`PROPUESTO`). Éxito de una acción: aviso verde `role=status` |
| Habilitado / deshabilitado | Cada botón solo si el usuario tiene el permiso (oculto si no). Botones deshabilitados mientras se envía |
| Mensajes | Textos de guía por estado: `EXISTENTE` (`cashLead`); nuevo para espera de autorización: «La diferencia supera el límite de $X. Pedile a un responsable que la autorice o rechazala para volver a contar.» |
| Navegación | V02, V04, V05, V06, V07, V08 (pestaña Historial) |
| Endpoints | API-CASH-01 (+10), API-CASH-04, API-CASH-05 |
| Eventos de negocio | Ninguno (lectura) |
| Eventos PI | Ninguno obligatorio; opcional `ui.cash.viewed` (no forma parte del log de proceso) |
| Responsive / accesibilidad | KPIs en grilla 2×N en móvil; chip con texto, no solo color; `aria-live="polite"` en mensajes; contraste AA del DS |
| Criterios de aceptación | FE-V01-1: el esperado mostrado es igual al `resumen.esperado` del servidor, incluso con devoluciones en efectivo. FE-V01-2: en espera de autorización el botón Cerrar está deshabilitado y explica por qué. FE-V01-3: un VENDEDOR no ve acciones de retiro ni de autorización. FE-V01-4: con 403 se muestra el mensaje de acceso y ninguna acción |

### 27.2 CASH-V02 — Abrir caja

| Atributo | Especificación |
|---|---|
| Objetivo | Iniciar la sesión con el efectivo real del cajón |
| Proceso / actor / permiso | P01 / Cajero / `CASH_OPEN` |
| Entrada | Botón «Abrir caja» de V01 en estado cerrada (hoy la tarjeta está siempre visible en ese estado) |
| Layout | Tarjeta (AS-IS) o modal (TO-BE) con un campo y un botón |
| Campos | Monto inicial (decimal con coma; sugerencia = fondo fijo) |
| Validaciones | VAL-CASH-01; mensaje local «Ingresá un monto inicial mayor a cero.» sin llamar a la API (`EXISTENTE`, probado) |
| Confirmación | Si el monto difiere del fondo fijo más de 10 %: «Vas a abrir con $X, distinto del fondo fijo de $Y. ¿Seguro?» (`PROPUESTO`) |
| Estados | Enviando: botón deshabilitado. Éxito: «Caja abierta.» y V01 abierta. 409: «Ya hay una apertura…» y recarga |
| Endpoint | API-CASH-02 con `Idempotency-Key` (`PROPUESTO`) |
| Evento negocio / PI | `CashSessionOpened` / CASH-A01 |
| Accesibilidad | Etiqueta visible, `inputMode="decimal"`, foco inicial en el campo |
| Criterios | FE-V02-1: «10.000,50» se envía como 10000.5 (`EXISTENTE`, probado). FE-V02-2: un doble clic no abre dos sesiones (servidor 409 + idempotencia). FE-V02-3: sin `CASH_OPEN` el botón no aparece |

**Flujo paso a paso — abrir:**

| # | Acción del usuario | Validación frontend | Solicitud | Regla | Persistencia | Respuesta | UI | Evento de proceso |
|---|---|---|---|---|---|---|---|---|
| 1 | Escribe 10.000 y pulsa Abrir | VAL-CASH-01 | `POST /caja/apertura {montoInicial:10000}` | BR-CASH-003/004, permiso | `BEGIN`; bloqueo de Caja; `INSERT AperturaCaja`; `Caja.estado=ABIERTA`; `AuditLog CAJA_ABIERTA`; outbox; `COMMIT` | 201 apertura | Mensaje «Caja abierta.»; recarga V01 abierta | `CashSessionOpened` (A01, OK) |
| 1' | Otra persona ya abrió | — | Igual | BR-CASH-003 | Rollback | 409 | Mensaje del servidor y recarga | `CashOperationRejected` (A15, REJECTED, `CASH_SESSION_ALREADY_OPEN`) |

### 27.3 CASH-V03 — Movimientos del turno

| Atributo | Especificación |
|---|---|
| Objetivo | Ver todo lo que entró y salió en la sesión abierta |
| Actor / permiso | `CASH_VIEW` |
| Layout | Tarjeta con título, chip «Neto $X» y tabla: Hora, Tipo, Descripción, Monto (con + o −) |
| Datos | Por movimiento: hora, tipo (chip verde o rojo según **sentido** del servidor), descripción, monto, usuario (`PROPUESTO`), enlace a origen (venta o devolución, `PROPUESTO`) |
| Acciones | Clic en fila → V10 (drawer). Filtro por tipo (`PROPUESTO`) |
| Vacío | «Sin movimientos todavía. Las ventas en efectivo y los movimientos manuales aparecen acá.» (`EXISTENTE`) |
| Error | Si falla solo la lista: tabla vacía con aviso «No pudimos cargar los movimientos» y Reintentar (`PROPUESTO`; hoy `settle` lo oculta como vacío) |
| Paginación | Hasta 200 filas; más allá, «Ver todos» lleva a V09 (`PROPUESTO`) |
| Endpoint | API-CASH-04 |
| Accesibilidad | `<table>` con `<th>`; montos alineados a la derecha con signo textual, no solo color |
| Criterios | FE-V03-1: una devolución en efectivo se muestra como salida (−). FE-V03-2: la suma de la tabla coincide con `resumen.entradas − resumen.salidas` |

### 27.4 CASH-V04 — Registrar movimiento

| Atributo | Especificación |
|---|---|
| Objetivo | Anotar un ingreso, egreso, gasto o retiro manual |
| Actor / permiso | `CASH_EXPENSE`; Retiro solo con `CASH_WITHDRAW` (la opción se oculta sin permiso) |
| Entrada | Botón «Registrar movimiento» (drawer lateral TO-BE; tarjeta fija AS-IS) |
| Campos | Tipo (select: Ingreso de efectivo, Egreso, Gasto, Retiro; default Gasto), Monto, Motivo (obligatorio salvo Ingreso, ≤ 200) |
| Validaciones | VAL-CASH-02/03/04/05 |
| Confirmación | Retiro mayor a la mitad del esperado: «Vas a retirar $X de $Y esperados. ¿Confirmás?» (`PROPUESTO`) |
| Estados | Éxito: «Movimiento registrado.», formulario vacío (`key` cambia, `EXISTENTE`), fila nueva arriba. Error 400 caja no abierta: mensaje y recarga del estado. 403: «No tenés permiso para este tipo de movimiento.» |
| Endpoint | API-CASH-03 + `Idempotency-Key` |
| Evento negocio / PI | `CashMovementRecorded` / A02 (Ingreso), A03 (Egreso/Gasto), A04 (Retiro) |
| Accesibilidad | Drawer con `role="dialog"`, `aria-modal`, foco atrapado, Esc cierra, foco vuelve al botón |
| Criterios | FE-V04-1: descripción vacía no se envía (`EXISTENTE`, probado). FE-V04-2: un VENDEDOR no ve «Retiro». FE-V04-3: con la caja en arqueo el botón no aparece |

**Flujo paso a paso — gasto:**

| # | Acción | Validación FE | Solicitud | Regla | Persistencia | Respuesta | UI | Evento |
|---|---|---|---|---|---|---|---|---|
| 1 | Elige Gasto, $500, «Artículos de limpieza» | Monto > 0, motivo | `POST /caja/movimientos` | BR-CASH-005/006/007/008 | Bloqueo; `INSERT MovimientoCaja`; `AuditLog CAJA_MOVIMIENTO`; outbox | 201 | Fila nueva, KPIs recalculados por el servidor | `CashMovementRecorded` (A03) |
| 1' | La caja pasó a arqueo en otra pestaña | — | Igual | BR-CASH-019 | Rollback | 400 | Mensaje y V01 en «contada» | `CashOperationRejected` (A15) |

### 27.5 CASH-V05 — Arqueo y cambio de turno

| Atributo | Especificación |
|---|---|
| Objetivo | Contar el efectivo y dejar constancia de quién entrega y quién recibe |
| Actor / permiso | Saliente con `CASH_CLOSE`; entrante elegido de la lista |
| Entrada | Botón «Hacer arqueo» en V01 abierta o contada |
| Campos | Recibe el turno (select con API-CASH-05, sin el saliente), Efectivo contado, Desglose por billetes (`PENDIENTE` D-CASH-11) |
| Datos | Esperado del servidor **antes** de contar: `PENDIENTE` D-CASH-17 (mostrarlo puede sesgar el conteo; el AS-IS no lo muestra en el formulario, sí en las tarjetas) |
| Validaciones | VAL-CASH-06/07; «Elige quién recibe el turno e ingresa el efectivo contado.» (`EXISTENTE`) |
| Sin candidatos | «El arqueo pasa la caja a otra persona del equipo… Invita a alguien de tu equipo para poder hacerlo.» (`EXISTENTE`); con enlace a Equipo (`PROPUESTO`) |
| Resultado | Mensaje con esperado, contado y diferencia (`EXISTENTE`). Si supera el umbral: abre V06 (`PROPUESTO`); hoy solo muestra el texto |
| Bloqueo | Con un arqueo pendiente de autorización, el botón muestra «Hay una diferencia esperando autorización» y no envía (BR-CASH-021) |
| Endpoint | API-CASH-06 + `Idempotency-Key` |
| Evento negocio / PI | `CashCountRecorded` (A08) y, si supera, `CashDiscrepancyDetected` (A09). Opcional `CashCountStarted` (A08a) al abrir el modal |
| Accesibilidad | Modal con foco; resultado anunciado con `aria-live` |
| Criterios | FE-V05-1: el saliente no figura en la lista (`EXISTENTE`). FE-V05-2: una diferencia sobre el umbral abre V06. FE-V05-3: con autorización pendiente no se puede enviar otro arqueo |

**Flujo paso a paso — arqueo sobre el umbral:**

| # | Acción | Validación FE | Solicitud | Regla | Persistencia | Respuesta | UI | Evento |
|---|---|---|---|---|---|---|---|---|
| 1 | Elige a Ana, carga $48.250 | Contado ≥ 0, entrante | `POST /caja/arqueo` | BR-CASH-015/016/017/020/021 | Bloqueo; lee movimientos; `INSERT ArqueoCaja`; `EN_ARQUEO`; `AuditLog CAJA_ARQUEO`; outbox ×2 | 201 `{requiereAutorizacion:true}` | Muestra diferencia −$5.749,50 y abre V06 | `CashCountRecorded` (A08) + `CashDiscrepancyDetected` (A09) |

### 27.6 CASH-V06 — Autorizar o rechazar diferencia

| Atributo | Especificación |
|---|---|
| Objetivo | Que un responsable dé el visto bueno a una diferencia grande, o pida volver a contar |
| Actor / permiso | Autorizador: tercero con `CASH_ADJUST` (hoy `caja.gastos`), distinto del saliente y del entrante |
| Entrada | Automática tras V05 sobre el umbral; o botón «Autorizar diferencia» en V01 en espera |
| Layout | Modal: resumen (esperado, contado, diferencia, umbral, quién contó, quién recibe), credenciales y motivo |
| Campos | Email del autorizador, Contraseña (nunca se guarda en el navegador; `autocomplete="off"`), Motivo (obligatorio, ≤ 500) |
| Variante PENDIENTE | Si D-CASH-03 elige que el autorizador use **su propia sesión** en lugar de credenciales en el equipo del cajero: el modal se reemplaza por una tarea en V01 del autorizador |
| Acciones | Autorizar (API-CASH-07); Rechazar y volver a contar (API-CASH-08, `PROPUESTO`) |
| Validaciones | VAL-CASH-08/09 |
| Estados | Éxito autorizar: «Diferencia autorizada. Ya podés cerrar la caja.» → V07. Éxito rechazar: «Volvé a contar la caja.» → V01 abierta. 401/403: «Esas credenciales no pueden autorizar esta diferencia.» sin revelar cuál falló. 400 ya autorizada: recarga |
| Seguridad | Limitar intentos: 5 por arqueo y 15 minutos (`PROPUESTO`); la contraseña viaja solo por HTTPS y no se loguea |
| Endpoint | API-CASH-07, API-CASH-08 |
| Evento negocio / PI | `CashDiscrepancyAuthorized` (A10) o `CashDiscrepancyRejected` (A11); credenciales inválidas → `CashOperationRejected` (A15) |
| Criterios | FE-V06-1: el saliente no puede autorizar su propia diferencia (servidor). FE-V06-2: la contraseña no queda en el HTML de respuesta ni en `useActionData`. FE-V06-3: tras autorizar, el cierre se habilita sin recargar a mano |

**Flujo paso a paso — autorizar:**

| # | Acción | Validación FE | Solicitud | Regla | Persistencia | Respuesta | UI | Evento |
|---|---|---|---|---|---|---|---|---|
| 1 | El Owner carga email, contraseña y «Faltante por cambio mal dado» | Email, contraseña, motivo | `PATCH /caja/arqueo/:id/autorizar` | BR-CASH-022/023 | TO-BE: una transacción con `Autorizacion` + vínculo + `AuditLog CAJA_ARQUEO_AUTORIZADO` + outbox | 200 | Habilita V07 | `CashDiscrepancyAuthorized` (A10) |

### 27.7 CASH-V07 — Cerrar caja

| Atributo | Especificación |
|---|---|
| Objetivo | Terminar la sesión con el último arqueo válido |
| Actor / permiso | `CASH_CLOSE` (+ `caja.gastos` hoy) |
| Entrada | Botón «Cerrar caja» en V01 contada. AS-IS: también visible en V01 abierta (dentro de la tarjeta de arqueo), donde el servidor responde 400 (R-08). TO-BE: solo en contada |
| Layout | Diálogo de confirmación con resumen: apertura, movimientos, esperado, contado, diferencia, autorizador |
| Confirmación | «Vas a cerrar la caja con $X. Después no se puede modificar.» |
| Estados | Éxito: «Caja cerrada.» → V01 cerrada con enlace «Ver este turno» (V09). 400: mensaje del servidor (`EXISTENTE`, probado) |
| Endpoint | API-CASH-09 + `Idempotency-Key` |
| Evento negocio / PI | `CashSessionClosed` (A13) |
| Criterios | FE-V07-1: el botón no aparece con la caja abierta sin arqueo. FE-V07-2: con diferencia sin autorizar está deshabilitado y explica por qué. FE-V07-3: tras cerrar, «Ver este turno» abre el detalle de la sesión cerrada |

**Flujo paso a paso — cerrar:**

| # | Acción | Validación FE | Solicitud | Regla | Persistencia | Respuesta | UI | Evento |
|---|---|---|---|---|---|---|---|---|
| 1 | Confirma el cierre | Estado contado | `POST /caja/cierre` | BR-CASH-025/026/027 | Bloqueo; `INSERT CierreCaja`; `fechaCierre`; `CERRADA`; `AuditLog CAJA_CERRADA`; outbox | 201 | V01 cerrada | `CashSessionClosed` (A13) |

### 27.8 CASH-V08 — Historial de sesiones

| Atributo | Especificación |
|---|---|
| Objetivo | Revisar turnos anteriores y detectar diferencias |
| Actor / permiso | `CASH_VIEW`. Pendiente: si un VENDEDOR ve solo sus sesiones o todas (D-CASH-15) |
| Entrada | Pestaña «Historial» de Caja → `/panel/caja/historial` |
| Layout | Filtros arriba (desde, hasta, «solo con diferencia», persona); tabla; totales del período al pie |
| Columnas | Abierta (fecha y hora), Cerrada, Duración, Abrió, Monto inicial, Esperado, Contado, Diferencia (con color y signo), Autorizada (sí/no), Movimientos |
| Acciones | Clic en fila → V09; paginación por cursor; exportar CSV (`PENDIENTE`, puede ser de Reporting) |
| Vacío | «Todavía no hay turnos cerrados.» |
| Error | «No pudimos cargar el historial.» + Reintentar |
| Endpoint | API-CASH-11 |
| Eventos | Ninguno |
| Responsive | En móvil, tarjetas en lugar de tabla: fecha, diferencia y estado |
| Criterios | FE-V08-1: un negocio no ve sesiones de otro (servidor). FE-V08-2: el filtro «solo con diferencia» muestra sesiones con diferencia distinta de 0 |

### 27.9 CASH-V09 — Detalle de sesión

| Atributo | Especificación |
|---|---|
| Objetivo | Reconstruir un turno completo |
| Actor / permiso | `CASH_VIEW` |
| Entrada | V08, o «Ver este turno» tras cerrar |
| Layout | Encabezado con estado y fechas; tarjetas (inicial, entradas por tipo, salidas por tipo, esperado, contado, diferencia); línea de tiempo (apertura, movimientos, arqueos, autorización, cierre); tabla de movimientos |
| Acciones | Clic en movimiento → V10; «Ver en auditoría» → `/panel/auditoria` filtrado por la sesión (`PENDIENTE`: verificar el filtro disponible) |
| Inmutabilidad | Sin acciones de edición (BR-CASH-028) |
| Endpoint | API-CASH-14 |
| Indicadores PI | Opcional: «Duración del turno», «Tiempo entre arqueo y cierre», calculados por PI (§28.6) |
| Criterios | FE-V09-1: la suma de movimientos por tipo reproduce el esperado del último arqueo. FE-V09-2: se ven todos los arqueos, no solo el último |

### 27.10 CASH-V10 — Detalle de movimiento y reversión

| Atributo | Especificación |
|---|---|
| Objetivo | Ver el origen de un movimiento y corregir un error manual |
| Actor / permiso | Ver: `CASH_VIEW`. Revertir: `CASH_ADJUST` (`PENDIENTE` D-CASH-08) |
| Entrada | Clic en fila de V03 o V09 (drawer, `?movimiento=id`) |
| Datos | Tipo, sentido, monto, motivo, quién y cuándo, origen (manual, venta N° X con enlace, devolución N° Y con enlace), revertido por o revierte a |
| Acciones | «Revertir» solo si: manual, sesión abierta, no revertido. Abre confirmación con motivo obligatorio |
| Validaciones | VAL-CASH-09 |
| Estados | Éxito: fila original marcada «revertido» y fila nueva opuesta. 409: «Este movimiento no se puede revertir.» |
| Endpoint | API-CASH-15, API-CASH-12 |
| Evento negocio / PI | `CashMovementReversed` (A14) |
| Criterios | FE-V10-1: un cobro de venta no ofrece «Revertir» y explica que se anula desde la venta. FE-V10-2: tras revertir, el esperado vuelve al valor anterior |

### 27.11 CASH-V11 — Confirmación del entrante

| Atributo | Especificación |
|---|---|
| Objetivo | Que quien recibe el turno confirme el monto con su propia identidad |
| Estado | `PENDIENTE` D-CASH-05. Alternativas: (a) el entrante inicia sesión en su dispositivo y ve una tarea; (b) ingresa su PIN o contraseña en el mismo equipo, como V06 |
| Actor / permiso | Usuario entrante del arqueo, con `CASH_OPEN` |
| Entrada | Aviso en V01 del entrante «Tenés un turno para recibir» → `/panel/caja/arqueo/:id/confirmar` |
| Datos | Quién entrega, contado, esperado, diferencia |
| Acciones | Acepto el monto; No coincide (motivo) → la sesión vuelve a OPEN para recontar |
| Endpoint | API-CASH-13 |
| Evento negocio / PI | `CashHandoverConfirmed` (A12) |
| Criterios | FE-V11-1: solo el entrante designado ve y confirma la tarea. FE-V11-2: mientras no confirma, el cierre queda bloqueado (si D-CASH-05 lo decide) |

### 27.12 CASH-V12 — Configuración de caja

| Atributo | Especificación |
|---|---|
| Objetivo | Ajustar fondo fijo y umbral de diferencia del negocio |
| Estado | `PENDIENTE` D-CASH-02 |
| Actor / permiso | Owner (y Admin según D-CASH-02) |
| Campos | Fondo fijo (≥ 0), Umbral de diferencia (≥ 0; vacío = valor por defecto $5.000), Comparación (mayor o mayor o igual; D-CASH-02) |
| Acciones | Guardar con confirmación «Los arqueos siguientes usarán el nuevo umbral» |
| Endpoint | API-CASH-16 |
| Evento | `CashSettingsChanged` (no es actividad del proceso PR-03) |
| Criterios | FE-V12-1: un arqueo ya hecho conserva el umbral con que se calculó (`threshold_applied`) |

### 27.13 Secuencia frontend/backend: arqueo con autorización

```mermaid
sequenceDiagram
    actor C as Cajero
    actor O as Owner
    participant UI as Panel /panel/caja
    participant A as Action (servidor web)
    participant API as API /caja
    participant DB as PostgreSQL
    participant OB as Outbox
    C->>UI: Hacer arqueo (Ana, $48.250)
    UI->>A: intent=count
    A->>API: POST /caja/arqueo (Idempotency-Key)
    API->>DB: BEGIN, FOR UPDATE Caja, leer movimientos
    API->>DB: INSERT ArqueoCaja, Caja EN_ARQUEO, AuditLog
    API->>OB: CashCountRecorded + CashDiscrepancyDetected
    API->>DB: COMMIT
    API-->>A: 201 requiereAutorizacion=true
    A-->>UI: diferencia y abrir V06
    O->>UI: email, contraseña, motivo
    UI->>A: intent=authorize
    A->>API: PATCH /caja/arqueo/:id/autorizar
    API->>DB: BEGIN, validar autorizador (tercero, permiso)
    API->>DB: INSERT Autorizacion, vincular, AuditLog
    API->>OB: CashDiscrepancyAuthorized
    API->>DB: COMMIT
    API-->>A: 200
    A-->>UI: Cierre habilitado
```

### 27.14 Secuencia frontend/backend: cierre

```mermaid
sequenceDiagram
    actor C as Cajero
    participant UI as Panel
    participant API as API /caja
    participant DB as PostgreSQL
    C->>UI: Cerrar caja (confirmado)
    UI->>API: POST /caja/cierre
    API->>DB: BEGIN, FOR UPDATE Caja, apertura vigente
    API->>DB: último arqueo, ¿autorizado si supera?
    alt válido
      API->>DB: INSERT CierreCaja, fechaCierre, CERRADA, AuditLog, outbox, COMMIT
      API-->>UI: 201
      UI-->>C: Caja cerrada · Ver este turno
    else sin arqueo o sin autorización
      API->>DB: ROLLBACK
      API-->>UI: 400 con motivo
      UI-->>C: Mensaje, datos intactos
    end
```

## 28. Integración con Process Intelligence & Data Mining

### 28.1 Principios y límites

- **Cash produce datos; PI los analiza** (ADR-013, ADR-014, SPEC-PI-001 §4).
  - Cash es dueño de sus eventos y estados.
  - PI es dueño de los modelos, métricas, hallazgos y recomendaciones.
  - Cash no guarda ni calcula modelos analíticos.
- **Primero datos confiables, después analítica avanzada** (ADR-013): la etapa 0 reconstruye el proceso con lo que ya existe, sin tablas nuevas.
- **Separación operativo/analítico:** PI lee una copia (eventos ingeridos) y nunca consulta en caliente las tablas de caja para modelar. La excepción son los controles C4 de solo lectura con RLS, que ya existen (`order-integrity.service.ts`).
- **Ninguna acción automática:** PI recomienda; una persona con permiso decide (SPEC-PI-001 §5.1, ADR-014).

```mermaid
flowchart LR
    subgraph CASH[Cash Management — operativo]
      CMD[Comando] --> TX[(Transacción: datos + AuditLog + outbox)]
      REJ[Comando rechazado] --> RLOG[(Registro de intentos, mejor esfuerzo)]
    end
    TX --> W[Worker de outbox]
    W --> ING[PI: ingesta y validación de esquema]
    RLOG --> ING
    AUD[(AuditLog CAJA_* y MovimientoCaja)] -.->|"etapa 0: reconstrucción"| ING
    ING --> CASE[PI: case log por sesión]
    CASE --> PM[Process mining: descubrimiento, variantes, conformidad, rendimiento]
    CASE --> DM[Data mining: anomalías, patrones, riesgo]
    PM --> FIND[Hallazgos y recomendaciones]
    DM --> FIND
    FIND --> UIPI[Módulo PI: tableros]
    FIND -.->|"indicadores de solo lectura"| UICASH[Vistas de Cash V01 y V09]
```

### 28.2 Modelo de caso y actividades

**Caso** = una sesión de caja (`process_instance_id = AperturaCaja.id`). **Proceso** = `PR-03`.

| Id actividad | Actividad | Evento | Fuente etapa 0 (sin cambios) | Fuente etapa 1 (outbox) |
|---|---|---|---|---|
| CASH-A01 | Abrir caja | `CashSessionOpened` | `AuditLog` `CAJA_ABIERTA` | Outbox |
| CASH-A02 | Ingreso manual | `CashMovementRecorded(Ingreso)` | `MovimientoCaja` tipo Ingreso | Outbox |
| CASH-A03 | Egreso o gasto | `CashMovementRecorded(Egreso, Gasto)` | `MovimientoCaja` | Outbox |
| CASH-A04 | Retiro | `CashMovementRecorded(Retiro)` | `MovimientoCaja` | Outbox |
| CASH-A05 | Cobro de venta en efectivo | `CashMovementRecorded(Venta)` | `MovimientoCaja` tipo Venta (+ `referenciaId` → Pago) | Outbox |
| CASH-A06 | Devolución en efectivo | `CashMovementRecorded(Devolucion)` | `MovimientoCaja` tipo Devolucion | Outbox |
| CASH-A07 | Cobro de cuenta corriente | `CashMovementRecorded(DeudaCobro)` | — (no se genera) | `PENDIENTE` |
| CASH-A08 | Arqueo | `CashCountRecorded` | `ArqueoCaja` / `CAJA_ARQUEO` | Outbox |
| CASH-A08a | Inicio de conteo | `CashCountStarted` | — | `PENDIENTE` (frontend) |
| CASH-A09 | Diferencia detectada | `CashDiscrepancyDetected` | `CAJA_ARQUEO` con `requiereAutorizacion: true` | Outbox |
| CASH-A10 | Diferencia autorizada | `CashDiscrepancyAuthorized` | `CAJA_ARQUEO_AUTORIZADO` | Outbox |
| CASH-A11 | Diferencia rechazada | `CashDiscrepancyRejected` | — | Outbox (`PROPUESTO`) |
| CASH-A12 | Turno recibido | `CashHandoverConfirmed` | — | `PENDIENTE` |
| CASH-A13 | Cerrar caja | `CashSessionClosed` | `CierreCaja` / `CAJA_CERRADA` | Outbox |
| CASH-A14 | Movimiento revertido | `CashMovementReversed` | — | `PENDIENTE` |
| CASH-A15 | Intento rechazado | `CashOperationRejected` | — (no queda rastro hoy) | Registro de intentos |

**Etapa 0 (`PROPUESTO`, sin migración):**
- un `CashEventLog`, construido como `order-event-log.ts`, reconstruye los casos desde `AuditLog` (`CAJA_*`) y `MovimientoCaja`;
- sirve para medir hoy duración, frecuencia de diferencias y variantes, y para validar el diseño de la etapa 1;
- límites: los movimientos automáticos no tienen entrada `CAJA_MOVIMIENTO` (se leen de la tabla), y los intentos rechazados no existen.

### 28.3 Casos de análisis

| ID | Pregunta | Métrica / fórmula | Fuente | Dueño |
|---|---|---|---|---|
| PI-CASH-01 | ¿Cuánto dura un turno? | `closed_at − opened_at` por sesión; mediana, p90 | A01, A13 | PI |
| PI-CASH-02 | ¿Cuánto tardan apertura y cierre? | Apertura: primer A01 desde la primera actividad del día del negocio (`PENDIENTE` D-CASH-21). Cierre: A08 → A13 | A01, A08, A13 | PI |
| PI-CASH-03 | ¿Cuántos movimientos y de qué tipo? | Conteo y monto por tipo, sesión, hora | A02–A07 | PI |
| PI-CASH-04 | ¿Cuánto se desvía lo contado de lo esperado? | `difference`, `|difference| / expected` por sesión | A08 | PI |
| PI-CASH-05 | ¿Con qué frecuencia hay diferencias? | % de sesiones con `difference ≠ 0` y con `> umbral` | A08, A09 | PI |
| PI-CASH-06 | ¿Cuánto tarda en resolverse una diferencia? | A09 → A10/A11 | A09–A11 | PI |
| PI-CASH-07 | ¿Cuántas correcciones hay? | Reversiones por sesión; arqueos por sesión > 1 | A14, A08 | PI |
| PI-CASH-08 | ¿Varía por negocio, caja, operador u hora? | Cortes de PI-CASH-01…07 por `tenant_id`, `actor_id`, franja | Todos | PI |
| PI-CASH-09 | ¿Qué variantes del ciclo ocurren? | Secuencias distintas de actividades por caso | Todos | PI |
| PI-CASH-10 | ¿Se cumple el proceso? | % de casos conformes al BPMN TO-BE | Todos | PI |
| PI-CASH-11 | ¿Hay anomalías operativas? | Ver §28.4 | Todos | PI |
| PI-CASH-12 | ¿Cuánta fricción hay? | Intentos rechazados por código y hora (p. ej. cobros con caja cerrada) | A15 | PI |

**Indicadores operativos de Cash** (no son de PI). Se calculan en Cash porque son la verdad del turno:
- esperado;
- entradas y salidas;
- diferencia del último arqueo;
- estado de autorización.

### 28.4 Data mining

| ID | Caso de uso | Técnica candidata | Variables | Salvaguardas |
|---|---|---|---|---|
| DMN-CASH-01 | Detección de anomalías | Puntuación robusta (mediana y MAD) por negocio; Isolation Forest cuando haya volumen | Diferencia relativa, retiros, reversiones, duración | Umbral explicable; nunca bloquea operaciones; revisión humana |
| DMN-CASH-02 | Patrones recurrentes | Reglas de asociación sobre secuencias | Tipo y orden de movimientos, hora, operador | Soporte y confianza mínimos publicados |
| DMN-CASH-03 | Clustering de comportamientos | k-medoids sobre perfiles de sesión | Volumen, mezcla de tipos, duración, diferencias | Interpretar perfiles, no personas; sin datos personales |
| DMN-CASH-04 | Asociación entre variables y diferencias | Correlación y modelos interpretables | Hora, operador, volumen, retiros, cantidad de arqueos | **Asociación no es causalidad**: se presenta como hipótesis a revisar |
| DMN-CASH-05 | Riesgo de diferencia | Regresión logística o árboles poco profundos | Variables al momento del arqueo | Requiere ≥ 200 sesiones por negocio o modelo agregado; medir calibración, cobertura y sesgo por operador; no se usa para evaluar personas sin decisión del Owner (D-CASH-20) |
| DMN-CASH-06 | Tiempo de cierre | Regresión de supervivencia | Duración de A08 → A13 | Intervalos de confianza visibles |
| DMN-CASH-07 | Retrabajo | Detección de bucles en el log | Arqueos repetidos, rechazos, reversiones | Distinguir retrabajo legítimo (cambio de turno) de corrección |

**Reglas para modelos:**
- cada modelo publica el período de datos, la cobertura (porcentaje de casos con eventos completos), las métricas de validación y las limitaciones conocidas;
- si no hay evidencia suficiente, PI muestra «sin datos suficientes» en lugar de una predicción.

### 28.5 Process mining

| Técnica | Qué hace con Cash | Entrada | Salida |
|---|---|---|---|
| Descubrimiento | Reconstruye el proceso real (Inductive Miner o Heuristic Miner) desde el case log | Eventos A01–A15 | Modelo AS-IS descubierto |
| Análisis de variantes | Agrupa casos por secuencia | Case log | Top de variantes y su frecuencia |
| Rendimiento | Tiempos entre actividades | `occurred_at` | Cuellos de botella (p. ej. A09 → A10) |
| Conformidad | Replay o alineamientos contra el BPMN TO-BE (`CASH-PR03-TO-BE.bpmn`) | Case log + BPMN | Fitness por caso; desvíos |
| Actividades omitidas | Casos cerrados sin A08; diferencia sin A10 | Alineamiento | Lista de casos |
| Transiciones inesperadas | A08 → A08 con A09 pendiente (R-02); movimiento tras A08 | Alineamiento | Incidentes `DESVIO` (D3 §3) |
| Cuellos de botella | Esperas largas en autorización y cierre | Rendimiento | Hallazgos |

**Reglas de conformidad propias de Cash** (controles C4 de D3, `PROPUESTO`):

| Control | Regla | Severidad |
|---|---|---|
| CTL-03-5 | INV-7: toda referencia de movimiento existe en su dominio. Hoy solo reconoce Venta y Pago, y marcaría como violación las devoluciones (R-10) | Incidente |
| CTL-03-6 | El monto de cierre se explica: inicial + movimientos ± diferencia = final | Incidente |
| CTL-03-7 | Ninguna sesión cerrada tiene un arqueo sobre el umbral sin autorización (debería ser imposible, salvo por R-02) | Incidente |
| CTL-03-8 | Ninguna sesión queda abierta más de 24 h (`PENDIENTE` D-CASH-21) | Aviso |

### 28.6 Visualización

| Dónde | Qué se muestra | Dueño del cálculo |
|---|---|---|
| CASH-V01 | Estado, esperado, entradas, salidas, diferencia del último arqueo | Cash |
| CASH-V01 (opcional) | «Tus turnos duran en promedio X» y «Diferencias este mes: N» | PI (solo lectura, API de PI) |
| CASH-V09 | Línea de tiempo del caso; duración; tiempo hasta autorización | Cash (datos) + PI (comparación con la mediana) |
| Módulo PI (transversal) | Mapa de proceso descubierto, variantes, conformidad, anomalías, modelos | PI |
| Reporting | Totales de efectivo por período | Reporting, desde datos de Cash |

Cash **no** duplica tableros de PI: solo enlaza al módulo PI con el filtro `process_id=PR-03`.

**Eventos de proceso del frontend:** solo `CashCountStarted` (A08a, `PENDIENTE`), para medir el tiempo de conteo. Las vistas no emiten eventos de navegación al log de proceso.

### 28.7 Gobierno de datos

| Tema | Regla |
|---|---|
| Idempotencia | `event_id` único; el outbox tiene clave única por `(tenant_id, event_id)`; los consumidores guardan los `event_id` procesados |
| Orden | Por `process_instance_id`, orden de `recorded_at` y número de secuencia por sesión (`seq`) |
| Correlación | `correlation_id` de la petición; `causation_id` para encadenar (pago → movimiento) |
| Duplicados | Se descartan por `event_id`; un duplicado con contenido distinto es incidente |
| Eventos tardíos | Se aceptan hasta 7 días por `occurred_at`; después se marcan tardíos y entran en el próximo reprocesamiento |
| Retención | Eventos de dominio: 5 años, igual que `AuditLog` (OR-B4-041). Intentos rechazados: 13 meses (`PENDIENTE` D-CASH-20) |
| Calidad | Esquema JSON por `event_type` y `event_version`; se rechazan sin `tenant_id`, `process_instance_id` o `occurred_at`. Indicador de completitud: % de sesiones cerradas con A01, A08 y A13 |
| Multi-tenant | Todo evento lleva `tenant_id`; la ingesta y las consultas de PI aplican RLS; los modelos entre negocios usan datos agregados sin identificar negocios ni personas |
| Datos personales | El payload no lleva nombres, emails ni credenciales; `actor_id` es un id interno |
| Auditoría | El acceso a datos de PI queda en la auditoría de plataforma |
| Versionado | `event_version` entero; los cambios aditivos mantienen la versión; los que rompen publican v2 en paralelo hasta migrar consumidores |
| Reprocesamiento | PI puede reconstruir el case log desde el outbox o, para el pasado, desde la etapa 0 |
| Consistencia | Evento de dominio ⇔ cambio confirmado (misma transacción). Control periódico: cantidad de `CierreCaja` = cantidad de `CashSessionClosed` por negocio y día |

## 29. Seguridad y aislamiento multi-tenant

| ID | Control | Estado | Evidencia / propuesta |
|---|---|---|---|
| SEC-CASH-01 | Autenticación JWT en todas las rutas de `caja` | `EXISTENTE` | Guard global + `@Controller('caja')` |
| SEC-CASH-02 | Expediente del negocio aprobado | `EXISTENTE` | `ApprovedDossierGuard` |
| SEC-CASH-03 | Permiso canónico por ruta (§7) | `EXISTENTE` | `canonical-permissions.ts`; matriz de §7 |
| SEC-CASH-04 | Scoping por negocio en todas las consultas | `EXISTENTE` | `CompanyScopedPrismaService.forCompany`; `businessId` del principal, nunca del cliente |
| SEC-CASH-05 | RLS en las tablas de caja | `EXISTENTE` | Fase 2 (#264): RLS en 80 tablas |
| SEC-CASH-06 | Claves compuestas `(businessId, id)` | `EXISTENTE` | ADR-DAT-020; `p18-7-claves-compuestas-caja-cobros` |
| SEC-CASH-07 | Autorizar diferencias requiere `CASH_ADJUST` (ya está en el catálogo, sin uso) en lugar de `caja.gastos` | `PROPUESTO` | R-06, R-07; D-CASH-03 |
| SEC-CASH-08 | Segregación de funciones: quien cuenta no autoriza su propia diferencia | `PROPUESTO` | BR-CASH-016; D-CASH-03 |
| SEC-CASH-09 | El usuario entrante del cambio de turno se autentica (PIN o sesión propia) | `PENDIENTE` | R-03; D-CASH-05 |
| SEC-CASH-10 | `POST /autorizaciones` exige permiso según la operación | `PROPUESTO` | R-06 (defecto 3-e) |
| SEC-CASH-11 | Nunca loguear tokens ni datos personales; los eventos llevan ids | `EXISTENTE` (regla) | `.claude/rules/security.md`; §28.7 |
| SEC-CASH-12 | Los candidatos de turno solo listan usuarios con permisos de caja | `PROPUESTO` | R-15 |

**Pruebas de aislamiento obligatorias:**
- un usuario del negocio A no lee ni escribe caja, sesiones, arqueos ni autorizaciones del negocio B (404, nunca 403 con datos);
- un `arqueoId` de otro negocio en `PATCH arqueo/:id/autorizar` → 404;
- `referenciaId` de otro negocio → rechazo.

## 30. Integridad transaccional y concurrencia

| ID | Regla | Estado |
|---|---|---|
| TXN-CASH-01 | Toda escritura de caja toma `SELECT … FOR UPDATE` sobre la fila `Caja` del negocio antes de leer el estado | `EXISTENTE` (`cash-lock.ts`) |
| TXN-CASH-02 | Cobro en efectivo y movimiento `Venta` en la misma transacción; si no hay sesión abierta → 409 `CAJA_CERRADA` y no se cobra | `EXISTENTE` |
| TXN-CASH-03 | Devolución en efectivo y movimiento `Devolucion` en la misma transacción | `EXISTENTE` |
| TXN-CASH-04 | Mientras la caja está `EN_ARQUEO` no entran movimientos | `EXISTENTE` (`lockOpenRegisterForCash` → null) |
| TXN-CASH-05 | Arqueo, detección de diferencia y creación de la autorización pendiente en una sola transacción | `PROPUESTO` (corrige 3-c / R-04) |
| TXN-CASH-06 | Autorización: validar, registrar y cambiar el estado en una sola transacción | `PROPUESTO` (hoy son 2) |
| TXN-CASH-07 | Cierre: verifica el último arqueo y la autorización dentro del lock | `EXISTENTE` |
| TXN-CASH-08 | Idempotencia de movimientos manuales | `EXISTENTE` con `idempotencyKey` en el cuerpo (BR-CASH-031); `PROPUESTO` el encabezado `Idempotency-Key` (R-11) |
| TXN-CASH-09 | Evento de dominio escrito en el outbox dentro de la misma transacción | `PROPUESTO` (ADR-013) |
| TXN-CASH-10 | Un segundo arqueo con una diferencia pendiente de autorizar no reemplaza al anterior | `PROPUESTO` (corrige 3-a / R-02); D-CASH-04 |

**Casos de carrera que deben tener prueba:**
- dos aperturas simultáneas → una gana y la otra recibe 409;
- un cobro en efectivo durante el arqueo → 409 `CAJA_CERRADA`;
- cierre mientras otro usuario autoriza → serializado por el lock;
- doble clic en «Registrar gasto» con la misma clave → un solo movimiento.

## 31. Auditoría y trazabilidad

| Acción | Entrada `AuditLog` | Estado |
|---|---|---|
| Abrir caja | `CAJA_ABIERTA` | `EXISTENTE` |
| Movimiento manual | `CAJA_MOVIMIENTO` | `EXISTENTE` |
| Movimiento automático (venta, devolución) | Ninguna propia; queda el `MovimientoCaja` con `referenciaId` | `EXISTENTE`; `PROPUESTO`: evento de dominio |
| Arqueo | `CAJA_ARQUEO` | `EXISTENTE` |
| Autorización | `CAJA_ARQUEO_AUTORIZADO` + fila `Autorizacion` | `EXISTENTE` |
| Rechazo de diferencia | `CAJA_ARQUEO_RECHAZADO` | `PROPUESTO` |
| Cierre | `CAJA_CERRADA` | `EXISTENTE` |
| Reversión | `CAJA_MOVIMIENTO_REVERTIDO` | `PENDIENTE` (D-CASH-08) |
| Intento rechazado | Registro de intentos (no `AuditLog`) | `PROPUESTO` |

**Reglas:**
- el `AuditLog` es de solo inserción y se retiene 5 años (OR-B4-041);
- cada entrada lleva actor, negocio, entidad, id, momento y `correlation_id` (`PROPUESTO`);
- ningún dato de caja se borra: una corrección es un movimiento nuevo (BR-CASH-030, D-CASH-14).

## 32. Observabilidad y métricas técnicas

| ID | Métrica (Prometheus) | Tipo | Etiquetas | Estado |
|---|---|---|---|---|
| OBS-CASH-01 | `cash_operations_total` | contador | `operation`, `result` | `PROPUESTO` |
| OBS-CASH-02 | `cash_operation_duration_seconds` | histograma | `operation` | `PROPUESTO` |
| OBS-CASH-03 | `cash_lock_wait_seconds` | histograma | — | `PROPUESTO` |
| OBS-CASH-04 | `cash_rejected_total` | contador | `code` (CAJA_CERRADA, …) | `PROPUESTO` |
| OBS-CASH-05 | `cash_outbox_lag_seconds` | gauge | — | `PROPUESTO` |
| OBS-CASH-06 | Latencia HTTP por ruta `caja/*` | histograma | ruta, estado | `EXISTENTE` (métricas HTTP de la API) |

**Reglas:**
- las etiquetas no llevan `businessId`, para no disparar la cardinalidad; el corte por negocio lo hace PI;
- logs estructurados con `correlation_id`, sin montos asociados a personas.

**Alertas propuestas:**
- `cash_rejected_total{code="CAJA_CERRADA"}` sube de golpe (cobros bloqueados);
- `cash_outbox_lag_seconds` > 300.

## 33. Requisitos no funcionales

| ID | Requisito | Meta |
|---|---|---|
| NFR-CASH-01 | Latencia de `GET estado` | p95 < 300 ms |
| NFR-CASH-02 | Latencia de escrituras | p95 < 500 ms, incluido el lock |
| NFR-CASH-03 | Disponibilidad | Igual que la API: si Cash no responde, los cobros en efectivo no se pueden registrar |
| NFR-CASH-04 | Exactitud de montos | `Decimal(18,2)`; sin coma flotante en el front (cálculo en centavos) |
| NFR-CASH-05 | Consistencia | Fuerte dentro del negocio (lock por caja) |
| NFR-CASH-06 | Escala | Hasta 500 movimientos por sesión sin degradar V01 (paginado en V03) |
| NFR-CASH-07 | Accesibilidad | WCAG 2.1 AA en todas las vistas |
| NFR-CASH-08 | Usabilidad | Apertura en ≤ 3 toques; cierre guiado en ≤ 4 pasos |
| NFR-CASH-09 | Retención | §28.7 |
| NFR-CASH-10 | Huso horario | `America/Argentina/Buenos_Aires` para mostrar; UTC para guardar (D-CASH-17) |

## 34. Estrategia de pruebas y QA

**Pruebas existentes (no ejecutadas en este trabajo):**
- `apps/api/test/…/s-v1-13-cash-http.integration-spec.ts` (CH-01..CH-30);
- `t12-3-business-id-caja.integration-spec.ts`;
- `p18-7-claves-compuestas-caja-cobros.integration-spec.ts`;
- web: `cash-route.test.ts` (7), `cash-shift.test.ts` (2).

**Pruebas nuevas (`PROPUESTO`):**

| ID | Nivel | Qué prueba | Regla / riesgo |
|---|---|---|---|
| TST-CASH-01 | Unitaria | Cálculo del esperado con todos los tipos | BR-CASH-010 |
| TST-CASH-02 | Unitaria (web) | `shiftTotals` trata `Devolucion` como salida | R-01 |
| TST-CASH-03 | Integración | Re-arqueo con diferencia pendiente no anula la autorización | R-02 |
| TST-CASH-04 | Integración | La autorización se crea en la misma transacción que el arqueo | R-04 |
| TST-CASH-05 | Integración | Un usuario con solo CASH_EXPENSE no puede autorizar | R-07 |
| TST-CASH-06 | Integración | Quien contó no puede autorizar su propia diferencia | BR-CASH-016 |
| TST-CASH-07 | Integración | Aislamiento A/B en todas las rutas | SEC-CASH-04 |
| TST-CASH-08 | Integración | Carreras de §30 | TXN-CASH-01..10 |
| TST-CASH-09 | Integración | Idempotencia de movimientos manuales (`br-cash-031-movimiento-idempotente`) | R-11 |
| TST-CASH-10 | Integración | Un evento en el outbox por cada cambio confirmado; ninguno si hay rollback | TXN-CASH-09 |
| TST-CASH-11 | Contrato | Esquema JSON del sobre de eventos | §25 |
| TST-CASH-12 | E2E | Ciclo completo abrir → vender → arqueo con diferencia → autorizar → cerrar | UAT-CASH-001..010 |
| TST-CASH-13 | E2E | El botón «Cerrar» no aparece sin arqueo | R-08 |
| TST-CASH-14 | Accesibilidad | axe en V01–V12 | NFR-CASH-07 |
| TST-CASH-15 | Control | INV-7 reconoce las devoluciones | R-10 |

## 35. UAT

UAT-CASH-001..010 se conservan del v0.1 (Anexo A). Se agregan:

| ID | Escenario | Resultado esperado | Reglas |
|---|---|---|---|
| UAT-CASH-011 | Abro caja con monto inicial 0 | Según D-CASH-06: se permite o se informa el mínimo | BR-CASH-002 |
| UAT-CASH-012 | Intento cobrar en efectivo con la caja cerrada | Mensaje claro y enlace para abrir caja; no se cobra | BR-CASH-020 |
| UAT-CASH-013 | Cobro en efectivo durante el arqueo | Rechazado con aviso «caja en arqueo» | BR-CASH-021 |
| UAT-CASH-014 | Devolución en efectivo | Resta del esperado y aparece como salida | BR-CASH-011, R-01 |
| UAT-CASH-015 | Diferencia sobre el umbral | Aparece «pendiente de autorización»; no se puede cerrar | BR-CASH-014 |
| UAT-CASH-016 | Recontar para esquivar la autorización | La diferencia pendiente sigue vigente | BR-CASH-015, R-02 |
| UAT-CASH-017 | Autorizar desde otra cuenta con permiso | La caja pasa a lista para cerrar | BR-CASH-016 |
| UAT-CASH-018 | Un vendedor intenta autorizar | Rechazado: sin permiso | SEC-CASH-07 |
| UAT-CASH-019 | Rechazar una diferencia | Vuelve a conteo, con motivo visible | BR-CASH-017 |
| UAT-CASH-020 | Cambio de turno | El entrante confirma con su identidad | SEC-CASH-09 |
| UAT-CASH-021 | Doble clic en registrar gasto | Un solo movimiento | TXN-CASH-08 |
| UAT-CASH-022 | Retiro sin permiso CASH_WITHDRAW | Opción oculta; la API rechaza | BR-CASH-008 |
| UAT-CASH-023 | Historial de sesiones | Lista con totales y diferencia (según D-CASH-15) | US-CASH-09 |
| UAT-CASH-024 | Ver el detalle de un turno cerrado | Línea de tiempo completa y solo lectura | CASH-V09 |
| UAT-CASH-025 | Celular angosto | Todas las vistas usables sin scroll horizontal | NFR-CASH-07 |
| UAT-CASH-026 | Lector de pantalla | Montos y estados anunciados | NFR-CASH-07 |
| UAT-CASH-027 | Usuario de otro negocio | No ve nada de esta caja | SEC-CASH-04 |

## 36. Migración y compatibilidad

| Paso | Cambio | Compatibilidad | Estado |
|---|---|---|---|
| M-01 | Corregir `shiftTotals` (R-01), solo frontend | Sin contrato | `PROPUESTO` |
| M-02 | Etapa 0 de PI: `CashEventLog` de solo lectura | Sin migración | `PROPUESTO` |
| M-03 | `tipo` de `MovimientoCaja` pasa a enum | Migración nueva; verificar antes que los valores existentes sean solo los 8 conocidos | `PENDIENTE` (R-12) |
| M-04 | Estado de autorización pendiente y rechazo | Migración aditiva; los arqueos viejos quedan como «sin pendiente» | `PENDIENTE` (D-CASH-04) |
| M-05 | Usar `CASH_ADJUST` para autorizar | Asignarlo en las plantillas (OWNER y ADMIN ya lo tienen; ENCARGADO según D-CASH-03); período de doble aceptación con `caja.gastos` | `PENDIENTE` (D-CASH-03) |
| M-06 | Umbral configurable por negocio | Columna nueva con valor por defecto 5000: el comportamiento no cambia | `PENDIENTE` (D-CASH-02) |
| M-07 | Outbox de eventos | Según la plataforma (D2 `ProcessOutbox`) | `PENDIENTE` (D-CASH-13) |
| M-08 | Retirar `empresaId` de las tablas de caja | Lo maneja T-12 (otra sesión); Cash no lo toca | Fuera de alcance |

**Reglas:**
- toda migración es nueva; nada de `db push` (memoria «Migraciones reconciliadas»);
- los contratos actuales de `caja/*` se mantienen; los campos nuevos son opcionales;
- cada paso se puede desplegar solo.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Evidencia | Impacto | Mitigación |
|---|---|---|---|---|
| R-01 | El panel cuenta `Devolucion` como entrada | `shiftTotals` OUTFLOWS = {Egreso, Gasto, Retiro} | Totales del turno mal mostrados | M-01, TST-CASH-02 |
| R-02 | Un re-arqueo evita la autorización (3-a) | F1 líneas 182–186 | Cierre con diferencia sin control | TXN-CASH-10 |
| R-03 | El usuario entrante no se autentica (3-b) | F1 | Responsabilidad no demostrable | SEC-CASH-09 |
| R-04 | La autorización se crea fuera de la transacción del arqueo (3-c) | F1; `authorizeCashCount` | Estados inconsistentes | TXN-CASH-05/06 |
| R-05 | Umbral fijo de 5000 (3-d) | `REFERENCE_DIFFERENCE_THRESHOLD` | No se adapta a negocios distintos | M-06 |
| R-06 | `POST /autorizaciones` solo pide autenticación (3-e) | F1 | Autorizaciones sin permiso | SEC-CASH-10 |
| R-07 | Autorizar requiere solo `caja.gastos`, que tienen los vendedores (deducido) | Plantillas de rol | Un vendedor autoriza diferencias | SEC-CASH-07, TST-CASH-05 |
| R-08 | Botón «Cerrar» visible con la caja abierta | `_business.panel.caja.tsx` | Confusión; error 4xx | CASH-V01 |
| R-09 | No hay pantalla para autorizar | Ruta del panel | El flujo de diferencia no se puede completar desde la UI | CASH-V07 |
| R-10 | INV-7 marcaría las devoluciones (deducido, no reproducido) | `order-integrity` | Falsos positivos | TST-CASH-15 |
| R-11 | Movimientos manuales sin idempotencia (resuelto el 2026-12-17, BR-CASH-031) | Controlador | Duplicados por doble envío | TXN-CASH-08 |
| R-12 | `tipo` de texto libre | Schema | Datos sucios | M-03 |
| R-13 | No hay historial de sesiones | Ruta del panel | Sin consulta del pasado | CASH-V08 |
| R-14 | `montoInicial` debe ser > 0 | DTO | No se puede abrir sin cambio | D-CASH-06 |
| R-15 | Los candidatos de turno incluyen usuarios sin permisos de caja | `turno/candidatos` | Entregas a quien no corresponde | SEC-CASH-12 |
| R-16 | Sesiones que cruzan días | Sin control | Reportes diarios distorsionados | CTL-03-8 |

### 37.2 Decisiones del Owner

El 2026-12-15 el Owner decidió las 21 decisiones (marcadas `DECIDIDA`): D-CASH-02, 03, 04 y 06 primero, y luego las 17 restantes aprobando la recomendación de cada una (con una tercera opción agregada en el chat). Que una decisión esté tomada no significa que esté implementada. El 2026-12-17 el Owner decidió D-CASH-22 a D-CASH-27 aprobando la opción recomendada de cada una; surgieron del análisis de la vista y el backend de Caja sobre `d5b905f` y ninguna está implementada. El mismo día decidió D-CASH-28 (tarjeta en mostrador), junto con D-PAY-15..20 de SPEC-PAY-001; no está implementada.

| ID | Pregunta | Alternativas | Impacto | Recomendación |
|---|---|---|---|---|
| D-CASH-01 | ¿Varias cajas por negocio? | A) Una (hoy, `businessId @unique`); B) Varias, con transferencias | B cambia el schema y todas las rutas | **`DECIDIDA` 2026-12-15: A: una caja por negocio** |
| D-CASH-02 | Umbral de diferencia | A) Fijo 5000; B) Por negocio; C) Por negocio y porcentaje; comparador `>` o `≥` | B y C necesitan migración (M-06) | **`DECIDIDA` 2026-12-15: B**, por negocio, valor inicial 5000, comparador `>`; `PUT /caja/configuracion` con `CASH_ADJUST` (PR #524). Fondo fijo sigue abierto |
| D-CASH-03 | ¿Quién autoriza? | A) `caja.gastos` (hoy); B) `CASH_ADJUST` (o el nuevo CASH_DISCREPANCY_APPROVE del Anexo A) para OWNER, ADMIN y ENCARGADO; con o sin sesión propia del autorizador | B cierra R-07 | **`DECIDIDA` 2026-12-15: B**, `CASH_ADJUST` para Dueño, Admin y Encargado; quien contó no autoriza su propia diferencia; el autorizador ingresa sus credenciales (PR #523) |
| D-CASH-04 | Re-arqueo y diferencia | A) Se reemplaza (hoy); B) Se conserva la pendiente; C) Entidad «Discrepancia» | B y C cierran R-02 | **`DECIDIDA` 2026-12-15: B**, recontar no borra la diferencia pendiente (409); se agrega rechazo con motivo (PR #524) |
| D-CASH-05 | Autenticación del entrante | A) Nada (hoy); B) PIN; C) Sesión propia | B y C cierran R-03 | **`DECIDIDA` 2026-12-15: B: PIN de 4 dígitos de quien recibe la caja** |
| D-CASH-06 | Monto inicial 0 | A) No (hoy); B) Sí | Cambia la validación | **`DECIDIDA` 2026-12-15: B**, se puede abrir con $0 (PR #523) |
| D-CASH-07 | Permisos de cierre | A) CASH_CLOSE + `caja.gastos` (hoy); B) Solo CASH_CLOSE | Simplifica | **`DECIDIDA` 2026-12-15: B: cerrar requiere solo CASH_CLOSE** |
| D-CASH-08 | Reversión y CASH_ADJUST | A) Sin reversión; B) Movimiento inverso con permiso CASH_ADJUST | B agrega flujo y pantalla | **`DECIDIDA` 2026-12-15: B: movimiento inverso con CASH_ADJUST y motivo** |
| D-CASH-09 | Cobro de cuenta corriente en efectivo | A) Fuera; B) Movimiento `DeudaCobro` | Depende del dominio de cuentas corrientes | **`DECIDIDA` 2026-12-15: B cuando exista cuentas corrientes; mientras tanto ingreso manual con nota** |
| D-CASH-10 | Pago en efectivo contra entrega | A) Fuera; B) Entra a la caja al rendir el repartidor | Toca Pedidos y la logística | **`DECIDIDA` 2026-12-15: B: entra a la caja al rendir el repartidor; se implementa con Pedidos tipo Uber** |
| D-CASH-11 | Conteo por billetes | A) Total; B) Detalle por denominación | B: más datos, más tiempo de conteo | **`DECIDIDA` 2026-12-15: C: total, con detalle por denominación opcional** |
| D-CASH-12 | ¿Medio de pago en el movimiento? | A) Solo efectivo; B) Todos los medios | B convierte la caja en tesorería | **`DECIDIDA` 2026-12-15: A: solo efectivo** |
| D-CASH-13 | Outbox y nombres de contratos | A) Outbox propio; B) `ProcessOutbox` de la plataforma | Depende de D2 | **`DECIDIDA` 2026-12-15: B: outbox de la plataforma cuando se decida D2; hoy solo lectura** |
| D-CASH-14 | Reapertura | A) No; las correcciones son ajustes; B) Reabrir | B rompe la inmutabilidad | **`DECIDIDA` 2026-12-15: A: no se reabre; se corrige con ajuste** |
| D-CASH-15 | Historial por rol | A) Todos ven todo; B) El vendedor solo ve sus turnos | Privacidad | **`DECIDIDA` 2026-12-15: B: el vendedor ve solo sus turnos** |
| D-CASH-16 | Nombre del archivo | A) Mantener `SPEC-CASH-001_…v0.1.md`; B) Renombrar a `SSD-CASH-001_…` | B rompe enlaces | **`DECIDIDA` 2026-12-15: C: renombrar a SSD-CASH-001 al aprobarse** |
| D-CASH-17 | Huso horario; mostrar el esperado antes de contar | A) Mostrar; B) Ocultar (conteo a ciegas) | B es más seguro contra el ajuste a mano | **`DECIDIDA` 2026-12-15: B: conteo a ciegas, el esperado se muestra después de confirmar** |
| D-CASH-18 | Depósitos bancarios y conciliación | A) Fuera; B) Movimiento `Deposito` | Toca Pagos y Finanzas | **`DECIDIDA` 2026-12-15: C ahora (retiro con nota «depósito»); B con Finanzas** |
| D-CASH-19 | Moneda | A) Solo ARS; B) Varias | B toca todos los montos | **`DECIDIDA` 2026-12-15: A: solo ARS** |
| D-CASH-20 | Modelos de riesgo sobre personas y retención de intentos | A) No evaluar personas; B) Sí, con revisión | Ética y legal | **`DECIDIDA` 2026-12-15: C: alertas sobre turnos, nunca puntaje sobre personas** |
| D-CASH-21 | Inicio del día del negocio y alerta de 24 h | A) Medianoche; B) Horario configurable | PI-CASH-02, CTL-03-8 | **`DECIDIDA` 2026-12-15: B: inicio del día configurable por negocio** |
| D-CASH-22 | ¿Cómo arquea y cierra un negocio con una sola persona? | A) Arqueo sin relevo cuando no hay otra persona con `CASH_OPEN`: cuenta el mismo usuario, sin PIN; diferencia sobre el umbral con motivo obligatorio y marcada en el historial; B) Mantener dos personas y exigir dar de alta a alguien; C) El dueño se autoriza a sí mismo la diferencia | Hoy un negocio de una sola persona no puede cerrar caja | **`DECIDIDA` 2026-12-17: A** (BR-CASH-041) |
| D-CASH-23 | ¿El pago a proveedor en efectivo sale de la caja? | A) Sí: movimiento `PagoProveedor` desde la caja abierta; con caja cerrada no se paga en efectivo; B) No, solo se registra en Compras | Sin esto el esperado queda inflado; es la parte de caja de D-PROC-07 | **`DECIDIDA` 2026-12-17: A** (BR-CASH-042). El medio tipificado de D-PROC-07 sigue en SPEC-PROC-001 |
| D-CASH-24 | ¿Quien recibe el turno puede autorizar la diferencia? | A) No (BR-CASH-022); B) Sí, como hoy | Segregación de funciones | **`DECIDIDA` 2026-12-17: A** (BR-CASH-022) |
| D-CASH-25 | ¿Qué pasa si el monto inicial no coincide con el cierre anterior? | A) Precargar el monto final anterior y pedir motivo si cambia, sin bloquear; B) Bloquear si no coincide; C) Libre, como hoy | Faltantes entre turnos quedan registrados | **`DECIDIDA` 2026-12-17: A** (BR-CASH-043) |
| D-CASH-26 | ¿Se puede anular una venta en efectivo con la caja cerrada? | A) No para el MVP: `CAJA_CERRADA` con mensaje claro, y corregir SPEC-SAL-001; B) Mandar el reembolso a revisión manual | B es trabajo nuevo (cola de revisión) | **`DECIDIDA` 2026-12-17: A** (BR-CASH-044; SPEC-SAL-001 corregida) |
| D-CASH-27 | ¿Se muestran los cobros por transferencia y QR al cerrar el turno? | A) Sí, solo informativo, sin sumar al esperado; B) No | Respeta D-CASH-12 (la caja es solo efectivo) | **`DECIDIDA` 2026-12-17: A** (BR-CASH-045) |
| D-CASH-28 | ¿Qué hace Caja con un cobro con tarjeta en mostrador (SPEC-PAY-001 D-PAY-19)? | A) Nada en el cajón: no exige caja abierta, no genera `MovimientoCaja`, suma débito y crédito por separado en «Cobros no efectivo» y «Ventas del turno» lo cuenta como hoy; B) Movimiento de caja como el efectivo; C) Exigir caja abierta sin movimiento | A respeta ADR-010, INV-CASH-003 y D-CASH-12 (la caja es solo efectivo). Al anular o devolver, la tarjeta no sale de la caja (SPEC-PAY-001 D-PAY-20) | **`DECIDIDA` 2026-12-17: A** (BR-CASH-045; implementación: `NON_CASH_METHODS` en `non-cash-summary.ts`) |

## 38. Matriz de trazabilidad

| Regla | Proceso | Entidad | Endpoint | Vista | Evento | UAT |
|---|---|---|---|---|---|---|
| BR-CASH-001 (una sesión abierta) | CASH-P01 | AperturaCaja | API-CASH-02 | V02 | EVT-CASH-01 | UAT-CASH-001 |
| BR-CASH-002 (monto inicial) | CASH-P01 | AperturaCaja | API-CASH-02 | V02 | — | UAT-CASH-011 |
| BR-CASH-008 (retiro con permiso) | CASH-P03 | MovimientoCaja | API-CASH-03 | V04 | EVT-CASH-02 | UAT-CASH-022 |
| BR-CASH-010 (fórmula del esperado) | CASH-P05 | ArqueoCaja | API-CASH-06 | V05 | EVT-CASH-05 | UAT-CASH-004 |
| BR-CASH-011 (devolución resta) | CASH-P04 | MovimientoCaja | (Devoluciones) | V01, V03 | EVT-CASH-02 | UAT-CASH-014 |
| BR-CASH-014 (umbral) | CASH-P06 | ArqueoCaja, Autorizacion | API-CASH-06 | V06 | EVT-CASH-06 | UAT-CASH-015 |
| BR-CASH-015 (re-arqueo) | CASH-P06 | ArqueoCaja | API-CASH-06 | V05 | EVT-CASH-05 | UAT-CASH-016 |
| BR-CASH-016 (autorizador distinto) | CASH-P07 | Autorizacion | API-CASH-07 | V07 | EVT-CASH-07 | UAT-CASH-017, 018 |
| BR-CASH-017 (rechazo) | CASH-P07 | Autorizacion | API-CASH-08 | V07 | EVT-CASH-08 | UAT-CASH-019 |
| BR-CASH-020 (sin caja no hay cobro en efectivo) | CASH-P04 | MovimientoCaja | (Pagos) | Venta | EVT-CASH-14 | UAT-CASH-012 |
| BR-CASH-021 (en arqueo no entran movimientos) | CASH-P04 | Caja | (Pagos) | Venta | EVT-CASH-14 | UAT-CASH-013 |
| BR-CASH-025 (cierre requiere arqueo) | CASH-P09 | CierreCaja | API-CASH-09 | V10 | EVT-CASH-10 | UAT-CASH-006 |
| BR-CASH-030 (inmutabilidad) | CASH-P10 | MovimientoCaja | API-CASH-12 | V11 | EVT-CASH-12 | — |
| BR-CASH-035 (cambio de turno) | CASH-P08 | ArqueoCaja | API-CASH-06 | V05 | EVT-CASH-09 | UAT-CASH-020 |
| BR-CASH-040 (aislamiento) | Todos | Todas | Todos | Todas | Todos | UAT-CASH-027 |

El resto de las reglas (§17) siguen el mismo patrón a través de su proceso en §13 y su vista en §27.

## 39. Diagramas de secuencia adicionales

Las secuencias de cobro en efectivo (§11), arqueo con autorización (§27) y cierre (§27) ya están en el documento. Se agregan reversión y cambio de turno.

```mermaid
sequenceDiagram
    autonumber
    actor E as Encargado
    participant FE as Panel (V11)
    participant API as API caja
    participant DB as Postgres
    E->>FE: Revertir movimiento (motivo)
    FE->>API: POST caja/movimientos/:id/revertir + Idempotency-Key
    API->>DB: BEGIN, SELECT Caja FOR UPDATE
    API->>DB: Validar sesión abierta, movimiento propio y no revertido
    API->>DB: INSERT MovimientoCaja inverso (referencia al original)
    API->>DB: INSERT AuditLog CAJA_MOVIMIENTO_REVERTIDO + outbox CashMovementReversed
    API->>DB: COMMIT
    API-->>FE: 201 { movimiento inverso }
    FE-->>E: Aviso «Movimiento revertido» y totales actualizados
```

```mermaid
sequenceDiagram
    autonumber
    actor S as Cajero saliente
    actor N as Cajero entrante
    participant FE as Panel (V05)
    participant API as API caja
    participant DB as Postgres
    S->>FE: Elegir «Cambio de turno» y al entrante
    FE->>API: GET caja/turno/candidatos
    API-->>FE: Lista (solo con permisos de caja, SEC-CASH-12)
    S->>FE: Cargar conteo
    N->>FE: Confirmar con su PIN (D-CASH-05)
    FE->>API: POST caja/arqueo { conteo, usuarioEntranteId, prueba de identidad }
    API->>DB: BEGIN, lock, calcular esperado, INSERT ArqueoCaja
    API->>DB: outbox CashCountRecorded + CashHandoverConfirmed
    API->>DB: COMMIT
    API-->>FE: 201 { diferencia, requiereAutorizacion }
```

## 40. BPMN 2.0

Hay dos archivos BPMN 2.0 con interchange de diagrama (DI), en la carpeta [SSD-CASH-001-bpmn/](SSD-CASH-001-bpmn/):

| Archivo | Proceso | Estado | Contenido |
|---|---|---|---|
| [CASH-PR03-AS-IS.bpmn](SSD-CASH-001-bpmn/CASH-PR03-AS-IS.bpmn) | PR-03 como funciona hoy | `EXISTENTE` | Apertura → turno con movimientos → arqueo → ¿diferencia > 5000? → autorización (en dos transacciones) → cierre. Incluye el bucle de re-arqueo que evita la autorización (R-02) |
| [CASH-PR03-TO-BE.bpmn](SSD-CASH-001-bpmn/CASH-PR03-TO-BE.bpmn) | PR-03 objetivo | `PROPUESTO` | Carriles Operador / Autorizador / Sistema; diferencia pendiente que no se puede reemplazar; autorizar o rechazar; confirmación del entrante; cierre; eventos de mensaje hacia PI |

**Correspondencia actividad BPMN → actividad PI:**
- los `id` de las tareas BPMN usan los ids de §28.2 (`CASH_A01`, …) para que el chequeo de conformidad (§28.5) compare uno a uno;
- los dos archivos se validaron con `bpmn-moddle` (sin advertencias de importación) y tienen una forma DI por cada nodo y cada flujo.
- v0.4: el TO-BE lleva en `bpmn:documentation` de las tareas afectadas las decisiones D-CASH-22 a D-CASH-27; no cambian nodos ni flujos. El AS-IS describe el código de `c659026b` y ya no coincide con `main` (monto inicial ≥ 0, umbral por negocio, autorización en una transacción); queda para redibujarse.

## Anexo A — Texto original v0.1 (sin cambios de contenido; títulos bajados dos niveles)

### WAPSELL — SPEC-CASH-001
#### Cash Management

| Campo | Valor |
|---|---|
| Identificador | `SPEC-CASH-001` |
| Dominio | Cash Management |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

#### 1. Propósito y resultado esperado

Controlar cajas/turnos, fondos físicos, ingresos/egresos, arqueos, diferencias y rendiciones.

#### 2. Alcance funcional

**Incluye:** Apertura, fondo inicial, entradas/salidas, arqueo, cierre, traspaso, diferencias y conciliación.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

#### 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Abrir; registrar movimiento; cobrar en efectivo; transferir turno; contar; cerrar; aprobar diferencia; conciliar referencias externas.

#### 4. Ownership y límites de contexto

**Owner:** Cash es owner de cajas, sesiones y movimientos de caja; Payments es owner del pago; Accounting es owner de los asientos.

**Entidades conceptuales:** CashRegister, CashSession, CashMovement, CashCount, CashClosing, CashDiscrepancy, CashAccount.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

#### 5. Reglas de negocio e invariantes

1. Cash administra caja operativa y efectivo físico. Pago digital se registra como cobro/cuenta de liquidación, no como efectivo en cajón.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

#### 6. Procesos y estados

**Estados / ciclo de vida conceptual:** CLOSED → OPEN → COUNT_PENDING → CLOSED; diferencia OPEN → REVIEWED → RESOLVED. Vocabulario AS-IS de caja: CERRADA, ABIERTA, EN_ARQUEO (`EstadoCaja`, VERIFICADO POR CÓDIGO).

**Eventos de dominio candidatos:** CASH_SESSION_OPENED, CASH_MOVEMENT_RECORDED, CASH_COUNTED, CASH_SESSION_CLOSED, CASH_DISCREPANCY_RECORDED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

#### 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

#### 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

#### 9. Seguridad, permisos y auditoría

Permisos del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md); OR-B4-024, OR-B4-025, OR-B4-033): CASH_VIEW, CASH_OPEN, CASH_EXPENSE (ingresos y egresos), CASH_CLOSE (arqueo y cierre), CASH_ADJUST, CASH_WITHDRAW. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): CASH_DISCREPANCY_APPROVE (o asignar la aprobación de diferencias a CASH_ADJUST; DECISION REQUIRED). Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

#### 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

#### 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

#### 12. Criterios de aceptación (UAT)

- UAT-CASH-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-CASH-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-CASH-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-CASH-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-CASH-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-CASH-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-CASH-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-CASH-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-CASH-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-CASH-010: las operaciones compensatorias conservan el historial original.

#### 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-010, ADR-012; R8-PAY-003; OR-B4-023.

**Fuentes de referencia (no son decisiones aprobadas):** SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft).

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

#### 14. Trazabilidad

- Plan Maestro v1.0 (fuente externa, no versionada en este repositorio): catálogo original de 20 dominios, ampliado a 21 con SPEC-BIL-001 (ADR-015). Este pack usa la plantilla de 16 secciones.
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-CASH-001, INV-CASH-002, INV-CASH-003; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Decisiones aprobadas: ADR-010, ADR-012; R8-PAY-003; OR-B4-023. Fuentes de referencia: SRC-COM-001 (`WAPSELL_SPEC-COM-001`, Draft).

#### 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.

#### 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado. ERD, cardinalidades, atributos y relaciones son candidatos pendientes de validación. C4 describe límites lógicos, no infraestructura aprobada.

##### 16.1 ERD conceptual

```mermaid
erDiagram
    CASHREGISTER ||--o{ CASHSESSION : abre
    CASHSESSION ||--o{ CASHMOVEMENT : registra
    CASHACCOUNT ||--o{ CASHMOVEMENT : imputa
    CASHSESSION ||--o{ CASHCOUNT : arquea
    CASHSESSION ||--o| CASHCLOSING : cierra
    CASHCLOSING ||--o{ CASHDISCREPANCY : detecta
    %% CashMovement referencia Payment por ID. Un pago digital no genera movimiento de efectivo físico (ADR-010, INV-CASH-003).
```

##### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([Inicio]) --> B[Abrir caja]
    B --> C{Validaciones e invariantes}
    C -->|Válido| D[registrar movimiento]
    C -->|Inválido| E[Rechazar y auditar]
    D --> F[Confirmar cambio]
    F --> G[Publicar evento]
    G --> H([Fin])
    E --> H
```

##### 16.3 Secuencia entre actor, dominio y dependencias

```mermaid
sequenceDiagram
    actor U as Actor autorizado
    participant API as Application API
    participant D as Cash Management Domain
    participant X as Sales / Payments
    U->>API: Solicitar operación
    API->>D: Validar tenant, permiso y estado
    D->>D: Aplicar invariantes
    D->>X: Consultar contrato requerido
    X-->>D: Resultado
    D->>D: Persistir y auditar
    D-->>API: Resultado y evento
    API-->>U: Respuesta
```

##### 16.4 Máquina de estados

```mermaid
stateDiagram-v2
    state "Caja (CashRegister / sesión)" as REG {
      [*] --> CLOSED
      CLOSED --> OPEN : abrir sesión
      OPEN --> COUNT_PENDING : iniciar arqueo
      COUNT_PENDING --> CLOSED : cerrar sesión
    }
    state "Diferencia (CashDiscrepancy)" as DIF {
      [*] --> D_OPEN
      D_OPEN --> REVIEWED
      REVIEWED --> RESOLVED
      RESOLVED --> [*]
    }
    note right of REG : AS-IS EstadoCaja CERRADA, ABIERTA, EN_ARQUEO (VERIFICADO POR CÓDIGO)
```

##### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Cash Management — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Cash Management", "Owner de capacidades y datos del dominio")
      System(neighbor, "Sales / Payments", "Dominios relacionados por contratos")
      System(platform, "Platform Services", "Identidad, tenant, auditoría y observabilidad")
    }
    System_Ext(external, "Sistemas externos", "Cuando aplique")
    Rel(actor, domain, "Solicita operaciones")
    Rel(domain, neighbor, "Comandos/eventos")
    Rel(domain, platform, "Valida contexto y audita")
    Rel(domain, external, "Adaptadores")
```

##### 16.6 C4 — Contenedores lógicos

```mermaid
C4Container
    title Cash Management — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Canal de interacción", "Web / Mobile / API client", "Presenta casos de uso")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Cash Management domain", "Domain component", "Reglas y agregados")
      Container(store, "Persistencia del dominio", "Logical data store", "Estado del dominio")
      Container(events, "Event interface", "Logical messaging", "Eventos confiables")
    }
    Rel(actor, ui, "Interactúa")
    Rel(ui, api, "Contrato")
    Rel(api, domain, "Commands / queries")
    Rel(domain, store, "Read/write owner data")
    Rel(domain, events, "Publish/consume events")
```

##### 16.7 Pendientes de validación

- Confirmar cardinalidades, opcionalidad, identificadores y ownership de relaciones.
- Validar comandos, eventos, actores, excepciones y límites transaccionales.
- Completar transiciones terminales, reintentos, compensaciones y reaperturas.
- Validar dependencias entre dominios; no implican escritura directa.
- Aprobar topología física, persistencia, mensajería y despliegue en arquitectura técnica posterior.


#### 17. Modelo lógico de datos detallado (TO-BE conceptual)

> Este anexo amplía el ERD resumido de la sección 16.1. Los nombres y tipos son propuestas lógicas para análisis; no describen el schema Prisma actual ni autorizan DDL/migraciones. Los campos `business_id` representan el contexto tenant cuando aplique; su forma definitiva depende de las decisiones de identidad/tenancy vigentes.

##### 17.1 ERD con atributos, claves y relaciones
```mermaid
erDiagram
CASH_REGISTER ||--o{ CASH_SESSION : opens
CASH_SESSION ||--o{ CASH_MOVEMENT : records
CASH_SESSION ||--o{ CASH_COUNT : reconciles
CASH_SESSION ||--o{ CASH_HANDOVER : transfers
    CASH_REGISTER {
        UUID id PK
        UUID business_id FK
        VARCHAR(120) name
        CHAR(3) currency
        VARCHAR(20) status
    }
    CASH_SESSION {
        UUID id PK
        UUID register_id FK
        UUID opened_by
        UUID closed_by
        DECIMAL(19,4) opening_amount
        DECIMAL(19,4) closing_amount
        VARCHAR(24) status
    }
    CASH_MOVEMENT {
        UUID id PK
        UUID session_id FK
        VARCHAR(24) type
        DECIMAL(19,4) amount
        VARCHAR(40) source_domain
        VARCHAR(120) source_ref
        TIMESTAMP occurred_at
    }
    CASH_COUNT {
        UUID id PK
        UUID session_id FK
        UUID counted_by
        DECIMAL(19,4) expected_amount
        DECIMAL(19,4) counted_amount
        DECIMAL(19,4) difference
    }
    CASH_HANDOVER {
        UUID id PK
        UUID session_id FK
        UUID from_membership_id
        UUID to_membership_id
        TIMESTAMP accepted_at
        VARCHAR(20) status
    }
```

##### 17.2 Diccionario de entidades y campos

| Entidad | Campo | Tipo lógico | Clave | Regla / significado |
|---|---|---|---|---|
| `CASH_REGISTER` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_REGISTER` | `business_id` | `UUID` | FK | Contexto de negocio/tenant; validar en servidor. |
| `CASH_REGISTER` | `name` | `VARCHAR(120)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_REGISTER` | `currency` | `CHAR(3)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_REGISTER` | `status` | `VARCHAR(20)` | — | Estado controlado por transiciones explícitas. |
| `CASH_SESSION` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_SESSION` | `register_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `CASH_SESSION` | `opened_by` | `UUID` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_SESSION` | `closed_by` | `UUID` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_SESSION` | `opening_amount` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `CASH_SESSION` | `closing_amount` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `CASH_SESSION` | `status` | `VARCHAR(24)` | — | Estado controlado por transiciones explícitas. |
| `CASH_MOVEMENT` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_MOVEMENT` | `session_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `CASH_MOVEMENT` | `type` | `VARCHAR(24)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_MOVEMENT` | `amount` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `CASH_MOVEMENT` | `source_domain` | `VARCHAR(40)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_MOVEMENT` | `source_ref` | `VARCHAR(120)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_MOVEMENT` | `occurred_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `CASH_COUNT` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_COUNT` | `session_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `CASH_COUNT` | `counted_by` | `UUID` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_COUNT` | `expected_amount` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `CASH_COUNT` | `counted_amount` | `DECIMAL(19,4)` | — | Importe decimal; moneda y precisión deben definirse por regla de dominio. |
| `CASH_COUNT` | `difference` | `DECIMAL(19,4)` | — | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_HANDOVER` | `id` | `UUID` | PK | Atributo del agregado; obligatoriedad, unicidad y validación quedan sujetas al diseño técnico. |
| `CASH_HANDOVER` | `session_id` | `UUID` | FK | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `CASH_HANDOVER` | `from_membership_id` | `UUID` | — | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `CASH_HANDOVER` | `to_membership_id` | `UUID` | — | Referencia estable al agregado relacionado; integridad y ownership por contrato. |
| `CASH_HANDOVER` | `accepted_at` | `TIMESTAMP` | — | Marca temporal; definir zona horaria y política UTC. |
| `CASH_HANDOVER` | `status` | `VARCHAR(20)` | — | Estado controlado por transiciones explícitas. |

##### 17.3 Restricciones de integridad y persistencia

- Toda clave primaria debe ser estable y no reutilizable; tipo UUID es una propuesta lógica, no una afirmación sobre la implementación actual.
- Las claves foráneas internas deben permanecer dentro del mismo contexto de negocio cuando la entidad sea tenant-scoped; usar claves compuestas o validación equivalente según el modelo aprobado.
- Definir índices para claves de búsqueda, filtros por tenant, estados y fechas de consulta; no crear índices sin patrón de acceso documentado.
- Los importes requieren moneda explícita y reglas de redondeo; no usar tipos de punto flotante binario para dinero.
- Los registros confirmados deben preservar historial; corregir mediante reversa/compensación cuando corresponda.
- Los campos de auditoría mínimos (`created_at`, `updated_at`, `created_by`, `updated_by`, `version`) se incorporarán según estándar de persistencia aprobado, sin duplicar mecanismos existentes.
- Las relaciones con dominios externos son referencias contractuales; no implican FK física ni escritura directa.
