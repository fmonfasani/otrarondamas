-- F1e E1 (Owner 2026-12-11, MERCADERIA-F1E mini-spec) — shared base catalogs, platform-level.
-- Businesses (wapsell_app) only READ the published ones: RLS lets SELECT through for PUBLICADO and
-- has no write policy (so every write is refused), and grants.sql revokes writes too. Wapsell
-- loads them through the platform-admin path (wapsell_system, BYPASSRLS).

-- CreateEnum
CREATE TYPE "TipoCatalogoBase" AS ENUM ('MARCA', 'PLANTILLA_RUBRO');

-- CreateEnum
CREATE TYPE "EstadoCatalogoBase" AS ENUM ('BORRADOR', 'PUBLICADO');

-- CreateTable
CREATE TABLE "CatalogoBase" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" "TipoCatalogoBase" NOT NULL,
    "rubros" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "descripcion" TEXT,
    "estado" "EstadoCatalogoBase" NOT NULL DEFAULT 'BORRADOR',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogoBase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogoBaseItem" (
    "id" TEXT NOT NULL,
    "catalogoId" TEXT NOT NULL,
    "gtin" TEXT,
    "nombre" TEXT NOT NULL,
    "marca" TEXT,
    "unidadBase" "UnidadBase" NOT NULL DEFAULT 'UNIDAD',
    "contenido" TEXT,
    "categoria" TEXT NOT NULL,
    "subcategoria" TEXT,
    "presentaciones" JSONB NOT NULL DEFAULT '[]',
    "orden" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogoBaseItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogoBase_nombre_key" ON "CatalogoBase"("nombre");

-- CreateIndex
CREATE INDEX "CatalogoBaseItem_catalogoId_orden_idx" ON "CatalogoBaseItem"("catalogoId", "orden");

-- CreateIndex
CREATE INDEX "CatalogoBaseItem_gtin_idx" ON "CatalogoBaseItem"("gtin");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogoBaseItem_catalogoId_gtin_key" ON "CatalogoBaseItem"("catalogoId", "gtin");

-- AddForeignKey
ALTER TABLE "CatalogoBaseItem" ADD CONSTRAINT "CatalogoBaseItem_catalogoId_fkey" FOREIGN KEY ("catalogoId") REFERENCES "CatalogoBase"("id") ON DELETE CASCADE ON UPDATE RESTRICT;


-- A barcode is a GTIN shape (the API also checks its check digit).
ALTER TABLE "CatalogoBaseItem" ADD CONSTRAINT "CatalogoBaseItem_gtin_gtin" CHECK ("gtin" IS NULL OR "gtin" ~ '^([0-9]{8}|[0-9]{12,14})$');

-- Read-only for businesses, and only what is published.
ALTER TABLE "CatalogoBase" ENABLE ROW LEVEL SECURITY;
CREATE POLICY publicado_leer ON "CatalogoBase" FOR SELECT USING ("estado" = 'PUBLICADO');

ALTER TABLE "CatalogoBaseItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY publicado_leer ON "CatalogoBaseItem" FOR SELECT USING (
  EXISTS (SELECT 1 FROM "CatalogoBase" c WHERE c."id" = "catalogoId" AND c."estado" = 'PUBLICADO')
);
