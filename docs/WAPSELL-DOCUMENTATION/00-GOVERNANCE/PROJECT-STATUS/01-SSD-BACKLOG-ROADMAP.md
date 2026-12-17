# Backlog SSD — hoja de ruta por módulo

**Estado del documento:** DRAFT (hoja de trabajo viva)
**Creado:** 2026-12-17
**Patrón de referencia:** skill `ssd-modulo`, con 40 secciones, frontend vista por vista, Process Intelligence, Mermaid y BPMN. El modelo es SSD-CASH-001.
**Fuente del orden de la Red:** [Plan maestro Wapsell Red, entregable 6](../../09-TRANSFORMATION/WAPSELL-RED-PLAN-MAESTRO-SSD-v0.1.md).

Cómo se usa: cada vez que un SPEC pasa al nivel `ssd-modulo`, o cuando se programa una parte, se actualiza **su fila** en el mismo PR. Este documento no aprueba nada. Las aprobaciones viven en cada SSD y en el Decision Register.

## Leyenda

| Columna | Valores |
|---|---|
| **Nivel SSD** | ⬜ `NO_ESCRITO`: no existe · 🟨 `SPEC_BASE`: SPEC v0.1 de ~300 líneas, sin el esqueleto · 🟧 `SSD_COMPACTO`: tiene reglas, datos y decisiones, pero no las 40 secciones, las vistas ni BPMN · 🟩 `SSD_COMPLETO`: aplica `ssd-modulo` entero |
| **Decisiones** | `PENDIENTES` · `APROBADAS` (fecha) · `—` (todavía no hay SSD) |
| **Implementación** | Valores del README: `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED`, `VERIFIED_BY_TEST`. Lo que existía antes del SSD está en `IMPLEMENTED` (AS-IS) |
| **Prioridad** | P0: bloquea la cadena de la Red o es crítico en producción · P1: alto · P2: medio · P3: bajo |

## Resumen (2026-12-17)

| Grupo | Total | 🟩 Completo | 🟧 Compacto | 🟨 Base | ⬜ No escrito |
|---|---|---|---|---|---|
| ERP | 21 | 4 | 0 | 17 | 0 |
| Wapsell Red | 16 | 0 | 6 | 0 | 10 |
| **Total** | **37** | **4** | **6** | **17** | **10** |

## Orden de trabajo sugerido

1. SSD-COL-001 Colaboraciones, que sigue en la cadena de la Red.
2. ORD-001 Pedidos completo, que absorbe la adenda ORD/SAL de la Red.
3. IAM-001 Identidad completo, que absorbe IAM-002.
4. Inventario y Catálogo, intercalados con JOB-001 y SCM-001, que van en paralelo.
5. Lo demás, por prioridad.

## A. Módulos del ERP

| # | Módulo | Documento actual | Nivel SSD | Decisiones | Implementación | Prioridad | Próximo paso | PRs |
|---|---|---|---|---|---|---|---|---|
| A1 | Caja | SPEC-CASH-001 (+ BPMN) | 🟩 | APROBADAS 2026-12-15 | IN_PROGRESS (D-CASH) | P1 | Terminar D-CASH; D-CASH-13 espera el outbox D2 | #521, #526, #581 |
| A2 | Ventas | SPEC-SAL-001 (+ BPMN) | 🟩 | APROBADAS | IN_PROGRESS (D-SAL; D-SAL-11 espera el outbox D2) | P1 | D-SAL-11 tras D2 | #537–#560 |
| A3 | Pagos | SPEC-PAY-001 (+ BPMN) | 🟩 | APROBADAS | IN_PROGRESS (D-PAY-01..03, 15 hechas) | P1 | D-PAY-04, D-PAY-10 (migración de enum: consultar), D-PAY-14 | #578, #582 |
| A4 | Compras y proveedores | SPEC-PROC-001 (+ BPMN) | 🟩 | A verificar | A verificar | P2 | Revisar el estado de sus decisiones | — |
| A5 | Pedidos | SPEC-ORD-001 | 🟨 | — | IMPLEMENTED (AS-IS) | **P0** | Aplicar `ssd-modulo` y absorber la adenda ORD/SAL de la Red | — |
| A6 | Identidad y acceso | SPEC-IAM-001 | 🟨 | — | IMPLEMENTED (AS-IS) | **P0** | Aplicar `ssd-modulo` y absorber IAM-002 y las capacidades | — |
| A7 | Inventario | SPEC-INV-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P1 | Aplicar `ssd-modulo` | — |
| A8 | Catálogo | SPEC-CAT-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P1 | Aplicar `ssd-modulo` | — |
| A9 | Mensajería | SPEC-MSG-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P2 | Aplicar `ssd-modulo` (con asociaciones de la Red) | — |
| A10 | Clientes | SPEC-CUS-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P2 | Aplicar `ssd-modulo` | — |
| A11 | Carrito y checkout | SPEC-CHK-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P2 | Aplicar `ssd-modulo` | — |
| A12 | Entregas | SPEC-FUL-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P2 | Aplicar `ssd-modulo` | — |
| A13 | Process Intelligence | SPEC-PI-001 | 🟨 | — | IN_PROGRESS (Fase 0, D2 pendiente) | P2 | Aplicar `ssd-modulo` y absorber la adenda PI de la Red | — |
| A14 | Organización (equipo y legajo) | SPEC-ORG-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P2 | Aplicar `ssd-modulo` (alta desde postulación, JOB) | — |
| A15 | Reportes | SPEC-RPT-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P3 | Aplicar `ssd-modulo` | — |
| A16 | Facturación y fiscal | SPEC-BIL-001 | 🟨 | — | IN_PROGRESS (ARCA) | P3 | Aplicar `ssd-modulo` | — |
| A17 | Plataforma (admin) | SPEC-PLT-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P3 | Aplicar `ssd-modulo` | — |
| A18 | Negocios (tenancy) | SPEC-TEN-001 | 🟨 | — | IMPLEMENTED (AS-IS) | P3 | Aplicar `ssd-modulo` | — |
| A19 | Integraciones | SPEC-INT-001 | 🟨 | — | IN_PROGRESS (Mercado Pago, ARCA) | P3 | Aplicar `ssd-modulo` | — |
| A20 | Workflow / BPM | SPEC-BPM-001 | 🟨 | — | NOT_STARTED | P3 | Aplicar `ssd-modulo` | — |
| A21 | Contabilidad | SPEC-ACC-001 | 🟨 | — | NOT_STARTED | P3 | Aplicar `ssd-modulo` | — |

