-- SSD-MAIL-001 v0.10 (EXPAND): Papelera, etiquetas y filtros de la bandeja de Plataforma (D-MAIL-16..18).
-- Tablas de plataforma, sin businessId ni RLS: db-roles/grants.sql se las quita a wapsell_app.

-- CreateEnum
CREATE TYPE "CorreoPlataformaFiltroCampo" AS ENUM ('DE', 'PARA', 'ASUNTO');

-- AlterTable
ALTER TABLE "CorreoPlataformaMensaje" ADD COLUMN     "eliminadoEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CorreoPlataformaEtiqueta" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'gris',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoPlataformaEtiqueta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoPlataformaMensajeEtiqueta" (
    "mensajeId" TEXT NOT NULL,
    "etiquetaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoPlataformaMensajeEtiqueta_pkey" PRIMARY KEY ("mensajeId","etiquetaId")
);

-- CreateTable
CREATE TABLE "CorreoPlataformaFiltro" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "buzonId" TEXT,
    "campo" "CorreoPlataformaFiltroCampo" NOT NULL,
    "contiene" TEXT NOT NULL,
    "etiquetaId" TEXT,
    "archivar" BOOLEAN NOT NULL DEFAULT false,
    "marcarLeido" BOOLEAN NOT NULL DEFAULT false,
    "papelera" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoPlataformaFiltro_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorreoPlataformaEtiqueta_usuarioId_nombre_key" ON "CorreoPlataformaEtiqueta"("usuarioId", "nombre");

-- CreateIndex
CREATE INDEX "CorreoPlataformaMensajeEtiqueta_etiquetaId_idx" ON "CorreoPlataformaMensajeEtiqueta"("etiquetaId");

-- CreateIndex
CREATE INDEX "CorreoPlataformaFiltro_usuarioId_idx" ON "CorreoPlataformaFiltro"("usuarioId");

-- CreateIndex
CREATE INDEX "CorreoPlataformaMensaje_eliminadoEn_idx" ON "CorreoPlataformaMensaje"("eliminadoEn");

-- AddForeignKey
ALTER TABLE "CorreoPlataformaEtiqueta" ADD CONSTRAINT "CorreoPlataformaEtiqueta_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaMensajeEtiqueta" ADD CONSTRAINT "CorreoPlataformaMensajeEtiqueta_mensajeId_fkey" FOREIGN KEY ("mensajeId") REFERENCES "CorreoPlataformaMensaje"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaMensajeEtiqueta" ADD CONSTRAINT "CorreoPlataformaMensajeEtiqueta_etiquetaId_fkey" FOREIGN KEY ("etiquetaId") REFERENCES "CorreoPlataformaEtiqueta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaFiltro" ADD CONSTRAINT "CorreoPlataformaFiltro_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaFiltro" ADD CONSTRAINT "CorreoPlataformaFiltro_buzonId_fkey" FOREIGN KEY ("buzonId") REFERENCES "CorreoPlataformaBuzon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaFiltro" ADD CONSTRAINT "CorreoPlataformaFiltro_etiquetaId_fkey" FOREIGN KEY ("etiquetaId") REFERENCES "CorreoPlataformaEtiqueta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

