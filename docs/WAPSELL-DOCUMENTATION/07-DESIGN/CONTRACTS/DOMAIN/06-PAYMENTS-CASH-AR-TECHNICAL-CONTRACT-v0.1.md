# Wapsell — Technical Contract: Payments, Cash & Accounts Receivable

**Document ID:** WPS-FIN-PAY-CASH-AR-TECH-001  
**Version:** 0.2  
**Status:** DRAFT — TECHNICAL CONTRACT FOR REVIEW  
**Date:** 2026-12-03  
**Functional authority:** Phase 3 Owner Decisions v0.2 (P3-01 through P3-15)  
**Normative parents:** General Wapsell SPEC v0.5, Owner Decision Register, R8-PAY-002/003, OR-B4-016/021/032/033/043/056  
**Evidence baseline:** Phase 2 Payments, Cash & AR Reconciliation v0.1 and source inspection of main  
**Scope:** Domain responsibilities, state semantics, transactional invariants, provider boundaries, AR allocation, Cash effects, refunds, API behavior candidates and acceptance criteria.

> This contract translates the Owner's functional decisions into a technical target. It is not an implementation authorization. No Prisma schema, migration, API change, permission change, provider credential change, production behavior or financial-data repair is approved by this document. All proposed schema deltas and endpoint shapes remain subject to review and a separate implementation PR.

---

## 1. Purpose and authority

### 1.1 Purpose

Define one coherent technical contract for the three related but independent financial domains:

- **Payments:** commercial collection identity, manual payment approval, external provider execution, refunds and payment reconciliation.
- **Cash:** physical drawer movements, cash-session lifecycle, count, close and compensating adjustments.
- **Accounts Receivable (AR):** customer obligations, explicit payment allocation, outstanding balances and collection traceability.

The contract must preserve the distinction between a Sale, a Payment, a provider transaction, a Cash movement and an AR application. None is a substitute for another.

### 1.2 Authority order

1. Existing approved Owner Rulings and General SPEC v0.5.
2. Phase 3 Owner selections recorded in the Phase 3 Owner Decisions package.
3. This technical contract, once reviewed and approved.
4. Implementation and tests, only after the relevant contract sections are approved.

Where this document proposes a technical mechanism not expressly selected by the Owner, it is labelled **PROPOSED** or **OPEN** and must not be treated as a new functional ruling.

### 1.3 Explicit exclusions

- General Ledger, chart of accounts, accounting recognition, profit, tax calculation and fiscal invoicing.
- Accounts Payable / purchases.
- Automatic customer credit scoring, credit limits, interest and collections automation.
- Automatic FIFO allocation or customer credit balances.
- Historical data correction, backfill or migration.
- Provider fallback or silent provider switching.
- Changes to Sale/Order lifecycle outside the approved OR-B4-056 boundary.

Cash expected is a physical drawer reconciliation. It is not revenue, profit, bank balance, customer AR balance or a General Ledger balance.

---

## 2. Owner decisions incorporated

| ID | Approved selection | Binding technical consequence |
|---|---|---|
| P3-01 | A — retain Pago and Payment separately with durable common identity | Preserve separate lifecycles and add an explicit cross-reference; no model consolidation |
| P3-02 | A — one canonical route/service for manual Sale collections | One effective manual collection handler; preserve POS contract |
| P3-03 | B — Mercado Pago default; Stripe selectively enabled for eligible Businesses outside LatAm | Explicit Business capability/region routing; no automatic fallback |
| P3-04 | A — public provider callback with signature, anti-replay and idempotency | Provider callbacks cannot depend on a Wapsell user JWT; authenticate provider cryptographically |
| P3-05 | A — MVP catalogue: cash, bank transfer, Mercado Pago | No independent additional manual payment methods in MVP |
| P3-06 | A — method-specific evidence before approval | Approval semantics differ by cash, bank transfer and provider-confirmed Mercado Pago |
| P3-07 | A — Debt only for an explicitly designated credit Sale | Unpaid balance alone never creates AR |
| P3-08 | D — no credit limit in MVP; explicit due date and manual authorization | Due date and authorizing actor are required for credit Sale |
| P3-09 | A — explicit Debt selection and amount allocation | No automatic FIFO; every AR application has explicit targets and amounts |
| P3-10 | A — reject amounts that exceed allocatable debt | No unapplied remainder and no implicit customer credit |
| P3-11 | A — only physical cash changes the drawer | Transfer and Mercado Pago do not create physical Cash movements |
| P3-12 | C — Debt-detail collection and independent payment registration share one Payment identity | Different user journeys, one governed transaction/application service |
| P3-13 | B — separate audited adjustment for closed shifts | Never rewrite or reopen closed-shift movements |
| P3-14 | B — independent Refund records linked to original Payment | Preserve original collection; partial and full refunds are separate records |
| P3-15 | A — read-only historical diagnostic first | No automated repair, migration or financial data mutation |

### 2.1 Existing decisions preserved

- R8-PAY-002: Payment lifecycle is independent from Sale lifecycle; partial and multiple Payments are valid; overpayment is rejected by default; refunds are explicit and traceable; Payment reconciliation is separate from Cash and AR reconciliation.
- R8-PAY-003: Payment approval does not imply AR application; a Payment may exist without AR; partial Payment does not automatically create Debt; Cash effect depends on method and evidence; Sale cancellation does not erase historical Payments.
- OR-B4-016: Mercado Pago is the MVP provider; Stripe is a later regional capability for Businesses outside LatAm.
- OR-B4-032/033: Mercado Pago account belongs to each Business and only the Owner configures it.
- OR-B4-021: AR is in the MVP.
- OR-B4-056: Online Order/Sale conversion timing remains governed by the approved Order/Sale lifecycle. This contract does not move the conversion trigger.

---

## 3. Current implementation baseline and verified gaps

This section records source evidence, not production-runtime claims.

### 3.1 Payment records

Current Prisma/source baseline:

- **Pago** is the operational collection record. It has Business scope, optional Sale/Order/debt references, amount, method, operational EstadoPago, cash received/change fields, reference and Business-scoped idempotency key. It relates to AplicacionPago.
- **Payment** is the provider execution record. It has Business and Sale references, amount/currency, provider, providerPaymentId and provider state. It relates to PaymentIntent, PaymentWebhook processing and Refund.
- **Payment** currently has no durable foreign key to **Pago**. Their identities are therefore not yet explicitly connected.
- **PaymentWebhook.providerEventId** and provider identifiers currently use global unique constraints rather than a documented provider-scoped identity contract.
- **Refund** currently references the provider Payment model. It does not represent every manual cash/bank refund of an operational Pago.

The two records must not be merged or mapped by matching status names.

### 3.2 Manual Sale collection route

Current main source inspection found:

- The effective source declaration for manual Sale collection is PaymentsController at POST /ventas/:ventaId/pagos.
- That controller delegates to SalesService.createPayment() and uses CreateSalePaymentDto.
- SalesController currently does not declare a second POST payment handler.
- SalesService locks the Sale row, rechecks the outstanding amount, creates Pago and creates a Venta MovimientoCaja in the same transaction for cash.
- Cash collection fails with CAJA_CERRADA when there is no open register.
- The POS request/response contract includes cash received/change and the returned Sale balance.

Therefore the earlier duplicate-handler finding in ADM-004 is stale against the inspected current main source. Keep the current route as canonical and add a regression test proving exactly one effective handler. Do not remove or relocate it based on the stale finding.

### 3.3 Provider path

The inspected generic PaymentService still documents and implements Stripe as primary with Mercado Pago fallback. That contradicts P3-03 and OR-B4-016.

The PaymentController webhook methods validate provider signatures in source, but the controller comments that the endpoints remain behind the global JWT guard. Provider callbacks do not carry a Wapsell user JWT. Actual public reachability and official provider-signature compatibility remain unverified.

No live provider callback, credential or settlement readiness is claimed by this source inspection.

### 3.4 Cash

CashRegisterService currently implements opening, movements, count, authorization and close, with shared register locking around cash writes/count/close. The cash count uses physical movement categories and explicitly has no implemented AR collection flow today.

The canonical Sale cash path creates Pago and MovimientoCaja atomically. The amount recorded is the amount collected, excluding change returned. External methods must not enter the physical drawer calculation.

### 3.5 Accounts Receivable

Prisma contains CuentaCorriente, Deuda and AplicacionPago, but the inspected source does not establish a complete AR service lifecycle.

In particular:
- CuentaCorriente.saldo is not verified as a maintained authoritative customer balance.
- Deuda.montoPendiente is not verified as a reconciled balance projection.
- No complete Debt creation, allocation, reversal or customer statement service was verified.
- AplicacionPago has no explicit reversal/state model.
- Pago.deudaId is singular while AplicacionPago supports multiple Debt links.

Schema presence is not evidence of executable AR behavior.

### 3.6 Returns and refunds

The current returns domain has DevolucionCliente and Reembolso. Reembolso is a return-level record, unique per DevolucionCliente. The provider Payment domain has a separate Refund record.

OR-B4-034/035 additionally require refunds by original payment method, support split refunds for sales paid by multiple methods, require an open Cash session for cash refunds, and allow Mercado Pago automation when the real provider capability is live.

The technical target must connect these records without creating duplicate refund execution or duplicate cash outflow.

---

## 4. Domain model and identity contract

### 4.1 Logical records

| Logical record | Responsibility | Does not represent |
|---|---|---|
| Sale / Order | Commercial transaction and fulfillment lifecycle | Payment settlement or AR allocation |
| Pago | Canonical operational collection identity and amount received/accepted | Provider intent execution |
| Payment | One external-provider execution/transaction attempt associated with a Pago | AR application or physical Cash |
| PaymentIntent | Provider checkout/intent metadata and expiry for a Payment attempt | Confirmed collection |
| PaymentWebhook | Authenticated provider event receipt and processing state | Proof of bank settlement by itself |
| AplicacionPago | Explicit allocation of an approved Pago to a specific Deuda | A new Payment |
| Deuda | Customer obligation created by an explicit credit Sale | Any unpaid Sale balance by default |
| MovimientoCaja | Physical drawer movement attributed to a Cash opening | Payment ledger, bank statement or revenue |
| Refund | Financial refund operation against an original Pago; optionally linked to a provider Payment and return | Mutation/deletion of the original Pago |
| DevolucionCliente / Reembolso | Commercial return workflow and return-level refund orchestration | A replacement for per-payment refund execution |
| AjusteCaja | Audited correction record referencing a closed shift/movement | Rewrite of a historical Cash movement |

### 4.2 Canonical collection identity — proposed mapping

**PROPOSED:** Pago is the canonical business collection identity. A manual collection has a Pago without a provider Payment. An external collection has one Pago and one or more Payment execution attempts linked to it.

Target relationship:

- One Pago belongs to exactly one Business and has at most one applicable Sale or Order source under the relevant Commerce flow.
- One Pago may have zero provider Payment attempts for manual methods, or one/more attempts for an external provider flow.
- Every Payment attempt references exactly one Pago and the same Business.
- A Pago can become APROBADO only once. At most one provider attempt may win and complete the economic collection for that Pago.
- Failed/expired attempts remain traceable and cannot approve the Pago.
- A retry uses the same Pago identity and creates/reuses an idempotent provider attempt according to the provider's idempotency contract.
- A different provider must never be selected as an implicit fallback for an existing attempt.

**Proposed schema delta for later review:** add an optional Business-scoped Pago reference to Payment, with a composite foreign key to Pago(empresaId,id), and provider-scoped unique constraints for external identifiers. Do not add this schema until the detailed migration and historical mapping plan is approved.

### 4.3 State ownership

The operational Pago lifecycle owns the business collection state. The provider Payment lifecycle owns the external attempt state. Their states must not be copied blindly.

