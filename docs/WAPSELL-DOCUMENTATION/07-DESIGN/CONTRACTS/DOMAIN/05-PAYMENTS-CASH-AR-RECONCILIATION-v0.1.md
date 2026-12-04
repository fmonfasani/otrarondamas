# Wapsell — Phase 2: Payments, Cash & Accounts Receivable Reconciliation

**Document ID:** WPS-FIN-PAY-CASH-AR-001  
**Version:** 0.1  
**Status:** DRAFT — PHASE 2 FUNCTIONAL RECONCILIATION  
**Date:** 2026-12-03  
**Parent:** [ERP Core & Financial Domains TO-BE Blueprint v0.1](../../ARCHITECTURE/02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)  
**Normative parent:** General Wapsell SPEC v0.5 (APPROVED — OR-B4)  
**Scope:** Payment records and provider flows, operational Cash effects, Accounts Receivable model and their current integration boundaries.

> This document is an evidence-based reconciliation, not a new Owner ruling. It does not authorize schema/API changes, migrations, model consolidation, production integrations or accounting policy. Latest Owner Rulings and the approved General SPEC prevail. Open policies remain open.

> **Phase 3 closure note (2026-12-03):** the functional selections P3-01 through P3-15 have since been explicitly recorded in [Phase 3 Owner Decisions v0.2](06-ERP-PHASE3-OWNER-DECISIONS-v0.1.md). This Phase 2 document remains the historical AS-IS evidence baseline; its earlier OPEN labels are superseded only where the Phase 3 Owner Decisions package records an explicit selection. Technical details remain governed by the [Payments, Cash & AR Technical Contract v0.1](06-PAYMENTS-CASH-AR-TECHNICAL-CONTRACT-v0.1.md), which is still DRAFT.

---

## 1. Executive summary

The repository contains three financial subdomains with different levels of maturity:

1. **Payments:** two distinct persistence and service paths coexist: operational `Pago` (approved/manual collections and order payments) and gateway-oriented `Payment` (provider intents, webhooks and refunds). Their states, relations, controllers and provider behavior are not interchangeable.
2. **Cash:** the cash-register lifecycle is implemented with opening, movements, cash count, authorization and close. Cash movements are operational drawer evidence, not accounting entries or a universal mirror of all Payments.
3. **Accounts Receivable (AR):** `CuentaCorriente`, `Deuda` and `AplicacionPago` models exist, but this inspection did not find a dedicated AR application service implementing debt creation, payment allocation and customer balance reconciliation. Model presence is not proof of an executable AR lifecycle.

**Highest-priority findings:**

- The gateway service currently attempts Stripe first and falls back to Mercado Pago. OR-B4-016 makes Mercado Pago the MVP provider and Stripe a later option for Businesses outside LatAm. This is a source-level priority mismatch requiring contract and route reconciliation.
- The operational sale-payment path writes `Pago` and, for cash, `MovimientoCaja` in one transaction while requiring an open register.
- The ADM-004 trace records a second/manual payment path that can approve a cash `Pago` without creating a cash movement when no opening exists. Confirm route reachability and current consumers before remediation.
- The cash count includes a `DeudaCobro` movement category, but the Cash service explicitly states that AR collection is not implemented and the calculated debt-cash amount is currently zero.
- A customer-wide AR balance must not be inferred from the per-Sale balance (`Sale total − approved payments`) or from the existence of `CuentaCorriente.saldo`.

No production defect or historical financial discrepancy is asserted without runtime/database evidence.

---

## 2. Normative decisions

