# DEPRECATED — Historical CI/CD Implementation Summary

This file records the initial October 2026 PM2-based implementation. It is retained only as historical context. Its workflow triggers, file inventory, server examples, deployment commands and “production ready” claims no longer describe the active system.

Current sources of truth:

- [CI/CD Operations Runbook](../../docs/engineering/CI-CD-OPERATIONS.md)
- [CI/CD Reengineering Audit](../../docs/engineering/CI-CD-REENGINEERING-AUDIT.md)

The active deployment uses Docker/Compose, `scripts/deploy-docker.sh` and `scripts/deploy-web.sh`. Do not use the legacy PM2 instructions or hardcoded IP examples from this historical document.
