-- Composer stage 2 (Owner, 2026-12-10): scheduled chat messages. Adds one table; no existing row
-- changes.

-- CreateTable
CREATE TABLE "ScheduledMessage" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorUsuarioId" TEXT,
    "authorCustomerId" TEXT,
    "content" TEXT NOT NULL,
    "sendAt" TIMESTAMP(3) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "messageId" TEXT,
    "error" TEXT,
    "claimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduledMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ScheduledMessage_one_author" CHECK (("authorUsuarioId" IS NULL) <> ("authorCustomerId" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledMessage_id_businessId_key" ON "ScheduledMessage"("id", "businessId");

-- CreateIndex
CREATE INDEX "ScheduledMessage_estado_sendAt_idx" ON "ScheduledMessage"("estado", "sendAt");

-- CreateIndex
CREATE INDEX "ScheduledMessage_businessId_conversationId_estado_idx" ON "ScheduledMessage"("businessId", "conversationId", "estado");

-- AddForeignKey
ALTER TABLE "ScheduledMessage" ADD CONSTRAINT "ScheduledMessage_conversationId_businessId_fkey" FOREIGN KEY ("conversationId", "businessId") REFERENCES "Conversation"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Row-level security by business (ADR-DAT-019). The sender reads due rows as wapsell_system.
ALTER TABLE "ScheduledMessage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ScheduledMessage" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
