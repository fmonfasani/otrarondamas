# Wapsell — Phase 2: Order / Sale Lifecycle Reconciliation

**Document ID:** WPS-COM-ORD-SALE-001  
**Version:** 0.1  
**Status:** DRAFT — PHASE 2 FUNCTIONAL RECONCILIATION  
**Date:** 2026-12-03  
**Parent:** [ERP Core & Financial Domains TO-BE Blueprint v0.1](../../ARCHITECTURE/02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)  
**Normative parent:** General Wapsell SPEC v0.5 (APPROVED — OR-B4)  
**Scope:** Online Order → fulfillment → Sale, plus the separate POS Sale path.

> This document formalizes the latest documented Order/Sale direction and identifies implementation gaps. It does not invent unresolved business rules, change schema/API contracts, or authorize destructive migrations. Owner-approved decisions prevail over this draft.

---

## 1. Purpose

Reconcile the Commerce lifecycle across the approved General SPEC, Owner decisions, current implementation, tests and reporting. The immediate objective is to prevent implementation from following a superseded Sale-creation rule.

This document is limited to Order, Sale and their direct Inventory, Payment, Fulfillment and Reporting boundaries. It does not define the full Payment, Cash or Accounts Receivable contracts.

## 2. Authority and precedence

Apply ISS-08:

`OWNER RULING > DECISION REGISTER > GENERAL SPEC > SPECIALIZED SPEC > TO-BE > AS-IS`

Relevant authority and evidence:

