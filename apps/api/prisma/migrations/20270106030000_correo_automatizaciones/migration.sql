-- SSD-MAIL-001 v0.9 (EXPAND): list welcome and series, repeating campaigns (D-MAIL-13..15 A).
-- A mail (CorreoMasivoEnvio) now comes from a campaign or from a series step. Platform-level, no
-- business column, no RLS: db-roles/grants.sql revokes CorreoMasivoPaso from wapsell_app.

-- CreateEnum
CREATE TYPE "CorreoMasivoRepetir" AS ENUM ('NUNCA', 'SEMANAL', 'MENSUAL');

-- AlterTable
ALTER TABLE "CorreoMasivoLista" ADD COLUMN     "serieActiva" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serieActivadaEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CorreoMasivoCampana" ADD COLUMN     "repetir" "CorreoMasivoRepetir" NOT NULL DEFAULT 'NUNCA',
ADD COLUMN     "siguienteEn" TIMESTAMP(3),
ADD COLUMN     "sugeridaPara" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CorreoMasivoEnvio" ADD COLUMN     "pasoId" TEXT,
ALTER COLUMN "campanaId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CorreoMasivoPaso" (
    "id" TEXT NOT NULL,
    "listaId" TEXT NOT NULL,
    "dias" INTEGER NOT NULL,
    "asunto" TEXT NOT NULL DEFAULT '',
    "html" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoMasivoPaso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CorreoMasivoPaso_listaId_dias_idx" ON "CorreoMasivoPaso"("listaId", "dias");

-- CreateIndex
CREATE INDEX "CorreoMasivoCampana_repetir_siguienteEn_idx" ON "CorreoMasivoCampana"("repetir", "siguienteEn");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoMasivoEnvio_pasoId_email_key" ON "CorreoMasivoEnvio"("pasoId", "email");

-- AddForeignKey
ALTER TABLE "CorreoMasivoPaso" ADD CONSTRAINT "CorreoMasivoPaso_listaId_fkey" FOREIGN KEY ("listaId") REFERENCES "CorreoMasivoLista"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoMasivoEnvio" ADD CONSTRAINT "CorreoMasivoEnvio_pasoId_fkey" FOREIGN KEY ("pasoId") REFERENCES "CorreoMasivoPaso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

