# Wapsell — Mercadería, Catálogo y Procesos ERP Dependientes

**Document ID:** WPS-ERP-MERCH-001  
**Version:** 0.1  
**Status:** DRAFT — FOR OWNER / DOMAIN REVIEW  
**Date:** 2026-12-11  
**Parent:** [ERP Core & Financial Domains TO-BE Blueprint v0.1](02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)  
**Normative authority:** Owner Rulings > Decision Register > General Canonical SPEC > Specialized SPEC > TO-BE > AS-IS.  
**Implementation status:** No implementation authorization is granted by this draft.

> This document defines a proposed functional and process baseline for the Mercadería module and its dependencies. It is intentionally subordinate to the approved ERP blueprint and existing Owner decisions. It does not amend MVP scope, authorize database/API/permission changes, approve new external integrations, or authorize production deployment. Any conflict must be resolved against the higher-authority source and recorded before implementation.

---

## 0. Executive summary

Mercadería is not merely a product CRUD screen. It is the controlled commercial and operational representation of what a Business can buy, store, price, publish, sell and replenish.

The module must connect, without conflating, these bounded contexts:

1. **Product Master / Catalog:** identity and descriptive definition of products and their presentations.
2. **Business Assortment (Mercadería):** the subset of products managed by a Business, with its own SKU, categories, cost, price, tax attributes when authorized, availability and lifecycle.
3. **Supplier Catalog:** supplier-specific codes, descriptions, packs, units and commercial conditions.
4. **Procurement:** purchase planning, purchase orders and supplier commitments.
5. **Receiving:** physical verification of goods received against a purchase order.
6. **Inventory:** stock balances, reservations, lots, locations and immutable movements.
7. **Pricing & Commercial Publication:** price lists, promotions where authorized, storefront visibility and channel availability.
8. **Commerce:** cart validation, checkout, Order lines and fulfillment.
9. **Sales & Finance:** downstream Sale, Payment, Cash and AR references; these domains retain ownership of their own facts.
10. **Process Intelligence:** process identity, event history, metrics, reconciliation and diagnostics.

The central design rule is: **one product identity can have multiple presentations and supplier relationships, but every operational quantity, cost, price, reservation and stock movement must be scoped to the owning Business and the correct unit of measure.**

## 1. Purpose and outcomes

### 1.1 Purpose

Define a coherent functional baseline from product onboarding through procurement, inventory availability, publication, cart, Order and downstream commercial/financial effects.

### 1.2 Expected outcomes

- A Business can define and maintain its sellable assortment without duplicating products for each supplier or package.
- The same product can be sourced from multiple suppliers with different supplier codes, purchase units, pack sizes, costs and lead times.
- Product presentations and conversion factors are explicit; stock is maintained in a canonical base unit.
- Categories are governed, hierarchical and Business-scoped where required.
- Cost, purchase price, sale price and historical transaction price are distinct facts.
- Product images and bulk imports are reproducible, validated and traceable.
- Purchase orders do not increase stock; accepted receipts do.
- Cart lines are revalidated against current availability and price at checkout.
- Orders and Sales preserve the product description, presentation, unit, price and tax snapshot applicable at transaction time.
- No cross-Business leakage of product data, supplier terms, cost, stock, price or media occurs.
- Events and process traces allow future Process Intelligence without introducing a distributed architecture.

### 1.3 Out of scope unless separately approved

- Electronic invoicing, ARCA integration, CAE/CAEA and tax filing.
- General Ledger, statutory accounting, Controlling and financial statements.
- Accounts Payable as a complete financial subledger and supplier invoice automation.
- Automated supplier EDI/API integrations.
- AI purchasing autonomy, automatic supplier selection or automatic price changes.
- New infrastructure, microservices, Kafka, or a BPMN execution engine.
- Arbitrary tenant-provided HTML, CSS, JavaScript or executable import templates.
- Any change to approved Order/Sale, Payment, Cash, authorization or tenant-isolation contracts.

## 2. Authority, assumptions and known constraints

### 2.1 Authority hierarchy

Apply the canonical project precedence:

`OWNER RULING > DECISION REGISTER > GENERAL CANONICAL SPEC > SPECIALIZED SPEC > TO-BE > AS-IS`

This draft cannot override a higher-level decision. Where it proposes an extension, that extension remains a candidate until explicitly approved.

### 2.2 Architectural constraints inherited from ERP blueprint

- Modular Monolith; logical domain boundaries, not separate deployables.
- NestJS remains the backend application boundary and Prisma/PostgreSQL the persistence baseline, subject to current repository verification.
- Business is the canonical commercial tenant boundary; never trust a client-supplied Business identifier without server-side membership/context validation.
- Existing modules must be classified KEEP, EXTEND, RECONCILE, REPLACE, DEPRECATE or FUTURE before touching them.
- No destructive replacement or migration is implied.
- No new event broker or infrastructure dependency is implied.
- Domain services own their facts; ERP Core coordinates contracts and traceability but is not a generic CRUD owner.

### 2.3 Important scope caveat

The approved ERP blueprint classifies **Purchases / Accounts Payable as outside the initial functional MVP**, while acknowledging existing purchase code. This draft describes the target dependencies so that Mercadería is designed coherently, but full procurement expansion, supplier invoices and AP must remain FUTURE / separately approved unless the current Owner decision register explicitly changes that scope.

### 2.4 Known repository evidence to reconcile

Prior targeted source inspection identified existing capabilities in:

- `apps/wapsell-remix/app/routes/_business.panel.mercaderia.tsx`: Business Mercadería screen, product listing/search/filtering, create/edit, activation/publication, images, cost review and import entry points.
- `apps/wapsell-remix/app/routes/_business.panel.mercaderia_.importar.tsx`: spreadsheet template download, row-level create/update preview and validation flow.
- `apps/api/src/catalog/`: catalog endpoints and category hierarchy/structure services.
- `apps/api/src/purchases/`: supplier, supplier-product and purchase-related services/controllers.
- `apps/api/prisma/schema.prisma`: persistence models to inspect before any proposed schema change.

