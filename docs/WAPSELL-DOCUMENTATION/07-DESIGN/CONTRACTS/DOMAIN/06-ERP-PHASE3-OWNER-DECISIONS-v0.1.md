# Wapsell — Phase 3: Payments, Cash & AR Owner Decision Package

**Document ID:** WPS-ERP-P3-OWNER-DECISIONS-001  
**Version:** 0.2  
**Phase:** 3 — Functional decision closure  
**Status:** OWNER DECISIONS RECORDED — TECHNICAL CONTRACT PENDING  
**Date:** 2026-12-03  
**Parent:** [ERP Core & Financial Domains TO-BE Blueprint v0.1](../ARCHITECTURE/02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)  
**Supporting reconciliation:** [Phase 2 Payments, Cash & AR Reconciliation v0.1](05-PAYMENTS-CASH-AR-RECONCILIATION-v0.1.md)  
**Normative authority:** Owner Rulings and Decision Register; General Wapsell SPEC v0.5 remains the approved normative parent.

> This package records the Owner's explicit selections for all 15 Phase 3 decisions, together with alternatives, operational consequences, dependencies and acceptance criteria. These functional rulings close the decision-selection step only. They do not by themselves approve detailed technical contracts, schema/API changes, migrations, permission changes, accounting policy or production implementation. Existing Owner Rulings remain authoritative; any conflict must be resolved by an explicit amendment.

---

## 0. Purpose, scope and decision protocol

### 0.1 Purpose

Close the functional decisions required before detailed technical contracts can be approved for Payments, operational Cash and Accounts Receivable (AR).

The package is deliberately decision-oriented. It does not repeat the AS-IS inventory from Phase 2 and does not select a persistence model merely because it is already present in Prisma.

### 0.2 In scope

- Payment identity and coexistence of `Pago` and `Payment`.
- Canonical payment routes and provider behavior.
- Provider callback authentication and payment-method evidence.
- Manual payment approval.
- AR debt eligibility, credit terms, due dates and allocations.
- Unapplied customer funds.
- Payment-method-specific Cash effects and AR collection.
- Cash corrections, refunds, reversals and historical reconciliation.

### 0.3 Out of scope

- Electronic invoicing, ARCA, tax calculation and fiscal posting.
- General Ledger, accounting recognition, chart of accounts and financial statements.
- Purchases / Accounts Payable.
- Microservice extraction, Kafka adoption or infrastructure replacement.
- Schema/API design, migration scripts, permission implementation or production code.

### 0.4 Authority and approval rules

1. Existing Owner Rulings and General SPEC v0.5 prevail.
2. Each decision below remains **OPEN** until the Owner explicitly selects or amends an option.
3. Recommendations are proposals for review, not inferred approvals.
4. A decision that changes an approved Owner ruling requires an explicit amendment to that ruling.
5. After approval, the Decision Register and affected canonical/specialized specifications must be updated before implementation.
6. Implementation remains incremental under OR-B4-001, with tests and CI. Destructive migration, data deletion, permission cutover or scope expansion requires separate explicit authorization.

### 0.5 Decision priority

| Priority | Meaning |
|---|---|
| P0 | Blocks a safe, unambiguous payment/cash flow or risks financial integrity |
| P1 | Blocks complete AR behavior or a reliable customer balance |
| P2 | Required for historical correctness, operations or later reconciliation; can be sequenced after core rules |

---

## 1. Decision register

