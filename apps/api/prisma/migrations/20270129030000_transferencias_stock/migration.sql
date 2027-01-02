-- SSD-SUC-001 stage E3 (P-SUC-07): goods that go from one branch to another. New tables only, and the
-- database keeps the rules that must hold whoever writes: two different deposits (BR-SUC-032), and
-- every unit that left is received, damaged, missing or still on the way (BR-SUC-034).
--
-- Rollback: nothing else reads these tables; with no transfer on the way, they can be dropped.

CREATE TYPE "EstadoTransferenciaStock" AS ENUM ('SOLICITADA', 'APROBADA', 'PREPARANDO', 'EN_TRANSITO', 'RECIBIDA_PARCIAL', 'CON_DIFERENCIA', 'RECIBIDA', 'CERRADA', 'RECHAZADA', 'CANCELADA');

CREATE TABLE "TransferenciaStock" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "origenId" TEXT NOT NULL,
    "destinoId" TEXT NOT NULL,
    "estado" "EstadoTransferenciaStock" NOT NULL DEFAULT 'SOLICITADA',
    "version" INTEGER NOT NULL DEFAULT 1,
    "nota" TEXT,
    "motivo" TEXT,
    "solicitadaPorId" TEXT NOT NULL,
    "aprobadaPorId" TEXT,
    "despachadaPorId" TEXT,
    "despachadaAt" TIMESTAMP(3),
    "recibidaPorId" TEXT,
    "recibidaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransferenciaStock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TransferenciaStock_depositos_distintos" CHECK ("origenId" <> "destinoId")
);

CREATE TABLE "TransferenciaStockItem" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "transferenciaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "cantidadSolicitada" DECIMAL(18,4) NOT NULL,
    "cantidadAprobada" DECIMAL(18,4),

    CONSTRAINT "TransferenciaStockItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TransferenciaStockItem_cantidades" CHECK ("cantidadSolicitada" > 0 AND ("cantidadAprobada" IS NULL OR ("cantidadAprobada" >= 0 AND "cantidadAprobada" <= "cantidadSolicitada")))
);

CREATE TABLE "TransferenciaStockLote" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "loteOrigenId" TEXT NOT NULL,
    "numeroLote" TEXT NOT NULL,
    "vencimiento" TIMESTAMP(3),
    "cantidad" DECIMAL(18,4) NOT NULL,
    "costoUnitario" DECIMAL(18,4),
    "cantidadRecibida" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "cantidadDaniada" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "cantidadFaltante" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "cantidadPerdida" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "cantidadAparecida" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "cantidadDevuelta" DECIMAL(18,4) NOT NULL DEFAULT 0,

    CONSTRAINT "TransferenciaStockLote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TransferenciaStockLote_no_negativo" CHECK ("cantidad" > 0 AND "cantidadRecibida" >= 0 AND "cantidadDaniada" >= 0 AND "cantidadFaltante" >= 0 AND "cantidadPerdida" >= 0 AND "cantidadAparecida" >= 0 AND "cantidadDevuelta" >= 0),
    CONSTRAINT "TransferenciaStockLote_enviado" CHECK ("cantidadRecibida" + "cantidadDaniada" + "cantidadFaltante" <= "cantidad"),
    CONSTRAINT "TransferenciaStockLote_resuelto" CHECK ("cantidadPerdida" + "cantidadAparecida" + "cantidadDevuelta" <= "cantidadDaniada" + "cantidadFaltante" AND "cantidadAparecida" <= "cantidadFaltante")
);

CREATE TABLE "TransferenciaStockEvento" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "transferenciaId" TEXT NOT NULL,
    "desde" "EstadoTransferenciaStock",
    "hacia" "EstadoTransferenciaStock" NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "detalle" JSONB,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransferenciaStockEvento_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TransferenciaStock_businessId_id_key" ON "TransferenciaStock"("businessId", "id");