| Decision | Owner-approved direction | Consequence for this reconciliation |
|---|---|---|
| OR-B4-016 | Mercado Pago is the real MVP integration; Stripe only when Businesses exist outside LatAm | Mercado Pago-first MVP path; current Stripe-first source flow is a mismatch to reconcile |
| OR-B4-032 | Each Business uses its own Mercado Pago account; customer pays after Business confirmation | Provider account ownership is Business-scoped; payment initiation follows Business confirmation |
| OR-B4-033 | Only Owner configures the payment account | Account connection/configuration must not be exposed to other Membership roles |
| OR-B4-021 | Accounts Receivable / Cuentas Corrientes is in MVP | AR is in scope, but the current implementation lifecycle must be completed and verified |
| R8-PAY-002 | Payment is independent of Sale; partial payment and multiple Payments are valid; overpayment rejected by default; refunds are explicit and traceable; reconciliation is separate | Do not collapse Sale and Payment states or treat reconciliation as Cash/AR reconciliation |
| R8-PAY-003 | Approved Payment may have method-dependent Cash effects; Payment and AR application are separate; Payment may exist without AR; partial Payment does not automatically create AR; refund may create compensating Cash effect | No universal Payment → Cash or Payment → AR side effect |
| OR-B4-001 | Incremental implementation against approved SPEC through reviewed PRs and required CI | Future changes require scoped PRs, tests, tenant isolation and CI |
| OR-B4-023 | Cash operations use specific Permissions | Keep authorization through canonical permission catalogue; do not infer role matrix here |
| D-013 / R5-CASH | Business-owned Cash lifecycle; closed Cash is not directly edited; sensitive operations require specific Permissions | Preserve cash lifecycle and compensating/authorized correction boundary |

The older R8-ORD-002 text that originally stated Sale-at-confirmation was later amended for online Orders by OR-B4-056. The Order/Sale reconciliation is maintained separately in [WPS-COM-ORD-SALE-001](03-ORDER-SALE-LIFECYCLE-RECONCILIATION-v0.1.md).

---

## 3. AS-IS — Payment records and service paths

### 3.1 Operational `Pago`

The Prisma `Pago` model is used by the operational Sales and Orders flows. It includes:

- Business, optional User, optional Sale and Order references;
- optional `deudaId`;
- amount, method and `EstadoPago`;
- received amount / change for cash;
- reference and idempotency key;
- relations to `AplicacionPago` and Order refund records.

The operational Sale payment path in `SalesService.createPayment()`:

1. Loads the Sale and approved Payments.
2. Rejects an annulled Sale.
3. Computes outstanding Sale balance using Decimal arithmetic.
4. Rejects amounts above the remaining balance.
5. For cash, requires an open register and validates received amount/change.
6. Re-reads balance under a Sale row lock inside a transaction.
7. Creates `Pago` as `APROBADO`.
8. For cash, locks the open Cash register and creates a `MovimientoCaja` of type `Venta` in the same transaction.
9. Writes an audit record.
10. Supports idempotent replay by key.

The amount posted to Cash is the amount collected, not the cash handed over including change.

Source: [SalesService](../../../../../apps/api/src/sales/sales.service.ts), [CreateSalePaymentDto](../../../../../apps/api/src/sales/dto/create-sale-payment.dto.ts).

### 3.2 Gateway-oriented `Payment`

A separate Prisma `Payment` model is used by `PaymentService`. It is linked to a Sale and contains:

- provider name and provider payment ID;
- `PENDING / COMPLETED / FAILED / CANCELLED` status vocabulary;
- currency, method and provider metadata;
- `PaymentIntent`, `PaymentWebhook` and `Refund` relations.

The service exposes provider intent creation, confirmation, refund and webhook handling. The current source:

- attempts Stripe first;
- falls back to Mercado Pago if the Stripe intent call throws;
- confirms a provider intent and changes `Payment.estado` to `COMPLETED`;
- records provider webhook events with a unique provider event ID;
- updates `Payment` and `Refund` states through webhook handlers.

Source: [PaymentService](../../../../../apps/api/src/payments/payment.service.ts), [PaymentController](../../../../../apps/api/src/payments/payment.controller.ts), [Payment README](../../../../../apps/api/src/payments/README.md).

### 3.3 The two payment models are not a single lifecycle

| Dimension | `Pago` | `Payment` |
|---|---|---|
| Primary purpose | Operational collection / Sale or Order payment | External gateway intent and provider transaction |
| State vocabulary | `EstadoPago` enum (operational) | String states such as `PENDING`, `COMPLETED`, `FAILED`, `CANCELLED` |
| Main relation | Optional Sale / Order / debt reference | Required Sale |
| AR allocation | Has `AplicacionPago` relation | No direct AR allocation relation shown |
| Cash | Cash collection may create `MovimientoCaja` | No Cash movement creation in the inspected gateway PaymentService |
| Provider lifecycle | Operational state and provider-specific metadata may be elsewhere | Intent / webhook / refund lifecycle |
| Refund | Order refund relation in the shown model | Provider Refund model |

