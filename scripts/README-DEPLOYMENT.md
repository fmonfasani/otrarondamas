# DEPRECATED — Legacy Deployment Instructions

This document described an earlier deployment layout and references a script named `deployment-hetzner.sh`, PM2, and example host addresses. Those instructions do not describe the current production deployment.

Use the current [CI/CD Operations Runbook](../docs/engineering/CI-CD-OPERATIONS.md) for the active Docker/Compose topology, GitHub Actions workflow, required secrets, backup schedule and recovery limitations.

The current deployment scripts are:

- `scripts/deploy-docker.sh` — API build, migration and container rollout.
- `scripts/deploy-web.sh` — Remix web build and container rollout.

Do not execute commands from the previous version of this file.
