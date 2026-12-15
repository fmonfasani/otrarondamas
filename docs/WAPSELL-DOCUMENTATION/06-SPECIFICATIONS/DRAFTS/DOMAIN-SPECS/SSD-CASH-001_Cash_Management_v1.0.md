# SSD-CASH-001 — Cash Management
## Software System Design

| Attribute | Value |
|---|---|
| Document ID | `SSD-CASH-001` |
| Domain | Cash Management |
| Source specification | `SPEC-CASH-001_Cash_Management_v0.1.md` |
| SSD version | 1.0 |
| Status | DRAFT — engineering specification; not approved for implementation |
| Date | 2026-12-14 |
| Repository baseline | `main` at source retrieval; source blob `5cf5e831a045160ccd89e9bfa305b611cce848f8` |
| Normative direction | TO-BE Decision Register v0.1; ADR-010 and ADR-012 |
| Implementation status | NOT ASSERTED — this document is not evidence of implementation |

> **Authority boundary:** This SSD expands the source SPEC into an engineering-level design. It does not authorize code changes, database/schema changes, migrations, production API or event-contract changes, infrastructure changes, merges to protected branches, or deployments. Conceptual entities and contracts remain proposals until reconciled with the AS-IS code and separately approved.

## 1. Module overview

### 1.1 Purpose

Cash Management controls the operational custody and movement of business funds through cash registers and cash sessions. It supports opening, opening funds, cash inflows and outflows, counts, handovers, closing, discrepancy handling and reconciliation references.

### 1.2 Objectives

- Maintain an attributable operational record of cash custody.
- Distinguish physical cash on hand from digital payments and settlement receivables.
- Preserve the history of confirmed movements and corrections.
- Enforce tenant isolation, authorization and valid lifecycle transitions.
- Provide reliable facts to Payments, Sales, Accounting and Reporting through explicit contracts.
- Produce process and audit data suitable for operational traceability and Process Intelligence.

### 1.3 Scope

**In scope**
- Cash register and cash session lifecycle.
- Opening funds and operational cash movements.
- Cash counts and closing.
- Session handover.
- Discrepancy registration, review and resolution.
- References to payment, sale and settlement facts owned by other domains.
- Audit, event publication and operational reporting contracts.

**Out of scope**
- Payment authorization, capture, refund and provider transaction lifecycle (Payments).
- Sale recognition and sale adjustments (Sales).
- General ledger, journal entries and accounting periods (Accounting).
- Fiscal documents and invoicing (Billing).
- Physical stock and inventory movements (Inventory).
- External provider transport/adapters (Integrations).
- Notification delivery (Notifications).

## 2. Business context

### 2.1 Business capability

The module provides the operational cash-control capability for a Business. A business may operate one or more cash registers; the exact cardinality and concurrency policy are OPEN decisions and must not be inferred from this diagram.

### 2.2 Actors

| Actor | Responsibility | Authorization boundary |
|---|---|---|
| Owner | Business oversight and exceptional approval where authorized | Canonical role/permission policy |
| Admin | Operational administration | Canonical role/permission policy |
| Vendedor / operator | Register permitted collections and movements | Specific CASH permissions |
| Gestor de Stock | No assumed cash capability | Denied unless canonical matrix grants it |
| System process | Publish events, reconcile references, perform retries | Service identity and scoped policy |
| External payment provider | Supplies payment/settlement facts through Payments/Integrations | Provider authentication; not a human actor in Cash |

### 2.3 Business outcomes

- Cash position by register/session and currency.
- Expected versus counted physical cash.
- Traceability of every confirmed movement.
- Explicit discrepancy lifecycle.
- Reconciliation visibility without taking ownership of payment settlement or accounting records.

## 3. Domain context

### 3.1 Bounded-context responsibility

Cash Management is the sole owner of its operational cash registers, sessions, movements, counts, handovers, closings and discrepancies. It is not the owner of the payment, sale, settlement or accounting facts that may explain a cash movement.

### 3.2 Context map

| Related context | Relationship | Cash responsibility | Other domain responsibility |
|---|---|---|---|
| Identity & Access / Business & Tenancy | Upstream policy/context | Validate actor, membership, permission and business scope | Own identity, membership, business and authorization context |
| Sales | Upstream business fact / reference | Record or reconcile cash collection reference when applicable | Own sale and sale lifecycle |
| Payments | Upstream payment fact / reference | Distinguish physical cash from digital collection and settlement receivable | Own Payment, PaymentIntent, allocation, refund and settlement |
| Accounting | Downstream consumer | Publish confirmed operational cash facts | Own chart of accounts and journal entries |
| Reporting & Analytics | Downstream consumer | Expose authorized read contracts / events | Own reporting projections and presentation |
| Audit | Cross-cutting capability | Emit attributable actions and outcomes | Own shared audit records/policies |
| Notifications | Cross-cutting capability | Emit notification-worthy facts where needed | Own message delivery |
| Process Intelligence | Downstream consumer | Emit process/event envelope fields | Consume and analyze process events |
| Integrations | Adapter boundary | No direct provider protocol ownership | Own external connectivity and adapters |

### 3.3 Domain boundary rules

1. A domain may change only the aggregates it owns.
2. Cross-domain relationships use stable identifiers and versioned contracts; they do not imply direct writes to another domain's tables.
3. A digital payment must never increase physical cash-on-hand.
4. Settlement receivables and physical cash are different financial positions.
5. Accounting postings are created by Accounting from accepted business/financial events; Cash does not write the ledger.
6. The workflow coordinator, if used, does not become owner of the data it coordinates.

## 4. Scope and functional capabilities

| Capability ID | Capability | Description |
|---|---|---|
| CASH-CAP-001 | Register management | Maintain the operational identity and configuration of a cash register |
| CASH-CAP-002 | Session opening | Open a session with actor, timestamp, currency and opening amount |
| CASH-CAP-003 | Movement recording | Register permitted physical cash inflows/outflows with reason and source reference |
| CASH-CAP-004 | Cash counting | Record expected and counted amounts and calculate difference |
| CASH-CAP-005 | Session handover | Transfer operational custody between authorized memberships |
| CASH-CAP-006 | Session closing | Close a session after required count and validations |
| CASH-CAP-007 | Discrepancy management | Record, review and resolve differences |
| CASH-CAP-008 | Reconciliation references | Associate Cash facts with external/domain references without taking ownership |
| CASH-CAP-009 | Audit and events | Preserve attributable history and publish confirmed facts |
| CASH-CAP-010 | Cash reporting | Provide authorized operational summaries and read models |

## 5. Functional requirements