The two models must not be merged, deleted or mapped by matching status names alone. Before any consolidation, establish:
- all controller routes and consumers;
- which flow creates which model for each channel;
- how Mercado Pago provider IDs map to `Pago` / `Payment`;
- historical data volume and cross-reference completeness;
- duplicate charge and webhook replay behavior;
- refund and partial-refund semantics;
- cash and AR side effects;
- a reversible migration and reconciliation report.

### 3.4 Provider priority mismatch

OR-B4-016 requires Mercado Pago for the MVP. OR-B4-032 and OR-B4-033 define Business-owned provider account and Owner-only configuration.

The inspected `PaymentService.createPaymentIntent()` currently initializes Stripe as primary and tries Mercado Pago only after an exception. The README also documents Stripe as primary. This conflicts with the approved MVP provider priority.

**Disposition:** functional/technical contract mismatch to correct in a dedicated, tested implementation slice after route and provider configuration are reconciled. This document does not change the provider routing.

### 3.5 Webhook boundary

The Payment controller verifies provider signatures before dispatch. The controller source also documents that the routes remain behind the global JWT guard while provider callbacks do not carry a Wapsell JWT; it states that real deliveries are therefore rejected until the route/authentication arrangement is changed.

Treat this as a source-level integration readiness risk. Verify the current guard configuration and live provider setup before describing it as a production outage. A webhook must authenticate the provider signature and resolve the Business from the stored Payment/Refund record, never from a caller-supplied tenant ID.

---

## 4. AS-IS — Cash lifecycle

The `CashRegisterService` implements the operational lifecycle:

`ABIERTA → EN_ARQUEO → CERRADA`

Observed operations:

- `open()`: locks the Cash register row, prevents a second active opening, creates the opening, changes register status and writes audit.
- `registerMovement()`: locks the same register row, requires an open register and writes a movement with Business, register, opening, user, type, amount and description.
- `countCash()`: requires distinct outgoing and incoming users, locks the register, reads movements and computes expected physical cash.
- `authorizeCashCount()`: links a separately validated authorization to a count that exceeded the reference threshold.
- `close()`: locks the register, requires a count, blocks closing when the difference exceeds the reference threshold without authorization, closes the opening/register and writes audit.

The shared Cash lock serializes cash movement writes with count and close, preventing a movement from committing after the count snapshot or after closure has started.

### 4.1 Expected cash calculation

The current implementation calculates:

`opening float + cash Sale collections + DeudaCobro collections + manual Income − Expenses/Withdrawals/Refunds`

The source explicitly states that the debt-collection module is not implemented; `DeudaCobro` therefore contributes zero today.

Cash expected is an operational drawer reconciliation. It is not:
- total Payments;
- Sale revenue;
- profit;
- a bank balance;
- a customer AR balance;
- a general ledger balance.

### 4.2 Cash method effects verified in source

| Operation / method | Current effect | Evidence / limit |
|---|---|---|
| Cash collection against Sale through `SalesService.createPayment()` | Approved `Pago` + `MovimientoCaja(Venta)` atomically; requires open Cash | Verified in source |
| Transfer / QR through the same Sale payment DTO | `Pago` created; no physical cash movement in this method | Verified in source; bank reconciliation is separate |
| Manual Cash movement | Requires open register and is recorded/audited | Verified in Cash service |
| Refund in Cash | Cash count subtracts movement type `Devolucion` | Does not establish the complete refund workflow |
| AR debt collection | Cash count has `DeudaCobro` category but service says AR collection is not implemented | No executable collection flow verified |
| Gateway Payment approval | No Cash movement in inspected `PaymentService` | Does not prove no other integration path exists |

### 4.3 Divergent manual payment path

The ADM-004 source audit records a second/manual payment path that can create an approved `Pago` even when no Cash opening exists, silently omitting `MovimientoCaja`. It differs from `SalesService.createPayment()`, which rejects cash collection when the register is closed.

This is a high-priority source-level contract divergence. The ADM-004 audit itself warns that route reachability, controller wiring, permissions, UI call sites and tests must be checked before remediation.

