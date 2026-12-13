# Requirements & Specifications — Coverage Reconciliation

**ID:** WPS-REQ-SPEC-RECON-2026-12-13  
**Status:** RECONCILED BY DOCUMENT REVIEW — INDIVIDUAL REQUIREMENT APPROVAL NOT ESTABLISHED  
**Baseline:** `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`  
**Date:** 2026-12-13

## 1. Executive findings

- R1 contains **88 distinct `REQ-*` identifiers**. The `001–490` in its title refers to the workshop/reconciliation corpus, not 490 approved requirements.
- R1 remains `DRAFT / PROCESS ARTIFACT / NOT APPROVED`.
- General SPEC v0.5 contains direct references to **28 of those 88 IDs**. The remaining 60 have no direct `REQ-*` reference in that specific file. This is not proof they are absent from every other spec; cross-document coverage remains to be reconciled.
- General SPEC v0.5 is `APPROVED` by OR-B4-001/OR-B4-004. Its approval does not promote all R1 entries to approved requirements.
- General SPEC v0.6 remains `DRAFT — FOR OWNER APPROVAL`. OR-B4-043 approved the direction to prepare v0.6 and reorganize TO-BE by domain; it explicitly did not approve the v0.6 text itself.
- The R2 baseline enumerates 18 specialized domains but is itself `DRAFT / NOT APPROVED`. The existence of an R2 row does not mean a complete domain specification exists.
- Authorization SPEC v0.5 is an exception: it is approved through OR-B4-024, OR-B4-025 and later amendments OR-B4-033, OR-B4-035 and OR-B4-041.
- Other reviewed domain specs remain drafts or placeholders. The directory name `CANONICAL/` does not confer approval.
- There is no complete bidirectional matrix linking all 88 requirements to approved decisions, specifications, contracts, invariants, tests, CI evidence and implementation.
- Process Platform D1/D2 decisions are not represented as R1 requirements. D3 is not a substitute for a requirements baseline.

## 2. Authority and approval boundaries

| Artifact / decision | Status | Consequence |
|---|---|---|
| R1 Requirements Reconciled 001–490 | DRAFT / PROCESS ARTIFACT / NOT APPROVED | Candidate and derived requirement content; no blanket approval |
| OR-B2-022 | OWNER RULING | Workshop 001–490 is discovery input, not normative authority |
| OR-B2-023 / ISS-08 | OWNER RULING | Approved documentary precedence; exact placement of Requirements, Specialized Specs, Contracts and AS-IS remains open |
| General SPEC v0.5 | APPROVED — OR-B4 | Current governing general product specification |
| OR-B4-001 | OWNER RULING | Incremental implementation against approved General SPEC via reviewed, tested PRs and required gates |
| OR-B4-005 | OWNER RULING | Specialized specs subordinate and subject to reconciliation; General SPEC prevails in applicable conflicts |
| OR-B4-043 | OWNER RULING — direction | Prepare v0.6 and TO-BE by domain; v0.6 text still requires approval |
| General SPEC v0.6 | DRAFT — FOR OWNER APPROVAL | Does not replace v0.5 until approved and promoted under OR-B4-004 |
| Authorization SPEC v0.5 | APPROVED — specific Owner Rulings | Approved specialized authorization specification; implementation and cutover still governed by its staged gates |
| Other reviewed specialized/domain specs | DRAFT / PLACEHOLDER / OWNER REVIEW REQUIRED | Not implementation authority by directory location |

### Important correction to R1's historical header

R1 contains the statement `IMPLEMENTATION = NOT AUTHORIZED`, written before OR-B4-001. OR-B4-001 later authorized incremental implementation against the approved General SPEC v0.5. This later ruling supersedes the earlier blanket boundary only within its scope. It does **not** approve all 88 R1 entries, all specialized drafts, destructive migrations, legacy cutovers or production changes.

## 3. Quantitative reference coverage

| Measure | Result |
|---|---:|
| Distinct REQ IDs in R1 | 88 |
| Direct REQ ID references in General SPEC v0.5 | 28 |
| R1 IDs without a direct reference in General SPEC v0.5 | 60 |
| Cross-specialized-spec mapping | Not reconciled |
| Contract mapping | Not reconciled |
| Invariant mapping | Not reconciled |
| Test / evaluation mapping | Not reconciled |
| CI execution evidence per requirement | Not reconciled |
| Individual Owner approval per R1 requirement | Not inferred |

The [REQ-SPEC Reference Matrix](MANIFESTS/REQ-SPEC-REFERENCE-MATRIX-2026-12-13.csv) lists all 88 IDs, their titles, extracted R1 status where available, and whether General SPEC v0.5 references them directly.

The 28 direct references are:
`REQ-AUTHZ-001`, `REQ-AUTHZ-002`, `REQ-BIZ-004`, `REQ-CART-001`, `REQ-CAT-002`, `REQ-CUST-001`, `REQ-FUL-003`, `REQ-ID-001`, `REQ-ID-002`, `REQ-ID-003`, `REQ-ID-004`, `REQ-ID-005`, `REQ-ID-006`, `REQ-INV-003`, `REQ-INV-005`, `REQ-INV-006`, `REQ-MSG-001`, `REQ-MSG-003`, `REQ-ORD-001`, `REQ-ORD-002`, `REQ-ORD-003`, `REQ-PRICE-001`, `REQ-PROMO-001`, `REQ-REF-001`, `REQ-RET-001`, `REQ-SAAS-001`, `REQ-SALE-001`, `REQ-SALE-002`.