These are evidence of source-level capabilities, not proof that every end-to-end process is complete, correctly authorized or production-verified. Re-inspect the current branch and runtime tests before implementation. Do not rely on stale audit documents where newer source and Owner decisions exist.

## 3. Domain model and terminology

The following are conceptual responsibilities, not a mandate to create tables with these names.

### 3.1 Product

A **Product** represents the identity of an item independently of a particular Business's commercial assortment or a supplier's catalog.

Candidate attributes:
- Stable product identifier.
- Canonical name and normalized search name.
- Brand/manufacturer where known.
- Generic description and product attributes.
- Barcode/GTIN where available and valid.
- Product type (physical good, service, bundle/kit, etc.) only if supported by approved scope.
- Media references and provenance.
- Lifecycle state.

A Product does not own Business-specific sale price, stock, private cost or supplier commercial terms.

### 3.2 Presentation / Sellable unit

A **Presentation** defines how a product is purchased, stocked, handled or sold: e.g. unit, bottle 500 ml, pack of 6, box of 12, kilogram, litre.

Candidate attributes:
- Presentation identifier.
- Product reference.
- Display name.
- Base unit of measure.
- Purchase/sale unit.
- Conversion factor to canonical stock unit.
- Barcode specific to the presentation, where applicable.
- Net content, count or weight.
- Whether fractional quantities are permitted.
- Rounding/precision policy.

A pack of 6 is not a second unrelated Product. It is a presentation with a conversion factor, unless the commercial/legal identity truly differs.

**Invariant:** every stock movement and reservation must resolve to one canonical inventory unit and a deterministic conversion factor. Conversion factors must not be silently edited after transactions exist; use versioning or effective-dated changes and preserve transaction snapshots.

### 3.3 Business Assortment / Mercadería item

The Business assortment represents the product as managed by one Business.

Candidate attributes:
- Business ID (server-resolved).
- Product and selected presentation.
- Business SKU/internal code.
- Business category assignment.
- Custom display name/description when allowed.
- Active/archived state.
- Sellable/purchasable flags.
- Cost reference or cost policy (private).
- Price-list references / current commercial price.
- Reorder policy and stock thresholds.
- Publication/channel status.
- Business-specific attributes.

A Business can have its own SKU, category, price, stock, availability and descriptions without mutating another Business's data.

### 3.4 Supplier and Supplier Product

Supplier is a legal/commercial counterparty. Supplier Product maps a supplier's catalog entry to the Business's assortment/presentation.

Candidate attributes:
- Supplier and Business.
- Supplier's item code.
- Supplier's product description and brand.
- Mapped Product and Presentation.
- Supplier purchase unit and conversion factor.
- Minimum order quantity / order multiple.
- Last quoted cost and currency.
- Price validity dates / quote timestamp.
- Lead time and delivery conditions.
- Preferred supplier flag.
- Supplier-specific barcode or reference.
- Active mapping state and confidence/source.

Supplier's product name and taxonomy must not overwrite the Business's canonical product identity or category.

### 3.5 Category taxonomy

Separate:
1. Supplier/manufacturer taxonomy.
2. Canonical product taxonomy, if one is governed centrally.
3. Business's own commercial navigation taxonomy.

Existing repository evidence indicates a four-level hierarchy (Family → Subfamily → Type → Subtype), while the current UI appears to manage the first levels more directly and may default lower levels to General. This must be verified before redesign.

Proposed rules:
- Category hierarchy is acyclic.
- A category has one parent (unless a separately approved tagging model is introduced).
- Business-specific category assignments are isolated by Business.
- Products may have one primary category and optional tags only if the current canonical contract supports them.
- Renaming a category must not mutate SKU prefixes or historical transaction descriptions.
- Deactivation must be blocked or handled when active products depend on the category.
- Category mapping from supplier catalogs is explicit and reviewable; never infer an automatic mapping as authoritative without confidence and user confirmation.

### 3.6 Commercial and operational facts that must remain separate

| Fact | Owning domain | Meaning |
|---|---|---|
| Product identity | Product/Catalog | What the item is |
| Presentation | Product/Catalog | How it is packaged/measured |
| Business SKU | Mercadería | How this Business identifies it |
| Supplier code | Supplier Catalog | How a supplier identifies it |
| Purchase cost / quote | Procurement / Supplier relationship | What the Business expects to pay |
| Inventory quantity | Inventory | What is physically/operationally on hand |
| Reserved quantity | Inventory | Quantity committed to confirmed Orders |
| Available quantity | Inventory | Derived sellable quantity under stock policy |
| Sale price | Pricing | Current customer-facing price |
| Cart price snapshot | Commerce | Price presented/accepted during cart/checkout rules |
| Order line snapshot | Orders | Agreed commercial details at Order creation |
| Sale line snapshot | Sales | Immutable details of confirmed Sale |
| Payment | Payments | Collection state and evidence |
| Cash movement | Cash | Physical cash custody effect |

Never use a single generic `price`, `stock` or `status` field to represent multiple facts with different owners and lifecycles.

## 4. End-to-end process architecture

### 4.1 Process map

