# Wapsell — ERP + BPMN Platform Direction

**Document ID:** WAPSELL-ERP-BPMN-DIRECTION  
**Version:** 0.1  
**Status:** OWNER-REQUESTED PRODUCT DIRECTION — EVOLVING DOCUMENT  
**Technical specification:** NOT APPROVED  
**Implementation authorization:** NOT GRANTED BY THIS DOCUMENT  
**Repository:** `fmonfasani/otrarondamas`  
**Branch:** `docs/erp-bpmn-platform-direction`  
**Created:** 2026-12-06

> This is the living product/architecture direction for evolving Wapsell into a platform with its own operational ERP and its own BPMN 2.0 process engine. It records the requested direction and the current baseline. It is not evidence that any proposed capability exists, and it does not authorize code, schema, migration, data, infrastructure or production changes. Detailed technical specifications, contracts, invariants, tests, migration plans and explicit approvals remain required before implementation.

---

## 1. Purpose

Wapsell will evolve into a multi-business SaaS platform with two integrated product capabilities:

1. **Wapsell ERP:** the operational system of record for each Business. It owns business entities, transactions, operational rules and domain capabilities.
2. **Wapsell BPM:** a BPMN 2.0-based process modeling and execution platform. It models, executes, coordinates, monitors and later helps generate the code required by business processes.

The product must be built progressively. The first objective is to make real businesses operate reliably with the ERP capabilities that provide immediate value. BPMN must initially support the processes needed by those capabilities. Advanced BPMN semantics, broad automation, AI-assisted development and code generation are later stages.

Wapsell must not be treated as a greenfield rewrite of Otra Ronda Más. Otra Ronda Más is the first real Business and the existing operational ERP/POS is the starting implementation baseline. Existing behavior must be inventoried, preserved where valid, and transformed deliberately.

## 2. Product direction

### 2.1 Wapsell ERP

The ERP is the authoritative owner of business data and domain rules. It provides capabilities such as:

- Business and branch/Location administration;
- Products, catalog, variants, pricing and promotions;
- Customers and suppliers;
- Sales, Orders and payments;
- Inventory, reservations and stock movements;
- Purchasing and receiving;
- Cash management;
- Accounts receivable and payable;
- Financial operations and, in later stages, accounting;
- Reporting and operational controls.

The ERP is not merely a collection of CRUD screens. It must preserve business invariants, transaction integrity, auditability, authorization and traceability.

### 2.2 Wapsell BPM

Wapsell BPM is a first-party platform capability, not an external dependency on Camunda, Flowable or another workflow engine.

Its target responsibilities are:

- Author and edit process diagrams;
- Import, validate, store and export BPMN XML;
- Execute supported BPMN process definitions;
- Persist process instances, tokens, variables and execution history;
- Invoke published ERP capabilities through controlled task handlers;
- Evaluate conditions and route process execution;
- Manage human tasks and approvals;
- Schedule timers and asynchronous jobs;
- Handle retries, incidents, errors and compensating actions;
- Monitor process instances and provide operational evidence;
- Version process definitions and preserve the exact version used by each instance.

The BPM engine coordinates capabilities. It does not become the owner of Sales, Inventory, Payments, Finance or other ERP domain data and rules.

### 2.3 Relationship between ERP and BPM

**ERP owns business capabilities and authoritative data. BPM owns process orchestration and execution state.**

A BPMN Service Task invokes a published ERP operation. The engine must not bypass a module by writing directly to its private tables or repositories.

Examples:

- `sales.createOrder`
- `sales.confirmOrder`
- `inventory.reserveStock`
- `inventory.releaseReservation`
- `payments.requestPayment`
- `finance.registerCollection`

These are illustrative capability identifiers, not approved API contracts.

---

## 3. Repository baseline — AS-IS

The following is a repository/documentation baseline, not a statement of the desired target state.

### 3.1 Current business and platform distinction

The repository README explicitly distinguishes:

- **Otra Ronda Más:** the real single-Business ERP/POS and online store represented by the operational code.
- **Wapsell:** the intended multi-Business platform direction, not yet implemented as a complete platform.

