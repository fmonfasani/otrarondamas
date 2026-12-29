-- SSD-MAIL-001 v0.5 (Owner 2026-12-29: «Seguir con fase 2»): drafts, undo send and scheduled send
-- for the platform mail. EXPAND only: three enum values, one nullable column and one index on a
-- platform-level table (no business column, no RLS, revoked from wapsell_app). No row changes.
--
-- Rollback: DROP the index and the column. The enum values stay (PostgreSQL cannot drop them); no
-- row uses them until the API does.

-- AlterEnum
ALTER TYPE "CorreoPlataformaEstado" ADD VALUE IF NOT EXISTS 'BORRADOR';
ALTER TYPE "CorreoPlataformaEstado" ADD VALUE IF NOT EXISTS 'PROGRAMADO';
ALTER TYPE "CorreoPlataformaEstado" ADD VALUE IF NOT EXISTS 'ENVIANDO';

-- AlterTable
ALTER TABLE "CorreoPlataformaMensaje" ADD COLUMN "programadoPara" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "CorreoPlataformaMensaje_estado_programadoPara_idx" ON "CorreoPlataformaMensaje"("estado", "programadoPara");