**No assumption:** this document does not assert that the divergent path is currently exposed to end users or that production data is affected.

---

## 5. AS-IS — Accounts Receivable

### 5.1 Existing persistence structures

The Prisma schema includes:

- `CuentaCorriente`: Business + Customer unique account and a `saldo` field.
- `Deuda`: Business + Customer, optional Sale, total amount, pending amount, optional due date and optional account relation.
- `AplicacionPago`: joins a Payment and a Debt with an applied amount.
- `Pago`: may reference a debt and has a collection of `AplicacionPago` rows.

These structures provide a persistence starting point, but the current repository tree and inspected service inventory did not reveal a dedicated AR service implementing the complete lifecycle.

### 5.2 What is not verified

The following must not be treated as implemented solely because the schema has models/fields:

- automatic debt creation from an unpaid/partially paid Sale;
- customer-wide account balance maintenance;
- debt aging and due-date policy;
- payment allocation to one or multiple debts;
- overpayment / unapplied credit treatment;
- reversal of payment applications;
- collection receipt and Cash integration;
- AR statements and customer balance reconciliation.

The existing per-Sale balance is derived from Sale total minus approved Sale payments. It is not the same as the customer-wide AR balance.

### 5.3 Owner-approved AR boundary

OR-B4-021 includes Accounts Receivable in the MVP. R8-PAY-002 and R8-PAY-003 establish:

- Payment and AR application are separate;
- a Payment may exist without creating an AR obligation;
- a Payment may be applied totally or partially to one or more eligible AR obligations;
- partial Payment does not automatically create AR;
- debt creation rules and allocation strategy remain open.

Therefore, no rule such as “every unpaid Sale automatically creates Debt” may be implemented until the applicable Commerce/AR rule is approved.

---

## 6. Reconciled target domain boundaries

### 6.1 Payments

Payments owns:
- provider interaction and external transaction identity;
- manual and provider-driven approval/rejection/cancellation;
- partial and multiple payments;
- overpayment rejection by default;
- explicit traceable refund/reversal;
- payment reconciliation as a distinct process.

Payments does not own:
- Sale existence/state;
- Cash drawer lifecycle;
- AR debt creation or allocation;
- accounting journal recognition.

### 6.2 Cash

Cash owns:
- Business cash register(s) and opening lifecycle;
- physical cash movements;
- cash count, difference authorization and close;
- immutable closed shift history and compensating correction;
- method/evidence-aware Cash posting.

Cash does not own:
- external provider settlement status;
- bank reconciliation;
- AR debt/application;
- revenue recognition or accounting ledger.

### 6.3 Accounts Receivable

AR owns:
- Customer obligations within a Business;
- debt balance and due status;
- application of approved Payments to eligible debts;
- unapplied amounts only if a future explicit Owner policy permits them;
- customer account statements and reconciliation.

AR does not own:
- provider approval;
- physical Cash movement;
- Sale lifecycle;
- general ledger.

---

## 7. Cross-domain effect matrix

| Source event | Payment effect | Cash effect | AR effect | Status |
|---|---|---|---|---|
| Manual Cash collection on Sale | Create approved `Pago` | Create `Venta` movement in same transaction | None automatically implied | Current path verified |
| Transfer / QR collection on Sale | Create approved `Pago` | No physical drawer movement | No automatic AR allocation implied | Current path verified |
| Provider payment approved | Update provider `Payment` | Method/evidence-dependent; do not post to physical Cash by default | May be allocated separately if an eligible debt exists | Owner rule; exact mapping open |
| Payment approved, no AR debt | Preserve Payment | Method-dependent | No AR application | Owner rule |
| Payment applied to Debt | Preserve Payment and record application | Depends on actual collection method and evidence | Reduce applicable debt balance | Concept approved; mechanism open |
| Partial Payment | Preserve partial Payment | Method-dependent | Does not itself create AR | Owner rule |
| Refund/reversal | Explicit compensating Payment operation | Compensating movement when applicable | Reverse/reconcile applications as defined by AR contract | Owner boundary; details open |
| Sale cancellation | Do not erase historical Payment | Compensating Cash effect where applicable | Reconcile debts/applications | Owner boundary; details open |
| Cash close | No Payment lifecycle change | Freeze/close operational shift | No AR settlement | Current Cash boundary |

