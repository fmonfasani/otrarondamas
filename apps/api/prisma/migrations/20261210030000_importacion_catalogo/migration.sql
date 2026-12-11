-- Bulk load of goods from a spreadsheet (Owner, 2026-12-10): the stored analysis of each upload.
CREATE TYPE "EstadoImportacion" AS ENUM ('ANALIZADA', 'CONFIRMANDO', 'CONFIRMADA');

CREATE TABLE "ImportacionCatalogo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "archivoNombre" TEXT NOT NULL,
    "archivoHash" TEXT NOT NULL,
    "estado" "EstadoImportacion" NOT NULL DEFAULT 'ANALIZADA',
    "resumen" JSONB NOT NULL,
    "filas" JSONB NOT NULL,
    "aplicadas" INTEGER NOT NULL DEFAULT 0,
    "resultado" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmadaAt" TIMESTAMP(3),

    CONSTRAINT "ImportacionCatalogo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ImportacionCatalogo_empresaId_id_key" ON "ImportacionCatalogo"("empresaId", "id");
CREATE INDEX "ImportacionCatalogo_empresaId_createdAt_idx" ON "ImportacionCatalogo"("empresaId", "createdAt");

ALTER TABLE "ImportacionCatalogo" ADD CONSTRAINT "ImportacionCatalogo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Fase 2 (#264): each business sees only its own rows.
ALTER TABLE "ImportacionCatalogo" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ImportacionCatalogo" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
