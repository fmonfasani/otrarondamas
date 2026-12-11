-- 7A (Owner, 2026-12-11): store customer accounts created with email + password confirm the
-- email before they can sign in. One pending link per account (hash only; the link itself is
-- never stored). Existing accounts are treated as confirmed so no real customer is locked out.
ALTER TABLE "Cliente" ADD COLUMN "emailVerificadoAt" TIMESTAMP(3);
ALTER TABLE "Cliente" ADD COLUMN "emailTokenHash" TEXT;
ALTER TABLE "Cliente" ADD COLUMN "emailTokenVenceAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Cliente_emailTokenHash_key" ON "Cliente"("emailTokenHash");

UPDATE "Cliente" SET "emailVerificadoAt" = "createdAt";
