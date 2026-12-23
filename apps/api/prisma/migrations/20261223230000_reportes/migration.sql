-- OR-B4-065 «Reportar»: anyone can report a store, a product, a chat or a creator's profile, and
-- Wapsell suspends it or dismisses the report. Expand-only: two nullable columns in Empresa and in
-- Producto, and a new platform table. Nothing that exists changes.

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "suspendidaAt" TIMESTAMP(3),
ADD COLUMN     "suspensionMotivo" TEXT;

-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "suspendidoAt" TIMESTAMP(3),
ADD COLUMN     "suspensionMotivo" TEXT;

-- CreateTable
CREATE TABLE "Reporte" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "comercioId" TEXT,
    "productoId" TEXT,
    "conversationId" TEXT,
    "creadorId" TEXT,
    "motivo" TEXT NOT NULL,
    "detalle" TEXT NOT NULL DEFAULT '',
    "contenido" JSONB NOT NULL,
    "compradorId" TEXT,
    "clienteId" TEXT,
    "usuarioId" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ABIERTO',
    "resolucion" TEXT,
    "resueltoPorId" TEXT,
    "resueltoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reporte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reporte_estado_createdAt_idx" ON "Reporte"("estado", "createdAt");

-- CreateIndex
CREATE INDEX "Reporte_comercioId_estado_idx" ON "Reporte"("comercioId", "estado");

-- CreateIndex
CREATE INDEX "Reporte_creadorId_estado_idx" ON "Reporte"("creadorId", "estado");

-- CreateIndex
CREATE INDEX "Reporte_compradorId_createdAt_idx" ON "Reporte"("compradorId", "createdAt");

-- CreateIndex
CREATE INDEX "Reporte_clienteId_createdAt_idx" ON "Reporte"("clienteId", "createdAt");

-- CreateIndex
CREATE INDEX "Reporte_usuarioId_createdAt_idx" ON "Reporte"("usuarioId", "createdAt");

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_comercioId_fkey" FOREIGN KEY ("comercioId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_comercioId_productoId_fkey" FOREIGN KEY ("comercioId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_conversationId_comercioId_fkey" FOREIGN KEY ("conversationId", "comercioId") REFERENCES "Conversation"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_creadorId_fkey" FOREIGN KEY ("creadorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_compradorId_fkey" FOREIGN KEY ("compradorId") REFERENCES "Comprador"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_clienteId_comercioId_fkey" FOREIGN KEY ("clienteId", "comercioId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_resueltoPorId_fkey" FOREIGN KEY ("resueltoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A suspended product is never published: every public read already asks for "publicado".
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_suspendido" CHECK ("suspendidoAt" IS NULL OR NOT "publicado");

-- What each kind of report points to.
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_tipo" CHECK (
  CASE "tipo"
    WHEN 'TIENDA' THEN "comercioId" IS NOT NULL AND num_nonnulls("productoId", "conversationId", "creadorId") = 0
    WHEN 'PRODUCTO' THEN "comercioId" IS NOT NULL AND "productoId" IS NOT NULL AND num_nonnulls("conversationId", "creadorId") = 0
    WHEN 'CHAT' THEN "comercioId" IS NOT NULL AND "conversationId" IS NOT NULL AND num_nonnulls("productoId", "creadorId") = 0
    WHEN 'CREADOR' THEN "creadorId" IS NOT NULL AND num_nonnulls("comercioId", "productoId", "conversationId") = 0
    ELSE false
  END
);
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_motivo" CHECK (
  "motivo" IN ('OFENSIVO', 'ACOSO', 'SUPLANTACION', 'ESTAFA', 'PROHIBIDO', 'SPAM', 'OTRO')
);
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_textos" CHECK (
  char_length("detalle") <= 1000 AND ("resolucion" IS NULL OR char_length("resolucion") <= 500)
);
-- One person reports; none is left once they delete their account.
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_quien" CHECK (num_nonnulls("compradorId", "clienteId", "usuarioId") <= 1);
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_estado" CHECK (
  "estado" IN ('ABIERTO', 'SUSPENDIDO', 'DESCARTADO', 'RESTITUIDO') AND ("estado" = 'ABIERTO') = ("resueltoAt" IS NULL)
);

-- The same person has one open report about the same thing.
CREATE UNIQUE INDEX "Reporte_uno_abierto" ON "Reporte" (
  COALESCE("compradorId", "clienteId", "usuarioId"),
  "tipo",
  COALESCE("conversationId", "productoId", "creadorId", "comercioId")
) WHERE "estado" = 'ABIERTO';

-- Only Wapsell reads it: no policy, so inside a business there is nothing to see. grants.sql also
-- takes the table away from wapsell_app.
ALTER TABLE "Reporte" ENABLE ROW LEVEL SECURITY;