| Source | Direction / evidence | Classification |
|---|---|---|
| OR-B2-012 | Order and Sale are distinct concepts | Owner ruling |
| OR-B2-013 | Original Sale-at-commercial-confirmation direction | Owner ruling, later amended for online Orders |
| OR-B4-056, 2026-11-30 | Online Order becomes a Sale at successful delivery; explicitly amends OR-B2-013 | Owner-authored merged [PR #301](https://github.com/fmonfasani/otrarondamas/pull/301) |
| OR-B4-049 / R8-ORD-002 | Confirmation reserves stock; physical stock exits through the Inventory movement flow | Owner ruling / canonical reconciliation |
| OR-B4-032 | Customer pays after Business confirmation using the Business's Mercado Pago account | Owner ruling |
| OR-B4-001 | Incremental implementation against approved SPEC through reviewed PRs and required CI | Owner ruling |
| PR #321 | Prevents delivered Order and its derived Sale from being counted twice in operational reports | Merged implementation / reporting evidence |

**Interpretation:** OR-B4-056 is the later Owner amendment to OR-B2-013 for online Orders. It does not collapse Order and Sale, does not change the direct POS Sale path, and does not move stock at Sale creation.

## 3. AS-IS verified in the repository

### 3.1 Order state and stock lifecycle

`apps/api/src/orders/order-states.ts` currently defines this transition graph:

| From | Allowed next states |
|---|---|
| RECIBIDO | CONFIRMADO, CANCELADO |
| CONFIRMADO | EN_PREPARACION, LISTO, EN_CAMINO, ENTREGADO, CANCELADO |
| EN_PREPARACION | LISTO, EN_CAMINO, ENTREGADO, CANCELADO |
| LISTO | EN_CAMINO, ENTREGADO, CANCELADO |
| ASIGNADO | EN_CAMINO, ENTREGADO, CANCELADO |
| EN_CAMINO | ENTREGADO, ENTREGA_FALLIDA |
| ENTREGA_FALLIDA | EN_CAMINO, ENTREGADO, CANCELADO |
| ENTREGADO | — |
| PARCIALMENTE_ENTREGADO | — |
| CANCELADO | — |

Current implementation behavior:

- `CONFIRMADO` reserves stock; it is not the physical stock-out.
- For delivery, stock leaves at the first transition to `EN_CAMINO`; for pickup, at `ENTREGADO`.
- A failed delivery returns the goods to their lots while keeping the Order reservation.
- Cancellation is allowed before stock leaves or after a failed delivery; it is terminal.
- State transitions and stock effects run in a SERIALIZABLE transaction with a conditional state claim.

Source: [order-states.ts](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/src/orders/order-states.ts), [orders.service.ts](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/src/orders/orders.service.ts).

### 3.2 Online Order → Sale

`OrdersService.updateStatus` invokes `becomeSale` when the Order reaches `ENTREGADO`. The Sale is created in the same transaction as that transition.

The current `becomeSale` implementation:

1. Checks whether a Sale already exists for the Order and returns it if found.
2. Creates a Sale linked to the Order.
3. Copies the Order's customer, line items, prices, discounts and online channel.
4. Stores the delivery fee separately in `Venta.costoEnvio`.
5. Links approved Order payments that do not yet reference a Sale.
6. Writes a Sale creation audit entry.
7. Does not move stock; the Inventory movement has already occurred in the Order flow.

The schema and migration enforce the Order reference and one-Sale-per-Order relationship. The implementation is additive under migration `20261130010000_venta_al_entregar`.

Source: [orders.service.ts](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/src/orders/orders.service.ts), [migration](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/prisma/migrations/20261130010000_venta_al_entregar/migration.sql).

### 3.3 POS Sale

The POS path creates a Sale directly through `SalesService.create`; it does not require an Order. It calculates the commercial total, creates the Sale and its items, records audit evidence and performs the relevant Inventory stock-out within the transaction.

Source: [sales.service.ts](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/src/sales/sales.service.ts).

### 3.4 Test evidence

The integration suite `p25-repartidores.integration-spec.ts` verifies:

- No Sale exists while the delivery is only `EN_CAMINO`.
- A successful delivery creates one Sale linked to the Order.
- The Sale copies the Order lines and delivery fee.
- The approved Mercado Pago payment is linked to the Sale; the tested flow returns `COBRADA` and zero balance.
- A pickup creates the Sale when handed over at the store.
- Locked, failed and cancelled Orders do not become Sales.
- The Sale creation itself produces no additional stock movement.

Source: [p25-repartidores.integration-spec.ts](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/test/integration/p25-repartidores.integration-spec.ts).

### 3.5 Reporting

Current reports exclude Sales with a non-null `pedidoId` and count the corresponding Order, preventing the same online transaction and payment from being counted twice. This behavior was corrected and tested in merged [PR #321](https://github.com/fmonfasani/otrarondamas/pull/321).

Source: [reports.service.ts](https://github.com/fmonfasani/otrarondamas/blob/main/apps/api/src/reports/reports.service.ts).

---

## 4. Reconciled target contract

### C-ORD-SALE-001 — Distinct aggregates

- Order and Sale remain distinct business records and lifecycles.
- An Order records customer intent, Business confirmation and fulfillment.
- A Sale records the commercial operation under the currently applicable creation rule.
- A POS transaction may create a Sale directly without an Order.

### C-ORD-SALE-002 — Business confirmation

- `CONFIRMADO` is the Business confirmation boundary.
- Confirmation is a Business-authorized action protected by `ORDER_CONFIRM`.
- Confirmation reserves the required stock.
- Customer intent or a customer-side confirmation does not replace the Business-authorized action.
- Exact role-to-permission mapping remains governed by the Authorization SPEC.

### C-ORD-SALE-003 — Online Sale creation

For an online Order:

- The Sale is created only when the Order successfully reaches `ENTREGADO`.
- Delivery and Sale creation are atomic within the Order transition transaction.
- A pickup creates the Sale when the goods are handed over and the Order reaches `ENTREGADO`.
- Failed, cancelled or locked Orders do not create a Sale.
- There is at most one Sale for a given Order.
- The Sale creation step does not issue another stock movement.

### C-ORD-SALE-004 — Payment linkage

- Payment remains an independent lifecycle and source record.
- At Sale creation, approved Order payments without a Sale reference are linked to the new Sale.
- The tested Mercado Pago delivery flow links the approved payment and returns a zero balance.
- Payment approval must continue to be established by verified provider evidence, not by delivery or client assertion.

**OPEN:** whether `ENTREGADO` is permitted when an Order has no approved payment or a partial approved payment, and whether the resulting Sale may carry an outstanding balance / AR obligation. The current code links approved payments but does not, in `becomeSale`, itself reject a zero-payment or partial-payment Order. Do not infer a universal “born paid” invariant from the single tested Mercado Pago path.

### C-ORD-SALE-005 — Delivery fee

- The online Sale stores the delivery fee separately from product `total`.
- OR-B4-056 states the fee is 100% allocated to the courier.
- The Sale and reporting views must not treat the courier fee as product revenue or silently duplicate it.

**OPEN:** the full courier payable/settlement accounting and its relationship to Cash/Treasury remain outside this contract.

### C-ORD-SALE-006 — Inventory boundary

- Confirmation reserves stock.
- Physical stock leaves only through the Inventory stock-out movement defined by the fulfillment path.
- Failed delivery may return stock while preserving the reservation for retry.
- Sale creation does not move stock.
- Cancellation/reversal after physical stock exit must use explicit compensating operations; it must not silently rewrite the confirmed Sale.

### C-ORD-SALE-007 — Reporting deduplication

- A delivered Order and its derived Sale represent one underlying online commercial transaction for operational sales reporting.
- Current reporting counts the Order and excludes its derived Sale from the parallel Sale set.
- POS Sales are counted as Sales because they have no originating Order.
- Reporting must not double-count the payment linked from Order to Sale.

**OPEN:** authoritative date basis and metric semantics (Order creation, payment approval, delivery, Sale creation) for each report/KPI must be explicitly named. PR #321 documents the current operational behavior, not a complete accounting revenue-recognition policy.

---

## 5. Required invariants

| ID | Invariant | Current evidence |
|---|---|---|
| INV-ORD-SALE-001 | One online Order can have at most one derived Sale | Composite uniqueness / idempotent lookup; integration test |
| INV-ORD-SALE-002 | A Sale is not created before successful delivery of an online Order | `updateStatus` + p25 test |
| INV-ORD-SALE-003 | Failed, cancelled or locked Orders do not create a Sale | p25 test |
| INV-ORD-SALE-004 | Sale creation and Order transition to `ENTREGADO` are atomic | Same SERIALIZABLE transaction |
| INV-ORD-SALE-005 | Sale creation does not create a second stock-out | `becomeSale` + p25 test |
| INV-ORD-SALE-006 | Approved Order payments are linked at most once to the derived Sale | Conditional `ventaId: null` update; requires concurrency test review |
| INV-ORD-SALE-007 | POS Sale can exist without an Order | POS `SalesService.create` |
| INV-ORD-SALE-008 | Reports do not count an Order and its derived Sale twice | PR #321 implementation and integration test |

These are contract targets where the cited implementation/test evidence exists; any invariant without independent test coverage remains a test gap, not a verified guarantee.

---

## 6. Open details / decisions not resolved here

1. Payment precondition for successful delivery and Sale creation: fully paid, partially paid, cash-on-delivery, or AR-backed.
2. Whether delivery fee is always collected before delivery or can remain outstanding.
3. Exact cancellation, return, refund and reversal effects after a Sale exists.
4. Sale correction authorization and the complete state transition graph.
5. Whether partial fulfillment can create a partial Sale; `PARCIALMENTE_ENTREGADO` is currently not reachable in `NEXT_STATES`.
6. Canonical date basis and revenue/operations semantics for each report.
7. Exact transaction and retry behavior when Sale creation or payment linkage encounters a recoverable failure.
8. Historical Order/Sale migration and reconciliation for records predating OR-B4-056.

No item above is decided by this document. The existing Owner Decision Register and later Owner Rulings remain authoritative.

---

## 7. Acceptance tests required for closure

- Online Order: confirm → reserve → paid → dispatch → deliver → exactly one Sale; payment linked; no second stock movement.
- Pickup Order: confirm → reserve → ready → hand over → exactly one Sale; no delivery fee unless explicitly applicable.
- Failed delivery: dispatch → failed → stock returned; no Sale; retry → successful delivery → one Sale.
- Cancel before stock exit: terminal Order, reservation released, no Sale.
- Cancel after stock exit but before successful delivery: reject unless a later approved compensation path explicitly allows it.
- Duplicate delivery callback / concurrent delivery attempts: one Order transition and one Sale.
- Payment webhook duplicated or racing with delivery: no duplicate Payment, Sale or allocation.
- Zero/partial payment at delivery: expected result must be defined by an approved Payment/AR policy before this test is finalized.
- Reports: derived Sale + source Order count once; POS Sale counts once; linked Payment counts once.
- Tenant isolation: no Order, Sale, payment or courier effect may cross Business boundaries.

---

## 8. Implementation boundary

This document is a Phase 2 functional reconciliation draft. It does not authorize a new schema, API contract, migration or production behavior by itself.

The already merged OR-B4-056 implementation remains the current accepted behavior under the approved General SPEC and its Owner ruling. New changes should be limited to verified defects or explicitly approved follow-up slices, each with:
- traceability to the applicable Owner ruling / approved SPEC;
- acceptance tests for the changed behavior;
- tenant-isolation coverage;
- CI gates required by OR-B4-001;
- migration and rollback plan if persistence changes are involved.

---

## 9. Source references

- [General Wapsell SPEC v0.5](../../../06-SPECIFICATIONS/CANONICAL/00-WAPSELL-SPEC-GENERAL.md)
- [Commerce SPEC](../../../06-SPECIFICATIONS/CANONICAL/02-COMMERCE-SPEC.md)
- [Commerce domain contracts](02-COMMERCE-CONTRACTS.md)
- [Owner approval OR-B4 / incremental implementation authorization](../../../03-DECISIONS/54-OR-B4-SPEC-GENERAL-APPROVAL-2026-11-10.md)
- [OR-B4-056 implementation PR #301](https://github.com/fmonfasani/otrarondamas/pull/301)
- [Reporting deduplication PR #321](https://github.com/fmonfasani/otrarondamas/pull/321)
- [Orders service](../../../../../apps/api/src/orders/orders.service.ts)
- [Order state transitions](../../../../../apps/api/src/orders/order-states.ts)
- [Sales service](../../../../../apps/api/src/sales/sales.service.ts)
- [Reporting service](../../../../../apps/api/src/reports/reports.service.ts)
- [Order delivery integration tests](../../../../../apps/api/test/integration/p25-repartidores.integration-spec.ts)

---

## 10. Change history

| Version | Date | Status | Description |
|---|---|---|---|
| 0.1 | 2026-12-03 | DRAFT — PHASE 2 RECONCILIATION | Reconciles OR-B4-056 with Order/Sale, Inventory, Payment and Reporting behavior; records open payment/AR and revenue-recognition details. |
