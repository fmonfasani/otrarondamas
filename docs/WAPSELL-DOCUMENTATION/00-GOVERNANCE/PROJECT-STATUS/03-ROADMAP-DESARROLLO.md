# Roadmap de desarrollo de los SSD actualizados: Caja, Ventas y Mercadería

**Estado:** DRAFT. El Owner eligió arrancar por Catálogo y aprobó la opción A de D-DEV-01..03, D-CAT-01..09 y D-INV-01..09 («Catálogo, apruebo las A», 2026-12-21 05:06 UTC).
**Fecha:** 2026-12-21 · **Base medida:** `origin/main` @ `05a2c23`
**Complementa a:** [01-SSD-BACKLOG-ROADMAP.md](01-SSD-BACKLOG-ROADMAP.md) (estado de los 37 módulos) y [02-ROADMAP-SSD-Y-PANEL.md](02-ROADMAP-SSD-Y-PANEL.md) (olas de especificación y marco del panel, #608). Este documento ordena la **programación** de los SSD ya escritos, empezando por Caja, Ventas o Mercadería (Catálogo + Inventario).
**Fuera de alcance:** el motor BPMN (en pausa desde 2026-12-15) y los pasos 4 a 8 de Compras, que siguen en la tarea «Llevar Wapsell a producción el 1 de enero».

---

## 1. Respuesta corta

**Recomendación: arrancar por Mercadería, empezando por Catálogo.**

- **Caja y Ventas ya están programadas contra su SSD.** Lo que les falta espera piezas que no son de ellas: el outbox D2, Cuenta corriente, Pedidos tipo Uber, Billing y la base común del panel (Ola 0). Empezar por ahí no tiene trabajo propio que hacer.
- **Mercadería tiene 18 decisiones nuevas sin aprobar y ninguna programada** (D-CAT-01..09, D-INV-01..09). Es donde está el trabajo real.
- **Catálogo antes que Inventario**, porque la pieza central de Inventario (D-INV-01: un solo escritor de lotes) cambia `purchases.service.ts`, que es el archivo de Compras hasta el 1/1. Catálogo casi no lo toca. Además D-CAT-01 (alícuota de IVA por producto) es lo que pide Billing para facturar, y eso destraba la emisión en lote de las ventas sin comprobante (D-SAL-08).

---

## 2. Dónde está cada módulo (AS-IS medido)

Método: PRs mergeados en `main` (títulos y commits), referencias `D-XXX-nn` en `apps/`, `schema.prisma` y las rutas `_business.panel.*` del panel.

### 2.1 Caja (SPEC-CASH-001, 28 decisiones decididas)

| Qué | Estado | Evidencia |
|---|---|---|
| D-CASH-02..08, 11, 15, 17, 20, 21 | Implementadas | #522–#532 |
| D-CASH-22, 23, 24, 25, 26, 27, 28 y BR-CASH-031 | Implementadas | #564, #566, #567, #569, #574, #580, #581; `non-cash-summary.ts`; `CAJA_CERRADA` en `sales.service.ts` |
| D-CASH-01, 12, 14, 19 | Dejan el comportamiento actual (una caja, solo efectivo, sin reapertura, solo ARS) | §37.2 del SPEC |
| D-CASH-18 | Opción C: retiro con nota «depósito», sin código nuevo | §37.2 |
| Panel | Marco estándar aplicado (#572); falta el listado + detalle 7/5 de la Ola 0 | `_business.panel.caja*.tsx` |
| **Falta** | D-CASH-10 (espera Pedidos tipo Uber), D-CASH-13 (espera D2), D-CASH-16 (renombrar al aprobar) | Sin referencias en `apps/` |

### 2.2 Ventas (SPEC-SAL-001, 14 decisiones decididas)

| Qué | Estado | Evidencia |
|---|---|---|
| D-SAL-02, 03, 04, 07, 09, 10, 12 | Implementadas | #537–#541, #543, #544 |
| D-SAL-08, 06, 05 (opción C), 11 (paso 1), 14, 13 | Implementadas, en el orden aprobado de §37.3 | #547, #552, #553, #555, #557, #558, #560 |
| Panel | `ventas` tiene `PageHeader` y KPIs, sin `FilterBar` ni `Pagination`; **`ventas_.$id` no tiene `PageHeader`** | `_business.panel.ventas*.tsx` |
| **Falta** | D-SAL-11 paso 2 (espera D2), D-SAL-01 (renombrar al aprobar), normalizar el panel | — |

Pagos (SPEC-PAY-001) queda con D-PAY-04, D-PAY-10 (migración de enum, consultar) y D-PAY-14, según la fila M09 del backlog. No bloquean a Ventas.

### 2.3 Mercadería: Catálogo (SPEC-CAT-001) e Inventario (SPEC-INV-001)

| Qué | Estado | Evidencia |
|---|---|---|
| AS-IS de los dos módulos | Implementado y documentado en los SSD v0.2 | #617, #618 |
| D-CAT-01..09 y D-INV-01..09 | **PENDIENTES**, ninguna referencia en `apps/` | §37.2 de cada SSD |
| Escrituras de lotes | Seis servicios escriben `Lote`/`MovimientoStock`: `inventory.service.ts`, `stock-entries.service.ts`, `sales.service.ts`, `orders.service.ts`, `devoluciones.service.ts` y `purchases.service.ts` | búsqueda en `apps/api/src` |
| Ajuste manual | La base guarda `Decimal(18,4)`, pero el DTO del ajuste exige entero (`@IsInt`) | `register-adjustment.dto.ts:21` |
| Aviso de vencimiento | Variable de entorno `INVENTARIO_ALERTA_VENCIMIENTO_DIAS`, 7 por defecto | `inventory.service.ts:161` |
| Código de barras | Único en `Presentacion` (`@@unique([businessId, codigoBarras])`); **no** en `Producto` | `schema.prisma` |
| IVA por producto | No existe columna de alícuota en `Producto` | `schema.prisma` |
| Historial de precios | La auditoría ya registra `PRODUCTO_PRECIO_CAMBIADO` | `auditoria/product-audit.ts:61` |
| Panel | Ninguna ruta de Mercadería ni la principal de Inventario usa el componente `PageHeader`; Conteo y Carga inicial sí | `_business.panel.mercaderia*.tsx`, `inventario*.tsx` |

---

## 3. Dependencias que ordenan el trabajo

```mermaid
flowchart LR
  OWN[Owner aprueba D-CAT y D-INV] --> CAT1[Catálogo sin migración]
  OWN --> INV1[Inventario sin tocar Compras]
  PROC[Compras pasos 4 a 8, cierre 1/1] --> MIG[Migraciones de Mercadería]
  PROC --> UNI[D-INV-01 escritor único]
  PROC --> OLA0[Ola 0 del panel]
  CAT1 --> MIG
  MIG --> IVA[D-CAT-01 alícuota IVA]
  IVA --> BIL[Billing ARCA]
  BIL --> LOTE[Emitir en lote las ventas sin comprobante D-SAL-08]
  UNI --> PROC19[D-PROC-19 en Compras]
  OLA0 --> NORM[Normalizar Mercadería, Inventario y Ventas]
  D2[Outbox D2 sin aprobar] --> EV[D-CAT-02, D-INV-07, D-SAL-11 paso 2, D-CASH-13]
  CC[Cuenta corriente] --> FIA[D-CASH-09 y D-SAL-05 A]
```

| Dependencia | Qué bloquea | Fuente |
|---|---|---|
| Compras hasta el 1/1 | Todo cambio en `purchases.service.ts`, la Ola 0 del panel y, por prudencia, las migraciones nuevas (mergear despliega a producción) | SPEC-PROC-001 §37.3; 02-ROADMAP §5 (Ola 0 en espera) |
| D-PROC-19 (mover la escritura de lotes de Compras a Inventario) | Es la misma pieza que D-INV-01 del lado de Compras; ya está planeada para después del 1/1 | SPEC-PROC-001 §37.3 |
| Outbox D2 (sin aprobar; D-BPM-01..08 pendientes) | Eventos de Catálogo, Inventario, Ventas y Caja | D-CAT-02, D-INV-07, D-SAL-11, D-CASH-13 |
| Billing (D-BIL-01..09 pendientes) | Emisión de las ventas que hoy nacen «sin comprobante» | D-SAL-08; D-CAT-01 es su entrada |
| Cuenta corriente (OR-B4-081 y OR-B4-082, programada: fiado con reglas, cobro, deudas anteriores y cuotas) | Cargar las cuentas de los cuadernos (D-CTA-01..04 confirmadas 2027-01-01) | D-SAL-05 A, D-CASH-09 |

---

## 4. Olas de desarrollo propuestas

Cada paso es un PR chico, en borrador, con pruebas; el Owner mergea. Un cambio de esquema es siempre una migración nueva y se consulta antes.

### Ola 1: del 21/12 al 1/1, en paralelo con Compras y sin migraciones

D-CAT-01..09 y D-INV-01..09 quedaron aprobadas el 2026-12-21 con la opción A.

| Orden | Paso | Decisión | Toca | Migración |
|---|---|---|---|---|
| 1.0 | Registrar las 18 decisiones aprobadas en los SSD | D-CAT-01..09, D-INV-01..09 | Docs | No |
| 1.1 | Registrar en `docs/` las decisiones «F1» y «F1e» que el código cita como «Owner 2026-12-11» | SPEC-CAT-001 §1 | Docs | No |
| 1.2 | Ajuste manual con decimales según `quantities.ts` (3 para kilo, litro y metro; enteros para el resto) | D-INV-05 | DTO y servicio de Inventario | No (la columna ya es `Decimal`) |
| 1.3 | Días de aviso de vencimiento por negocio, 7 por defecto | D-INV-06 | Inventario y Ajustes | Probablemente no, en `Empresa.configuracion` (JSON). A verificar |
| 1.4 | Vista del historial de precios por producto, leyendo la auditoría | D-CAT-04 | Catálogo y panel | No |
| 1.5 | Consulta de solo lectura: ¿hay productos con el mismo código de barras en un negocio? (la corre el Owner) | Previo a D-CAT-08 | Base de producción, solo lectura | No |
| 1.6 | Documentar como decididas las que dejan el comportamiento actual | D-CAT-03, 05, 06, 09; D-INV-02, 03, 09 | Docs | No |

### Ola 2: desde el 2/1, con Compras cerrado

| Orden | Paso | Decisión | Toca | Migración |
|---|---|---|---|---|
| 2.1 | Alícuota de IVA en `Producto`, con valor por defecto y revisión antes de la primera factura | D-CAT-01 | Catálogo, pedidos, ventas | Sí |
| 2.2 | Código de barras único en `Producto` (índice parcial) más el control contra presentaciones | D-CAT-08 (según el resultado de 1.5) | Catálogo | Sí |
| 2.3 | Tipo y motivo de movimiento como enumerados | D-INV-04 | Inventario y los seis escritores | Sí, con mapeo de los textos actuales |
| 2.4 | Un solo escritor de lotes, un módulo por PR: devoluciones, ventas, pedidos y, al final, compras | D-INV-01 + D-PROC-19 | `devoluciones`, `sales`, `orders`, `purchases` | No |
| 2.5 | Ola 0 del panel desde la rama `feat/panel-ola0-base` | D-UI-01..03 (aprobadas 2026-12-18) | `PageParts.tsx`, `panel.css` | No. **2027-01-02:** D-UI-01 ya estaba (`.ws-workspace`); D-UI-02 y D-UI-03 en PR |
| 2.6 | Normalizar Inventario: `PageHeader` y pestañas Stock, Alertas, Carga inicial y Conteo | D-INV-08 | Panel | No. **2027-01-02:** ya tenía `PageHeader`; el Owner eligió sumar sólo la pestaña «Carga inicial» (las alertas quedan como tarjetas que filtran), en PR aparte |
| 2.7 | Normalizar Mercadería por grupos: productos; precios y ofertas; carga (importar, catálogo base, actualizaciones, propuestas); resto | D-CAT-07 | Panel | No. **2027-01-02:** hecho por el trabajo del 02-ROADMAP; sólo «Nuevo producto» (alta rápida) arma su encabezado a mano porque lleva el enlace «← Productos», que `PageHeader` no tiene. Las otras rutas sin `PageHeader` descargan archivos |
| 2.8 | Normalizar Ventas: `PageHeader` en `ventas_.$id`, filtros y paginación en `ventas` | 02-ROADMAP Ola 1.4 | Panel | No. **2027-01-02:** hecho: el historial tiene `PageHeader`, filtros y paginación; `ventas_.$id` queda exento (D-UI-06 A, Owner 2026-12-29) |

### Ola 3: espera piezas de afuera

| Pieza que falta | Qué se programa cuando llegue |
|---|---|
| Outbox D2 aprobado y construido | D-CAT-02, D-INV-07, D-SAL-11 paso 2, D-CASH-13 |
| Billing (ARCA) | Emitir en lote las ventas sin comprobante (D-SAL-08 opción A del roadmap) |
| Prender las reglas para fiar (OR-B4-082, SSD-CTA-001) | Cargar las cuentas de los cuadernos y que el Owner revise los grupos |
| Pedidos tipo Uber | D-CASH-10 (el efectivo entra al rendir el repartidor) |
| Aprobación de los SPEC | Renombrar a `SSD-…` (D-CASH-16, D-SAL-01) |

---

## 5. Decisiones (APROBADAS por el Owner el 2026-12-21, opción A)

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-DEV-01 | ¿Con qué módulo se arranca? | Mercadería, empezando por Catálogo | Ventas: normalizar su panel | Caja: los restos | **A**: Caja y Ventas no tienen trabajo propio sin bloquear; Mercadería tiene 18 decisiones sin programar |
| D-DEV-02 | ¿Qué se mergea antes del 1/1 fuera de Compras? | Solo cambios sin migración y sin tocar `purchases`; las migraciones de Mercadería van desde el 2/1 | También migraciones chicas (como la alícuota de IVA), con backup del día | Nada fuera de Compras hasta el 1/1 | **A**: avanza sin sumar riesgo al lanzamiento, porque mergear despliega a producción |
| D-DEV-03 | ¿En qué orden pasa la escritura de lotes a Inventario (D-INV-01 A)? | Un módulo por PR: devoluciones, ventas, pedidos y compras al final, junto con D-PROC-19 | Todos en un PR | Solo un test que compare movimientos y lotes (D-INV-01 B) | **A**: cada PR se prueba solo y Compras queda para cuando esté cerrado |

---

## 6. Próximo paso sugerido

Las 21 decisiones están aprobadas. Como el Owner eligió Catálogo, la Ola 1 arranca por 1.4 (historial de precios por producto) y sigue con 1.2, 1.3 y 1.5. Ninguno migra ni toca Compras.
