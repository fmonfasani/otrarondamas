-- SSD-SUC-001 stage E1: branches, their points of sale and who works in each. Every sale, order,
-- purchase, customer return and stock location keeps its branch. Additive: nothing is dropped and
-- every existing row goes to the main branch of its business, which is exact (until today every
-- business had one). The columns stay optional until a later deploy checks there is none empty.

CREATE TYPE "EstadoSucursal" AS ENUM ('ACTIVA', 'SOLO_LECTURA', 'INACTIVA');

CREATE TABLE "Sucursal" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "direccion" TEXT,
    "telefono" TEXT,
    "email" TEXT,
    "responsableId" TEXT,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "atiendeTienda" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoSucursal" NOT NULL DEFAULT 'ACTIVA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sucursal_pkey" PRIMARY KEY ("id"),
    -- BR-SUC-001: the main branch never closes; only an active one serves the online store.
    CONSTRAINT "Sucursal_principal_activa" CHECK (NOT "principal" OR "estado" = 'ACTIVA'),
    CONSTRAINT "Sucursal_tienda_activa" CHECK (NOT "atiendeTienda" OR "estado" = 'ACTIVA')
);
CREATE UNIQUE INDEX "Sucursal_businessId_id_key" ON "Sucursal"("businessId", "id");
CREATE UNIQUE INDEX "Sucursal_businessId_codigo_key" ON "Sucursal"("businessId", "codigo");
CREATE UNIQUE INDEX "Sucursal_businessId_nombre_key" ON "Sucursal"("businessId", "nombre");
-- One main branch and one branch for the online store (Prisma cannot express partial indexes).
CREATE UNIQUE INDEX "Sucursal_una_principal_por_negocio" ON "Sucursal"("businessId") WHERE "principal";
CREATE UNIQUE INDEX "Sucursal_una_tienda_por_negocio" ON "Sucursal"("businessId") WHERE "atiendeTienda";

CREATE TABLE "PuntoDeVenta" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PuntoDeVenta_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PuntoDeVenta_businessId_id_key" ON "PuntoDeVenta"("businessId", "id");
CREATE UNIQUE INDEX "PuntoDeVenta_sucursalId_codigo_key" ON "PuntoDeVenta"("sucursalId", "codigo");

CREATE TABLE "MembershipSucursal" (
    "businessId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipSucursal_pkey" PRIMARY KEY ("membershipId", "sucursalId")
);
CREATE INDEX "MembershipSucursal_businessId_sucursalId_idx" ON "MembershipSucursal"("businessId", "sucursalId");

-- D-SUC-04: everybody keeps reaching the whole business until the Owner says otherwise.
ALTER TABLE "Membership" ADD COLUMN "todasLasSucursales" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Venta" ADD COLUMN "sucursalId" TEXT;
ALTER TABLE "Pedido" ADD COLUMN "sucursalId" TEXT;
ALTER TABLE "Compra" ADD COLUMN "sucursalId" TEXT;
ALTER TABLE "DevolucionCliente" ADD COLUMN "sucursalId" TEXT;
ALTER TABLE "Ubicacion" ADD COLUMN "sucursalId" TEXT;
-- Not backfilled: the audit trail is never edited. Empty means «the whole business».
ALTER TABLE "AuditLog" ADD COLUMN "sucursalId" TEXT;

-- The main branch of every business, with its point of sale.
INSERT INTO "Sucursal" ("id", "businessId", "codigo", "nombre", "principal", "atiendeTienda", "updatedAt")
SELECT gen_random_uuid()::text, e."id", '01', 'Principal', true, true, CURRENT_TIMESTAMP
FROM "Empresa" e;
INSERT INTO "PuntoDeVenta" ("id", "businessId", "sucursalId", "codigo", "nombre", "updatedAt")
SELECT gen_random_uuid()::text, s."businessId", s."id", '01', 'Mostrador', CURRENT_TIMESTAMP
FROM "Sucursal" s;

UPDATE "Venta" t SET "sucursalId" = s."id" FROM "Sucursal" s WHERE s."businessId" = t."businessId" AND s."principal";
UPDATE "Pedido" t SET "sucursalId" = s."id" FROM "Sucursal" s WHERE s."businessId" = t."businessId" AND s."principal";
UPDATE "Compra" t SET "sucursalId" = s."id" FROM "Sucursal" s WHERE s."businessId" = t."businessId" AND s."principal";
UPDATE "DevolucionCliente" t SET "sucursalId" = s."id" FROM "Sucursal" s WHERE s."businessId" = t."businessId" AND s."principal";
UPDATE "Ubicacion" t SET "sucursalId" = s."id" FROM "Sucursal" s WHERE s."businessId" = t."businessId" AND s."principal";

CREATE INDEX "Venta_businessId_sucursalId_createdAt_idx" ON "Venta"("businessId", "sucursalId", "createdAt");
CREATE INDEX "Pedido_businessId_sucursalId_createdAt_idx" ON "Pedido"("businessId", "sucursalId", "createdAt");
CREATE INDEX "Compra_businessId_sucursalId_idx" ON "Compra"("businessId", "sucursalId");
CREATE INDEX "DevolucionCliente_businessId_sucursalId_idx" ON "DevolucionCliente"("businessId", "sucursalId");
CREATE INDEX "Ubicacion_businessId_sucursalId_idx" ON "Ubicacion"("businessId", "sucursalId");

