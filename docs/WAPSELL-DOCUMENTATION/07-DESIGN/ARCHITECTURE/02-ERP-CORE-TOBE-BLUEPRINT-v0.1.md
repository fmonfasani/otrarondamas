# Wapsell — ERP Core & Financial Domains TO-BE Blueprint

**Document ID:** WPS-ERP-TOBE-001  
**Version:** 0.1  
**Phase:** 1 — Functional and architectural specification  
**Status:** APPROVED — OWNER AUTHORIZATION RECORDED 2026-12-03  
**Baseline:** `main` at `08069162c4b6ba48a11c47c9bc95ae1c78f666b2`  
**Date:** 2026-12-03  
**Normative authority:** Owner Rulings and Decision Register; General SPEC v0.5 remains the approved normative parent until a later version is explicitly approved.

> This blueprint reconciles repository evidence with Owner decisions and defines the approved target direction for Phase 2 specification work. Owner approval was recorded on 2026-12-03 in [PR #372](https://github.com/fmonfasani/otrarondamas/pull/372). It does not resolve the open decisions listed in §13 or authorize schema/API changes, migrations, external integrations, or production-code changes that depend on those unresolved decisions. A target direction is not, by itself, a detailed technical contract.

---

## 0. Purpose, authority and scope

### 0.1 Purpose

Define a coherent target design for the evolution of Wapsell from its current commerce, payment, cash and operational capabilities toward an ERP platform, without duplicating existing modules or conflating operational financial records with fiscal and accounting records.

The blueprint addresses:

- AS-IS and TO-BE domain boundaries.
- End-to-end Order-to-Cash lifecycle.
- Payment, Cash/Treasury and Accounts Receivable separation.
- Fiscal invoicing and Accounting boundaries.
- ERP Core responsibilities and cross-domain integration.
- Conceptual entities and ownership.
- Event and transaction principles.
- Reconciliation, idempotency, audit and tenant isolation.
- Gaps, open Owner decisions, dependencies and acceptance criteria.

### 0.2 Authority and precedence

Apply the established project precedence:

`OWNER RULING > DECISION REGISTER > GENERAL CANONICAL SPEC > SPECIALIZED SPEC > TO-BE > AS-IS`

This document is subordinate to the existing Owner Rulings and approved General SPEC. It cannot silently settle an open Owner decision.

### 0.3 Explicit non-goals

This phase does not:

- Implement modules, APIs, database models, migrations, permissions or UI.
- Replace or delete the existing `Pago` or `Payment` model.
- Introduce microservices, Kafka dependencies or a new infrastructure platform.
- Authorize electronic invoicing, ARCA filing or tax calculations.
- Authorize a General Ledger, statutory accounting, tax accounting or financial statements.
- Change the currently approved MVP scope.
- Treat existing schema fields as proof of a functioning business process.

### 0.4 Scope classification

| Capability | Current product scope | Blueprint treatment |
|---|---|---|
| Orders, Sales, Inventory and Fulfillment | MVP | Reconcile AS-IS with approved TO-BE |
| Mercado Pago online collection | MVP | Preserve Owner-approved Business-owned account model |
| Manual and online Payments | MVP | Define boundaries; reconcile duplicate implementations |
| Cash register | MVP | Preserve operational Cash; define method-specific effects |
| Accounts Receivable / Cuentas Corrientes | MVP | Complete functional contract before expanding implementation |
| Purchases / Accounts Payable | Outside initial functional MVP | Preserve existing code; no expansion in this blueprint |
| Electronic fiscal invoicing | After MVP | Future fiscal domain; separate readiness and authorization gate |
| General Ledger / Accounting FI | Later capability | Conceptual target only |
| Controlling / Financial Statements / Valuation | Later capability | Conceptual target only |

---

## 1. Executive architecture decisions and constraints

The target design follows these positions:

1. **Modular Monolith remains the approved architectural direction.** Domain separation is logical and contractual; it does not require separate deployables.
2. **Business is not synonymous with Legal Entity or Taxpayer.** The conceptual model must allow a Business to be associated with one or more legal entities/taxpayers in a future design.
3. **Order and Sale are distinct.** An Order is the commercial process; a Sale is the economically confirmed operation.
4. **For an online Order, a Sale is created when the Order reaches `ENTREGADO`.** OR-B4-056 (2026-11-30, Owner-authored and merged in [PR #301](https://github.com/fmonfasani/otrarondamas/pull/301)) explicitly amends OR-B2-013. A POS sale may still originate directly from the counter transaction. The current implementation follows the online delivery trigger; the remaining work is to reconcile its cross-domain effects and ensure the canonical specifications reflect the amendment.
5. **Fulfillment completion is not Sale, Payment or Cash completion.** Delivery is an operational event.
6. **Payment lifecycle is independent from Sale lifecycle.** A Payment can be pending, approved, rejected, partially refunded or fully refunded without rewriting the Sale.
7. **Cash impact depends on payment method and evidence/timing.** An approved Payment does not imply physical cash received or bank/provider settlement.
8. **Payment and Accounts Receivable application are distinct.** A Payment may exist without AR; partial payment does not automatically create debt.
9. **Operational Cash is not the General Ledger.** Cash movements, payment records, receivables and journal entries must remain distinct, linked records.
10. **Fiscal invoicing and tax compliance remain outside the MVP.** OR-B4-043 places fiscal after the MVP; a future decision and accountant/legal review are required.
11. **Accounting, Controlling and Valuation are progressive later-stage capabilities.** WPS-SPEC-FIN-001 is a draft, not implementation authorization.
12. **Cross-domain effects must be explicit, traceable and idempotent.** No undocumented direct mutation of another domain's records.

### 1.1 Existing Owner rulings that constrain this blueprint

| Authority | Approved direction | Consequence |
|---|---|---|
| OR-B2-012 | Order and Sale are distinct | Do not reuse one record as both |
| OR-B2-013 + OR-B4-056 | OR-B2-013's original trigger is amended for online Orders: Sale is created at `ENTREGADO`; POS may create a Sale directly. | Current online delivery-triggered conversion follows the later Owner ruling; reconcile downstream effects and canonical documentation |
| OR-B2-014 | Stock is reserved at Order confirmation; physical decrement belongs to a specialized transaction flow | Reservation and physical stock issue are different facts |
| OR-B2-015 | Confirmed Sale is immutable; corrections use cancellation, reversal or refund with traceability | Never edit confirmed historical Sale facts silently |
| OR-B2-024 | Modular Monolith | No microservice migration implied |
| OR-B4-016 | Mercado Pago in MVP; Stripe later for businesses outside LatAm | Do not make Stripe a prerequisite for Argentina |
| OR-B4-021 | Accounts Receivable / Cuentas Corrientes included in MVP | AR is not automatically deferred with full accounting |
| OR-B4-032 | Each Business collects through its own Mercado Pago account; customer pays after Business confirmation | Provider credentials/account ownership are Business-scoped |
| OR-B4-033 | Only Owner configures the payment account | Preserve PAYMENTS_CONFIGURE boundary |
| OR-B4-043 | Fiscal capabilities after MVP | No ARCA electronic invoice implementation in this scope |
| R8-PAY-002 | Payment lifecycle independent from Sale; partial payment valid; overpayment rejected by default; refunds/reversals explicit | Preserve Payment lifecycle and amount invariants |
| R8-PAY-003 | Payment/Cash/AR effects are distinct; Cash effect depends on method and evidence | No universal Payment → cash movement rule |
| OR-B4-056 | An online Order becomes a Sale at delivery; Sale copies order lines/prices, separates courier fee and links approved order payments; no stock movement occurs at Sale creation | Preserve delivery-time Sale creation and reconcile report/payment/courier effects |

---

## 2. AS-IS → TO-BE domain map

| Domain | AS-IS evidence | Target responsibility | Disposition |
|---|---|---|---|
| Orders / Fulfillment | `Pedido`, order states, delivery, courier, GPS and delivery PIN | Commercial intent, confirmation, fulfillment and delivery evidence | KEEP; reconcile Sale trigger |
| Sales | `Venta`, `VentaItem`, `SalesService` | Confirmed commercial operation, immutable after confirmation | KEEP; align lifecycle |
| Inventory | Stock, reservations and movements | Available stock, reservations, physical movements and costing source facts | KEEP; preserve ownership |
| Payments | `Pago` and separate `Payment` / Intent / Webhook / Refund paths | One governed Payment capability with provider adapters and lifecycle | RECONCILE before consolidation |
| Cash | `Caja`, `AperturaCaja`, `MovimientoCaja`, `ArqueoCaja`, `CierreCaja` | Physical cash custody and cash sessions/movements | KEEP; extend only under approved contract |
| Accounts Receivable | `CuentaCorriente`, `Deuda`, `AplicacionPago` models | Customer credit/debt, allocations, aging and reconciliation | COMPLETE contract and service lifecycle |
| Finance / Treasury | Cash and provider records, incomplete settlement/bank model | Cash, bank, provider clearing, settlement and liquidity | FUTURE / progressive |
| Fiscal | CUIT validation, WSAA/padron-related code | Fiscal taxpayer profile, electronic documents and authority interaction | FUTURE; after MVP |
| Accounting FI | No verified journal/ledger implementation | Chart of accounts, journals, periods and general ledger | FUTURE |
| Controlling CO | No verified management-accounting domain | Cost centers, budgets, allocations and profitability | FUTURE |
| Reporting | Operational reports and sales metrics | Operational reports now; reconciled financial statements only after Accounting | SPLIT BY DATA AUTHORITY |
| ERP Core | Business context, authorization, audit, local events and Kafka helper | Cross-cutting contracts, orchestration and reliable integration | EVOLVE INCREMENTALLY |

### 2.1 Required disposition rules

For every existing capability touched by future implementation, record one disposition:

- **KEEP:** existing behavior remains authoritative.
- **EXTEND:** preserve existing contract and add compatible capability.
- **RECONCILE:** competing models or contracts must be analyzed before a canonical choice.
- **REPLACE:** only after approved TO-BE contract, migration and rollback plan.
- **DEPRECATE:** no new writes; retain historical reads until migration/retention criteria pass.
- **FUTURE:** explicitly outside current delivery scope.

No destructive replacement is authorized by this blueprint.

---

## 3. Target domain boundaries

### 3.1 Commerce — Orders and Sales

**Owns:**

- Customer commercial intent and Order lifecycle.
- Business-authorized commercial confirmation.
- Sale creation and immutable confirmed Sale facts.
- Sale items, agreed prices, discounts and commercial totals.
- Commercial cancellation/reversal initiation, with effects delegated to respective domains.

**Does not own:**

- Payment provider state.
- Physical cash or bank balances.
- AR allocation ledger.
- Fiscal authorization/CAE.
- General Ledger postings.

**Contract direction:** Order confirmation is the business boundary that creates the Sale. Delivery is an independent fulfillment milestone. Payment may occur before, during or after fulfillment according to the approved checkout and commercial rules, without changing the Sale lifecycle.

### 3.2 Inventory

**Owns:**

- Reservations at Order confirmation.
- Physical stock issue and stock return movements.
- Lot, FIFO/FEFO and location rules under the relevant Inventory SPEC.
- Inventory movement evidence and stock reconciliation.

**Does not own:** Sale, Payment, Cash, AR or Accounting balances.

A stock reservation is not a physical stock-out. A delivery event must not be used as a substitute for a stock movement unless the approved Inventory contract explicitly links them.

### 3.3 Payments

**Owns:**

- Payment identity, amount, currency and method.
- Payment lifecycle and provider references.
- Payment intent/checkout orchestration.
- Provider callbacks/webhook verification and idempotency.
- Refund and reversal records.
- Payment-provider reconciliation evidence.

**Does not own:**

- Sale confirmation.
- Cash register balances.
- AR debt or allocation balances.
- Fiscal invoice issuance.
- General Ledger journals.

**Approved lifecycle direction:** retain the AS-IS vocabulary as a transformation starting point: `PENDIENTE`, `EN_PROCESO`, `APROBADO`, `RECHAZADO`, `CANCELADO`, `REEMBOLSADO_PARCIAL`, `REEMBOLSADO_TOTAL`. The exact transition graph remains an open technical contract.

A Payment must retain source references to the originating Business, Order and/or Sale as applicable. Do not assume that every Payment is attached to a Sale in the same way: store checkout and POS flows have different origins and must be reconciled against the Owner rulings.

### 3.4 Finance / Treasury

**Owns (progressive target):**

- Cash registers and cash sessions.
- Bank accounts and bank transaction records.
- Payment-provider clearing balances and settlement records.
- Collections, disbursements and transfers.
- Reconciliation between external statements and internal operational records.
- Liquidity position and cash forecasting.

**Does not own:** commercial Sale facts, Payment provider authorization, AR debt allocation or Accounting journals.

Cash register records are an operational subdomain of Finance. They are not the only form of money custody: bank and payment-provider balances require separate accounts and settlement semantics.

### 3.5 Accounts Receivable (AR)

**Owns:**

- Customer account relationship within a Business.
- Credit terms and approved debt/receivable obligations.
- Payment allocation to one or more eligible obligations.
- Partial settlement, outstanding balance, aging and collection status.
- Reversals and reconciliation of allocations.

**Does not own:** the Payment itself, the Cash movement, the Sale or the General Ledger.

A receivable is not created merely because a Payment is partial. Debt creation, credit authorization and due-date rules must follow an approved commercial/AR policy.

### 3.6 Tax & Fiscal Compliance

**Owns in a future phase:**

- Taxpayer/legal entity registration and tax profile.
- Jurisdiction-specific tax obligations and versioned rules.
- Fiscal document preparation, issuance and authority acknowledgements.
- CAE/authorization evidence and credit/debit note lifecycle.
- Filing preparation and controlled authority interaction.

**Does not own:** Sale, Payment, Cash, AR or General Ledger source records.

A fiscal document references a commercial transaction; it does not replace or mutate the Sale. A fiscal acknowledgement must only be shown as accepted when supported by the official authority response.

### 3.7 Accounting FI

**Owns in a future phase:**

- Accounting entity and accounting policy.
- Chart of accounts and account mappings.
- Accounting periods and close controls.
- Journal entries and journal lines.
- Posting, reversal and adjustment.
- General Ledger and trial balance.
- Subledger reconciliation to AR, AP, Cash and other source domains.

**Does not own:** operational Sales, Payments, Cash movements, inventory quantities or tax authority credentials.

A journal entry is an accounting representation of source facts, not a duplicate operational transaction.

### 3.8 Controlling CO and Financial Reporting

**Controlling owns (future):** cost centers, cost objects, budgets, allocations, plan/actual analysis and management profitability.

**Financial Reporting owns (future):** approved statement mappings, reporting bases, period definitions, consolidated/management views and valuation models.

Financial reports must disclose incomplete source coverage and must not infer recognized revenue from Order totals, Payment totals or Cash movements alone.

### 3.9 ERP Core

ERP Core is a cross-cutting integration and governance capability, not a central database that owns every business fact.

**Responsibilities:**

- Module and contract registry.
- Stable domain identifiers and correlation/causation metadata.
- Cross-domain orchestration for processes that cannot be completed inside one domain transaction.
- Transactional event publication pattern when justified.
- Inbox/idempotent consumer pattern where asynchronous delivery is used.
- Retry, dead-letter and reconciliation observability.
- Audit correlation and operational traceability.
- Business/tenant context propagation and authorization boundaries.

**Non-responsibilities:**

- Owning Sales, Payments, Cash, AR or Accounting data.
- Replacing domain services with a generic CRUD layer.
- Requiring Kafka or distributed services for in-process operations.
- Owning business rules that belong to domain modules.

---

## 4. Target Order-to-Cash lifecycle

### 4.1 Conceptual flow

`Cart → Order → Business Confirmation (stock reservation) → Fulfillment → Delivery / Pickup → Sale creation (online Order) → Payment linkage / reconciliation`

The sequence is conceptual, not a strict serial dependency. Payment and fulfillment may progress independently after their respective preconditions.

### 4.2 Proposed process steps

| Step | Domain | Business event / record | Required invariant |
|---|---|---|---|
| 1 | Commerce | Customer submits Order | Order belongs to one Business and Customer |
| 2 | Commerce | Business confirms Order | Authorized Business actor; confirmation is auditable |
| 3 | Commerce / Orders | On online Order delivery (`ENTREGADO`), create one Sale in the same transaction; POS creates Sale directly | One Sale per delivered Order; failed/cancelled/locked deliveries do not create Sales |
| 4 | Inventory | Stock reservation | Reservation succeeds atomically with confirmation requirements |
| 5 | Payments | Payment request / checkout | Amount equals the still-unpaid amount; Business provider account is used |
| 6 | Payments | Provider confirms payment | Signed webhook, provider-side verification and idempotency |
| 7 | Payments | Payment becomes approved | No return URL or client assertion may establish approval |
| 8 | AR | Payment allocation, if applicable | Allocation is separate from Payment approval |
| 9 | Fulfillment | Preparation and delivery assignment | Fulfillment state does not rewrite Sale or Payment |
| 10 | Inventory | Physical stock issue | Physical movement is recorded under Inventory rules |
| 11 | Fulfillment | Delivery completed or failed | Delivery evidence, actor and timestamp are preserved |
| 12 | Finance | Method-specific Cash/Bank/Provider effect | Only evidence-supported custody/settlement is recorded |
| 13 | Fiscal (future) | Fiscal document issued | Authority response and fiscal identity are preserved |
| 14 | Accounting (future) | Journal posting | Approved event-to-account mapping; balanced and immutable posting |

### 4.3 Critical lifecycle distinction

OR-B2-013 originally established a Sale-at-commercial-confirmation direction. The Owner later amended that rule for online Orders through OR-B4-056 (2026-11-30, [PR #301](https://github.com/fmonfasani/otrarondamas/pull/301)): the Sale is created when the Order reaches `ENTREGADO`, in the same transaction as delivery. The Sale copies the Order's lines and prices, keeps the delivery fee separate (100% courier allocation), links the Order's approved payments so the Sale is born paid, and performs no stock movement because stock already left through the Inventory flow. A delivered pickup follows the same Sale creation rule. Failed, cancelled or locked deliveries do not create a Sale. POS remains a direct Sale flow.

The current `OrdersService.becomeSale` implementation and the `20261130010000_venta_al_entregar` migration implement this later ruling. This is not an AS-IS/TO-BE gap in the trigger; the remaining Phase 2 work is to reconcile the detailed contracts and verify downstream invariants.

The specialized Commerce/Orders specification must still define or verify:

- The exact actor and authorization for `ORDER_CONFIRM` (commercial confirmation reserves stock; it does not create the online Sale).
- The exact confirmation preconditions and state transition.
- The relationship between approved online payments, delivery and the Sale's born-paid state (OR-B4-032 / OR-B4-056).
- How cancellation before delivery and failed/retried delivery affect stock, Payment, Sale and AR.
- How the courier fee is represented and reconciled without inflating product revenue.
- How idempotency and historical data migration are handled.

The E2E test must assert OR-B4-056 and the distinct POS path, not the superseded OR-B2-013 trigger.

---

## 5. Payment, Cash and AR effect matrix

| Scenario | Payment | Cash / Treasury | AR | Notes |
|---|---|---|---|---|
| POS cash payment | Approved at controlled registration | Cash inflow into an open register, subject to Cash contract | No debt if fully settled; allocation only if an AR obligation exists | Existing POS cash path is partially verified |
| POS bank transfer | Approved only with required evidence | Bank receipt/reconciliation, not physical cash | Separate allocation if debt exists | Confirmation evidence policy remains to be specified |
| Mercado Pago checkout | Approved only after verified provider webhook/provider lookup | Provider clearing/settlement record; not physical cash by default | Allocation may settle an applicable obligation | Each Business owns its connected account |
| Partial Payment | Approved for collected amount | Method-specific effect for the collected amount | Allocate only the amount applied to eligible debt | Partial payment does not automatically create AR |
| Multiple Payments | Each Payment has independent identity/lifecycle | Each method has its own custody/settlement evidence | Multiple allocations may settle one or more obligations | Overpayment rejected by default |
| Refund | Explicit partial/full refund or reversal record | Compensating effect where applicable | Reverse applicable allocation/debt effects under approved rules | Never erase original Payment |
| Sale cancellation after payment | Payment remains historical | Compensating Cash/Bank/provider effect where applicable | Reconcile/restore obligation only under approved rules | Cancellation does not delete Payment |
| Failed delivery | Does not by itself reject/erase Payment | No automatic cash reversal without a financial event | No automatic debt cancellation without approved policy | Delivery and financial lifecycles are independent |

### 5.1 Payment state and provider state

Maintain separate concepts:

- **Internal Payment state:** Wapsell's governed business lifecycle.
- **Provider transaction state:** status returned by Mercado Pago or another provider.
- **Settlement state:** whether the provider has transferred funds to the Business's bank/custody account.
- **Cash/Bank record:** internal evidence of custody or account movement.
- **AR allocation state:** amount applied to a receivable obligation.

These states must not be collapsed into one `status` field.

### 5.2 Two existing Payment models — required reconciliation

AS-IS includes `Pago` and `Payment` with separate services and supporting records. The blueprint does not choose a winner without a full dependency and data audit.

Required reconciliation deliverable:

1. Inventory every writer, reader, endpoint, webhook, report, test, foreign key and UI consumer of both models.
2. Identify historical rows and provider references.
3. Compare lifecycle states and allowed transitions.
4. Compare idempotency keys and uniqueness guarantees.
5. Compare refunds, chargebacks, commissions, settlement and tenant isolation.
6. Define one canonical domain contract and a compatibility adapter or migration path.
7. Define read/write cutover, rollback and historical preservation.
8. Prove that no payment can be charged, approved, refunded or allocated twice.

**No model deletion or schema migration is authorized by this blueprint.**

---

## 6. Fiscal invoicing target — future phase

Fiscal invoicing is not part of the MVP implementation scope under OR-B4-043. This section defines a future boundary only.

### 6.1 Conceptual lifecycle

`Sale Confirmed → Fiscal Document Requested → Validated → Submitted → Authorized (CAE) / Rejected / Unknown`

The exact lifecycle must be defined by the Argentina/ARCA specialized pack and validated against current official service specifications and the Business's accountant.

### 6.2 Fiscal document invariants

- Fiscal document belongs to a taxpayer/legal entity, not merely to a generic Business ID.
- Fiscal document references the source Sale and preserves the original Sale snapshot.
- Fiscal document type, point of sale, numbering and tax treatment are determined by the applicable taxpayer regime and official rules.
- CAE/authorization number, expiration and authority response are persisted as evidence.
- A timeout after submission is an unknown outcome; the system must query/reconcile before retrying.
- Duplicate fiscal issuance must be prevented with a stable idempotency/correlation key.
- Credit/debit notes reference the original fiscal document and preserve lineage.
- A prepared invoice, submitted request, authorized invoice and rejected invoice are distinct statuses.
- A fiscal document is never considered authorized based solely on local generation or a successful HTTP request.

### 6.3 Prerequisites before implementation

1. Accountant-approved initial taxpayer segment and regimes.
2. Official ARCA service inventory and enrollment requirements.
3. WSAA certificate/credential custody design per taxpayer/legal entity.
4. WSFEv1 scope, supported document types and point-of-sale policy.
5. Tax calculation, rounding, exemptions and effective-date policy.
6. Credit/debit note and cancellation/reversal policy.
7. Human review, approval and legal authorization model.
8. Evidence retention, audit and uncertain-outcome recovery.
9. Security review and tenant-isolation tests.

Existing CUIT/WSAA/padron code is a reusable integration foundation, not proof of electronic invoicing support.

---

## 7. Accounting FI target — future phase

### 7.1 Conceptual records

The future Accounting domain may require the following conceptual entities. Names are illustrative and are not approved Prisma model names:

- AccountingEntity
- AccountingPolicy
- ChartOfAccounts
- Account
- AccountingPeriod
- JournalEntry
- JournalLine
- PostingBatch
- SourceEventReference
- ReversalReference
- ExchangeRateEvidence
- ReconciliationRun

### 7.2 Posting invariants

- Every posted journal entry balances in its accounting currency.
- Posted journal entries are immutable.
- Corrections use reversals and replacement/adjustment entries with lineage.
- Original transaction currency, amount, exchange rate, rate date, rate source and conversion evidence are preserved where applicable.
- Each journal line belongs to one accounting entity, period and account.
- Closed periods reject unauthorized postings.
- Source domain remains authoritative for its operational facts.
- Duplicate source events cannot create duplicate postings.
- Reconciliation differences are visible; the system must not silently force balances to agree.
- Accounting policy and chart-of-accounts versions are retained for historical reproducibility.

### 7.3 Candidate event-to-journal mapping — NOT APPROVED

The following are illustrative mapping categories, not approved accounting entries:

| Source event | Candidate accounting consideration | Open policy |
|---|---|---|
| Confirmed Sale | Revenue recognition and tax components | Recognition basis, gross/net, tax regime |
| Approved cash Payment | Cash custody and customer settlement | Cash account, timing, fees/change |
| Mercado Pago Payment | Provider receivable/clearing | Gross/net fees and settlement timing |
| Provider settlement | Transfer from provider clearing to bank | Fee, withholding and settlement differences |
| AR obligation created | Receivable and related commercial balance | Credit policy and revenue recognition interaction |
| Refund | Reversal/contra-revenue or other applicable treatment | Tax/fiscal link, original method and period |
| Inventory issue | Inventory cost and cost of sales | Costing method and source valuation |
| Supplier purchase | Inventory/expense and payable | AP outside current MVP; future contract |
| Tax document authorized | Fiscal/tax subledger evidence | Tax accounts and statutory mapping |

No entry can be posted until an Accounting SPEC defines accounting basis, account mapping, effective dates, tax treatment and source event semantics.

### 7.4 Accounting entity and currency

The conceptual design separates:

- Business operating context.
- Legal Entity / taxpayer identity.
- Accounting Entity and its accounting policy.
- Transaction currency.
- Functional currency.
- Presentation/reporting currency.

The mapping between these concepts is OPEN. Do not assume one Business always equals one legal entity or one accounting entity.

---

## 8. Conceptual data ownership map

The following is a domain ownership map, not a physical schema or migration plan.

| Conceptual entity | Domain owner | Key relationships |
|---|---|---|
| Business | Platform / tenancy | Owns business-scoped operational records |
| LegalEntity | Legal / Tax profile (future) | One Business may relate to one or more legal entities |
| TaxpayerProfile | Fiscal (future) | Linked to legal entity and jurisdiction |
| Customer | Commerce | Business-scoped; distinct from User |
| Order | Commerce / Orders | Customer, Business, OrderItems, fulfillment |
| Sale | Commerce / Sales | Originating Order, SaleItems, Payments references |
| InventoryReservation | Inventory | Order and product/location |
| StockMovement | Inventory | Physical source event, reference to Order/Sale/Return |
| Payment | Payments | Business, source Order/Sale, provider transaction |
| PaymentIntent | Payments | Payment and provider checkout reference |
| PaymentWebhook | Payments | Provider event, verified payload and processing state |
| Refund | Payments | Original Payment and source return/cancellation |
| ReceivableAccount | AR | Business and Customer |
| ReceivableObligation | AR | Customer, source Sale and due date |
| PaymentAllocation | AR | Payment and one or more obligations |
| CashRegister / CashSession | Finance / Cash | Business, location, opening and close |
| CashMovement | Finance / Cash | Session, actor, source reference and evidence |
| BankAccount / BankTransaction | Finance (future) | Legal entity and bank statement |
| ProviderAccount / Settlement | Finance (future) | Business/provider and Payment batch |
| FiscalDocument | Fiscal (future) | Taxpayer, Sale, fiscal authority response |
| ChartOfAccounts / Account | Accounting (future) | Accounting entity and account hierarchy |
| JournalEntry / JournalLine | Accounting (future) | Source references, accounts, period and currency |
| AccountingPeriod | Accounting (future) | Accounting entity and close state |
| DomainEvent / OutboxRecord | ERP Core infrastructure | Aggregate ID, tenant, schema version, correlation |
| AuditEntry | Audit | Business, actor, action and source correlation |

### 8.1 Ownership invariant

A domain may reference another domain's identifier, but it must not become the authority for that domain's state. Cross-domain state changes occur through explicit application contracts or versioned events.

---

## 9. ERP Core integration model

### 9.1 Initial integration strategy

Use in-process application services and explicit domain contracts within the approved Modular Monolith.

Prefer a synchronous application call when:

- The operation must be atomic within one database transaction.
- The user needs an immediate definitive result.
- No external system or long-running process is involved.

Use asynchronous integration when:

- An external provider or authority responds asynchronously.
- Work is long-running or retryable.
- A domain must react to a committed event without coupling the originating transaction to downstream availability.

### 9.2 Transactional Outbox — candidate pattern

If the architecture review confirms a need for reliable asynchronous publication:

1. Commit the domain change and an Outbox record in the same database transaction.
2. A publisher reads committed Outbox records and delivers versioned events.
3. Consumers store an Inbox/idempotency key before applying side effects.
4. Failed delivery retries with bounded backoff and observability.
5. Poison events move to a controlled dead-letter/review state.
6. Reconciliation can detect missing or delayed downstream effects.

The Outbox is a proposed reliability pattern, not a requirement to introduce Kafka immediately. Broker selection and topology remain open technical decisions.

### 9.3 Event envelope — candidate contract

Illustrative envelope, not an approved API schema:

```json
{
  "eventId": "stable-unique-id",
  "eventType": "sales.sale-confirmed",
  "schemaVersion": 1,
  "occurredAt": "ISO-8601",
  "businessId": "business-id",
  "aggregateType": "Sale",
  "aggregateId": "sale-id",
  "correlationId": "business-process-id",
  "causationId": "source-event-id",
  "actorId": "user-id-or-system",
  "source": "sales",
  "data": {}
}
```

Requirements:

- No secrets, payment credentials or unnecessary personal data in event payloads.
- Tenant/business context is mandatory for business-owned events.
- Consumers validate schema version and tenant ownership.
- Events are immutable facts; commands are separate requests to perform an action.
- Event names express facts that have already happened, not future intentions.
- Delivery is assumed at-least-once; consumers must be idempotent.

### 9.4 Orchestration and Sagas

A workflow/process manager may coordinate multi-domain operations such as a refund or cancellation. It must not own the underlying domain state.

Each orchestration must define:

- Initiating command and authorization.
- Participating domains and contracts.
- Forward transitions.
- Timeout and retry policy.
- Compensating actions.
- Unknown/out-of-sync outcomes.
- Human intervention and audit requirements.

Do not create a generic workflow engine until at least one approved process requires it and its scope is justified.

---

## 10. Security, tenant isolation and audit

Mandatory cross-cutting constraints:

- Every Business-owned record and query must enforce tenant isolation.
- Legal entity, taxpayer and accounting entity scopes must not be inferred from a user-supplied identifier.
- Secrets and certificates use approved secret-management/encryption controls; never log them.
- Payment webhook authenticity and provider-side status must be verified before state changes.
- Fiscal submission and financial actions require explicit authorization and evidence.
- Sensitive operations use least privilege and the approved permission catalogue.
- Audit entries identify actor, Business, action, timestamp, source and correlation.
- Financial/fiscal history is not silently edited or deleted.
- Cross-tenant negative tests cover every new relation, endpoint, background job and event consumer.
- External callbacks are treated as untrusted until signature and provider-side verification pass.

The exact legal-entity authorization model, credential architecture, retention schedule and accounting audit policy require specialized specifications.

---

## 11. Observability and reconciliation

Every material cross-domain process should be traceable by:

- Business ID.
- Source aggregate ID.
- Correlation ID.
- Causation/event ID.
- Provider transaction ID where applicable.
- Fiscal authority reference where applicable.
- Actor/system identity.
- State transition and timestamp.
- Reconciliation status.

Required operational exception categories:

- Payment approved but no expected downstream record.
- Payment provider event received but not processed.
- Provider settlement differs from internal Payment totals.
- Cash session/movement does not reconcile.
- AR allocation exceeds eligible amount or does not reconcile to debt.
- Confirmed Order has no corresponding Sale.
- Confirmed Sale has no required inventory reservation.
- Sale/Payment/Return references are inconsistent.
- Fiscal submission has unknown authority outcome.
- Journal posting missing, duplicated or unbalanced (future Accounting).

An exception must remain visible until resolved; a green dashboard must not conceal missing or incomplete data.

---

## 12. Required specialized specifications and implementation gates

| Sequence | Deliverable | Required before |
|---|---|---|
| 1 | Commerce/Orders/Sales lifecycle SPEC reconciliation | Changing Sale trigger or Order confirmation |
| 2 | Payment canonical contract and `Pago`/`Payment` coexistence audit | Consolidating or extending Payment models |
| 3 | Cash/Finance method-specific effect matrix | Changing Payment→Cash behavior |
| 4 | Accounts Receivable lifecycle and balance invariants | Implementing AR services, allocations or balances |
| 5 | ERP Core integration architecture decision | Introducing Outbox, Inbox, event registry or process manager |
| 6 | Fiscal/Argentina ARCA Country Pack | Any electronic invoice or fiscal submission implementation |
| 7 | Accounting FI SPEC | Any chart-of-accounts, journal, posting or ledger implementation |
| 8 | Controlling and Financial Reporting SPEC | Financial statements, cost allocation or profitability claims |
| 9 | Security, audit, retention and credential design | Sensitive fiscal/financial integrations |

### 12.1 Recommended order

**Near-term MVP closure:**

1. Reconcile OR-B4-056 across the Commerce SPEC, contracts, reporting, Payment linkage, courier-fee treatment and E2E tests.
2. Reconcile `Pago` and `Payment` without destructive migration.
3. Complete AR lifecycle, allocation and balance invariants.
4. Approve method-specific Payment ↔ Cash effects.
5. Build a truthful end-to-end test for the implemented Order → Sale → Payment → AR/Cash effects, with each method tested separately.

**Later ERP evolution:**

6. Harden Finance/Treasury with bank/provider settlement and reconciliation.
7. Approve and implement ERP Core Outbox/Inbox only where justified.
8. Define Accounting FI and event-to-journal posting policy.
9. Define fiscal readiness and ARCA integration after MVP.
10. Add Controlling and financial statements on reconciled Accounting data.

This sequence is a recommendation, not an approved delivery schedule.

---

## 13. Open Owner decisions

The following must remain open until the Owner resolves them. Proposed directions are recommendations only.

| ID | Decision required | Recommendation for review | Why it matters |
|---|---|---|---|
| ERP-OD-001 | Actor authorized to commercially confirm an Order | Business-authorized actor under `ORDER_CONFIRM`; exact role/matrix must follow Authorization SPEC | Order confirmation and stock reservation trigger |
| ERP-OD-002 | Exact Order/Sale state transitions and cancellation windows | Define one transition table per domain | Prevent inconsistent lifecycle and duplicate effects |
| ERP-OD-003 | AR debt creation and credit policy | Create debt only from an explicitly approved credit/terms decision | Avoid treating every partial payment as debt |
| ERP-OD-004 | AR due dates, aging and collection status | Business-configurable policy with auditable defaults | Defines operational receivables |
| ERP-OD-005 | Payment model canonicalization | Keep both during audit; select canonical contract before migration | Avoid loss of provider/payment history |
| ERP-OD-006 | Cash effect timing by payment method | Cash on physical receipt; bank/provider only on defined evidence/settlement stage | Prevent false cash balances |
| ERP-OD-007 | Cash without open register | Explicitly reject, record exception or define controlled alternative | Avoid payment accepted without custody record |
| ERP-OD-008 | Business ↔ Legal Entity relationship | Support future one-to-many conceptually; choose initial MVP restriction separately | Fiscal and accounting identity |
| ERP-OD-009 | Accounting Entity scope | One per legal entity is a candidate, subject to professional review | Accounting periods and policies |
| ERP-OD-010 | Functional currency and FX policy | Per Accounting Entity with governed source/rate purpose | Multi-currency consistency |
| ERP-OD-011 | Accounting framework | IFRS/NIIF plus jurisdiction-specific statutory rules is proposed, not selected | Journal and statement policy |
| ERP-OD-012 | Fiscal MVP timing and initial taxpayer segment | Preserve after-MVP gate; select with accountant | Avoid unauthorized fiscal scope |
| ERP-OD-013 | Initial fiscal documents and ARCA services | Inventory official services and taxpayer applicability first | Technical/legal feasibility |
| ERP-OD-014 | Transactional Outbox and broker choice | Start in-process; adopt Outbox if evidence justifies it | Reliability without premature infrastructure |
| ERP-OD-015 | Multi-register and multi-location cash policy | Define per Business/Location and role | Current schema has one Caja per empresa |
| ERP-OD-016 | Returns/refunds effects on Sale, Payment, Cash and AR | Approve an effect matrix with method-specific compensation | Prevent double refunds and inconsistent balances |

No OPEN item is resolved by this blueprint.

---

## 14. Cross-domain acceptance criteria

The future solution must demonstrate, at minimum:

### Commerce / Orders / Sales
- Confirming an Order creates exactly one Sale under the approved actor and preconditions.
- Delivery is independent of Sale creation and Payment approval.
- Confirmed Sale facts cannot be silently mutated.
- Cancellation and correction preserve source history and domain-specific compensating records.

### Payments
- Provider callback signature and provider-side transaction are verified.
- Duplicate and concurrent callbacks cannot duplicate Payment approval or downstream effects.
- Partial payments are supported; overpayment is rejected by default.
- Refunds and reversals preserve original Payment lineage.
- Payment lifecycle is independent of Sale lifecycle.

### Cash / Finance
- Physical cash, bank receipts and provider clearing are separate.
- Cash effects follow approved method/evidence rules.
- Cash sessions reconcile expected and counted amounts.
- Refunds and reversals create traceable compensating effects where applicable.
- A payment cannot be represented as settled merely because it is approved.

### Accounts Receivable
- Debt and payment allocation are separate records.
- Partial/multiple allocations preserve conservation and non-negative balances.
- Concurrent allocations cannot over-apply an obligation.
- Reversals preserve original allocation history.
- Customer balance reconciles to obligations, allocations and approved adjustments.

### Fiscal (future)
- Fiscal authorization requires official authority evidence.
- Unknown submission outcomes are reconciled before retry.
- Credit/debit notes preserve original document lineage.
- Taxpayer credentials are isolated and never exposed.

### Accounting (future)
- Every posted entry balances in accounting currency.
- Posted entries are immutable; reversal preserves lineage.
- Duplicate source events cannot duplicate journal posting.
- Financial statements reconcile to the General Ledger.
- Historical reports are reproducible under their original policies and rates.

### ERP Core
- Event consumers are idempotent.
- Tenant context is validated at every boundary.
- Correlation/causation links trace a process end-to-end.
- Failed integrations are observable and reconcilable.
- No event publication is claimed reliable without transactional evidence.

---

## 15. Risks and controls

| Risk | Impact | Required control |
|---|---|---|
| Current Sale trigger differs from Owner ruling | Incorrect commercial lifecycle and downstream reporting | Commerce/Orders reconciliation and migration plan |
| Duplicate Payment models | Double processing, inconsistent history | Consumer inventory and canonical contract |
| Payment treated as Cash | False liquidity and cash reconciliation | Method-specific custody/settlement model |
| AR fields treated as authoritative without lifecycle | Incorrect customer balances | Approved invariants and atomic allocation service |
| Fiscal feature built before tax readiness | Incorrect or invalid documents | After-MVP gate, accountant review and official service inventory |
| Accounting built from operational totals | Misstated financial statements | General Ledger and event-to-journal rules first |
| Premature Kafka/microservices | Operational complexity and failure modes | Modular Monolith; evidence-based Outbox adoption |
| Business conflated with Legal Entity | Wrong taxpayer or accounting attribution | Explicit identity mapping and authorization |
| Historical financial records mutated | Audit and reconciliation failure | Immutable source facts and compensating records |
| Tests validate implementation rather than approved rule | False confidence | Test traceability to Owner rulings and contract version |

---

## 16. Phase 1 deliverables and exit criteria

### 16.1 Deliverables in this document

- AS-IS → TO-BE domain map.
- Domain ownership and boundary model.
- Order-to-Cash target flow.
- Payment/Cash/AR effect matrix.
- Fiscal and Accounting future boundaries.
- ERP Core integration direction.
- Conceptual data ownership map.
- Open Owner decision register for this workstream.
- Acceptance criteria, risks and implementation gates.

### 16.2 Exit criteria

Phase 1 is **approved as the target blueprint and Phase 2 planning baseline** by the Owner on 2026-12-03 (approval recorded in [PR #372](https://github.com/fmonfasani/otrarondamas/pull/372)). This approval does not close the open decisions in §13 and does not replace specialized technical contracts.

Before an implementation slice may change production behavior:

1. Applicable Owner decisions and the latest amendments must be reconciled.
2. The Commerce, Payment, Cash and AR contracts must define the affected behavior and invariants.
3. Fiscal and Accounting remain after-MVP unless explicitly re-authorized by the Owner.
4. Any structural architecture change requires an approved Architecture decision.
5. Each implementation slice must have a Definition of Ready, acceptance tests, migration/rollback strategy where applicable, and traceability to an approved requirement.

### 16.3 Status

`PHASE 0 = SOURCE / AS-IS AUDIT COMPLETED (static repository inspection)`  
`PHASE 1 = APPROVED BLUEPRINT — OWNER APPROVAL RECORDED 2026-12-03`  
`GENERAL SPEC = unchanged`  
`MVP SCOPE = unchanged`  
`SCHEMA / API / MIGRATIONS = unchanged`  
`PHASE 2 AUTHORIZATION = GRANTED — FUNCTIONAL CONTRACT RECONCILIATION AND DETAILED SPECIFICATIONS`

---

## 17. Sources of authority and evidence

- [Canonical Decision Register](../../03-DECISIONS/00-DECISION-REGISTER.md) — OR-B2-012…015, OR-B2-024, R8-PAY-002/003, OR-B4-016, OR-B4-021, OR-B4-032/033 and OR-B4-043.
- [General Wapsell Specification](../../06-SPECIFICATIONS/CANONICAL/00-WAPSELL-SPEC-GENERAL.md) — approved normative parent; MVP boundaries.
- [Commerce Specification](../../06-SPECIFICATIONS/CANONICAL/02-COMMERCE-SPEC.md) — current conceptual Commerce reconciliation; remains DRAFT / implementation not authorized.
- [Accounting, Finance, Controlling & Valuation SPEC](../../06-SPECIFICATIONS/CANONICAL/08-ACCOUNTING-FINANCE-CONTROLLING-AND-VALUATION-SPEC.md) — future direction; DRAFT / Owner review.
- [Tax & Fiscal Compliance SPEC](../../06-SPECIFICATIONS/CANONICAL/09-TAX-AND-FISCAL-COMPLIANCE-SPEC.md) — future fiscal direction; DRAFT / Owner review.
- [Architecture Baseline](00-ARCHITECTURE-BASELINE-v0.1.md) — Modular Monolith direction and architectural open details; DRAFT / not approved.
- [Commerce Contracts](../CONTRACTS/DOMAIN/02-COMMERCE-CONTRACTS.md) — Order/Sale and cross-domain boundaries; DRAFT / not approved.
- [Payments & Cash Contracts](../CONTRACTS/DOMAIN/04-PAYMENTS-CASH-CONTRACTS.md) — Payment/Cash/AR conceptual boundaries and open details; DRAFT / not approved.
- [Phase 3 Owner Decisions](../CONTRACTS/DOMAIN/06-ERP-PHASE3-OWNER-DECISIONS-v0.1.md) — 15 explicit functional selections recorded; technical contract remains pending.
- [Payments, Cash & AR Technical Contract](../CONTRACTS/DOMAIN/06-PAYMENTS-CASH-AR-TECHNICAL-CONTRACT-v0.1.md) — technical translation of P3-01…P3-15; DRAFT / implementation not authorized.
- [ADM-004 Balance Invariants](../../06-SPECIFICATIONS/SPECIALIZED/03-ADM-004-BALANCE-INVARIANTS.md) — proposed AR invariants; Owner/Finance approval required.
- [Sales API implementation](../../../../apps/api/src/sales/sales.service.ts) — AS-IS evidence.
- [Orders API implementation](../../../../apps/api/src/orders/orders.service.ts) — AS-IS order/delivery/Sale behavior.
- [Payments API implementation](../../../../apps/api/src/payments/) — AS-IS payment model/service evidence.
- [Cash Register implementation](../../../../apps/api/src/cash-register/) — AS-IS operational cash evidence.
- [AR Prisma schema](../../../../apps/api/prisma/schema.prisma) — AS-IS data model evidence only.

---

## 18. Change history

| Version | Date | Status | Description |
|---|---|---|---|
| 0.1 | 2026-12-03 | APPROVED — OWNER AUTHORIZATION RECORDED | Initial ERP Core and financial-domain TO-BE blueprint; OR-B4-056 reconciliation; Phase 2 functional contract/specification work authorized. |