| ID | Priority | Decision | Current status | Depends on |
|---|---|---|---|---|
| P3-01 | P0 | Payment model coexistence and canonical identity | OPEN | Route and data lineage |
| P3-02 | P0 | Canonical manual-payment route | OPEN | P3-01, P3-03 |
| P3-03 | P0 | Mercado Pago provider priority and account routing | OPEN technical detail; MVP priority already approved | OR-B4-016, OR-B4-032/033 |
| P3-04 | P0 | Provider callback authentication and readiness | OPEN | P3-03 |
| P3-05 | P0 | Payment methods and evidence catalogue | OPEN | P3-06, P3-11 |
| P3-06 | P0 | Manual non-cash payment approval semantics | OPEN | P3-05 |
| P3-07 | P1 | AR debt creation trigger and eligibility | OPEN | Commerce lifecycle |
| P3-08 | P1 | Credit terms, due dates and credit limits | OPEN | P3-07 |
| P3-09 | P1 | Payment allocation ordering | OPEN | P3-07, P3-10 |
| P3-10 | P1 | Unapplied funds / customer credit | OPEN | P3-09 |
| P3-11 | P0 | Payment method → Cash effect and posting timing | OPEN | P3-05, P3-06 |
| P3-12 | P1 | AR collection workflow and Cash integration | OPEN | P3-05, P3-11 |
| P3-13 | P1 | Cash adjustments and closed-shift correction | OPEN | Existing Cash contract / R5-CASH-002 |
| P3-14 | P1 | Refund/reversal effects across Payment, Cash and AR | OPEN | P3-09, P3-11, P3-13 |
| P3-15 | P2 | Historical financial-record reconciliation | OPEN | P3-01 through P3-14 |

---

## 2. Owner decisions

### P3-01 — Payment model coexistence and canonical identity

**Problem / evidence**

The repository contains two distinct records and service paths:

- `Pago`: operational/manual collection, Sale/Order references, potential AR application and Cash effects.
- `Payment`: gateway intent/provider transaction, webhook and Refund lifecycle.

Their relations and state vocabularies are not equivalent. Phase 2 has not established a complete route-to-model-to-provider lineage or duplicate-charge history.

**Decision required**

Choose the target coexistence strategy:

- **A — Keep both as separate bounded records with an explicit, durable cross-reference.** One record represents the commercial collection; the other represents provider execution. Define the authoritative lifecycle owner and prohibit duplicate economic collection.
- **B — Consolidate into one canonical Payment aggregate through a separately approved, reversible migration.**
- **C — Retain both without a shared identity contract.** Not recommended; it leaves reconciliation and idempotency ambiguous.

**Proposed default for review:** A, as the lowest-risk transition. Do not merge or delete either model until lineage, historical records, route consumers and refund behavior are proven.

**Acceptance criteria**

- Every collection has one unambiguous business identity and Business scope.
- Provider transaction/intent IDs are unique within provider scope and traceable to the collection.
- Duplicate requests and webhook replays cannot create duplicate economic effects.
- Both records, if retained, have documented ownership and allowed state transitions.
- Historical mapping coverage and exceptions are measurable.

**Blocking:** P0. No model consolidation or destructive migration is authorized.

### P3-02 — Canonical manual-payment route

**Problem / evidence**

ADM-004 identifies two controller handlers declaring the same route template, `POST /ventas/:id/pagos`, delegating to different services. One rejects cash collection without an open register; the other can approve a cash payment without creating a Cash movement. Runtime route resolution and active client usage have not been verified.

**Decision required**

- **A — One canonical route/service for all manual Sale collections; retire the duplicate route only after consumer and compatibility analysis.**
- **B — Separate explicitly versioned/use-case routes (e.g. POS collection vs administrative registration), each with distinct authorization and semantics.**
- **C — Keep duplicate route declarations.** Not recommended.

**Proposed default for review:** A, unless the Owner confirms a distinct administrative use case that requires B.

**Acceptance criteria**

- Exactly one effective handler per HTTP method/path.
- Frontend and API consumers are inventoried.
- DTO differences and backward compatibility are documented.
- Cash with a closed register follows one explicit rule.
- HTTP tests prove handler selection, authorization, amount validation, atomicity and tenant isolation.

**Blocking:** P0. Do not select a handler by guessing framework registration order.

### P3-03 — Provider priority and Business account routing

