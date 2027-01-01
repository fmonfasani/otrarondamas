# SSD-FIN-001 — Finanzas: ingresos y egresos, estados financieros y valuación

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el código de `main`, con ruta y línea), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión del Owner o de su contador) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, cargas de datos en producción, merges ni despliegues: cada incremento va en su propio PR y cada carga de datos lleva su backup y el sí del Owner. Las reglas contables, fiscales y de valuación requieren la revisión del contador antes de implementarse. Los montos de los ejemplos son inventados, salvo los valores de referencia de mercado, que llevan fuente y fecha.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-FIN-001 |
| Versión | 0.2, 2027-01-01 |
| Estado | **DRAFT**. Decisiones D-FIN-01..16 **APROBADAS** por el Owner el 2027-01-01 (una por una en el hilo de la tarea, 16:59 a 18:27 UTC; §37.2). Ninguna implementada |
| Dominio | Finanzas del negocio: Tesorería (ingresos, egresos, cuentas de fondos), Estados financieros e indicadores, Valuación. Control de gestión (presupuesto, centros de costo) queda como fase posterior |
| Pedido del Owner | 2027-01-01 13:34 (hora de Buenos Aires): «módulos de ingresos y egresos conectados a lo que entra y sale en efectivo o dinero… sustento contable para poder hacer las valuaciones… balance, EERR, flujos de caja, valuaciones», coherente con `ssd-modulo` y `panel-layout` |
| Disparador | Cargar las ventas históricas de Otra Ronda Más (177 días de totales diarios del cuaderno de caja, ya transcriptos en la PC del Owner). Hoy Wapsell no tiene dónde guardar un total de ventas sin productos (§11.9) |
| Marco que desarrolla | WPS-SPEC-FIN-001 (`CANONICAL/08-ACCOUNTING-FINANCE-CONTROLLING-AND-VALUATION-SPEC.md`, DRAFT 2026-11-13): este SSD es el «Finance / Treasury» y el «Financial Reporting & Valuation» que su §14 pide |
| Depende de | SSD-ACC-001 v0.3 (Contabilidad, D-ACC-01..09 aprobadas 2026-12-28), SPEC-CASH-001 (Caja), SPEC-SAL-001 (Ventas), SPEC-PAY-001 (Pagos), SSD-PROC-001 y SSD-PROC-DOC-001 (Compras y documentos del proveedor), SSD-CTA-001 (cuenta corriente), SPEC-INV-001 (costo y stock), SPEC-RPT-001 (Reportes), SPEC-PI-001 (Process Intelligence), WPS-SPEC-TAX-001 (fiscal) |
| Patrón | Skill `ssd-modulo` (40 secciones) y skill `panel-layout` v1.3 para las vistas |
| AS-IS verificado | `origin/main` `6b90783` (merge del PR #870), 2026-12-31 18:36 -03 |
| Normas consultadas | RT 54 FACPCE (Norma Unificada Argentina de Contabilidad, t.o. RT 59) y su Informe 27 de modelos; CCyC arts. 320 y 322; Ley 19.550; Ley 27.349; RG AFIP 4597/2019; datos de Damodaran (NYU Stern) de enero de 2026 (§37.4) |
| BPMN | [`SSD-FIN-001-bpmn/`](SSD-FIN-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2027-01-01 | Primera versión: AS-IS de todo el dinero que entra y sale, diseño de Tesorería, Estados financieros y Valuación, 14 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones D-FIN-01..16 |
| 0.2 | 2027-01-01 | El Owner decide las 16: A en todas salvo D-FIN-07 **B** (costo de lo vendido a costo de reposición) y D-FIN-16 **C** (Finanzas solo para el Owner, sin permisos nuevos). Se ajustan BR-FIN-024, BR-FIN-031, §6, §20, §24, §26, §27 y §29 |

## 2. Resumen ejecutivo

Finanzas responde tres preguntas del dueño, en este orden:

1. **¿Cuánta plata entró y salió, y dónde está?** Ingresos y egresos de todas las formas de cobro y pago, no solo del efectivo, con cada egreso en una categoría (alquiler, luz, sueldos, mercadería).
2. **¿Gano o pierdo plata?** Estado de resultados con el costo de lo vendido, el balance (lo que tengo y lo que debo) y el flujo de efectivo.
3. **¿Cuánto vale mi negocio?** Una valuación explicada, con su método, sus supuestos y un rango, calculada sobre números que tienen respaldo contable.

Analogía: hoy Wapsell es una caja registradora muy buena que sabe exactamente cuánto efectivo debería haber en el cajón. Lo que falta es la libreta del contador: qué plata está en el banco o en Mercado Pago, en qué se gastó, cuánto costó lo que se vendió y cuánto queda de ganancia.

Dónde está hoy (verificado en `6b90783`):
- **Solo el efectivo tiene saldo.** La caja calcula el efectivo esperado con precisión (`cash-register.service.ts:852-870`). Los cobros por transferencia, QR, tarjeta y Mercado Pago quedan como `Pago` y no «aterrizan» en ninguna cuenta: no hay banco, billetera ni liquidación de tarjetas (§11.2).
- **Los gastos no tienen categoría.** Un `Gasto` es un monto y un texto libre (`register-movement.dto.ts:16`). No hay gastos pagados fuera de la caja (alquiler por transferencia, por ejemplo).
- **No hay costo de lo vendido.** Cada salida de stock guarda su costo unitario (`MovimientoStock.costoUnitario`), pero nadie lo suma. Sin eso no hay margen ni resultado.
- **No hay contabilidad.** SSD-ACC-001 aprobó el plan de cuentas, los asientos automáticos y el cierre mensual, pero no hay nada programado.
- **No hay dónde cargar ventas anteriores a Wapsell.** Una venta exige productos y caja abierta.

La propuesta, en fases que se pueden usar solas (§36):

| Fase | Qué gana el dueño | Depende de |
|---|---|---|
| F1 | Categorías en los gastos de caja y carga de ventas anteriores (los 177 días de Otra Ronda Más) | D-FIN-01, 02, 03 |
| F2 | Cuentas de fondos: banco, Mercado Pago, tarjetas; ingresos y egresos fuera de la caja; transferencias entre cuentas; gastos fijos | D-FIN-04, 05, 06 |
| F3 | Estado de resultados de gestión: ventas, costo de lo vendido, margen, gastos por categoría, resultado; indicadores | D-FIN-07, 08 |
| F4 | Con los asientos de SSD-ACC-001: balance, estado de resultados contable, evolución del patrimonio y flujo de efectivo | D-ACC-02/03, D-FIN-09, 10 |
| F5 | Valuación del negocio en USD con tres métodos y un rango | D-FIN-11..14 |
| F6 | Ajuste por inflación (RT 54) y, después, presupuesto y centros de costo | D-FIN-15, 16 |

## 3. Contexto del negocio

El primer usuario es Otra Ronda Más: un comercio de barrio (bebidas, almacén, kiosco) con una caja, venta al mostrador y por pedidos, fiado en cuaderno y compras a distribuidores. Su dueño quiere dos cosas que hoy no tiene: saber si el negocio gana plata mes a mes y poder decir cuánto vale con números que un contador pueda respaldar.

Lo que un comercio así necesita, según la norma argentina vigente (detalle y fuentes en §37.4):
- **RT 54** reemplazó a RT 41, RT 8, RT 9 y otras, y es obligatoria para ejercicios iniciados desde el 1/1/2025 en los consejos que la adoptaron. Un kiosco entra casi seguro como **entidad pequeña**, que puede usar simplificaciones: bienes de cambio a costo de reposición o último costo, costo de lo vendido por promedio ponderado, y flujo de efectivo sin conciliación.
- Los estados básicos son cuatro: **situación patrimonial** (balance), **resultados**, **evolución del patrimonio neto** y **flujos de efectivo** (directo o indirecto).
- El **ajuste por inflación** sigue aplicándose mientras la inflación de tres años alcance el 100 % (RT 54, párrs. 97-100). El índice FACPCE se sigue publicando (noviembre de 2026: +31,90 % interanual).
- Un **monotributista** no presenta balances ni Libro IVA Digital, pero tiene que seguir sus ingresos brutos de los últimos 12 meses para recategorizarse en febrero y agosto. Una SRL, SA o SAS sí lleva libros y presenta estados contables.

Wapsell no reemplaza al contador: le entrega todo ordenado y cuadrado, y le da al dueño la lectura de gestión todos los días.

## 4. Problema y objetivos

| ID | Problema | Objetivo | Cómo se comprueba |
|---|---|---|---|
| O-FIN-01 | Solo se ve el efectivo | Saldo de cada cuenta de fondos (caja, banco, Mercado Pago, tarjetas a cobrar) | La suma de los saldos es igual a lo cobrado menos lo pagado por cada medio (UAT-FIN-02) |
| O-FIN-02 | Los gastos son texto libre | Todo egreso tiene una categoría y, con ella, una cuenta contable y una actividad del flujo de efectivo | 100 % de los egresos nuevos con categoría (métrica FIN-M02) |
| O-FIN-03 | No se sabe si el negocio gana | Estado de resultados mensual con costo de lo vendido | El resultado cuadra con el mayor de SSD-ACC-001 (UAT-FIN-06) |
| O-FIN-04 | No hay balance ni flujo | Los cuatro estados de RT 54 desde asientos | Activo = pasivo + patrimonio neto; el flujo explica la variación del efectivo (UAT-FIN-07, 08) |
| O-FIN-05 | No se puede estimar el valor | Valuación con método, supuestos, rango y fecha, congelada | Recalcular una valuación guardada da el mismo número (UAT-FIN-10) |
| O-FIN-06 | Ventas anteriores a Wapsell sin lugar | Cargar totales diarios sin tocar stock ni caja | Los 177 días cargados suman lo mismo que la planilla (UAT-FIN-01) |
| O-FIN-07 | Nada se cuenta dos veces | Un hecho, un movimiento de fondos, un asiento | Prueba de idempotencia (BR-FIN-004) |

## 5. Alcance funcional y exclusiones

**Incluye (PROPUESTO):**
- Tesorería: cuentas de fondos, movimientos de ingreso y egreso de cualquier medio, transferencias entre cuentas propias, categorías de ingresos y egresos, gastos fijos (recurrentes), conciliación simple de saldos, aportes y retiros del dueño, préstamos como ingreso o egreso financiero.
- Carga de ventas y gastos anteriores a Wapsell (importación de totales por día).
- Costo de lo vendido desde los movimientos de stock que ya existen.
- Estados financieros: resultados de gestión (desde F3), y balance, resultados, evolución del patrimonio neto y flujo de efectivo contables (desde F4, sobre el mayor de SSD-ACC-001).
- Indicadores: margen, punto de equilibrio, capital de trabajo, liquidez, rotación de stock, días de cobro y pago, ciclo de caja, meses de caja (runway), tope de la categoría de monotributo.
- Valuación del negocio: valor patrimonial ajustado, múltiplos y flujo de fondos descontado, en USD, con escenarios y sensibilidad, congelada por fecha.

**Excluye:**
- Los libros legales y el plan de cuentas en sí (los define SSD-ACC-001; este SSD los consume).
- La factura electrónica (SPEC-BIL-001) y las declaraciones juradas (WPS-SPEC-TAX-001).
- Sueldos y cargas sociales como liquidación: solo se registra el egreso pagado.
- Conexión automática con bancos o con la API de liquidaciones de Mercado Pago (se deja prevista, D-FIN-06).
- La valuación de Wapsell como empresa SaaS (WPS-SPEC-FIN-001 §8.1 B): es otro sujeto y otro módulo.
- Presupuesto, centros de costo y asignaciones (control de gestión): fase F6, con su propio SSD.
- Recomendaciones de inversión o de precio de venta del negocio. La valuación es una estimación, no una tasación profesional (BR-FIN-030).

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso | Estado |
|---|---|---|---|
| Owner | Todo: ve los estados, carga gastos, transfiere entre cuentas, importa, valúa, configura | Rol `OWNER` (D-FIN-16 C: sin permisos nuevos) | PROPUESTO |
| Admin / Encargado | No entra a Finanzas. Sigue con Caja como hoy | — | D-FIN-16 C |
| Cajero | Sigue anotando gastos de caja, ahora con categoría | `CASH_EXPENSE` | EXISTENTE (`role-catalog.ts:66`) |
| Contador externo | Lee la contabilidad con el rol de solo lectura de D-ACC-07. Las pantallas de Finanzas son del Owner, que le exporta lo que pida | D-ACC-07 | PROPUESTO |
| Sistema | Crea movimientos de fondos desde hechos de otros dominios; calcula el costo de lo vendido; genera los gastos fijos del mes | — | PROPUESTO |

Los permisos existentes que se reutilizan: `CASH_EXPENSE`, `CASH_WITHDRAW`, `CASH_ADJUST` (caja), `PAYMENTS_REGISTER`, `RECEIVABLES_VIEW` (cobros), `PURCHASES_VIEW` (ver costos, `catalog/cost-visibility.ts:11`), `REPORTS_VIEW` (reportes). Hoy no existe ningún permiso `ACCOUNTING_*` ni `FINANCE_*` (`role-catalog.ts:52-90`), y por D-FIN-16 C no se crean: toda la API de Finanzas y Valuación exige el rol `OWNER` (como hoy la tab «Configuración · Mercado Pago y CUIT», `AppShell.tsx`, `roles: ['OWNER']`). Si más adelante el Owner quiere delegar, se agregan permisos en su propio PR.

## 7. Contexto del dominio y DDD

Finanzas es un dominio **aguas abajo** de los operativos y **al lado** de Contabilidad:

- **Tesorería** es dueña de las cuentas de fondos, de los movimientos de fondos y de sus categorías. Es la única que guarda dinero que no nació en otro dominio: un gasto de alquiler pagado por transferencia, un aporte del dueño, una cuota de un préstamo, una venta anterior a Wapsell.
- Los hechos de otros dominios (venta cobrada, pago a proveedor, cobro de cuenta corriente, reembolso) **siguen siendo de su dominio**. Tesorería los refleja como movimiento de fondos con referencia al hecho, sin poder editarlos (BR-FIN-003).
- **Contabilidad** (SSD-ACC-001) es dueña del plan de cuentas, los asientos, los períodos y el mayor. Tesorería le entrega hechos; no escribe asientos.
- **Estados financieros e indicadores** leen del mayor (F4) o, antes de tener asientos, de los hechos con reglas documentadas (F3, «de gestión»). Nunca son una segunda fuente de verdad.
- **Valuación** es una capacidad de cálculo aislada y versionada que lee estados y supuestos, y guarda instantáneas congeladas. No escribe en ningún otro lado.

Lenguaje ubicuo: «ingreso» y «egreso» son movimientos de fondos (criterio de percibido); «venta» y «gasto» son resultados (criterio de devengado). Un egreso de $ 100.000 por mercadería no es un gasto: es un cambio de plata por stock, que se vuelve costo cuando se vende. La pantalla lo explica en una línea (FIN-V02).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  SAL["Ventas"] -- "pago aprobado, anulación" --> TES["Tesorería"]
  CASH["Caja"] -- "movimientos de efectivo" --> TES
  PROC["Compras"] -- "pago a proveedor" --> TES
  CTA["Cuenta corriente"] -- "cobro de deuda" --> TES
  PAY["Pagos"] -- "cobro Mercado Pago, reembolso" --> TES
  FUL["Entregas"] -- "pago al repartidor" --> TES
  INV["Inventario"] -- "salidas con costo unitario" --> EEFF["Estados financieros"]
  TES -- "hechos de fondos" --> ACC["Contabilidad SSD-ACC-001"]
  SAL -- "venta, anulación" --> ACC
  PROC -- "documento del proveedor" --> ACC
  ACC -- "mayor" --> EEFF
  TES -- "saldos y flujo" --> EEFF
  EEFF -- "estados congelados" --> VAL["Valuación"]
  RPT["Reportes"] -. "mismas definiciones de vendido" .-> EEFF
  PI["Process Intelligence"] -. "eventos" .-> TES
```

Relaciones: Tesorería es **conformista** con cada dominio fuente (toma sus hechos como vienen); Contabilidad es **cliente-proveedor** de Tesorería (le pide hechos con categoría); Valuación es **consumidora** de Estados financieros por una interfaz publicada (el paquete de estados de un período).

## 9. Dependencias con otros dominios

| Dominio | Hecho que Finanzas usa | Estado del hecho | Riesgo |
|---|---|---|---|
| CASH | `MovimientoCaja` de los tipos `Venta`, `DeudaCobro`, `Ingreso`, `Egreso`, `Gasto`, `Retiro`, `Devolucion`, `PagoProveedor`, `PagoRepartidor` | EXISTENTE (§11.1) | `tipo` es texto libre sin CHECK (`schema.prisma:1205`); una sola caja por negocio (`schema.prisma:135`) |
| SAL / PAY | `Pago` aprobado con `medio` | EXISTENTE (`migrations/20261218030000_pago_medio_tarjeta/migration.sql:6`) | `Pago.comision` nunca se escribe (§11.7) |
| PROC | `PagoProveedor` con `medio` EFECTIVO / TRANSFERENCIA / CHEQUE / OTRO; `DocumentoProveedor` con IVA por alícuota | EXISTENTE | Solo EFECTIVO crea movimiento de caja (`purchases.service.ts:1006-1040`) |
| CTA | `CobroDeudaAnterior`, cobros de ventas fiadas | EXISTENTE (OR-B4-081) | `medio` es texto libre en `CobroDeudaAnterior` |
| INV | `MovimientoStock.costoUnitario` de cada salida | EXISTENTE (promedio ponderado, `catalog/product-cost.ts:26-45, 72-77`) | Nadie lo suma; lotes sin costo |
| ACC | Plan de cuentas, asientos, períodos, mayor | PROPUESTO (SSD-ACC-001 v0.3, aprobado sin código) | F4 espera a ACC |
| RPT | Definición de vendido y neto (`reports.service.ts:157-159`) | EXISTENTE | BR-ACC-006: las mismas definiciones |
| BIL / TAX | IVA débito fiscal de las ventas | PROPUESTO / no existe | Sin alícuota en `Producto` ni en `VentaItem` (§11.8) |

**Inconsistencia detectada (no se corrige acá):** SSD-ACC-001 §2, §11 y D-ACC-04 dicen que `DeudaCobro` «siempre da 0» y proponen retirarlo junto con la cuenta corriente. Desde OR-B4-081 (PR #868) y OR-B4-082 (PR #870) `DeudaCobro` se escribe (`cuenta-corriente.service.ts:513`) y la cuenta corriente tiene código. D-ACC-04 quedó superada por OR-B4-081/082 en la parte de cuenta corriente: hay que refrescar el AS-IS de SSD-ACC-001 en su propio PR (D-FIN-10).

## 10. Glosario

| Término | Significado |
|---|---|
| Cuenta de fondos | Lugar donde está la plata: la caja del local, un banco, la billetera de Mercado Pago, lo que las tarjetas van a depositar |
| Movimiento de fondos | Entrada o salida de plata de una cuenta de fondos, con fecha, medio, categoría y origen |
| Categoría (concepto) | Para qué entró o salió la plata: venta, alquiler, luz, sueldos, impuestos, aporte del dueño. Cada categoría apunta a una cuenta contable y a una actividad del flujo de efectivo |
| Transferencia interna | Pasar plata de una cuenta propia a otra (depositar el efectivo en el banco). No es ingreso ni egreso |
| Percibido / devengado | Percibido: cuando entra o sale la plata (flujo de efectivo). Devengado: cuando se gana o se consume (estado de resultados) |
| CMV | Costo de la mercadería vendida: lo que costó lo que se vendió |
| Resultado bruto | Ventas netas menos CMV |
| EBITDA | Resultado antes de intereses, impuestos, amortizaciones y depreciaciones. Indicador de gestión, no subtotal contable (WPS-SPEC-FIN-001 §6.2) |
| Gasto fijo | Egreso que se repite cada mes (alquiler, internet, contador) |
| Runway (meses de caja) | Cuántos meses alcanza la plata disponible si el negocio sigue perdiendo lo mismo |
| Valor patrimonial ajustado | Lo que tengo menos lo que debo, con el stock y los bienes a valor actual |
| DCF | Flujo de fondos descontado: el valor hoy de la plata que el negocio va a generar |
| Múltiplo | Valor de negocios comparables dividido su EBITDA o sus ventas |
| Tasa de descuento | Rendimiento que pide quien invierte, por el riesgo: tasa sin riesgo + prima de mercado + riesgo país + prima por tamaño |
| Instantánea de valuación | Valuación congelada con sus datos, supuestos, tipo de cambio y versión del método |
| RECPAM | Resultado por exposición a la inflación, del ajuste por inflación contable |

## 11. Procesos AS-IS

### 11.1 Caja: lo único con saldo (EXISTENTE)

| Tipo de `MovimientoCaja` | Dónde se escribe | Entra / sale | Categoría |
|---|---|---|---|
| `Venta` | `sales/sales.service.ts:963-975`, solo si `medio === 'efectivo'` | Entra | No tiene |
| `DeudaCobro` | `cuenta-corriente/cuenta-corriente.service.ts:513`, cobro en efectivo de una deuda anterior | Entra | No tiene |
| `Ingreso` (manual) | `cash-register.service.ts:448`; DTO `register-movement.dto.ts:16` | Entra | Texto libre |
| `Gasto`, `Egreso`, `Retiro` (manuales) | Mismo lugar; descripción obligatoria de 3 letras o más | Sale | Texto libre |
| Reversión de un manual | `cash-register.service.ts:594-609` (`revierteMovimientoId`) | Opuesto | — |
| `Devolucion` | `sales.service.ts:871` (anulación); `devoluciones.service.ts:669, 813, 947` | Sale | No tiene |
| `PagoProveedor` | `purchases/purchases.service.ts:1033`, solo EFECTIVO | Sale | No tiene |
| `PagoRepartidor` | `orders/deliveries.service.ts:474`, solo efectivo | Sale | No tiene |

El efectivo esperado del arqueo es monto inicial + `Venta` + `DeudaCobro` + `Ingreso` − (`Gasto`, `Retiro`, `Egreso`, `Devolucion`, `PagoProveedor`, `PagoRepartidor`) (`cash-register.service.ts:852-870`). Los medios que no son efectivo se muestran solo como información en el arqueo y el cierre (`non-cash-summary.ts:11`).

### 11.2 Lo que no es efectivo no aterriza en ninguna cuenta (EXISTENTE)

- `Pago.medio` admite `efectivo`, `transferencia`, `QR`, `MERCADOPAGO`, `cambio`, `tarjeta_debito`, `tarjeta_credito` (CHECK en `migrations/20261218030000_pago_medio_tarjeta/migration.sql:6`). Solo el efectivo crea movimiento de caja.
- El CBU y el alias del negocio son una configuración (`Empresa.configuracion.transferencia`), no una cuenta con saldo.
- No existe ningún modelo de banco, billetera ni liquidación de tarjetas. Búsqueda sin resultados de `CuentaBancaria`, `Conciliac`, `Banco` como modelo en la API y el schema.

### 11.3 Compras y proveedores (EXISTENTE)

- La deuda con el proveedor nace al recibir la mercadería (`Compra.saldo`, D-PROC-04) y se ajusta con los documentos (`purchases/supplier-documents.ts:37-76`).
- `DocumentoProveedor` guarda tipo, letra, punto de venta, número, CAE, IVA por alícuota (`DocumentoProveedorIva`) y percepciones por tipo (`DocumentoProveedorPercepcion`).
- `PagoProveedor.medio` es EFECTIVO, TRANSFERENCIA, CHEQUE u OTRO; solo EFECTIVO pasa por la caja.
- «A pagar» lista las compras con saldo (`GET /compras/a-pagar`).

### 11.4 Cuenta corriente de clientes (EXISTENTE, OR-B4-081/082)

- La deuda se calcula al vuelo: ventas confirmadas con saldo más `DeudaAnterior` menos cobros (`customers/open-debts.ts:24-75`). No se guarda un saldo.
- Cobrar reparte el monto de la deuda más vieja a la más nueva; lo que es efectivo pasa por la caja como `Venta` o `DeudaCobro`.
- Producción tiene cargadas deudas anteriores de Otra Ronda Más (cargas del 31/12 desde la PC del Owner), sin movimientos de caja.

### 11.5 Costo e inventario (EXISTENTE)

- `Producto.costo` (último costo) y `Producto.costoPromedio` (promedio ponderado móvil, ADR-DAT-009) (`schema.prisma:1600-1605`).
- Cada `MovimientoStock` guarda `costoUnitario`: la compra con su costo; la venta, los ajustes y los conteos con `valuationCost` = `costoPromedio ?? costo` (`catalog/product-cost.ts:72-77`).
- El costo de compra depende de la condición de IVA del dueño: neto de IVA si es responsable inscripto, con IVA si no (`purchases/document-loading.service.ts:142-173`).
- **No hay suma de CMV ni valor del stock en ningún lado.** `ProductMetricDto.profitMargin` está declarado y nunca se llena.

### 11.6 Reportes (EXISTENTE)

`GET /reportes/resumen` (`reports/reports.service.ts:162`) da vendido, devoluciones, neto, ticket promedio, por día, hora, canal, medio y los 10 productos más vendidos. No hay margen, ni ingresos y egresos, ni flujo. `/metrics/*` son indicadores comerciales (GMV, AOV, retención).

### 11.7 Comisiones y liquidaciones (EXISTENTE)

`Pago.comision` existe con valor 0 y **nadie la escribe**. Mercado Pago guarda el monto bruto; no hay neto, comisión ni fecha de acreditación.

### 11.8 Fiscal (EXISTENTE)

No hay alícuota de IVA en `Producto` ni en `VentaItem`, ni emisión de facturas (no hay WSFE). `Venta.estadoComprobante` queda en PENDIENTE. El IVA de compras sí está en `DocumentoProveedorIva`.

### 11.9 Ventas anteriores a Wapsell (AS-IS del pedido que originó este SSD)

- Otra Ronda Más tiene 177 días de totales de ventas del cuaderno de caja, transcriptos desde fotos a una planilla en la PC del Owner. Son montos por día, sin productos (palabras del Owner: «solo tengo anotaciones de montos»).
- Una `Venta` exige al menos un `VentaItem` con `productoId` (`schema.prisma:2424`), un usuario y, si se cobra en efectivo, la caja abierta (`sales.service.ts:966-968`, `CAJA_CERRADA`). Cargar esos días como ventas obligaría a inventar un producto y turnos de caja en el pasado, y rompería el stock y los arqueos.
- No hay ninguna tabla de totales diarios ni de ingresos históricos. `VentaContadorDiario` solo cuenta cotizaciones y cobros rechazados.

## 12. Procesos TO-BE

| ID | Proceso | Pasos | Fase | Decisión |
|---|---|---|---|---|
| P-FIN-01 | Registrar un egreso | Elegir cuenta de fondos y categoría → monto, fecha, comprobante opcional → movimiento de fondos → (F4) asiento | F1 caja, F2 resto | D-FIN-01, 04 |
| P-FIN-02 | Registrar un ingreso que no es venta | Igual, con categorías de ingreso (aporte, préstamo recibido, otros) | F2 | D-FIN-04 |
| P-FIN-03 | Reflejar hechos de otros dominios | Pago aprobado, pago a proveedor, cobro de cuenta corriente, reembolso, pago al repartidor → movimiento de fondos en la cuenta del medio, con referencia | F2 | D-FIN-05 |
| P-FIN-04 | Transferir entre cuentas propias | Depositar efectivo, acreditación de tarjetas o Mercado Pago → dos patas de una transferencia | F2 | D-FIN-06 |
| P-FIN-05 | Conciliar una cuenta | Ingresar el saldo real (extracto) → diferencia → ajuste con motivo | F2 | D-FIN-06 |
| P-FIN-06 | Gastos fijos del mes | Plantilla recurrente → el día 1 aparecen como «a pagar» → se pagan como P-FIN-01 | F2 | D-FIN-04 |
| P-FIN-07 | Importar ventas y gastos anteriores | Subir planilla → análisis fila por fila → confirmar → movimientos con origen IMPORTACION | F1 | D-FIN-02, 03 |
| P-FIN-08 | Calcular el costo de lo vendido | Salidas de stock por venta del período × costo de reposición guardado en la salida → CMV; diferencia con el costo promedio → resultado por tenencia | F3 | D-FIN-07 B |
| P-FIN-09 | Ver el estado de resultados | Período → ventas netas, CMV, gastos por categoría, resultado | F3 gestión, F4 contable | D-FIN-08 |
| P-FIN-10 | Ver balance, evolución del patrimonio y flujo de efectivo | Fecha o período → desde el mayor | F4 | D-FIN-09 |
| P-FIN-11 | Valuar el negocio | Elegir fecha de corte → calidad de datos → supuestos → tres métodos → rango → congelar | F5 | D-FIN-11..14 |
| P-FIN-12 | Ajuste por inflación | Índice FACPCE → reexpresión → RECPAM | F6 | D-FIN-15 |

```mermaid
flowchart TB
  subgraph Hechos["Hechos operativos EXISTENTES"]
    H1["Pago aprobado"]
    H2["Movimiento de caja"]
    H3["Pago a proveedor"]
    H4["Cobro de cuenta corriente"]
    H5["Salida de stock con costo"]
  end
  subgraph TES["Tesorería PROPUESTO"]
    M["Movimiento de fondos"]
    C["Cuenta de fondos"]
    K["Categoría"]
  end
  subgraph ACC["Contabilidad SSD-ACC-001"]
    A["Asiento"]
    MY["Mayor"]
  end
  subgraph EEFF["Estados e indicadores"]
    ER["Resultados"]
    BA["Balance"]
    EF["Flujo de efectivo"]
  end
  VAL["Valuación"]
  H1 --> M
  H2 --> M
  H3 --> M
  H4 --> M
  M --> C
  M --> K
  M --> A
  H5 --> A
  A --> MY
  MY --> ER
  MY --> BA
  M --> EF
  ER --> VAL
  BA --> VAL
  EF --> VAL
```

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-FIN-01 | Egreso | Persona | Movimiento de fondos de salida | PROPUESTO |
| P-FIN-01.1 | Gasto de caja con categoría | Cajero en Caja | `MovimientoCaja` con categoría | PROPUESTO (F1) |
| P-FIN-02 | Ingreso no comercial | Persona | Movimiento de fondos de entrada | PROPUESTO |
| P-FIN-03 | Reflejo de hechos | Sistema | Movimiento de fondos con referencia | PROPUESTO |
| P-FIN-04 | Transferencia interna | Persona | Dos patas enlazadas | PROPUESTO |
| P-FIN-05 | Conciliación | Persona | Saldo confirmado o ajuste | PROPUESTO |
| P-FIN-06 | Gastos fijos | Calendario | Egresos pendientes del mes | PROPUESTO |
| P-FIN-07 | Importación histórica | Owner | Movimientos de origen IMPORTACION | PROPUESTO |
| P-FIN-08 | CMV | Consulta o lote diario | Costo del período | PROPUESTO |
| P-FIN-09 | Resultados | Consulta | Estado del período | PROPUESTO |
| P-FIN-10 | Balance, EEPN, flujo | Consulta | Estados | PROPUESTO (F4) |
| P-FIN-11 | Valuación | Owner | Instantánea congelada | PROPUESTO (F5) |
| P-FIN-12 | Ajuste por inflación | Cierre | Estados en moneda homogénea | PROPUESTO (F6) |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos y excepciones |
|---|---|---|---|---|
| CU-FIN-01 | Anotar el pago de la luz por transferencia | Owner | Cuenta Banco, categoría Servicios, $ 48.300, 05/01 → saldo del banco baja | Sin saldo suficiente: se permite y avisa (BR-FIN-012) |
| CU-FIN-02 | El cajero saca $ 5.000 para hielo | Cajero | Gasto de caja con categoría Insumos | Sin categoría: «Otros gastos» y queda para revisar (D-FIN-01) |
| CU-FIN-03 | Depositar el efectivo del fin de semana | Owner | Transferencia Caja → Banco $ 300.000 | Caja cerrada: la pata de caja se hace como `Retiro` con referencia (D-FIN-06) |
| CU-FIN-04 | Mercado Pago acreditó lo del día | Owner | Transferencia MP → Banco con comisión | La comisión va como egreso Comisiones (BR-FIN-015) |
| CU-FIN-05 | Cargar los 177 días del cuaderno | Owner | Sube planilla, revisa, confirma → 177 ingresos de origen IMPORTACION | Día repetido: se rechaza la fila (BR-FIN-021) |
| CU-FIN-06 | ¿Cuánto gané en enero? | Owner | Estado de resultados de enero | Stock sin costo: aviso y el CMV queda incompleto (BR-FIN-025) |
| CU-FIN-07 | ¿Cuánto vale mi negocio? | Owner | Valuación al 31/01 con rango en USD | Menos de 6 meses de datos: solo valor patrimonial (BR-FIN-031) |
| CU-FIN-08 | Alquiler todos los 10 | Owner | Gasto fijo mensual | Cambia el monto: se edita la plantilla, no los pagos pasados |
| CU-FIN-09 | El dueño pone plata de su bolsillo | Owner | Ingreso categoría Aporte del dueño | No es venta ni ingreso del resultado (BR-FIN-008) |
| CU-FIN-10 | El contador pide el mes | Contador | Descarga movimientos y estados (con D-ACC-01) | Mes abierto: aviso |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-FIN-01 | Como dueño quiero ver cuánta plata tengo en cada lugar | Dado que cobré $ 10.000 por QR y $ 5.000 en efectivo, cuando abro Cuentas, entonces Mercado Pago muestra + $ 10.000 y Caja + $ 5.000 |
| HU-FIN-02 | Como cajero quiero elegir para qué saqué plata | El formulario de gasto de caja pide categoría; la lista es corta (las 8 más usadas primero) |
| HU-FIN-03 | Como dueño quiero cargar mis ventas viejas sin romper el stock | Después de importar, el stock y los arqueos no cambian; Resultados muestra esos días marcados «importado» |
| HU-FIN-04 | Como dueño quiero saber si gano plata | Resultados muestra ventas netas, CMV, margen bruto, gastos por categoría y resultado, con la comparación del mes anterior |
| HU-FIN-05 | Como dueño quiero no olvidarme de los gastos fijos | El día 1 aparecen los del mes como «a pagar»; pagarlos es un toque |
| HU-FIN-06 | Como contador quiero que todo cuadre | Activo = pasivo + patrimonio neto; el flujo explica la diferencia de efectivo entre dos fechas |
| HU-FIN-07 | Como dueño quiero un valor defendible | La valuación muestra método, supuestos, tipo de cambio y fuente, rango bajo, base y alto, y qué datos faltan |
| HU-FIN-08 | Como monotributista quiero saber si me paso de categoría | Aviso cuando los ingresos de 12 meses superan el 80 % del tope que configuré (D-FIN-08) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-FIN-001 | Todo movimiento de fondos pertenece a una cuenta de fondos y a una categoría | Este SSD | PROPUESTO |
| BR-FIN-002 | La caja del local es una cuenta de fondos; sus movimientos siguen naciendo en Caja y su saldo sigue saliendo del arqueo | SPEC-CASH-001 | PROPUESTO (D-FIN-05) |
| BR-FIN-003 | Un movimiento que refleja un hecho de otro dominio no se edita en Finanzas; se corrige en su origen (anulación, reversión) | WPS-SPEC-FIN-001 §2.1 | PROPUESTO |
| BR-FIN-004 | Un hecho, un movimiento: único por `origen` + `origenId` + `pata` | O-FIN-07 | PROPUESTO |
| BR-FIN-005 | Un movimiento confirmado no se borra; se revierte con otro de signo opuesto y motivo | BR-ACC-003, D-CASH-08 | PROPUESTO |
| BR-FIN-006 | Una transferencia interna tiene dos patas del mismo monto y no cuenta como ingreso ni egreso en ningún estado | WPS-SPEC-FIN-001 §6.3 | PROPUESTO |
| BR-FIN-007 | El cobro con tarjeta entra a «Tarjetas a cobrar»; pasa al banco con la acreditación, neto de comisión | Este SSD | PROPUESTO (D-FIN-06) |
| BR-FIN-008 | Aportes y retiros del dueño son movimientos de patrimonio: no son ingreso ni gasto del resultado | RT 54 (EEPN) | PROPUESTO |
| BR-FIN-009 | El `Retiro` de caja se clasifica: retiro del dueño o transferencia a otra cuenta propia | Este SSD | PROPUESTO (D-FIN-01) |
| BR-FIN-010 | El pago a un proveedor de mercadería es un egreso de fondos pero no un gasto del resultado: el gasto es el CMV | RT 54 | PROPUESTO |
| BR-FIN-011 | Cada categoría tiene tipo (ingreso o egreso), cuenta contable del plan de SSD-ACC-001 y actividad del flujo (operativa, inversión, financiación, ninguna) | RT 54, D-ACC-02 | PROPUESTO |
| BR-FIN-012 | Una cuenta de fondos puede quedar en negativo solo si es banco con descubierto habilitado; la caja no (el arqueo manda) | Este SSD | PROPUESTO (D-FIN-04) |
| BR-FIN-013 | Solo pesos; el tipo de cambio se usa solo en la valuación y se guarda con fuente y fecha | D-ACC-06, WPS-SPEC-FIN-001 §4.3 | PROPUESTO |
| BR-FIN-014 | La fecha del movimiento es la del dinero; la fecha de carga queda aparte | WPS-SPEC-FIN-001 §5 | PROPUESTO |
| BR-FIN-015 | Las comisiones de Mercado Pago y tarjetas son egreso en la categoría Comisiones y gasto de comercialización | Este SSD | PROPUESTO |
| BR-FIN-016 | Un gasto fijo genera un pendiente por mes; pagarlo crea el egreso; no pagarlo no crea nada | Este SSD | PROPUESTO |
| BR-FIN-017 | Un período contable cerrado (D-ACC-05) no acepta movimientos con fecha dentro de él | D-ACC-05 | PROPUESTO |
| BR-FIN-020 | La importación histórica crea movimientos de origen IMPORTACION en una cuenta «Ventas anteriores a Wapsell», sin caja, sin stock y sin cliente | D-FIN-02 | PROPUESTO |
| BR-FIN-021 | Un día con ventas importadas no puede tener ventas de Wapsell del mismo canal; si las tiene, la fila se rechaza | D-FIN-03 | PROPUESTO |
| BR-FIN-022 | Los montos importados se marcan «importado» en todos los estados y reportes | WPS-SPEC-FIN-001 §6.5 | PROPUESTO |
| BR-FIN-023 | Reportes y Finanzas usan la misma definición de vendido neto (vendido − devoluciones) | BR-ACC-006, `reports.service.ts:157-159` | PROPUESTO |
| BR-FIN-024 | CMV = Σ cantidad × costo de reposición de cada salida de stock por venta del período, menos las devoluciones que reingresan. El costo de reposición es el último costo de compra del producto (`Producto.costo`) en el momento de la venta, que el dueño puede corregir a mano; se guarda en la salida (`MovimientoStock.costoReposicion`, columna nueva) para que no cambie después | RT 54 párrs. 291-294 y 302 | PROPUESTO (D-FIN-07 B) |
| BR-FIN-024b | La diferencia entre el costo de reposición y el costo promedio de lo vendido (`MovimientoStock.costoUnitario`, que sigue igual) es resultado por tenencia de bienes de cambio y va en «Resultados financieros y por tenencia» (cuenta 6.3) | RT 54 | PROPUESTO (D-FIN-07 B) |
| BR-FIN-025 | Si algún producto vendido no tiene costo, el estado de resultados lo dice y muestra el porcentaje de ventas sin costo | WPS-SPEC-FIN-001 §6.5 | PROPUESTO |
| BR-FIN-026 | Para las ventas importadas sin productos, el CMV se estima con el margen bruto configurado, marcado «estimado» (RT 54 párr. 302) | D-FIN-03 | PROPUESTO |
| BR-FIN-027 | Los estados contables salen del mayor; los de gestión de F3 dicen en el encabezado «de gestión, sin asientos» | WPS-SPEC-FIN-001 §2.4 | PROPUESTO |
| BR-FIN-028 | El balance cuadra: activo = pasivo + patrimonio neto | RT 54 | PROPUESTO |
| BR-FIN-029 | El flujo de efectivo explica la variación de efectivo y equivalentes; las transferencias internas no cuentan | RT 54, WPS-SPEC-FIN-001 §6.3 | PROPUESTO |
| BR-FIN-030 | Toda valuación muestra: fecha, métodos, supuestos, tipo de cambio con fuente, rango, sensibilidad, datos faltantes y versión del método, y el aviso de que es una estimación | WPS-SPEC-FIN-001 §8.3 | PROPUESTO |
| BR-FIN-031 | Con menos de 6 meses de datos (de Wapsell o importados, marcados como tales) o con más de 30 % de ventas sin costo, solo se ofrece valor patrimonial ajustado | Este SSD | PROPUESTO (D-FIN-13 A) |
| BR-FIN-032 | Una valuación guardada no cambia: se recalcula como otra nueva | WPS-SPEC-FIN-001 §8.4 | PROPUESTO |
| BR-FIN-033 | Ningún dato de un negocio entra en la valuación ni en los estados de otro, ni en los parámetros de mercado compartidos | WPS-SPEC-FIN-001 §1 | PROPUESTO |
| BR-FIN-034 | Los parámetros de mercado (tasa sin riesgo, prima de mercado, riesgo país, múltiplos) son de plataforma, con fuente y fecha, y el Owner puede cambiarlos en su valuación | Este SSD | PROPUESTO (D-FIN-12) |

## 17. Validaciones y excepciones

| Situación | Respuesta | Código | Estado |
|---|---|---|---|
| Monto ≤ 0 | Rechazo | `FIN_MONTO_INVALIDO` | PROPUESTO |
| Categoría de tipo equivocado (ingreso en un egreso) | Rechazo | `FIN_CATEGORIA_TIPO` | PROPUESTO |
| Cuenta de fondos inactiva | Rechazo | `FIN_CUENTA_INACTIVA` | PROPUESTO |
| Transferencia a la misma cuenta | Rechazo | `FIN_TRANSFERENCIA_MISMA_CUENTA` | PROPUESTO |
| Fecha en un período cerrado | Rechazo con el primer período abierto sugerido | `FIN_PERIODO_CERRADO` | PROPUESTO |
| Fecha futura de más de 1 día | Rechazo | `FIN_FECHA_FUTURA` | PROPUESTO |
| Reintento con la misma clave | Devuelve el primero | — | PROPUESTO (BR-FIN-004) |
| Editar un movimiento de origen de otro dominio | Rechazo, con el enlace al origen | `FIN_MOVIMIENTO_DE_ORIGEN` | PROPUESTO |
| Fila importada con día ya cargado | Fila rechazada en el análisis | `FIN_IMPORT_DIA_DUPLICADO` | PROPUESTO |
| Fila importada con día con ventas de Wapsell | Fila rechazada | `FIN_IMPORT_DIA_CON_VENTAS` | PROPUESTO |
| Importación de más de 3.660 filas | Rechazo (10 años de días) | `FIN_IMPORT_DEMASIADAS_FILAS` | PROPUESTO |
| Valuación con datos insuficientes | Solo métodos permitidos, con motivo | `VAL_DATOS_INSUFICIENTES` | PROPUESTO |
| Tasa de descuento ≤ crecimiento perpetuo | Rechazo del escenario | `VAL_TASA_MENOR_CRECIMIENTO` | PROPUESTO |
| Sin permiso | 403 | — | PROPUESTO |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class CuentaFondos {
    id
    nombre
    tipo
    activa
    permiteNegativo
    cuentaContable
  }
  class CategoriaFondos {
    id
    nombre
    tipo
    actividadFlujo
    cuentaContable
    sistema
  }
  class MovimientoFondos {
    id
    fecha
    monto
    sentido
    origen
    origenId
    pata
    estado
    comprobante
  }
  class TransferenciaInterna {
    id
    fecha
    monto
    comision
  }
  class GastoFijo {
    id
    descripcion
    montoEstimado
    diaDelMes
    activo
  }
  class Conciliacion {
    id
    fecha
    saldoReal
    saldoSistema
    diferencia
  }
  class ImportacionFondos {
    id
    archivo
    filas
    estado
  }
  class InstantaneaValuacion {
    id
    fechaCorte
    metodoVersion
    valorBajo
    valorBase
    valorAlto
    moneda
    tipoCambio
  }
  CuentaFondos "1" --> "*" MovimientoFondos
  CategoriaFondos "1" --> "*" MovimientoFondos
  TransferenciaInterna "1" --> "2" MovimientoFondos
  GastoFijo "1" --> "*" MovimientoFondos
  CuentaFondos "1" --> "*" Conciliacion
  ImportacionFondos "1" --> "*" MovimientoFondos
```

Agregados (todos PROPUESTOS):
- **CuentaFondos** con sus conciliaciones. Invariante: el saldo es la suma de sus movimientos confirmados; la caja del local toma su saldo del arqueo (BR-FIN-002).
- **MovimientoFondos**: raíz propia; las dos patas de una transferencia se crean en la misma transacción.
- **CategoriaFondos**: catálogo por negocio con las del sistema (no borrables) y las propias.
- **GastoFijo**: plantilla.
- **ImportacionFondos**: lote con su análisis y sus filas.
- **InstantaneaValuacion**: inmutable, con sus insumos serializados.

## 19. Modelo de datos conceptual y lógico

### 19.1 Qué se reutiliza (EXISTENTE)

`Caja`, `AperturaCaja`, `ArqueoCaja`, `CierreCaja`, `MovimientoCaja` (Caja); `Pago` (Ventas y Pagos); `PagoProveedor`, `Compra`, `DocumentoProveedor*` (Compras); `DeudaAnterior`, `CobroDeudaAnterior` (cuenta corriente); `MovimientoStock.costoUnitario`, `Producto.costoPromedio` (Inventario); `Reembolso` (Devoluciones).

### 19.2 Qué se propone (PROPUESTO, todas con `businessId` y RLS `negocio`)

| Tabla | Para qué | Fase |
|---|---|---|
| `CategoriaFondos` | Catálogo de categorías de ingreso y egreso | F1 |
| `MovimientoCaja.categoriaId` (columna nueva, nullable) | Categoría del gasto de caja | F1 |
| `MovimientoStock.costoReposicion` (columna nueva, nullable) | Costo de reposición en el momento de la venta (D-FIN-07 B) | F3 |
| `CuentaFondos` | Caja, banco, billetera, tarjetas a cobrar, ventas anteriores | F1 (solo «Ventas anteriores») / F2 |
| `MovimientoFondos` | Todo ingreso y egreso que no es un `MovimientoCaja`, y el reflejo de los hechos no efectivo | F1 (importados) / F2 |
| `ImportacionFondos` | Lote de importación | F1 |
| `TransferenciaInterna` | Enlaza las dos patas | F2 |
| `GastoFijo` | Plantilla recurrente | F2 |
| `ConciliacionFondos` | Saldo real contra sistema | F2 |
| `ParametroMercado` (plataforma, sin `businessId`) | Tasa sin riesgo, prima, riesgo país, múltiplos, con fuente y fecha | F5 |
| `InstantaneaValuacion` | Valuación congelada | F5 |
| `IndiceInflacion` (plataforma) | Índice FACPCE mensual | F6 |

El plan de cuentas, los asientos y los períodos son de SSD-ACC-001 (`Cuenta`, `Asiento`, `LineaDeAsiento`, `Periodo`, `ReglaDeImputacion`). Finanzas solo guarda la referencia `cuentaContableId` en `CuentaFondos` y `CategoriaFondos`.

**Por qué el efectivo no se duplica en `MovimientoFondos` (D-FIN-05 A):** la caja ya tiene sus movimientos, su arqueo y su integridad probada (219 suites B4). Copiarlos a otra tabla crea dos verdades. La vista de Finanzas une `MovimientoCaja` (cuenta «Caja del local») y `MovimientoFondos` (el resto) en una consulta (`FundsLedgerQuery`).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  EMPRESA ||--o{ CUENTA_FONDOS : tiene
  EMPRESA ||--o{ CATEGORIA_FONDOS : tiene
  CUENTA_FONDOS ||--o{ MOVIMIENTO_FONDOS : registra
  CATEGORIA_FONDOS ||--o{ MOVIMIENTO_FONDOS : clasifica
  CATEGORIA_FONDOS ||--o{ MOVIMIENTO_CAJA : "clasifica, columna nueva"
  TRANSFERENCIA_INTERNA ||--|{ MOVIMIENTO_FONDOS : "dos patas"
  GASTO_FIJO ||--o{ MOVIMIENTO_FONDOS : genera
  IMPORTACION_FONDOS ||--o{ MOVIMIENTO_FONDOS : crea
  CUENTA_FONDOS ||--o{ CONCILIACION_FONDOS : concilia
  EMPRESA ||--o{ INSTANTANEA_VALUACION : valua
  PARAMETRO_MERCADO ||--o{ INSTANTANEA_VALUACION : "usado en"
  CUENTA_FONDOS {
    uuid id PK
    uuid businessId FK
    string nombre
    string tipo "CAJA, BANCO, BILLETERA, TARJETAS_A_COBRAR, VENTAS_ANTERIORES, OTRA"
    boolean activa
    boolean permiteNegativo
    uuid cuentaContableId "FK a Cuenta de ACC, nullable"
    timestamp createdAt
  }
  CATEGORIA_FONDOS {
    uuid id PK
    uuid businessId FK
    string nombre
    string tipo "INGRESO, EGRESO"
    string actividadFlujo "OPERATIVA, INVERSION, FINANCIACION, NINGUNA"
    string efectoResultado "INGRESO, GASTO, COSTO, PATRIMONIO, NINGUNO"
    uuid cuentaContableId "nullable"
    boolean sistema
    boolean activa
  }
  MOVIMIENTO_FONDOS {
    uuid id PK
    uuid businessId FK
    uuid cuentaFondosId FK
    uuid categoriaId FK
    date fecha
    decimal monto "18,2, positivo"
    string sentido "ENTRA, SALE"
    string origen "MANUAL, PAGO, PAGO_PROVEEDOR, COBRO_CC, REEMBOLSO, TRANSFERENCIA, GASTO_FIJO, IMPORTACION, AJUSTE, REVERSION"
    uuid origenId "nullable"
    string pata "nullable"
    string estado "CONFIRMADO, REVERTIDO"
    uuid revierteId "nullable, unico"
    string descripcion
    string comprobante "nullable"
    uuid usuarioId
    string idempotencyKey "unico por negocio"
    timestamp createdAt
  }
  TRANSFERENCIA_INTERNA {
    uuid id PK
    uuid businessId FK
    uuid salidaId FK
    uuid entradaId FK
    decimal comision "18,2"
  }
  GASTO_FIJO {
    uuid id PK
    uuid businessId FK
    uuid categoriaId FK
    uuid cuentaFondosId FK
    string descripcion
    decimal montoEstimado
    int diaDelMes
    boolean activo
  }
  IMPORTACION_FONDOS {
    uuid id PK
    uuid businessId FK
    string archivoHash
    int filas
    int aceptadas
    string estado "ANALIZADA, CONFIRMADA, DESHECHA"
    uuid usuarioId
  }
  CONCILIACION_FONDOS {
    uuid id PK
    uuid businessId FK
    uuid cuentaFondosId FK
    date fecha
    decimal saldoReal
    decimal saldoSistema
    decimal diferencia
    uuid ajusteId "nullable"
  }
  INSTANTANEA_VALUACION {
    uuid id PK
    uuid businessId FK
    date fechaCorte
    string metodoVersion
    json insumos
    json supuestos
    json resultados
    decimal valorBajo
    decimal valorBase
    decimal valorAlto
    string moneda "USD"
    decimal tipoCambio
    string fuenteTipoCambio
    string calidadDatos "ALTA, MEDIA, BAJA"
    uuid usuarioId
    timestamp createdAt
  }
  PARAMETRO_MERCADO {
    uuid id PK
    string clave
    decimal valor
    string fuente
    date fechaDato
    timestamp vigenteDesde
  }
```

Diccionario de decisiones de columna:

| Campo | Regla | Estado |
|---|---|---|
| `MovimientoFondos.monto` | Decimal(18,2), siempre positivo; el sentido lo da `sentido` | PROPUESTO |
| `MovimientoFondos.(businessId, origen, origenId, pata)` | Único: un hecho, un movimiento por pata (BR-FIN-004) | PROPUESTO |
| `MovimientoFondos.(businessId, idempotencyKey)` | Único, como `Pago` y `MovimientoCaja` | PROPUESTO |
| `MovimientoFondos.revierteId` | Único: se revierte una sola vez (como `MovimientoCaja.revierteMovimientoId`) | PROPUESTO |
| `MovimientoCaja.categoriaId` | Nullable; obligatorio en el DTO para `Gasto`, `Egreso`, `Ingreso`, `Retiro` nuevos; los automáticos toman la categoría del sistema por tipo | PROPUESTO (D-FIN-01) |
| `CategoriaFondos.sistema` | Las del sistema no se borran ni cambian de tipo (§20.1) | PROPUESTO |
| `CuentaFondos` tipo CAJA | Una por `Caja` existente; su saldo es el del último arqueo o el esperado | PROPUESTO |
| `MovimientoStock.costoReposicion` (columna nueva, nullable, Decimal(18,4)) | En cada salida por venta guarda el `Producto.costo` de ese momento; las salidas anteriores quedan en null y usan `costoUnitario` con aviso | PROPUESTO (D-FIN-07 B, F3) |

### 20.1 Categorías del sistema (PROPUESTO, a validar con el contador)

| Categoría | Tipo | Efecto en resultados | Flujo | Cuenta del plan modelo (§37.5) | Origen automático |
|---|---|---|---|---|---|
| Ventas | INGRESO | INGRESO | OPERATIVA | 4.1 | `Pago` aprobado, `Venta` de caja |
| Cobro de cuenta corriente | INGRESO | NINGUNO (baja el crédito) | OPERATIVA | 1.1.03.01 | `DeudaCobro`, cobro CC |
| Ventas anteriores a Wapsell | INGRESO | INGRESO | OPERATIVA | 4.1 | Importación |
| Otros ingresos | INGRESO | INGRESO | OPERATIVA | 4.9 | Manual |
| Aporte del dueño | INGRESO | PATRIMONIO | FINANCIACION | 3.1 | Manual |
| Préstamo recibido | INGRESO | NINGUNO (pasivo) | FINANCIACION | 2.1.02 | Manual |
| Pago a proveedores | EGRESO | NINGUNO (baja la deuda; el costo es el CMV) | OPERATIVA | 2.1.01 | `PagoProveedor` |
| Devoluciones a clientes | EGRESO | INGRESO negativo | OPERATIVA | 4.2 | `Devolucion`, reembolso |
| Pago al repartidor | EGRESO | GASTO | OPERATIVA | 5.2 | `PagoRepartidor` |
| Alquiler | EGRESO | GASTO | OPERATIVA | 5.3 | Manual / gasto fijo |
| Servicios (luz, agua, gas, internet) | EGRESO | GASTO | OPERATIVA | 5.3 | Manual / gasto fijo |
| Sueldos y cargas sociales | EGRESO | GASTO | OPERATIVA | 5.3 | Manual |
| Impuestos y tasas | EGRESO | GASTO | OPERATIVA | 5.4 o 2.1.03 | Manual |
| Comisiones de cobro (Mercado Pago, tarjetas) | EGRESO | GASTO | OPERATIVA | 5.2 | Transferencia con comisión |
| Fletes y envíos | EGRESO | GASTO | OPERATIVA | 5.2 | Manual |
| Insumos y limpieza | EGRESO | GASTO | OPERATIVA | 5.4 | Manual |
| Honorarios (contador) | EGRESO | GASTO | OPERATIVA | 5.3 | Manual / gasto fijo |
| Compra de equipos (heladera, mobiliario) | EGRESO | NINGUNO (bien de uso) | INVERSION | 1.2.01 | Manual |
| Retiro del dueño | EGRESO | PATRIMONIO | FINANCIACION | 3.4 | `Retiro` de caja clasificado |
| Pago de préstamo | EGRESO | NINGUNO (capital) / GASTO (intereses) | FINANCIACION / OPERATIVA | 2.1.02 / 6.1 | Manual, con dos importes |
| Otros gastos | EGRESO | GASTO | OPERATIVA | 5.4 | Por defecto, a revisar |
| Ajuste de conciliación | INGRESO / EGRESO | GASTO u INGRESO | OPERATIVA | 6.x | Conciliación |

## 21. Estados y transiciones

### 21.1 Movimiento de fondos (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> CONFIRMADO: registrar o reflejar un hecho
  CONFIRMADO --> REVERTIDO: reversión con motivo
  REVERTIDO --> [*]
  CONFIRMADO --> [*]
```

| Transición | Actor | Condición | Efectos | Evento |
|---|---|---|---|---|
| → CONFIRMADO (manual) | Owner | Cuenta activa, categoría del tipo correcto, período abierto | Saldo de la cuenta | `FinanceMovementRecorded` |
| → CONFIRMADO (reflejo) | Sistema | Hecho confirmado en su dominio | Saldo | `FinanceMovementMirrored` |
| CONFIRMADO → REVERTIDO | Owner (manual) o sistema (origen anulado) | Período abierto; no revertido antes | Movimiento opuesto; saldo vuelve | `FinanceMovementReversed` |

### 21.2 Gasto fijo del mes (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: llega el mes
  PENDIENTE --> PAGADO: se registra el egreso
  PENDIENTE --> OMITIDO: el dueño lo saltea este mes
  PAGADO --> [*]
  OMITIDO --> [*]
```

### 21.3 Importación (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> ANALIZADA: subir planilla
  ANALIZADA --> CONFIRMADA: confirmar filas válidas
  ANALIZADA --> [*]: descartar
  CONFIRMADA --> DESHECHA: deshacer el lote, período abierto
  DESHECHA --> [*]
  CONFIRMADA --> [*]
```

### 21.4 Instantánea de valuación (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> BORRADOR: nueva valuación
  BORRADOR --> BORRADOR: cambiar supuestos
  BORRADOR --> CONGELADA: guardar
  CONGELADA --> ARCHIVADA: el dueño la archiva
  CONGELADA --> [*]
  ARCHIVADA --> [*]
```

Una instantánea CONGELADA es inmutable (BR-FIN-032). El borrador no se guarda en la base: vive en el cliente y el servidor recalcula en cada cambio.

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Finanzas: contexto
  Person(owner, "Owner")
  Person(cajero, "Cajero")
  Person(cont, "Contador externo")
  System(sys, "Wapsell", "Panel y API")
  System_Ext(mp, "Mercado Pago", "Cobros")
  System_Ext(banco, "Banco", "Extracto, sin conexión en F2")
  System_Ext(src, "Fuentes de mercado", "Damodaran, FACPCE, BCRA")
  Rel(owner, sys, "Registra, importa, consulta, valúa")
  Rel(cajero, sys, "Gasto de caja con categoría")
  Rel(cont, sys, "Lee estados")
  Rel(sys, mp, "Cobros EXISTENTE")
  Rel(owner, banco, "Concilia a mano")
  Rel(src, sys, "Parámetros cargados por la plataforma")
```

```mermaid
C4Container
  title Finanzas: contenedores
  Container(panel, "Panel", "Remix", "Sección Finanzas, 14 vistas PROPUESTAS")
  Container(api, "API", "NestJS", "Módulos finance y valuation PROPUESTOS")
  ContainerDb(db, "PostgreSQL", "Prisma y RLS", "Hechos de los dominios, tablas de Tesorería y de Contabilidad")
  Container(job, "Lote diario", "NestJS timer", "Gastos fijos del mes, CMV y asientos")
  Rel(panel, api, "Bearer, por negocio")
  Rel(api, db, "Transacciones por negocio")
  Rel(job, db, "Por negocio, idempotente")
```

```mermaid
C4Component
  title Finanzas: componentes de la API, PROPUESTOS
  Container_Boundary(api, "API") {
    Component(acc, "FundsAccountsService", "Servicio", "Cuentas de fondos y saldos")
    Component(mov, "FundsMovementsService", "Servicio", "Ingresos, egresos, reversiones")
    Component(mir, "FundsMirror", "Servicio", "Refleja pagos, pagos a proveedor, cobros")
    Component(tra, "TransfersService", "Servicio", "Transferencias internas")
    Component(imp, "FundsImportService", "Servicio", "Análisis y carga de históricos")
    Component(ledq, "FundsLedgerQuery", "Consulta", "Une caja y fondos")
    Component(cogs, "CogsCalculator", "Consulta", "CMV desde MovimientoStock")
    Component(stm, "StatementsService", "Consulta", "Resultados, balance, EEPN, flujo")
    Component(kpi, "FinanceKpis", "Consulta", "Indicadores")
    Component(val, "ValuationEngine", "Cálculo puro", "VPA, múltiplos, DCF, escenarios")
  }
  Rel(mir, mov, "crea")
  Rel(tra, mov, "crea dos patas")
  Rel(imp, mov, "crea en lote")
  Rel(stm, ledq, "flujo")
  Rel(stm, cogs, "CMV")
  Rel(kpi, stm, "")
  Rel(val, stm, "paquete de estados")
```

## 23. Arquitectura backend

| Componente | Carpeta | Estado |
|---|---|---|
| Módulo `finance` | `apps/api/src/finance/` | PROPUESTO |
| Módulo `valuation` | `apps/api/src/valuation/`, con `engine/` de funciones puras sin Prisma | PROPUESTO |
| Reflejo de hechos | Llamadas dentro de la transacción del hecho (pagos, pago a proveedor, cobro CC), como hoy la caja en `sales.service.ts:963` | PROPUESTO (D-FIN-05) |
| Categoría en gastos de caja | `cash-register/dto/register-movement.dto.ts` (campo `categoriaId`) y `cash-register.service.ts:448` | PROPUESTO (F1) |
| Lote diario | Timer como los 10 existentes, por negocio, idempotente | PROPUESTO |
| Reglas de imputación | En SSD-ACC-001 (`PostingService`); Finanzas le pasa `categoria.cuentaContableId` | PROPUESTO |

Principios: el motor de valuación es una función pura `valuar(insumos, supuestos, version) → resultados`, probada con casos fijos; los servicios de estados son consultas sin escritura; toda escritura de fondos pasa por `FundsMovementsService` con `idempotencyKey`.

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE (que Finanzas lee)

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/caja/...` movimientos, arqueos, cierres | `CASH_VIEW` |
| POST | `/caja/movimientos` (tipos `Ingreso`, `Egreso`, `Gasto`, `Retiro`) | `CASH_EXPENSE` / `CASH_WITHDRAW` |
| GET | `/reportes/resumen` | `REPORTS_VIEW` |
| GET | `/compras/a-pagar` | `PURCHASES_VIEW` |
| GET | `/cuenta-corriente` | `RECEIVABLES_VIEW` |

### 24.2 PROPUESTO

| Método | Ruta | Permiso | Fase |
|---|---|---|---|
| GET | `/finanzas/categorias` | `OWNER` o `CASH_EXPENSE` | F1 |
| POST, PATCH | `/finanzas/categorias`, `/finanzas/categorias/:id` | `OWNER` | F1 |
| POST | `/caja/movimientos` con `categoriaId` | como hoy | F1 |
| POST | `/finanzas/importaciones` (analizar) | `OWNER` | F1 |
| POST | `/finanzas/importaciones/:id/confirmar`, `/deshacer` | `OWNER` | F1 |
| GET | `/finanzas/cuentas` (con saldos) | `OWNER` | F2 |
| POST, PATCH | `/finanzas/cuentas`, `/finanzas/cuentas/:id` | `OWNER` | F2 |
| GET | `/finanzas/movimientos?desde&hasta&cuenta&categoria&origen&page` | `OWNER` | F2 |
| POST | `/finanzas/movimientos` | `OWNER` | F2 |
| POST | `/finanzas/movimientos/:id/revertir` | `OWNER` | F2 |
| POST | `/finanzas/transferencias` | `OWNER` | F2 |
| POST | `/finanzas/cuentas/:id/conciliaciones` | `OWNER` | F2 |
| GET, POST, PATCH | `/finanzas/gastos-fijos`, `/finanzas/gastos-fijos/:id`, `/finanzas/gastos-fijos/pendientes` | `OWNER` | F2 |
| GET | `/finanzas/resultados?desde&hasta&comparar` | `OWNER` | F3 |
| GET | `/finanzas/indicadores?hasta` | `OWNER` | F3 |
| GET | `/finanzas/balance?fecha`, `/finanzas/flujo?desde&hasta&metodo`, `/finanzas/patrimonio?desde&hasta` | `OWNER` | F4 |
| POST | `/valuacion/calcular` (sin guardar) | `OWNER` | F5 |
| POST | `/valuacion/instantaneas` (congelar) | `OWNER` | F5 |
| GET | `/valuacion/instantaneas`, `/valuacion/instantaneas/:id` | `OWNER` | F5 |
| GET | `/valuacion/parametros` | `OWNER` | F5 |

### 24.3 DTOs principales (PROPUESTO)

```ts
// POST /finanzas/movimientos
interface RegistrarMovimientoDto {
  cuentaFondosId: string;      // uuid, cuenta activa del negocio
  categoriaId: string;         // uuid, tipo coherente con sentido
  sentido: 'ENTRA' | 'SALE';
  monto: number;               // > 0, 2 decimales
  fecha: string;               // YYYY-MM-DD, no futura, período abierto
  descripcion?: string;        // 0..200
  comprobante?: string;        // 0..60, número o referencia
  gastoFijoId?: string;        // si paga un pendiente
  idempotencyKey: string;      // 8..64
}

// POST /finanzas/transferencias
interface TransferenciaDto {
  desdeCuentaId: string;
  haciaCuentaId: string;       // distinta de la de origen
  monto: number;               // lo que sale
  comision?: number;           // >= 0, lo que no llega; va a Comisiones de cobro
  fecha: string;
  idempotencyKey: string;
}

// POST /finanzas/importaciones  (multipart: archivo .xlsx o .csv)
// Columnas: fecha (YYYY-MM-DD), tipo (VENTA | GASTO), monto, medio (opcional), categoria (opcional para GASTO), nota (opcional)
interface AnalisisImportacion {
  importacionId: string;
  filas: number;
  aceptadas: number;
  rechazadas: Array<{ fila: number; codigo: string; mensaje: string }>;
  totales: { ventas: number; gastos: number; desde: string; hasta: string; dias: number };
}

// GET /finanzas/resultados
interface EstadoResultados {
  desde: string; hasta: string; base: 'GESTION' | 'CONTABLE';
  ventasBrutas: number; devoluciones: number; ventasNetas: number;
  ventasImportadas: number;            // incluido en ventasNetas, marcado
  cmv: number; cmvEstimado: number;    // la parte estimada por margen (BR-FIN-026)
  porcentajeVentasSinCosto: number;
  resultadoBruto: number; margenBruto: number;
  gastos: Array<{ categoriaId: string; nombre: string; monto: number }>;
  resultadoOperativo: number;
  resultadoTenencia: number;          // reposición − promedio de lo vendido (BR-FIN-024b)
  resultadosFinancieros: number;
  resultadoNeto: number;
  ebitda: number;
  comparado?: Omit<EstadoResultados, 'comparado'>;
  avisos: string[];
}

// POST /valuacion/calcular
interface SupuestosValuacion {
  fechaCorte: string;
  moneda: 'USD';
  tipoCambio: { valor: number; fuente: string; fecha: string };
  metodos: Array<'VPA' | 'MULTIPLOS' | 'DCF'>;
  vpa?: { ajustesActivos: Array<{ rubro: string; monto: number; motivo: string }>; contingencias: number };
  multiplos?: { evEbitda: number; evVentas: number; descuentoTamano: number; fuente: string };
  dcf?: {
    anios: 5;
    crecimientoVentas: number[];       // por año
    margenEbitda: number[];
    capexPorcentaje: number; capitalTrabajoPorcentaje: number; impuestoTasa: number;
    tasaSinRiesgo: number; primaMercado: number; riesgoPais: number; primaTamano: number; betaDesapalancado: number;
    crecimientoPerpetuo: number;
  };
  deudaNeta: number;                   // del balance: deudas financieras − efectivo
}
```

Errores: los códigos de §17, con el formato de error de la API (`{ statusCode, code, message }`).

## 25. Eventos de dominio e integración

| Evento | Cuándo | Consumidores |
|---|---|---|
| `FinanceMovementRecorded` | Alta manual | ACC (asiento), PI |
| `FinanceMovementMirrored` | Reflejo de un hecho | ACC, PI |
| `FinanceMovementReversed` | Reversión | ACC (reversa), PI |
| `FinanceTransferCompleted` | Transferencia interna | ACC, PI |
| `FinanceReconciliationRecorded` | Conciliación con o sin diferencia | PI |
| `FinanceRecurringExpenseDue` | Pendiente del mes | Avisos, PI |
| `FinanceImportConfirmed` / `FinanceImportUndone` | Lote histórico | ACC, PI, auditoría |
| `ValuationSnapshotFrozen` | Instantánea guardada | PI, auditoría |

Mientras no exista el outbox de D2 (`ProcessOutbox`), Contabilidad lee los movimientos en lote diario como D-ACC-03 A, por `createdAt` y clave única, igual que D-SAL-11 C. Cuando exista, los eventos van por outbox en la misma transacción que el movimiento.

## 26. Arquitectura frontend

- **EXISTENTE:** la sección Caja (`_business.panel.caja*.tsx`), con el formulario de movimiento manual en `components/panel/CashParts.tsx:269` (por defecto `Gasto`); Reportes (`_business.panel.reportes.tsx`); A pagar (`_business.panel.compras_.a-pagar.tsx`); Cuenta corriente (`_business.panel.clientes_.cuenta-corriente*.tsx`). No hay nada de Finanzas.
- **PROPUESTO:** una sección nueva **Finanzas** en la sidebar (`AppShell.tsx`, `allGroups`), después de Caja, con estas tabs (regla 4 y §6.2 de `panel-layout`):

| Tab | Ruta | Roles | Fase |
|---|---|---|---|
| Resumen | `/panel/finanzas` (`end: true`) | OWNER | F2 |
| Movimientos | `/panel/finanzas/movimientos` | OWNER | F2 |
| Cuentas | `/panel/finanzas/cuentas` | OWNER | F2 |
| Gastos fijos | `/panel/finanzas/gastos-fijos` | OWNER | F2 |
| Resultados | `/panel/finanzas/resultados` | OWNER | F3 |
| Balance | `/panel/finanzas/balance` | OWNER | F4 |
| Flujo | `/panel/finanzas/flujo` | OWNER | F4 |
| Indicadores | `/panel/finanzas/indicadores` | OWNER | F3 |
| Valuación | `/panel/finanzas/valuacion` | OWNER | F5 |

Son 9 tabs: el límite práctico del marco lo marca Gestión de Inventario, que tiene 10. Por D-FIN-16 C la sección entera tiene `roles: ['OWNER']`: para los demás roles no aparece (regla de §6.2 de `panel-layout`).

- En F1, sin la sección todavía, la categoría aparece en el formulario de Caja y la importación se abre desde Reportes (`/panel/reportes/importar-historico`), para no crear una sección con una sola pantalla.
- Todas las vistas siguen `panel-layout` v1.3: `PageHeader` con eyebrow «Finanzas», `KpiCards` de 4 o 5, `FilterBar`, `.ws-workspace` 7/5, `Pagination`, `StatusPill`, montos con `formatMoney` en `.is-num`, fechas con `formatDateTime`, `ResultNote`, `.ws-empty`, `settle()` + `.ws-alert`. Sin hex, sin Tailwind, sin `role="status"`.

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph FIN["Panel: Finanzas PROPUESTO"]
    V01["FIN-V01 Resumen"]
    V02["FIN-V02 Movimientos"]
    V03["FIN-V03 Nuevo ingreso o egreso"]
    V04["FIN-V04 Cuentas"]
    V05["FIN-V05 Transferir"]
    V06["FIN-V06 Conciliar"]
    V07["FIN-V07 Gastos fijos"]
    V08["FIN-V08 Importar ventas y gastos anteriores"]
    V09["FIN-V09 Resultados"]
    V10["FIN-V10 Balance y patrimonio"]
    V11["FIN-V11 Flujo de efectivo"]
    V12["FIN-V12 Indicadores"]
    V13["FIN-V13 Valuaciones"]
    V14["FIN-V14 Nueva valuación"]
  end
  CAJA["Caja: movimiento manual con categoría"] -.-> V02
  V01 --> V02
  V01 --> V04
  V01 --> V09
  V02 --> V03
  V04 --> V05
  V04 --> V06
  V07 --> V03
  V09 --> V12
  V10 --> V11
  V13 --> V14
  V09 -. "detalle de una categoría" .-> V02
  RPT["Reportes"] -.-> V08
```

### 27.2 Flujo de navegación: registrar un egreso

```mermaid
flowchart LR
  A["FIN-V02 Movimientos"] --> B["Nuevo egreso"]
  B --> C["FIN-V03 drawer"]
  C --> D{"¿Válido?"}
  D -- No --> C
  D -- Sí --> E["POST /finanzas/movimientos"]
  E --> F{"¿Período abierto?"}
  F -- No --> G["Error con el período sugerido"]
  F -- Sí --> H["Saldo actualizado y ResultNote"]
  H --> A
```

### 27.3 User journey: el primer mes con Finanzas

```mermaid
journey
  title Primer mes de Otra Ronda Más con Finanzas
  section Arranque
    Importa los 177 días del cuaderno: 4: Dueño
    Crea las cuentas Banco y Mercado Pago: 4: Dueño
    Carga los gastos fijos: 3: Dueño
  section Día a día
    El cajero anota gastos con categoría: 4: Cajero
    Deposita el efectivo en el banco: 4: Dueño
    Paga la luz por transferencia: 5: Dueño
  section Fin de mes
    Concilia el banco con el extracto: 3: Dueño
    Mira si ganó plata: 5: Dueño
    Guarda una valuación: 4: Dueño
```

### 27.4 Wireflow: importar ventas anteriores

```mermaid
flowchart LR
  subgraph V08["FIN-V08 Importar"]
    P1["Paso 1: bajar plantilla"] --> P2["Paso 2: subir archivo"]
    P2 --> P3["Paso 3: análisis fila por fila"]
    P3 --> P4["Paso 4: confirmar"]
  end
  P2 -- "POST /finanzas/importaciones" --> API["API"]
  P4 -- "POST /finanzas/importaciones/:id/confirmar" --> API
  API --> R["FIN-V09 Resultados con días importados marcados"]
```

### 27.5 Estados de pantalla (todas las vistas)

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Vacio: sin datos
  Cargando --> ConDatos: datos
  Cargando --> ErrorParcial: falla un dato secundario
  Cargando --> Error: falla el principal
  ConDatos --> Enviando: acción
  Enviando --> ConDatos: ok con ResultNote
  Enviando --> ConDatos: error con ResultNote role alert
  ErrorParcial --> ConDatos: reintentar
```

### 27.6 Secuencia: pago de la luz por transferencia

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as Panel FIN-V03
  participant A as API finance
  participant DB as PostgreSQL
  O->>P: cuenta Banco, Servicios, 48300, 05/01
  P->>P: valida monto mayor a 0, fecha, categoría
  P->>A: POST /finanzas/movimientos
  A->>A: rol OWNER, período abierto
  A->>DB: BEGIN, inserta MovimientoFondos con idempotencyKey
  DB-->>A: ok
  A->>DB: COMMIT
  A-->>P: 201 con el saldo nuevo
  P-->>O: ResultNote y saldo del banco
  Note over A,DB: el lote diario de ACC genera el asiento
```

### 27.7 Vistas

Cada vista cumple el checklist L1-L20 de `panel-layout` §8. Se detalla lo propio de cada una.

#### FIN-V01 — Resumen (PROPUESTO, F2)

| Atributo | Especificación |
|---|---|
| Objetivo | En 5 segundos: cuánta plata hay, cuánto entró y salió en el mes y si se gana |
| Proceso | P-FIN-01..09 |
| Permiso | `OWNER` |
| Entrada | Sidebar Finanzas, tab Resumen |
| Layout | `ws-page ws-page--wide`; `PageHeader` eyebrow «Finanzas», título «Finanzas», lead «Mirá cuánta plata entra, sale y queda en tu negocio.», selector de mes, acción «Nuevo egreso» |
| KPIs | Disponible total (blue); Ingresos del mes (green); Egresos del mes (red); Resultado del mes (green si ≥ 0, red si < 0; «de gestión» en F3); Gastos fijos pendientes (orange) |
| Workspace | Izquierda (7): «Ingresos y egresos por día», barras con dos series; debajo, tabla de las 8 categorías de egreso del mes. Derecha (5): saldos por cuenta con su último movimiento y «Conciliado el…» |
| Acciones | Nuevo egreso, Nuevo ingreso, Transferir |
| Vacío | «**Todavía no hay movimientos.** Aparecen cuando cobrás, pagás o anotás un gasto.» |
| Error parcial | Si falla el resultado, la tarjeta muestra `.ws-alert` y el resto sigue |
| Endpoints | `GET /finanzas/cuentas`, `GET /finanzas/movimientos?agrupado=dia`, `GET /finanzas/resultados`, `GET /finanzas/gastos-fijos/pendientes` |
| PI | `finance.screen.viewed` (telemetría de pantallas existente, `UsoPantallaDiario`) |
| Responsive | < 1024: KPIs en columna, gráfico arriba, saldos abajo |
| Aceptación | El disponible es la suma de los saldos de la derecha; cambiar el mes cambia KPIs y gráfico |

#### FIN-V02 — Movimientos (PROPUESTO, F2)

| Atributo | Especificación |
|---|---|
| Objetivo | Ver y buscar todo lo que entró y salió, de cualquier cuenta |
| Permiso | Rol `OWNER` |
| KPIs | Ingresos (green), Egresos (red), Neto (blue), Movimientos (neutral) del filtro |
| Filtros | `FilterBar`: búsqueda (descripción, comprobante), Cuenta, Categoría, Origen (Manual, Ventas, Compras, Cuenta corriente, Importado, Transferencia), rango de fechas (N-03) |
| Tabla | Fecha · Cuenta · Categoría · Descripción · Origen (`StatusPill`: Importado `muted`, Revertido `danger`, Manual `secondary`) · Monto (`+ $` verde / `- $` rojo) · «…» |
| Detalle (5) | Todos los campos, enlace al origen (venta, compra, cobro, turno de caja), quién lo registró, reversión si la hay; acción Revertir (solo manuales y del período abierto) con motivo obligatorio |
| Nota | Debajo del título, una línea: «Pagar mercadería no es un gasto: el gasto es lo que cuesta lo que vendés. Lo ves en Resultados.» |
| Endpoints | `GET /finanzas/movimientos`, `POST /finanzas/movimientos/:id/revertir` |
| Eventos | `FinanceMovementReversed` |
| Aceptación | Un movimiento de caja aparece con cuenta «Caja del local» y enlace al turno; uno reflejado de una venta no tiene Revertir |

#### FIN-V03 — Nuevo ingreso o egreso (drawer, PROPUESTO, F2; en F1 dentro de Caja)

| Atributo | Especificación |
|---|---|
| Campos | Tipo (Egreso por defecto) · Cuenta (select, la última usada) · Categoría (select con las 8 más usadas arriba) · Monto · Fecha (hoy) · Descripción · Comprobante · «Es un gasto fijo» (abre el pendiente) |
| Validaciones frontend | Monto > 0 con 2 decimales; fecha no futura; categoría del tipo elegido |
| Flujo | Acción → validación → `POST /finanzas/movimientos` → BR-FIN-001/011/012/017 → `MovimientoFondos` → 201 → cierra el drawer, `ResultNote`, refresca saldos → `FinanceMovementRecorded` |
| F1 en Caja | El formulario de `CashParts.tsx` agrega el select Categoría; «Retiro» pregunta «¿Es para vos o lo llevás al banco?» (D-FIN-01) |
| Errores | `FIN_PERIODO_CERRADO`: «Ese mes está cerrado. Usá una fecha desde el 1/2.» |
| Accesibilidad | Foco en Monto al abrir; `Esc` cierra; etiquetas en todos los campos |

#### FIN-V04 — Cuentas (PROPUESTO, F2)

| Atributo | Especificación |
|---|---|
| Objetivo | Dónde está la plata |
| KPIs | Disponible (blue), Caja (neutral), Bancos y billeteras (neutral), A acreditar de tarjetas (orange) |
| Tabla | Cuenta · Tipo · Saldo · Última conciliación · Estado (`StatusPill` Activa `success`, Inactiva `muted`) |
| Detalle | Movimientos recientes, saldo por día de los últimos 30, acciones Transferir, Conciliar, Editar, Desactivar |
| Alta | Nombre, tipo, permite negativo (solo banco), cuenta contable (solo con ACC) |
| Reglas | La «Caja del local» y «Ventas anteriores a Wapsell» son del sistema: no se borran; la caja no se concilia acá (el arqueo manda) |
| Endpoints | `GET/POST/PATCH /finanzas/cuentas` |

#### FIN-V05 — Transferir (drawer, PROPUESTO, F2)

Campos: Desde, Hacia, Monto que sale, Comisión (se muestra «Llega: $ …»), Fecha. Crea dos patas y, si hay comisión, un egreso «Comisiones de cobro» (BR-FIN-006, 015). Desde Caja del local: requiere caja abierta y crea un `Retiro` con referencia a la transferencia (D-FIN-06 A).

#### FIN-V06 — Conciliar (drawer, PROPUESTO, F2)

Campos: Fecha, Saldo real según el extracto. Muestra saldo del sistema y diferencia. Si la diferencia no es 0: «Registrar ajuste» (categoría Ajuste de conciliación, motivo obligatorio) o «Revisar movimientos» (abre FIN-V02 filtrado). Evento `FinanceReconciliationRecorded`.

#### FIN-V07 — Gastos fijos (PROPUESTO, F2)

| Atributo | Especificación |
|---|---|
| KPIs | Fijos del mes (blue), Pagados (green), Pendientes (orange), Vencidos (red) |
| Tabla | Descripción · Categoría · Día · Monto estimado · Estado del mes (`StatusPill` Pagado `success`, Pendiente `warning`, Vencido `danger`, Omitido `muted`) |
| Acciones | Pagar (abre FIN-V03 precargado), Omitir este mes, Editar plantilla |
| Aceptación | Editar el monto de la plantilla no cambia los pagos anteriores |

#### FIN-V08 — Importar ventas y gastos anteriores (PROPUESTO, F1)

| Atributo | Especificación |
|---|---|
| Objetivo | Traer los números del cuaderno sin romper stock ni caja |
| Permiso | Rol `OWNER` |
| Layout | `ws-page`; pasos 1 a 4 como en Importar mercadería (`mercaderia_.importar`) |
| Paso 1 | Bajar plantilla (fecha, tipo VENTA/GASTO, monto, medio, categoría, nota) |
| Paso 2 | Subir .xlsx o .csv, máximo 3.660 filas |
| Paso 3 | Análisis: KPIs Filas (neutral), Aceptadas (green), Rechazadas (red), Total ventas (blue); tabla de rechazadas con fila, código y mensaje; rango de fechas y días |
| Paso 4 | «Confirmar y cargar N filas». Texto antes del botón: «Esto no cambia tu stock ni tu caja. Podés deshacerlo mientras el mes esté abierto.» |
| Historial | Lotes anteriores con estado (`StatusPill` Confirmada `success`, Deshecha `muted`) y «Deshacer» |
| Endpoints | `POST /finanzas/importaciones`, `/confirmar`, `/deshacer` |
| Eventos | `FinanceImportConfirmed`, `FinanceImportUndone` |
| Aceptación | UAT-FIN-01 |

#### FIN-V09 — Resultados (PROPUESTO, F3 gestión, F4 contable)

| Atributo | Especificación |
|---|---|
| Objetivo | ¿Gano o pierdo? |
| Selectores | Período (mes, trimestre, año, rango), Comparar con (período anterior, mismo mes del año anterior) |
| Encabezado | Base: «De gestión (sin asientos)» en F3; «Contable» en F4; con ajuste por inflación en F6 |
| KPIs | Ventas netas (blue), Margen bruto % (green), Gastos (red), Resultado (green/red), EBITDA (neutral) |
| Cuerpo | Estado en formato RT 54 (Informe 27): Ingresos netos por ventas; Costo de los bienes vendidos; Resultado bruto; Gastos de comercialización; Gastos de administración; Otros gastos; Resultados financieros y por tenencia (incluye la diferencia entre costo de reposición y costo promedio, BR-FIN-024b); Resultado del período. Cada línea con el comparado y la variación |
| Avisos | Ventas sin costo (%), CMV estimado por margen (importados), meses con datos importados |
| Drill-down | Clic en una línea de gastos abre FIN-V02 filtrado; en CMV, la lista de productos vendidos con su costo |
| Exportar | CSV y PDF (con D-ACC-01) |
| Endpoints | `GET /finanzas/resultados` |

#### FIN-V10 — Balance y patrimonio (PROPUESTO, F4)

Estado de situación patrimonial a una fecha (activo corriente y no corriente, pasivo corriente y no corriente, patrimonio neto), con el comparado de la fecha anterior; pestaña interna de Evolución del patrimonio neto (aportes, retiros, resultado). Aviso si no cuadra (no debería: BR-FIN-028). Requiere el mayor de SSD-ACC-001 y un inventario valorizado (stock × costo) a la fecha.

#### FIN-V11 — Flujo de efectivo (PROPUESTO, F4)

Método directo por defecto (D-FIN-09): cobros y pagos agrupados por actividad (operativa, inversión, financiación) según la categoría, desde `FundsLedgerQuery`, con efectivo al inicio y al cierre. Pestaña «Indirecto» como control: resultado + partidas que no mueven efectivo ± variación de créditos, stock y deudas. Diferencia entre ambos = 0, si no, aviso.

#### FIN-V12 — Indicadores (PROPUESTO, F3)

| Grupo | Indicadores | Fórmula |
|---|---|---|
| Rentabilidad | Margen bruto %, margen EBITDA %, resultado / ventas | (Ventas − CMV) / Ventas; EBITDA / Ventas |
| Punto de equilibrio | Ventas necesarias por mes | Gastos fijos / margen de contribución % |
| Liquidez | Liquidez corriente, prueba ácida, capital de trabajo (F4) | AC / PC; (AC − stock) / PC; AC − PC |
| Actividad | Rotación de stock, días de stock, días de cobro, días de pago, ciclo de caja | CMV / stock promedio; 365 / rotación; créditos / ventas × 365; proveedores / compras × 365; stock + cobro − pago |
| Caja | Meses de caja (runway) | Disponible / egreso neto mensual promedio de 3 meses (solo si el neto es negativo) |
| Fiscal | Ingresos de 12 meses contra el tope de la categoría de monotributo | Σ ingresos por ventas 12 meses / tope configurado |

Cada indicador con tarjeta, tendencia de 12 meses y su definición en un `?`. Tono: los valores neutros no van en rojo (N-05).

#### FIN-V13 — Valuaciones (PROPUESTO, F5)

| Atributo | Especificación |
|---|---|
| KPIs | Última valuación base en USD (blue), Rango bajo-alto (neutral), Fecha de corte (neutral), Calidad de datos (`green`/`yellow`/`red`) |
| Tabla | Fecha de corte · Métodos · Base · Rango · Tipo de cambio · Calidad · Estado (`StatusPill` Congelada `success`, Archivada `muted`) |
| Detalle | Resultado por método, supuestos, sensibilidad, datos faltantes, el aviso de BR-FIN-030 y «Descargar PDF» |
| Acción | Nueva valuación |

#### FIN-V14 — Nueva valuación (asistente, PROPUESTO, F5)

| Paso | Contenido |
|---|---|
| 1. Fecha y datos | Fecha de corte (último mes cerrado por defecto); chequeo de calidad: meses con datos propios, % de ventas sin costo, meses importados, balance cuadrado. Con BR-FIN-031, solo VPA |
| 2. Tipo de cambio | Valor, fuente (texto y fecha), por defecto la última cotización cargada por la plataforma; el dueño puede cambiarlo (D-FIN-12) |
| 3. Valor patrimonial ajustado | Patrimonio neto del balance; ajustes: stock a costo de reposición, bienes de uso a valor actual, contingencias |
| 4. Múltiplos | EV/EBITDA y EV/Ventas de referencia con fuente y fecha; descuento por tamaño y liquidez (por defecto 30 %, D-FIN-13); EBITDA de los últimos 12 meses |
| 5. Flujo descontado | 5 años: crecimiento de ventas, margen EBITDA, inversión, capital de trabajo, impuesto; tasa = tasa sin riesgo + beta × prima de mercado + riesgo país + prima por tamaño; crecimiento perpetuo; valor de la empresa y del patrimonio (menos deuda neta) |
| 6. Resultado | Cada método con su valor; rango bajo / base / alto; gráfico de barras por método; tabla de sensibilidad tasa × crecimiento; «Guardar valuación» (congela) |
| Reglas | BR-FIN-030..034; `VAL_TASA_MENOR_CRECIMIENTO` |
| Endpoints | `POST /valuacion/calcular` (en cada cambio, con debounce), `POST /valuacion/instantaneas` |
| Evento | `ValuationSnapshotFrozen` |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura de eventos

Procesos PI:
- `FIN.EGRESO`: caso = movimiento; actividades: registrado, (revertido).
- `FIN.GASTO_FIJO`: caso = gasto fijo × mes; actividades: pendiente, pagado u omitido, vencido.
- `FIN.CONCILIACION`: caso = cuenta × mes; actividades: movimientos, conciliada, ajuste.
- `FIN.IMPORTACION`: caso = lote; analizada, confirmada, deshecha.
- `FIN.VALUACION`: caso = instantánea; borrador, congelada, archivada.
- `FIN.CIERRE_MES` (compartido con `ACC.CIERRE`): caso = mes; gastos fijos resueltos, cuentas conciliadas, período cerrado.

### 28.B Contrato canónico

| Campo | Valor |
|---|---|
| `tenant_id` | `businessId` |
| `process_id` / `process_version` | `FIN.EGRESO` / `1` |
| `process_instance_id` | id del caso |
| `activity_id` | `registrado`, `revertido`, `pagado`, … |
| `event_id` | uuid, único |
| `entity_type` / `entity_id` | `MovimientoFondos` / id |
| `previous_state` / `current_state` | del §21 |
| `occurred_at` | fecha del dinero; `recorded_at` = `createdAt` |
| `actor_id` | usuario o `system` |
| `correlation_id` | el hecho de origen (venta, compra, lote) |
| `causation_id` | el evento que lo causó |
| `result` | `OK`, `REVERTIDO`, `DIFERENCIA` |
| `source` | `finance` |

Los eventos PI no llevan montos ni descripciones (como ACC §28.B); los montos viven en las tablas. Se distinguen: eventos de dominio (§25), eventos de proceso (este contrato), logs técnicos (Nest) y métricas de infraestructura (Prometheus).

### 28.C Casos de análisis

Generales de `ssd-modulo`, más:
- Días entre el vencimiento de un gasto fijo y su pago.
- Cuentas que pasan más de 30 días sin conciliar.
- Diferencias de conciliación por cuenta y su frecuencia.
- Porcentaje de egresos en «Otros gastos» (categorización pobre).
- Días entre el cobro con tarjeta o Mercado Pago y su acreditación.
- Meses cerrados con gastos fijos pendientes.

### 28.D Data Mining

- **Anomalías de gastos:** un egreso de una categoría muy por encima de su historia (z-score por categoría y mes). Alerta sobre el proceso, nunca sobre la persona que lo cargó (antecedente D-CASH-20).
- **Patrones:** estacionalidad de ventas y gastos para proponer el presupuesto (F6).
- **Predicción:** flujo de caja de las próximas 8 semanas desde la historia y los gastos fijos, con intervalo, marcado como estimación. Requiere 6 meses de datos.
- Asociaciones entre gastos y ventas no se presentan como causa.

### 28.E Process Mining

Conformidad de `FIN.CIERRE_MES` contra el BPMN `FIN-cierre-mensual`: meses cerrados sin conciliar, gastos fijos sin resolver, importaciones deshechas después del cierre (no debería pasar: BR-FIN-017). Descubrimiento de variantes del pago de gastos fijos (en término, tarde, omitido).

### 28.F Visualización

En Finanzas: los avisos operativos (gastos fijos vencidos, cuentas sin conciliar, gastos en «Otros»). Los modelos, la conformidad y las variantes viven en el módulo transversal de Process Intelligence.

### 28.G Gobierno de datos

Idempotencia por `event_id` y por la clave única de origen; orden por `occurred_at` con desempate por `recorded_at`; eventos tardíos (un movimiento con fecha pasada) re-calculan el caso; retención igual a la de los libros (D-ACC, a confirmar con el contador, mínimo 10 años según CCyC art. 328, **NO VERIFICADO**); aislamiento por `businessId`; versionado del contrato por `process_version`; reprocesamiento desde las tablas (la fuente es la tabla, no el evento).

## 29. Seguridad y aislamiento multi-tenant

- Todas las tablas con `businessId` y RLS `negocio`, como el resto (`prisma/db-roles`); `ParametroMercado` e `IndiceInflacion` son de plataforma, solo lectura para los negocios y escritura con permiso de plataforma.
- Finanzas y Valuación solo para el rol `OWNER` (D-FIN-16 C), chequeado en la API con el guard de roles existente, no solo en el menú. El cajero sigue anotando gastos de caja con `CASH_EXPENSE` y solo puede leer la lista de categorías.
- La valuación de un negocio no se puede ver desde otro ni desde la plataforma, salvo soporte con la auditoría existente (BR-FIN-033).
- Importación: se valida tipo y tamaño del archivo, no se ejecutan fórmulas, se guarda el hash, no el archivo (OWASP A04/A08).
- Exportaciones con datos de clientes solo para quien tiene el permiso; quedan en la auditoría.

## 30. Integridad transaccional y concurrencia

- El reflejo de un hecho se escribe en la **misma transacción** que el hecho (como la caja hoy en `sales.service.ts:963-975`). Si falla, falla el hecho. Alternativa: lote (D-FIN-05).
- Transferencia: dos patas y la comisión en una transacción.
- Transferencia desde la caja: usa el mismo bloqueo de caja que la venta y el arqueo (`lockOpenRegisterForCash`).
- Claves únicas: `(businessId, idempotencyKey)`, `(businessId, origen, origenId, pata)`, `(businessId, revierteId)`.
- Importación: confirmar es una transacción por lote (hasta 3.660 filas); deshacer revierte todo el lote.
- Cierre de período: lo bloquea SSD-ACC-001; Finanzas consulta el período dentro de la transacción del movimiento.
- Valuación: cálculo sin escritura; congelar es un insert.

## 31. Auditoría y trazabilidad

Auditoría del negocio (`AuditLog`, catálogo existente) con acciones nuevas: `FINANZAS_MOVIMIENTO_REGISTRADO`, `FINANZAS_MOVIMIENTO_REVERTIDO`, `FINANZAS_TRANSFERENCIA`, `FINANZAS_CONCILIACION`, `FINANZAS_CATEGORIA_CAMBIADA`, `FINANZAS_IMPORTACION_CONFIRMADA`, `FINANZAS_IMPORTACION_DESHECHA`, `VALUACION_GUARDADA`. Cada movimiento reflejado lleva `origen` y `origenId` hasta su hecho; cada asiento de SSD-ACC-001 lleva el movimiento. Drill-down de los estados: total → categoría → movimiento → hecho de origen (WPS-SPEC-FIN-001 §6.5).

## 32. Observabilidad y métricas

| ID | Métrica | Umbral |
|---|---|---|
| FIN-M01 | Hechos de pago no efectivo sin movimiento de fondos | 0 |
| FIN-M02 | % de egresos nuevos en «Otros gastos» | < 15 % |
| FIN-M03 | Atraso del lote diario (gastos fijos, CMV, asientos) | < 1 h |
| FIN-M04 | Tiempo de `GET /finanzas/resultados` para un año | p95 < 2 s |
| FIN-M05 | Diferencias entre flujo directo e indirecto | 0 |
| FIN-M06 | Valuaciones con calidad BAJA | Informativo |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-FIN-01 | Resultados de 12 meses con 100.000 ventas | < 2 s (índices por `businessId, fecha`) |
| NFR-FIN-02 | Importación de 3.660 filas | Análisis < 10 s; confirmación < 30 s |
| NFR-FIN-03 | Cuadre | Siempre: balance, flujo, importación contra planilla |
| NFR-FIN-04 | Reproducibilidad | Una instantánea recalculada con sus insumos da el mismo resultado al centavo |
| NFR-FIN-05 | Precisión | Decimal en base y en cálculo (sin float en el motor: `decimal.js` o enteros en centavos) |
| NFR-FIN-06 | Accesibilidad | AA, como el resto del panel |
| NFR-FIN-07 | Sin impacto en la caja | La venta en efectivo no suma más de 20 ms por el reflejo (que en efectivo es nulo, D-FIN-05 A) |

## 34. Testing y estrategia QA

| Nivel | Qué se prueba |
|---|---|
| Unitario | Motor de valuación con casos fijos (VPA, múltiplos, DCF, valor terminal, sensibilidad); CMV con devoluciones; reglas de categorías; importación (parser, duplicados, días con ventas) |
| Integración (Postgres, como B4) | Reflejo de pago en la misma transacción; idempotencia; transferencia con comisión; reversión única; período cerrado; RLS entre dos negocios |
| Contrato | DTOs de §24.3 |
| E2E (Playwright) | Importar planilla, pagar un gasto fijo, transferir, ver resultados |
| Conciliación de números | Resultados de gestión = Reportes en ventas netas (BR-FIN-023); resultado de gestión = resultado contable cuando existe ACC |
| Matriz de procesos | Etiquetas `[UC-FIN-NN.Vn]` en `*.procesos.spec.ts`, como la matriz del PR #855 |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-FIN-01 | Importar la planilla de Otra Ronda Más: la suma de ventas importadas en Resultados es igual al total de la planilla, y el stock y los arqueos no cambian |
| UAT-FIN-02 | Con cobros en efectivo, QR y tarjeta, cada cuenta muestra su saldo y la suma coincide con los pagos aprobados por medio |
| UAT-FIN-03 | Una transferencia Caja → Banco no cambia ingresos, egresos ni resultado |
| UAT-FIN-04 | Un retiro del dueño no aparece como gasto en Resultados |
| UAT-FIN-05 | El pago a un proveedor no aparece como gasto; el CMV sí |
| UAT-FIN-06 | El resultado de gestión y el contable del mismo mes coinciden, o la diferencia se explica línea por línea |
| UAT-FIN-07 | El balance cuadra |
| UAT-FIN-08 | El flujo directo y el indirecto dan la misma variación de efectivo |
| UAT-FIN-09 | Un negocio no ve cuentas, movimientos ni valuaciones de otro |
| UAT-FIN-10 | Recalcular una valuación guardada con sus insumos da el mismo número |
| UAT-FIN-11 | El cajero elige categoría en cada gasto de caja y el resumen de Finanzas lo muestra en esa categoría |

## 36. Migración y compatibilidad

| Fase | Cambio | Migración | Compatibilidad | Datos de producción |
|---|---|---|---|---|
| F1 | `CategoriaFondos` + categorías del sistema por negocio; `MovimientoCaja.categoriaId` nullable; `CuentaFondos` («Ventas anteriores a Wapsell»); `MovimientoFondos`; `ImportacionFondos` | Aditiva | El DTO de caja acepta `categoriaId` opcional hasta que el panel lo mande; los movimientos viejos quedan sin categoría, se muestran «Sin categoría» | Carga de los 177 días de Otra Ronda Más por la pantalla FIN-V08, no por SQL; con backup previo y el sí del Owner |
| F2 | `CuentaFondos` tipos restantes; `TransferenciaInterna`; `GastoFijo`; `ConciliacionFondos`; reflejo de hechos | Aditiva | Reflejo solo hacia adelante; lo anterior queda visible solo en la caja (o con un backfill opcional, D-FIN-05) | Backfill, si se elige, con consulta de solo lectura primero |
| F3 | `MovimientoStock.costoReposicion` nullable (D-FIN-07 B); el resto son consultas | Aditiva | Las ventas anteriores a la columna usan el costo promedio, con aviso | — |
| F4 | Tablas de SSD-ACC-001 | Aditiva | — | Saldos iniciales: asiento de apertura con inventario valorizado y deudas (D-FIN-10) |
| F5 | `ParametroMercado`, `InstantaneaValuacion` | Aditiva | — | Parámetros cargados por la plataforma |
| F6 | `IndiceInflacion` | Aditiva | — | — |

Cada fase en su PR; mergear despliega a producción, así que el merge es del Owner. Ninguna migración borra ni cambia datos existentes.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-FIN-01 | Dos verdades de la caja | D-FIN-05 A: la caja no se copia |
| R-FIN-02 | Categorías mal usadas dejan el resultado sin sentido | Lista corta, «Otros» marcado para revisar, métrica FIN-M02 |
| R-FIN-03 | Ventas sin costo subestiman el CMV y sobrestiman la ganancia | BR-FIN-025, aviso con % |
| R-FIN-04 | El costo depende de la condición de IVA (`document-loading.service.ts:142-173`) | Mostrar la base en el encabezado; con ACC, el IVA va a su cuenta |
| R-FIN-05 | Inflación: un resultado sin ajustar exagera la ganancia | Aviso en F3; ajuste en F6 |
| R-FIN-06 | La valuación se toma como precio de venta | BR-FIN-030, aviso visible, rango en vez de un número |
| R-FIN-07 | Parámetros de mercado viejos | Fecha visible; aviso si tienen más de 6 meses |
| R-FIN-08 | Alcance enorme | Fases que sirven solas; F1 resuelve el pedido original |
| R-FIN-09 | SSD-ACC-001 desactualizado en cuenta corriente | D-FIN-10 |

### 37.2 Decisiones (APROBADAS por el Owner el 2027-01-01)

El Owner las contestó una por una en el hilo de la tarea (16:59 a 18:27 UTC). La columna «Sugerida» queda como registro de lo que se propuso.

| ID | Pregunta | A | B | C | Sugerida | Decisión del Owner |
|---|---|---|---|---|---|---|
| D-FIN-01 | ¿Cómo se categorizan los gastos de caja? | Categoría obligatoria en los manuales nuevos, con «Otros gastos» para revisar; el `Retiro` pregunta si es del dueño o va al banco | Opcional | Solo en Finanzas, no en Caja | **A** | **A — APROBADA** 2027-01-01 16:59 UTC |
| D-FIN-02 | ¿Dónde van las ventas anteriores a Wapsell? | Movimientos de fondos de origen IMPORTACION en la cuenta «Ventas anteriores a Wapsell», que cuentan como ventas en Resultados y no tocan caja ni stock | Ventas con un producto genérico «Venta sin detalle» (rompe stock y arqueos) | Solo un reporte aparte, fuera de los estados | **A** | **A — APROBADA** 2027-01-01 16:59 UTC |
| D-FIN-03 | ¿Qué costo tienen esas ventas? | CMV estimado con un margen bruto que el dueño configura (RT 54 párr. 302), marcado «estimado» | Sin costo (el resultado de esos meses queda inflado) | Costo con el margen de los primeros meses en Wapsell | **A** | **A — APROBADA** 2027-01-01 17:00 UTC |
| D-FIN-04 | ¿Qué cuentas de fondos hay? | Caja del local (existente), Banco, Billetera (Mercado Pago), Tarjetas a cobrar y Otra; el dueño crea las suyas | Solo caja y una cuenta «Otros medios» | Una por medio de pago, automática | **A** | **A — APROBADA** 2027-01-01 17:33 UTC |
| D-FIN-05 | ¿Cómo entran los cobros y pagos no efectivo? | Reflejo en la misma transacción del hecho, hacia adelante; la caja no se copia; backfill opcional con consulta previa | Lote diario que lee los hechos | Carga manual | **A** | **A — APROBADA** 2027-01-01 17:34 UTC |
| D-FIN-06 | ¿Cómo se acreditan tarjetas y Mercado Pago? | Transferencia manual «Tarjetas a cobrar / Mercado Pago → Banco» con comisión; conexión con la API de Mercado Pago después | Cada cobro va directo al banco, sin comisión | Integración con Mercado Pago ya | **A** | **A — APROBADA** 2027-01-01 17:35 UTC |
| D-FIN-07 | ¿Cómo se calcula el CMV? | Con el costo que ya guarda cada salida de stock (promedio ponderado, ADR-DAT-009) | Costo de reposición a la fecha de venta | FIFO por lote (los lotes no tienen costo hoy) | **A** | **B — APROBADA** 2027-01-01 17:36 UTC |
| D-FIN-08 | ¿Resultados antes de tener asientos? | Sí, «de gestión» (F3), con la base en el encabezado; al llegar ACC, el contable reemplaza y se concilian | Esperar a ACC | Solo indicadores | **A** | **A — APROBADA** 2027-01-01 17:37 UTC |
| D-FIN-09 | ¿Qué método de flujo de efectivo? | Directo, desde los movimientos de fondos, con el indirecto como control | Solo indirecto | Sintético (solo con ajuste por inflación) | **A** | **A — APROBADA** 2027-01-01 17:37 UTC |
| D-FIN-10 | ¿Cómo se arranca la contabilidad? | Asiento de apertura a una fecha (stock valorizado, deudas de clientes y proveedores, saldos de cuentas) y refrescar el AS-IS de SSD-ACC-001 (D-ACC-04 superada por OR-B4-081/082) en su PR | Desde el primer día de Wapsell, reconstruyendo todo | Sin saldos iniciales | **A** | **A — APROBADA** 2027-01-01 17:38 UTC |
| D-FIN-11 | ¿Qué métodos de valuación? | Valor patrimonial ajustado, múltiplos y DCF, con rango; el dueño elige cuáles pesan | Solo múltiplos | Solo DCF | **A** | **A — APROBADA** 2027-01-01 17:38 UTC |
| D-FIN-12 | ¿De dónde salen los parámetros de mercado y el tipo de cambio? | Cargados por la plataforma con fuente y fecha (Damodaran, riesgo país, tipo de cambio que elija el Owner de Wapsell); editables en cada valuación | Cada dueño los carga | Automáticos desde una API | **A** | **A — APROBADA** 2027-01-01 17:39 UTC |
| D-FIN-13 | ¿Cuándo se permite valuar? | DCF y múltiplos con 6 meses de datos propios y menos de 30 % de ventas sin costo; antes, solo VPA; descuento por tamaño por defecto 30 %, editable | Siempre, con aviso | Solo con 12 meses | **A** | **A — APROBADA** 2027-01-01 17:41 UTC |
| D-FIN-14 | ¿Moneda de la valuación? | USD por defecto, como WPS-SPEC-FIN-001 §4.5, con el tipo de cambio y su fuente guardados; vista en pesos al mismo tipo | Pesos | Las dos, elegible | **A** | **A — APROBADA** 2027-01-01 17:41 UTC |
| D-FIN-15 | ¿Ajuste por inflación? | Sí en F6, prendible por negocio, con el índice FACPCE; mientras tanto, aviso en Resultados | Nunca (lo hace el contador) | Ya en F3 | **A** | **A — APROBADA** 2027-01-01 18:01 UTC |
| D-FIN-16 | ¿Permisos y navegación? | Permisos `FINANCE_VIEW`, `FINANCE_MANAGE`, `FINANCE_IMPORT`, `VALUATION_MANAGE`; sección Finanzas con 9 tabs | Los mismos permisos, y Estados y Valuación dentro de Reportes | Todo solo para el Owner, sin permisos nuevos | **A** | **C — APROBADA** 2027-01-01 18:27 UTC |

### 37.3 Preguntas para el contador (sin decidir)

| ID | Pregunta |
|---|---|
| Q-FIN-01 | ¿Otra Ronda Más es monotributista o responsable inscripto, y es persona humana o sociedad? Cambia qué libros y estados son obligatorios |
| Q-FIN-02 | ¿El plan de cuentas modelo de §37.5 le sirve o trae el suyo? |
| Q-FIN-03 | El Owner eligió costo de reposición (D-FIN-07 B), tomado del último costo de compra: ¿el contador lo acepta así o pide otra fuente de precios? |
| Q-FIN-04 | ¿Fecha de cierre del ejercicio? |
| Q-FIN-05 | ¿Los retiros del dueño van a una cuenta particular o a resultados no asignados? |

### 37.4 Fuentes de la investigación (consultadas el 2027-01-01)

| Tema | Dato | Fuente |
|---|---|---|
| RT 54 | Reemplaza RT 41, 8, 9, 6 y otras; aplica a quien no usa NIIF | CPCECABA, «RT 54 Estructura y principales consideraciones», consejo.org.ar |
| RT 54 vigencia | Obligatoria para ejercicios desde el 1/1/2025 en CPCE Santa Fe y Córdoba (Res. 35/24); CABA **NO VERIFICADO** | cpcesfe2.org.ar (ene. 2026); cpcecba.org.ar |
| Tamaño | Pequeña ≤ $ 8.201.994.253 de ingresos (noviembre de 2026) | CPCECABA, montos de ingresos para Entidad Pequeña y Mediana |
| Bienes de cambio y CMV | Costo, reposición o último costo (párrs. 291-294); CMV FIFO, promedio o diferencia de inventario (301); por margen bruto con reposición (302) | Díaz Pozzi y Suardi, CPCE Santa Fe II, dic. 2025 |
| Estados | Situación patrimonial, resultados, EEPN, flujos de efectivo, notas (párr. 32); flujo directo o indirecto | CPCE Salta; FACPCE CENCyA Informe 27, ed. 2026 |
| Simplificaciones | Sin impuesto diferido (572); flujo sin conciliación (661) | Díaz Pozzi y Suardi |
| Inflación | 100 % en 3 años (párrs. 97-100); índice FACPCE nov. 2026 +1,50 % mensual, +31,90 % interanual | CPCE Salta; contadoresenred.com (31/12/2026) |
| Obligados | Personas jurídicas y empresas (CCyC art. 320); libros (art. 322); SAS (Ley 27.349 art. 58); SA/SRL (Ley 19.550 arts. 63, 64) | leyfacil.com.ar; InfoLEG |
| Libro IVA Digital | Responsables inscriptos y exentos | RG AFIP 4597/2019, Boletín Oficial |
| Monotributo | Recategorización en febrero y agosto, con ingresos brutos de 12 meses, alquileres, superficie y energía | arca.gob.ar |
| Tasa sin riesgo | US T-bond 10 años 4,18 % (inicio de 2026) | Damodaran, histimpl, ene. 2026 |
| Prima de mercado | ERP implícita 4,23 % (inicio de 2026) | Damodaran, histimpl |
| Riesgo país | Argentina Caa1, CRP 9,71 % | Damodaran, ctryprem, 05/01/2026 |
| EMBI | 801 pb al 31/12/2026 (fuente secundaria) | cotizacion-dolar.com.ar |
| Múltiplos | Retail (Grocery and Food) EV/EBITDA 8,94, EV/Ventas 0,49; Retail (General) 17,38 y 2,11 (empresas de EE. UU.) | Damodaran, vebitda y psdata, ene. 2026 |
| Prima por tamaño | Sin fuente pública gratuita: parámetro del usuario | **NO VERIFICADO** |

Todos los valores de mercado son de referencia y se actualizan en `ParametroMercado`; no se escriben en el código.

### 37.5 Plan de cuentas modelo (PROPUESTO para D-ACC-02, a validar con el contador)

Rubros según FACPCE Informe 27 (RT 54). Los códigos son propuesta; no hay un plan oficial codificado para un comercio chico.

```text
1 ACTIVO
  1.1 Activo corriente
    1.1.01 Caja y bancos: .01 Caja del local · .02 Fondo fijo · .03 Banco cuenta corriente · .04 Billeteras (Mercado Pago) · .05 Valores a depositar
    1.1.02 Inversiones (plazo fijo, fondos)
    1.1.03 Cuentas por cobrar: .01 Clientes (cuenta corriente) · .02 Tarjetas y liquidaciones a cobrar · .03 Previsión para incobrables
    1.1.04 Créditos fiscales (IVA crédito, percepciones)
    1.1.05 Otras cuentas por cobrar
    1.1.06 Bienes de cambio: .01 Mercaderías
  1.2 Activo no corriente
    1.2.01 Bienes de uso (instalaciones, heladeras, muebles) · .9x Amortizaciones acumuladas
2 PASIVO
  2.1 Corriente: .01 Proveedores · .02 Préstamos · .03 Deudas fiscales · .04 Deudas laborales y previsionales · .05 Otras deudas
  2.2 No corriente: .01 Préstamos a largo plazo
3 PATRIMONIO NETO: 3.1 Capital y aportes · 3.2 Ajuste de capital · 3.3 Reservas · 3.4 Resultados no asignados y retiros · 3.5 Resultado del ejercicio
4 INGRESOS: 4.1 Ventas de mercaderías · 4.2 Devoluciones y bonificaciones · 4.9 Otros ingresos
5 COSTOS Y GASTOS: 5.1 Costo de mercaderías vendidas · 5.2 Gastos de comercialización · 5.3 Gastos de administración · 5.4 Otros gastos · 5.5 Impuesto a las ganancias
6 RESULTADOS FINANCIEROS Y POR TENENCIA: 6.1 Intereses · 6.2 Diferencias de cambio · 6.3 Tenencia de bienes de cambio · 6.4 RECPAM
```

### 37.6 Cómo se calcula la valuación (PROPUESTO, versión de método `VAL-1`)

- **Valor patrimonial ajustado (VPA):** patrimonio neto del balance + (stock a costo de reposición − stock a costo contable) + (bienes de uso a valor actual − valor contable) − contingencias. En pesos, convertido al tipo de cambio elegido.
- **Múltiplos:** EV = EBITDA 12 meses × EV/EBITDA × (1 − descuento por tamaño); y EV = ventas 12 meses × EV/Ventas × (1 − descuento). Patrimonio = EV − deuda neta. Con EBITDA ≤ 0, solo EV/Ventas, marcado.
- **DCF (FCFF en USD):** para cada año t de 1 a 5, FCFF = EBITDA × (1 − impuesto) + amortización × impuesto − inversión − Δ capital de trabajo (con amortización 0 si no hay bienes de uso). Tasa (costo del capital propio, sin deuda financiera en un comercio chico) = tasa sin riesgo + beta desapalancado × prima de mercado + riesgo país + prima por tamaño. Valor terminal = FCFF₅ × (1 + g) / (tasa − g). EV = Σ FCFFₜ / (1 + tasa)ᵗ + VT / (1 + tasa)⁵. Patrimonio = EV − deuda neta.
- **Rango:** bajo = mínimo de los métodos permitidos con los supuestos del escenario pesimista; base = promedio ponderado por los pesos que elige el dueño (por defecto VPA 20 %, múltiplos 40 %, DCF 40 %); alto = escenario optimista. La sensibilidad cruza tasa ± 2 puntos con g ± 1 punto.
- **Ejemplo con números inventados:** EBITDA 12 meses USD 30.000; EV/EBITDA 8,94 con 30 % de descuento → EV USD 187.740. Tasa 4,18 % + 1,0 × 4,23 % + 9,71 % + 5 % = 23,12 %; con g = 2 %, un FCFF₅ de USD 25.000 da un VT de USD 120.739.

## 38. Matriz de trazabilidad

| Regla | Proceso | Endpoint | Vista | Prueba |
|---|---|---|---|---|
| BR-FIN-001, 011 | P-FIN-01, 02 | `POST /finanzas/movimientos` | FIN-V03 | Integración: categoría y tipo |
| BR-FIN-002, 005 | P-FIN-01.1 | `POST /caja/movimientos` | Caja | B4 de caja sin cambios + categoría |
| BR-FIN-003, 004 | P-FIN-03 | — (reflejo) | FIN-V02 | Integración: idempotencia, misma transacción |
| BR-FIN-006, 007, 015 | P-FIN-04 | `POST /finanzas/transferencias` | FIN-V05 | UAT-FIN-03 |
| BR-FIN-008, 009 | P-FIN-01 | `POST /caja/movimientos` | Caja, FIN-V03 | UAT-FIN-04 |
| BR-FIN-010, 024 | P-FIN-08 | `GET /finanzas/resultados` | FIN-V09 | UAT-FIN-05 |
| BR-FIN-016 | P-FIN-06 | `/finanzas/gastos-fijos*` | FIN-V07 | Unitario del lote |
| BR-FIN-017 | Todos | Todos los POST | — | Integración con ACC |
| BR-FIN-020..022, 026 | P-FIN-07 | `/finanzas/importaciones*` | FIN-V08 | UAT-FIN-01 |
| BR-FIN-023, 025, 027 | P-FIN-09 | `GET /finanzas/resultados` | FIN-V09 | Conciliación con Reportes |
| BR-FIN-028, 029 | P-FIN-10 | `/finanzas/balance`, `/flujo` | FIN-V10, V11 | UAT-FIN-07, 08 |
| BR-FIN-030..034 | P-FIN-11 | `/valuacion/*` | FIN-V13, V14 | UAT-FIN-10, unitarios del motor |

## 39. Diagramas de secuencia

### 39.1 Cobro por QR reflejado en la cuenta Mercado Pago (F2)

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant S as SalesService
  participant F as FundsMirror
  participant DB as PostgreSQL
  V->>S: cobrar venta por QR
  S->>DB: BEGIN
  S->>DB: insert Pago medio QR
  S->>F: reflejar pago
  F->>DB: insert MovimientoFondos origen PAGO, cuenta Billetera
  S->>DB: COMMIT
  S-->>V: cobrado
```

### 39.2 Importar ventas anteriores (F1)

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as Panel FIN-V08
  participant A as FundsImportService
  participant DB as PostgreSQL
  O->>P: sube planilla
  P->>A: POST /finanzas/importaciones
  A->>A: lee filas, valida fechas, montos, tipos
  A->>DB: días ya importados y días con ventas
  A->>DB: insert ImportacionFondos ANALIZADA
  A-->>P: aceptadas, rechazadas, totales
  O->>P: confirmar
  P->>A: POST /finanzas/importaciones/:id/confirmar
  A->>DB: BEGIN, insert MovimientoFondos en lote, CONFIRMADA, COMMIT
  A-->>P: cargado
```

### 39.3 Valuación (F5)

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as Panel FIN-V14
  participant V as ValuationService
  participant S as StatementsService
  participant E as ValuationEngine
  participant DB as PostgreSQL
  O->>P: fecha de corte
  P->>V: POST /valuacion/calcular
  V->>S: paquete de estados a la fecha
  S->>DB: mayor, stock valorizado, flujos
  V->>DB: parámetros de mercado vigentes
  V->>E: valuar insumos, supuestos, VAL-1
  E-->>V: métodos, rango, sensibilidad
  V-->>P: resultado sin guardar
  O->>P: guardar
  P->>V: POST /valuacion/instantaneas
  V->>DB: insert InstantaneaValuacion con insumos
  V-->>P: congelada
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-FIN-001-bpmn/FIN-ingresos-egresos-cierre.bpmn`](SSD-FIN-001-bpmn/FIN-ingresos-egresos-cierre.bpmn) | P-FIN-01, 03, 04, 05, 06: del día a día al cierre del mes | Dueño o encargado, Sistema | TO-BE conceptual |
| [`SSD-FIN-001-bpmn/FIN-valuacion.bpmn`](SSD-FIN-001-bpmn/FIN-valuacion.bpmn) | P-FIN-11: valuación | Dueño, Sistema | TO-BE conceptual |

Ninguno es ejecutable: no hay motor BPMN en marcha (el Owner pidió no avanzar el motor, 2026-12-15).