| ID | Process | Primary owner | Inputs | Outputs / handoff |
|---|---|---|---|---|
| P01 | Supplier lifecycle | Suppliers / Procurement | Legal identity, contacts, terms | Active supplier record |
| P02 | Supplier catalog onboarding | Supplier Catalog | Supplier list, codes, packs, quotes | Mapped supplier products |
| P03 | Product master onboarding | Product/Catalog | Product identity and attributes | Product + presentations |
| P04 | Category governance | Catalog / Business | Taxonomy and assignments | Valid category tree |
| P05 | Business assortment management | Mercadería | Product, presentation, Business settings | Active assortment item |
| P06 | Media and image management | Mercadería / Media | Image files, source URLs, metadata | Validated product media |
| P07 | Bulk import/export | Mercadería | Template, rows, files | Validated import batch + results |
| P08 | Cost and price management | Procurement / Pricing | Supplier quote, cost policy, margin | Versioned cost/price records |
| P09 | Replenishment planning | Inventory / Procurement | On-hand, reserved, demand, lead time | Replenishment suggestions |
| P10 | Purchase order lifecycle | Procurement | Approved requisition/supplier | Purchase order |
| P11 | Goods receiving | Receiving / Inventory | PO, delivered goods, discrepancies | Receipt + stock movements |
| P12 | Inventory control | Inventory | Receipts, issues, adjustments, returns | Stock ledger/balances |
| P13 | Publication and channel availability | Commerce / Mercadería | Active item, price, availability | Storefront-visible item |
| P14 | Cart lifecycle | Commerce | Customer selection, Business assortment | Cart lines and checkout validation |
| P15 | Order lifecycle | Orders | Validated checkout | Order and stock reservation |
| P16 | Fulfillment | Fulfillment / Inventory | Confirmed Order | Pick/pack/delivery evidence and issue movements |
| P17 | Sale lifecycle | Sales | POS transaction or delivered online Order | Immutable Sale |
| P18 | Payment lifecycle | Payments | Payment intent/instruction/provider event | Payment record |
| P19 | Cash / AR effects | Cash / AR | Approved collection and evidence | Method-specific cash / debt application |
| P20 | Returns and supplier claims | Returns / Inventory / Procurement | Return request, inspection, supplier authorization | Return, refund/credit and stock disposition |
| P21 | Process Intelligence | ERP Core / Analytics | Domain events and persisted facts | KPIs, conformance, diagnostics |

P01–P13 establish the supply/catalog/availability foundations. P14–P19 are dependent customer commerce and financial flows. P20 is cross-cutting. P21 is instrumented from the beginning and consolidated progressively.

### 4.2 Supplier lifecycle — P01

Proposed lifecycle:
`PROSPECTO → EN_REVISION → ACTIVO → SUSPENDIDO → ARCHIVADO`

Required information:
- Legal/commercial name and CUIT where applicable.
- IVA/tax condition only as stored reference data; do not imply fiscal validation/invoicing.
- Primary contacts and separate billing/delivery contacts.
- Address and delivery coverage.
- Payment terms and currency.
- Lead time and delivery schedule.
- Minimum order and delivery conditions.
- Status, notes and audit history.

Rules:
- CUIT format and uniqueness policy must follow approved canonical rules; do not invent global uniqueness across unrelated Business records.
- A supplier belongs to a Business unless an approved shared directory model exists.
- Supplier suspension blocks new purchase orders but does not delete historical purchases, receipts or invoices.
- Sensitive bank/payment details require restricted permissions, masking and audit; do not expose them in ordinary supplier lists.

### 4.3 Supplier catalog onboarding — P02

Flow:
1. Select Business and Supplier context.
2. Upload/import supplier catalog or manually create an entry.
3. Normalize code, name, barcode, pack, unit, currency and quote data.
4. Detect duplicates by supplier code, barcode and candidate identity.
5. Match to an existing Product/Presentation or propose a new one.
6. Set/confirm conversion factor.
7. Map supplier category to internal taxonomy only when needed.
8. Validate cost and quote effective date.
9. Preview changes and conflicts.
10. Confirm; preserve source file, mapping decisions and import batch.

Rules:
- Supplier catalog rows are not automatically sellable assortment items.
- Supplier descriptions never overwrite Business descriptions without explicit mapping policy.
- A supplier can supply the same Product through multiple packs/presentations.
- The same Business product can have multiple suppliers.
- Ambiguous product matching requires human review.
- Store source provenance, timestamp, actor and import batch.

### 4.4 Product master and Business assortment — P03/P05

Product creation flow:
1. Search existing products by normalized name, barcode, brand and attributes.
2. Reuse an existing Product when identity is the same.
3. Create a new Product only after duplicate checks.
4. Define one or more presentations with base-unit conversion.
5. Add Product to the Business assortment.
6. Assign Business SKU and category.
7. Set purchasing/selling flags.
8. Configure media and commercial attributes.
9. Configure price and availability through their owning processes.
10. Activate only after mandatory validations pass.

Rules:
- Product identity is not duplicated per supplier.
- Business-specific assortment is isolated.
- SKU uniqueness scope must be explicitly established (recommended within Business, not global) and checked against existing data before migration.
- SKU generation must preserve existing identifiers; category renames must not rewrite historical SKU.
- Product archival is preferred over physical deletion.
- Physical deletion, if supported at all, is a separate privileged operation requiring no historical references, explicit reason, reauthentication, audit and atomic referential checks. Do not add it by default.
- Product edits after Orders/Sales exist must not mutate historical snapshots.

### 4.5 Category governance — P04

Proposed four-level structure:
`Familia → Subfamilia → Tipo → Subtipo`

Required operations:
- Create, rename, reorder and deactivate categories.
- Move category with cycle checks and dependency analysis.
- Assign products in bulk with preview.
- Import/export taxonomy.
- Map external supplier taxonomy.
- Detect orphaned products and empty branches.

Rules:
- UI must accurately represent the actual supported hierarchy.
- If lower levels are auto-created as General, surface that as a deliberate rule rather than implying full user-managed taxonomy.
- No category deletion while referenced unless a controlled reassignment is performed.
- Category changes must be auditable and must not alter historic Order/Sale labels.

### 4.6 Media and images — P06

Each media asset should have:
- Stable media ID.
- Product/Presentation/Business association as appropriate.
- Storage object key or verified URL.
- Original filename and normalized filename.
- MIME type, file size, dimensions and checksum.
- Sort order / primary flag.
- Alt text.
- Source/provenance and upload actor.
- Validation state.