**Approved baseline**

OR-B4-016 sets Mercado Pago as MVP provider priority and Stripe later for Businesses outside Latin America. OR-B4-032/033 require Business-owned provider accounts and Owner-only account configuration.

**Decision required**

Confirm the operational interpretation:

- **A — Mercado Pago is the only enabled external provider for MVP Businesses in the current launch geography; Stripe is disabled until a separately approved regional capability.**
- **B — Mercado Pago is default, with Stripe selectively enabled for eligible Businesses outside LatAm under an explicit region/capability rule.**
- **C — Stripe-first with Mercado Pago fallback.** Conflicts with the approved MVP priority and is not available without an explicit amendment.

**Proposed default for review:** A for the Argentina MVP; preserve B as a later extension.

**Acceptance criteria**

- Provider selection is deterministic from Business configuration and supported geography.
- No fallback silently changes provider after a payment intent may have been created.
- Credentials are Business-scoped; only the Owner configures them.
- Provider availability and failure states are visible and auditable.
- Tests cover disabled provider, missing credentials, provider outage and retry.

**Blocking:** P0 for provider implementation. The existing Stripe-first behavior must not be treated as approved.

### P3-04 — Provider callback authentication and readiness

**Problem / evidence**

Phase 2 found signature-verification code and a source comment indicating provider callbacks may still be behind the global JWT guard. Actual runtime route exposure and provider configuration are not certified.

**Decision required**

Confirm the security boundary:

- **A — Public network route protected by provider signature verification, timestamp/replay controls where supported, event idempotency and Payment-to-Business lookup from stored records.**
- **B — Provider callback gateway/proxy validates provider authenticity and forwards authenticated events to an internal endpoint.**
- **C — JWT-only callback authentication.** Not suitable for providers that cannot present a Wapsell JWT.

**Proposed default for review:** A, using the provider's supported signature mechanism and strict event deduplication.

**Acceptance criteria**

- Callback does not trust a caller-supplied Business/Tenant identifier.
- Signature is validated before state mutation.
- Event ID/provider scope is idempotent.
- Invalid, replayed, stale and unknown-reference callbacks are safely rejected or quarantined.
- End-to-end callback reachability is verified in a controlled environment.

**Blocking:** P0 before enabling live provider callbacks.

### P3-05 — Payment methods and evidence catalogue

**Decision required**

Approve the MVP method catalogue and evidence required for each method. Candidate catalogue:

| Method | Candidate evidence | Cash classification |
|---|---|---|
| Physical cash | Amount received, change returned, operator, open Cash session | Physical drawer |
| Bank transfer | Transfer reference and confirmation evidence | Bank / external, not physical drawer |
| QR / wallet | Provider transaction/reference and verified status | Provider/bank settlement path |
| Card / payment gateway | Provider transaction and verified authorization/capture state | Provider clearing; not physical drawer |
| Other manual method | Explicitly named method and required evidence | Must be classified before enabling |

**Decision required:** approve, remove or add methods; specify whether evidence is mandatory and who can validate it.

**Proposed default for review:** enable only methods whose evidence and settlement semantics can be verified. Do not represent an unverified transfer screenshot as provider settlement.

**Acceptance criteria**

- Every method has an evidence requirement, confirmation authority and Cash classification.
- Method codes are stable and documented.
- Unsupported methods cannot be recorded as approved.
- No non-cash method increases physical Cash expected.

**Blocking:** P0 for method-dependent Cash and manual approval rules.

### P3-06 — Manual non-cash payment approval

**Decision required**

- **A — `APROBADO` only after an authorized operator verifies method-specific evidence.**
- **B — Allow `PENDIENTE` registration and later approval by a separate authorized actor.**
- **C — Allow immediate approval on operator declaration without evidence.** Not recommended.

**Proposed default for review:** B for methods whose external settlement is asynchronous; A only where evidence is immediately verifiable. The actor and evidence must be auditable.

