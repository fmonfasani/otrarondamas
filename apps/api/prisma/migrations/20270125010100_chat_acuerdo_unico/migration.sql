-- SSD-COL-001 D-COL-09 A — two people opening an agreement's chat at once get the same one.
-- Rollback: DROP INDEX "ConversationAssociation_one_per_agreement";
CREATE UNIQUE INDEX "ConversationAssociation_one_per_agreement"
  ON "ConversationAssociation" ("businessId", "entityId")
  WHERE "entityType" = 'CAMPAIGN_AGREEMENT' AND "active" = true;