---

## 8. Contract candidates and invariants

The following are candidate functional contracts for review, grounded in existing Owner rulings. They are not yet approved technical contracts.

| ID | Candidate invariant | Source |
|---|---|---|
| INV-PAY-001 | Payment lifecycle is independent from Sale lifecycle | R8-PAY-002 |
| INV-PAY-002 | Partial Payments and multiple Payments may settle a Sale | R8-PAY-002 |
| INV-PAY-003 | Overpayment is rejected by default | R8-PAY-002 |
| INV-PAY-004 | Refund/reversal preserves original Payment history | R8-PAY-002 / R8-PAY-003 |
| INV-PAY-005 | Payment reconciliation is distinct from Cash and AR reconciliation | R8-PAY-002 |
| INV-CASH-001 | Cash writes, count and close serialize against the same register lock | Current source evidence |
| INV-CASH-002 | A cash collection through the canonical Sale payment path and its Cash movement commit atomically | Current source path; must be reconciled across all reachable routes |
| INV-CASH-003 | A closed Cash shift is not directly mutated | D-013 / C-CASH-003 |
| INV-AR-001 | Payment approval alone does not imply AR application | R8-PAY-003 |
| INV-AR-002 | A Payment may exist without an AR obligation | R8-PAY-003 |
| INV-AR-003 | Partial Payment does not automatically create AR | R8-PAY-003 |
| INV-AR-004 | An AR application must be traceable to a Payment and a specific Debt | R8-PAY-003 / schema model |
| INV-TEN-001 | Every Payment, Cash movement, Debt and application is Business-scoped | General SPEC / tenant model |

---

## 9. Priority gaps and remediation sequence

| Priority | Gap | Required next work | Can implement now? |
|---|---|---|---|
| P0 | Two payment models and route consumers not reconciled | Build route → service → model → UI → test call graph; define canonical responsibilities and coexistence | No consolidation until approved |
| P0 | Stripe-first source conflicts with Mercado Pago MVP priority | Reconcile provider strategy, Business account setup and webhook route security; define acceptance tests | A targeted correction may be separately authorized under OR-B4-001 after contract review |
| P0 | Cash payment path divergence | Verify both routes are reachable; characterize closed-register behavior and historical records; test atomicity | No behavior change until route authority and intended exception are clear |
| P1 | AR data model exists without verified lifecycle | Specify debt creation, eligibility, due date, payment allocation, reversal and customer balance | Specification now; implementation after contracts are approved |
| P1 | Cash collections of AR absent | Define collection entry point and method-specific Cash effects | Specification now; implementation after AR/Cash contract |
| P1 | Gateway Payment and operational Pago status mapping | Define canonical payment identity and mapping; preserve provider IDs and history | No model consolidation yet |
| P1 | Webhook auth/readiness uncertainty | Verify guards, signature verification, provider callback reachability and idempotent replay | Test/diagnostic work now; routing changes separately |
| P2 | Bank/external settlement reconciliation | Define provider/bank settlement reconciliation, fees and timing | Later specialized spec |
| P2 | Full Accounting/Fiscal | Keep after MVP under OR-B4-043 | Not in current scope |

---

## 10. Acceptance tests required

### Payments
- Manual cash payment with open Cash creates exactly one approved operational `Pago` and one linked movement.
- Cash payment with no open register cannot silently create a paid-without-cash-evidence state.
- Transfer/QR does not increase physical cash expected.
- Multiple partial Payments settle the Sale without exceeding total.
- Overpayment is rejected using exact Decimal semantics.
- Duplicate request/idempotency key does not duplicate Payment or Cash movement.
- Provider intent retry returns the valid existing intent or follows a documented expired-intent path.
- Provider webhook signature is validated; duplicate event is idempotent; Business identity comes from stored records.
- Refund/reversal is traceable and cannot exceed the refundable remainder.

### Cash
- Opening, movement, count, authorization and close are serialized.
- No movement can commit after the count snapshot or after close begins.
- Cash Sale movement amount excludes change returned.
- A closed shift cannot be directly edited.
- Refund movement is recorded only under an approved refund workflow.