| ID | Requirement | Priority | Verification |
|---|---|---|---|
| CASH-FR-001 | The system shall open a cash session only for an authorized actor in the active business context. | MUST | Integration / E2E |
| CASH-FR-002 | Opening shall record register, actor, timestamp, currency and opening amount. | MUST | Integration |
| CASH-FR-003 | The system shall reject a movement if tenant, permission, session state or business validations fail. | MUST | Unit / Integration |
| CASH-FR-004 | Confirmed movements shall be immutable; corrections shall use an authorized compensating operation. | MUST | Integration |
| CASH-FR-005 | Cash movements shall identify type, amount, currency, occurrence time, actor and reason/source. | MUST | Contract / Integration |
| CASH-FR-006 | Cash count shall record expected amount, counted amount, difference, counter and timestamp. | MUST | Unit / Integration |
| CASH-FR-007 | Closing shall be rejected until required count and closing validations are satisfied. | MUST | E2E |
| CASH-FR-008 | The system shall preserve handover acceptance and both memberships involved. | SHOULD | Integration |
| CASH-FR-009 | Discrepancies shall have an explicit review and resolution lifecycle. | MUST | Unit / E2E |
| CASH-FR-010 | Repeated commands with the same idempotency key shall not duplicate effects. | MUST | Contract / Integration |
| CASH-FR-011 | Events shall be published only for committed state changes. | MUST | Integration |
| CASH-FR-012 | Every operation shall enforce business/tenant scope server-side. | MUST | Security / Integration |
| CASH-FR-013 | Digital payments shall not be classified as physical cash movements. | MUST | Unit / Integration |
| CASH-FR-014 | Cash shall expose operational facts to Accounting and Reporting through explicit contracts. | MUST | Contract |
| CASH-FR-015 | The system shall preserve sufficient history to reconstruct actor, action, object, time, reason and result. | MUST | Audit test |

## 6. Use cases

### UC-CASH-001 — Open a cash session

- **Primary actor:** authorized operator.
- **Preconditions:** authenticated actor; active business context; permission `CASH_OPEN`; register exists and is eligible.
- **Trigger:** operator requests opening.
- **Main flow:** validate context → validate register and opening policy → create session → record opening amount and actor → persist audit fact → publish `CASH_SESSION_OPENED`.
- **Postcondition:** session is OPEN and attributable.
- **Exceptions:** unauthorized actor; wrong tenant; register unavailable; conflicting open session; persistence failure.
- **OPEN policy:** whether one or multiple concurrent sessions per register are allowed.

### UC-CASH-002 — Record a cash movement

- **Primary actor:** authorized operator or authorized domain process.
- **Preconditions:** session OPEN; permission for movement type; amount/currency/reason valid.
- **Main flow:** submit command → validate tenant/actor/permission/session → validate movement classification → persist movement and audit → publish committed event.
- **Exceptions:** invalid amount; unsupported currency; session not open; duplicate command; concurrency conflict.
- **Invariant:** a digital payment is not a physical cash movement.

### UC-CASH-003 — Count and close a session

- **Primary actor:** authorized operator.
- **Preconditions:** session OPEN; permission `CASH_CLOSE`.
- **Main flow:** initiate count → calculate expected amount from opening funds and eligible movements → record counted amount → calculate difference → apply discrepancy policy → close only when required conditions pass → publish count/closing facts.
- **Exceptions:** unresolved discrepancy; concurrent movement; count mismatch; dependency unavailable.
- **OPEN policy:** thresholds, mandatory approval, reopening and post-close correction rules.

### UC-CASH-004 — Handover a session

- **Primary actors:** outgoing and incoming operators.
- **Preconditions:** session OPEN; both memberships valid; policy permits handover.
- **Main flow:** initiate handover → validate participants → record outgoing/incoming memberships → obtain acceptance → persist handover → audit and publish.
- **OPEN policy:** whether handover requires a count and whether custody changes atomically with acceptance.

### UC-CASH-005 — Review a discrepancy

- **Primary actor:** actor authorized by the approved permission matrix.
- **Preconditions:** discrepancy exists in a reviewable state.
- **Main flow:** retrieve discrepancy → validate scope and authority → record review decision and reason → resolve or keep pending → audit and publish.
- **OPEN:** permission `CASH_DISCREPANCY_APPROVE` is proposed only; it is not part of the approved canonical permission catalogue. Owner decision required before use.

## 7. Business rules and invariants

| ID | Rule | Status |
|---|---|---|
| CASH-BR-001 | Cash owns operational cash sessions and movements, not Payment or journal entries. | Approved direction — ADR-010/012 |
| CASH-BR-002 | Digital payment is not physical cash-on-hand. | Approved direction — ADR-010 |
| CASH-BR-003 | Every operation validates tenant, actor, permission and aggregate state server-side. | Cross-domain invariant |
| CASH-BR-004 | Confirmed operations preserve actor, timestamp, reason and correlation context. | Required |
| CASH-BR-005 | Retried commands/consumers must not duplicate effects. | Required |
| CASH-BR-006 | Confirmed history is not overwritten; corrections use compensating facts where applicable. | Required |
| CASH-BR-007 | Cross-domain writes are prohibited; communicate through commands/contracts/events. | Approved architecture constraint |
| CASH-BR-008 | Cash must not create accounting journal entries. | Approved direction — ADR-012 |
| CASH-BR-009 | A closing cannot complete while required validations remain unresolved. | Proposed; exact policy OPEN |
| CASH-BR-010 | Expected cash is derived only from movements classified as physical cash and belonging to the session/currency. | Proposed; formula and exclusions OPEN |

### 7.1 Cash calculation semantics

The following is a conceptual calculation, not a final accounting policy:

`ExpectedCash = OpeningAmount + EligibleCashInflows - EligibleCashOutflows`

The final specification must define:
- eligible movement types;
- treatment of reversals and compensations;
- currency and rounding rules;
- treatment of cash collected against a sale/payment;
- treatment of withdrawals, deposits and transfers;
- treatment of cancelled or failed operations;
- whether the expected amount is snapshotted at count start or calculated under a concurrency lock.

No financial or legal policy is inferred from this formula.

## 8. Process design

### 8.1 Main functional flow

The main flow covers opening, recording movements, counting, discrepancy handling and closing. Handover and external reconciliation are alternate processes.

```mermaid
flowchart TD
    A((Start)) --> B[Select cash register]
    B --> C[Validate business, actor and CASH_OPEN]
    C --> D{Register eligible?}
    D -- No --> X[Reject and audit]
    D -- Yes --> E[Create cash session]
    E --> F[Record opening amount]
    F --> G[Session OPEN]
    G --> H{Operation requested}
    H -- Cash movement --> I[Validate movement and permission]
    I --> J[Persist movement and audit]
    J --> G
    H -- Handover --> K[Validate outgoing and incoming memberships]
    K --> L[Record acceptance and handover]
    L --> G
    H -- Count / close --> M[Start count]
    M --> N[Calculate expected amount]
    N --> O[Record counted amount and difference]
    O --> P{Difference requires review?}
    P -- Yes --> Q[Review / resolve discrepancy]
    Q --> R{Closing conditions satisfied?}
    P -- No --> R
    R -- No --> G
    R -- Yes --> S[Close session]
    S --> T[Publish confirmed facts]
    T --> U((End))
    X --> U
```

