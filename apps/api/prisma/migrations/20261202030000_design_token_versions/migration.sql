-- DSM-WAPSELL-001 §12.1 (D-16, approved by the Owner 2026-12-02) — versions of the design token
-- values. Global and platform-level: no business column, so no RLS policy; wapsell_app has no
-- access (db-roles/grants.sql). Additive only.
-- Version 1 = the Baseline: the :root of wapsell.css as of this migration (same values the
-- bundle ships), published, never editable. Its hash equals BASELINE_HASH (design-tokens.registry.ts).

-- CreateEnum
CREATE TYPE "DesignTokenVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "DesignTokenVersion" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "DesignTokenVersionStatus" NOT NULL,
    "isBaseline" BOOLEAN NOT NULL DEFAULT false,
    "tokens" JSONB NOT NULL,
    "cssHash" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "DesignTokenVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesignTokenVersion_number_key" ON "DesignTokenVersion"("number");

-- At most one open draft and exactly one published version at a time (§9.3).
CREATE UNIQUE INDEX "DesignTokenVersion_one_draft" ON "DesignTokenVersion"("status") WHERE "status" = 'DRAFT';
CREATE UNIQUE INDEX "DesignTokenVersion_one_published" ON "DesignTokenVersion"("status") WHERE "status" = 'PUBLISHED';

-- Seed: version 1, the Baseline (84 tokens).
INSERT INTO "DesignTokenVersion" ("id", "number", "status", "isBaseline", "tokens", "cssHash", "note", "publishedAt")
VALUES ('dsm-baseline-v1', 1, 'PUBLISHED', true, '{"--action-primary":"#d97757","--action-secondary":"#6a9bcc","--text-primary":"#141413","--text-muted":"#b0aea5","--background-default":"#faf9f5","--surface-card":"#fffefd","--feedback-success":"#a8db85","--feedback-warning":"#f5e07a","--border-default":"#e8e4dc","--background-subtle":"#f3f1ec","--text-secondary":"color-mix(in oklch, #77746d 82%, #141413)","--action-primary-strong":"color-mix(in oklch, var(--action-primary) 70%, #141413)","--action-primary-600":"color-mix(in oklch, var(--action-primary) 76%, #141413)","--background-canvas":"var(--background-default)","--surface-default":"var(--surface-card)","--surface-raised":"var(--surface-card)","--surface-sunken":"var(--background-subtle)","--text-tertiary":"var(--text-secondary)","--text-disabled":"var(--text-muted)","--border-subtle":"color-mix(in oklch, var(--border-default) 50%, var(--surface-card))","--border-strong":"#77746d","--border-focus":"color-mix(in oklch, var(--action-secondary) 70%, #141413)","--on-action-primary":"var(--text-primary)","--action-primary-hover":"color-mix(in oklch, var(--action-primary) 92%, #141413)","--action-info-subtle":"var(--tone-blue-bg)","--action-danger-subtle":"var(--tone-red-bg)","--status-success-bg":"var(--tone-green-bg)","--status-success-fg":"var(--tone-green-fg)","--status-warning-bg":"var(--tone-yellow-bg)","--status-warning-fg":"var(--tone-yellow-fg)","--status-info-bg":"var(--tone-blue-bg)","--status-info-fg":"var(--tone-blue-fg)","--status-danger-bg":"var(--tone-red-bg)","--status-danger-fg":"var(--tone-red-fg)","--status-success-strong":"color-mix(in oklch, var(--tone-green-fg) 62%, #141413)","--label-gris-bg":"#eceff1","--label-gris-ink":"#37474f","--label-gris-dot":"#8a959b","--label-rojo-bg":"#fde3e1","--label-rojo-ink":"#9b1c16","--label-rojo-dot":"#e0453b","--label-naranja-bg":"#ffe8d4","--label-naranja-ink":"#8a4300","--label-naranja-dot":"#f07d1b","--label-amarillo-bg":"#fff3c4","--label-amarillo-ink":"#6b5200","--label-amarillo-dot":"#e5b300","--label-verde-bg":"#dcf3e2","--label-verde-ink":"#1b5e30","--label-verde-dot":"#2f9e55","--label-celeste-bg":"#dcf1fa","--label-celeste-ink":"#0b5470","--label-celeste-dot":"#26a3d4","--label-azul-bg":"#dfe8fd","--label-azul-ink":"#1d3f99","--label-azul-dot":"#3d6be0","--label-violeta-bg":"#ede3fb","--label-violeta-ink":"#5a2a99","--label-violeta-dot":"#8a4fd8","--tone-blue-bg":"#eaf2fb","--tone-blue-fg":"#3f7fc4","--tone-orange-bg":"#fdf1e3","--tone-orange-fg":"#e3963e","--tone-green-bg":"#eef7e8","--tone-green-fg":"#4f9a3a","--tone-red-bg":"#fcebe6","--tone-red-fg":"#d9573f","--tone-yellow-bg":"#fdf6dc","--tone-yellow-fg":"#b98a12","--space-0":"0px","--space-4":"4px","--space-8":"8px","--space-12":"12px","--space-16":"16px","--space-24":"24px","--space-32":"32px","--space-48":"48px","--radius-small":"6px","--radius-control":"10px","--radius-card":"14px","--radius-modal":"20px","--radius-pill":"28px","--radius-button":"999px","--font-sans":"''Inter'', ui-sans-serif, system-ui, -apple-system, ''Segoe UI'', sans-serif"}'::jsonb, 'f98392045b00bd1f', 'Baseline: valores actuales de wapsell.css', CURRENT_TIMESTAMP);
