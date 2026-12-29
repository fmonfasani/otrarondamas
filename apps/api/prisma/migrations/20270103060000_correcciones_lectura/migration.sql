-- Plan v2 stage I: how many lines the person corrected from the AI reading of each document
-- (null when it was not read with AI), for the supplier's standing.
-- AlterTable
ALTER TABLE "DocumentoProveedor" ADD COLUMN     "correccionesLectura" INTEGER;

ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_correccionesLectura_check"
  CHECK ("correccionesLectura" IS NULL OR "correccionesLectura" >= 0);
