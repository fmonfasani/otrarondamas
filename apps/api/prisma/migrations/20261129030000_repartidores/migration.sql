-- Fase 5 (OR-B4-054) — couriers. Who carries each order, the code the customer tells them (no
-- code, no delivery), where the courier was while carrying it (deleted after 30 days) and what
-- the store paid each courier (the delivery fee is 100 % theirs). Additive only.

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN "repartidorId" TEXT,
ADD COLUMN "codigoEntrega" TEXT,
ADD COLUMN "intentosCodigo" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "pagoRepartidorId" TEXT;

-- CreateTable
CREATE TABLE "PosicionRepartidor" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "pedidoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosicionRepartidor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PagoRepartidor" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "repartidorId" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "envios" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PagoRepartidor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Pedido_empresaId_repartidorId_estado_idx" ON "Pedido"("empresaId", "repartidorId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "PosicionRepartidor_empresaId_id_key" ON "PosicionRepartidor"("empresaId", "id");

-- CreateIndex
CREATE INDEX "PosicionRepartidor_empresaId_pedidoId_createdAt_idx" ON "PosicionRepartidor"("empresaId", "pedidoId", "createdAt");

-- CreateIndex
CREATE INDEX "PosicionRepartidor_createdAt_idx" ON "PosicionRepartidor"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PagoRepartidor_empresaId_id_key" ON "PagoRepartidor"("empresaId", "id");

-- CreateIndex
CREATE INDEX "PagoRepartidor_empresaId_repartidorId_idx" ON "PagoRepartidor"("empresaId", "repartidorId");

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_empresaId_repartidorId_fkey" FOREIGN KEY ("empresaId", "repartidorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Pedido" ADD CONSTRAINT "Pedido_empresaId_pagoRepartidorId_fkey" FOREIGN KEY ("empresaId", "pagoRepartidorId") REFERENCES "PagoRepartidor"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_empresaId_pedidoId_fkey" FOREIGN KEY ("empresaId", "pedidoId") REFERENCES "Pedido"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PosicionRepartidor" ADD CONSTRAINT "PosicionRepartidor_empresaId_usuarioId_fkey" FOREIGN KEY ("empresaId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PagoRepartidor" ADD CONSTRAINT "PagoRepartidor_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoRepartidor" ADD CONSTRAINT "PagoRepartidor_empresaId_repartidorId_fkey" FOREIGN KEY ("empresaId", "repartidorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Fase 2 (ADR-DAT-019): one business per connection, like every business table.
ALTER TABLE "PosicionRepartidor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PosicionRepartidor" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
ALTER TABLE "PagoRepartidor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "PagoRepartidor" USING ("empresaId" = current_setting('app.business_id', true)) WITH CHECK ("empresaId" = current_setting('app.business_id', true));
