-- SSD-CRE-001 §8.2 (Owner 2026-12-17): the creators' permissions join the role templates of every
-- business, as the role matrix gives them (canonical-permissions.ts / role-templates.ts):
--   CREATORS_VIEW   → Owner, Admin, Encargado de local, Vendedor
--   CREATORS_MANAGE → Owner, Admin
-- Only rows of templates still marked as such; a role the business edited is left as it is
-- (same rule as 20261216200000_venta_descuento_manual). Rollback: delete these permission rows.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", 'CREATORS_VIEW'
FROM "RolNegocio" r
WHERE r."plantilla" = true AND r."codigo" IN ('OWNER', 'ADMIN', 'ENCARGADO_LOCAL', 'VENDEDOR')
ON CONFLICT ("rolId", "permiso") DO NOTHING;

INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", 'CREATORS_MANAGE'
FROM "RolNegocio" r
WHERE r."plantilla" = true AND r."codigo" IN ('OWNER', 'ADMIN')
ON CONFLICT ("rolId", "permiso") DO NOTHING;