| Pago state | Meaning in target contract |
|---|---|
| PENDIENTE | Collection registered/created but not yet confirmed as received |
| APROBADO | Amount received/verified under the method-specific approval rule |
| RECHAZADO | Collection was explicitly rejected before approval |
| CANCELADO | Collection was explicitly cancelled before approval or by an authorized terminal workflow |
| REEMBOLSADO_PARCIAL | One or more completed Refund operations returned part of the original collection |
| REEMBOLSADO_TOTAL | Completed Refund operations returned the full refundable amount |

| Provider Payment state | Meaning |
|---|---|
| PENDING | Provider attempt exists; final provider outcome not confirmed |
| COMPLETED | Provider-confirmed successful collection/capture according to provider semantics |
| FAILED | Provider attempt definitively failed |
| CANCELLED | Provider attempt was cancelled/expired and cannot complete |

The exact transition graph, event ordering and treatment of late provider events remain an implementation sub-contract. A late success after a terminal local state must be quarantined/reconciled, never silently discarded or applied twice.

### 4.4 Identity and uniqueness requirements

- Every Pago has a stable internal ID, Business scope and idempotency identity.
- Provider transaction and intent IDs are unique within provider scope; provider event IDs are unique within provider scope.
- External provider IDs are never accepted as a substitute for internal Business ownership.
- All foreign references must carry and validate empresaId.
- A provider Payment and its Pago must have matching Business, currency and amount.
- One provider success cannot approve more than one Pago.
- A replayed request or webhook cannot create a second economic collection, application or Cash movement.

---

## 5. Payment method and approval contract

### 5.1 MVP method catalogue

| Canonical method | Use | Approval evidence | Physical Cash |
|---|---|---|---|
| EFECTIVO | Money received at the counter | Operator confirms amount received and change; active Cash opening exists | Yes |
| TRANSFERENCIA | Bank transfer outside Wapsell | Authorized operator verifies actual receipt/reference against the Business account; uploaded proof alone is not settlement | No |
| MERCADOPAGO | Provider checkout/QR/wallet/card rails processed by Mercado Pago | Authenticated provider confirmation mapped to stored Payment/Pago | No |

A Mercado Pago QR/card/wallet rail is a provider sub-method, not a new independent manual method in the MVP catalogue. Preserve provider-specific method detail as metadata where needed.

Unsupported or unknown method values must fail closed; they must not be accepted as arbitrary strings and approved.

### 5.2 Approval by method

**Cash**
- Manual counter registration may approve Pago immediately.
- An open Cash session is mandatory.
- Pago approval and exactly one linked MovimientoCaja(Venta) must commit in the same database transaction.
- If the register is closed, the operation fails with no Pago approval and no movement.
- The movement amount is the collected amount, not cash tendered including change.

**Bank transfer**
- Registration starts as pending until actual receipt is verified.
- A screenshot or customer-declared reference alone does not prove settlement.
- An authorized operator records the verification outcome and evidence reference.
- Approval does not create a physical Cash movement.
- The exact bank evidence source and authorization matrix remain OPEN.

**Mercado Pago**
- Checkout/intent creation does not approve Pago.
- Browser return URL does not approve Pago.
- A valid provider event or server-to-server provider confirmation must prove successful payment.
- The event must match the stored provider account, Payment, Pago, Business, amount and currency.
- Payment becomes COMPLETED and Pago becomes APROBADO atomically after successful verification.
- No physical Cash movement is created.

### 5.3 Sale payment balance

For a Sale, the displayed remaining balance is:

Sale payable total (including applicable shipping/approved commercial charges) minus the sum of approved, non-refunded collection amounts attributable to that Sale.

Rules:
- Use Prisma Decimal / database numeric arithmetic only.
- Enforce currency precision; ARS uses two decimal places.
- Do not use floating-point comparisons or a tolerance that allows an extra fraction of a cent.
- Refund completion restores the refundable Sale balance only according to the approved commercial return/cancellation effect; do not infer a Sale cancellation from a refund alone.
- Payment state and Sale state remain independent.

---

## 6. Provider routing and callback security

### 6.1 Provider selection

- Mercado Pago remains the default MVP provider for the current launch capability.
- Stripe may be selected only for a Business explicitly eligible outside LatAm and only when the Stripe capability is enabled for that Business.
- The selected provider is persisted on the Payment attempt before/with intent creation and remains fixed for that attempt.
- A provider error never triggers silent fallback to another provider.
- A retry against the same provider uses an idempotency key and the same Pago identity.
- Switching provider requires an explicit new attempt after the prior attempt is definitively terminal and must not create a second economic charge.

**OPEN:** authoritative Business region source, Stripe eligibility criteria, currency support, Stripe account ownership/configuration and the permission for configuring Stripe. OR-B4-033 explicitly governs Mercado Pago account configuration; it must not be silently extended to Stripe without a ruling.

### 6.2 Business-owned provider account

For Mercado Pago:
- Each Business uses its own connected account.
- Only the Owner configures/connects/disconnects the account under PAYMENTS_CONFIGURE.
- Credentials/tokens are encrypted at rest and never returned to frontend or logs.
- A provider account cannot be associated with multiple Businesses.
- A Payment attempt stores a stable reference to the Business provider account/configuration version used.

### 6.3 Webhook ingress

Provider callback routes are network-public but cryptographically authenticated. They must not require a Wapsell user JWT, an authenticated user context, or the user-facing ApprovedDossierGuard. Exempt only the callback route from user-session guards; retain the provider-specific callback permission marker/route classification, signature verification, replay controls and rate limiting.

Required processing:
1. Receive raw request bytes and provider signature headers.
2. Validate signature using the official provider mechanism and the correct Business/platform secret.
3. Validate timestamp/replay window where the provider scheme supports it.
4. Resolve provider transaction/intent to a stored Payment, then to Pago and Business. Never trust a caller-supplied empresaId.
5. Validate provider account, amount, currency, event type and transaction reference.
6. Insert or find the provider-scoped webhook event identity.
7. Process the event idempotently and update Payment/Pago in a transaction.
8. Mark event processed only after the domain effects commit; retryable failures remain retryable.
9. Quarantine unknown, mismatched, stale or invalid events for observability; do not mutate financial state.

