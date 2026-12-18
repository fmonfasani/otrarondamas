-- SSD-CRE-001 D-CRE-03 (Owner 2026-12-17, option B: the whole chat): a person of the Wapsell Red
-- (a creator) takes part in a business's chat with a third identity, next to the team member
-- (Membership) and the store customer (Cliente). Every column is new and nullable: no existing row
-- changes. The rows stay the business's (RLS by app.business_id, unchanged); the API checks that
-- the person is a participant before acting in that business's lock.
--
-- Two files: Postgres cannot use a new enum value in the same transaction that adds it, so the
-- rules that mention 'CREATOR' live in 20261218070100.
--
-- Rollback (both files): drop the columns, indexes, FKs and CHECKs below, restore the old
-- PollVote_one_voter / ScheduledMessage_one_author CHECKs and NOT NULL on MessageStar.userId and
-- ConversationPreference.userId (only if no person-of-the-Red rows exist). The enum value
-- 'CREATOR' cannot be removed; it stays unused.

-- AlterEnum
ALTER TYPE "MessagingAssociationType" ADD VALUE 'CREATOR';

-- AlterTable
ALTER TABLE "ConversationParticipant" ADD COLUMN     "externalUserId" TEXT;

-- AlterTable
ALTER TABLE "ConversationPreference" ADD COLUMN     "externalUserId" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "authorExternalUserId" TEXT;

-- AlterTable
ALTER TABLE "MessageReadReceipt" ADD COLUMN     "externalUserId" TEXT;

-- AlterTable
ALTER TABLE "MessageStar" ADD COLUMN     "externalUserId" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PollVote" ADD COLUMN     "voterExternalUserId" TEXT;

-- AlterTable
ALTER TABLE "ScheduledMessage" ADD COLUMN     "authorExternalUserId" TEXT;

-- CreateIndex
CREATE INDEX "ConversationParticipant_externalUserId_idx" ON "ConversationParticipant"("externalUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationPreference_conversationId_externalUserId_key" ON "ConversationPreference"("conversationId", "externalUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Message_conversationId_clientMessageId_authorExternalUserId_key" ON "Message"("conversationId", "clientMessageId", "authorExternalUserId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageReadReceipt_messageId_externalUserId_key" ON "MessageReadReceipt"("messageId", "externalUserId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageStar_messageId_externalUserId_key" ON "MessageStar"("messageId", "externalUserId");

-- CreateIndex
CREATE UNIQUE INDEX "PollVote_optionId_voterExternalUserId_key" ON "PollVote"("optionId", "voterExternalUserId");

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_externalUserId_fkey" FOREIGN KEY ("externalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ConversationPreference" ADD CONSTRAINT "ConversationPreference_externalUserId_fkey" FOREIGN KEY ("externalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_authorExternalUserId_fkey" FOREIGN KEY ("authorExternalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MessageReadReceipt" ADD CONSTRAINT "MessageReadReceipt_externalUserId_fkey" FOREIGN KEY ("externalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MessageStar" ADD CONSTRAINT "MessageStar_externalUserId_fkey" FOREIGN KEY ("externalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_voterExternalUserId_fkey" FOREIGN KEY ("voterExternalUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