Bulk image mapping:
- Support a manifest that maps a stable product key (SKU, barcode or import row key) to an image filename or verified URL.
- If filenames are enumerated, the manifest must preserve the exact filename-to-product mapping; ordering alone must never be assumed to identify a product.
- Validate existence, MIME type, size, dimensions, checksum and duplicate files.
- Preview all mappings before applying.
- Report unmatched products, missing files, duplicate mappings and invalid images.
- Use stable storage references in product records; do not store temporary local paths.
- Product cards/detail views must resolve the selected primary image consistently.
- URL imports require safe fetching controls (allow-listed schemes/hosts where appropriate, timeouts, size limits, content-type verification and SSRF protection). Do not fetch arbitrary internal/private network URLs.
- Preserve old media until replacement succeeds; failed uploads must not leave broken primary references.

### 4.7 Bulk import/export — P07

The existing spreadsheet import flow should be treated as a starting point and reconciled, not replaced without evidence.

Required import stages:
1. Download versioned template with schema/version metadata.
2. Upload file.
3. Parse and normalize without writes.
4. Validate row structure and field types.
5. Resolve Business context server-side.
6. Resolve Product/SKU/barcode/category/presentation.
7. Detect create/update/ignore/conflict.
8. Validate supplier mappings and unit conversions.
9. Validate price/cost fields against permissions and precision.
10. Preview row-level changes and aggregate counts.
11. Require explicit confirmation.
12. Process in bounded batches with idempotency.
13. Persist row results and import summary.
14. Allow error export and retry of failed rows without duplicating successful rows.

Import result states:
`UPLOADED → PARSED → VALIDATED → AWAITING_CONFIRMATION → PROCESSING → COMPLETED | COMPLETED_WITH_ERRORS | FAILED | CANCELLED`

Rules:
- Preview is read-only.
- Re-running the same import must not duplicate records; use import ID and stable row key/idempotency.
- Never silently overwrite a manual edit made after preview; detect stale version/conflict.
- Do not mix supplier quote updates with Business sale price updates unless separately selected and authorized.
- Templates are versioned; old templates receive a compatibility or rejection message.
- All rows return actionable errors with row number, field, code and explanation.

### 4.8 Cost and price management — P08

Keep separate:
- Supplier quote / last purchase cost.
- Landed or acquisition cost, if later approved.
- Business cost basis used for margin reporting.
- Sale price.
- Promotional price.
- Historical transaction price snapshot.

Rules:
- Currency and decimal precision are explicit.
- No binary floating-point arithmetic for money.
- Price changes are versioned/effective-dated and audited.
- Supplier quote changes do not automatically change retail price.
- Margin is calculated from a declared cost basis and must disclose which basis is used.
- Price changes require the existing approved permission (reconcile current permission aliases such as catalog price-change permission); never invent a new authorization mapping without approval.
- Promotions/price lists require their own approved rules and must not be smuggled into basic product CRUD.
- Cart and Order price snapshots follow approved Commerce contract; price changes must not rewrite an existing confirmed Order or Sale.

### 4.9 Replenishment planning — P09

Suggested calculation inputs:
- Physical on-hand stock.
- Reserved quantity.
- Available quantity.
- Incoming quantity from open purchase orders (not yet physically received).
- Minimum and target stock.
- Average/seasonal demand and recent sales.
- Supplier lead time.
- Supplier minimum order quantity and order multiple.
- Expiration/lot constraints where applicable.
- Pending returns, damaged/quarantined stock and stock in transit, if modeled.

A candidate formula:
`suggestedQty = max(0, targetStock - projectedAvailableAtLeadTime)`

This is a planning suggestion only; exact formula, forecast window and safety stock remain configurable/OPEN.

Rules:
- A suggestion does not create a Purchase Order or increase stock.
- The system must expose why a quantity was suggested (inputs, rule version and calculation timestamp).
- Initial autonomy: recommendations only; human approval before committing purchase orders or changing critical thresholds.
- Do not use unverified AI forecasts as the sole basis for purchase execution.

### 4.10 Purchase order — P10 (dependency; scope gate)

Proposed lifecycle:
`BORRADOR → EMITIDA → RECEPCION_PARCIAL → RECIBIDA`

Additional states such as rejected/cancelled/closed require reconciliation with existing code and explicit approval.

Rules:
- A Purchase Order is a supplier commitment, not inventory.
- Issuing a PO does not increase on-hand stock.
- PO lines preserve Product, Presentation, supplier code, purchase unit, conversion factor, quantity, agreed cost, currency and expected date.
- Partial receipt is supported where current approved contract allows it.
- Changes after issue are versioned/audited and may require supplier acknowledgement.
- Supplier price updates do not retroactively rewrite issued PO lines.
- Full procurement expansion remains outside initial functional MVP unless Owner scope is amended.

### 4.11 Goods receiving — P11

Flow:
1. Select issued PO and supplier.
2. Register physical delivery reference and arrival time.
3. Count/scan delivered lines.
4. Compare ordered, delivered, accepted, rejected and pending quantities.
5. Record damaged, expired, wrong or missing items.
6. Verify presentation/unit conversion and lot/expiry requirements.
7. Confirm accepted quantity.
8. Create receipt record and corresponding inventory movements atomically.
9. Update PO received quantities/state.
10. Produce discrepancy report and supplier claim where applicable.

Rules:
- Only accepted received quantity increases on-hand inventory.
- PO issue, supplier invoice or payment does not increase stock.
- Rejected/damaged quantity must be dispositioned separately (quarantine, return or write-off) and not made sellable.
- Partial receipts remain traceable to the original PO.
- Duplicate receipt submissions are idempotent.
- A receipt cannot exceed ordered quantity without an explicit over-receipt policy.
- Receipt and stock movement must commit atomically within the relevant transaction boundary.

### 4.12 Inventory control — P12

Inventory owns:
- Physical on-hand balance.
- Reservations.
- Available quantity.
- Stock movements and reasons.
- Locations/warehouses.
- Lots, expiry and rotation where supported.
- Adjustments, transfers, counts and reconciliation.

