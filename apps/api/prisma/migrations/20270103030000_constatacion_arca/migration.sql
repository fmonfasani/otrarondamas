-- Plan v2 stage F: what ARCA (WSCDC) said of a supplier's receipt, checked after the load.
-- CreateEnum
CREATE TYPE "ConstatacionArca" AS ENUM ('VERIFICADA', 'RECHAZADA', 'SIN_CONSULTAR');

-- AlterTable
ALTER TABLE "DocumentoProveedor" ADD COLUMN     "arcaConstatacion" "ConstatacionArca",
ADD COLUMN     "arcaConstatadaEn" TIMESTAMP(3),
ADD COLUMN     "arcaDetalle" TEXT;
