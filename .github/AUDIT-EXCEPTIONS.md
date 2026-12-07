# Dependency audit policy and exceptions

Applies to the `security` and `security-report` jobs of `.github/workflows/deploy.yml`.

## Policy

| Scope | Threshold | Effect |
|---|---|---|
| Production dependencies (`npm audit --omit=dev`): what ships in the API image | moderate or higher | **Blocks the deploy** |
| Any dependency, build, test and lint tooling included (`npm audit`) | high or critical | **Blocks the deploy** |
| Any dependency | low or moderate | Reported by `security-report` (does not block); must be listed below |

A development dependency is not assumed harmless. Every exception states where the package runs (image build, CI test or lint, local only), whether it reaches the final image, and why it is not exploitable there. Every exception has a review date. On that date it is re-checked, and removed once the fix is available.

## Open exceptions

| Advisory | Package | Severity | Brought in by | Runs in | Reaches the API image | Why not exploitable here | Review by |
|---|---|---|---|---|---|---|---|
| GHSA-c6wh-w8c3-cv3g | `glob` 7.2.3 | moderate | jest 29 (`@jest/reporters`, `jest-config`, `jest-runtime`, `test-exclude`), `rimraf` (ESLint 8) | CI tests and lint | No (`npm ci --omit=dev`) | Needs attacker-controlled `ignore` patterns or a working directory containing braces. Patterns and paths come from this repository. | 2027-01-07 |
| GHSA-w5hq-g745-h8pq | `uuid` 9.0.1 | moderate | Storybook 8.6 (`packages/ui-kit`) | Local only (Storybook has no runner config) | No. The API depends on `uuid` ^14 and only calls `v4`. | Affects `v3`, `v5` and `v6` when a `buf` argument is passed. Storybook is not run in CI or in the image. | 2027-01-07 |
| GHSA-3924-r96c-gp9w | `minimatch` 11.0.9 | low | `@nestjs/cli` 12.0.15 (pins this version), ESLint | **Image build** (`nest build`), CI lint | No | `nest-cli.json` declares no asset globs, so matching only uses this repository's own patterns. Fixed in 11.0.10; waiting for `@nestjs/cli`. | 2027-01-07 |

Clearing these needs major upgrades: jest 30, ESLint 9 and Storybook 9 or later, or a `@nestjs/cli` release with `minimatch` ≥ 11.0.10. Each goes in its own PR.
