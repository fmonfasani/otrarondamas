-- SSD-CRE-001 D-CRE-03 B — the rules of the third identity (see 20261218070000).

-- 1. Exactly one identity where a row is about one person. NOT VALID: checked for every new or
--    changed row; existing rows are not re-read (they only use the two old identities).
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_one_identity"
  CHECK (num_nonnulls("userId", "customerId", "externalUserId") = 1) NOT VALID;
ALTER TABLE "MessageReadReceipt" ADD CONSTRAINT "MessageReadReceipt_one_reader"
  CHECK (num_nonnulls("userId", "customerId", "externalUserId") = 1) NOT VALID;
ALTER TABLE "MessageStar" ADD CONSTRAINT "MessageStar_one_owner"
  CHECK (num_nonnulls("userId", "externalUserId") = 1);
ALTER TABLE "ConversationPreference" ADD CONSTRAINT "ConversationPreference_one_owner"
  CHECK (num_nonnulls("userId", "externalUserId") = 1);

-- 2. A message has at most one author (automatic ones may have none).
ALTER TABLE "Message" ADD CONSTRAINT "Message_one_author"
  CHECK (num_nonnulls("authorUserId", "authorCustomerId", "authorExternalUserId") <= 1) NOT VALID;

-- 3. The two rules that already said «exactly one of two» now say «exactly one of three».
ALTER TABLE "PollVote" DROP CONSTRAINT "PollVote_one_voter";
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_one_voter"
  CHECK (num_nonnulls("voterUserId", "voterCustomerId", "voterExternalUserId") = 1);
ALTER TABLE "ScheduledMessage" DROP CONSTRAINT "ScheduledMessage_one_author";
ALTER TABLE "ScheduledMessage" ADD CONSTRAINT "ScheduledMessage_one_author"
  CHECK (num_nonnulls("authorUsuarioId", "authorCustomerId", "authorExternalUserId") = 1);

-- 4. One chat per business and creator (D-CRE-03 A/B: «una conversación por par»).
CREATE UNIQUE INDEX "ConversationAssociation_creator_per_business"
  ON "ConversationAssociation" ("businessId", "entityId")
  WHERE "entityType" = 'CREATOR' AND "active" = true;
