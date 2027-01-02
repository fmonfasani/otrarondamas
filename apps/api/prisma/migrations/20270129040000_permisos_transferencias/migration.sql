-- SSD-SUC-001 §6: the permissions of a transfer between branches join the role templates of every business:
--   STOCK_TRANSFER_REQUEST, _DISPATCH, _RECEIVE → Owner, Admin, Gestor de stock · _APPROVE → Owner, Admin
-- Only rows of templates still marked as such; a role the business edited is left as it is (same rule
-- as 20270124020000_permisos_sucursales). Rollback: delete these permission rows.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", p."permiso"
FROM "RolNegocio" r
JOIN (VALUES ('OWNER', 'STOCK_TRANSFER_REQUEST'), ('OWNER', 'STOCK_TRANSFER_APPROVE'), ('OWNER', 'STOCK_TRANSFER_DISPATCH'), ('OWNER', 'STOCK_TRANSFER_RECEIVE'), ('ADMIN', 'STOCK_TRANSFER_REQUEST'), ('ADMIN', 'STOCK_TRANSFER_APPROVE'), ('ADMIN', 'STOCK_TRANSFER_DISPATCH'), ('ADMIN', 'STOCK_TRANSFER_RECEIVE'), ('GESTOR_DE_STOCK', 'STOCK_TRANSFER_REQUEST'), ('GESTOR_DE_STOCK', 'STOCK_TRANSFER_DISPATCH'), ('GESTOR_DE_STOCK', 'STOCK_TRANSFER_RECEIVE')) AS p("codigo", "permiso")
  ON p."codigo" = r."codigo"
WHERE r."plantilla" = true
ON CONFLICT ("rolId", "permiso") DO NOTHING;