**Acceptance criteria**

- Registration and approval are distinct where required.
- An unverified transfer cannot be reported as settled.
- Approval is permission-controlled and audited.
- Duplicate approval is idempotent.
- Rejection/cancellation preserves the original evidence and reason.

**Blocking:** P0 for reliable non-cash collection.

### P3-07 — AR debt creation trigger and eligibility

**Approved baseline**

AR is in the MVP (OR-B4-021). Payment and AR application are distinct. Partial Payment does not automatically create debt. A Payment may exist without an AR obligation.

**Decision required**

Choose which commercial events create a receivable:

- **A — Explicit credit sale only:** a Sale creates Debt when the authorized actor selects an approved credit/terms condition.
- **B — Any unpaid/partially paid Sale creates Debt automatically at Sale confirmation.**
- **C — Create Debt at delivery for unpaid balances.**
- **D — Explicit manual AR obligation independent from Sale.**

**Proposed default for review:** A. It makes credit intent explicit and avoids silently converting every unpaid balance into customer credit. The exact Sale/Order trigger must remain consistent with OR-B4-056.

**Acceptance criteria**

- Debt creation has a documented trigger, actor and source reference.
- No debt is inferred solely from a partial Payment.
- Debt amount is derived from approved commercial terms and recorded adjustments.
- Duplicate trigger processing cannot duplicate a Debt.
- Business and Customer ownership is enforced.

**Blocking:** P1 for AR lifecycle implementation.

### P3-08 — Credit terms, due dates and limits

**Decision required**

Define whether MVP supports:

- **A — Due date per Debt, selected from a small approved terms catalogue.**
- **B — Business-wide default terms with per-customer overrides.**
- **C — Customer-specific credit limit and terms, requiring explicit authorization.**
- **D — No credit limit in MVP; only explicit due date and manual authorization.**

Also decide: calendar vs business days, when the due-date clock starts, treatment of holidays, overdue status, and who may grant/override credit.

**Proposed default for review:** D initially, plus explicit due date on each Debt; add customer-specific limits only when the policy and authorization matrix are approved.

**Acceptance criteria**

- Due-date calculation is deterministic and timezone-safe.
- Terms and overrides are auditable.
- Credit cannot exceed an approved limit where limits are enabled.
- Overdue status is derived from due date and business timezone, not manually guessed.

**Blocking:** P1 for credit sales and aging.

### P3-09 — Payment allocation ordering

**Approved baseline**

A Payment may be allocated fully or partially to one or more eligible AR obligations. Payment and AR application remain separate.

**Decision required**

Choose the default allocation policy:

- **A — Explicit invoice/debt selection by the operator/customer.**
- **B — Oldest due debt first (FIFO by due date, then creation time).**
- **C — Oldest debt first (creation time), irrespective of due date.**
- **D — Configurable per Business.**

**Proposed default for review:** A for MVP. It is explicit and avoids surprising allocations. Any automatic allocation policy should be separately approved and deterministic.

**Acceptance criteria**

- Allocation never exceeds Payment unapplied amount or Debt outstanding amount.
- Each allocation references one Payment and one Debt.
- Partial and multi-debt allocation is supported only under the selected policy.
- Concurrent allocations cannot over-apply.
- Reversal restores the correct outstanding amounts.

**Blocking:** P1 for AR application.

### P3-10 — Unapplied funds and customer credit

**Decision required**

- **A — Reject any Payment amount that cannot be allocated to an eligible Debt.**
- **B — Keep the remainder as unapplied Payment balance, without treating it as a customer credit balance.**
- **C — Convert the remainder to customer credit/prepayment available for future debts.**

**Proposed default for review:** B only if the Owner explicitly wants advance collections; otherwise A. C requires a separate customer-credit liability/ledger policy and is not assumed by existing schema.

**Acceptance criteria**

