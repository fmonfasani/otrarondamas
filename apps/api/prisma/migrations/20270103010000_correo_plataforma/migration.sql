-- SSD-MAIL-001 (D-MAIL-01..08 A, Owner 2026-12-29): the platform's own mail, for Wapsell's owner
-- only. Platform-level tables with no business column: no RLS, and never reachable inside a
-- business (grants.sql revokes them from wapsell_app).
-- EXPAND only: new enums and new empty tables. Rollback = DROP the four tables and two enums.

-- CreateEnum
CREATE TYPE "CorreoPlataformaSentido" AS ENUM ('ENTRANTE', 'SALIENTE');

-- CreateEnum
CREATE TYPE "CorreoPlataformaEstado" AS ENUM ('RECIBIDO', 'LISTO', 'ERROR');

-- CreateTable
CREATE TABLE "CorreoPlataformaBuzon" (
    "id" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoPlataformaBuzon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoPlataformaMensaje" (
    "id" TEXT NOT NULL,
    "buzonId" TEXT NOT NULL,
    "sentido" "CorreoPlataformaSentido" NOT NULL,
    "estado" "CorreoPlataformaEstado" NOT NULL DEFAULT 'RECIBIDO',
    "proveedorEmailId" TEXT,
    "messageIdHeader" TEXT,
    "inReplyTo" TEXT,
    "referencias" TEXT,
    "hiloId" TEXT NOT NULL,
    "de" TEXT NOT NULL,
    "para" JSONB NOT NULL,
    "cc" JSONB,
    "asunto" TEXT NOT NULL DEFAULT '',
    "texto" TEXT,
    "html" TEXT,
    "autenticacion" JSONB,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "proximoIntento" TIMESTAMP(3),
    "errorMensaje" TEXT,
    "recibidoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leidoEn" TIMESTAMP(3),
    "archivadoEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoPlataformaMensaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoPlataformaAdjunto" (
    "id" TEXT NOT NULL,
    "mensajeId" TEXT NOT NULL,
    "proveedorAdjuntoId" TEXT,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamano" INTEGER NOT NULL,
    "inline" BOOLEAN NOT NULL DEFAULT false,
    "contentId" TEXT,
    "ruta" TEXT,
    "sha256" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoPlataformaAdjunto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorreoPlataformaDescarte" (
    "id" TEXT NOT NULL,
    "proveedorEmailId" TEXT NOT NULL,
    "de" TEXT NOT NULL,
    "para" JSONB NOT NULL,
    "recibidoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorreoPlataformaDescarte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorreoPlataformaBuzon_direccion_key" ON "CorreoPlataformaBuzon"("direccion");

-- CreateIndex
CREATE INDEX "CorreoPlataformaBuzon_usuarioId_idx" ON "CorreoPlataformaBuzon"("usuarioId");

-- CreateIndex
CREATE INDEX "CorreoPlataformaMensaje_buzonId_archivadoEn_recibidoEn_idx" ON "CorreoPlataformaMensaje"("buzonId", "archivadoEn", "recibidoEn");

-- CreateIndex
CREATE INDEX "CorreoPlataformaMensaje_hiloId_idx" ON "CorreoPlataformaMensaje"("hiloId");

-- CreateIndex
CREATE INDEX "CorreoPlataformaMensaje_estado_proximoIntento_idx" ON "CorreoPlataformaMensaje"("estado", "proximoIntento");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoPlataformaMensaje_buzonId_proveedorEmailId_key" ON "CorreoPlataformaMensaje"("buzonId", "proveedorEmailId");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoPlataformaAdjunto_mensajeId_proveedorAdjuntoId_key" ON "CorreoPlataformaAdjunto"("mensajeId", "proveedorAdjuntoId");

-- CreateIndex
CREATE UNIQUE INDEX "CorreoPlataformaDescarte_proveedorEmailId_key" ON "CorreoPlataformaDescarte"("proveedorEmailId");

-- AddForeignKey
ALTER TABLE "CorreoPlataformaBuzon" ADD CONSTRAINT "CorreoPlataformaBuzon_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaMensaje" ADD CONSTRAINT "CorreoPlataformaMensaje_buzonId_fkey" FOREIGN KEY ("buzonId") REFERENCES "CorreoPlataformaBuzon"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorreoPlataformaAdjunto" ADD CONSTRAINT "CorreoPlataformaAdjunto_mensajeId_fkey" FOREIGN KEY ("mensajeId") REFERENCES "CorreoPlataformaMensaje"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A mailbox address is stored lower case, so the same address cannot exist twice.
ALTER TABLE "CorreoPlataformaBuzon" ADD CONSTRAINT "CorreoPlataformaBuzon_direccion_minusculas"
    CHECK ("direccion" = lower("direccion") AND "direccion" LIKE '%_@_%');
