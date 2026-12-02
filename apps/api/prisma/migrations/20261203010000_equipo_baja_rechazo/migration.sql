-- OR-B4-060 stage A-2 — remove a person from the team for good (logical) and reject a dossier
-- with a reason. Additive only: new enum values and nullable columns; no row changes.

-- AlterEnum
ALTER TYPE "EstadoLegajo" ADD VALUE 'RECHAZADO';

-- AlterEnum
ALTER TYPE "MembershipStatus" ADD VALUE 'INACTIVE';

-- AlterTable
ALTER TABLE "Legajo" ADD COLUMN     "rechazadoAt" TIMESTAMP(3),
ADD COLUMN     "rechazoMotivo" TEXT;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "bajaAt" TIMESTAMP(3);