- No implicit overpayment or surplus credit.
- Unapplied amounts are visible and reconcilable.
- Refund/return of unapplied funds is traceable.
- No customer credit is spendable without explicit policy and authorization.

**Blocking:** P1 for overpayment and multi-debt allocation.

### P3-11 — Payment method → Cash effect and posting timing

**Approved baseline**

Payment approval does not universally imply a Cash movement. Cash effect depends on method and evidence/timing. Payment reconciliation, Cash reconciliation and AR reconciliation are distinct.

**Decision required**

Approve the effect matrix, including the exact posting event:

| Method | Candidate operational effect | Candidate timing |
|---|---|---|
| Physical cash | One Cash income movement linked to the approved collection | Same transaction as approval |
| Bank transfer | No physical drawer movement; separate bank/evidence reconciliation | After verified receipt, according to bank evidence |
| QR / wallet | No physical drawer movement; provider/bank clearing reference | At the approved provider event; settlement tracked separately |
| Card / gateway | No physical drawer movement; provider clearing reference | Authorization/capture and settlement are distinct |
| Refund paid in cash | Compensating Cash outflow | Same transaction as the approved cash refund |
| Refund returned externally | No physical drawer outflow; provider/bank reversal reference | At provider confirmation |

**Proposed default for review:** only physical cash changes the drawer. External methods create their own traceable settlement/reconciliation facts and must not be posted as physical cash.

**Acceptance criteria**

- Each method has one approved posting event and one target ledger/domain.
- A cash collection and its movement are atomic.
- External settlement is not inferred from Payment approval unless the provider semantics establish it.
- Every movement links to its source collection/refund.
- Cash count includes only physical drawer movements.

**Blocking:** P0 for cash integrity.

### P3-12 — AR collection workflow and Cash integration

**Decision required**

- **A — Collect from a Debt detail/action, creating a Payment and AR application in one governed workflow; Cash/provider effects follow P3-11.**
- **B — Register a Payment first, then explicitly allocate it to one or more Debts.**
- **C — Support both flows with one shared Payment identity and distinct orchestration.**

**Proposed default for review:** C if it can preserve one Payment identity and avoid duplicate collection; otherwise B is the simpler auditable MVP.

**Acceptance criteria**

- A collection cannot reduce Debt without a linked Payment and application.
- A Payment cannot be applied beyond its remaining unapplied amount.
- Cash changes only according to method/evidence policy.
- Receipt includes Business, Customer, Debt(s), amount, method, evidence and actor.
- Reversal restores AR and Cash consistently.

**Blocking:** P1 for end-to-end AR collections.

### P3-13 — Cash adjustments and closed-shift correction

**Approved baseline**

A closed Cash shift must not be directly mutated. Corrections use compensating/adjustment records. Exact mechanism and authorization semantics remain open.

**Decision required**

- **A — Corrections always occur in the current open shift, with a reference to the closed shift and reason.**
- **B — A separate audited adjustment record references the closed shift without rewriting its movements.**
- **C — Reopen a closed shift.** Not recommended; conflicts with immutable closed history unless separately authorized as a formal exceptional workflow.

Also define thresholds, reason catalogue, approval separation and permissions.

**Proposed default for review:** B, preserving closed history and avoiding artificial movement in a later drawer session. The adjustment must not silently change historical physical cash count.

**Acceptance criteria**

- Closed shift movements and count remain immutable.
- Every correction references original movement/shift and records reason, actor, approver and timestamp.
- Corrections are idempotent and auditable.
- Permission names and segregation of duties are approved before implementation.

**Blocking:** P1 for corrections and reconciliation repair.

### P3-14 — Refund/reversal effects across Payment, Cash and AR

**Decision required**

Approve the cross-domain rules for:
- full vs partial refund;
- refund of cash vs external method;
- refund before/after AR allocation;
- Sale cancellation after partial/full collection;
- allocation reversal ordering;
- refund failure/retry and provider confirmation;
- refund amount ceiling and currency precision.