The current implementation is therefore not to be described as an already-operational multi-tenant Wapsell ERP.

### 3.2 Existing operational capabilities documented in the repository

The README and AS-IS documentation identify these capabilities as implemented or partially implemented in the current Otra Ronda Más codebase:

| Domain | Current documented status |
|---|---|
| Catalog | Implemented: product hierarchy, SKU and catalog operations |
| Inventory | Implemented: lots, FIFO, adjustments and low-stock alerts |
| Sales | Implemented: quotation, sale creation, idempotency, sequential numbering, mixed payments and printable receipt |
| Purchasing | Implemented: suppliers, purchase orders, partial receiving, supplier payments and returns |
| Cash | Implemented: opening, movements, double cash count and authorized close for discrepancies |
| Customers | Implemented: customer management and loyalty levels |
| Identity and authorization | Existing legacy User/Company model, JWT/Google OAuth, permissions and employee file approval |
| Online store | Partial: public catalog, cart and checkout without real payment |
| Orders | Partial: order inbox and tracking; fulfillment is not complete |
| Multi-tenancy | Existing data isolation through `empresaId`; this is not yet the approved Wapsell Business/Membership platform model |

The AS-IS module inventory lists backend areas including `catalogo`, `inventario`, `ventas`, `pagos`, `caja`, `compras`, `clientes`, `pedidos`, `usuarios`, `auth`, `autorizaciones` and supporting modules.

The AS-IS documents also record gaps and risks. Existing features must not be assumed to have complete test coverage, production-grade invariants or target-state contracts solely because they exist.

### 3.3 Current technical baseline

The current repository is a monorepo with npm workspaces.

| Layer | Current repository evidence |
|---|---|
| API | NestJS; the current `apps/api/package.json` declares NestJS 12 dependencies |
| ORM | Prisma 5.22 |
| Database | PostgreSQL |
| Backend language | TypeScript |
| Frontends | React 18.2, React Router 6.30 and Vite, according to the AS-IS architecture document |
| Shared code | `packages/shared-types` and other workspace packages |
| Deployment | Docker Compose and Nginx are documented in the repository |

**Version reconciliation note:** the root README describes NestJS 10, while the current API package manifest declares NestJS 12. The package manifest is the direct dependency evidence for the API workspace; this discrepancy must be reconciled in the repository's AS-IS/version inventory. This document does not authorize a framework upgrade.

### 3.4 BPMN baseline

No Wapsell-owned BPMN designer or BPMN execution engine is documented as implemented in the current AS-IS module inventory. A repository code search for BPMN did not identify an existing implementation.

The presence of a library or infrastructure dependency, if one is found later, must not be treated as proof of a working BPMN runtime. Implementation status must be established through source code, tests and execution evidence.

---

## 4. Architectural principles

The following principles guide the target design. Detailed physical implementation remains subject to technical specification and approval.

### 4.1 Modular monolith first

- Keep the initial backend as a modular monolith in the existing NestJS API.
- Preserve explicit domain boundaries and public module contracts.
- Do not introduce microservices as a prerequisite for the ERP/BPMN MVP.
- Separate domain logic from process orchestration and infrastructure concerns.

### 4.2 Preserve the existing stack unless evidence justifies a change

- Continue with NestJS + TypeScript.
- Continue with PostgreSQL and the repository's existing Prisma persistence approach.
- Continue with the existing React/Vite frontend applications and evolve the relevant application surfaces.
- Do not replace Prisma with TypeORM as part of this direction.
- Add infrastructure such as Redis/workers only when a specific runtime requirement and operational design justify it.

### 4.3 Business isolation and identity

The target direction must remain consistent with the existing Owner decisions and architecture material:

- `Business` is the canonical Business/tenant boundary.
- A global `User` may have Memberships in multiple Businesses.
- `Membership` is the contextual User ↔ Business relationship used for authorization.
- `Customer` is a Business-scoped commercial entity distinct from `User`; association is optional and controlled.
- Business-scoped operations must derive their effective Business context from trusted server-side authentication and authorization, not from an untrusted client-supplied identifier.
- Otra Ronda Más is the first Business using Wapsell, not a special architecture case.