Approved directions to preserve:
- Reservation occurs at Order confirmation (OR-B2-014).
- Reservation is not physical stock-out.
- Physical issue is a separate Inventory movement in the fulfillment flow.
- Products with expiry use FEFO; products without expiry use FIFO, according to the canonical Inventory rule.
- Inventory is Business-scoped.
- Generic Location with MAIN minimum and multiple Locations permitted is the approved direction found in prior commerce reconciliation; verify exact current canonical source before relying on it.

Every movement should record:
- Business, Product, Presentation/base unit, location and lot if applicable.
- Movement type and reason.
- Quantity and sign.
- Source document/process (receipt, Order, return, adjustment, transfer).
- Actor/system, timestamp and correlation/causation identifiers.
- Unit conversion and source quantity.
- Reversal link when compensated.

Never directly edit stock balance as the source of truth if the existing ledger/movement contract governs it. Derived balances must reconcile to movements and reservations.

### 4.13 Publication and channel availability — P13

A product can exist in Mercadería but not be published.

Publication prerequisites:
- Active Business assortment item.
- Valid presentation and sale unit.
- Active price.
- Valid media or an allowed no-image fallback.
- Sellable flag.
- Availability policy.
- Required commercial attributes.
- Category/channel mapping.

Separate statuses:
- Internal lifecycle: active/archived.
- Sellability: sellable/not sellable.
- Publication: draft/published/unpublished.
- Stock availability: available/low/out-of-stock/backorder only if approved.
- Channel visibility: storefront/POS/other.

Rules:
- Unpublishing does not delete product or transaction history.
- Out-of-stock visibility policy is separate from publication.
- Product must not be purchasable from a channel if inactive or not sellable.
- Customer-facing content must not expose private supplier cost, internal margin or supplier terms.

### 4.14 Cart lifecycle — P14

Cart is a Commerce aggregate, not a Mercadería record and not an internal purchase requisition.

Proposed flow:
`ACTIVE → CHECKOUT_PENDING → CONVERTED_TO_ORDER` with explicit abandoned/expired handling if supported.

Rules:
- Cart belongs to one Customer and one Business, consistent with approved identity/commerce rules.
- Do not introduce anonymous carts unless an Owner decision authorizes them; current known contract requires authenticated Customer.
- Adding to cart does not reserve inventory.
- Cart line references Product/Presentation and captures requested quantity; it may keep a display price snapshot/time, but checkout must revalidate price and stock.
- Checkout rejects inactive/unpublished/non-sellable items, invalid quantities, stale prices or insufficient available stock according to approved policy.
- Price change must be surfaced before order submission; do not silently charge a different amount.
- Stock reservation occurs at Order confirmation, not on cart add.
- Cart conversion must be idempotent; one successful checkout must not create duplicate Orders.
- Cart is not the source of truth for a confirmed Order.

### 4.15 Order lifecycle — P15

The Commerce/Orders domain owns Order state and customer intent. Preserve existing approved lifecycle and do not invent a competing state machine.

Existing states observed in repository history include:
`RECIBIDO, CONFIRMADO, EN_PREPARACION, LISTO, ASIGNADO, EN_CAMINO, ENTREGA_FALLIDA, ENTREGADO, PARCIALMENTE_ENTREGADO, CANCELADO`

Reconcile exact current enum and transition graph before implementation.

Approved invariants:
- Order and Sale are distinct (OR-B2-012).
- Stock reservation occurs at confirmation (OR-B2-014).
- Online Order becomes Sale at `ENTREGADO`, per OR-B4-056; POS may create Sale directly.
- Confirmed Sale is immutable; corrections use traceable cancellation/reversal/refund (OR-B2-015).
- Delivery failure does not create Sale and must preserve reservation/return semantics under the current approved Order contract.
- No stock decrement merely because Sale is created at delivery; physical issue is a separate Inventory movement.
- Reporting must avoid counting an Order and its resulting Sale as two independent sales.

Order line snapshots should preserve:
- Product and Presentation IDs.
- SKU and display name at time of Order.
- Ordered quantity and unit.
- Unit conversion.
- Agreed unit price, discounts and totals.
- Currency and tax fields only as currently authorized.
- Relevant product options/notes.
- Source channel and timestamps.

### 4.16 Fulfillment and Sale — P16/P17

Fulfillment owns preparation, picking, packing, assignment and delivery evidence. Inventory owns physical issue. Sales owns Sale.

Online flow:
1. Order confirmed and inventory reservation established.
2. Fulfillment picks the correct product/presentation/quantity.
3. Shortage/substitution is handled only under an explicit approved policy.
4. Physical issue movement is recorded at the approved operational point.
5. Delivery/pickup evidence is captured.
6. At `ENTREGADO`, create exactly one Sale in the same transaction as the Order delivery transition, per OR-B4-056.
7. Sale copies immutable Order line/pricing snapshots; delivery fee remains separate where the approved contract requires.
8. Link approved Order payments without merging Payment lifecycle into Sale lifecycle.

POS flow:
- POS may create Sale directly.
- POS stock issue and payment/cash effects follow their own domain contracts.
- Do not route POS through a fake customer Cart/Order unless approved.

### 4.17 Payments, Cash and AR — P18/P19

These are downstream dependencies, not Mercadería responsibilities.

Preserve:
- Payment lifecycle is independent from Sale.
- Payment approval is not proof of physical cash receipt or bank/provider settlement.
- Cash impact depends on method and evidence.
- AR application is separate from Payment approval.
- Partial Payment does not automatically create AR.
- Business uses its own Mercado Pago account in the approved MVP; only Owner configures the account.
- Existing `Pago` and `Payment` paths must be reconciled; do not merge/delete either model in a Mercadería implementation.

Mercadería must provide stable references and transaction snapshots; it must not mutate Payment, Cash or AR records.

### 4.18 Returns — P20

Separate:
- Customer return/refund.
- Supplier return/claim.
- Inventory disposition (restock, quarantine, damage/write-off).
- Payment refund/reversal.
- Cash compensation.
- Supplier credit/Accounts Payable effect (future / scope gate).

