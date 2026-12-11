-- Profile photos (Owner, 2026-12-11): a stored copy of the person's photo (from Google or
-- uploaded), whether they chose it, and the Google link it came from. Nullable / defaulted:
-- existing rows are untouched.
ALTER TABLE "User" ADD COLUMN "fotoKey" TEXT;
ALTER TABLE "User" ADD COLUMN "fotoPropia" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "fotoOrigenUrl" TEXT;

ALTER TABLE "Comprador" ADD COLUMN "fotoKey" TEXT;
ALTER TABLE "Comprador" ADD COLUMN "fotoPropia" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Comprador" ADD COLUMN "fotoOrigenUrl" TEXT;
