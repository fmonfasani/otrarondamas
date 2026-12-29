-- Plan v2 stage H: when each product was last counted, with or without a difference, so the
-- daily suggested count can tell what was never counted or counted long ago.
-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "contadoEn" TIMESTAMP(3);
