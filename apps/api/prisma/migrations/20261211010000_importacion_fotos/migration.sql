-- Bulk load of goods, stage 2 (photos by ZIP) and stage 3 (photos by link): where each photo came
-- from, its alternative text, and the photo part of an import. All columns are nullable: existing
-- rows are untouched.
ALTER TABLE "ProductoFoto" ADD COLUMN "origenArchivo" TEXT;
ALTER TABLE "ProductoFoto" ADD COLUMN "origenUrl" TEXT;
ALTER TABLE "ProductoFoto" ADD COLUMN "textoAlternativo" TEXT;

ALTER TABLE "ImportacionCatalogo" ADD COLUMN "fotos" JSONB;
ALTER TABLE "ImportacionCatalogo" ADD COLUMN "fotosResultado" JSONB;