### 8.2 BPMN 2.0 process model

The following lane-oriented Mermaid model is the human-readable process view. The formal BPMN 2.0 XML source is available at [CASH-PROC-001_Session_Lifecycle.bpmn](diagrams/CASH-PROC-001_Session_Lifecycle.bpmn). Mermaid is the visual companion, not the BPMN interchange format.

```mermaid
flowchart TB
  subgraph OP["Pool: Business — Lane: Operator"]
    A((Start)) --> B[Request session opening]
    B --> C[Register cash movement]
    C --> D[Request count and closing]
  end
  subgraph APP["Pool: Wapsell — Lane: Application"]
    E[Authenticate and resolve business context]
    F{Permission and session valid?}
    G[Create session]
    H[Validate and record movement]
    I[Calculate expected cash]
    J[Record count and difference]
    K{Closing policy satisfied?}
    L[Close session]
    X[Reject and record audit outcome]
  end
  subgraph CASH["Pool: Cash Management — Lane: Domain"]
    M[(Cash aggregates)]
    N[[Publish committed domain events]]
  end
  B --> E --> F
  F -- Yes --> G --> M
  F -- No --> X
  C --> H --> M
  D --> I --> J --> K
  K -- Yes --> L --> M --> N
  K -- No --> X
```

**BPMN semantics to preserve in the formal model:** start/end events, user tasks, service tasks, exclusive gateways, message/event flows between pools, error paths and compensation where defined. Exact BPMN engine execution semantics are not selected by this SSD.

## 9. Domain model

### 9.1 Aggregate candidates

| Aggregate | Root | Responsibility | Status |
|---|---|---|---|
| Register | CashRegister | Identity/configuration of a physical or logical cash register | Candidate |
| Session | CashSession | Opening, active custody, movements, count and closing lifecycle | Candidate |
| Movement | CashMovement | Immutable cash inflow/outflow fact | Candidate; may be child entity of Session |
| Count | CashCount | Count snapshot and difference calculation | Candidate; ownership/aggregate boundary OPEN |
| Handover | CashHandover | Custody transfer and acceptance | Candidate |
| Discrepancy | CashDiscrepancy | Review and resolution of cash difference | Conceptual in source SPEC; detailed model OPEN |
| Account | CashAccount | Operational cash/settlement classification | Conceptual in source SPEC; scope and relationship OPEN |
| Closing | CashClosing | Closing result/snapshot | Conceptual in source SPEC; may be represented by session closure |

### 9.2 Domain invariants

- One aggregate has one owning domain.
- A session movement must belong to the same business scope as its session.
- A movement's currency must match the session currency unless an explicitly approved multi-currency policy exists.
- A confirmed movement cannot be silently edited or deleted.
- A count must refer to a session and capture the calculation basis/time.
- A handover must identify the outgoing and incoming memberships and acceptance status.
- Cross-domain identifiers are references, not ownership transfers.

## 10. Data design

### 10.1 Logical ERD

All names and attributes below are conceptual candidates. They are not a Prisma schema or DDL specification.

```mermaid
erDiagram
    CASH_REGISTER ||--o{ CASH_SESSION : opens
    CASH_SESSION ||--o{ CASH_MOVEMENT : records
    CASH_SESSION ||--o{ CASH_COUNT : counts
    CASH_SESSION ||--o{ CASH_HANDOVER : transfers
    CASH_SESSION ||--o| CASH_CLOSING : closes_as
    CASH_CLOSING ||--o{ CASH_DISCREPANCY : identifies
    CASH_ACCOUNT ||--o{ CASH_MOVEMENT : classifies

    CASH_REGISTER {
      UUID id PK
      UUID business_id
      VARCHAR name
      CHAR currency
      VARCHAR status
    }
    CASH_SESSION {
      UUID id PK
      UUID business_id
      UUID register_id FK
      UUID opened_by_membership_id
      UUID closed_by_membership_id
      DECIMAL opening_amount
      DECIMAL closing_amount
      VARCHAR currency
      VARCHAR status
      TIMESTAMP opened_at
      TIMESTAMP closed_at
      INTEGER version
    }
    CASH_MOVEMENT {
      UUID id PK
      UUID business_id
      UUID session_id FK
      UUID cash_account_id FK
      VARCHAR movement_type
      DECIMAL amount
      CHAR currency
      VARCHAR source_domain
      VARCHAR source_reference
      VARCHAR reason
      UUID actor_membership_id
      TIMESTAMP occurred_at
      VARCHAR status
    }
    CASH_COUNT {
      UUID id PK
      UUID business_id
      UUID session_id FK
      UUID counted_by_membership_id
      DECIMAL expected_amount
      DECIMAL counted_amount
      DECIMAL difference
      CHAR currency
      TIMESTAMP counted_at
      VARCHAR status
    }
    CASH_HANDOVER {
      UUID id PK
      UUID business_id
      UUID session_id FK
      UUID from_membership_id
      UUID to_membership_id
      TIMESTAMP requested_at
      TIMESTAMP accepted_at
      VARCHAR status
    }
    CASH_CLOSING {
      UUID id PK
      UUID business_id
      UUID session_id FK
      UUID closed_by_membership_id
      DECIMAL expected_amount
      DECIMAL counted_amount
      DECIMAL difference
      CHAR currency
      TIMESTAMP closed_at
      VARCHAR status
    }
    CASH_DISCREPANCY {
      UUID id PK
      UUID business_id
      UUID closing_id FK
      DECIMAL amount
      VARCHAR reason
      UUID reviewed_by_membership_id
      TIMESTAMP reviewed_at
      VARCHAR status
    }
    CASH_ACCOUNT {
      UUID id PK
      UUID business_id
      VARCHAR account_type
      VARCHAR name
      CHAR currency
      VARCHAR status
    }
```

### 10.2 Data dictionary