**Proposed schema delta:** add provider identity to PaymentWebhook and use a composite uniqueness key such as (provider, providerEventId). Retain empresaId on the event and enforce Business ownership from the linked Payment. Verify raw-body support and official SDK behavior before implementation.

### 6.4 Provider settlement is not Cash

Payment approval/capture, provider payout/settlement and bank reconciliation are separate facts. The MVP contract does not post Mercado Pago or Stripe settlements to the physical drawer. Provider payout reconciliation remains a separate later capability unless explicitly added to MVP scope.

---

## 7. Accounts Receivable contract

### 7.1 Debt eligibility and creation

A Deuda is created only when the Sale is explicitly designated as a credit Sale by an authorized actor.

- An unpaid balance on a cash Sale does not create Debt.
- A partial Payment does not create Debt by itself.
- Credit designation, due date and authorizing actor must be captured.
- Debt creation is idempotent for the source credit Sale.
- Debt creation must be scoped to the same Business and Customer as the Sale.
- Online Order conversion remains governed by OR-B4-056; this contract does not create AR merely because an Order is unpaid.

**PROPOSED:** create the initial Debt in the same transaction that confirms the credit Sale. The debt amount is the explicitly agreed financed portion after confirmed collections in that transaction. Do not derive it from an asynchronously changing Sale balance after the fact.

**OPEN:** whether MVP permits one Debt per credit Sale or installment debts; how an initial payment is represented in the credit Sale command; exact actor/permission authorization and date-only due-date semantics.

### 7.2 Credit terms

- No automatic credit limit or risk score in MVP.
- Due date is mandatory for every Debt.
- Manual authorization is mandatory and auditable.
- No automatic interest, penalty, holiday calendar or extension policy is introduced.
- Overdue status is derived from due date and the Business's configured timezone; it is not a manually edited balance.
- A due-date change is an auditable amendment with actor, reason and previous/new date.

### 7.3 Payment allocation

An approved Pago may be allocated to one or more eligible Deudas only through explicit selection.

For every allocation:
- Operator selects each Debt and exact amount.
- Total allocated amount must equal the Pago amount designated for AR collection.
- Each amount must be positive and within the outstanding amount of its Debt.
- Total allocation cannot exceed the Pago amount.
- No residual amount may remain unapplied under P3-10.
- A Pago for a Sale that has no AR obligation may exist without any AplicacionPago, consistent with R8-PAY-003.
- No FIFO or automatic allocation is performed.

**Transaction boundary:** Pago approval and all its AR applications commit atomically for a synchronous/manual collection. Lock selected Deudas in deterministic order, re-read outstanding amounts under lock and reject if any amount changed. Update derived projections only in the same transaction.

For asynchronous provider collections intended to pay AR:
- Reserve the selected Debt amounts before issuing provider checkout, or keep the flow unavailable until a safe reservation contract is implemented.
- A verified success finalizes the reserved allocations atomically.
- A definitive provider failure/cancellation releases the reservation.
- An unknown provider outcome must not release the reservation merely because a local timeout elapsed.
- A late provider success must be reconciled against the reservation before any balance mutation.

This reservation requirement is necessary to prevent a second concurrent collection from consuming the same Debt balance.

### 7.4 Balance authority

- Debt and its allocation/reversal ledger are the source of truth for AR.
- Customer account balance is derived from the set of outstanding Deudas and approved adjustments, not from Sale totals or Payments alone.
- CuentaCorriente.saldo and Deuda.montoPendiente may be maintained as projections/caches only after reconciliation and transactional guarantees are implemented.
- Every projection must be reproducible from authoritative records.
- No customer-wide balance is considered verified until the AR service and reconciliation tests exist.

### 7.5 Existing schema compatibility

- AplicacionPago is the allocation relation and remains distinct from Pago.
- Pago.deudaId is singular and must not be used as the authoritative allocation when a Pago can apply to multiple Deudas.
- The existing unique constraint on (pagoId,deudaId) permits one aggregate application row per pair; a future immutable reversal ledger or equivalent explicit reversal model is required before production AR allocation.
- No existing balance field is to be trusted or backfilled during this contract phase.

---

## 8. Cash effects and closed-shift adjustments

### 8.1 Cash effect matrix

| Operation | Payment / AR effect | Physical Cash effect |
|---|---|---|
| Cash Sale collection | Pago approved | One Venta inflow in the active opening |
| Bank transfer collection | Pago approved only after verification | None |
| Mercado Pago collection | Pago approved after verified provider event | None |
| Cash AR collection | Pago approved + explicit AplicacionPago | One DeudaCobro inflow in the active opening |
| Bank transfer AR collection | Pago approved + explicit AplicacionPago | None |
| Mercado Pago AR collection | Pago approved + explicit AplicacionPago after verified event | None |
| Cash refund | Refund completed | One Devolucion outflow when cash is physically handed back |
| External refund | Refund completed by provider/manual bank process | None |
| Closed-shift correction | Audited AjusteCaja record | No retroactive movement in the closed opening |

Every physical cash movement must reference its source collection/refund/adjustment through a durable typed relation or validated source reference. A generic reference string alone is insufficient as the final integrity mechanism.

### 8.2 Cash collection atomicity

For cash Sale or AR collection:
- Require the Business Cash register and an open opening.
- Acquire the same Cash lock used by movement/count/close.
- Revalidate the opening after acquiring the lock.
- Create Pago, any AR application, and MovimientoCaja in one database transaction.
- Record amount collected, not amount tendered.
- If any write fails, all writes roll back.
- No approved cash Pago can exist without exactly one matching Cash inflow.

### 8.3 Closed-shift corrections

P3-13 selects a separate audited compensating adjustment.

Target AjusteCaja record:
- Business, closed Cash opening and optional original MovimientoCaja reference;
- amount and correction direction/reason;
- requester, approver, timestamps and audit references;
- idempotency identity;
- status and link to any later physical movement.

