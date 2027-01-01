-- SSD-ATR-001 (Wapsell Red, N4) — which sales each creator brought. Four new, empty tables; Venta,
-- Pedido and CheckoutPedido do not change (R-RED-012/013). Rollback = DROP TABLE of the four.

-- CreateTable
CREATE TABLE "AttributionCode" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "creadorUserId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PROPUESTO',
    "aceptadoAt" TIMESTAMP(3),
    "creadoPorUsuarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttributionCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributionCapture" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "origenTipo" TEXT NOT NULL,
    "origenId" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "via" TEXT NOT NULL,
    "capturadoAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "linkVistoAt" TIMESTAMP(3),

    CONSTRAINT "AttributionCapture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributionRecord" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "ventaId" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "creadorUserId" TEXT NOT NULL,
    "montoAtribuido" DECIMAL(18,2) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'VIGENTE',
    "eventId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttributionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributionAdjustment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "origenId" TEXT NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "eventId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttributionAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttributionCode_creadorUserId_idx" ON "AttributionCode"("creadorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionCode_businessId_id_key" ON "AttributionCode"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionCode_businessId_codigo_key" ON "AttributionCode"("businessId", "codigo");

-- CreateIndex
CREATE INDEX "AttributionCapture_businessId_codeId_idx" ON "AttributionCapture"("businessId", "codeId");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionCapture_businessId_id_key" ON "AttributionCapture"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionCapture_businessId_origenTipo_origenId_key" ON "AttributionCapture"("businessId", "origenTipo", "origenId");

-- CreateIndex
CREATE INDEX "AttributionRecord_businessId_codeId_createdAt_idx" ON "AttributionRecord"("businessId", "codeId", "createdAt");

-- CreateIndex
CREATE INDEX "AttributionRecord_creadorUserId_createdAt_idx" ON "AttributionRecord"("creadorUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionRecord_businessId_id_key" ON "AttributionRecord"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionRecord_businessId_ventaId_key" ON "AttributionRecord"("businessId", "ventaId");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionRecord_businessId_eventId_key" ON "AttributionRecord"("businessId", "eventId");

-- CreateIndex
CREATE INDEX "AttributionAdjustment_businessId_recordId_idx" ON "AttributionAdjustment"("businessId", "recordId");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionAdjustment_businessId_id_key" ON "AttributionAdjustment"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AttributionAdjustment_businessId_eventId_key" ON "AttributionAdjustment"("businessId", "eventId");

-- AddForeignKey
ALTER TABLE "AttributionCode" ADD CONSTRAINT "AttributionCode_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionCode" ADD CONSTRAINT "AttributionCode_creadorUserId_fkey" FOREIGN KEY ("creadorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionCode" ADD CONSTRAINT "AttributionCode_businessId_creadoPorUsuarioId_fkey" FOREIGN KEY ("businessId", "creadoPorUsuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionCapture" ADD CONSTRAINT "AttributionCapture_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionCapture" ADD CONSTRAINT "AttributionCapture_businessId_codeId_fkey" FOREIGN KEY ("businessId", "codeId") REFERENCES "AttributionCode"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionRecord" ADD CONSTRAINT "AttributionRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionRecord" ADD CONSTRAINT "AttributionRecord_businessId_ventaId_fkey" FOREIGN KEY ("businessId", "ventaId") REFERENCES "Venta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionRecord" ADD CONSTRAINT "AttributionRecord_businessId_codeId_fkey" FOREIGN KEY ("businessId", "codeId") REFERENCES "AttributionCode"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionRecord" ADD CONSTRAINT "AttributionRecord_creadorUserId_fkey" FOREIGN KEY ("creadorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionAdjustment" ADD CONSTRAINT "AttributionAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AttributionAdjustment" ADD CONSTRAINT "AttributionAdjustment_businessId_recordId_fkey" FOREIGN KEY ("businessId", "recordId") REFERENCES "AttributionRecord"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- D-ATR-02 A: one code per creator in a business, until it is BAJA.
CREATE UNIQUE INDEX "AttributionCode_un_codigo_por_creador" ON "AttributionCode"("businessId", "creadorUserId") WHERE "estado" <> 'BAJA';

-- Allowed values.
ALTER TABLE "AttributionCode" ADD CONSTRAINT "AttributionCode_codigo" CHECK ("codigo" ~ '^[A-Z0-9]{3,20}$');
ALTER TABLE "AttributionCode" ADD CONSTRAINT "AttributionCode_estado"
  CHECK ("estado" IN ('PROPUESTO', 'ACTIVO', 'PAUSADO', 'BAJA'));
-- D-ATR-01 A: nothing works before the creator accepts it.
ALTER TABLE "AttributionCode" ADD CONSTRAINT "AttributionCode_aceptado"
  CHECK ("estado" NOT IN ('ACTIVO', 'PAUSADO') OR "aceptadoAt" IS NOT NULL);
ALTER TABLE "AttributionCapture" ADD CONSTRAINT "AttributionCapture_origen"
  CHECK ("origenTipo" IN ('CHECKOUT', 'PEDIDO', 'VENTA'));
ALTER TABLE "AttributionCapture" ADD CONSTRAINT "AttributionCapture_via"
  CHECK ("via" IN ('LINK', 'CODIGO_MOSTRADOR', 'CODIGO_CHECKOUT') AND ("via" = 'LINK') = ("linkVistoAt" IS NOT NULL));
ALTER TABLE "AttributionRecord" ADD CONSTRAINT "AttributionRecord_estado" CHECK ("estado" IN ('VIGENTE', 'REVERTIDA'));
ALTER TABLE "AttributionRecord" ADD CONSTRAINT "AttributionRecord_monto" CHECK ("montoAtribuido" >= 0);
ALTER TABLE "AttributionAdjustment" ADD CONSTRAINT "AttributionAdjustment_motivo" CHECK ("motivo" IN ('ANULACION', 'DEVOLUCION'));
ALTER TABLE "AttributionAdjustment" ADD CONSTRAINT "AttributionAdjustment_monto" CHECK ("monto" < 0);

-- Tenant isolation, as every business table.
ALTER TABLE "AttributionCode" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "AttributionCode" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "AttributionCapture" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "AttributionCapture" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "AttributionRecord" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "AttributionRecord" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "AttributionAdjustment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "AttributionAdjustment" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