**Proposed default for review**

1. Never delete or rewrite the original Payment.
2. Create an explicit Refund/Reversal record linked to the original Payment.
3. Reverse only the amount actually refunded/confirmed.
4. Reverse affected AR applications proportionally or by explicit selection, never by silently changing unrelated debts.
5. Create a Cash outflow only when physical cash leaves the drawer.
6. Preserve provider refund status separately from the request status.

**Acceptance criteria**

- Refunds cannot exceed the refundable remainder.
- Partial refunds are supported without corrupting original Payment history.
- Duplicate provider callbacks cannot duplicate refunds or Cash/AR effects.
- Failed refunds do not falsely restore customer balances or record cash paid out.
- Sale cancellation does not erase Payments.

**Blocking:** P1 for safe cancellation/refund flows.

### P3-15 — Historical reconciliation

**Problem**

Existing records may contain duplicate route effects, approved cash `Pago` records without linked `MovimientoCaja`, gateway `Payment` records, debts and applications whose lifecycle is not verified.

**Decision required**

- **A — Read-only diagnostic first; no automatic repair.**
- **B — Approved, audited compensating adjustments for individually verified exceptions.**
- **C — Bulk migration/reconciliation after a complete mapping and dry-run report.**

**Proposed default for review:** A, followed by B or C only after measured discrepancy, source lineage, approval and rollback plan.

**Acceptance criteria**

- Diagnostic is read-only and tenant-scoped.
- Reports quantify unmatched payments, movements, provider references, debts and applications.
- No inferred financial fact is auto-created.
- Any repair has dry-run, approval, idempotency, audit, rollback/reversal and post-repair reconciliation.
- Production data changes require separate explicit authorization.

**Blocking:** P2 for controlled migration; P0 if evidence shows an active integrity incident.

---

## 3. Cross-domain invariants proposed for confirmation

These invariants restate existing Owner-approved boundaries where noted and add no new authority by themselves.

| ID | Candidate invariant | Authority / status |
|---|---|---|
| INV-P3-001 | Payment lifecycle is independent from Sale lifecycle | R8-PAY-002 — approved conceptual boundary |
| INV-P3-002 | Partial and multiple Payments may settle an eligible Sale | R8-PAY-002 — approved conceptual boundary |
| INV-P3-003 | Overpayment is rejected by default; no implicit customer credit | R8-PAY-002 — approved |
| INV-P3-004 | Payment and AR application are separate records/processes | R8-PAY-002/003 — approved |
| INV-P3-005 | Payment approval alone does not imply AR application | R8-PAY-003 — approved |
| INV-P3-006 | Partial Payment does not automatically create Debt | R8-PAY-003 — approved |
| INV-P3-007 | Cash effect depends on method and evidence/timing | R8-PAY-003 — approved conceptual boundary |
| INV-P3-008 | Physical Cash expected must not include non-cash methods | Candidate clarification; requires Owner confirmation |
| INV-P3-009 | Closed Cash history is not directly mutated | D-013 / C-CASH-003 — approved boundary |
| INV-P3-010 | Refund/reversal preserves original Payment history | R8-PAY-002/003 — approved conceptual boundary |
| INV-P3-011 | Every cross-domain effect is traceable and idempotent | Blueprint target principle; detailed contract pending |
| INV-P3-012 | Payment, Cash and AR reconciliations remain distinct | R8-PAY-002/003 — approved |

---

## 4. Decision dependencies and safe implementation sequence

| Sequence | Required outcome | Gate |
|---|---|---|
| 1 | P3-01 to P3-06: Payment identity, route, provider, callback, methods and approval | Owner decision closure + source/runtime route verification |
| 2 | P3-11: method-specific Cash effects | Owner decision + Cash contract |
| 3 | P3-07 to P3-10: debt, terms, allocation and unapplied funds | Owner decision + AR functional contract |
| 4 | P3-12 to P3-14: collection, adjustment and refund orchestration | Owner decision + cross-domain acceptance tests |
| 5 | P3-15: historical diagnostic and any approved repair | Read-only report first; separate data-change authorization |

