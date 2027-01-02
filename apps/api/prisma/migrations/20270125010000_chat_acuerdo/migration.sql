-- SSD-COL-001 D-COL-09 A (Owner 2026-12-17) — one chat per agreement between a business and a
-- creator (entityId = the agreement's id). Only a new value: no existing row changes.
--
-- Two files: Postgres cannot use a new enum value in the same transaction that adds it, so the
-- index that mentions it lives in 20270125010100.
--
-- Rollback: drop that index. The enum value cannot be removed; it stays unused.
ALTER TYPE "MessagingAssociationType" ADD VALUE 'CAMPAIGN_AGREEMENT';
