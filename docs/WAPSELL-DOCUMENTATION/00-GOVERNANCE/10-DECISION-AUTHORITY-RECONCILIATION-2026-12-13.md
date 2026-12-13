# Wapsell — Decision Authority Reconciliation

**ID:** WPS-GOV-DECISION-AUTHORITY-001  
**Version:** 0.1  
**Status:** DRAFT — GOVERNANCE OWNER REVIEW REQUIRED  
**Reconciliation date:** 2026-12-13  
**Baseline:** `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`

## 1. Purpose

Reconcile the current decision authority, approval status and implementation boundaries without silently rewriting historical records. This document is an index and interpretation aid. It does not create Owner decisions or approve any existing governance policy.

## 2. Approved precedence — ISS-08 / OR-B2-023

The only explicitly approved documentary precedence is:

`OWNER RULING → DECISION REGISTER → CANONICAL SPEC → TO-BE → AUDIT (evidence only) → WORKSHOP / PREPARATION → HISTORICAL`.

Rules:
- A later Owner Ruling prevails over an earlier ruling only within the scope it explicitly changes.
- A derived document does not gain authority merely because it is newer, merged or referenced by code.
- Audits provide evidence; they do not create product decisions.
- Workshop material is discovery input and candidate requirements, not normative authority (OR-B2-022).
- Contradictions are recorded; they are not silently resolved.

**Explicit unresolved item:** OR-B2-023 left the exact normative placement of Requirements, Specialized Specs, Contracts and AS-IS open. Do not extend the precedence list to include them without a new Owner ruling. AS-IS is evidence of observed behavior, not target approval.

## 3. Decision and authorization matrix

| Authority / artifact | Current status | Scope | Does not imply |
|---|---|---|---|
| ISS-08 / OR-B2-023 | OWNER-RULED | Documentary precedence | Approval of the seven legacy Governance documents |
| OR-B4-001 / OR-B4-005 | OWNER-RULED | General SPEC v0.5 approved; incremental implementation through reviewed/tested PRs and required gates; specialized specs subordinate and reconciled | Blanket approval of every specialized draft, migration, destructive change or production cutover |
| OR-B4-043 | OWNER-RULED — direction | Prepare General SPEC v0.6 and TO-BE by domain; fiscal after MVP | Approval of the v0.6 text itself |
| AUTH-ARCH-OWNER-APPROVAL (2026-11-04) | APPROVED architectural direction | AUTH-01…12 | Independent authorization for code/schema/migrations; later OR-B4-001 refines the general incremental implementation boundary |
| Phase 3 Payments/Cash/AR selections (2026-12-03) | OWNER selections recorded | 15 functional options and 12 technical option selections | Approval of the consolidated technical contract, schema/API implementation, provider activation, financial data correction or production execution |
| D1 — Process Platform amendment | PROPOSED — OWNER APPROVAL REQUIRED | E-1/E-2 schema and scope amendment | Schema migrations, code, data correction or deployment |
| D1 §4.4 tenant naming direction | Owner direction recorded inside D1 | Target naming `businessId` and gradual replacement of `empresaId` | Approval of all D1 amendment clauses or a destructive rename/cutover |
| D2 — BPMN runtime spec | DRAFT FOR APPROVAL | Proposed runtime engine architecture | Runtime engine code, tables, migrations, contracts or activation |
| D3 — process controls plan | Incorporated in main; eight Owner selections recorded in §8 | Thresholds, signature, ProcessCheckRun concept, read-only baseline, SHADOW fallback, AR direction, ordering principle, historical Order exception | Code/schema implementation; D3 itself requires a separate PR and approval per step |
| F1 — process map | DRAFT FOR REVIEW | AS-IS inventory and proposed correction order | Approved TO-BE or implementation authorization |

## 4. Process Platform — reconciliation points

### 4.1 D1

The amendment remains pending Owner approval. A separate `businessId` naming direction is recorded in D1 §4.4; do not conflate that narrow direction with approval of E-1/E-2. The current code and migration history must be reconciled against the latest baseline before any implementation claim.

### 4.2 D2

The BPMN runtime design remains a draft. The design-time editor and `DevProceso` / `DevProcesoVersion` models do not establish that a runtime engine exists.

### 4.3 D3

D3 §8 has eight numbered decisions, but its introduction says six. The mismatch must be corrected. D3 item 7 approves the principle that the tenant-column rename precedes the engine; its proposed phase interpretation is explicitly “a confirmar”. D3 item 8 accepts six historical delivered Orders as historical and requires INV-1 to monitor only new Orders; code/CLI implementation remains to be verified.

### 4.4 D3 item register

See §14.2 of the [Decision Register](../03-DECISIONS/00-DECISION-REGISTER.md) for the individual eight selections, their limits and open technical details. Do not invent formal OR-B4 or D-series IDs for these selections without Owner approval.

## 5. Documentary defects to resolve

| ID | Finding | Treatment |
|---|---|---|
| GOV-01 | `00-DECISION-REGISTER.md` header still showed 2026-09-28 despite later rulings through 2026-12-03 | Updated header and added §14 on 2026-12-13 |
| GOV-02 | Register contains duplicated §11 AUTH-ARCH summary | Preserve both as historical evidence for now; deduplicate only through reviewed change |
| GOV-03 | D3 introduction says six decisions; §8 lists eight | Open documentary correction |
| GOV-04 | D1/D2/F1 cite baseline `669ee89c`, older than the current baseline used for this reconciliation | Revalidate all code references before implementation |
| GOV-05 | Governance docs `00-DOCUMENT-GOVERNANCE`, `01-SOURCE-OF-TRUTH`, `02-EVIDENCE-POLICY`, `03-CONFLICT-RESOLUTION`, `04-VERSIONING`, `05-NAMING-CONVENTIONS`, `06-DOCUMENTATION-PROTOCOL` remain PROPOSED | Do not mark approved without explicit Owner approval |

## 6. Reconciliation rules going forward

1. Record each Owner decision in its verbatim source artifact and index it in the Decision Register.
2. Give each decision a stable ID only when the Owner-approved naming process permits it.
3. Record the exact scope, date, source, superseded rule, open implementation details and authorization boundary.
4. Keep documentary status, normative authority, implementation status and execution evidence as separate fields.
5. Do not use PR merge, code presence, a draft heading or an audit recommendation as proof of Owner approval.
6. When a later decision changes a prior one, add a scoped supersession note; do not erase historical text.
7. Revalidate baselines and line references before using an older AS-IS or audit for implementation.

## 7. Required next actions

- Owner: explicitly approve or reject D1 E-1/E-2.
- Owner: approve, amend or defer D2.
- Documentation owner: correct the D3 six/eight count and clarify item 7 phase boundaries.
- Engineering: reconcile the T-12 migration PR history and D3 historical Order exception against current code and CLI behavior.
- Documentation owner: complete the Decision Register coverage audit for rulings after 2026-12-03 and verify all links.

**Boundary:** this document is DRAFT. It records no new Owner ruling, schema authorization, implementation authorization or production approval.
