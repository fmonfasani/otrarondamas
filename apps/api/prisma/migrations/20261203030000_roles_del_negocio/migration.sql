-- OR-B4-060 stage C1 (Owner amendment 2026-12-03): each Business's roles, starting as the 8
-- templates. Only adds two tables and their rows; no existing table or row changes. Nobody's
-- access changes: the current matrix still decides and these rows are only compared (shadow).

-- CreateTable
CREATE TABLE "RolNegocio" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "base" "RolUsuario" NOT NULL,
    "plantilla" BOOLEAN NOT NULL DEFAULT true,
    "fijo" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "bajaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RolNegocio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolNegocioPermiso" (
    "empresaId" TEXT NOT NULL,
    "rolId" TEXT NOT NULL,
    "permiso" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RolNegocioPermiso_pkey" PRIMARY KEY ("rolId","permiso")
);

-- CreateIndex
CREATE UNIQUE INDEX "RolNegocio_empresaId_codigo_key" ON "RolNegocio"("empresaId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "RolNegocio_empresaId_id_key" ON "RolNegocio"("empresaId", "id");

-- CreateIndex
CREATE INDEX "RolNegocioPermiso_empresaId_idx" ON "RolNegocioPermiso"("empresaId");

-- AddForeignKey
ALTER TABLE "RolNegocio" ADD CONSTRAINT "RolNegocio_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolNegocioPermiso" ADD CONSTRAINT "RolNegocioPermiso_empresaId_rolId_fkey" FOREIGN KEY ("empresaId", "rolId") REFERENCES "RolNegocio"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Row-level security by business (ADR-DAT-019), as every business table.
ALTER TABLE "RolNegocio" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "RolNegocio" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
ALTER TABLE "RolNegocioPermiso" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "RolNegocioPermiso" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));

-- Seed: the 8 templates for every existing Business (generated from role-templates.ts).
WITH plantilla(codigo, nombre, base, fijo) AS (VALUES
  ('OWNER', 'Owner', 'OWNER'::"RolUsuario", true),
  ('ADMIN', 'Administrador', 'ADMIN'::"RolUsuario", false),
  ('ENCARGADO_LOCAL', 'Encargado de local', 'VENDEDOR'::"RolUsuario", false),
  ('CAJERO', 'Cajero', 'VENDEDOR'::"RolUsuario", false),
  ('VENDEDOR', 'Vendedor / Atención', 'VENDEDOR'::"RolUsuario", false),
  ('GERENTE_COMPRAS', 'Gerente de compras', 'GESTOR_DE_STOCK'::"RolUsuario", false),
  ('GESTOR_DE_STOCK', 'Gestor de stock / Depósito', 'GESTOR_DE_STOCK'::"RolUsuario", false),
  ('REPARTIDOR', 'Repartidor', 'REPARTIDOR'::"RolUsuario", false)
)
INSERT INTO "RolNegocio" ("id", "empresaId", "codigo", "nombre", "base", "plantilla", "fijo", "updatedAt")
SELECT gen_random_uuid()::text, e."id", p.codigo, p.nombre, p.base, true, p.fijo, CURRENT_TIMESTAMP
FROM "Empresa" e CROSS JOIN plantilla p
ON CONFLICT ("empresaId", "codigo") DO NOTHING;