CREATE UNIQUE INDEX "TransferenciaStock_businessId_numero_key" ON "TransferenciaStock"("businessId", "numero");
CREATE INDEX "TransferenciaStock_businessId_estado_updatedAt_idx" ON "TransferenciaStock"("businessId", "estado", "updatedAt");
CREATE INDEX "TransferenciaStock_businessId_origenId_idx" ON "TransferenciaStock"("businessId", "origenId");
CREATE INDEX "TransferenciaStock_businessId_destinoId_idx" ON "TransferenciaStock"("businessId", "destinoId");
CREATE UNIQUE INDEX "TransferenciaStockItem_businessId_id_key" ON "TransferenciaStockItem"("businessId", "id");
CREATE UNIQUE INDEX "TransferenciaStockItem_transferenciaId_productoId_key" ON "TransferenciaStockItem"("transferenciaId", "productoId");
CREATE INDEX "TransferenciaStockItem_businessId_productoId_idx" ON "TransferenciaStockItem"("businessId", "productoId");
CREATE UNIQUE INDEX "TransferenciaStockLote_businessId_id_key" ON "TransferenciaStockLote"("businessId", "id");
CREATE UNIQUE INDEX "TransferenciaStockLote_itemId_loteOrigenId_key" ON "TransferenciaStockLote"("itemId", "loteOrigenId");
CREATE INDEX "TransferenciaStockLote_businessId_loteOrigenId_idx" ON "TransferenciaStockLote"("businessId", "loteOrigenId");
CREATE UNIQUE INDEX "TransferenciaStockEvento_businessId_idempotencyKey_key" ON "TransferenciaStockEvento"("businessId", "idempotencyKey");
CREATE INDEX "TransferenciaStockEvento_businessId_transferenciaId_created_idx" ON "TransferenciaStockEvento"("businessId", "transferenciaId", "createdAt");

ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_origenId_fkey" FOREIGN KEY ("businessId", "origenId") REFERENCES "Ubicacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_destinoId_fkey" FOREIGN KEY ("businessId", "destinoId") REFERENCES "Ubicacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_solicitadaPorId_fkey" FOREIGN KEY ("businessId", "solicitadaPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_aprobadaPorId_fkey" FOREIGN KEY ("businessId", "aprobadaPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_despachadaPorId_fkey" FOREIGN KEY ("businessId", "despachadaPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStock" ADD CONSTRAINT "TransferenciaStock_businessId_recibidaPorId_fkey" FOREIGN KEY ("businessId", "recibidaPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStockItem" ADD CONSTRAINT "TransferenciaStockItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferenciaStockItem" ADD CONSTRAINT "TransferenciaStockItem_businessId_transferenciaId_fkey" FOREIGN KEY ("businessId", "transferenciaId") REFERENCES "TransferenciaStock"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStockItem" ADD CONSTRAINT "TransferenciaStockItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStockLote" ADD CONSTRAINT "TransferenciaStockLote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferenciaStockLote" ADD CONSTRAINT "TransferenciaStockLote_businessId_itemId_fkey" FOREIGN KEY ("businessId", "itemId") REFERENCES "TransferenciaStockItem"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStockLote" ADD CONSTRAINT "TransferenciaStockLote_businessId_loteOrigenId_fkey" FOREIGN KEY ("businessId", "loteOrigenId") REFERENCES "Lote"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStockEvento" ADD CONSTRAINT "TransferenciaStockEvento_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TransferenciaStockEvento" ADD CONSTRAINT "TransferenciaStockEvento_businessId_transferenciaId_fkey" FOREIGN KEY ("businessId", "transferenciaId") REFERENCES "TransferenciaStock"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "TransferenciaStockEvento" ADD CONSTRAINT "TransferenciaStockEvento_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Each business sees only its own rows.
ALTER TABLE "TransferenciaStock" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "TransferenciaStock" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "TransferenciaStockItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "TransferenciaStockItem" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "TransferenciaStockLote" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "TransferenciaStockLote" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "TransferenciaStockEvento" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "TransferenciaStockEvento" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