No implementation should begin for a decision-dependent behavior until its decision is recorded and the detailed technical contract is reviewed. Independent source inspection and non-mutating tests may continue.

---

## 5. Required evidence before technical design approval

The following verification work is safe to perform without changing product behavior:

- Confirm which payment controllers are registered at runtime and capture the effective route table.
- Map each payment endpoint to controller, service, Prisma model, frontend call site and test.
- Verify provider callback guards, signature validation and event idempotency in a controlled test environment.
- Inventory all payment method values currently accepted by API/UI and their actual side effects.
- Trace every AR model read/write path; distinguish schema presence from maintained lifecycle.
- Inspect uniqueness constraints, transaction boundaries and concurrency tests for payments and allocations.
- Produce read-only counts/reports for payment records and linked Cash movements only in an authorized non-production dataset.

Evidence must identify commit SHA, command/test, environment and observed result. Source comments alone do not establish runtime behavior.

---

## 6. Owner response record

All 15 options below were explicitly selected by the Owner in the Phase 3 decision review on **2026-12-03**. Empty additional observations mean no further constraint was supplied. These selections are recorded as functional Owner rulings; they do not authorize implementation by themselves. Where a selection differs from a proposed default earlier in this document, the explicit Owner selection in this section prevails. In particular, P3-03 **B** supersedes the earlier non-binding proposal of A; Stripe may be selectively enabled for eligible Businesses outside LatAm under an explicit regional capability rule.

| Decision ID | Owner ruling | Rationale / constraints recorded | Date | Authority reference |
|---|---|---|---|---|
| P3-01 | **A** — retain separate `Pago` and `Payment` records with an explicit durable cross-reference and defined responsibilities | No additional observations. Preserve separation; define canonical business identity and lifecycle ownership in the technical contract. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-02 | **A** — one canonical route and service for all manual Sale collections | No additional observations. Inventory consumers and preserve compatibility before retiring the duplicate handler. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-03 | **B** — Mercado Pago default; Stripe selectively enabled for eligible Businesses outside LatAm under an explicit regional capability rule | No additional observations. No implicit provider fallback; retain Business-owned credentials and Owner-only configuration. | 2026-12-03 | Owner decision — Phase 3 review; OR-B4-016/032/033 |
| P3-04 | **A** — public provider callback with signature verification, timestamp/replay controls, idempotency and Business resolution from stored Payment | No additional observations. Never trust caller-supplied tenant identity. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-05 | **A** — controlled MVP catalogue: physical cash, bank transfer and Mercado Pago | No additional observations. Each method requires method-specific evidence and Cash/settlement classification. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-06 | **A** — approve manual payments according to verified, method-specific evidence | No additional observations. Cash may be approved immediately only with an open register and atomic Cash movement; transfer requires receipt verification; Mercado Pago requires authentic provider confirmation. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-07 | **A** — create AR Debt only for an explicitly designated credit Sale | No additional observations. An unpaid balance on a cash Sale does not by itself create Debt; remain consistent with OR-B4-056. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-08 | **D** — no credit limits in MVP; require an explicit due date and manual authorization | No additional observations. Credit-risk limits and automated evaluation are deferred. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-09 | **A** — operator explicitly selects Debt(s) and allocation amounts | No additional observations. Enforce unapplied Payment and outstanding Debt bounds plus concurrency safety. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-10 | **A** — reject amounts exceeding the allocatable outstanding balance | No additional observations. No implicit unapplied surplus or customer credit. | 2026-12-03 | Owner decision — Phase 3 review; R8-PAY-002 |
| P3-11 | **A** — only physical cash changes the physical Cash drawer | No additional observations. Bank transfers and Mercado Pago are external collection/settlement flows; refunds affect the drawer only when cash physically leaves it. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-12 | **C** — support collection from Debt and independent Payment registration using one shared Payment identity | No additional observations. Both UX flows must use the same transactionally governed Payment/AR orchestration; allocation remains explicit per P3-09. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-13 | **B** — separate audited compensating adjustment referencing the closed shift; do not rewrite closed movements | No additional observations. Record original reference, reason, requester and approver. | 2026-12-03 | Owner decision — Phase 3 review; D-013 / C-CASH-003 |
| P3-14 | **B** — create independent Refund records linked to the original Payment | No additional observations. Preserve original Payment; support partial/full refunds and coordinate actual Cash/AR/provider effects. | 2026-12-03 | Owner decision — Phase 3 review |
| P3-15 | **A** — read-only historical diagnostic before any repair or migration | No additional observations. Any subsequent correction or migration requires measured exceptions and separate explicit authorization. | 2026-12-03 | Owner decision — Phase 3 review |