### Accounts Receivable
- Debt creation follows an explicit approved eligibility rule.
- Payment can be applied partially and/or across debts only within approved allocation rules.
- Application cannot exceed Payment unapplied amount or Debt outstanding amount.
- Duplicate application is idempotent.
- Reversal preserves history and restores balances consistently.
- Customer balance reconciles to opening balance + debts − applications + approved adjustments.
- AR collection updates Cash only according to its actual payment method/evidence.
- Tenant isolation applies to every read/write and relation.

---

## 11. Owner decisions / explicit open items

This reconciliation does not resolve:

1. Canonical model strategy: retain `Pago` and `Payment` as separate bounded contexts with explicit mapping, or consolidate through a future migration.
2. Canonical endpoint and route for each manual/provider payment use case.
3. Provider routing behavior in MVP and exact Mercado Pago product/API flow.
4. Provider callback authentication and deployment readiness.
5. Payment-method catalogue and evidence semantics.
6. Whether non-cash manual methods require external reconciliation before `APROBADO`.
7. Debt creation trigger: Sale confirmation, delivery, explicit credit sale, or another approved condition.
8. Due date, terms and credit limit policy.
9. Allocation ordering when a Payment can apply to multiple debts.
10. Unapplied funds and customer-credit/surplus behavior.
11. Cash effect for each Payment method and provider settlement stage.
12. AR collection workflow and its Cash effect.
13. Cash adjustment and closed-period correction workflow.
14. Refund allocation reversal and Cash compensation.
15. Historical reconciliation for existing `Pago`, `Payment`, `Deuda`, `AplicacionPago` and `MovimientoCaja` rows.

---

## 12. Evidence and limitations

- Source inspection covered the approved decision files R8-PAY-002 / R8-PAY-003, the existing Payments/Cash contracts, ADM-004 source trace, `SalesService`, `PaymentService`, Payment controllers, `CashRegisterService`, Prisma models and related test paths.
- The ADM-004 trace is source-level and explicitly says runtime was not verified.
- No production database was queried.
- No test suite was executed locally in this documentation-only pass.
- This document does not certify current provider callback reachability, actual production route use, financial reconciliation, or maintained AR balances.

---

## 13. Source references

- [General Wapsell SPEC v0.5](../../../06-SPECIFICATIONS/CANONICAL/00-WAPSELL-SPEC-GENERAL.md)
- [OR-B4 Owner approval / incremental implementation authorization](../../../03-DECISIONS/54-OR-B4-SPEC-GENERAL-APPROVAL-2026-11-10.md)
- [R8-PAY-002 Owner decision](../../../03-DECISIONS/39-R8-PAY-002-OWNER-DECISION-PAYMENT-LIFECYCLE-RECONCILIATION-2026-10-03.md)
- [R8-PAY-003 Owner decision](../../../03-DECISIONS/41-R8-PAY-003-OWNER-DECISION-PAYMENT-CASH-AR-EFFECTS-2026-10-03.md)
- [Existing Payments/Cash domain contracts](04-PAYMENTS-CASH-CONTRACTS.md)
- [ADM-004 Payment/Sale/Cash trace](../../../06-SPECIFICATIONS/SPECIALIZED/04-ADM-004-PAYMENT-CASH-TRACE.md)
- [TO-BE Sales / Payments / AR](../../../08-TOBE/07-SALES-PAYMENTS-AR.md)
- [TO-BE Cash](../../../08-TOBE/08-CASH.md)
- [SalesService](../../../../../apps/api/src/sales/sales.service.ts)
- [PaymentService](../../../../../apps/api/src/payments/payment.service.ts)
- [PaymentController](../../../../../apps/api/src/payments/payment.controller.ts)
- [CashRegisterService](../../../../../apps/api/src/cash-register/cash-register.service.ts)
- [Prisma schema](../../../../../apps/api/prisma/schema.prisma)

---

## 14. Change history

| Version | Date | Status | Description |
|---|---|---|---|
| 0.1 | 2026-12-03 | DRAFT — PHASE 2 RECONCILIATION | Source-backed reconciliation of Payment, Cash and AR boundaries; records duplicate models, provider-priority mismatch, Cash route divergence and missing verified AR lifecycle. |