The existing `Empresa` / `Usuario` / `empresaId` model is AS-IS and must be transformed incrementally under the applicable approved migration specification. This document does not define the physical migration.

### 4.4 Domain ownership

- Each ERP module owns its domain rules and authoritative writes.
- Other modules interact through published application contracts/facades or explicit events.
- BPMN invokes public capabilities; it does not directly mutate private domain persistence.
- Reporting may use projections/read models, but those do not replace domain ownership.
- Cross-module processes must explicitly define transaction boundaries, idempotency and failure handling.

### 4.5 Reliability and auditability

- Business operations must be transactionally safe within their domain boundaries.
- Long-running processes must not depend on a single in-memory request or database transaction.
- Persist process progress and execution history.
- Design for duplicate delivery, retries, concurrency, timeouts and partial failure.
- Use idempotency keys for externally observable or financially significant operations.
- Use an Outbox/Inbox pattern where reliable event publication and consumption are required.
- Compensate business effects explicitly; do not assume a distributed process can be rolled back by one SQL transaction.
- Record who initiated, approved, executed or manually intervened in important operations.

---

## 5. ERP capability map and progressive scope

The ERP scope is broader than the first operational release. The following stages are a proposed product sequence, not a claim that every module is already specified or approved.

### Stage ERP-0 — Preserve and stabilize the operational core

Start from existing Otra Ronda Más capabilities:

- Catalog and product hierarchy;
- Customers;
- Sales and payments;
- Inventory and stock movements;
- Purchasing and suppliers;
- Cash;
- Orders and online-store integration where applicable;
- Existing authentication and permission controls.

Before extending these domains, establish evidence for their actual behavior, tests, invariants and gaps. Reuse valid functionality; do not blindly copy legacy implementation.

### Stage ERP-1 — Multi-Business operational foundation

Establish the platform foundation required to operate more than one Business:

- Business lifecycle and onboarding;
- Global User and Membership;
- Active Business context and Business switching;
- Role/Permission authorization consistent with the Owner-approved model;
- Business-specific configuration and Brand;
- Branch/Location concepts where required;
- Tenant isolation tests and audit context.

The physical data model and migration path must be defined in the dedicated transformation/technical specifications before implementation.

### Stage ERP-2 — Integrated commercial operation

Deliver a coherent operating cycle:

- Product and Business-specific commercial configuration;
- Customer management;
- Cart and Order lifecycle;
- Commercial confirmation and Sale creation;
- Pricing and promotions;
- Inventory reservation and stock movements;
- Payment registration;
- Cash operations;
- Accounts receivable / current accounts;
- Order fulfillment capabilities as defined by the approved Commerce specification.

Important existing conceptual constraints must be preserved:

- `Order` and `Sale` are distinct concepts.
- A confirmed Order reserves stock.
- Physical stock decrement is represented by an actual stock-out movement.
- Payment is distinct from Sale.
- A confirmed Sale is not silently deleted; corrections require explicit traceable operations.

### Stage ERP-3 — Procurement and financial operations

Progressively integrate:

- Suppliers;
- Purchase requests and purchase orders;
- Receiving and partial receiving;
- Supplier payments and returns;
- Accounts payable;
- Cash and bank operations;
- Reconciliation;
- Costs and margins;
- Financial reporting.

**Scope reconciliation required:** the current canonical Commerce Specification v0.3 places Purchases / Accounts Payable outside its initial MVP scope, while the existing Otra Ronda Más application already has purchasing functionality and this new product direction includes a broader ERP. Before implementation, the Owner must reconcile the broader ERP roadmap with the specialized Commerce MVP scope. This document does not silently supersede that specification.

### Stage ERP-4 — Advanced ERP domains

Add only when supported by validated customer needs:

- Accounting and general ledger;
- Tax/fiscal integrations;
- Production and manufacturing;
- Human resources and payroll;
- Advanced logistics;
- Budgeting and planning;
- Advanced analytics and forecasting.

---

## 6. Wapsell BPM — target capabilities

### 6.1 Standard and interoperability target

