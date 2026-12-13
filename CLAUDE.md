# Wapsell / Otra Ronda Más — Engineering Entry Point

## Repository context
This repository contains the operational ERP/POS for **Otra Ronda Más** and the target product documentation for **Wapsell**. They are related, but not interchangeable:
- Runtime behavior: inspect current code, schema, tests, workflows and deployment artifacts.
- Product direction and approved scope: `docs/WAPSELL-DOCUMENTATION/`.
- Operational engineering procedures: `docs/engineering/` and the active `.github/workflows/`.
- Historical and legacy material: use only as evidence, never as current authority without reconciliation.

## Context loading — progressive, not exhaustive
1. Read this file.
2. Read [Wapsell documentation index](docs/WAPSELL-DOCUMENTATION/README.md).
3. For a Wapsell design or implementation task, read [Operating Model](docs/WAPSELL-DOCUMENTATION/00-GOVERNANCE/07-OPERATING-MODEL.md) and only the relevant domain/process documents.
4. Read [Target Architecture Map](docs/WAPSELL-DOCUMENTATION/07-DESIGN/ARCHITECTURE/08-TARGET-ARCHITECTURE-MAP-v0.1.md) only for architecture or cross-domain changes.
5. Read the [Implementation Contract](docs/WAPSELL-DOCUMENTATION/00-GOVERNANCE/08-IMPLEMENTATION-CONTRACT.md) and [Quality Gates](docs/WAPSELL-DOCUMENTATION/00-GOVERNANCE/09-QUALITY-GATES.md) for code changes.
6. Load `.claude/MASTER-INSTRUCTIONS.md`, agent definitions or skills only when the task requires their specialized workflow.

Do not read all documentation folders by default. Resolve references by ID and load only the source files needed for the task.

## Source-of-truth and evidence
- Current behavior is established by code, schema, executable tests and observed execution; distinguish these evidence types.
- Product requirements and target behavior are governed by Owner rulings, the Decision Register and approved canonical specifications.
- Keep AS-IS, TO-BE, implementation status and authorization status separate.
- A merged document, PR or implementation does not automatically mean a requirement, design or deployment was approved.
- Never silently resolve conflicts or infer approval. Record the conflict and request the relevant decision.
- Cite exact paths, symbols, test names, commit SHAs and CI runs when making technical claims.

## Change protocol
1. Inspect branch, HEAD, upstream, working tree and existing diffs before editing.
2. Identify the business capability, domain owner, process, affected modules and dependencies.
3. Complete the Implementation Contract; mark non-applicable dimensions with a reason.
4. Reuse existing transversal capabilities. Do not create duplicate auth, tenancy, permissions, audit, event, integration, notification or observability mechanisms.
5. Implement only the authorized scope. Keep domain rules inside their owning domain.
6. Run applicable quality gates; distinguish tests defined from tests actually executed.
7. Inspect the final diff and update traceability/evidence.
8. Report remaining decisions, risks and unverified behavior.

## Mandatory safety boundaries
- Preserve pre-existing user work. Never reset, clean, overwrite or discard unrelated changes.
- Do not modify production data, execute shared-environment migrations, deploy, merge or release without explicit authorization.
- Do not commit or push unless the task explicitly authorizes that delivery step.
- Never expose secrets, tokens, credentials or environment-variable values.
- Stop and escalate when a change crosses an unresolved business, data, security, tenancy or architecture decision.

## Completion report
State the result, branch/commit/PR, exact tests and CI evidence, remaining blockers and the next required decision. Never claim a check passed unless its result is available.
