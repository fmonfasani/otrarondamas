-- Composer stage 2 (Owner, 2026-12-10): polls in the chat. Adds three tables; no existing row
-- changes.

-- CreateTable
CREATE TABLE "Poll" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "multiple" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Poll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollOption" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "PollOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollVote" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "voterUserId" TEXT,
    "voterCustomerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PollVote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PollVote_one_voter" CHECK (("voterUserId" IS NULL) <> ("voterCustomerId" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "Poll_messageId_key" ON "Poll"("messageId");
CREATE UNIQUE INDEX "Poll_id_businessId_key" ON "Poll"("id", "businessId");
CREATE UNIQUE INDEX "Poll_messageId_businessId_key" ON "Poll"("messageId", "businessId");
CREATE INDEX "Poll_businessId_conversationId_idx" ON "Poll"("businessId", "conversationId");
CREATE UNIQUE INDEX "PollOption_id_businessId_key" ON "PollOption"("id", "businessId");
CREATE UNIQUE INDEX "PollOption_id_pollId_businessId_key" ON "PollOption"("id", "pollId", "businessId");
CREATE INDEX "PollOption_pollId_position_idx" ON "PollOption"("pollId", "position");
CREATE UNIQUE INDEX "PollVote_optionId_voterUserId_key" ON "PollVote"("optionId", "voterUserId");
CREATE UNIQUE INDEX "PollVote_optionId_voterCustomerId_key" ON "PollVote"("optionId", "voterCustomerId");
CREATE INDEX "PollVote_pollId_idx" ON "PollVote"("pollId");

-- AddForeignKey
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_conversationId_businessId_fkey" FOREIGN KEY ("conversationId", "businessId") REFERENCES "Conversation"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_messageId_businessId_fkey" FOREIGN KEY ("messageId", "businessId") REFERENCES "Message"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PollOption" ADD CONSTRAINT "PollOption_pollId_businessId_fkey" FOREIGN KEY ("pollId", "businessId") REFERENCES "Poll"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_pollId_businessId_fkey" FOREIGN KEY ("pollId", "businessId") REFERENCES "Poll"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_optionId_pollId_businessId_fkey" FOREIGN KEY ("optionId", "pollId", "businessId") REFERENCES "PollOption"("id", "pollId", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Row-level security by business (ADR-DAT-019).
ALTER TABLE "Poll" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Poll" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "PollOption" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PollOption" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "PollVote" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PollVote" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