Rules:
- Never erase original Sale, Payment or receipt history.
- Inspect returned goods before restoring sellable stock.
- Restock only accepted goods, through an explicit Inventory movement.
- Return does not automatically imply refund or supplier credit; each domain records its own approved effect.
- Link all compensating operations to original source records.

## 5. Cross-domain contracts and event traceability

### 5.1 Event envelope candidate

Every significant domain event should carry, where applicable:

- `eventId` — globally unique event identity.
- `eventType` and `schemaVersion`.
- `entityType`, `entityId`.
- `processId` / `processInstanceId`.
- `businessId` resolved from trusted server context.
- `occurredAt` and `recordedAt`.
- `actorType`, `actorId` or system identity.
- `previousState`, `newState`.
- `processVersion`.
- `correlationId`, `causationId`.
- `result`, reason/error code and safe metadata.

This is a candidate event contract, not a requirement to introduce a broker. Prefer local domain events and a transactional outbox only where durable cross-domain publication is required and approved.

### 5.2 Transaction boundaries

- Atomic effects inside one domain transaction must commit or roll back together.
- Receiving accepted quantity and its Inventory movement must be atomic.
- Order confirmation and stock reservation must preserve the approved atomicity.
- Online Order delivery and Sale creation must preserve OR-B4-056's same-transaction rule.
- Notifications, search indexing and analytics are post-commit effects; they must not make the core transaction partially succeed.
- Asynchronous consumers must be idempotent and observable.
- Do not introduce distributed transactions or eventual consistency for facts that are required to be immediately atomic under existing contracts.

### 5.3 Reconciliation controls

Provide operational checks for:
- PO ordered vs received vs pending quantities.
- Receipt lines vs Inventory movements.
- Inventory movement ledger vs derived balances.
- Reservations vs confirmed Orders.
- Available stock vs published sellable quantities.
- Cart checkout quantity vs stock reservation.
- Order lines vs resulting Sale lines.
- Sale totals vs Payment links (not necessarily paid totals).
- Returns vs compensating stock/payment/cash records.

Each mismatch must have a stable discrepancy ID, severity, source references, detection timestamp and resolution history.

## 6. Security, tenancy and authorization

- Every business-owned entity and query must be scoped by server-resolved Business context.
- A client-provided `businessId` must never grant access to another Business.
- Validate both direct ownership and relational ownership (Product/Business assortment/Supplier/PO/Receipt/Stock/Cart/Order).
- No supplier cost, private margin or banking detail may leak to customer channels or unauthorized roles.
- Separate permissions for catalog maintenance, price changes, supplier management, procurement, receiving, stock adjustments and destructive operations; map to existing canonical permissions first.
- Do not create new permission identifiers until the authorization spec and decision register are reconciled.
- Sensitive changes require actor, reason and audit trail.
- Bulk operations must enforce the same authorization and tenant checks as single-record operations.
- File upload/import endpoints must validate MIME, size, content and access; prevent path traversal and SSRF.
- Protect against mass assignment: DTOs allow-list mutable fields.
- Validate decimal values, quantities, units and conversions server-side.
- Apply rate limits and safe parsing for large imports.

## 7. UX / information architecture

The module must fit the existing Wapsell Business workspace and navigation model; do not create an unbounded sidebar.

Proposed Mercadería main view with internal tabs:
1. **Productos:** assortment list, search, filters, status, SKU, category, presentation, price and stock summary.
2. **Categorías:** hierarchy, mapping, assignments and bulk actions.
3. **Proveedores:** supplier directory and product-supplier mappings (only if included in approved scope).
4. **Importar / Exportar:** templates, upload, validation preview, row results and history.
5. **Precios y costos:** only where current permissions and scope permit; private cost visibility is role-controlled.
6. **Inventario:** link/deep-link to Inventory as a separate domain, not a duplicate stock editor.
7. **Actividad:** audit/process timeline and import history.

Product detail view should organize tabs/sections:
- Overview and identity.
- Presentations / units / barcodes.
- Business category and attributes.
- Supplier relationships.
- Pricing and cost history (permission controlled).
- Inventory by location / lots (read or navigate to Inventory; mutations belong to Inventory).
- Media gallery.
- Publication/channel status.
- Activity/audit.

UX requirements:
- Clear distinction between product, presentation, SKU, supplier code, stock and availability.
- Explicit loading, empty, error, permission-denied and stale-data states.
- Bulk actions always show selection count, preview and consequences.
- Destructive actions require reason and dependency impact.
- Responsive layouts and accessible keyboard/form behavior.
- Preserve established Design System tokens and components; no tenant-defined arbitrary CSS/JS.
- Never imply a workflow is implemented merely because a mockup displays it.

## 8. Data quality and validation rules

Minimum validation catalogue:
- Required name and identity fields per product type.
- SKU uniqueness in the approved scope.
- Barcode syntax and duplicate detection.
- Positive conversion factor and allowed precision.
- Quantity precision compatible with unit.
- Currency and decimal precision for money.
- Price/cost non-negative unless an explicit credit/adjustment use case allows otherwise.
- Category parent existence and no cycles.
- Supplier code uniqueness within supplier and Business scope.
- Effective dates with start ≤ end.
- Product active/sellable/publication prerequisites.
- Image MIME, size, checksum and safe URL rules.
- Import row idempotency and stale-version detection.
- Tenant ownership across all linked entities.
- Historical snapshot immutability.

Validation errors must be machine-readable (stable code), field-specific and understandable to operators.

## 9. Reporting and KPIs

### Mercadería / Catalog
- Active assortment items.
- Products missing required data/media.
- Duplicate candidate rate.
- Published vs unpublished items.
- Category coverage and uncategorized products.
- Import success/error rates and average processing time.

### Supplier / Procurement
- Active suppliers and supplier coverage.
- Cost variance by supplier/product/presentation.
- Quote age and price validity.
- Lead time actual vs expected.
- PO fulfillment rate and discrepancy rate (only when procurement scope is active).

