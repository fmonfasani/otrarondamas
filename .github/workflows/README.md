# DEPRECATED — CI/CD Workflow Documentation

This document described an earlier PM2-based deployment model and is no longer an operational source of truth. It referenced deployment scripts and example host addresses that do not describe the current Docker/Compose deployment.

Use instead:

- [Current CI/CD Operations Runbook](../../docs/engineering/CI-CD-OPERATIONS.md)
- [CI/CD Reengineering Audit and Roadmap](../../docs/engineering/CI-CD-REENGINEERING-AUDIT.md)

The active deployment workflow is `deploy.yml`. It runs after successful B4 validation on `main` (or a manual dispatch from `main`), verifies applicable B3, runs release quality gates, and invokes `scripts/deploy-docker.sh` followed by `scripts/deploy-web.sh`.

Do not follow the old PM2 commands, old script names, or hardcoded IP examples previously contained in this file.
