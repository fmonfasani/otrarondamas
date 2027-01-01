-- D-IAM-06 (Owner, 2026-12-21) and OR-B4-080 (2026-12-30): after 2026-12-31, ASISTENTE_LOCAL and PROVEEDOR leave
-- RolUsuario. Every row is converted first, in the same transaction, so nothing is left pointing at them.
--   ASISTENTE_LOCAL → VENDEDOR (it has been its alias since OR-B4-027: same permissions, nothing changes for the person).
--   PROVEEDOR on a wholesale invitation → the invitation is marked «mayorista» and has no team role.
--   PROVEEDOR on a person or a business role (it gives no permission since OR-B4-006) → VENDEDOR, removed from the team
--   (INACTIVE / inactive), so nobody gains a permission they did not have.
BEGIN;

-- 1. Wholesale invitations get their own mark; a team invitation keeps its role.
ALTER TABLE "Invitacion" ADD COLUMN "mayorista" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Invitacion" ALTER COLUMN "rol" DROP NOT NULL;
UPDATE "Invitacion" SET "mayorista" = true, "rol" = NULL WHERE "rol" = 'PROVEEDOR';
UPDATE "Invitacion" SET "rol" = 'VENDEDOR' WHERE "rol" = 'ASISTENTE_LOCAL';
ALTER TABLE "Invitacion" ADD CONSTRAINT "Invitacion_rol_o_mayorista_check"
  CHECK (("mayorista" AND "rol" IS NULL) OR (NOT "mayorista" AND "rol" IS NOT NULL));

-- 2. People and business roles.
UPDATE "Membership" SET "role" = 'VENDEDOR' WHERE "role" = 'ASISTENTE_LOCAL';
UPDATE "Membership" SET "role" = 'VENDEDOR', "status" = 'INACTIVE', "bajaAt" = COALESCE("bajaAt", now())
  WHERE "role" = 'PROVEEDOR';
UPDATE "Usuario" SET "rol" = 'VENDEDOR' WHERE "rol" = 'ASISTENTE_LOCAL';
UPDATE "Usuario" SET "rol" = 'VENDEDOR', "activo" = false WHERE "rol" = 'PROVEEDOR';
UPDATE "RolNegocio" SET "base" = 'VENDEDOR' WHERE "base" = 'ASISTENTE_LOCAL';
UPDATE "RolNegocio" SET "base" = 'VENDEDOR', "activo" = false, "bajaAt" = COALESCE("bajaAt", now())
  WHERE "base" = 'PROVEEDOR';

-- 3. The enum without the two values.
CREATE TYPE "RolUsuario_new" AS ENUM ('OWNER', 'REPARTIDOR', 'ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK');
ALTER TABLE "Usuario" ALTER COLUMN "rol" DROP DEFAULT;
ALTER TABLE "Invitacion" ALTER COLUMN "rol" TYPE "RolUsuario_new" USING ("rol"::text::"RolUsuario_new");
ALTER TABLE "Membership" ALTER COLUMN "role" TYPE "RolUsuario_new" USING ("role"::text::"RolUsuario_new");
ALTER TABLE "Usuario" ALTER COLUMN "rol" TYPE "RolUsuario_new" USING ("rol"::text::"RolUsuario_new");
ALTER TABLE "RolNegocio" ALTER COLUMN "base" TYPE "RolUsuario_new" USING ("base"::text::"RolUsuario_new");
ALTER TYPE "RolUsuario" RENAME TO "RolUsuario_old";
ALTER TYPE "RolUsuario_new" RENAME TO "RolUsuario";
DROP TYPE "RolUsuario_old";
ALTER TABLE "Usuario" ALTER COLUMN "rol" SET DEFAULT 'OWNER';

COMMIT;