### Inventory
- On-hand, reserved, available and incoming quantities, kept separate.
- Stockout rate and days of cover.
- Inventory turnover and aging.
- Expiration exposure and FEFO compliance.
- Adjustment/shrinkage rate.
- Replenishment suggestion acceptance rate.

### Commerce
- Cart-to-Order conversion.
- Checkout rejection reasons (stock, price, inactive item, invalid quantity).
- Product sales velocity.
- Product substitutions/cancellations.
- Order-to-Sale reconciliation.

### Process Intelligence
- Process cycle time and stage dwell time.
- Transition frequencies and failure rates.
- Rework / retry rates.
- Bottlenecks and exception frequency.
- Conformance against approved process versions.

Every KPI must declare formula, source of truth, time window, Business scope, refresh cadence and known limitations. Do not calculate a financial KPI from mixed Order, Sale, Payment and Cash totals.

## 10. Acceptance criteria and test strategy

### 10.1 Product and assortment
- A Business can create/update/activate/archive an assortment item without affecting another Business.
- Product identity can be reused across supplier relationships without duplicating the product.
- A product with multiple presentations resolves each presentation to the correct canonical stock unit.
- SKU and barcode uniqueness follow the approved scope.
- Category changes do not rewrite historic Orders/Sales or existing SKU.
- Historical snapshots remain unchanged after product edits.

### 10.2 Supplier mapping and imports
- Same Business product can map to multiple suppliers.
- Supplier-specific code and pack size remain supplier-scoped.
- Ambiguous matching requires review.
- Import preview performs no writes.
- Invalid rows are reported individually.
- Retrying an import does not duplicate successful rows.
- A stale preview detects intervening edits.
- Import and image manifest preserve exact product-to-file mapping.

### 10.3 Inventory and receiving
- Issuing a PO does not increase on-hand.
- Accepted receipt quantity creates exactly one corresponding Inventory movement.
- Rejected/damaged quantity is not sellable.
- Partial receipt updates pending quantities accurately.
- Duplicate receipt requests are idempotent.
- Reservations and physical issues remain distinct.
- Available quantity reconciles to the approved stock formula and reservation ledger.

### 10.4 Publication, cart and checkout
- Inactive/unpublished/non-sellable product cannot be checked out.
- Add-to-cart does not reserve stock.
- Checkout revalidates current price and stock.
- Price change is surfaced according to approved policy.
- Confirmed Order reserves stock exactly once.
- Duplicate checkout does not create duplicate Orders.
- Product and presentation snapshots are preserved on Order lines.

### 10.5 Order, Sale and downstream effects
- Online Order creates exactly one Sale at `ENTREGADO`, in the same transaction, per OR-B4-056.
- POS remains a direct Sale path.
- Sale creation does not itself decrement stock.
- Inventory issue is recorded by Inventory at the approved fulfillment step.
- Payment approval does not imply Cash receipt.
- Order and resulting Sale are not double-counted in reports.
- Returns preserve original transaction history and create traceable compensating effects.

### 10.6 Security and reliability
- Cross-Business reads/writes fail even when foreign IDs are supplied.
- Unauthorized cost/price/supplier fields are not returned.
- Import endpoints enforce the same authorization and tenant isolation as CRUD.
- All money uses exact decimal semantics.
- All critical writes have audit metadata.
- All retryable commands are idempotent.
- Transaction rollback leaves no partial inventory or order state.
- Tests cover concurrency for stock reservation, receipt and import conflicts.

## 11. Delivery roadmap and gates

### F0 — Discovery and contract reconciliation
- Confirm repository branch/commit and source of truth.
- Inventory existing modules, Prisma models, routes, DTOs, permissions, tests and UI call sites.
- Reconcile Owner Rulings, Decision Register, General SPEC, Commerce and Inventory specs.
- Produce AS-IS process diagrams and a capability matrix (KEEP/EXTEND/RECONCILE/REPLACE/DEPRECATE/FUTURE).
- List every open decision and dependency.
- No schema/API behavior changes.

**Gate G0:** complete evidence map; no unresolved conflict hidden as an assumption.

### F1 — Product identity and Business assortment
- Product/presentation model reconciliation.
- SKU/barcode/category behavior.
- Product CRUD and lifecycle.
- Business isolation.
- Media association.
- Product detail and list UX.

**Gate G1:** product identity, presentation conversion, tenant isolation and historical snapshot tests pass.

### F2 — Categories, supplier mapping and bulk onboarding
- Category hierarchy and mapping.
- Supplier product relationship (only within approved scope).
- Versioned import/export.
- Image manifest import and validation.
- Audit and import retry.

**Gate G2:** import idempotency, conflict handling, category integrity and image mapping verified.

### F3 — Pricing, publication and availability
- Separate cost and price facts.
- Price permissions and history.
- Publication prerequisites.
- Availability projection from Inventory.
- Channel visibility.

**Gate G3:** price and stock projections are consistent; private data is not exposed.

### F4 — Inventory and procurement integration
- Inventory ledger/reservation contract.
- Replenishment suggestion.
- PO/receiving only after scope authorization.
- Receipt-to-stock atomicity and discrepancy handling.

**Gate G4:** movement/balance reconciliation and receiving tests pass. Procurement expansion requires explicit scope approval.

### F5 — Cart, checkout, Order and fulfillment integration
- Cart validation and price/stock revalidation.
- Order line snapshots and reservation.
- Fulfillment physical issue.
- Online Sale creation at delivery and POS direct Sale.
- Return paths.

**Gate G5:** complete end-to-end tests; no duplicate Order/Sale, stock movement or reservation.

### F6 — Process Intelligence
- Event envelope and correlation.
- Process instance identity and version.
- Process dashboards and exception diagnostics.
- Reconciliation jobs and KPI definitions.
- Human-approved recommendations only.

**Gate G6:** traceability is complete for critical paths and each metric reconciles to its source records.

## 12. Open decisions requiring explicit resolution

