-- D-SAL-06 (SSD-SAL-001 §37.3): manual discounts at the counter.
-- 1. Each discounted line keeps its reason.
ALTER TABLE "VentaItem" ADD COLUMN "motivoDescuento" TEXT;

-- 2. SALES_ADJUST joins the Owner, Admin and Encargado de local templates of every business
--    (role-templates.ts), as the role matrix gives it to OWNER and ADMIN. Only rows of templates
--    still marked as such; a role the business edited is left as it is.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", 'SALES_ADJUST'
FROM "RolNegocio" r
WHERE r."plantilla" = true AND r."codigo" IN ('OWNER', 'ADMIN', 'ENCARGADO_LOCAL')
ON CONFLICT ("rolId", "permiso") DO NOTHING;

-- The cap itself lives in Empresa.configuracion.ventas.topeDescuentoManual (JSON, like the
-- payment-method discounts); missing = 0 %, so every discount asks for authorization until the
-- business sets one. Nothing to migrate.
