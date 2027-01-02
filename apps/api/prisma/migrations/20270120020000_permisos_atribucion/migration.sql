-- SSD-ATR-001 §6: the attribution permissions join the role templates of every business, as
-- the role matrix gives them (canonical-permissions.ts / role-templates.ts):
--   ATTRIBUTION_VIEW, ATTRIBUTION_MANAGE → Owner, Admin
-- Only rows of templates still marked as such; a role the business edited is left as it is (same rule
-- as 20261218060000_permisos_creadores). Rollback: delete these permission rows.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", p."permiso"
FROM "RolNegocio" r
CROSS JOIN (VALUES ('ATTRIBUTION_VIEW'), ('ATTRIBUTION_MANAGE')) AS p("permiso")
WHERE r."plantilla" = true AND r."codigo" IN ('OWNER', 'ADMIN')
ON CONFLICT ("rolId", "permiso") DO NOTHING;