Rules:
- Never update/delete the original closed movement, ArqueoCaja or CierreCaja.
- Never reopen a closed shift for routine correction.
- A correction record alone does not rewrite historical physical cash expected.
- If cash physically moves during a later open shift, create a new movement in that shift, linked to the adjustment.
- If the issue is only a historical classification correction and no cash physically moves, keep it as a non-drawer adjustment; do not falsify the current drawer.
- Exact approval permissions, thresholds and separation of duties remain OPEN under the existing Cash authorization contract.

---

## 9. Refund and return contract

### 9.1 Refund identity and lifecycle

A Refund is a new financial operation linked to the original Pago. The original Pago and provider Payment remain immutable historical facts.

Target lifecycle:
- REQUESTED — authorized refund request recorded.
- PENDING — execution initiated or awaiting manual external return.
- COMPLETED — money is confirmed as returned through the applicable method.
- FAILED — execution definitively failed; original collection remains unchanged.

A refund request is not a completed refund. Only COMPLETED refunds reduce the refundable remainder and update Pago's derived refund state.

### 9.2 Refund amount and method

- Refund total cannot exceed original approved collection amount minus completed refunds.
- Partial and multiple refunds are supported.
- Refund method follows OR-B4-034/035: return by original payment method; when the Sale used multiple methods, split by original collection components and record each amount.
- Cash refund requires an open Cash session and creates one Devolucion outflow in the same transaction as the completed cash refund.
- Mercado Pago refund is automatic only when the real Business-connected provider capability is enabled; until then it remains a controlled manual/pending process as already approved.
- Transfer refunds are recorded as pending/manual until the external bank return is verified.
- Failed refunds do not reduce the refundable remainder and do not create a Cash outflow.
- Duplicate refund requests and duplicate provider events cannot create duplicate refunds or movements.

### 9.3 Returns integration

- DevolucionCliente remains the commercial return workflow.
- Reembolso remains the return-level orchestration/summary record unless a reviewed migration replaces it.
- Refund records represent the financial execution against each original Pago/payment component.
- A return paid with multiple methods may create multiple Refund components, each linked to its corresponding Pago and, when external, provider Payment.
- Do not create a second financial refund merely because both DevolucionCliente/Reembolso and provider Refund exist; their responsibilities and references must be explicit.
- Refund of a Payment previously allocated to AR must reverse the exact affected applications or apply the approved return credit to the Debt. It must not silently reopen unrelated debt or create a customer credit.
- Sale cancellation/return never deletes the original Pago or Payment.

**OPEN:** final schema relation between Refund, Pago, provider Payment, DevolucionCliente and Reembolso; exact AR treatment for return after collection; provider-specific refund idempotency and asynchronous completion.

---

## 10. API and application-service contracts

The endpoint shapes below are **contract candidates**, not an authorization to add routes. Existing route compatibility is preserved unless a separately reviewed API migration says otherwise.

### 10.1 Manual Sale collection

Canonical existing route: POST /ventas/:ventaId/pagos.

- Use the existing POS DTO compatibility contract.
- Resolve Business from authenticated Business context, never from the request body.
- Support only EFECTIVO and TRANSFERENCIA as manual methods.
- EFECTIVO requires amount received/change and open Cash; it commits Pago + MovimientoCaja atomically.
- TRANSFERENCIA creates a pending collection until verified evidence is approved.
- Return the Pago and current Sale remaining balance.
- Idempotency key is required for retry-safe collection; same key/same payload returns the same result, same key/different payload conflicts.

GET /ventas/:ventaId/pagos remains available for collection history.

### 10.2 Provider collection

Existing candidate routes:
- POST /pagos/intents — create provider attempt for a stored Pago/Sale/eligible Commerce source.
- POST /pagos/webhooks/mercadopago — public signed callback.
- POST /pagos/webhooks/stripe — public signed callback, only when Stripe capability is enabled.
- GET /pagos/:id — authorized detail.
- POST /pagos/:id/refund — initiate refund under PAYMENTS_REFUND.

The intent command must reference the internal Pago identity; it must not create an independent economic collection with no cross-reference.

### 10.3 AR collection

Candidate use cases:
- Collect from a Debt detail: select method and amount, create Pago, verify/approve and apply to that Debt in one governed flow.
- Register a collection independently: choose Customer, method and explicit Debt allocations before final approval.
- View customer statement: derive outstanding balances from Debt and allocation/reversal records.

No final route names, DTOs or response schemas are frozen until the API design review. Both user journeys must call the same application service and transaction policy.

### 10.4 Error semantics

Stable domain errors should distinguish at least:
- SALE_NOT_FOUND / DEBT_NOT_FOUND;
- BUSINESS_SCOPE_MISMATCH (externally returned as not found where appropriate);
- CASH_REGISTER_CLOSED;
- PAYMENT_AMOUNT_INVALID;
- PAYMENT_EXCEEDS_SALE_BALANCE;
- PAYMENT_METHOD_UNSUPPORTED;
- PAYMENT_EVIDENCE_REQUIRED;
- PAYMENT_PROVIDER_MISMATCH;
- PAYMENT_EVENT_INVALID / PAYMENT_EVENT_REPLAY;
- DEBT_NOT_ELIGIBLE_FOR_CREDIT;
- DEBT_DUE_DATE_REQUIRED;
- PAYMENT_ALLOCATION_EXCEEDS_DEBT;
- PAYMENT_ALLOCATION_EXCEEDS_COLLECTION;
- PAYMENT_UNAPPLIED_AMOUNT_NOT_ALLOWED;
- REFUND_EXCEEDS_REFUNDABLE_REMAINDER;
- REFUND_METHOD_MISMATCH;
- CLOSED_CASH_SHIFT_IMMUTABLE;
- IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD.

Error codes must be stable and must not expose provider secrets, tokens or cross-Business resource existence.

---

## 11. Security, tenancy, audit and idempotency

### 11.1 Tenant isolation

- Every operation derives empresaId from the authenticated Business context or a verified provider record.
- Every read/write filters by empresaId.
- Composite foreign keys preserve Business scope across Pago, Payment, Debt, Application, Cash movement and Refund.
- Provider callbacks resolve Business through the persisted provider attempt and Business account mapping.
- A caller-supplied tenant identifier is never authoritative.
- Cross-Business identifiers return a non-disclosing not-found response.