**Decision status:** all 15 option selections are recorded. Technical details and acceptance criteria that were not resolved by the selected options remain open for the specialized contract. Phase 3 is not yet marked APPROVED.

---

## 7. Exit criteria for Phase 3

Phase 3 may be marked **APPROVED** only when:

- Every P0 decision has an explicit Owner ruling.
- Every P1 decision needed for the MVP AR scope has an explicit Owner ruling or an explicit deferral that narrows MVP behavior.
- Conflicts with existing Owner Rulings are resolved by amendment, not silent reinterpretation.
- The Decision Register is updated with stable references.
- The Payment/Cash/AR specialized contract is revised to reflect only approved decisions.
- Open technical details are separated from functional decisions.
- No schema/API/migration implementation is implied by approval of this package alone.

Until the specialized contract and remaining exit criteria are completed, status remains **OWNER DECISIONS RECORDED — TECHNICAL CONTRACT PENDING**.

---

## 8. Source references

- [General Wapsell SPEC v0.5](../../../06-SPECIFICATIONS/CANONICAL/00-WAPSELL-SPEC-GENERAL.md)
- [ERP Core & Financial Domains TO-BE Blueprint v0.1](../ARCHITECTURE/02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)
- [Phase 2 Payments, Cash & AR Reconciliation v0.1](05-PAYMENTS-CASH-AR-RECONCILIATION-v0.1.md)
- [Existing Payments/Cash domain contracts](04-PAYMENTS-CASH-CONTRACTS.md)
- [ADM-004 Payment/Sale/Cash trace](../../../06-SPECIFICATIONS/SPECIALIZED/04-ADM-004-PAYMENT-CASH-TRACE.md)
- [R8-PAY-002 Owner decision](../../../03-DECISIONS/39-R8-PAY-002-OWNER-DECISION-PAYMENT-LIFECYCLE-RECONCILIATION-2026-10-03.md)
- [R8-PAY-003 Owner decision](../../../03-DECISIONS/41-R8-PAY-003-OWNER-DECISION-PAYMENT-CASH-AR-EFFECTS-2026-10-03.md)
- [OR-B4 approval](../../../03-DECISIONS/54-OR-B4-SPEC-GENERAL-APPROVAL-2026-11-10.md)

---

## 9. Change history

| Version | Date | Status | Description |
|---|---|---|---|
| 0.1 | 2026-12-04 | DRAFT — FOR OWNER REVIEW | Converts Phase 2 open items into 15 explicit Owner decisions with alternatives, proposed defaults, dependencies and acceptance criteria. |
| 0.2 | 2026-12-03 | OWNER DECISIONS RECORDED — TECHNICAL CONTRACT PENDING | Records the Owner's explicit selections for P3-01 through P3-15; implementation and data changes remain unauthorized. |
