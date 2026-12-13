# Design & Traceability — Reconciliation

**ID:** WPS-DESIGN-TRACE-RECON-2026-12-13  
**Status:** RECONCILED BY DOCUMENT REVIEW — DESIGN APPROVAL AND FULL TRACEABILITY NOT ESTABLISHED  
**Baseline:** `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`  
**Date:** 2026-12-13

## 1. Executive findings

- R3 Architecture, R4 Contracts, R5 Invariants and R6 Tests/Evals baselines remain `DRAFT / NOT APPROVED`.
- The presence of documents in `07-DESIGN` does not imply approval, implementation or runtime compliance.
- The R5 invariant content is titled v0.2 while its path is `00-INVARIANTS-v0.1.md`; filename and version metadata disagree.
- R6 has a substantive v0.2 candidate matrix, but its criteria are marked `SPECIFIED`, not implemented or executed.
- Domain contracts exist for Identity/Tenancy, Commerce, Inventory, Payments/Cash and Messaging; their status and completeness vary. The Payments/Cash/AR technical contract v0.1 remains DRAFT.
- Authorization SPEC v0.5 is an approved specialized specification, but it does not approve all R3–R6 baselines or every downstream contract/test.
- The Master Traceability Matrix dated 2026-09-28 is materially stale: it says only DEC-001 can be traced.
- Traceability sub-matrices contain false or obsolete absence claims: no REQ namespace, no tests, no E2E artifact, no API/UI spec, or only AS-IS evidence.
- The new Implementation Traceability Model v0.1 defines the desired schema; it is not yet populated as a verified end-to-end matrix.
- Code tests, CI workflows, design specs and audit evidence now exist, but no global mapping is demonstrated from each approved requirement to decision, spec, contract, invariant, test, CI SHA, deployment and runtime evidence.

## 2. Layer status

| Layer | Existing artifacts | Current status | Reconciliation |
|---|---|---|---|
| R3 — Architecture | R3 baseline v0.1; architecture audits; target architecture map v0.1 | DRAFT / NOT APPROVED | Modular Monolith is confirmed in General SPEC v0.5; full R3 baseline remains unapproved |
| R4 — Contracts | R4 baseline; domain contracts; contract audit; Payments/Cash/AR technical contract | R4 baseline DRAFT; domain contracts mixed / partial; financial technical contract DRAFT | Contracts exist, but do not form one approved, versioned set |
| R5 — Invariants | R5 baseline; derived candidate titled v0.2 | DRAFT / NOT APPROVED | Filename/version mismatch; map invariants to current code and tests |
| R6 — Tests/Evals | R6 baseline; derived v0.2 candidate; audit documents | DRAFT / NOT APPROVED | Separate SPECIFIED criteria from test files, execution and CI outcomes |
| Traceability | Master matrix and per-axis matrices; new implementation traceability model | PARTIAL / HISTORICAL | Existing matrix claims are stale; no complete bidirectional coverage |

## 3. Architecture

- General SPEC v0.5 confirms Modular Monolith as MVP direction (OR-B4-019).
- Target Architecture Map and Capability/Module Catalog added in this branch are DRAFT proposals, not approvals.
- Current code has shared platform capabilities and vertical business modules; conceptual ownership must be reconciled with actual module/data ownership before moving code or creating modules.
- Process Platform is proposed as a cross-cutting capability; design-time BPMN editor/models exist, but runtime engine is not present in the reviewed tree.

Open: reconcile R3 against current NestJS modules, React Router app, schema, CI/deploy topology and current domain ownership. Do not treat folder structure as proof of modular-monolith enforcement.

## 4. Contracts

The R4 baseline is DRAFT and describes a contract taxonomy. Domain contracts exist, but several are dated September/October and use historical paths or assumptions.

| Contract group | Existing material | Current concern |
|---|---|---|
| Identity & Tenancy | Identity/Tenancy contracts; R8 coexistence contracts; BusinessContext code | Reconcile single-active-Membership V1 with target multi-membership |
| Commerce | Commerce contracts; Order/Sale lifecycle reconciliation | Reconcile OR-B4-056, stock reservation and current order state machine |
| Inventory | Inventory contracts and location artifacts | Reconcile T-12, RLS, Ubicacion/MAIN and missing full location-management API |
| Payments/Cash/AR | Contracts; Phase 3 Owner Decisions; technical contract v0.1 | Owner selections exist; technical contract remains draft; Pago/Payment/Cash/AR identities must not be conflated |
| Messaging | Messaging contracts and domain-work package | Reconcile G001–G105 and current API/UI |
| Process Platform | D1/D2/D3 | D1 amendment and D2 remain subject to Decision Register §14 |

A contract must identify authority, owner, preconditions, postconditions, errors, transaction boundary, idempotency/concurrency, tenancy and authorization. A title or folder does not prove completeness.

## 5. Invariants

