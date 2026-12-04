# DEPRECATED — CI/CD Setup Guide

This guide described an earlier PM2-based host setup and is not valid for the current Docker/Compose deployment. It included obsolete directory paths, runtime assumptions and example server IP addresses.

Use the current [CI/CD Operations Runbook](../../docs/engineering/CI-CD-OPERATIONS.md). It documents the active GitHub Actions secrets by name, the `production` environment, the current Hetzner topology, API/web deployment scripts, backup schedule and known recovery limitations.

Do not reuse the old PM2 setup, old deployment scripts, or host values from this guide. Production host configuration must be verified in GitHub repository/environment settings and on the approved Hetzner host.