### 11.2 Authorization boundaries

Use the canonical permission catalogue; do not create new permission names in this contract.

Existing payment actions use PAYMENTS_REGISTER, PAYMENTS_VIEW, PAYMENTS_REFUND and PAYMENTS_CONFIGURE where applicable. Mercado Pago account configuration remains Owner-only under OR-B4-033.

AR read/manage and Cash adjustment permissions must be reconciled with the approved Authorization SPEC before implementation. The draft TO-BE labels RECEIVABLES_VIEW / RECEIVABLES_MANAGE are not sufficient evidence that the IDs and role matrix are approved.

Provider webhook authentication is cryptographic provider authentication, not a user permission check. The route must be excluded from user JWT enforcement only at the route boundary while retaining provider signature and event controls.

### 11.3 Audit

Audit the following in the same transaction as the corresponding domain mutation:
- manual collection registration and approval/rejection;
- provider intent creation and state transition;
- webhook receipt, verification outcome and processing;
- AR Debt creation and due-date amendments;
- each AR application and reversal;
- Cash movement, adjustment request/approval and refund outflow;
- Refund request, execution, completion/failure;
- provider account configuration changes.

Audit records must include Business, actor/system actor, source entity/reference, action, timestamp, before/after values where applicable, and reason for sensitive corrections. Never log access/refresh tokens, signatures, client secrets or full payment credentials.

### 11.4 Idempotency and concurrency

- Manual collection: unique Business-scoped idempotency key; same key and same semantic payload returns the original outcome.
- Provider intent: stable idempotency key sent to provider; persist provider request/result identity; never switch provider after an uncertain outcome.
- Webhook: unique provider-scoped event identity; process at-least-once delivery safely.
- Sale collection: lock Sale row and re-read remaining balance before approval.
- Cash: acquire the canonical Cash lock before movement/count/close.
- AR: lock selected Debts in deterministic order; validate all outstanding amounts before applying.
- Refund: lock original Pago/refundable aggregate and validate completed plus in-flight refund amounts before initiating a new refund.
- Any unknown external outcome is reconciled before a new attempt that could charge or refund twice.

---

## 12. Proposed schema changes — not authorized

This section is a gap inventory, not a migration specification.

| Gap | Candidate target | Reason |
|---|---|---|
| Payment has no Pago relation | Add Business-scoped Pago cross-reference | P3-01 common durable identity |
| Payment provider IDs globally unique | Provider-scoped compound uniqueness | Support multiple providers safely |
| PaymentWebhook lacks provider field in uniqueness identity | Add provider and compound event uniqueness | Prevent collisions and support provider-specific replay |
| Payment state is an unconstrained string | Introduce validated state vocabulary/transition service | Prevent invalid lifecycle states |
| AR application has no reversal lifecycle | Add immutable application reversal/ledger record | Preserve audit and restore Debt correctly |
| AR has no allocation reservation for async provider payment | Add reservation lifecycle or block async AR checkout until designed | Prevent concurrent over-collection |
| Refund links only to provider Payment | Link financial Refund to canonical Pago and optional provider Payment | Support cash/transfer refunds and preserve original collection |
| Reembolso is return-level only | Link return orchestration to one or more per-payment Refund records | Support split refund by original payment method |
| Cash movement source reference is polymorphic | Add typed source identity/constraints | Guarantee one-to-one traceability |
| Closed-shift correction has no dedicated model verified | Add AjusteCaja record with approvals | P3-13 immutable historical correction |
| CuentaCorriente.saldo / Deuda.montoPendiente lack verified projection service | Define reproducible projection/reconciliation | Prevent stale or inferred balances |

No schema migration should be prepared until the source-to-history mapping, foreign-key strategy, uniqueness constraints, deployment compatibility and rollback plan are reviewed.

---

## 13. Historical diagnostic — P3-15

The first historical work is read-only.

### 13.1 Required diagnostic datasets

1. Pago rows by Business, method, status, Sale/Order/debt reference and idempotency key.
2. Payment rows by Business, provider, provider transaction ID, status and linked Sale.
3. Provider intents and webhooks by provider identity, event identity and processing status.
4. Approved cash Pago records without exactly one matching Venta MovimientoCaja.
5. Cash Venta movements without a matching approved Pago.
6. Payments whose Business, Sale, amount or currency do not match their linked source.
7. Deuda rows with missing/foreign Customer or Sale references, invalid amounts or missing due dates.
8. AplicacionPago rows whose Pago/Deuda are missing, cross-Business or whose sum exceeds the source Payment or Debt.
9. CuentaCorriente.saldo and Deuda.montoPendiente compared with recomputed read-only projections.
10. Refund/Reembolso rows compared with original collections, method splits, completed totals and Cash outflows.

### 13.2 Diagnostic controls

- Read-only database role/transaction; no UPDATE, INSERT, DELETE, DDL or backfill.
- Tenant-scoped aggregation; do not export unnecessary customer PII.
- Report count, amount totals, discrepancy category and a bounded set of internal references for investigation.
- Record source commit, database snapshot/environment, query version and run timestamp.
- Separate source-level anomalies from verified production financial discrepancies.
- Do not infer missing Pago, Payment, movement, Debt, application or refund rows.
- Any repair requires a new Owner authorization, dry-run, reconciliation, idempotency and reversal/rollback plan.

---

## 14. Acceptance criteria and verification matrix

### Payments

- [ ] One effective POST /ventas/:ventaId/pagos route is registered and the POS payload/response contract passes HTTP integration tests.
- [ ] Cash payment with an open register creates one approved Pago and exactly one Venta movement in one transaction.
- [ ] Cash payment with a closed register creates neither an approved Pago nor a movement.
- [ ] Transfer registration remains pending until verified; it never creates physical Cash.
- [ ] Mercado Pago intent does not approve Pago; a valid provider confirmation does.
- [ ] Stripe is unavailable unless the Business region/capability explicitly enables it.
- [ ] Provider failure does not trigger cross-provider fallback.
- [ ] Duplicate requests and webhooks do not duplicate economic effects.
- [ ] Amount/currency/provider/Business mismatches are rejected or quarantined.
- [ ] Refund totals never exceed the refundable remainder.

