-- OR-B4-067 «Reportar» and «Bloquear» from the business's side: a team blocks a customer or a
-- creator, who can no longer write to that business, and reports them to Wapsell, which may
-- suspend them from every chat. Expand-only: nullable columns and a new business-owned table. The
-- two rules of "Reporte" that are replaced accept every row there is.

-- AlterTable
ALTER TABLE "Cliente" ADD COLUMN     "suspendidoAt" TIMESTAMP(3),
ADD COLUMN     "suspensionMotivo" TEXT;

-- AlterTable
ALTER TABLE "Comprador" ADD COLUMN     "suspendidoAt" TIMESTAMP(3),
ADD COLUMN     "suspensionMotivo" TEXT;

-- AlterTable
ALTER TABLE "Reporte" ADD COLUMN     "reportadoId" TEXT;

-- CreateTable
CREATE TABLE "PersonaBloqueada" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clienteId" TEXT,
    "personaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonaBloqueada_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PersonaBloqueada_clienteId_businessId_key" ON "PersonaBloqueada"("clienteId", "businessId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonaBloqueada_personaId_businessId_key" ON "PersonaBloqueada"("personaId", "businessId");

-- CreateIndex
CREATE INDEX "PersonaBloqueada_businessId_idx" ON "PersonaBloqueada"("businessId");

-- CreateIndex
CREATE INDEX "Reporte_reportadoId_estado_idx" ON "Reporte"("reportadoId", "estado");

-- AddForeignKey
ALTER TABLE "PersonaBloqueada" ADD CONSTRAINT "PersonaBloqueada_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonaBloqueada" ADD CONSTRAINT "PersonaBloqueada_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PersonaBloqueada" ADD CONSTRAINT "PersonaBloqueada_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_reportadoId_comercioId_fkey" FOREIGN KEY ("reportadoId", "comercioId") REFERENCES "Cliente"("id", "businessId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A customer of the business or a creator (a person), one of the two.
ALTER TABLE "PersonaBloqueada" ADD CONSTRAINT "PersonaBloqueada_quien" CHECK (num_nonnulls("clienteId", "personaId") = 1);

-- Each business sees only its own rows.
ALTER TABLE "PersonaBloqueada" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PersonaBloqueada" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- PERSONA: whom a team reports from a chat, a customer or a creator.
ALTER TABLE "Reporte" DROP CONSTRAINT "Reporte_tipo";
ALTER TABLE "Reporte" ADD CONSTRAINT "Reporte_tipo" CHECK (
  CASE "tipo"
    WHEN 'TIENDA' THEN "comercioId" IS NOT NULL AND num_nonnulls("productoId", "conversationId", "creadorId", "reportadoId") = 0
    WHEN 'PRODUCTO' THEN "comercioId" IS NOT NULL AND "productoId" IS NOT NULL AND num_nonnulls("conversationId", "creadorId", "reportadoId") = 0
    WHEN 'CHAT' THEN "comercioId" IS NOT NULL AND "conversationId" IS NOT NULL AND num_nonnulls("productoId", "creadorId", "reportadoId") = 0
    WHEN 'CREADOR' THEN "creadorId" IS NOT NULL AND num_nonnulls("comercioId", "productoId", "conversationId", "reportadoId") = 0
    WHEN 'PERSONA' THEN "comercioId" IS NOT NULL AND "conversationId" IS NOT NULL AND "productoId" IS NULL AND num_nonnulls("creadorId", "reportadoId") = 1
    ELSE false
  END
);

-- The same person has one open report about the same thing; now also about the same customer.
DROP INDEX "Reporte_uno_abierto";
CREATE UNIQUE INDEX "Reporte_uno_abierto" ON "Reporte" (
  COALESCE("compradorId", "clienteId", "usuarioId"),
  "tipo",
  COALESCE("reportadoId", "conversationId", "productoId", "creadorId", "comercioId")
) WHERE "estado" = 'ABIERTO';