| Entity.field | Logical type | Required | Constraint / meaning |
|---|---|---:|---|
| CashRegister.id | UUID | Yes | Stable identifier; PK candidate |
| CashRegister.business_id | UUID | Yes | Tenant/business scope; FK semantics require tenancy design validation |
| CashRegister.name | VARCHAR(120) | Yes | Display name; uniqueness scope OPEN |
| CashRegister.currency | CHAR(3) | Yes | ISO 4217 candidate; supported-currency policy OPEN |
| CashRegister.status | ENUM/VARCHAR | Yes | Register availability state; values OPEN |
| CashSession.id | UUID | Yes | PK candidate |
| CashSession.business_id | UUID | Yes | Tenant scope |
| CashSession.register_id | UUID | Yes | Reference to CashRegister |
| CashSession.opened_by_membership_id | UUID | Yes | Actor membership reference |
| CashSession.closed_by_membership_id | UUID | No | Actor membership reference |
| CashSession.opening_amount | DECIMAL(19,4) | Yes | Non-negative policy and precision require confirmation |
| CashSession.closing_amount | DECIMAL(19,4) | No | Closing snapshot; semantics OPEN |
| CashSession.currency | CHAR(3) | Yes | Session currency |
| CashSession.status | ENUM/VARCHAR | Yes | Session lifecycle state |
| CashSession.opened_at / closed_at | TIMESTAMP | Yes / No | Store normalized timestamp; timezone policy UTC candidate |
| CashSession.version | INTEGER | Yes | Optimistic concurrency candidate |
| CashMovement.id | UUID | Yes | PK candidate |
| CashMovement.business_id | UUID | Yes | Tenant scope |
| CashMovement.session_id | UUID | Yes | Owning session |
| CashMovement.cash_account_id | UUID | No | Classification reference; account model OPEN |
| CashMovement.movement_type | ENUM/VARCHAR | Yes | Controlled type catalogue OPEN |
| CashMovement.amount | DECIMAL(19,4) | Yes | Positive magnitude candidate; direction represented by type |
| CashMovement.currency | CHAR(3) | Yes | Must match session unless policy says otherwise |
| CashMovement.source_domain / source_reference | VARCHAR | No | Cross-domain reference; not a foreign key by default |
| CashMovement.reason | TEXT/VARCHAR | Conditional | Mandatory for manual adjustment/exception according to policy |
| CashMovement.actor_membership_id | UUID | Conditional | Human actor or service identity |
| CashMovement.occurred_at | TIMESTAMP | Yes | Business occurrence timestamp |
| CashMovement.status | ENUM/VARCHAR | Yes | Draft/confirmed/reversed semantics OPEN |
| CashCount.id | UUID | Yes | PK candidate |
| CashCount.session_id | UUID | Yes | Session being counted |
| CashCount.counted_by_membership_id | UUID | Yes | Counter identity |
| CashCount.expected_amount / counted_amount / difference | DECIMAL(19,4) | Yes | Same currency and defined rounding |
| CashCount.counted_at | TIMESTAMP | Yes | Count timestamp |
| CashCount.status | ENUM/VARCHAR | Yes | Count lifecycle OPEN |
| CashHandover.id | UUID | Yes | PK candidate |
| CashHandover.session_id | UUID | Yes | Session being handed over |
| CashHandover.from_membership_id / to_membership_id | UUID | Yes | Membership references |
| CashHandover.requested_at / accepted_at | TIMESTAMP | Yes / No | Acceptance timestamp required to complete |
| CashHandover.status | ENUM/VARCHAR | Yes | Handover lifecycle OPEN |
| CashClosing.id | UUID | Yes | PK candidate; may be replaced by session closure snapshot |
| CashClosing.session_id | UUID | Yes | Unique relationship candidate; confirm reopen policy |
| CashClosing.expected_amount / counted_amount / difference | DECIMAL(19,4) | Yes | Closing snapshot |
| CashClosing.closed_at | TIMESTAMP | Yes | Closing time |
| CashDiscrepancy.id | UUID | Yes | PK candidate |
| CashDiscrepancy.closing_id | UUID | Yes | Closing/count that generated discrepancy |
| CashDiscrepancy.amount / reason / status | DECIMAL / TEXT / ENUM | Yes | Difference and resolution workflow |
| CashAccount.id | UUID | Yes | PK candidate |
| CashAccount.business_id | UUID | Yes | Tenant scope |
| CashAccount.account_type / name / currency / status | ENUM / VARCHAR | Yes | Meaning and permitted values OPEN |

### 10.3 Integrity, indexing and retention requirements

- Tenant-safe uniqueness and references must include the business scope where the physical model requires it.
- Never trust a client-supplied business identifier without resolving it against the authenticated membership context.
- Define indexes from documented query patterns: business + register, business + session status, session + occurred_at, source reference, and count/closing lookup.
- Money uses decimal types, never binary floating point.
- Specify unique idempotency-key scope and retention before implementation.
- Define append-only/audit treatment for confirmed movements and compensations.
- Define retention, archival and legal hold after policy review.
- Physical FK constraints, indexes and migrations require separate schema design and authorization.

## 11. State management

### 11.1 Separate state machines

Register availability and session lifecycle are different concepts and must not be collapsed into one status field.

**AS-IS evidence in source SPEC:** `EstadoCaja` values `CERRADA`, `ABIERTA`, `EN_ARQUEO` are marked VERIFIED BY CODE. The target lifecycle below is conceptual and requires exact mapping to the existing model.

### 11.2 Cash session state machine

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN : open session / CASH_OPEN
    OPEN --> COUNT_PENDING : start count / CASH_CLOSE
    COUNT_PENDING --> CLOSED : validations pass and close
    COUNT_PENDING --> OPEN : count cancelled or closing rejected
    OPEN --> CLOSED : controlled cancellation only, policy OPEN
    note right of OPEN
      Movement allowed only while session is open.
      Handover does not necessarily change session state.
    end note
```

### 11.3 Discrepancy state machine

```mermaid
stateDiagram-v2
    [*] --> D_OPEN
    D_OPEN --> REVIEWED : authorized review
    REVIEWED --> RESOLVED : resolution accepted
    REVIEWED --> D_OPEN : more information required
    RESOLVED --> [*]