- Use **OMG BPMN 2.0.2** as the modeling and XML interchange reference.
- Treat ISO/IEC 19510 as the related international standard reference.
- Keep BPMN process definitions in standard BPMN XML, with Wapsell-specific extensions only where necessary and explicitly namespaced.
- Document which BPMN elements and execution semantics each Wapsell engine version supports.
- Distinguish diagram/model compatibility, XML import/export compatibility and executable semantic compatibility.
- Do not claim full BPMN 2.0 conformance until the supported element set and conformance tests demonstrate it.

Official reference: https://www.omg.org/spec/BPMN/2.0.2/

### 6.2 Engine responsibilities

The Wapsell-owned engine will progressively provide:

1. Process definition registry and versioning;
2. BPMN XML parser;
3. Structural and semantic validator;
4. Process runtime and token/state management;
5. Sequence-flow routing;
6. Service Task handler registry;
7. Expression/condition evaluation;
8. Exclusive Gateway;
9. User Task and approval lifecycle;
10. Timer and scheduled execution;
11. Parallel execution and synchronization;
12. Message/event correlation;
13. Retry and incident handling;
14. Compensation and cancellation semantics;
15. Execution history and audit;
16. Monitoring and operational controls.

### 6.3 Progressive BPMN element support

The first runtime must support a deliberately limited, documented subset. The target is to expand toward BPMN 2.0.2 semantics over successive versions.

| Priority | BPMN capability | Intended use |
|---|---|---|
| P0 | Start Event, End Event, Sequence Flow | Basic process lifecycle |
| P0 | Service Task | Invoke registered ERP operations |
| P0 | Exclusive Gateway | Route based on business conditions |
| P0 | Process definition/version and process instance | Durable execution |
| P0 | Execution state and history | Recovery and monitoring |
| P1 | User Task | Human approvals and manual work |
| P1 | Timer Events | Delays, deadlines and timeouts |
| P1 | Retry/incident policies | Recoverable failures |
| P1 | Parallel Gateway | Independent parallel work |
| P2 | Message Events | Correlated asynchronous events |
| P2 | Subprocesses and reusable process components | Process composition |
| P2 | Boundary/Error Events | Advanced exception paths |
| P3 | Broader BPMN 2.0.2 execution coverage | Interoperability and advanced workflows |

The priority table is a roadmap proposal. It is not a declaration of current support.

### 6.4 Runtime model

The engine must distinguish at least:

- **Process Definition:** immutable/versioned model of a process.
- **Process Instance:** one execution of a specific definition version.
- **Execution Token:** current position(s) in the process graph.
- **Process Variable/Context:** typed data needed by the execution.
- **Task Instance:** a concrete execution of a service or human task.
- **Job:** scheduled/asynchronous unit of work.
- **Incident:** execution failure requiring retry or intervention.
- **Event Record:** event received or emitted with correlation and deduplication data.

An active instance must remain bound to the exact definition version with which it started. Publishing a new version must not silently alter already-running instances.

### 6.5 Task execution and ERP integration

- BPMN Service Tasks resolve to registered, versioned handlers.
- Each handler has a declared input/output contract, authorization requirements, timeout policy, idempotency behavior and failure classification.
- Handlers call ERP module public application capabilities.
- The engine does not expose unrestricted database access to process definitions.
- Process variables must be validated and tenant-scoped.
- External callbacks/webhooks must be authenticated, correlated and deduplicated.
- The engine must distinguish synchronous completion, asynchronous waiting, retryable failure and terminal failure.

### 6.6 Human tasks

The engine will eventually support:

- Assignment to a User, role or authorized group;
- Candidate/assignee rules;
- Due dates and escalation;
- Claim, complete, reject and delegate operations as allowed by policy;
- Business-context authorization;
- Audit of the actor and decision;
- Forms and structured task input.

Human task completion must invoke the process runtime through a controlled API; it must not directly change unrelated ERP records.

---

## 7. Process-first product implementation rule

Every new Wapsell business capability must be specified in relation to the business process it supports.

For each functional increment, the delivery record must identify:

1. Business outcome and actor;
2. Business process or process fragment;
3. ERP bounded context/module that owns the capability and data;
4. BPMN role: no orchestration needed, existing process integration, or new/changed BPMN process;
5. Public contracts and events involved;
6. Business invariants and authorization;
7. Failure, retry and compensation behavior where applicable;
8. Acceptance tests and evidence.

This is a **process-first traceability rule**, not a requirement to represent every technical change as a BPMN runtime task. A lint fix, infrastructure adjustment, refactor or isolated technical defect does not need to become a business process node. It must still follow the engineering and change-control workflow.

The intended relationship is:

`Business Requirement → Business Process → ERP Capability → BPMN Orchestration (when needed) → Tests → Evidence`

No feature should be considered complete merely because its screen or endpoint exists. Its end-to-end business behavior must be verified.

---

## 8. AI-assisted process and code generation — final capability stage

AI-assisted code generation is an explicit long-term product objective. It is not a prerequisite for the first ERP release or first BPMN runtime.

### 8.1 Intended user experience

A user or authorized Wapsell product operator will eventually be able to describe a business outcome in natural language. The AI-assisted workflow will:

1. Interpret the request and identify actors, triggers, business rules and outcomes;
2. Ask for missing business decisions rather than inventing them;
3. Propose the process model;
4. Generate or update BPMN XML;
5. Validate the model against the supported BPMN profile;
6. Map tasks to existing ERP capabilities;
7. Identify missing capabilities or custom handlers;
8. Generate the necessary implementation code for the complete process increment;
9. Generate contracts, DTOs, tests, documentation and migration proposals where needed;
10. Run static checks, unit/integration tests and security checks in an isolated development environment;
11. Present a diff, process diagram, test evidence and known limitations;
12. Open a reviewable branch/pull request for human approval;
13. Publish the process definition only after authorized approval and deployment controls.

### 8.2 What “generate code for the whole process” means

The target is not to turn every BPMN node into newly generated imperative code. The BPMN engine itself interprets the process definition.

AI code generation should produce the missing implementation required by the process, including, when applicable:

- Service Task handlers;
- ERP application services and adapters;
- Input/output schemas and contracts;
- API endpoints or event consumers;
- Persistence changes and migration proposals;
- Automated tests and fixtures;
- Documentation and operational runbooks.

Existing ERP capabilities should be reused rather than regenerated. The AI must show which tasks reuse existing capabilities and which require new code.

### 8.3 Safety and release boundary

- Generated code is untrusted until reviewed and tested.
- AI must not push directly to the protected production branch or deploy without the established approval process.
- AI must not execute arbitrary tenant-supplied source code inside the NestJS API process.
- Any future user-defined code execution requires a separately specified sandbox, resource limits, capability-based permissions, tenant isolation, network controls and audit.
- Production process publication and code deployment remain separate controlled operations.
- Human approval is required for changes to financial, inventory, authorization, tenancy or other high-impact invariants.

### 8.4 AI capability maturity

| Stage | Capability |
|---|---|
| AI-0 | Explain an existing process and identify its nodes |
| AI-1 | Propose BPMN diagrams/XML from natural-language requirements |
| AI-2 | Map process tasks to registered ERP capabilities and detect gaps |
| AI-3 | Generate handlers, contracts and tests for missing capabilities |
| AI-4 | Generate a complete reviewable implementation branch/PR with evidence |
| AI-5 | Support controlled publication/versioning after human approval |

AI-4/AI-5 are later-stage objectives, not initial MVP requirements.

---

## 9. First end-to-end process

The first reference process will be **Order-to-Cash**, aligned with the approved conceptual distinction between Order, Sale, Inventory and Payment.

Initial conceptual flow:

1. Receive customer purchase intent;
2. Validate customer and cart/order data;
3. Create or retrieve the Order;
4. Validate commercial authorization and order conditions;
5. Confirm the Order under the applicable business rule;
6. Create the Sale as the confirmed commercial operation;
7. Reserve the required stock;
8. Request/process payment according to the selected payment method;
9. Record payment result;
10. Complete the relevant cash/financial effects;
11. Continue fulfillment where the applicable process requires it;
12. Notify relevant actors and update reporting projections.

