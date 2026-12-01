-- OR-B4-059 — the identity of whoever has a dossier (the team), checked with ARCA's padrón A13
-- from the DNI: the CUIL, the result, the name ARCA gives and when the person consented.
-- Additive only: no dossier loses its approval; the ones that already have a DNI are checked
-- once in the background (rule D6).

-- AlterTable
ALTER TABLE "Legajo" ADD COLUMN     "cuil" TEXT,
ADD COLUMN     "identidadConsentimientoAt" TIMESTAMP(3),
ADD COLUMN     "identidadDni" TEXT,
ADD COLUMN     "identidadEstado" TEXT,
ADD COLUMN     "identidadIntentoAt" TIMESTAMP(3),
ADD COLUMN     "identidadMotivo" TEXT,
ADD COLUMN     "identidadNombre" TEXT,
ADD COLUMN     "identidadVerificadaAt" TIMESTAMP(3);