### Cash

- [ ] Cash Sale and AR collections are serialized against count and close using the canonical register lock.
- [ ] Non-cash methods never increase expected physical Cash.
- [ ] Cash refund creates exactly one Devolucion movement only when cash is physically paid.
- [ ] Closed shift movements/count/close are immutable.
- [ ] AjusteCaja cannot rewrite historical Cash; later physical movement is recorded in the current opening.

### AR

- [ ] A cash Sale with a residual balance does not create Debt.
- [ ] An explicitly authorized credit Sale creates one Debt with an explicit due date.
- [ ] No credit limit or automatic risk rule is applied in MVP.
- [ ] Payment approval without explicit application does not reduce Debt.
- [ ] A Pago can be allocated to multiple Deudas with explicit amounts.
- [ ] Allocations cannot exceed Pago amount or outstanding Debt.
- [ ] P3-10 rejects any unapplied remainder for an AR collection.
- [ ] Concurrent applications cannot over-apply the same Debt.
- [ ] Application reversal restores only the affected Debt and is fully traceable.
- [ ] Customer balance is reproducible from authoritative Debt/application records.

### Security / tenancy

- [ ] Provider callbacks pass official signature validation without user JWT and reject invalid signatures.
- [ ] Provider events are provider-scoped, idempotent and Business-resolved from stored records.
- [ ] Cross-Business identifiers cannot read or mutate Payments, Cash, Debt or Refunds.
- [ ] Sensitive operations enforce approved canonical permissions and are audited.
- [ ] No secrets or provider credentials appear in responses, audit payloads or logs.

### Historical diagnostic

- [ ] Diagnostic executes read-only against an approved snapshot/environment.
- [ ] Report identifies unmatched collections/movements, provider attempts/events, Debt/application inconsistencies and projection drift.
- [ ] No financial data is changed by the diagnostic.

---

## 15. Owner technical selections — 2026-12-03

**Status:** all 12 technical option selections recorded. The selections establish the design direction; they do not constitute approval of the complete technical contract or authorize implementation.

| ID | Owner selection | Binding technical direction |
|---|---|---|
| TECH-01 | A | One Pago is the canonical collection identity and may own multiple Payment provider attempts. At most one attempt may win; retries retain the Pago identity. Order-origin collections must not create Sale before OR-B4-056 permits conversion. |
| TECH-02 | A | Business region is determined by its legal country in Business master data. Mercado Pago remains default; Stripe requires an explicitly eligible country, supported currency and enabled Business-owned account. |
| TECH-03 | A | Persist provider callbacks in an inbox; verify official signatures against raw body; enforce provider-scoped event identity, anti-replay, idempotency, controlled retries and quarantine. Exclude user JWT/ApprovedDossier only at the webhook route boundary. |
| TECH-04 | A | Bank transfers remain pending until an authorized operator verifies actual receipt against home banking or a bank statement. An uploaded receipt alone is insufficient. |
| TECH-05 | A | One Debt per explicitly authorized credit Sale, with an explicit financed amount and one due date. Installment schedules are outside MVP. |
| TECH-06 | A | Reserve allocated Debt amounts before asynchronous provider collection. Expired reservations are released only after reliable confirmation that the provider attempt cannot complete; uncertain/late outcomes go to reconciliation. |
| TECH-07 | A | Use an immutable application ledger. Reversals are compensating records linked to original applications; partial reversal is allowed within the unapplied remainder. Refund remains separate. |
| TECH-08 | A | Each financial Refund is linked to its original Pago and optionally its provider Payment, and to the relevant return orchestration when applicable. Split refunds follow original collection components/methods. |
| TECH-09 | A | Every closed-shift adjustment requires a second-person approval; requester cannot approve own adjustment. Closed shifts and original movements remain immutable. Ordinary adjustment thresholds remain configurable. |
| TECH-10 | A | Use explicit typed relations and database foreign keys for supported financial source types, with constraints guaranteeing exactly one valid origin and Business consistency. |
| TECH-11 | A | Extend existing APIs compatibly. Preserve current canonical routes; version only when an incompatible contract change is necessary. Document contracts in OpenAPI/Swagger. |
| TECH-12 | A | Run an integral read-only diagnostic across all financial domains, grouped by Business and period, with anomaly classification, coverage metrics and reproducible evidence. No repair or migration. |

### 15.1 Implementation constraints derived from the selections

- **TECH-01:** model one-to-many Pago-to-Payment attempts; enforce one successful economic winner per Pago through a concurrency-safe invariant. A retry must reuse the same Pago. Preserve Order-origin identity until the approved Order-to-Sale conversion trigger; do not fabricate a Sale to satisfy the current Payment.saleId requirement.
- **TECH-02:** use the legal country stored in Business master data as the region source. The exact eligible-country allowlist, supported currencies, Stripe account ownership model and Stripe configuration permission still require a detailed provider capability specification. Do not infer these from IP or Owner residence.
- **TECH-03:** acknowledge callback receipt only after durable inbox persistence. Process asynchronously or through a recoverable worker; define provider-specific signature/timestamp verification from official documentation. A valid signature does not bypass Business, amount, currency, account and Payment/Pago matching.
- **TECH-04:** capture verifier, verification timestamp, bank reference and evidence locator/retention metadata. The exact evidence retention period and canonical authorization permission must be reconciled with the approved security/authorization policy.
- **TECH-05:** create exactly one Debt for the financed portion of a credit Sale. Due date is a Business-local calendar date. No installment schedule or automatic credit limit.
- **TECH-06:** reservations must be concurrency-safe and must not be counted as settled applications. Expiry alone is not sufficient to release a reservation while provider outcome remains uncertain.
- **TECH-07:** derive authoritative outstanding balances from Debt, applications and compensating reversals. Cached balance fields are projections and must be reconcilable.
- **TECH-08:** distinguish commercial return status from each financial refund execution. Prevent duplicate outflow across Reembolso, Refund and Cash movement; enforce refundable remainder under lock.
- **TECH-09:** enforce segregation of duties for all closed-shift adjustments. A physical cash correction is posted as a new movement in an open shift; an absent open shift must not cause historical mutation.
- **TECH-10:** use explicit nullable foreign keys plus a database constraint (or an equivalent normalized source relation) to enforce exactly one valid source. Composite Business-scoped references are required. The final relation set must be enumerated before migration.
- **TECH-11:** preserve existing POS/provider contracts and use additive DTO/route evolution. Contract tests must cover existing clients before any deprecation.
- **TECH-12:** diagnostic must cover Pago, Payment/provider events, Cash movements, Debt, applications/reversals, Refund/returns and balance projections. It must report MATCHED, AMBIGUOUS, ORPHAN, INCONSISTENT and UNMAPPABLE outcomes, grouped by Business and period, with snapshot/commit/query version metadata. It is read-only in every environment; production execution requires separate environment/snapshot access approval.

