# Decision Register — Wapsell TO-BE

**Version:** 0.1  
**Status:** APPROVED — functional and architectural direction  
**Approval:** User confirmation in project conversation, 2026-12-13  
**Scope:** Target-state business and domain architecture  
**Implementation status:** NOT IMPLEMENTED BY THIS APPROVAL

## Approval boundary

The decisions below are approved as the functional and architectural direction for the Wapsell TO-BE. This approval establishes design constraints for completing domain specifications and contracts.

It does **not** authorize production implementation, database/schema changes, migrations, API or event-contract changes, infrastructure changes, merges to protected branches, or deployments. Each such change remains subject to impact analysis, its own technical specification, compatibility review, and explicit change authorization.

All details below are target-state decisions. They must not be represented as evidence that the current AS-IS system already implements them.

## Approved decisions

| ID | Decision | Approved direction | Primary ownership / impact |
|---|---|---|---|
| ADR-001 | Identity, business context and membership | Adopt `User + Membership` as the target source for identity-to-business membership and authorization context. Preserve legacy compatibility during a controlled transition; converge role and permission checks on the membership-based model. | Identity, Membership, Business Context, Authorization |
| ADR-002 | Procurement and physical receiving boundary | Procurement owns the purchase/order lifecycle; Receiving owns physical verification and receipt; Inventory owns the resulting stock records and movements. | Procurement, Receiving, Inventory, Catalog |
| ADR-003 | Inventory movement ownership | Inventory is the sole owner of stock balances and stock movements. Other domains request validated inventory operations through defined contracts; they do not directly mutate stock. | Inventory; consumers include Procurement, Sales, Fulfillment, Returns |
| ADR-004 | Cost calculation | Use weighted average cost as the default operational costing method. Preserve per-lot acquisition cost and traceability. Alternative costing methods require a separately approved business/accounting requirement. | Inventory, Procurement, Catalog, Finance |
| ADR-005 | Stock reservation and availability | Separate physical, reserved, blocked and available quantities. Reserve stock at confirmed checkout/order acceptance according to the approved order policy; release expired/cancelled reservations idempotently. Physical stock movement remains distinct from reservation. | Inventory, Cart/Checkout, Orders, Fulfillment |
| ADR-006 | Checkout snapshot and idempotency | Create an immutable checkout/order snapshot of items, quantities, applicable prices, discounts and tax inputs at confirmation. Require idempotency keys for checkout and payment-related retries. | Cart/Checkout, Catalog, Pricing/Offers, Orders, Payments |
| ADR-007 | Payment source of truth | Adopt `Payment` as the canonical payment record and `PaymentIntent` as the payment attempt/intent lifecycle. Treat legacy `Pago` as a compatibility model during transition; provider webhooks and retries must be idempotent. | Payments, Mercado Pago, Stripe, Orders, Sales |
| ADR-008 | Orders and Fulfillment boundary | Orders owns the commercial order lifecycle. Fulfillment owns preparation, dispatch, assignment, tracking and delivery execution. Both communicate through explicit state transitions/events. | Orders, Fulfillment, Inventory, Payments |
| ADR-009 | Sale recognition | Separate order, payment and sale concepts. The operational target event for sale recognition is successful delivery or customer pickup confirmation. Fiscal/accounting recognition timing must be validated against applicable rules and must not be inferred solely from this operational event. | Sales, Orders, Fulfillment, Payments, Accounting |
| ADR-010 | Cash scope | Cash owns operational cash sessions and movements, including collection channels and reconciliation status. Distinguish physical cash on hand from digital/settlement receivables; a digital payment must not be represented as physical cash. | Cash, Payments, Finance, Accounting |
| ADR-011 | Customer accounts receivable | Establish Accounts Receivable / Customer Accounts as the owner of balances, debts, due dates, credit limits, collections and account reconciliation. Customer/CRM owns customer identity and commercial profile; Sales consumes account services. | Accounts Receivable, Customers/CRM, Sales, Payments |
| ADR-012 | Accounting boundary | Establish Accounting as a separate domain responsible for chart of accounts, journal entries, accounting periods and posting rules. Cash and operational domains emit business/financial events; they do not own the general ledger. | Accounting, Cash, Payments, Sales, Procurement, AR |
| ADR-013 | Process intelligence event contract | Establish a shared business-event envelope across domains, including tenant, entity, process, event type, prior/new state, actor, timestamp, correlation ID, process version and result. Build reliable event data first; advanced process mining, Markov analysis, prediction and ML are subsequent capabilities. | All domains, Audit, Observability, Process Intelligence |
| ADR-014 | Shared platform capabilities | Separate Audit, Notifications and Automation/Assistant Runtime responsibilities. Audit records relevant actions; Notifications distributes messages; Automation/Assistant Runtime orchestrates tasks and recommendations. Runtime must not own domain business rules or autonomously execute critical operations without explicit authorization. | Cross-domain platform capabilities |
| ADR-015 | Billing & Fiscal Documents | Electronic invoicing enters the MVP (reverses the fiscal part of OR-B4-043). A new domain, Billing & Fiscal Documents (SPEC-BIL-001), owns the fiscal issuer profile, points of sale, numbering, invoices, credit and debit notes, CAE and an earlier non-fiscal pre-invoice stage that always ends invoiced or cancelled. ARCA (WSAA/WSFEv1) is an adapter in Integrations; the invoice PDF carries the ARCA QR. Sales no longer owns fiscal documents. Accounting keeps a single chart of accounts per Business; no second ledger or flow for unreported sales. | Billing, Sales, Integrations, Customers, Catalog, Accounting, Tax, Platform Administration |

**ADR-015 approval:** Owner decision in the project conversation on 2026-12-14 (invoicing in the MVP, Billing domain, ARCA adapter in Integrations, QR on the PDF, non-fiscal pre-invoice stage, single chart of accounts). The wording of this row was written from that decision and is pending the Owner's confirmation. It supersedes, for electronic invoicing only, "fiscal after the MVP" in OR-B4-043 (`03-DECISIONS/00-DECISION-REGISTER.md`).

## Cross-cutting constraints

1. Every entity, aggregate and process has one declared owning domain. Consumers interact through contracts.
2. Tenant isolation and authorization apply to every domain operation and event.
3. Cross-domain workflows must define transaction boundaries, idempotency, retry behavior, compensation and reconciliation.
4. State changes must be attributable to an actor or system identity and correlated to the originating process.
5. Operational, accounting and fiscal meanings must remain distinct where their legal or financial semantics differ.
6. No event, SPEC, mockup or demo is proof of implementation. Evidence labels remain mandatory.

## Required follow-up before implementation

- Create/update each domain SPEC to reflect these decisions and identify unresolved details.
- Define canonical entities, ownership, APIs, events and state machines for each domain boundary.
- Specify reservation expiry, cancellation, partial fulfillment and stock reconciliation rules.
- Specify payment lifecycle, provider reconciliation, refunds, chargebacks and settlement treatment.
- Validate sale recognition and accounting/fiscal treatment with the applicable Argentine requirements.
- Define migration and compatibility plans for legacy `Usuario`, `Membership`, `Pago` and related models.
- Define event delivery guarantees, outbox/inbox strategy, schema versioning, retention and replay.
- Add acceptance criteria and contract/integration tests to the relevant SPECs.

## Decision lifecycle

These decisions are approved as target-state direction. Any change to an approved decision must be recorded as a superseding ADR with rationale, impact analysis and explicit approval. Technical implementation remains separately gated as described above.
