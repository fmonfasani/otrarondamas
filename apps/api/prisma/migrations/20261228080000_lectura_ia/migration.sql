-- CreateEnum
CREATE TYPE "UsoLecturaIA" AS ENUM ('DOCUMENTO_PROVEEDOR', 'ETIQUETA');

-- CreateEnum
CREATE TYPE "ResultadoLecturaIA" AS ENUM ('OK', 'ILEGIBLE', 'TIEMPO_AGOTADO', 'ERROR');

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "cupoLecturasIA" INTEGER NOT NULL DEFAULT 200,
ADD COLUMN     "iaHabilitada" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "LecturaIA" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "uso" "UsoLecturaIA" NOT NULL,
    "resultado" "ResultadoLecturaIA" NOT NULL,
    "consumeCupo" BOOLEAN NOT NULL,
    "proveedorIA" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "hojas" INTEGER NOT NULL,
    "tokensEntrada" INTEGER NOT NULL DEFAULT 0,
    "tokensSalida" INTEGER NOT NULL DEFAULT 0,
    "duracionMs" INTEGER NOT NULL,
    "imagenHash" TEXT,
    "elementos" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LecturaIA_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LecturaIA_businessId_createdAt_idx" ON "LecturaIA"("businessId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LecturaIA_businessId_id_key" ON "LecturaIA"("businessId", "id");

-- AddForeignKey
ALTER TABLE "LecturaIA" ADD CONSTRAINT "LecturaIA_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- D-ALTA-07: the monthly quota is never negative.
ALTER TABLE "Empresa" ADD CONSTRAINT "Empresa_cupoLecturasIA" CHECK ("cupoLecturasIA" >= 0);

-- Counts and times are never negative.
ALTER TABLE "LecturaIA" ADD CONSTRAINT "LecturaIA_valores" CHECK ("hojas" > 0 AND "tokensEntrada" >= 0 AND "tokensSalida" >= 0 AND "duracionMs" >= 0 AND "elementos" >= 0);

-- Each business sees only its own rows.
ALTER TABLE "LecturaIA" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "LecturaIA" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- The log is append-only: no role edits a reading (SSD-CAT-ALTA-001 §18).
CREATE FUNCTION "lectura_ia_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LecturaIA es de solo agregar';
END;
$$;
CREATE TRIGGER "LecturaIA_append_only" BEFORE UPDATE ON "LecturaIA"
  FOR EACH ROW EXECUTE FUNCTION "lectura_ia_append_only"();
