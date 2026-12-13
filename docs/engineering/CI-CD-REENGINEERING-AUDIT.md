# CI/CD Reengineering Audit

**Snapshot:** 2026-12-04  
**Audited baseline:** `main` at `f0b68c1872532efae5d9f4d72b9f99ced894171e`  
**Scope:** GitHub Actions, GitHub API gate helpers, Docker deployment scripts, branch protection, backup/rollback, CI documentation.  
**Production actions:** Read-only audit. No deployment, migration, database mutation, or production host access was performed.

## Executive summary

The recurring B3 404 was caused by the GitHub CLI request method, not by missing B3 executions. `gh api PATH -f key=value` defaults to POST. The deploy gate used it for read endpoints, so GitHub returned 404 even when the expected runs and content existed. PR #384 changed the endpoint but retained the implicit POST. PR #385 fixed the root cause by forcing GET in a shared helper and adding real-API tests.

The pipeline now has a reliable direction, but the broader delivery system still has material duplication, incomplete pre-merge enforcement for frontend quality, outdated operational documentation, and a build/deploy architecture that rebuilds images on the production host.

## Evidence and current state

### Recent CI changes

| PR | Change | Result |
|---|---|---|
| #383 | Stabilized lint, type checks, B3/B4 and related CI behavior | Merged as `14b5124d9ff892e476d1abe5ae84f89fbcb1696b` |
| #384 | Switched B3/B4 discovery to the repository Actions runs collection | Merged as `d7c1eaf8962baaa6922e238ce7ddfe0e8d00c382`; did not fix the HTTP method |
| #385 | Forced GET, added typed API errors/retries, exact-SHA run selection, script artifact hash verification and helper tests | Merged as `f0b68c1872532efae5d9f4d72b9f99ced894171e` |

PR #385's pull-request checks completed successfully:

- B3: run `47260206322`
- B4: run `47260206421`
- Jest: run `47260206470`
- Lint and Type Check: run `47260206405`
- CI scripts self-test: run `47260206315`

The post-merge B4 push run for baseline commit `f0b68c1` was run `47337383754` and completed successfully across all six shadow/enforce shards, including both aggregation jobs.

The resulting deployment workflow run was `47338633629`. Its exact-SHA gate, API lint/typecheck, API build, API unit tests and Remix quality checks passed. The dependency security audit failed, so the deploy job was skipped. No production deployment occurred. The audit reported **26 vulnerabilities: 13 moderate, 12 high and 1 critical**. Findings included `cross-spawn` (critical), `engine.io`, `lodash`, `minimatch` and `ws` (high), plus `esbuild`, `glob`, `qs` and `uuid` (moderate). Several are fixable with non-forced `npm audit fix`; the reported `uuid` and `ws` fixes require force/breaking changes. Do not use `npm audit fix --force` to bypass compatibility review.

### Branch protection

The `main` branch is protected. The observed required status contexts are:

- `Lint and Type Check`
- `api-verification`
- `b3-tenant-isolation`
- `test (22)`

The B4 workflow also produces `api-verification (enforce)`, but that context is **not currently required** by branch protection. The workflow itself describes enforce as “not required yet”. This is an authorization cut-over decision and must not be changed silently.

Before this reengineering change, Remix CI and the GitHub API helper self-test were separate workflows and were not among the required branch-protection contexts. The Phase 1 change consolidates those checks under the existing required `Lint and Type Check` status without changing the required context name.

## AS-IS architecture

### Workflow inventory

| Workflow | Trigger / role | Notes |
|---|---|---|
| B3 Tenant Isolation Candidate | Every PR to main; path-filtered pushes to main/candidate branches | Dedicated tenant and relation integration candidates |
| B4 Verification Infrastructure | PRs and pushes to main; 3 shards in shadow and 3 in enforce | Builds API, creates DB roles, validates migrations, runs unit/integration suites |
| Lint and Type Check | PRs to main/develop | API lint and TypeScript; required status |
| Jest Tests | PRs to main | Node 22 unit suite; required status `test (22)` |
| Remix Storefront CI | Frontend-path PRs | Previously path-filtered and not required by branch protection |
| CI scripts self-test | CI helper/deploy workflow PR changes | Previously separate and not required by branch protection |
| Deploy to Hetzner | Successful B4 workflow_run on main or manual dispatch from main | Verifies B4 and applicable B3, runs release quality jobs, then deploys |
| Post-Merge Verification | Nightly and manual | Full API regression; previously used Node 20 while primary CI uses Node 22 |
| CI Failure Diagnostic | Failed B3/B4/post-merge workflow_run or manual | Retrieves logs and classifies failure |
| Production PostgreSQL Backup | Daily, weekly restore drill, manual | Production dump, integrity checks and isolated restore test |
| Wapsell Issue Auto-Development | Issue event or manual | Development automation, not a release gate |