```

### 11.4 State transition contract

| Aggregate | From | To | Guard | Permission / actor | Side effect |
|---|---|---|---|---|---|
| Session | CLOSED | OPEN | Register eligible; no conflicting session per policy | CASH_OPEN | Persist opening and emit session-opened |
| Session | OPEN | COUNT_PENDING | No conflicting operation; count allowed | CASH_CLOSE | Freeze or snapshot count basis — exact strategy OPEN |
| Session | COUNT_PENDING | CLOSED | Count recorded; closing validations pass | CASH_CLOSE | Persist closing and emit session-closed |
| Session | COUNT_PENDING | OPEN | Count cancelled/rejected under policy | CASH_CLOSE | Preserve failed/cancelled count history |
| Discrepancy | D_OPEN | REVIEWED | Actor authorized; reason supplied | Permission decision OPEN | Record reviewer and decision |
| Discrepancy | REVIEWED | RESOLVED | Resolution evidence accepted | Permission decision OPEN | Record resolution and emit event |

No transition may be performed by arbitrary status update from the UI.

## 12. Logical containers and system architecture

### 12.1 Logical containers

These are logical responsibilities, not a deployment mandate or a claim that each is a separately deployed service.

| Container | Responsibility | Owns data? |
|---|---|---|
| Cash UI / Client | Render permitted cash use cases and collect commands | No |
| Cash Application API | Resolve identity/business context, authorize, validate request and coordinate use case | No independent domain ownership |
| Cash Domain | Enforce rules, invariants, aggregates and state transitions | Yes — Cash aggregates |
| Cash Persistence Adapter | Store and retrieve Cash-owned records | Persists domain-owned data |
| Audit Interface | Submit attributable audit facts | Audit owns audit records |
| Outbox / Event Publisher | Reliably publish committed domain events | Owns delivery metadata only, if implemented |
| Read Projection | Provide query-optimized operational views | Ownership/placement OPEN; must not become source of truth |
| Cross-domain Contract Adapters | Consume/issue versioned contracts with Payments, Sales, Accounting and Reporting | No ownership of external domain data |

### 12.2 C4 Context

```mermaid
C4Context
    title Cash Management — System Context (TO-BE)
    Person(operator, "Business operator", "Authenticated and authorized membership")
    System_Boundary(wapsell, "Wapsell SaaS") {
      System(cash, "Cash Management", "Owns registers, sessions, movements, counts, handovers and closings")
      System(iam, "Identity & Access / Tenancy", "Identity, membership, business context and permissions")
      System(pay, "Payments", "Payment, PaymentIntent, refunds and settlements")
      System(sales, "Sales", "Sale and sale adjustments")
      System(acc, "Accounting", "Chart of accounts and journal entries")
      System(rpt, "Reporting", "Read models and analytics")
      System(audit, "Audit / Platform capabilities", "Audit, observability and shared event envelope")
    }
    Rel(operator, cash, "Uses authorized cash operations")
    Rel(cash, iam, "Validates actor, permission and business context")
    Rel(cash, pay, "References payment / settlement facts through contracts")
    Rel(cash, sales, "References sale collection facts through contracts")
    Rel(cash, acc, "Publishes operational facts for accounting consumption")
    Rel(cash, rpt, "Publishes/query-exposes cash facts")
    Rel(cash, audit, "Emits audit and process facts")
```

### 12.3 C4 Container view

```mermaid
C4Container
    title Cash Management — Logical Containers
    Person(operator, "Operator", "Authorized user")
    System_Boundary(sys, "Wapsell") {
      Container(client, "Cash Client", "Web / Mobile", "Cash operations UI")
      Container(api, "Cash Application API", "Application boundary", "Commands, queries and authorization orchestration")
      Container(domain, "Cash Domain", "Domain component", "Aggregates, rules and state transitions")
      ContainerDb(store, "Cash Data Store", "Logical persistence", "Cash-owned records")
      Container(outbox, "Outbox / Event Publisher", "Logical messaging adapter", "Reliable publication of committed facts")
      Container(audit, "Audit Interface", "Platform contract", "Attributable audit facts")
    }
    System_Ext(iam, "IAM / Tenancy", "Actor and business context")
    System_Ext(pay, "Payments", "Payment and settlement references")
    System_Ext(sales, "Sales", "Sale references")
    System_Ext(acc, "Accounting", "Consumes financial facts")
    Rel(operator, client, "Uses")
    Rel(client, api, "HTTPS / application contract")
    Rel(api, iam, "Resolve and authorize context")
    Rel(api, domain, "Commands / queries")
    Rel(domain, store, "Read/write Cash-owned aggregates")
    Rel(domain, outbox, "Append event in same transaction where supported")
    Rel(domain, audit, "Record action outcome")
    Rel(domain, pay, "Consume/query versioned contract")
    Rel(domain, sales, "Consume/query versioned contract")
    Rel(outbox, acc, "Publish committed cash facts")
```

### 12.4 C4 Component view

```mermaid
C4Component
    title Cash Application — Logical Components
    Container_Boundary(cash, "Cash Application") {
      Component(command, "Command Handlers", "Application", "Open, movement, count, handover, close")
      Component(query, "Query Handlers", "Application", "Register/session/movement/count queries")
      Component(auth, "Authorization Policy", "Security adapter", "Permission and resource-scope enforcement")
      Component(services, "Cash Domain Services", "Domain", "Cash calculation and lifecycle rules")
      Component(aggregates, "Cash Aggregates", "Domain model", "Register, session, movement and count invariants")
      Component(repo, "Cash Repository", "Port", "Cash-owned persistence abstraction")
      Component(eventport, "Event Publisher Port", "Port", "Committed domain event publication")
      Component(auditport, "Audit Port", "Port", "Attributable audit recording")
    }
    Rel(command, auth, "Authorize")
    Rel(command, services, "Execute use case")
    Rel(query, auth, "Authorize read")
    Rel(services, aggregates, "Enforce invariants")
    Rel(services, repo, "Load/save")
    Rel(services, eventport, "Append event")
    Rel(services, auditport, "Record outcome")
```

### 12.5 Deployment view

The deployment topology is intentionally technology-neutral because this SSD does not authorize infrastructure decisions. The diagram identifies logical runtime placement only.

```mermaid
flowchart TB
  U[Operator device / browser] --> EDGE[Existing application entry point]
  EDGE --> APP[Wapsell application runtime]
  APP --> CASH[Cash application and domain components]
  CASH --> DB[(Approved application database)]
  CASH --> OUTBOX[(Outbox storage, if selected)]
  OUTBOX --> BUS[Approved event transport, if selected]
  CASH --> IAM[Identity / tenancy contract]
  CASH --> PAY[Payments contract]
  CASH --> SALES[Sales contract]
  BUS --> ACC[Accounting consumer]
  BUS --> RPT[Reporting consumer]
  CASH --> OBS[Existing audit and observability platform]