The following must remain OPEN until confirmed against the current Owner decision register or explicitly decided:

1. Whether full Purchases and supplier management are to be included in the initial MVP or remain outside it.
2. Whether a central Product Master is shared across Businesses or product identity is Business-local with controlled deduplication.
3. Exact ownership and persistence model for Product vs Business assortment vs Presentation.
4. SKU uniqueness scope and generation policy.
5. Barcode uniqueness scope and treatment of multiple GTINs/presentations.
6. Whether categories are globally governed, Business-owned or hybrid.
7. Whether the full four-level hierarchy is user-managed or lower levels remain generated/defaulted.
8. Allowed fractional quantities and precision per unit.
9. Cost basis used for margin/replenishment and whether landed cost is in scope.
10. Price-list/promotion contract and effective-date behavior.
11. Supplier quote history and currency/validity policy.
12. Supplier onboarding and bank-detail authorization policy.
13. PO state machine, over-receipt policy and cancellation rules.
14. Receipt point at which accepted stock becomes sellable.
15. Lot/expiry requirements and exact FIFO/FEFO implementation details.
16. Location/warehouse count and transfer behavior for the MVP.
17. Product substitution rules during fulfillment.
18. Cart expiration and price-lock policy.
19. Out-of-stock storefront behavior and backorder support.
20. Product deletion/archive policy beyond existing behavior.
21. Import template compatibility and maximum batch sizes.
22. External image URL allow-list policy and storage strategy.
23. Permission identifiers and role mappings for all new operations.
24. Whether supplier invoices, AP and three-way matching are a future project or an approved scope expansion.
25. Event/outbox persistence contract and process-instance ownership.

Do not silently choose defaults for these decisions if they alter approved behavior, data ownership, schema, contracts or MVP scope.

## 13. Risks and mitigations

| Risk | Consequence | Mitigation |
|---|---|---|
| Product, presentation and SKU conflated | Duplicate catalog and incorrect stock | Explicit conceptual model and conversion tests |
| Supplier catalog overwrites internal catalog | Loss of Business control | Separate supplier source and mapping |
| Unit conversion inconsistent | Incorrect inventory and pricing | Canonical unit, versioned conversion and immutable snapshots |
| Purchase order treated as stock | Inflated availability | Only accepted receipt creates stock |
| Cost exposed to customer/unauthorized role | Commercial data leakage | DTO allow-list and permission tests |
| Category rename mutates SKU/history | Broken identifiers and audit | Stable IDs; no derived historical identifiers |
| Bulk import is non-idempotent | Duplicate products or incorrect prices | Import batch identity, row keys and conflict detection |
| Arbitrary image URL fetch | SSRF/data exfiltration | Safe URL policy, host restrictions and bounded fetch |
| Cart treated as reservation | Overselling or stock starvation | Reserve only on Order confirmation |
| Sale and Order double-counted | Inflated reporting | One source-of-truth reporting rule |
| Procurement scope silently expands | Conflict with approved MVP | Explicit Owner scope gate |
| Existing code is mistaken for complete process | Incorrect implementation assumptions | Source-to-runtime evidence and end-to-end tests |
| Cross-Business relationship leak | Tenant data exposure | Ownership checks on every relation and negative tests |

## 14. Required implementation artifacts

Before implementation, produce or update (as separate artifacts where appropriate):

1. AS-IS code/process inventory with file paths and call graphs.
2. Domain ownership and capability disposition matrix.
3. BPMN 2.0 diagrams for P03/P05, P07, P09–P13 and dependencies, using current approved process semantics.
4. State transition tables for Product, Import Batch, Supplier mapping, PO/Receipt (only if in scope), Publication and Cart.
5. Data dictionary and conceptual ERD based on existing schema reconciliation.
6. API contract inventory (existing endpoints first; proposed deltas separately).
7. Permission matrix mapped to canonical authorization.
8. Event catalog and traceability matrix.
9. UX screen inventory, navigation map and state coverage.
10. Test plan: unit, integration, tenant isolation, concurrency, import idempotency and E2E.
11. Migration/compatibility plan only if schema changes are later authorized.
12. Rollback and operational monitoring plan for any approved deployment.

## 15. Source references

- [ERP Core & Financial Domains TO-BE Blueprint v0.1](02-ERP-CORE-TOBE-BLUEPRINT-v0.1.md)
- [General Wapsell SPEC v0.5](../../../06-SPECIFICATIONS/CANONICAL/00-WAPSELL-SPEC-GENERAL.md)
- [Commerce canonical specification](../../../06-SPECIFICATIONS/CANONICAL/02-COMMERCE-SPEC.md)
- [Inventory TO-BE](../../../08-TOBE/06-INVENTORY.md)
- [Decision Register](../../../03-DECISIONS/00-DECISION-REGISTER.md)
- [Phase 3 Owner Decisions](../CONTRACTS/DOMAIN/06-ERP-PHASE3-OWNER-DECISIONS-v0.1.md)
- [Order/Sale lifecycle reconciliation](../CONTRACTS/DOMAIN/03-ORDER-SALE-LIFECYCLE-RECONCILIATION-v0.1.md)
- [Payments/Cash/AR reconciliation](../CONTRACTS/DOMAIN/05-PAYMENTS-CASH-AR-RECONCILIATION-v0.1.md)
- [Mercadería route](../../../../apps/wapsell-remix/app/routes/_business.panel.mercaderia.tsx)
- [Mercadería import route](../../../../apps/wapsell-remix/app/routes/_business.panel.mercaderia_.importar.tsx)
- [Catalog API](../../../../apps/api/src/catalog/)
- [Purchases API](../../../../apps/api/src/purchases/)
- [Prisma schema](../../../../apps/api/prisma/schema.prisma)

## 16. Change history

| Version | Date | Status | Description |
|---|---|---|---|
| 0.1 | 2026-12-11 | DRAFT — FOR OWNER / DOMAIN REVIEW | Initial integrated functional and process baseline for Mercadería and dependent ERP flows. |
