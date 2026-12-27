-- Owner 2026-12-27: in a customers' group any member posts polls, so its creator is a team member
-- or a customer of the store; exactly one of them (the team's polls stay as they were).
-- AlterTable
ALTER TABLE "Poll" ADD COLUMN     "createdByCustomerId" TEXT,
ALTER COLUMN "createdByUserId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_createdByCustomerId_businessId_fkey" FOREIGN KEY ("createdByCustomerId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Exactly one creator: a team member or a customer.
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_one_creator" CHECK (("createdByUserId" IS NULL) <> ("createdByCustomerId" IS NULL));
