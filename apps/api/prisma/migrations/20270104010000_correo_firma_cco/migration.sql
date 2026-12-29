-- SSD-MAIL-001 v0.4 (Owner 2026-12-29): a signature per platform mailbox and blind copies on sent
-- mail. EXPAND only: two new nullable columns on platform-level tables (no business column, no
-- RLS, revoked from wapsell_app). Rollback = DROP both columns.

-- AlterTable
ALTER TABLE "CorreoPlataformaBuzon" ADD COLUMN "firma" TEXT;

-- AlterTable
ALTER TABLE "CorreoPlataformaMensaje" ADD COLUMN "cco" JSONB;