## B. Wapsell Red

| # | SSD | Módulo | Nivel SSD | Decisiones | Implementación | Prioridad | Próximo paso | PRs |
|---|---|---|---|---|---|---|---|---|
| B1 | SSD-RED-000 | Arquitectura y contrato de eventos | 🟧 | APROBADAS 2026-12-17 | NOT_STARTED | P0 | Transversal: no lleva vistas; actualizar si cambia | #584 |
| B2 | SSD-IAM-002 | Identidad única | 🟧 | APROBADAS 2026-12-17 | IN_PROGRESS (PR 1 y PR 3 abiertos; PR 4 CHECK pendiente) | P0 | Mergear #585 y #586; luego se absorbe en A6 | #584, #585, #586 |
| B3 | SSD-PRF-001 | N1 Perfiles de la Red | 🟧 | APROBADAS 2026-12-17 | NOT_STARTED (migración propuesta, espera OK) | P0 | OK de la migración y PR de tablas con RLS por persona | #584 |
| B4 | SSD-ATR-001 | N4 Atribución | 🟧 | APROBADAS 2026-12-17 | NOT_STARTED (espera el outbox D2 o su plan B) | P1 | Completar vistas y BPMN; programar tras D2 | #584 |
| B5 | Adenda ORD/SAL | Captura en pedidos y ventas | 🟧 | APROBADAS 2026-12-17 | NOT_STARTED | P1 | Se absorbe en A5 | #584 |
| B6 | SSD-CRE-001 | N2 Creadores | 🟧 | APROBADAS 2026-12-17 | NOT_STARTED | P1 | Completar vistas, BPMN y PI | #584 |
| B7 | SSD-COL-001 | N3 Colaboraciones | ⬜ | — | NOT_STARTED | **P0** | **Escribir con `ssd-modulo` (siguiente)** | — |
| B8 | SSD-SCM-001 | N9 Comisiones de vendedores (ERP) | ⬜ | — | NOT_STARTED | P1 | Escribir (va en paralelo) | — |
| B9 | SSD-JOB-001 | N8 Trabajo | ⬜ | — | NOT_STARTED | P1 | Escribir (va en paralelo) | — |
| B10 | SSD-STL-001 | N5 Liquidaciones de la Red | ⬜ | — | NOT_STARTED | P2 | Bloqueado por **D-RED-02** | — |
| B11 | SSD-SOC-001 | N6 Social | ⬜ | — | NOT_STARTED | P2 | Escribir | — |
| B12 | Adenda EXP | Descubrimiento en Explorer | ⬜ | — | NOT_STARTED | P2 | Escribir | — |
| B13 | SSD-REP-001 | N7 Reputación | ⬜ | — | NOT_STARTED | P3 | Escribir | — |
| B14 | SSD-BST-001 | N10 Impulsa | ⬜ | — | NOT_STARTED | P3 | Escribir | — |
| B15 | Adenda PI | Event logs de la Red | ⬜ | — | NOT_STARTED | P3 | Se absorbe en A13 | — |
| B16 | Adenda OFF/LOY | Cupones de creador y premios | ⬜ | — | NOT_STARTED | P3 | Escribir | — |

## Postergados (fuera del backlog por ahora)

Comunidades, compras grupales, asistente IA y predicción, motor de recomendación. Ver el plan maestro, §2.4.

## Limitaciones

- Los estados de implementación de A1–A4 resumen los PRs conocidos. **Hay que verificarlos contra el código** cuando se trabaje cada módulo.
- A4 Compras: el nivel 🟩 se infiere del tamaño del documento y de su carpeta BPMN. El estado de sus decisiones no se revisó.
- `IMPLEMENTED (AS-IS)` quiere decir que existe código en producción. No quiere decir que cumpla el TO-BE de su SPEC.