```

**Not specified:** cloud provider, physical network, database topology, broker, service decomposition, replicas, regions, container orchestration or deployment pipeline. Those require the global architecture and infrastructure specifications.

## 13. API design

### 13.1 Contract principles

- API style and route conventions must follow the global API standard.
- Commands and queries must be distinguished.
- Every operation resolves business scope from authenticated context; a body/path identifier is not authority.
- Mutating commands require idempotency where retries can occur.
- Errors are typed and stable; internal exception details are not exposed.
- Versioning and backward compatibility are mandatory.

### 13.2 Candidate operations — not approved routes

| Operation ID | Intent | Candidate method/path | Permission |
|---|---|---|---|
| CASH-API-001 | Read cash status | Existing AS-IS `GET /caja/estado`; target route TBD | CASH_VIEW |
| CASH-API-002 | Read movements | Existing AS-IS `GET /caja/movimientos`; target route TBD | CASH_VIEW |
| CASH-API-003 | Open session | Existing AS-IS `POST /caja/apertura`; target route TBD | CASH_OPEN |
| CASH-API-004 | Record movement | Existing AS-IS `POST /caja/movimientos`; target route TBD | CASH_EXPENSE / CASH_WITHDRAW by movement type |
| CASH-API-005 | Record count | Existing AS-IS `POST /caja/arqueo`; target route TBD | CASH_CLOSE |
| CASH-API-006 | Close session | Existing AS-IS `POST /caja/cierre`; target route TBD | CASH_CLOSE |
| CASH-API-007 | Adjust cash | Target contract TBD | CASH_ADJUST |
| CASH-API-008 | Approve discrepancy | Target contract TBD | DECISION REQUIRED |

The routes above are AS-IS references documented by the authorization specification, not a declaration of final target API contracts. Request/response schemas, status codes and OpenAPI definitions remain OPEN.

### 13.3 Error categories

At minimum define stable error categories for: unauthorized, forbidden, tenant/resource not found, invalid state transition, validation failure, duplicate idempotency key with mismatched payload, concurrency conflict, dependency unavailable, and internal persistence failure.

## 14. Event design

### 14.1 Candidate domain events

| Event | Trigger | Consumers (candidate) |
|---|---|---|
| `CASH_SESSION_OPENED` | Session opening committed | Reporting, Accounting, Process Intelligence |
| `CASH_MOVEMENT_RECORDED` | Movement committed | Accounting, Reporting, Process Intelligence |
| `CASH_COUNT_RECORDED` | Count committed | Reporting, Audit, Process Intelligence |
| `CASH_SESSION_CLOSED` | Closing committed | Accounting, Reporting, Process Intelligence |
| `CASH_DISCREPANCY_RECORDED` | Discrepancy committed | Audit, Reporting, Process Intelligence |
| `CASH_HANDOVER_ACCEPTED` | Handover accepted | Audit, Reporting, Process Intelligence |

Names are candidates and require contract registry approval before use.

### 14.2 Shared event envelope

Align with ADR-013. The event envelope must include, as applicable:

- eventId, eventType, eventVersion;
- tenant/business ID;
- entity type and entity ID;
- process ID and process version;
- previous state and new state;
- actor/system identity;
- occurredAt and recordedAt;
- correlationId and causationId;
- result and reason/error classification.

### 14.3 Delivery guarantees

- Publish only after the owning transaction commits.
- Prefer transactional outbox/inbox or an equivalent proven mechanism.
- Consumers deduplicate by stable event identity.
- Define retry, dead-letter, replay and poison-message policies.
- Do not assume exactly-once delivery; design idempotent consumers.
- Define schema evolution and compatibility policy in the global event standard.

## 15. Security and access control

### 15.1 Canonical permissions

The authorization specification documents the following canonical permissions relevant to Cash:

- `CASH_VIEW`
- `CASH_OPEN`
- `CASH_EXPENSE` — manual income/expense movements
- `CASH_CLOSE` — count and closing
- `CASH_ADJUST`
- `CASH_WITHDRAW`

### 15.2 Permission decision required

`CASH_DISCREPANCY_APPROVE` is proposed in the source SPEC but is not part of the approved canonical permission catalogue. Before use, the Owner must decide whether to add it or map approval to an existing permission such as `CASH_ADJUST`, then update the authorization catalogue and role-permission matrix.

### 15.3 Mandatory controls

- Enforce authorization server-side on every command and protected query.
- Enforce tenant/business scope on every resource lookup and mutation.
- Prevent IDOR and cross-tenant reference substitution.
- Use least privilege and separation of duties where approval is required.
- Record actor, action, object, tenant, outcome, reason and correlation ID.
- Do not store secrets or unnecessary personal/sensitive data in audit payloads.
- Service identities must be explicit and scoped.

## 16. Transaction and data integrity

| Concern | Required behavior | Design status |
|---|---|---|
| Opening | Session creation and opening fact must be atomic | Required; physical transaction OPEN |
| Movement | Movement and its audit/outbox record must not diverge | Required; mechanism OPEN |
| Count | Count basis must be stable against concurrent movements | Policy and locking strategy OPEN |
| Closing | Closing must not race with a new movement or count | Required; isolation/locking OPEN |
| Handover | Custody transfer must not be accepted twice | Required; idempotency OPEN |
| Compensation | Corrections preserve original fact and add compensating fact | Required; movement taxonomy OPEN |
| Cross-domain references | Validate external facts through contracts; no direct foreign-domain write | Required |
| Retry | Same idempotency key and payload yields same logical outcome | Required; key scope/retention OPEN |

Concurrency design must define optimistic/pessimistic locking, version checks, isolation level and retry behavior. No exact database isolation level is prescribed until the global persistence design is reviewed.

## 17. Integration design

| Integration | Direction | Purpose | Contract status |
|---|---|---|---|
| IAM / Tenancy | Cash consumes | Actor, membership, business and permissions | Global contract required |
| Payments | Cash consumes / references | Payment and settlement facts; distinguish digital receivable from cash | Required; payload OPEN |
| Sales | Cash consumes / references | Sale and collection references | Required; payload OPEN |
| Accounting | Cash publishes | Operational cash facts for accounting policy | Required; posting semantics owned by Accounting |
| Reporting | Cash publishes/exposes | Cash operational read models | Required; query/event contract OPEN |
| Audit | Cash publishes | Action and result audit facts | Shared contract required |
| Process Intelligence | Cash publishes | Process event envelope | ADR-013 direction; schema details OPEN |
| Notifications | Cash emits trigger/fact | Alert or user notification where policy requires | Notifications owns delivery |

No direct database access across domains is allowed by this design.

## 18. UI/UX specification

UI design is not evidenced by the source SPEC. The following screens are candidate requirements, not approved mockups.

| Screen ID | Screen | Primary actions | States |
|---|---|---|---|
| CASH-UI-001 | Cash overview | View registers and active sessions | Loading, empty, error, loaded |
| CASH-UI-002 | Open session | Select register, enter opening amount | Validating, success, error |
| CASH-UI-003 | Session detail | View movements and session status | Open, count pending, closed |
| CASH-UI-004 | Record movement | Select type, amount, reason/source | Draft, validating, confirmed, rejected |
| CASH-UI-005 | Cash count | Enter denomination/count totals or counted amount | In progress, mismatch, submitted |
| CASH-UI-006 | Handover | Select incoming operator and request acceptance | Pending, accepted, rejected |
| CASH-UI-007 | Closing | Review expected/count/difference and close | Blocked, pending review, closed |
| CASH-UI-008 | Discrepancy review | Inspect evidence and record decision | Open, reviewed, resolved |

UI must never permit direct state mutation outside domain commands. Disabled controls are not a substitute for server authorization.

## 19. Non-functional requirements

Numeric targets are intentionally not invented. The following targets must be baselined by product/architecture before implementation.

| ID | Requirement | Measurement / decision needed |
|---|---|---|
| CASH-NFR-001 | Cash command latency | p50/p95/p99 target by operation |
| CASH-NFR-002 | Availability | Service SLO and maintenance window |
| CASH-NFR-003 | Concurrency | Maximum concurrent operations per register/session |
| CASH-NFR-004 | Data durability | RPO/RTO inherited from platform policy |
| CASH-NFR-005 | Audit retention | Retention, archive and legal hold policy |
| CASH-NFR-006 | Event delivery | Publication latency and recovery objective |
| CASH-NFR-007 | Accessibility | Product accessibility standard |
| CASH-NFR-008 | Currency correctness | Decimal precision, rounding and currency support |
| CASH-NFR-009 | Tenant isolation | Zero cross-tenant reads/writes under negative tests |

## 20. Observability and Process Intelligence

### 20.1 Structured operation context

Relevant Cash operations should emit:

- tenantId/businessId;
- entityType/entityId;
- processId/processVersion;
- eventType;
- previousState/newState;
- actorType/actorId/membershipId;
- timestamp;
- correlationId/causationId;
- result and reason code;
- duration and dependency outcome.

### 20.2 Metrics

Candidate metrics:
- sessions opened/closed by period;
- open sessions age;
- movements by type and currency;
- count differences by amount and frequency;
- discrepancy resolution time;
- rejected transitions;
- idempotent replay count;
- event publication lag and retry count;
- reconciliation backlog.

Metric definitions, filters, units, timezone, currency and data owner must be documented before dashboards are treated as authoritative.

## 21. Exceptions and recovery

| Failure | Expected handling | Required evidence |
|---|---|---|
| Actor lacks permission | Reject; no state change; audit denial | Security test |
| Wrong tenant/resource | Return safe not-found/forbidden outcome; no disclosure | Tenant isolation test |
| Invalid transition | Reject atomically | State transition test |
| Duplicate command | Return original logical result or deterministic duplicate response | Idempotency test |
| Concurrent movement/count/close | Detect conflict and require retry/review | Concurrency test |
| Database unavailable | Fail safely; do not claim success | Resilience test |
| Event transport unavailable | Preserve committed event for retry | Outbox/recovery test |
| Consumer duplicate/out-of-order | Deduplicate and apply ordering policy | Consumer contract test |
| External domain unavailable | Use defined timeout/retry or pending reconciliation; no partial silent success | Integration test |
| Discrepancy unresolved | Keep explicit pending state; block closing if policy requires | UAT |

## 22. Testing strategy and acceptance

### 22.1 Test levels

- **Unit:** amount calculation, movement classification, state guards and domain invariants.
- **Integration:** persistence, transaction boundaries, idempotency and audit/outbox.
- **Contract:** IAM, Payments, Sales, Accounting, Reporting and event schemas.
- **E2E:** open → movement → count → discrepancy (if any) → close.
- **Security:** permission matrix, IDOR and cross-tenant isolation.
- **Concurrency:** simultaneous movement/count/close and duplicate handover.
- **Resilience:** database/event transport/dependency failures and recovery.
- **UAT:** operator workflows and business acceptance.

### 22.2 Acceptance criteria

| ID | Acceptance criterion |
|---|---|
| CASH-UAT-001 | Authorized actor opens a session in the correct business scope and opening facts are persisted. |
| CASH-UAT-002 | Unauthorized actor cannot open, move, count, adjust, withdraw or close beyond granted permissions. |
| CASH-UAT-003 | Cross-tenant identifiers cannot read or mutate Cash records. |
| CASH-UAT-004 | Duplicate command does not create duplicate movement/session effects. |
| CASH-UAT-005 | Invalid state transition leaves the previous state unchanged. |
| CASH-UAT-006 | Digital payment does not increase physical cash-on-hand. |
| CASH-UAT-007 | Count records expected, counted and difference with actor/time/currency. |
| CASH-UAT-008 | Closing is blocked when required policy validations are unmet. |
| CASH-UAT-009 | Confirmed movements are not overwritten; corrections preserve original history. |
| CASH-UAT-010 | Every published event corresponds to a committed state change and carries correlation context. |
| CASH-UAT-011 | Dependency failure produces a recoverable, traceable outcome. |
| CASH-UAT-012 | Audit allows reconstruction of actor, action, object, tenant, time, reason and result. |
| CASH-UAT-013 | Accounting and Reporting consumers receive only authorized, contract-valid Cash facts. |
| CASH-UAT-014 | Concurrent count/close/movement operations cannot silently lose or duplicate facts. |

## 23. Dependencies, risks and open decisions

### 23.1 Open decisions

| ID | Decision | Impact |
|---|---|---|
| CASH-DEC-001 | One or multiple simultaneous OPEN sessions per register? | Concurrency, uniqueness and UX |
| CASH-DEC-002 | Exact movement type catalogue and sign convention? | Calculation, reports and accounting |
| CASH-DEC-003 | Is CashAccount a first-class aggregate or a classification/read model? | Domain model and persistence |
| CASH-DEC-004 | Is CashClosing a separate entity or a session closure snapshot? | Data model and lifecycle |
| CASH-DEC-005 | Is CashDiscrepancy separate from CashCount difference? | Approval and audit |
| CASH-DEC-006 | Which permission approves discrepancies? | Authorization catalogue and role matrix |
| CASH-DEC-007 | Can a closed session be reopened? Under what conditions? | State machine and audit |
| CASH-DEC-008 | What are the count/closing concurrency and locking semantics? | Transaction design |
| CASH-DEC-009 | Which currencies and rounding rules are supported? | Money correctness |
| CASH-DEC-010 | What are the retention, SLA, RPO/RTO and performance targets? | Operations |
| CASH-DEC-011 | What is the exact relationship between CashMovement and Payment/Sale references? | Cross-domain contracts |
| CASH-DEC-012 | What are the rules for cash deposits, withdrawals, transfers and settlement reconciliation? | Functional/accounting boundaries |

### 23.2 Risks

- Confusing payment receipt with physical cash custody.
- Treating conceptual data entities as approved schema.
- Allowing session closure to race with movement recording.
- Using a permission not present in the canonical authorization catalogue.
- Duplicating accounting semantics inside Cash.
- Publishing events before transaction commit or losing events after commit.
- Producing misleading cash totals when movement classification and currency rules are undefined.

## 24. Traceability and source references

### 24.1 Requirement-to-design traceability

| Requirement | Rule | Use case/process | Data | Contract/event | Test |
|---|---|---|---|---|---|
| CASH-FR-001 | CASH-BR-003 | UC-CASH-001 | CashSession | Open session command / CASH_SESSION_OPENED | CASH-UAT-001/002/003 |
| CASH-FR-003 | CASH-BR-003 | UC-CASH-002 | CashMovement | Record movement command | CASH-UAT-002/003/005 |
| CASH-FR-004 | CASH-BR-006 | UC-CASH-002 | CashMovement | Reversal/compensation contract OPEN | CASH-UAT-009 |
| CASH-FR-006 | CASH-BR-010 | UC-CASH-003 | CashCount | CASH_COUNT_RECORDED | CASH-UAT-007 |
| CASH-FR-007 | CASH-BR-009 | UC-CASH-003 | CashSession/CashClosing | CASH_SESSION_CLOSED | CASH-UAT-008/014 |
| CASH-FR-010 | CASH-BR-005 | All mutating use cases | Idempotency metadata | Idempotency key | CASH-UAT-004 |
| CASH-FR-011 | CASH-BR-007 | All confirmed operations | Outbox metadata | Shared event envelope | CASH-UAT-010/011 |
| CASH-FR-013 | CASH-BR-002 | UC-CASH-002 | CashMovement / external references | Payments contract | CASH-UAT-006 |

### 24.2 Normative and contextual sources

- Source domain SPEC: `SPEC-CASH-001_Cash_Management_v0.1.md`.
- TO-BE Decision Register: ADR-010 (Cash scope), ADR-012 (Accounting boundary), ADR-013 (shared process-intelligence event envelope), ADR-014 (shared platform capabilities).
- Authorization: `SPECIALIZED/05-AUTHORIZATION-SPEC.md` — canonical Cash permissions and AS-IS endpoint mappings.
- Ownership: `00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md` — CashRegister, CashSession, CashAccount, CashMovement, CashCount, CashClosing ownership candidate.
- Consistency review: `00-ARQUITECTURA-DOCUMENTAL/06-CONFLICTS/SPEC-PACK-CONSISTENCY-REVIEW-2026-12-14.md` — Cash state mapping and discrepancy naming.
- Invariants: `INV-CASH-001`, `INV-CASH-002`, `INV-CASH-003`; cross-domain `INV-SEC-001…005` and `INV-EVT-002`. Exact invariant text must be checked in the master invariant matrix before final approval.
- End-to-end transaction boundaries: `00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.

