-- SSD-CAT-COMBO-001 BR-COMBO-018 (Owner 2027-01-01): a combo is in the store only when it is
-- published. Combos already made were in the store, so they stay published.

-- AlterTable
ALTER TABLE "Combo" ADD COLUMN "publicado" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Combo" SET "publicado" = true WHERE "estado" <> 'TERMINADO';
