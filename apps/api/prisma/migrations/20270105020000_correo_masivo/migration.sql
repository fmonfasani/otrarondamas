-- SSD-MAIL-001 v0.8 (EXPAND): mass mail to the platform's own lists (D-MAIL-09..11 A). Platform-level,
-- no business column, no RLS: db-roles/grants.sql revokes these tables from wapsell_app.

-- CreateEnum
CREATE TYPE "CorreoMasivoCampanaEstado" AS ENUM ('BORRADOR', 'PROGRAMADA', 'ENVIANDO', 'ENVIADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "CorreoMasivoEnvioEstado" AS ENUM ('PENDIENTE', 'ENVIANDO', 'ENVIADO', 'ERROR', 'OMITIDO');

-- CreateTable
CREATE TABLE "CorreoMasivoLista" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoMasivoLista_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoMasivoContacto" (
    "id" TEXT NOT NULL,
    "listaId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nombre" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoMasivoContacto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoMasivoBaja" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoMasivoBaja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoMasivoCampana" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "listaId" TEXT NOT NULL,
    "asunto" TEXT NOT NULL DEFAULT '',
    "html" TEXT NOT NULL DEFAULT '',
    "estado" "CorreoMasivoCampanaEstado" NOT NULL DEFAULT 'BORRADOR',
    "programadaPara" TIMESTAMP(3),
    "iniciadaEn" TIMESTAMP(3),
    "terminadaEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoMasivoCampana_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoMasivoEnvio" (
    "id" TEXT NOT NULL,
    "campanaId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nombre" TEXT,
    "estado" "CorreoMasivoEnvioEstado" NOT NULL DEFAULT 'PENDIENTE',
    "proveedorEmailId" TEXT,
    "error" TEXT,
    "enviadoEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoMasivoEnvio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorreoMasivoLista_usuarioId_nombre_key" ON "CorreoMasivoLista"("usuarioId", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoMasivoContacto_listaId_email_key" ON "CorreoMasivoContacto"("listaId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoMasivoBaja_email_key" ON "CorreoMasivoBaja"("email");

-- CreateIndex
CREATE INDEX "CorreoMasivoCampana_estado_programadaPara_idx" ON "CorreoMasivoCampana"("estado", "programadaPara");

-- CreateIndex
CREATE INDEX "CorreoMasivoEnvio_estado_campanaId_idx" ON "CorreoMasivoEnvio"("estado", "campanaId");

-- CreateIndex
CREATE INDEX "CorreoMasivoEnvio_estado_enviadoEn_idx" ON "CorreoMasivoEnvio"("estado", "enviadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoMasivoEnvio_campanaId_email_key" ON "CorreoMasivoEnvio"("campanaId", "email");

-- AddForeignKey
ALTER TABLE "CorreoMasivoLista" ADD CONSTRAINT "CorreoMasivoLista_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoMasivoContacto" ADD CONSTRAINT "CorreoMasivoContacto_listaId_fkey" FOREIGN KEY ("listaId") REFERENCES "CorreoMasivoLista"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoMasivoCampana" ADD CONSTRAINT "CorreoMasivoCampana_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoMasivoCampana" ADD CONSTRAINT "CorreoMasivoCampana_listaId_fkey" FOREIGN KEY ("listaId") REFERENCES "CorreoMasivoLista"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoMasivoEnvio" ADD CONSTRAINT "CorreoMasivoEnvio_campanaId_fkey" FOREIGN KEY ("campanaId") REFERENCES "CorreoMasivoCampana"("id") ON DELETE CASCADE ON UPDATE CASCADE;