### 24.3 Evidence classification

- **Approved TO-BE direction:** ADR-010, ADR-012, ADR-013 and ADR-014.
- **AS-IS verified by source SPEC:** `EstadoCaja` vocabulary CERRADA / ABIERTA / EN_ARQUEO; relevant current route/permission mappings are documented in the Authorization Specification.
- **Conceptual proposals:** aggregates, attributes, APIs, events, state transitions and logical containers in this SSD unless explicitly marked otherwise.
- **Not verified here:** current Prisma schema, implementation behavior, production deployment topology, live API payloads, runtime performance and test coverage.

## 25. Approval and implementation gate

This SSD remains **DRAFT** until:
1. functional requirements and use cases are reviewed;
2. domain ownership and context boundaries are confirmed;
3. all OPEN decisions affecting behavior, data or contracts are resolved or explicitly accepted as deferred;
4. data model is reconciled against the AS-IS schema and migration history;
5. API/event contracts are reviewed for compatibility;
6. authorization mapping is confirmed against the canonical catalogue;
7. transaction, concurrency and recovery strategies are specified;
8. tests and measurable acceptance criteria are approved;
9. the responsible Owner approves this SSD.

Implementation requires a separate authorization and impact assessment. Approval of this document alone does not authorize schema changes, migrations, code changes, merges or deployment.

