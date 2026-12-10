-- P04-V05 (Owner, 2026-12-10): ratings of delivered orders. Adds one table; no existing row changes.

-- CreateTable
CREATE TABLE "ValoracionPedido" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "pedidoId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "estrellas" INTEGER NOT NULL,
    "comentario" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ValoracionPedido_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ValoracionPedido_estrellas_check" CHECK ("estrellas" BETWEEN 1 AND 5),
    CONSTRAINT "ValoracionPedido_comentario_check" CHECK (char_length("comentario") <= 500)
);

-- CreateIndex
CREATE UNIQUE INDEX "ValoracionPedido_empresaId_id_key" ON "ValoracionPedido"("empresaId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ValoracionPedido_empresaId_pedidoId_key" ON "ValoracionPedido"("empresaId", "pedidoId");

-- CreateIndex
CREATE INDEX "ValoracionPedido_empresaId_createdAt_idx" ON "ValoracionPedido"("empresaId", "createdAt");

-- AddForeignKey
ALTER TABLE "ValoracionPedido" ADD CONSTRAINT "ValoracionPedido_empresaId_pedidoId_fkey" FOREIGN KEY ("empresaId", "pedidoId") REFERENCES "Pedido"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ValoracionPedido" ADD CONSTRAINT "ValoracionPedido_clienteId_empresaId_fkey" FOREIGN KEY ("clienteId", "empresaId") REFERENCES "Cliente"("id", "empresaId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Row-level security by business (ADR-DAT-019).
ALTER TABLE "ValoracionPedido" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ValoracionPedido" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
