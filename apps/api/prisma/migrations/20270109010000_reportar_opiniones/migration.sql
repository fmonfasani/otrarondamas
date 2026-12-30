-- OR-B4-076: the comment of a rating («Opiniones») can be reported, and Wapsell can hide it. Only
-- adds columns, all empty in the rows there are; the rules of "Reporte" that are replaced accept
-- every row there is.

-- AlterTable
ALTER TABLE "ValoracionPedido" ADD COLUMN     "suspendidoAt" TIMESTAMP(3),
ADD COLUMN     "suspensionMotivo" TEXT;

-- AlterTable
ALTER TABLE "Reporte" ADD COLUMN     "opinionId" TEXT;

-- CreateIndex
CREATE INDEX "Reporte_opinionId_estado_idx" ON "Reporte"("opinionId", "estado");

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_comercioId_opinionId_fkey" FOREIGN KEY ("comercioId", "opinionId") REFERENCES "ValoracionPedido"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- OPINION: a customer's comment in a store.
ALTER TABLE "Reporte" DROP CONSTRAINT "Reporte_tipo";
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_tipo" CHECK (
  ("tipo" = 'OPINION') = ("opinionId" IS NOT NULL) AND
  CASE "tipo"
    WHEN 'TIENDA' THEN "comercioId" IS NOT NULL AND num_nonnulls("productoId", "conversationId", "creadorId", "reportadoId") = 0
    WHEN 'PRODUCTO' THEN "comercioId" IS NOT NULL AND "productoId" IS NOT NULL AND num_nonnulls("conversationId", "creadorId", "reportadoId") = 0
    WHEN 'CHAT' THEN "comercioId" IS NOT NULL AND "conversationId" IS NOT NULL AND num_nonnulls("productoId", "creadorId", "reportadoId") = 0
    WHEN 'CREADOR' THEN "creadorId" IS NOT NULL AND num_nonnulls("comercioId", "productoId", "conversationId", "reportadoId") = 0
    WHEN 'PERSONA' THEN "comercioId" IS NOT NULL AND "conversationId" IS NOT NULL AND "productoId" IS NULL AND num_nonnulls("creadorId", "reportadoId") = 1
    WHEN 'OPINION' THEN "comercioId" IS NOT NULL AND num_nonnulls("productoId", "conversationId", "creadorId", "reportadoId") = 0
    ELSE false
  END
);

-- The same person has one open report about the same thing; now also about the same comment.
DROP INDEX "Reporte_uno_abierto";
CREATE UNIQUE INDEX "Reporte_uno_abierto" ON "Reporte" (
  COALESCE("compradorId", "clienteId", "usuarioId"),
  "tipo",
  COALESCE("opinionId", "reportadoId", "conversationId", "productoId", "creadorId", "comercioId")
) WHERE "estado" = 'ABIERTO';
