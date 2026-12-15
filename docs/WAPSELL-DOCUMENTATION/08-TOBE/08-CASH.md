# TO-BE — Caja

**Estado:** TO-BE v2 — DRAFT FOR OWNER APPROVAL (OR-B4-043) | **Fecha:** 2026-11-16 | **Autoridad:** subordinado a los Owner Rulings, al Decision Register y a la SPEC General (ISS-08). Cada regla vale por el ruling que cita; lo no decidido figura `OPEN`.

**Fuente en la SPEC General:** SPEC §10.9

## Propósito

El efectivo del Business por turno.

## Reglas

- Caja del Business: apertura → movimientos → arqueo → cierre. `[D-013]`
- Operaciones sensibles con permisos específicos, no por rol. `[OR-B4-023]`
- El arqueo lo confirman dos personas; una diferencia grande necesita autorización. `[RF-09, D-06]`
- Las devoluciones en efectivo salen de la caja abierta. `[OR-B4-034]`
- Toda operación de caja queda en la auditoría. `[OR-B4-041]`

## Permisos

| Acción | Permiso |
|---|---|
| Abrir / cerrar | `CASH_OPEN` / `CASH_CLOSE` |
| Gastos | `CASH_EXPENSE` |
| Ajustes y retiros | `CASH_ADJUST` / `CASH_WITHDRAW` |

## Estado actual (AS-IS, 2026-11-16)

Hecho, auditado. Falta: sumar las cobranzas de cuenta corriente cuando exista esa función.

**Actualización 2026-12-15:** el Owner tomó las 21 decisiones de SPEC-CASH-001 (`06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SPEC-CASH-001_Cash_Management_v0.1.md`) §37.2. Implementadas en PRs #522–#525, #527, #528, #530 y #532 (autorización con `CASH_ADJUST` sin autoautorización, tope por negocio, rechazo, reversión, conteo por billete y a ciegas, historial y detalle de turnos por rol, PIN de quien recibe, inicio del día, fondo fijo editable y alertas sobre turnos).

## Abierto

- ~~Umbral definitivo de diferencia~~ — decidido (D-CASH-02): por negocio, inicial $5.000.
- Pendientes que dependen de otros módulos (anotados en el backlog de cada uno):
  - D-CASH-10, efectivo del repartidor → `05-ORDERS-FULFILLMENT.md`
  - D-CASH-09, cobro de cuenta corriente en efectivo → `07-SALES-PAYMENTS-AR.md`
  - D-CASH-18, depósito bancario como movimiento propio → `07-SALES-PAYMENTS-AR.md`
  - D-CASH-13, eventos de caja por el outbox de la plataforma → `06-SPECIFICATIONS/DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md` §6.3
