# CI/CD Operations Runbook

**Last reviewed:** 2026-12-13  
**Repository:** `fmonfasani/otrarondamas`

## Source of truth

- Workflow definitions: `.github/workflows/`
- Deployment gate helper: `.github/scripts/gh-api.sh`
- API deployment: `scripts/deploy-docker.sh`
- Web deployment: `scripts/deploy-web.sh`
- Full engineering assessment: [CI/CD Reengineering Audit](./CI-CD-REENGINEERING-AUDIT.md)

Do not use legacy PM2 deployment instructions or hardcoded server IP addresses from older documents. The active production deployment is Docker/Compose based.

## Pull request validation

The required PR status checks on `main` are currently documented as:

- `Lint and Type Check`
- `api-verification`
- `b3-tenant-isolation`
- `test (22)`

SonarCloud's `SonarCloud Code Analysis` check is currently not listed among those branch-protection contexts. It is being added as an exact-SHA release gate in `deploy.yml`; repository branch protection should also be updated to require it for PRs, after confirming the SonarCloud analysis is reliably produced for every PR.

The Phase 1 consolidation keeps the required `Lint and Type Check` context and makes it aggregate API lint/typecheck, CI helper verification, and Remix typecheck/lint/tests/build when Remix files or the related workflow change. The frontend dependency audit is visible in PR validation with a warning, while the deployment workflow enforces the same audit as a hard gate.

B3 is required for every PR. On pushes to `main`, B3 runs only when its scoped paths change. B4 runs on PRs and pushes to `main`; it executes shadow and enforce modes in three shards each. The shadow aggregate is required today; enforce is visible but not required until the authorization cut-over decision is approved.

## Production deployment flow

The `Deploy to Hetzner` workflow:

1. Starts after B4 completes successfully on `main`, or from a manual dispatch on `main`.
2. Validates the exact 40-character commit SHA and checks out that SHA in the unprivileged gate job.
3. Verifies B4, requires the `SonarCloud Code Analysis` Quality Gate to pass for the exact deployment SHA, and checks B3 for commits that touch B3-scoped files.
4. Packages the deployment scripts from that exact commit as an artifact and verifies their SHA-256 before the privileged job uses them.
5. Runs API lint/typecheck, API build, API unit tests, dependency audit and Remix quality/security checks.
6. Uses the protected GitHub environment named `production`.
7. Connects to Hetzner over SSH and runs the API deployment before the web deployment.

A manual dispatch must target `main`; it does not bypass B3/B4.

## Production topology referenced by the deployment scripts

The scripts currently describe this runtime:

| Component | Runtime |
|---|---|
| API container | `wapsell-api` |
| API Compose service | `api` |
| Web container | `wapsell-web` |
| Compose directory | `/opt/wapsell` |
| Compose file | `docker-compose.wapsell.core.yml` |
| API health endpoint | `http://localhost:3000/health` inside the container |
| Web internal health endpoint | `/api/health` |
| Web login preflight | `/es/auth/login` |
| Public web URL | `https://app.wapsell.com` |

The host is shared with other products. Deployment scripts are scoped to Wapsell containers/images and should not be broadened without reviewing host impact.

## Deployment safety behavior

### API

- The script checks out the requested SHA and builds the API runtime and migration/builder images on the host.
- Prisma migrations run using the configured migration owner role.
- If migration history is absent, the script verifies the live schema before recording the baseline.
- A database dump is created before pending migrations are applied.
- The candidate image is booted in an isolated container and checked before the production swap.
- The previous API image is retained and restored if the new container does not become healthy.

### Web

- The script checks out the same SHA and builds the Remix image on the host.
- The candidate container is checked before the live container is replaced.
- The previous web image is retained and restored if the new container does not become healthy.

### Known limitations

- API and web rollback are component-level, not a coordinated release rollback. A web failure after a successful API deployment can leave mixed versions.
- The web swap removes the old container before starting the new one; a short interruption is possible.
- Health checks are currently internal to the host/container. An independent external smoke-test job is not yet part of the release.
- Images are built on Hetzner. GHCR and immutable image-digest promotion are planned, not implemented.
- Database rollback is separate from application rollback. Do not attempt a database restore without an approved recovery plan.

## Required GitHub Actions secrets

The deployment workflow references:

- `HETZNER_HOST`
- `HETZNER_USER`
- `HETZNER_SSH_KEY`
- `HETZNER_SSH_PORT`
- `SLACK_WEBHOOK` (optional deployment notifications)

The production backup workflow also references `SLACK_WEBHOOK_OPS` (optional notifications).

Never put secret values, private keys, host IPs, or database credentials in this document or in workflow logs.

The GitHub environment `production` is used by the deployment job. Verify its required reviewers and protection rules in repository Settings before changing release governance.

## Production PostgreSQL backups

The backup workflow runs:

- Daily at 02:00 UTC.
- Weekly isolated restore drill at 04:00 UTC on Sunday.
- Manually through `workflow_dispatch`, with restore verification enabled by default.

It writes custom-format dumps under `/opt/wapsell/backups/production`, validates the archive catalog and checksum, and performs the scheduled restore drill in an isolated container with no network. Retention is 30 days for files created by this workflow.

## Incident response

1. Open the failed GitHub Actions run and identify the failing job and exact SHA.
2. Check whether the failure is a code/test failure, GitHub API/authentication issue, runner/database issue, SSH issue, migration issue, or container health issue.
3. Do not rerun a failed production deployment blindly. First determine whether API, web, or both changed on the host.
4. For migration failures, inspect the migration output and verify the pre-migration backup before any recovery action.
5. If the automatic component rollback reports that the previous container did not become healthy, stop automated retries and use the approved host recovery procedure.
6. Record the commit SHA, deployed image tags, workflow run, health state and any manual recovery.

## Planned operational improvements

- Build images once in GitHub Actions and deploy immutable GHCR digests.
- Pin the Hetzner SSH host key instead of relying only on runtime `ssh-keyscan`.
- Add external smoke tests after both components deploy.
- Implement a coordinated API/web release rollback policy.
- Record release metadata and measured CI/deploy durations.
