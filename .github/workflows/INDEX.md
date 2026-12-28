# CI/CD Documentation Index

The current CI/CD implementation is Docker/Compose based and deploys Wapsell to Hetzner. Use the following documents as the source of truth.

## Current documentation

- [CI/CD Operations Runbook](../../docs/engineering/CI-CD-OPERATIONS.md) — current workflows, required checks, deployment sequence, runtime topology, secrets and incident response.
- [CI/CD Reengineering Audit](../../docs/engineering/CI-CD-REENGINEERING-AUDIT.md) — evidence-based assessment, risks, decisions and phased roadmap.

## Workflow inventory

| Workflow | Purpose |
|---|---|
| `b3-tenant-isolation-candidate.yml` | Required tenant-isolation candidate tests |
| `b4-verification.yml` | API build, database-role/migration verification, shadow/enforce unit and integration suites |
| `lint.yml` | Required aggregate for API quality, CI helper tests and conditional Remix quality |
| `test.yml` | Required Node 22 Jest test check |
| `deploy.yml` | Exact-SHA pre-deployment gates and Hetzner deployment |
| `post-merge-verification.yml` | Nightly/manual full API regression |
| `backup.yml` | Production PostgreSQL backup and isolated restore drill |
| `process-check.yml` | Weekly read-only process integrity check on production (SPEC-PI-001 D-PI-01) |
| `ci-failure-diagnostic.yml` | Workflow failure log retrieval and classification |
| `wapsell-issue-autodev.yml` | Issue-driven development automation; not a release gate |

## Deployment implementation

- Gate helpers: `.github/scripts/gh-api.sh`
- API deployment: `scripts/deploy-docker.sh`
- Web deployment: `scripts/deploy-web.sh`

## Historical documentation

The older `README.md`, `QUICK_REFERENCE.md`, `SETUP_GUIDE.md`, and `CI-CD-IMPLEMENTATION-SUMMARY.md` described an earlier PM2-based deployment and contain obsolete paths, triggers and example host addresses. They have been replaced with deprecation notices. Do not use their previous instructions.

## Operational invariants

- Never deploy a commit that has not passed the required gates.
- B3 and B4 remain required; do not weaken coverage to reduce runtime.
- Deploy the exact validated commit SHA.
- Do not run production migrations or manual deployments without an approved release plan.
- Keep production secrets out of the repository and logs.
