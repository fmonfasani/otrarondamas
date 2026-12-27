-- Owner 2026-12-26: store customers create chat groups (up to 3 per customer and store, apart
-- from the plan), joined through an invitation link. Conversation is already under RLS by businessId.

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "createdByCustomerId" TEXT,
ADD COLUMN     "inviteCode" TEXT,
ADD COLUMN     "nombre" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_inviteCode_key" ON "Conversation"("inviteCode");

-- CreateIndex
CREATE INDEX "Conversation_businessId_createdByCustomerId_idx" ON "Conversation"("businessId", "createdByCustomerId");

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_createdByCustomerId_businessId_fkey" FOREIGN KEY ("createdByCustomerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