## Appendix A — Functional flow: actor, domain and dependencies

### UML Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Operator as Authorized operator
    participant Client as Cash UI
    participant API as Cash Application API
    participant IAM as IAM / Tenancy
    participant Cash as Cash Domain
    participant DB as Cash Persistence
    participant Audit as Audit capability
    participant Outbox as Outbox / Event publisher
    participant Pay as Payments contract
    Operator->>Client: Request cash operation
    Client->>API: Command + idempotency key
    API->>IAM: Resolve membership, business and permission
    IAM-->>API: Authorized context
    API->>Cash: Execute command with scoped context
    opt Payment reference is required
      Cash->>Pay: Validate/read payment reference
      Pay-->>Cash: Payment fact (not physical cash)
    end
    Cash->>Cash: Validate invariants and state transition
    Cash->>DB: Persist aggregate + outbox atomically (mechanism TBD)
    DB-->>Cash: Commit result
    Cash->>Audit: Record attributable outcome
    Cash-->>API: Operation result
    Outbox-->>Outbox: Publish committed event with retry
    API-->>Client: Response
    Client-->>Operator: Show confirmed result
```

## Appendix B — Additional state and process views

### B.1 Register availability versus session lifecycle

```mermaid
flowchart LR
    subgraph REGISTER["CashRegister availability"]
      R1[ENABLED] --> R2[DISABLED]
      R2 --> R1
    end
    subgraph SESSION["CashSession lifecycle"]
      S1[CLOSED] --> S2[OPEN] --> S3[COUNT_PENDING] --> S4[CLOSED]
    end
```

Register availability states are proposed; exact values and transitions are OPEN. The session state mapping to AS-IS `EstadoCaja` requires schema/code reconciliation.

### B.2 Cash movement classification

```mermaid
flowchart TD
    A[Incoming financial reference or manual operation] --> B{Physical cash?}
    B -- Yes --> C{Session open and authorized?}
    C -- Yes --> D[Record physical cash movement]
    C -- No --> E[Reject / reconciliation queue]
    B -- No --> F{Digital payment or settlement?}
    F -- Yes --> G[Keep Payments ownership; store reference only]
    F -- No --> H[Classify under approved Cash movement policy]
    D --> I[Publish confirmed Cash fact]
    G --> J[Do not change physical cash balance]
    H --> I
```

## Appendix C — Formal BPMN 2.0 export requirements

The process in §8.2 must be exported as BPMN 2.0 XML before the BPM workflow is treated as an executable process artifact. The XML must define:
- a process ID and version;
- start and end events;
- user/service tasks with implementation-neutral task definitions;
- exclusive gateways and explicit conditions;
- error paths for authorization, validation and dependency failures;
- message flows only across participant pools;
- lane ownership matching the actor/application/domain responsibilities;
- sequence-flow IDs and incoming/outgoing references;
- BPMN DI shapes/edges for diagram rendering.

The BPMN 2.0 XML source is provided at `diagrams/CASH-PROC-001_Session_Lifecycle.bpmn`. It is a non-executable conceptual process model (`isExecutable=false`); validate/import it with the selected BPMN modeler before treating it as an approved executable workflow. Gateway conditions and operational semantics remain subject to the OPEN decisions in this SSD.