The exact ordering and transactional boundary between confirmation, reservation and payment must be reconciled with the specialized Commerce/Inventory/Payments specifications before implementation. This list is a process discovery baseline, not a final state machine.

Failure paths must be explicitly specified. Examples include unavailable stock, rejected or pending payment, duplicate webhooks, timeout, failed financial registration and manual intervention. A payment already approved must never be charged again merely because a later process step is retried.

---

## 10. Proposed delivery roadmap

The roadmap is intentionally incremental. Each stage must produce a usable result and evidence.

### Phase 0 — Baseline and scope reconciliation

- Reconcile the actual repository state and dependency versions.
- Identify existing ERP capabilities to preserve, adapt, repair or replace.
- Reconcile the broader ERP ambition with existing canonical Commerce scope.
- Define the first operational Business workflows.
- Create traceability between business outcomes, modules and processes.

**Exit condition:** approved scope and evidence-based AS-IS/TO-BE gap.

### Phase 1 — Operational ERP foundation

- Stabilize and complete the existing operational catalog, customers, sales, inventory, purchasing, payments and cash capabilities.
- Resolve critical data-integrity, authorization and tenant-isolation gaps.
- Define Business/Organization/Location boundaries as applicable.
- Preserve operational continuity for Otra Ronda Más.

**Exit condition:** a real Business can perform the selected end-to-end operational workflows with tests and audit evidence.

### Phase 2 — Multi-Business Wapsell foundation

- Implement the approved Business/User/Membership direction through a reviewed migration specification.
- Establish active Business context and server-side authorization.
- Verify cross-Business isolation.
- Make existing ERP capabilities Business-aware without breaking the first Business.

**Exit condition:** more than one Business can operate with verified isolation and controlled membership-based access.

### Phase 3 — BPMN runtime MVP

- Process definitions and immutable versions;
- BPMN XML parsing and validation;
- Start/End, Sequence Flow, Service Task and Exclusive Gateway;
- Durable process instances and execution state;
- Registered ERP task handlers;
- Retry, idempotency and failure recording;
- First executable Order-to-Cash process;
- Basic process monitoring.

**Exit condition:** a process can be started, resumed after restart, execute ERP capabilities, record outcomes and recover from defined failures.

### Phase 4 — BPMN authoring and human work

- React-based BPMN Designer;
- Import/export BPMN XML;
- User Tasks and approvals;
- Timers and asynchronous events;
- Parallel execution;
- Version publishing and operational monitoring.

**Exit condition:** authorized users can model, validate, publish and monitor supported business processes.

### Phase 5 — Expanded ERP and BPM

- Procurement-to-Pay and other validated operational processes;
- Accounts payable, treasury and expanded finance;
- DMN/rule evaluation;
- Reusable subprocesses and process templates;
- Advanced incidents, compensation and observability.

**Exit condition:** multiple integrated business processes coordinate multiple ERP domains reliably.

### Phase 6 — AI-assisted implementation and code generation

- Natural-language process requirements;
- AI-generated BPMN definitions;
- Mapping to existing ERP capabilities;
- Generation of missing handlers, contracts, tests and documentation;
- Isolated validation and execution;
- Reviewable branch/PR generation;
- Human-approved release and process publication.

**Exit condition:** AI can prepare a complete, test-backed, reviewable implementation for an approved process requirement, without bypassing engineering or production controls.

---

## 11. Non-goals for the initial release

The initial operational delivery does not require:

- Microservices;
- Kubernetes;
- Full BPMN 2.0 execution coverage from day one;
- An external BPMN engine;
- AI-generated production code without review;
- Arbitrary user code execution in the API process;
- Full accounting, payroll, HR or manufacturing;
- A complete low-code/no-code development platform;
- Replacing all existing Otra Ronda Más code before the replacement capability is ready.

---

## 12. Quality, security and acceptance principles

Every ERP/BPM increment must be evaluated against the relevant controls:

