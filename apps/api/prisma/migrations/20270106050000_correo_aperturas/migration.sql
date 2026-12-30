-- SSD-MAIL-001 v0.11 (EXPAND): aperturas y clics de los envíos masivos, como los informa Resend (D-MAIL-19).
-- Solo la primera apertura, el primer clic y cuántos clics: ni IP, ni navegador, ni el enlace.

-- AlterTable
ALTER TABLE "CorreoMasivoEnvio" ADD COLUMN     "abiertoEn" TIMESTAMP(3),
ADD COLUMN     "clicEn" TIMESTAMP(3),
ADD COLUMN     "clics" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "CorreoMasivoEnvio_proveedorEmailId_idx" ON "CorreoMasivoEnvio"("proveedorEmailId");