A direct reference means the ID appears in General SPEC v0.5. It does not mean the requirement has acceptance criteria, is fully specified, has an approved technical contract or is implemented.

## 4. Specification status inventory

| Artifact | Declared status | Reconciliation |
|---|---|---|
| General SPEC v0.5 | APPROVED — OR-B4 | Governing canonical General SPEC |
| General SPEC v0.6 | DRAFT — FOR OWNER APPROVAL | Direction approved; text not approved |
| R2 Specialized Specs baseline (18 domains) | DRAFT / NOT APPROVED | Domain inventory, not 18 approved specs |
| Authorization SPEC v0.5 | APPROVED — OR-B4-024/025 and amendments | Approved specialized spec; staged implementation gates remain |
| Identity & Tenancy SPEC v0.3 | DRAFT — NOT APPROVED | Requires reconciliation against current BusinessContext/Membership implementation and OR-B4 |
| Commerce SPEC v0.3 | DRAFT — NOT APPROVED | Requires reconciliation against current order/cart/payment lifecycle and OR-B4 |
| Operations SPEC v0.1 | DRAFT placeholder | No complete operational rules or acceptance criteria |
| Messaging SPEC v0.1 | DRAFT placeholder | Must be reconciled with later messaging Owner decisions and domain work |
| Platform & Governance SPEC v0.2 | DRAFT placeholder | Must be reconciled with OR-B4-038…045 and current platform admin implementation |
| Branding & Experience SPEC v0.2 | DRAFT — integration baseline / Owner review required | Not approved by path or presence |
| Tax & Fiscal Compliance SPEC v0.1 | DRAFT — for Owner review | Fiscal domain remains after MVP per OR-B4-043 |
| Process Platform D2 v0.1 | DRAFT for approval | No runtime-engine implementation authority |
| Process Platform D3 v0.1 | Plan with Owner selections | Eight selected items; not a general technical-spec approval |

## 5. Specific reconciliation gaps

1. **Requirement classification:** R1 mixes `CANONICAL DECISION`, `DERIVED REQUIREMENT`, `WORKSHOP CANDIDATE`, `OPEN DETAIL`, `CONFLICT/BLOCKER` and `PROPOSAL`. Status extraction is not complete for every ID; the matrix leaves unclassified cases explicit.
2. **Acceptance criteria:** there is no consistent acceptance-criteria format across all 88 requirements. A requirement ID alone is not testable.
3. **Priority and scope:** priority, MVP status, dependency and release scope are not consistently normalized across R1.
4. **Decision coverage:** R1 predates many later OR-B4 rulings. Some requirements are amended or superseded in scope by later Owner decisions; the full per-ID mapping is pending.
5. **Process Platform:** no explicit R1 requirements cover ProcessDefinition/ProcessInstance runtime, ProcessCheckRun, ProcessIncident or process-version approval. D3 is not a substitute for a requirements baseline.
6. **Financial domains:** AR/PAY/CASH/PUR/REF requirements must be reconciled with the Phase 3 Owner selections (2026-12-03), the technical contract's still-draft status, OR-B4-017 Purchases-out-of-MVP and OR-B4-043 fiscal-after-MVP.
7. **Specialized specs:** the R2 baseline is not a substitute for completed domain specs. Authorization is the approved exception; other domains require explicit status and content review.
8. **Traceability:** `10-TRACEABILITY/01-REQUIREMENTS.md` has a stale statement that no REQ namespace/document exists, despite R1 containing 88 REQ IDs. This must be reconciled.
9. **Test coverage:** no global map ties every approved requirement and acceptance criterion to tests, execution evidence, CI SHA and release evidence.

## 6. Required next actions

| Priority | Action | Deliverable |
|---|---|---|
| P0 | Preserve R1 candidate status and reconcile the historical implementation boundary with OR-B4-001 | R1 status note and decision references |
| P0 | Build bidirectional mapping for all 88 REQ IDs against Owner Rulings and General SPEC v0.5 | Complete REQ → DEC/SPEC matrix |
| P1 | Add acceptance criteria, priority, MVP scope, owner and dependencies to approved requirements | Testable requirement baseline |
| P1 | Reconcile Identity, Commerce, Messaging, Platform and Branding specs against OR-B4 and current code | Updated specialized specs with explicit approval states |
| P1 | Reconcile AR/Payments/Cash/Purchases/Returns with Phase 3 and OR-B4-017 | Financial domain scope and technical contract status |
| P1 | Create requirements for Process Platform only after D1/D2 decisions | Owner-approved Process Platform requirements |
| P2 | Update traceability docs that claim no REQ namespace exists | Corrected traceability index |
| P2 | Link every approved criterion to invariant, test, CI evidence and implementation | Bidirectional evidence matrix |

## 7. Guardrails

- Do not promote all 88 R1 requirements to APPROVED.
- Do not treat 001–490 as a count of approved requirements.
- Do not promote General SPEC v0.6 until explicit Owner approval is recorded.
- Do not assume every file in `CANONICAL/` is approved.
- Do not create new requirement IDs for Process Platform by inference.
- Do not infer technical implementation authorization from a functional Owner selection.
- Keep requirements, decisions, specs, contracts, invariants, tests, CI and production evidence as separate links and statuses.

**Conclusion:** Wapsell has an approved General SPEC v0.5 and an approved Authorization SPEC v0.5, but its full requirement and specialized-spec coverage is not yet controlled. The next meaningful step is a per-requirement reconciliation, not another broad narrative spec.
