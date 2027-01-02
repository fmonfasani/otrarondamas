-- OR-B4-088 D-PRO-03 A (Owner, 2027-01-02): a person may hold more than one profile and their
-- permissions add up. The main role stays where it is (Membership.role / rolNegocioId); this table
-- holds the ones added to it. Only adds: it starts empty, so nobody's access changes.
CREATE TABLE "MembershipPerfil" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "rolId" TEXT NOT NULL,
    "hasta" TIMESTAMP(3),
    "motivo" TEXT,
    "asignadoPorId" TEXT NOT NULL,
    "bajaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipPerfil_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MembershipPerfil_businessId_membershipId_idx" ON "MembershipPerfil"("businessId", "membershipId");
CREATE INDEX "MembershipPerfil_businessId_usuarioId_idx" ON "MembershipPerfil"("businessId", "usuarioId");
CREATE INDEX "MembershipPerfil_businessId_rolId_idx" ON "MembershipPerfil"("businessId", "rolId");
-- The same profile is added once at a time (Prisma cannot express partial indexes).
CREATE UNIQUE INDEX "MembershipPerfil_uno_vigente" ON "MembershipPerfil"("membershipId", "rolId") WHERE "bajaAt" IS NULL;

-- Every reference carries the business (ADR-DAT-020): nothing of another Business ever fits.
ALTER TABLE "MembershipPerfil" ADD CONSTRAINT "MembershipPerfil_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MembershipPerfil" ADD CONSTRAINT "MembershipPerfil_businessId_membershipId_fkey"
  FOREIGN KEY ("businessId", "membershipId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MembershipPerfil" ADD CONSTRAINT "MembershipPerfil_businessId_usuarioId_fkey"
  FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MembershipPerfil" ADD CONSTRAINT "MembershipPerfil_businessId_rolId_fkey"
  FOREIGN KEY ("businessId", "rolId") REFERENCES "RolNegocio"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MembershipPerfil" ADD CONSTRAINT "MembershipPerfil_businessId_asignadoPorId_fkey"
  FOREIGN KEY ("businessId", "asignadoPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "MembershipPerfil" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "MembershipPerfil" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