### Deployment gate

The current deploy gate:

1. Starts after B4 completes successfully on `main`, or from a manual dispatch on `main`.
2. Checks out the exact candidate SHA in an unprivileged job.
3. Confirms B4 and, when the changed paths require it, waits for the matching B3 push run.
4. Uses `.github/scripts/gh-api.sh` to force GET, distinguish 401/403/404/422, retry transient 429/5xx/network errors with capped exponential backoff and jitter, and select the newest matching run for the exact SHA, workflow path, event, branch and repository.
5. Packages deployment scripts as an artifact and verifies their SHA-256 before the privileged deployment job uses them.
6. Runs API lint/typecheck, API build, API unit tests, dependency audit and Remix quality checks.
7. Uses the protected `production` environment and SSH to deploy API and web to Hetzner.

This is substantially safer than the earlier implementation. The helper test is read-only and checks known B3/B4 runs, unknown SHA behavior, HTTP error classification, GET-with-query behavior and polling deadlines.

### Deployment scripts and runtime behavior

**API — `scripts/deploy-docker.sh`**

- Clones the repository on Hetzner and checks out the requested SHA.
- Builds the API runtime and builder images on the host.
- Applies Prisma migrations using the configured migration role.
- Verifies the live schema before a one-time baseline when migration history is absent.
- Creates a database backup when migration status indicates pending work.
- Boots the candidate image in an isolated container and checks `/health`.
- Swaps the API container and restores the previous image if the new container does not become healthy.

**Web — `scripts/deploy-web.sh`**

- Clones or reuses the requested SHA on Hetzner.
- Builds the Remix image on the host.
- Boots a candidate container and checks `/api/health` and the login route.
- Replaces the running web container and attempts to restore the previous image if the new one is unhealthy.

The scripts provide useful preflight checks and component-level rollback. However:

- API and web are deployed sequentially and independently. If API succeeds and web fails, the API can remain on the new version while web is rolled back. There is no coordinated release rollback.
- The web script removes the current container before starting the replacement, so a short interruption is possible during the swap.
- Health checks are performed from inside the host/container. There is no independent external smoke-test job after the release.
- Images are built on Hetzner from a Git checkout. CI also builds API and web for validation, so the release path rebuilds code rather than promoting the exact tested image.
- No immutable registry digest is passed from CI to production. GHCR/build-once/deploy-many is not implemented.
- Database migration rollback is not equivalent to application rollback. Backups and forward-compatible migration policy remain important.
- SSH host verification uses `ssh-keyscan` at deployment time; a pre-approved host-key fingerprint/known-hosts value should be considered instead of trusting the key observed during the run.

## Findings and priorities

### P0 — Resolved in PR #385; verify post-merge

**GitHub API read requests were sent as POST.**  
The old gate used `gh api PATH -f ...` without `--method GET`. The new `gh_get` helper forces GET and reports error classes instead of turning every failure into `missing`. PR #385 also added a real-API self-test. The post-merge B4 run and deploy gate were verified: B4 passed, the exact-SHA gate passed, and the deployment stopped only at the dependency security audit.

### P1 — Required frontend and CI-helper checks

Before Phase 1, Remix quality and CI helper tests ran in separate workflows that were not required branch-protection contexts. A failed helper self-test could therefore be visible without blocking a merge. Frontend CI also used `npm install` and cached against `package.json`, rather than using the lockfile reproducibly.

**Phase 1 change:** fold API lint/typecheck, CI helper self-test, and path-aware Remix functional quality (typecheck, lint, tests and build) into one workflow whose final aggregator retains the existing required check name `Lint and Type Check`. Use `npm ci` and the frontend lockfile. The frontend audit is surfaced with vulnerability counts in PR validation, but it is not part of the required quality aggregate while the existing dependency baseline is remediated. The same audit remains a hard gate in the deployment workflow.