- R5 baseline is `DRAFT / NOT APPROVED`.
- The derived invariant candidate `00-INVARIANTS-v0.1.md` has title `Canonical Invariants v0.2`. Resolve the mismatch through a reviewed rename/version update, not by silently rewriting history.
- Historical invariant audits from 2026-09-29 do not reflect later Owner Rulings, OR-B4 or current implementation.
- Invariants must be classified approved/candidate/blocked/technical-open and linked to source decisions/contracts.
- Runtime checks such as `OrderIntegrityService` are implementation evidence; they do not approve every proposed invariant.
- Each critical invariant needs positive and negative tests and execution evidence where applicable.

## 6. Tests and Evals

The R6 baseline and derived v0.2 candidate distinguish `SPECIFIED`, `IMPLEMENTED`, `EXECUTED`, `PASSED`, `FAILED`, `BLOCKED` and `NOT EXECUTED`. Preserve that distinction.

Examples of current test artifacts:
- `apps/api/test/integration/p18-10-rls-por-negocio.integration-spec.ts`: database-level RLS/tenant isolation.
- `apps/api/test/integration/p29-invariantes-pedido.integration-spec.ts`: Order invariants/process integrity.
- `apps/api/test/integration/p11-5-mercadopago-checkout.integration-spec.ts`: Mercado Pago behavior against a fake provider server.
- Jest unit/integration suites and Remix Vitest/Playwright tests are defined in manifests/workflows.

These examples do not prove every R6 criterion is implemented or that every test passed. No test suite was run by this reconciliation.

## 7. Stale traceability matrices

| File | Historical claim | Current correction |
|---|---|---|
| `00-MASTER-TRACEABILITY.md` | Reconciled 2026-09-28; only DEC-001 traceable | Later OR-B2/B3/B4, AUTH, Phase 3 and Process Platform decisions exist; current coverage remains incomplete |
| `01-REQUIREMENTS.md` | No requirements document or REQ namespace | R1 contains 88 REQ IDs; 28 are directly referenced by General SPEC v0.5 |
| `02-SPECS.md` | 7 specs, 3 substantive and 4 placeholders | General SPEC v0.5 approved, v0.6 draft, Authorization v0.5 approved, other domain specs include drafts/placeholders |
| `06-API-UI.md` | No API/UI spec | Screen/Figma specs exist as drafts; no complete approved API contract set is demonstrated |
| `07-E2E.md` | No E2E artifact or CI gate | D3 includes process controls/E2E approval plan; it is not a comprehensive executable E2E suite |
| `08-TESTS.md` | No test artifact or test ID namespace | R6 docs and executable test files exist; global requirement-to-test mapping remains incomplete |
| `09-EVIDENCE.md` | AS-IS evidence is the only substantive evidence | Code, tests, workflows, CI records and audit artifacts exist; production verification remains separate |

## 8. Model vs. populated traceability

The new `10-TRACEABILITY/11-IMPLEMENTATION-TRACEABILITY-MODEL-v0.1.md` defines:

`Capability → Domain → Process → Requirement → Decision → Specification → Contract → Invariant → Design → Code → Test → CI Run → Deployment → Runtime Evidence`.

It is a model/template, not a populated master matrix. Do not report full traceability until each approved requirement has a decision/spec anchor, each invariant links to code/tests, each test links to execution and CI SHA, each deployment links to artifact/smoke evidence, and reverse lookup from code/test/deploy back to requirement is possible.

## 9. Required actions

| Priority | Action | Deliverable |
|---|---|---|
| P0 | Reconcile R3–R6 statuses and filename/version defects | Updated design-layer index |
| P0 | Correct stale traceability statements about REQ IDs, specs and tests | Updated traceability sub-matrices |
| P1 | Reconcile domain contracts with OR-B4 and current code | Contract coverage matrix |
| P1 | Map critical invariants to code and positive/negative tests | Invariant verification matrix |
| P1 | Map R6 criteria to real test files and current CI runs | Test/eval execution matrix |
| P2 | Complete bidirectional requirement-to-code/test/deploy traceability | Populated master matrix |
| P2 | Link BPMN/process evidence when D1/D2 approvals are resolved | Process Platform traceability extension |

## 10. Guardrails

- Do not mark R3/R4/R5/R6 approved by folder name or document existence.
- Do not mark a test `EXECUTED` or `PASSED` without execution evidence.
- Do not mark a CI context required without verifying branch protection.
- Do not use the September 28 master matrix as current coverage.
- Do not infer API approval from UI/Figma screens or vice versa.
- Do not infer runtime BPMN from editor, design-time models or Process Intelligence checks.
- Keep implementation, test execution, CI, deployment and production verification as distinct evidence states.

**Conclusion:** design artifacts exist in meaningful quantity, but approval and traceability remain fragmented. Reconcile historical matrices and establish a populated, bidirectional evidence chain before claiming design or implementation readiness.
