# SSD-ACC-001 — Contabilidad: de los hechos del negocio a los libros del contador

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR. Las reglas contables y fiscales requieren validación del contador antes de implementarse.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-ACC-001. El archivo conserva el nombre `SPEC-ACC-001_Accounting_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-ACC-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-015 (un solo plan de cuentas por negocio, sin mayor paralelo), ADR-013 (contrato de eventos), D-SAL-11 C, SSD-PROC-001 v0.3 (decisiones de Compras aprobadas el 2026-12-19; este SSD no toca Compras) |
| Fecha | 2026-12-19 |
| Dominio | Accounting |
| Se usa en | **Panel** (PROPUESTO); hoy no hay pantallas |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | SAL (ventas y cobros), CASH (movimientos y arqueos), PROC (compras y pagos a proveedor), PAY (reembolsos), BIL (comprobantes autorizados), INV (valorización de stock, PENDIENTE) |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-ACC-001-bpmn/`](SSD-ACC-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual (plan de cuentas, período, asiento, línea, regla de imputación, saldo del mayor) |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (no hay contabilidad; cuenta corriente de clientes en el schema sin código; los hechos que alimentarían los asientos ya existen en Ventas, Caja, Compras y Pagos), 4 vistas propuestas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-ACC-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-ACC con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Contabilidad responde dos preguntas: **qué le doy al contador para que haga los libros** y, más adelante, **cómo se convierte cada venta, cobro, compra y pago en un asiento** sin cargar nada dos veces.

Analogía: hoy Wapsell es la caja de zapatos con todos los tickets ordenados por fecha. El primer paso es entregarle esa caja al contador en un formato que entienda; el segundo, que Wapsell escriba el libro diario solo.

Dónde está hoy (verificado en `26c3d9f`):
- **No existe contabilidad:** ni plan de cuentas, ni asientos, ni períodos, ni mayor.
- **Cuenta corriente de clientes sin código:** `Deuda`, `CuentaCorriente` y `AplicacionPago` están en el schema, pero ningún archivo de la API las lee ni las escribe (hallazgo I-08, verificado otra vez). El tipo de movimiento de caja `DeudaCobro` existe y su total siempre da 0 (`cash-register.service.ts:858`, TODO). El permiso `RECEIVABLES_VIEW` («Ver cuentas corrientes») existe sin endpoint.
- **Lo que sí hay, y alimentaría la contabilidad:** ventas con su saldo calculado al vuelo (total + envío − pagos aprobados), pagos y reembolsos, movimientos y arqueos de caja, compras y pagos a proveedor (`PagoProveedor`, inmutable) y devoluciones.
- **Lo que falta para un libro IVA Compras:** `Compra` guarda `numeroFactura` como texto; no guarda tipo de comprobante, punto de venta ni IVA discriminado.

## 3. Contexto del negocio

El comercio chico no lleva la contabilidad: la lleva su contador afuera, con su propio sistema. Lo que más le sirve hoy es que Wapsell le entregue ventas, compras, cobros, pagos y caja sin que el dueño tenga que juntar papeles. ADR-015 dejó claro que hay un solo plan de cuentas y un solo mayor: nada de libros paralelos.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| El contador recibe todo a mano | Exportaciones mensuales listas para importar (D-ACC-01) |
| Tablas de cuenta corriente sin uso confunden | Retirarlas y mostrar la deuda del cliente desde sus ventas con saldo (D-ACC-04) |
| Las compras no tienen datos fiscales | Cargar comprobante e IVA en Compras (D-ACC-08) |
| No hay plan de cuentas | Plan modelo editable por el contador, cuando haya asientos (D-ACC-02) |

## 5. Alcance funcional y exclusiones

**Incluye (PROPUESTO):** exportaciones para el contador (ventas, compras, cobros, pagos a proveedor, caja); plan de cuentas único; asientos automáticos desde hechos confirmados; períodos y cierre; mayor y balance de sumas y saldos.

**Excluye:** el comprobante fiscal (SPEC-BIL-001); declaraciones juradas y libro IVA como obligación (WPS-SPEC-TAX-001); la operación de Compras, que tiene su SSD aprobado (SSD-PROC-001); el cobro (SPEC-PAY-001); la caja (SPEC-CASH-001); sueldos.

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso | Estado |
|---|---|---|---|
| Owner | Descarga las exportaciones; cierra períodos | `ACCOUNTING_VIEW`, `ACCOUNTING_CLOSE` | PROPUESTO (D-ACC-07) |
| Contador externo | Lee y descarga | Rol de solo lectura | PROPUESTO (D-ACC-07) |
| Sistema | Genera asientos desde hechos | — | PROPUESTO |
| Vendedor | Ve cuentas corrientes | `RECEIVABLES_VIEW` (existe, sin endpoint) | EXISTENTE el permiso |

## 7. Contexto del dominio y DDD

Contabilidad es un dominio **aguas abajo**: consume hechos confirmados de otros dominios y es dueña del plan de cuentas, los asientos, los períodos y las reglas de imputación. Nunca cambia una venta, un pago o una compra; si un hecho se corrige, el asiento se compensa con otro.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  SAL["Ventas"] -- "venta, cobro, anulación" --> ACC["Contabilidad"]
  CASH["Caja"] -- "movimientos, arqueos" --> ACC
  PROC["Compras"] -- "compra, pago a proveedor" --> ACC
  PAY["Pagos"] -- "reembolso" --> ACC
  BIL["Facturación"] -. "comprobante autorizado (PROPUESTO)" .-> ACC
  ACC -- "exportaciones (PROPUESTO)" --> CONT["Contador externo"]
  ACC -. "libro IVA como vista" .-> TAX["Impuestos"]
```

Relación: Contabilidad es **conformista** con cada dominio fuente; con el contador, **lenguaje publicado** (formatos de exportación).

## 9. Dependencias con otros dominios

| Dominio | Hecho | Estado del hecho |
|---|---|---|
| SAL | Venta confirmada, anulada; pagos aprobados | EXISTENTE |
| CASH | Movimientos (ingreso, egreso, gasto, retiro, venta, devolución, pago a proveedor) y arqueos | EXISTENTE |
| PROC | Compra recibida; `PagoProveedor` | EXISTENTE (SSD-PROC-001 v0.3) |
| PAY | Reembolsos | EXISTENTE |
| BIL | Comprobante autorizado | PROPUESTO |
| INV | Costo de lo vendido | PENDIENTE (sin valorización definida) |

## 10. Glosario

| Término | Significado |
|---|---|
| Plan de cuentas | Lista de cuentas del negocio; ADR-015: una sola |
| Asiento | Registro con debe y haber iguales |
| Mayor | Saldo de cada cuenta |
| Período | Mes contable; cerrado, no admite asientos nuevos |
| Cuenta corriente | Lo que un cliente le debe al negocio |
| Exportación | Archivo para que el contador lo importe en su sistema |

## 11. Procesos AS-IS

No hay procesos contables. Lo único relacionado:

| ID | Hecho | Dónde | Estado |
|---|---|---|---|
| — | Saldo de una venta | `total + costoEnvio − pagos aprobados`, al vuelo | EXISTENTE |
| — | Ventas con saldo de más de 7 días | Alerta de Reportes (D-SAL-14) | EXISTENTE |
| — | Cobro de cuenta corriente en caja | Tipo `DeudaCobro`, siempre 0 | EXISTENTE sin uso |
| — | Cuenta corriente de clientes | `Deuda`, `CuentaCorriente`, `AplicacionPago` | Schema sin código (I-08) |

## 12. Procesos TO-BE

| ID | Proceso | Pasos | Decisión |
|---|---|---|---|
| P-ACC-01 | Exportar el mes al contador | Elegir mes → ventas, compras, cobros, pagos a proveedor y caja → CSV en formato acordado | D-ACC-01, D-ACC-09 |
| P-ACC-02 | Generar asientos | Hecho confirmado → regla de imputación → asiento cuadrado → mayor | D-ACC-03 |
| P-ACC-03 | Cerrar el período | Revisar → cerrar → bloquear | D-ACC-05 |
| P-ACC-04 | Corregir | Asiento de reversa, nunca editar | — |
| P-ACC-05 | Ver la deuda de un cliente | Suma de sus ventas con saldo | D-ACC-04 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-ACC-01 | Exportación mensual | Owner o contador | Archivos | PROPUESTO |
| P-ACC-02 | Asiento automático | Hecho confirmado | Asiento | PROPUESTO |
| P-ACC-03 | Cierre | Owner | Período cerrado | PROPUESTO |
| P-ACC-04 | Reversa | Corrección | Asiento compensatorio | PROPUESTO |
| P-ACC-05 | Deuda del cliente | Consulta | Saldo | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos |
|---|---|---|---|---|
| CU-ACC-01 | Mandar el mes al contador | Owner | Descarga un archivo por libro | Mes abierto: avisa que puede cambiar |
| CU-ACC-02 | Ver cuánto me debe un cliente | Vendedor | Suma de sus ventas con saldo | Sin deuda: 0 |
| CU-ACC-03 | Cerrar marzo | Owner | Marzo cerrado | Hay ventas sin comprobante: aviso |
| CU-ACC-04 | Corregir un asiento | Sistema | Reversa y asiento nuevo | Período cerrado: va al período abierto |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-ACC-01 | Como dueño quiero mandarle al contador todo el mes en dos clics | Un archivo por libro, con totales que coinciden con Reportes (D-ACC-01) |
| HU-ACC-02 | Como vendedor quiero ver lo que me debe un cliente | Deuda = sus ventas con saldo (D-ACC-04) |
| HU-ACC-03 | Como contador quiero que nada se edite después de cerrar | Período cerrado bloqueado (D-ACC-05) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-ACC-001 | Un solo plan de cuentas y un solo mayor por negocio | ADR-015 | PROPUESTO |
| BR-ACC-002 | Todo asiento cuadra: debe = haber | v0.1 | PROPUESTO |
| BR-ACC-003 | Un asiento confirmado no se edita; se revierte | v0.1 | PROPUESTO |
| BR-ACC-004 | Los asientos nacen de hechos confirmados de otros dominios; Contabilidad no los cambia | v0.1 regla 1 | PROPUESTO |
| BR-ACC-005 | Un período cerrado no acepta asientos | v0.1 | PROPUESTO |
| BR-ACC-006 | Las exportaciones usan las mismas definiciones que Reportes (vendido neto de OR-B4-036) | BR-RPT-013 | PROPUESTO |
| BR-ACC-007 | El saldo de una venta es total + envío − pagos aprobados | `sales.service.ts` | EXISTENTE |
| BR-ACC-008 | Solo pesos | D-TEN-08 propuesta | PROPUESTO |

## 17. Validaciones y excepciones

| Situación | Respuesta | Estado |
|---|---|---|
| Asiento que no cuadra | Rechazo | PROPUESTO |
| Hecho repetido | Un solo asiento (idempotencia por hecho) | PROPUESTO |
| Asiento en período cerrado | Va al primer período abierto con referencia | PROPUESTO |
| Exportar un mes abierto | Aviso de que puede cambiar | PROPUESTO |
| Hecho sin regla de imputación | Queda pendiente para que el contador lo asigne | PROPUESTO |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class PlanDeCuentas
  class Cuenta {
    codigo
    nombre
    tipo
  }
  class Periodo {
    mes
    estado
  }
  class Asiento {
    fecha
    origen
    idHecho
    estado
  }
  class LineaDeAsiento {
    cuenta
    debe
    haber
  }
  class ReglaDeImputacion {
    tipoDeHecho
    cuentas
  }
  PlanDeCuentas "1" --> "*" Cuenta
  Periodo "1" --> "*" Asiento
  Asiento "1" --> "2..*" LineaDeAsiento
  ReglaDeImputacion ..> Asiento : genera
```

Todo PROPUESTO.

## 19. Modelo de datos conceptual y lógico

- **EXISTENTE sin uso:** `Deuda` (cliente, venta, monto total y pendiente, vencimiento), `CuentaCorriente` (cliente, saldo), `AplicacionPago` (pago, deuda, monto aplicado).
- **PROPUESTO** (con `businessId`): `Cuenta`, `Periodo`, `Asiento`, `LineaDeAsiento`, `ReglaDeImputacion`; exportaciones generadas al vuelo, sin tabla.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  PERIODO ||--o{ ASIENTO : contiene
  ASIENTO ||--|{ LINEA_DE_ASIENTO : tiene
  CUENTA ||--o{ LINEA_DE_ASIENTO : imputa
  REGLA_DE_IMPUTACION }o--|| CUENTA : usa
  CLIENTE ||--o{ DEUDA : "EXISTENTE sin uso"
  DEUDA ||--o{ APLICACION_PAGO : "EXISTENTE sin uso"
```

| Entidad | Campo | Regla | Estado |
|---|---|---|---|
| `Asiento` | `origen`, `idHecho` | Único por negocio: un hecho, un asiento | PROPUESTO |
| `LineaDeAsiento` | `debe`, `haber` | Decimal(18,2), uno de los dos en 0 | PROPUESTO |
| `Periodo` | `estado` | `ABIERTO`, `CERRADO` | PROPUESTO |
| `Deuda`, `CuentaCorriente`, `AplicacionPago` | todos | Sin código | DEPRECADO propuesto (D-ACC-04) |

## 21. Estados y transiciones

### 21.1 Asiento (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> Borrador: hecho sin regla
  [*] --> Confirmado: hecho con regla
  Borrador --> Confirmado: el contador asigna cuentas
  Confirmado --> Revertido: corrección
  Revertido --> [*]
  Confirmado --> [*]
```

### 21.2 Período (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> ABIERTO
  ABIERTO --> CERRADO: el Owner cierra
  CERRADO --> ABIERTO: reapertura con motivo
  CERRADO --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Contabilidad — contexto
  Person(owner, "Owner")
  Person(cont, "Contador externo")
  System(sys, "Wapsell", "Panel y API")
  System_Ext(soft, "Sistema contable del contador", "Importa archivos")
  Rel(owner, sys, "Descarga y cierra")
  Rel(cont, sys, "Lee (PROPUESTO)")
  Rel(sys, soft, "Archivos")
```

```mermaid
C4Container
  title Contabilidad — contenedores
  Container(panel, "Panel", "Remix", "Exportaciones, plan, asientos, cierre (PROPUESTO)")
  Container(api, "API", "NestJS", "accounting (PROPUESTO)")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Hechos de los dominios y tablas contables")
  Rel(panel, api, "Bearer")
  Rel(api, db, "Por negocio")
```

```mermaid
C4Component
  title Contabilidad — componentes (PROPUESTO)
  Container_Boundary(api, "API") {
    Component(exp, "ExportService", "Servicio", "Libros del mes en CSV")
    Component(post, "PostingService", "Servicio", "Regla a asiento")
    Component(per, "PeriodService", "Servicio", "Cierre")
    Component(led, "LedgerQuery", "Consulta", "Mayor y sumas y saldos")
  }
  Rel(post, per, "período abierto")
  Rel(led, post, "")
```

## 23. Arquitectura backend

| Componente | Estado |
|---|---|
| Módulo de contabilidad | No existe (PROPUESTO) |
| `Deuda`, `CuentaCorriente`, `AplicacionPago` | Schema sin código |
| `DeudaCobro` en caja | Tipo sin origen; total siempre 0 |
| `RECEIVABLES_VIEW` | Permiso sin endpoint (`role-catalog.ts`) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

Ninguna API contable.

### 24.2 PROPUESTO

| Método | Ruta | Permiso | Decisión |
|---|---|---|---|
| GET | `/contabilidad/exportar?mes=&libro=` | `ACCOUNTING_VIEW` | D-ACC-01 |
| GET | `/clientes/:id/deuda` | `RECEIVABLES_VIEW` | D-ACC-04 — EXISTENTE; suma las deudas anteriores (OR-B4-081) |
| GET | `/cuenta-corriente` | `RECEIVABLES_VIEW` | OR-B4-081 — EXISTENTE |
| POST | `/cuenta-corriente/:clienteId/cobros` | `PAYMENTS_REGISTER` | OR-B4-081 — EXISTENTE |
| POST | `/cuenta-corriente/:clienteId/deudas`, `/deudas/:deudaId/anular` | `RECEIVABLES_MANAGE` | OR-B4-081 — EXISTENTE |
| GET | `/cuenta-corriente/:clienteId`, `/cuenta-corriente/configuracion` | `RECEIVABLES_VIEW` | OR-B4-082 — SSD-CTA-001 |
| PUT | `/cuenta-corriente/configuracion`, `/cuenta-corriente/:clienteId/credito` | `RECEIVABLES_MANAGE` | OR-B4-082 — SSD-CTA-001 |
| POST | `/cuenta-corriente/:clienteId/acuerdos`, `/acuerdos/:acuerdoId/anular` | `RECEIVABLES_MANAGE` | OR-B4-082 — SSD-CTA-001 |
| GET, PUT | `/contabilidad/plan` | `ACCOUNTING_MANAGE` | D-ACC-02 |
| GET | `/contabilidad/asientos`, `/mayor` | `ACCOUNTING_VIEW` | D-ACC-03 |
| POST | `/contabilidad/periodos/:mes/cerrar`, `/reabrir` | `ACCOUNTING_CLOSE` | D-ACC-05 |

## 25. Eventos de dominio e integración

Consume (PROPUESTO): `SalesSaleRecognized`, `SalesPaymentRegistered`, `SalesSaleVoided`, `SalesSaleReturned`, `PaymentsRefundCompleted`, movimientos de caja, compra recibida, `PagoProveedor`, `FISCAL_DOCUMENT_AUTHORIZED`. Publica: `JOURNAL_ENTRY_POSTED`, `JOURNAL_ENTRY_REVERSED`, `PERIOD_CLOSED`. Mientras no exista el outbox de D2, en lote diario leyendo tablas (como D-SAL-11 C).

## 26. Arquitectura frontend

No hay pantallas (EXISTENTE). Las de §27 son PROPUESTAS, con el marco `panel-layout`.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Cont["Panel · Contabilidad (PROPUESTO)"]
    V01["ACC-V01 Para el contador"]
    V02["ACC-V02 Plan de cuentas"]
    V03["ACC-V03 Asientos y mayor"]
    V04["ACC-V04 Cierre del mes"]
  end
  CLI["Clientes"] -. "deuda (D-ACC-04)" .-> V01
  V01 --> V04
  V02 --> V03
  V03 --> V04
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["ACC-V01"] --> B["Elegir mes"]
  B --> C{"¿Mes cerrado?"}
  C -- No --> D["Aviso: puede cambiar"]
  C -- Sí --> E["Descargar libros"]
  D --> E
```

### 27.3 User journey

```mermaid
journey
  title Fin de mes con el contador
  section Preparar
    Revisa ventas sin comprobante: 3: Dueño
    Cierra el mes: 4: Dueño
  section Entregar
    Descarga ventas, compras y caja: 5: Dueño
    El contador importa los archivos: 4: Contador
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["ACC-V01 Para el contador"]
    M["Mes"] --> L["Libros: ventas, compras, cobros, pagos, caja"] --> D["Descargar"]
  end
  D -- "GET /contabilidad/exportar" --> API["API"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> MesAbierto
  MesAbierto --> MesCerrado: cerrar
  MesCerrado --> MesAbierto: reabrir con motivo
  MesAbierto --> Descargando
  MesCerrado --> Descargando
```

### ACC-V01 — Para el contador (PROPUESTO)

| Atributo | Especificación |
|---|---|
| KPIs | Vendido neto, comprado, cobrado, pagado a proveedores del mes |
| Acciones | Descargar cada libro o todos |
| Permiso | `ACCOUNTING_VIEW` |

### ACC-V02 — Plan de cuentas (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Plan modelo editable; reglas de imputación |
| Permiso | `ACCOUNTING_MANAGE` |

### ACC-V03 — Asientos y mayor (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Asientos con su hecho de origen; mayor; sumas y saldos |
| Marco | Listado con detalle 7/5 |

### ACC-V04 — Cierre del mes (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Chequeos previos (ventas sin comprobante, asientos en borrador, caja sin cerrar) |
| Acciones | Cerrar, reabrir con motivo |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Proceso PI `ACC.CIERRE` (caso: mes; de abierto a cerrado y exportado).

### 28.B Contrato canónico

`tenant_id` = negocio; `result` = `CERRADO`, `REABIERTO`, `EXPORTADO`; sin montos en el evento.

### 28.C Análisis

- Días entre fin de mes y cierre.
- Hechos sin regla de imputación.

### 28.D Data Mining

Ninguno.

### 28.E Process Mining

Conformidad: ningún hecho confirmado sin asiento después del cierre.

### 28.F Visualización

ACC-V04.

### 28.G Gobierno de datos

Conservación según la ley (plazo a confirmar con el contador); exportaciones con datos de clientes solo para quien tiene el permiso.

## 29. Seguridad y aislamiento multi-tenant

Tablas con `businessId` y RLS; el contador externo con un rol de solo lectura y por negocio (D-ACC-07); las exportaciones quedan en la auditoría.

## 30. Integridad transaccional y concurrencia

Un hecho, un asiento (índice único por origen); el cierre bloquea el período en una transacción; las reversas referencian el asiento original.

## 31. Auditoría y trazabilidad

Cada asiento referencia su hecho de origen; cierre, reapertura y exportación quedan en la auditoría del negocio (PROPUESTO).

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Hechos sin asiento | PROPUESTO |
| Atraso del lote diario | PROPUESTO |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-ACC-01 | Exportación de un mes | Menos de 30 s para 10.000 operaciones (PROPUESTO) |
| NFR-ACC-02 | Cuadre | Siempre debe = haber |
| NFR-ACC-03 | Coherencia | Totales iguales a Reportes para el mismo período |

## 34. Testing y estrategia QA

No hay pruebas contables (EXISTENTE). PROPUESTO: cuadre de asientos, idempotencia por hecho, cierre y reapertura, exportaciones contra Reportes.

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-ACC-01 | El vendido neto exportado coincide con Reportes |
| UAT-ACC-02 | Un hecho repetido genera un solo asiento |
| UAT-ACC-03 | Un período cerrado no acepta asientos |
| UAT-ACC-04 | La deuda de un cliente es la suma de sus ventas con saldo |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| Retirar `Deuda`, `CuentaCorriente`, `AplicacionPago` (D-ACC-04) | Sí (borrar tablas vacías, verificando en producción que no tengan filas) | Sin código que las use |
| Tablas contables | Sí, aditiva | — |
| Datos fiscales en `Compra` (D-ACC-08) | Sí, en Compras | Requiere su propia decisión en SSD-PROC-001 |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-ACC-01 | Construir contabilidad completa que el contador no usa | D-ACC-01 (exportar primero) |
| R-ACC-02 | Tablas sin uso que alguien llena a medias | D-ACC-04 |
| R-ACC-03 | Sin costo de lo vendido no hay margen contable | Valorización de stock en INV (pendiente) |
| R-ACC-04 | Las compras no tienen IVA discriminado para el libro | D-ACC-08 |

### 37.2 Decisiones

Heredadas: ADR-013, ADR-015; D-SAL-11 C.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC) (las de Contabilidad, a validar con el contador). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-ACC-01 | ¿Por dónde empezar? | Exportaciones mensuales para el contador (ventas, compras, cobros, pagos, caja) | Contabilidad general completa | Nada todavía | **A — APROBADA 2026-12-28** |
| D-ACC-02 | ¿Qué plan de cuentas? | Plan modelo para comercio minorista, editable por el contador | En blanco | — | **A — APROBADA 2026-12-28** |
| D-ACC-03 | ¿Cómo nacen los asientos? | Automáticos desde hechos confirmados: lote diario leyendo tablas y, con el outbox de D2, por evento | Carga manual | Solo exportación | **A — APROBADA 2026-12-28** |
| D-ACC-04 | ¿Qué hacemos con la cuenta corriente sin código? | Retirar `Deuda`, `CuentaCorriente`, `AplicacionPago` y `DeudaCobro`, y mostrar la deuda del cliente como la suma de sus ventas con saldo | Implementar una cuenta corriente con límite | Dejarlas | **A — APROBADA 2026-12-28** |
| D-ACC-05 | ¿Cierre de período? | Mensual, con bloqueo y reapertura con motivo por el Owner | Sin cierre | — | **A — APROBADA 2026-12-28** |
| D-ACC-06 | ¿Moneda? | Solo pesos | Varias monedas | — | **A — APROBADA 2026-12-28** |
| D-ACC-07 | ¿Quién accede? | Owner y un rol de solo lectura para el contador externo | Solo el Owner, que le manda los archivos | — | **A — APROBADA 2026-12-28** |
| D-ACC-08 | ¿Se cargan los datos fiscales de la factura de compra? | Sí: tipo, punto de venta, número e IVA discriminado, en Compras | No | — | **A — APROBADA 2026-12-28** (decisión de Compras; acá solo se pide) |
| D-ACC-09 | ¿En qué formato se exporta? | CSV genérico documentado primero | Integración directa con un sistema contable | — | **A — APROBADA 2026-12-28** |

### 37.3 Libro de compras y asiento desde la factura del proveedor (diseño, 2026-12-28)

Estado: **DISEÑO PROPUESTO**, sin código. Lo pidió el Owner al cargar una factura A de Delinter («extraer el precio unitario de los productos y demás valores para registrar en los libros mayores»). No adelanta la cuenta corriente del proveedor (SSD-PROC-DOC-001 §37.4, enero).

**Qué existe hoy (AS-IS verificado en el código, rama del PR #756):**

| Dato | Dónde | Estado |
|---|---|---|
| Tipo, letra, punto de venta, número, fecha, vencimiento, total, CAE | `DocumentoProveedor` | EXISTENTE |
| Vencimiento del CAE, impuestos internos y percepciones (un total cada uno) | `DocumentoProveedor.caeVencimiento`, `impuestosInternos`, `percepciones` | PR #756 |
| Cantidad y costo por unidad de cada renglón (costo según condición de IVA, con impuestos internos) | `CompraItem.costoUnitario` | EXISTENTE |
| Alícuota de IVA de cada renglón | Solo viaja en la carga (`alicuotaIva`), no se guarda | FALTA |
| IVA discriminado por alícuota y neto gravado | No se guarda | FALTA (D-ACC-08) |
| Percepciones por tipo (IVA, IIBB y jurisdicción) | Un solo total | FALTA |
| Plan de cuentas, asientos, mayor | No existe | PROPUESTO (§18 a §21) |

**Paso 1, con D-ACC-01 y D-ACC-09 (exportación, sin asientos):** libro de compras mensual en CSV, una fila por documento del proveedor: fecha, tipo y letra, punto de venta y número, CUIT y razón social del proveedor, CAE y su vencimiento, neto gravado por alícuota (21, 10,5, 27), IVA por alícuota, no gravado o exento, impuestos internos, percepciones por tipo y total. Los totales coinciden con «A pagar» y con Reportes (BR-ACC-006). Para llenarlo, `DocumentoProveedor` guarda por alícuota el neto y el IVA que dice el pie, y las percepciones por tipo; la IA ya los lee de la foto y la persona los confirma.

**Paso 2, con D-ACC-03 (asiento automático, cuando exista el plan de cuentas de D-ACC-02):**

| Cuenta del plan modelo | Debe | Haber | Regla |
|---|---|---|---|
| Mercaderías | Neto + impuestos internos (RI) o neto + IVA + impuestos internos (monotributo) | | Lo mismo que entra al costo (D-DOC-03) |
| IVA crédito fiscal | IVA discriminado | | Solo responsable inscripto |
| Percepciones de IVA a computar | Percepción de IVA | | Por tipo |
| Percepciones de IIBB a computar | Percepción de IIBB, por jurisdicción | | Por tipo |
| Proveedores | | Total del documento | La factura fija la deuda (D-DOC-17) |

Si no llegó todo (D-DOC-08), lo que no llegó queda en Proveedores y no entra a Mercaderías hasta la nota de crédito. La nota de crédito hace el asiento inverso. El asiento nace solo de un documento confirmado y nunca se edita: se revierte (BR-ACC-003/004).

**Preguntas para el Owner y su contador (Q-ACC-10 a 12, sin decidir):**

| ID | Pregunta | Sugerida |
|---|---|---|
| Q-ACC-10 | ¿Guardamos el IVA por alícuota y las percepciones por tipo en el documento del proveedor? | Sí: sin eso no hay libro de compras ni IVA crédito fiscal |
| Q-ACC-11 | Un monotributista, ¿lleva igual el libro de compras? | Sí, sin la columna de IVA crédito; lo pide el contador para el control de categoría |
| Q-ACC-12 | Cuando la factura trae los impuestos internos solo en el pie, ¿se reparten por importe neto de cada renglón? | Sí (es lo que hace hoy el PR #756, como propuesta) |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-ACC-001 | ADR-015 | P-ACC-02 | `/contabilidad/plan` | ACC-V02 | PROPUESTO |
| BR-ACC-002..004 | v0.1 | P-ACC-02, 04 | `/contabilidad/asientos` | ACC-V03 | PROPUESTO |
| BR-ACC-005 | v0.1 | P-ACC-03 | `/periodos/:mes/cerrar` | ACC-V04 | PROPUESTO |
| BR-ACC-006 | OR-B4-036 | P-ACC-01 | `/contabilidad/exportar` | ACC-V01 | PROPUESTO |
| BR-ACC-007 | SAL | P-ACC-05 | `/clientes/:id/deuda` | — | `p9-3-reportes` (saldo, A verificar) |

## 39. Diagramas de secuencia

### 39.1 Exportar el mes

```mermaid
sequenceDiagram
  actor O as Owner
  participant A as API
  participant DB as PostgreSQL
  O->>A: exportar marzo, libro ventas
  A->>A: permiso y mes
  A->>DB: ventas, pagos y reembolsos de marzo
  A-->>O: CSV con totales iguales a Reportes
```

### 39.2 Asiento desde un hecho

```mermaid
sequenceDiagram
  participant L as Lote diario
  participant R as Reglas
  participant DB as PostgreSQL
  L->>DB: hechos confirmados sin asiento
  L->>R: regla por tipo de hecho
  alt hay regla
    R->>DB: asiento cuadrado
  else no hay regla
    R->>DB: borrador para el contador
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-ACC-001-bpmn/ACC-exportacion-mensual.bpmn`](SSD-ACC-001-bpmn/ACC-exportacion-mensual.bpmn) | P-ACC-01 y 03: cierre y exportación | Owner, Sistema, Contador | TO-BE conceptual |
| [`SSD-ACC-001-bpmn/ACC-asiento-automatico.bpmn`](SSD-ACC-001-bpmn/ACC-asiento-automatico.bpmn) | P-ACC-02 y 04: asiento y reversa | Sistema, Contador | TO-BE conceptual |