### P1 — Dependency security coverage

The deployment security job runs root-level `npm audit`. The Remix app is not a root workspace, and the frontend quality job previously disabled install-time audit without running a separate frontend audit.

**Phase 1 change:** run the Remix audit in PR validation and report its counts/warnings; run it again as a hard gate in the deployment quality job. The root workspace audit also remains a hard deployment gate. This preserves production protection without making the CI-consolidation PR impossible to merge solely because of pre-existing dependency debt.

### P1 — Deployment artifact provenance and repeat builds

The API and web are built in CI for quality, then rebuilt on Hetzner. The release does not identify an immutable image digest.

**Target:** build each runtime image once in CI, publish to GHCR, record SHA and digest, and deploy by digest. The API migration/builder image must also be represented explicitly. Hetzner should pull the already-validated image rather than clone and compile the source.

This requires a registry authentication/visibility decision and a secure read credential for the production host. Do not assume a GHCR token or package configuration exists.

### P1 — Partial-release and rollback behavior

API and web have individual rollback logic, but not a coordinated release transaction. A web failure after a successful API swap can leave mixed versions.

**Target:** define compatibility rules, release ordering, external smoke criteria and a coordinated rollback policy. Do not automate database rollback without a migration-specific recovery plan.

### P1 — Required enforce gate decision

B4's enforce aggregator currently runs but is not required. Decide whether the canonical authorization matrix is ready to become a required status check. Review recent enforce results and the authorization cut-over criteria before changing branch protection.

### P1 — Documentation drift

Several documents under `.github/workflows/` and `scripts/README-DEPLOYMENT.md` describe an older PM2 deployment model, scripts that are no longer the active deploy path, obsolete workflow triggers, and hardcoded example IP addresses. They conflict with the current Docker/Compose deployment scripts and can mislead an operator.

These documents must be replaced with a single current runbook and clear deprecation notices. Do not copy their old host/IP values into new instructions.

### P2 — CI duplication and runtime

- B3 runs a dedicated subset of integration tests that is also included in B4's all-integration discovery. Keep both gates until coverage and ownership are deliberately reconciled.
- B4 runs unit tests in shadow and enforce; the separate required Jest workflow also runs the default unit suite. Measure before removing any of these checks.
- The deploy workflow repeats API lint/build/unit tests after B4, and then the host rebuilds images again. The build-once design is the main opportunity to remove redundant work safely.
- B4 uses six parallel jobs (two authorization modes × three shards). This is intentional coverage, not automatically waste.
- Existing CI metrics tooling is a static inventory/estimator, not a reliable measurement of GitHub Actions run duration or runner consumption. Its quoted heredoc also leaves shell substitutions in the generated summary literal. Replace it with actual Actions run/job timing data before claiming savings.

### P2 — Workflow hardening

- B3 previously had no explicit job timeout or token permission boundary. Phase 1 adds a 20-minute timeout and `contents: read`.
- B4 and the Jest workflow previously relied on default token permissions. Phase 1 sets read-only contents permission; Jest also gets concurrency cancellation.
- B4's aggregation jobs previously had no explicit timeout. Phase 1 adds a short timeout.
- The diagnostic workflow previously lacked `actions: read` while trying to retrieve workflow logs. Phase 1 grants the needed read permission and removes a no-op “auto-retry” job that did not actually retry.
- The nightly post-merge workflow used Node 20 while current CI uses Node 22. Phase 1 aligns it to Node 22 and adds a timeout.
- Some Actions are referenced by mutable major-version tags. Pin third-party and critical actions to reviewed commit SHAs in a separate hardening pass.

### P2 — B3 scope consistency

The B3 push path filter and the deploy gate's changed-file regex must describe the same scope. The previous lists omitted some API configuration/dependency inputs, such as root `package.json` and API test configuration outside the integration directory.

**Phase 1 change:** broaden B3 push detection to `apps/api/**`, root package/lock files, root TypeScript config and `.npmrc`; align the deploy gate's changed-file predicate with that scope. The gate continues to fail closed when GitHub's commit file list reaches its 300-file cap.

## Target architecture recommendation

Do not replace the working B3/B4 test model just to remove polling. Preserve B3 and B4 as independently visible required PR gates while measuring actual run durations.

For release delivery, move toward:

1. One validated source SHA.
2. Required CI gates and security checks for that SHA.
3. One API runtime image, one API migration/builder image and one Remix image built in CI.
4. Immutable GHCR digests and provenance/SBOM.
5. A release manifest linking commit SHA to all image digests.
6. A privileged deployment job that only pulls those digests and runs reviewed deployment scripts.
7. External smoke tests against the public application endpoints.
8. A release-level rollback that restores both API and web versions, with database recovery treated separately.
9. A release record containing SHA, image digests, deploy result, smoke-test result and rollback status.

The current event-driven `workflow_run` trigger plus exact-SHA helper is acceptable as an interim mechanism. Replacing it with `workflow_call` orchestration should be justified by measured latency or race conditions, not undertaken as another speculative rewrite.

## Phase plan

| Phase | Scope | Exit criteria |
|---|---|---|
| 0 — Gate stabilization | Correct GitHub API method, exact SHA run matching, B3/B4 verification | Main-commit B4 and applicable B3 pass; deploy gate resolves them without false 404 |
| 1 — CI consolidation and hardening | Required aggregate quality check, frontend audit, helper tests, permissions, timeouts, diagnostics, B3 scope | Existing required checks remain stable; all applicable sub-gates are included; PR CI passes |
| 2 — Immutable build artifacts | GHCR, build once/deploy many, image digest, provenance/SBOM | Production deploy consumes the exact CI-built digests |
| 3 — Release reliability | External smoke tests, coordinated rollout/rollback, migration recovery policy | Failure scenarios are tested in staging; production release can be traced and recovered |
| 4 — Observability and operations | Real CI metrics, release reporting, current runbook and troubleshooting | Timing/cost baseline and improvements are measured; docs match deployed behavior |

## Decisions that must remain explicit

1. Whether B4 enforce becomes required.
2. Whether GHCR packages are public or private and how Hetzner authenticates to pull.
3. Which public API health URL should be used for external smoke tests.
4. Whether a failed web rollout must automatically roll back the API too, and the compatibility policy that makes this safe.
5. Which SSH host-key fingerprint is the approved production host identity.
6. Who can approve the `production` GitHub environment. The current connector view does not expose its reviewer configuration.

## Phase 1 implementation under review

This audit is paired with a Phase 1 branch that:

- consolidates API lint/typecheck, CI helper self-tests and conditional Remix functional quality into the existing required `Lint and Type Check` check;
- uses `npm ci` and the frontend lockfile; surfaces frontend dependency audit findings in PRs and enforces them before deployment;
- aligns B3 path detection and the deployment gate's B3 applicability check;
- adds explicit least-privilege permissions and timeouts to B3, B4, and Jest;
- aligns nightly post-merge verification to Node 22;
- fixes the diagnostic workflow's missing Actions read permission and removes its no-op retry job.

No production deployment, database migration, or production host operation is part of this branch.


## Post-merge evidence — 2026-12-13

The documentation operating-model merge `25e8e819069e49ff2c36b29dd0f8c858ffcba6b8` triggered B4 on `main`. All six B4 shadow/enforce shards and both aggregation checks passed. The deployment workflow then completed API and web deployment to Hetzner.

The deployment job logs confirm:

- Prisma found 71 migrations and reported no pending migrations.
- The API candidate passed its isolated `/health` preflight and the live `wapsell-api` container reported `healthy`.
- The web candidate passed its `/api/health` and `/es/auth/login` preflights; the live `wapsell-web` container reported `healthy`.

The same commit had a failed SonarCloud check named `SonarCloud Code Analysis`. Its Quality Gate reported Reliability Rating on New Code below A (D) and Security Rating on New Code below A (E). The deployment workflow did not depend on or inspect this check, so deployment proceeded despite the failed SonarCloud Quality Gate.

### Corrective action

The deployment gate must require the SonarCloud check run with the exact candidate SHA and fail closed when it is missing, pending beyond the timeout, or concludes anything other than `success`. The GitHub token needs `checks: read` for this read-only verification. Branch protection should separately require the SonarCloud status context for PRs once its availability on every PR is confirmed.

The underlying SonarCloud issues remain to be inspected and remediated. Do not weaken the Reliability or Security Quality Gate thresholds to make the pipeline green. This is a release-control correction; it does not itself resolve the underlying code findings.
