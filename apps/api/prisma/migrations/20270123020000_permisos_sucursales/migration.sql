-- SSD-SUC-001 §6: the branch permissions join the role templates of every business:
--   BRANCHES_VIEW → Owner, Admin · BRANCHES_MANAGE, BRANCH_ACCESS_MANAGE → Owner
-- Only rows of templates still marked as such; a role the business edited is left as it is (same rule
-- as 20270120020000_permisos_atribucion). Rollback: delete these permission rows.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", p."permiso"
FROM "RolNegocio" r
JOIN (VALUES ('OWNER', 'BRANCHES_VIEW'), ('ADMIN', 'BRANCHES_VIEW'), ('OWNER', 'BRANCHES_MANAGE'), ('OWNER', 'BRANCH_ACCESS_MANAGE')) AS p("codigo", "permiso")
  ON p."codigo" = r."codigo"
WHERE r."plantilla" = true
ON CONFLICT ("rolId", "permiso") DO NOTHING;
