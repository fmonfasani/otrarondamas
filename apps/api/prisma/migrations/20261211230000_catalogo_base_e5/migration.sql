-- F1e E5 (Owner 2026-12-11): proposals of businesses for the base catalogs. A business-owned
-- table: RLS by business like every other one, and its product is the same business's
-- (composite FK). Wapsell reviews them through the platform path (wapsell_system).

-- CreateEnum
CREATE TYPE "EstadoPropuestaCatalogo" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA');

-- CreateTable
CREATE TABLE "PropuestaCatalogoBase" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "datos" JSONB NOT NULL,
    "comentario" TEXT,
    "estado" "EstadoPropuestaCatalogo" NOT NULL DEFAULT 'PENDIENTE',
    "motivo" TEXT,
    "catalogoId" TEXT,
    "catalogoBaseItemId" TEXT,
    "revisadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropuestaCatalogoBase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PropuestaCatalogoBase_estado_createdAt_idx" ON "PropuestaCatalogoBase"("estado", "createdAt");

-- CreateIndex
CREATE INDEX "PropuestaCatalogoBase_empresaId_productoId_idx" ON "PropuestaCatalogoBase"("empresaId", "productoId");

-- CreateIndex
CREATE UNIQUE INDEX "PropuestaCatalogoBase_empresaId_id_key" ON "PropuestaCatalogoBase"("empresaId", "id");

-- AddForeignKey
ALTER TABLE "PropuestaCatalogoBase" ADD CONSTRAINT "PropuestaCatalogoBase_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PropuestaCatalogoBase" ADD CONSTRAINT "PropuestaCatalogoBase_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "PropuestaCatalogoBase" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PropuestaCatalogoBase" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
