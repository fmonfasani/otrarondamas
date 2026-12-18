-- SSD-CRE-001 D-CRE-03 B (Owner 2026-12-18, option A): a person of the Wapsell Red (a creator)
-- reacts to messages with their own identity, like they already star, vote and write
-- (20261218070000). The column is new and nullable: no existing row changes. RLS by
-- app.business_id is unchanged; the API checks the person takes part in the conversation.
--
-- Rollback: drop the CHECK, the FK, the unique index and the column; restore Reaction_one_owner as
-- CHECK (("userId" IS NULL) <> ("customerId" IS NULL)) (only if no person-of-the-Red rows exist).

-- AlterTable
ALTER TABLE "Reaction" ADD COLUMN     "externalUserId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Reaction_messageId_externalUserId_key" ON "Reaction"("messageId", "externalUserId");

-- AddForeignKey
ALTER TABLE "Reaction" ADD CONSTRAINT "Reaction_externalUserId_fkey" FOREIGN KEY ("externalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- The rule that said «exactly one of two» now says «exactly one of three».
ALTER TABLE "Reaction" DROP CONSTRAINT "Reaction_one_owner";
ALTER TABLE "Reaction" ADD CONSTRAINT "Reaction_one_owner"
  CHECK (num_nonnulls("userId", "customerId", "externalUserId") = 1);