- Business isolation and authorization;
- Domain ownership and invariant enforcement;
- Database constraints and transaction safety;
- Concurrency and idempotency;
- Audit and traceability;
- Input validation and safe error handling;
- Automated unit, integration and end-to-end tests;
- Process recovery and duplicate event handling;
- Observability and operational runbooks;
- Backward compatibility and migration/rollback evidence.

BPMN-specific acceptance must additionally verify:

- Valid XML parsing and model validation;
- Deterministic routing for supported nodes;
- Correct process-version binding;
- Durable instance state;
- Correct behavior after process/worker restart;
- No duplicate business side effects on retry;
- Tenant isolation of definitions, instances, tasks and variables;
- Correct handling of timers, messages and human tasks when implemented.

A process is not considered production-ready merely because its diagram is valid or its happy path works.

---

## 13. Open decisions and specifications required

The following are intentionally not decided by this document:

1. Exact ERP module boundaries and their physical data ownership;
2. Business vs Organization vs Branch/Location model and lifecycle;
3. Detailed operational MVP scope and reconciliation with existing Commerce Specification v0.3;
4. Exact Order-to-Cash state machine and payment/reservation sequencing;
5. BPMN runtime persistence schema and token/concurrency model;
6. Exact BPMN 2.0.2 conformance profile and supported element semantics;
7. Expression language and safe expression execution;
8. Service Task contract and handler registration/versioning;
9. Worker/queue technology and infrastructure topology;
10. Outbox/Inbox implementation and event contracts;
11. Human Task assignment, authorization and form contracts;
12. Timer, retry, incident and compensation semantics;
13. BPMN designer UX and XML extension policy;
14. DMN adoption and rule lifecycle;
15. AI model/provider, code-generation boundaries, sandbox and review workflow;
16. Process analytics, retention and audit policies;
17. Migration, coexistence, rollback and production rollout plan.

Each decision must be resolved in the appropriate specialized specification and/or Owner decision record before implementation.

---

## 14. Document evolution protocol

This document is intended to evolve as Wapsell is designed and implemented.

For every meaningful feature added:

1. Update the relevant scope, capability or roadmap section in this document.
2. Add the feature to the change log below.
3. Link the specialized specification, contract, decision, invariant, task and test evidence when they exist.
4. Distinguish clearly between:
   - proposed;
   - specified;
   - approved;
   - implemented;
   - verified by test;
   - verified by execution.
5. Never change an implementation status based only on a design document or a code scaffold.
6. Preserve prior decisions and historical evidence; record supersession explicitly rather than silently rewriting history.
7. Do not use this living direction document as a substitute for detailed technical specifications or implementation authorization.

### Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | Initial Owner-requested direction: integrated Wapsell ERP, first-party BPMN 2.0.2 engine, process-first delivery rule, progressive roadmap and final-stage AI-assisted end-to-end code generation. |

---

## 15. Repository source references

The direction in this document must be read alongside the existing canonical material:

- [Repository README — current product/code distinction and operational baseline](../../../../README.md)
- [AS-IS overview](../../04-ASIS/00-ASIS-OVERVIEW.md)
- [AS-IS architecture](../../04-ASIS/02-ASIS-ARCHITECTURE.md)
- [AS-IS data model](../../04-ASIS/03-ASIS-DATA.md)
- [AS-IS modules](../../04-ASIS/06-ASIS-MODULES.md)
- [AS-IS end-to-end flows](../../04-ASIS/07-ASIS-FLOWS.md)
- [Canonical Commerce Specification v0.3](02-COMMERCE-SPEC.md)
- [Canonical Identity and Tenancy Specification](01-IDENTITY-AND-TENANCY-SPEC.md)
- [Owner-approved authentication, authorization and tenancy directions](../../03-DECISIONS/53-AUTH-ARCHITECTURE-OWNER-APPROVAL-2026-11-04.md)
- [Wapsell Block 1 Architecture Specification — draft, not approved](../../07-DESIGN/ARCHITECTURE/06-BLOCK-1-ARCHITECTURE-SPEC-v0.1.md)

If this document conflicts with a later Owner Ruling or the canonical decision/specification authority, the conflict must be recorded and reconciled. This document does not silently override existing approved decisions.

---

**End of version 0.1 — evolving product direction, not implementation evidence.**
