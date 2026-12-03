-- OR-B4-060 C3 (Owner 2026-12-03): «Pedidos a Wapsell». Adds one table; no existing row changes.

-- CreateTable
CREATE TABLE "PedidoWapsell" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "asunto" TEXT NOT NULL,
    "detalle" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ABIERTO',
    "respuesta" TEXT,
    "creadoPorId" TEXT,
    "atendidoPor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cerradoAt" TIMESTAMP(3),

    CONSTRAINT "PedidoWapsell_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PedidoWapsell_estado_createdAt_idx" ON "PedidoWapsell"("estado", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PedidoWapsell_empresaId_id_key" ON "PedidoWapsell"("empresaId", "id");

-- AddForeignKey
ALTER TABLE "PedidoWapsell" ADD CONSTRAINT "PedidoWapsell_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row-level security by business (ADR-DAT-019). Wapsell reads them as wapsell_system (BYPASSRLS).
ALTER TABLE "PedidoWapsell" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PedidoWapsell" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