-- Deleting a whole business deletes its branches, like its stock locations (OR-B4-050).
ALTER TABLE "Sucursal" ADD CONSTRAINT "Sucursal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Sucursal" ADD CONSTRAINT "Sucursal_businessId_responsableId_fkey" FOREIGN KEY ("businessId", "responsableId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PuntoDeVenta" ADD CONSTRAINT "PuntoDeVenta_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PuntoDeVenta" ADD CONSTRAINT "PuntoDeVenta_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "MembershipSucursal" ADD CONSTRAINT "MembershipSucursal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipSucursal" ADD CONSTRAINT "MembershipSucursal_businessId_membershipId_fkey" FOREIGN KEY ("businessId", "membershipId") REFERENCES "Membership"("businessId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "MembershipSucursal" ADD CONSTRAINT "MembershipSucursal_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DevolucionCliente" ADD CONSTRAINT "DevolucionCliente_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Ubicacion" ADD CONSTRAINT "Ubicacion_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_businessId_sucursalId_fkey" FOREIGN KEY ("businessId", "sucursalId") REFERENCES "Sucursal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "Sucursal" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Sucursal" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "PuntoDeVenta" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PuntoDeVenta" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "MembershipSucursal" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "MembershipSucursal" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- A new business gets its main branch and point of sale. By name this trigger runs before
-- «Empresa_ubicacion_principal», so the main stock location finds its branch.
CREATE FUNCTION wapsell_sucursal_principal_de_empresa() RETURNS trigger AS $$
DECLARE
  sucursal TEXT := gen_random_uuid()::text;
BEGIN
  INSERT INTO "Sucursal" ("id", "businessId", "codigo", "nombre", "principal", "atiendeTienda", "updatedAt")
  VALUES (sucursal, NEW."id", '01', 'Principal', true, true, CURRENT_TIMESTAMP);
  INSERT INTO "PuntoDeVenta" ("id", "businessId", "sucursalId", "codigo", "nombre", "updatedAt")
  VALUES (gen_random_uuid()::text, NEW."id", sucursal, '01', 'Mostrador', CURRENT_TIMESTAMP);
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Empresa_sucursal_principal"
  AFTER INSERT ON "Empresa"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sucursal_principal_de_empresa();

-- The branch of a new row. What is born from an order or a sale belongs to its branch, whatever the
-- caller says; an order without one goes to the branch that serves the store; the rest, to the main one.
CREATE FUNCTION wapsell_sucursal_de_venta() RETURNS trigger AS $$
BEGIN
  IF NEW."pedidoId" IS NOT NULL THEN
    SELECT COALESCE(p."sucursalId", NEW."sucursalId") INTO NEW."sucursalId"
    FROM "Pedido" p WHERE p."businessId" = NEW."businessId" AND p."id" = NEW."pedidoId";
  END IF;
  IF NEW."sucursalId" IS NULL THEN
    SELECT s."id" INTO NEW."sucursalId" FROM "Sucursal" s WHERE s."businessId" = NEW."businessId" AND s."principal";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Venta_sucursal" BEFORE INSERT ON "Venta"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sucursal_de_venta();

CREATE FUNCTION wapsell_sucursal_de_devolucion() RETURNS trigger AS $$
BEGIN
  SELECT v."sucursalId" INTO NEW."sucursalId"
  FROM "Venta" v WHERE v."businessId" = NEW."businessId" AND v."id" = NEW."ventaId";
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "DevolucionCliente_sucursal" BEFORE INSERT ON "DevolucionCliente"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sucursal_de_devolucion();

CREATE FUNCTION wapsell_sucursal_de_pedido() RETURNS trigger AS $$
BEGIN
  IF NEW."sucursalId" IS NULL THEN
    SELECT s."id" INTO NEW."sucursalId" FROM "Sucursal" s
    WHERE s."businessId" = NEW."businessId" AND (s."atiendeTienda" OR s."principal")
    ORDER BY s."atiendeTienda" DESC LIMIT 1;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Pedido_sucursal" BEFORE INSERT ON "Pedido"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sucursal_de_pedido();

CREATE FUNCTION wapsell_sucursal_principal_por_defecto() RETURNS trigger AS $$
BEGIN
  IF NEW."sucursalId" IS NULL THEN
    SELECT s."id" INTO NEW."sucursalId" FROM "Sucursal" s WHERE s."businessId" = NEW."businessId" AND s."principal";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Compra_sucursal" BEFORE INSERT ON "Compra"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sucursal_principal_por_defecto();
CREATE TRIGGER "Ubicacion_sucursal" BEFORE INSERT ON "Ubicacion"
  FOR EACH ROW EXECUTE FUNCTION wapsell_sucursal_principal_por_defecto();

-- BR-SUC-007: the branch of a fact never changes. To correct it, the fact is voided and done again.
-- Orders are left out: reassigning one is a step of stage E4 (D-SUC-10 A).
CREATE FUNCTION wapsell_sucursal_fija() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'La sucursal de un registro no se cambia (BR-SUC-007)' USING ERRCODE = 'check_violation';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Venta_sucursal_fija" BEFORE UPDATE ON "Venta"
  FOR EACH ROW WHEN (OLD."sucursalId" IS NOT NULL AND NEW."sucursalId" IS DISTINCT FROM OLD."sucursalId") EXECUTE FUNCTION wapsell_sucursal_fija();
CREATE TRIGGER "Compra_sucursal_fija" BEFORE UPDATE ON "Compra"
  FOR EACH ROW WHEN (OLD."sucursalId" IS NOT NULL AND NEW."sucursalId" IS DISTINCT FROM OLD."sucursalId") EXECUTE FUNCTION wapsell_sucursal_fija();
CREATE TRIGGER "DevolucionCliente_sucursal_fija" BEFORE UPDATE ON "DevolucionCliente"
  FOR EACH ROW WHEN (OLD."sucursalId" IS NOT NULL AND NEW."sucursalId" IS DISTINCT FROM OLD."sucursalId") EXECUTE FUNCTION wapsell_sucursal_fija();