WITH permiso(codigo, permiso) AS (VALUES
  ('OWNER', 'USERS_VIEW'),
  ('OWNER', 'USERS_MANAGE'),
  ('OWNER', 'CUSTOMERS_VIEW'),
  ('OWNER', 'CUSTOMERS_MANAGE'),
  ('OWNER', 'CATALOG_VIEW'),
  ('OWNER', 'CATALOG_MANAGE'),
  ('OWNER', 'PRICING_CHANGE'),
  ('OWNER', 'PROMOTIONS_MANAGE'),
  ('OWNER', 'ORDERS_VIEW'),
  ('OWNER', 'ORDERS_MANAGE'),
  ('OWNER', 'ORDER_CONFIRM'),
  ('OWNER', 'ORDER_CANCEL'),
  ('OWNER', 'SALES_VIEW'),
  ('OWNER', 'SALES_CREATE'),
  ('OWNER', 'SALES_CANCEL'),
  ('OWNER', 'REFUNDS_MANAGE'),
  ('OWNER', 'RETURNS_VIEW'),
  ('OWNER', 'RETURNS_RECEIVE'),
  ('OWNER', 'INVENTORY_VIEW'),
  ('OWNER', 'INVENTORY_MOVE'),
  ('OWNER', 'INVENTORY_ADJUST'),
  ('OWNER', 'CASH_VIEW'),
  ('OWNER', 'CASH_OPEN'),
  ('OWNER', 'CASH_CLOSE'),
  ('OWNER', 'CASH_EXPENSE'),
  ('OWNER', 'CASH_ADJUST'),
  ('OWNER', 'CASH_WITHDRAW'),
  ('OWNER', 'PAYMENTS_VIEW'),
  ('OWNER', 'PAYMENTS_REGISTER'),
  ('OWNER', 'PAYMENTS_REFUND'),
  ('OWNER', 'PAYMENTS_CONFIGURE'),
  ('OWNER', 'RECEIVABLES_VIEW'),
  ('OWNER', 'RECEIVABLES_MANAGE'),
  ('OWNER', 'PURCHASES_VIEW'),
  ('OWNER', 'PURCHASES_MANAGE'),
  ('OWNER', 'MESSAGING_USE'),
  ('OWNER', 'MESSAGING_MANAGE'),
  ('OWNER', 'BRAND_MANAGE'),
  ('OWNER', 'REPORTS_VIEW'),
  ('OWNER', 'AUDIT_VIEW_OWN'),
  ('OWNER', 'AUDIT_VIEW_ALL'),
  ('OWNER', 'DELIVERIES_OWN'),
  ('OWNER', 'COURIER_PAYOUTS'),
  ('ADMIN', 'USERS_VIEW'),
  ('ADMIN', 'USERS_MANAGE'),
  ('ADMIN', 'CUSTOMERS_VIEW'),
  ('ADMIN', 'CUSTOMERS_MANAGE'),
  ('ADMIN', 'CATALOG_VIEW'),
  ('ADMIN', 'CATALOG_MANAGE'),
  ('ADMIN', 'PRICING_CHANGE'),
  ('ADMIN', 'PROMOTIONS_MANAGE'),
  ('ADMIN', 'ORDERS_VIEW'),
  ('ADMIN', 'ORDERS_MANAGE'),
  ('ADMIN', 'ORDER_CONFIRM'),
  ('ADMIN', 'ORDER_CANCEL'),
  ('ADMIN', 'SALES_VIEW'),
  ('ADMIN', 'SALES_CREATE'),
  ('ADMIN', 'SALES_CANCEL'),
  ('ADMIN', 'REFUNDS_MANAGE'),
  ('ADMIN', 'RETURNS_VIEW'),
  ('ADMIN', 'RETURNS_RECEIVE'),
  ('ADMIN', 'INVENTORY_VIEW'),
  ('ADMIN', 'INVENTORY_MOVE'),
  ('ADMIN', 'INVENTORY_ADJUST'),
  ('ADMIN', 'CASH_VIEW'),
  ('ADMIN', 'CASH_OPEN'),
  ('ADMIN', 'CASH_CLOSE'),
  ('ADMIN', 'CASH_EXPENSE'),
  ('ADMIN', 'CASH_ADJUST'),
  ('ADMIN', 'CASH_WITHDRAW'),
  ('ADMIN', 'PAYMENTS_VIEW'),
  ('ADMIN', 'PAYMENTS_REGISTER'),
  ('ADMIN', 'PAYMENTS_REFUND'),
  ('ADMIN', 'RECEIVABLES_VIEW'),
  ('ADMIN', 'RECEIVABLES_MANAGE'),
  ('ADMIN', 'PURCHASES_VIEW'),
  ('ADMIN', 'PURCHASES_MANAGE'),
  ('ADMIN', 'MESSAGING_USE'),
  ('ADMIN', 'MESSAGING_MANAGE'),
  ('ADMIN', 'REPORTS_VIEW'),
  ('ADMIN', 'AUDIT_VIEW_OWN'),
  ('ADMIN', 'DELIVERIES_OWN'),
  ('ADMIN', 'COURIER_PAYOUTS'),
  ('ENCARGADO_LOCAL', 'CUSTOMERS_VIEW'),
  ('ENCARGADO_LOCAL', 'CUSTOMERS_MANAGE'),
  ('ENCARGADO_LOCAL', 'CATALOG_VIEW'),
  ('ENCARGADO_LOCAL', 'ORDERS_VIEW'),
  ('ENCARGADO_LOCAL', 'ORDERS_MANAGE'),
  ('ENCARGADO_LOCAL', 'ORDER_CONFIRM'),
  ('ENCARGADO_LOCAL', 'SALES_VIEW'),
  ('ENCARGADO_LOCAL', 'SALES_CREATE'),
  ('ENCARGADO_LOCAL', 'INVENTORY_VIEW'),
  ('ENCARGADO_LOCAL', 'CASH_VIEW'),
  ('ENCARGADO_LOCAL', 'CASH_OPEN'),
  ('ENCARGADO_LOCAL', 'CASH_CLOSE'),
  ('ENCARGADO_LOCAL', 'CASH_EXPENSE'),
  ('ENCARGADO_LOCAL', 'PAYMENTS_VIEW'),
  ('ENCARGADO_LOCAL', 'PAYMENTS_REGISTER'),
  ('ENCARGADO_LOCAL', 'RECEIVABLES_VIEW'),
  ('ENCARGADO_LOCAL', 'RETURNS_VIEW'),
  ('ENCARGADO_LOCAL', 'MESSAGING_USE'),
  ('ENCARGADO_LOCAL', 'AUDIT_VIEW_OWN'),
  ('ENCARGADO_LOCAL', 'DELIVERIES_OWN'),
  ('ENCARGADO_LOCAL', 'ORDER_CANCEL'),
  ('ENCARGADO_LOCAL', 'SALES_CANCEL'),
  ('ENCARGADO_LOCAL', 'RETURNS_RECEIVE'),
  ('ENCARGADO_LOCAL', 'REFUNDS_MANAGE'),
  ('ENCARGADO_LOCAL', 'INVENTORY_MOVE'),
  ('ENCARGADO_LOCAL', 'CASH_WITHDRAW'),
  ('ENCARGADO_LOCAL', 'REPORTS_VIEW'),
  ('ENCARGADO_LOCAL', 'USERS_VIEW'),
  ('ENCARGADO_LOCAL', 'MESSAGING_MANAGE'),
  ('CAJERO', 'CATALOG_VIEW'),
  ('CAJERO', 'CUSTOMERS_VIEW'),
  ('CAJERO', 'SALES_VIEW'),
  ('CAJERO', 'SALES_CREATE'),
  ('CAJERO', 'CASH_VIEW'),
  ('CAJERO', 'CASH_OPEN'),
  ('CAJERO', 'CASH_CLOSE'),
  ('CAJERO', 'CASH_EXPENSE'),
  ('CAJERO', 'PAYMENTS_VIEW'),
  ('CAJERO', 'PAYMENTS_REGISTER'),
  ('CAJERO', 'AUDIT_VIEW_OWN'),
  ('VENDEDOR', 'CUSTOMERS_VIEW'),
  ('VENDEDOR', 'CUSTOMERS_MANAGE'),
  ('VENDEDOR', 'CATALOG_VIEW'),
  ('VENDEDOR', 'ORDERS_VIEW'),
  ('VENDEDOR', 'ORDERS_MANAGE'),
  ('VENDEDOR', 'ORDER_CONFIRM'),
  ('VENDEDOR', 'SALES_VIEW'),
  ('VENDEDOR', 'SALES_CREATE'),
  ('VENDEDOR', 'INVENTORY_VIEW'),
  ('VENDEDOR', 'CASH_VIEW'),
  ('VENDEDOR', 'CASH_OPEN'),
  ('VENDEDOR', 'CASH_CLOSE'),
  ('VENDEDOR', 'CASH_EXPENSE'),
  ('VENDEDOR', 'PAYMENTS_VIEW'),
  ('VENDEDOR', 'PAYMENTS_REGISTER'),
  ('VENDEDOR', 'RECEIVABLES_VIEW'),
  ('VENDEDOR', 'RETURNS_VIEW'),
  ('VENDEDOR', 'MESSAGING_USE'),
  ('VENDEDOR', 'AUDIT_VIEW_OWN'),
  ('VENDEDOR', 'DELIVERIES_OWN'),
  ('GERENTE_COMPRAS', 'CATALOG_VIEW'),
  ('GERENTE_COMPRAS', 'INVENTORY_VIEW'),
  ('GERENTE_COMPRAS', 'PURCHASES_VIEW'),
  ('GERENTE_COMPRAS', 'PURCHASES_MANAGE'),
  ('GERENTE_COMPRAS', 'REPORTS_VIEW'),
  ('GERENTE_COMPRAS', 'MESSAGING_USE'),
  ('GERENTE_COMPRAS', 'AUDIT_VIEW_OWN'),
  ('GESTOR_DE_STOCK', 'CATALOG_VIEW'),
  ('GESTOR_DE_STOCK', 'CATALOG_MANAGE'),
  ('GESTOR_DE_STOCK', 'ORDERS_VIEW'),
  ('GESTOR_DE_STOCK', 'ORDERS_MANAGE'),
  ('GESTOR_DE_STOCK', 'INVENTORY_VIEW'),
  ('GESTOR_DE_STOCK', 'INVENTORY_MOVE'),
  ('GESTOR_DE_STOCK', 'INVENTORY_ADJUST'),
  ('GESTOR_DE_STOCK', 'PURCHASES_VIEW'),
  ('GESTOR_DE_STOCK', 'PURCHASES_MANAGE'),
  ('GESTOR_DE_STOCK', 'RETURNS_VIEW'),
  ('GESTOR_DE_STOCK', 'RETURNS_RECEIVE'),
  ('GESTOR_DE_STOCK', 'MESSAGING_USE'),
  ('GESTOR_DE_STOCK', 'AUDIT_VIEW_OWN'),
  ('GESTOR_DE_STOCK', 'DELIVERIES_OWN'),
  ('REPARTIDOR', 'DELIVERIES_OWN'),
  ('REPARTIDOR', 'AUDIT_VIEW_OWN')
)
INSERT INTO "RolNegocioPermiso" ("empresaId", "rolId", "permiso")
SELECT r."empresaId", r."id", p.permiso
FROM "RolNegocio" r JOIN permiso p ON p.codigo = r."codigo"
ON CONFLICT ("rolId", "permiso") DO NOTHING;
