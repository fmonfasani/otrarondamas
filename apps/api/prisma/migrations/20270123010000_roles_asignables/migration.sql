-- OR-B4-084 / D-PRO-01 A (Owner, 2027-01-01): a person may hold one of the roles stored for their
-- Business (RolNegocio). Its permissions then decide for them; "role"/"rol" keeps its base role.
-- Only adds: null for everyone, so nobody's access changes with this migration.
ALTER TABLE "Membership" ADD COLUMN "rolNegocioId" TEXT;
ALTER TABLE "Usuario" ADD COLUMN "rolNegocioId" TEXT;
ALTER TABLE "Invitacion" ADD COLUMN "rolNegocioId" TEXT;

-- The reference carries the business (ADR-DAT-020): a role of another Business never fits.
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_businessId_rolNegocioId_fkey"
  FOREIGN KEY ("businessId", "rolNegocioId") REFERENCES "RolNegocio"("businessId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_businessId_rolNegocioId_fkey"
  FOREIGN KEY ("businessId", "rolNegocioId") REFERENCES "RolNegocio"("businessId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Invitacion" ADD CONSTRAINT "Invitacion_businessId_rolNegocioId_fkey"
  FOREIGN KEY ("businessId", "rolNegocioId") REFERENCES "RolNegocio"("businessId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- The Owner is never limited by a stored role.
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_owner_sin_rol_guardado"
  CHECK ("rolNegocioId" IS NULL OR "role" <> 'OWNER');
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_owner_sin_rol_guardado"
  CHECK ("rolNegocioId" IS NULL OR "rol" <> 'OWNER');

CREATE INDEX "Membership_businessId_rolNegocioId_idx" ON "Membership"("businessId", "rolNegocioId");
