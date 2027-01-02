-- SSD-COL-001 §6: the campaign permissions join the role templates of every business, as the role
-- matrix gives them (canonical-permissions.ts / role-templates.ts, D-COL-04 A):
--   CAMPAIGNS_VIEW, CAMPAIGNS_APPROVE_DELIVERABLES → Owner, Admin, Encargado de local
--   CAMPAIGNS_MANAGE → Owner, Admin
-- Only rows of templates still marked as such; a role the business edited is left as it is (same rule
-- as 20270120020000_permisos_atribucion). Rollback: delete these permission rows.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", p."permiso"
FROM "RolNegocio" r
JOIN (VALUES
  ('OWNER', 'CAMPAIGNS_VIEW'), ('OWNER', 'CAMPAIGNS_MANAGE'), ('OWNER', 'CAMPAIGNS_APPROVE_DELIVERABLES'),
  ('ADMIN', 'CAMPAIGNS_VIEW'), ('ADMIN', 'CAMPAIGNS_MANAGE'), ('ADMIN', 'CAMPAIGNS_APPROVE_DELIVERABLES'),
  ('ENCARGADO_LOCAL', 'CAMPAIGNS_VIEW'), ('ENCARGADO_LOCAL', 'CAMPAIGNS_APPROVE_DELIVERABLES')
) AS p("codigo", "permiso") ON p."codigo" = r."codigo"
WHERE r."plantilla" = true
ON CONFLICT ("rolId", "permiso") DO NOTHING;