### 15.2 Remaining specification work

The Owner selections close the option choices, not every implementation parameter. Before implementation, the design package must still specify:

- provider-specific country/currency eligibility and Stripe account authorization;
- official provider signature algorithms, timestamp tolerances, retry limits and quarantine operations;
- bank evidence retention, verifier permissions and audit fields;
- reservation timeout values and provider-specific terminal-state evidence;
- exact reversal/refund state transitions and partial-refund aggregation;
- cash-adjustment thresholds, roles and canonical permission identifiers;
- complete typed source relation inventory and migration constraints;
- DTO schemas, error contracts and OpenAPI compatibility tests;
- diagnostic query definitions, coverage denominators and approved snapshot environment.

These are detailed technical specifications, not invitations to infer behavior during implementation. Any unresolved item that changes a financial invariant, permission, API contract, schema or production data requires explicit review before implementation.

---

## 16. Implementation sequencing and gates

| Sequence | Slice | Required gate |
|---|---|---|
| 0 | Source/runtime verification and read-only historical diagnostic | Diagnostic scope/environment approved; no writes |
| 1 | Payment identity and provider routing | TECH-01/02 resolved; migration and idempotency review |
| 2 | Provider callback security and approval | TECH-03/04 resolved; official provider sandbox tests |
| 3 | Canonical manual collection and Cash atomicity | P3-02 route test; transaction/concurrency tests |
| 4 | AR Debt creation and due dates | TECH-05 resolved; owner/permission matrix |
| 5 | Explicit AR allocation and reservations | TECH-06/07 resolved; concurrency/reversal tests |
| 6 | Refund/returns orchestration | TECH-08 resolved; method-split and provider retry tests |
| 7 | Closed-shift adjustments | TECH-09/10 resolved; audit and immutability tests |
| 8 | Production readiness | All required CI, tenant isolation, provider sandbox, observability and rollback checks pass |

No production financial-data repair or migration is included in these slices without separate explicit authorization.

---

## 17. Exit criteria for this contract

This contract can be marked APPROVED only when:
- Every selected P3 Owner decision is represented without conflict.
- Technical open items required for the first implementation slice are resolved or explicitly deferred.
- The canonical Decision Register references this contract and the Phase 3 Owner Decisions package.
- The detailed Payment/Pago identity and state ownership are reviewed.
- Cash and AR transaction boundaries are reviewed.
- Authorization and tenant isolation are reconciled with the approved Authorization SPEC.
- API compatibility and data migration strategy are reviewed.
- Acceptance criteria are mapped to executable tests.

Approval of this document does not itself authorize schema/API implementation. Implementation remains incremental through reviewed PRs under OR-B4-001.

---

## 18. Sources

- [Phase 3 Owner Decisions v0.2](06-ERP-PHASE3-OWNER-DECISIONS-v0.1.md)
- [Phase 2 Payments, Cash & AR Reconciliation v0.1](05-PAYMENTS-CASH-AR-RECONCILIATION-v0.1.md)
- [Payments & Cash Contracts](04-PAYMENTS-CASH-CONTRACTS.md)
- [ERP Core & Financial Domains TO-BE Blueprint](../ARCHITECTURE/02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)
- [Canonical Decision Register](../../../03-DECISIONS/00-DECISION-REGISTER.md)
- [R8-PAY-002 Owner Decision](../../../03-DECISIONS/39-R8-PAY-002-OWNER-DECISION-PAYMENT-LIFECYCLE-RECONCILIATION-2026-10-03.md)
- [R8-PAY-003 Owner Decision](../../../03-DECISIONS/41-R8-PAY-003-OWNER-DECISION-PAYMENT-CASH-AR-EFFECTS-2026-10-03.md)
- [ADM-004 Payment/Cash Trace](../../../06-SPECIFICATIONS/SPECIALIZED/04-ADM-004-PAYMENT-CASH-TRACE.md)
- [General Wapsell SPEC v0.5](../../../06-SPECIFICATIONS/CANONICAL/00-WAPSELL-SPEC-GENERAL.md)
- [SalesService](../../../../apps/api/src/sales/sales.service.ts)
- [PaymentsController](../../../../apps/api/src/payments/payments.controller.ts)
- [PaymentController](../../../../apps/api/src/payments/payment.controller.ts)
- [PaymentService](../../../../apps/api/src/payments/payment.service.ts)
- [CashRegisterService](../../../../apps/api/src/cash-register/cash-register.service.ts)
- [Prisma schema](../../../../apps/api/prisma/schema.prisma)

---

## 19. Change history

| Version | Date | Status | Description |
|---|---|---|---|
| 0.1 | 2026-12-03 | DRAFT — TECHNICAL CONTRACT FOR REVIEW | Converts all 15 Phase 3 Owner selections into technical boundaries, state semantics, transaction invariants, API candidates, security, AR/Cash/refund contracts, diagnostics and implementation gates. |
| 0.2 | 2026-12-03 | DRAFT — TECHNICAL CONTRACT FOR REVIEW | Records the Owner's 12 TECH selections and their binding design directions; retains detailed specification and implementation gates. |
