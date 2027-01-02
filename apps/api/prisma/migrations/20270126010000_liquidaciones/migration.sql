-- SSD-STL-001 (Wapsell Red, N5) — what a business owes each creator, month by month. Three new, empty
-- tables; nothing else changes. They only record: no charge, transfer or balance to withdraw
-- (D-RED-02 A), and nothing here points at Pago or MovimientoCaja.
-- Rollback = DROP TABLE of the three.

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "creadorUserId" TEXT NOT NULL,
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ABIERTA',
    "total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "pagadoMonto" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementLine" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "origenClave" TEXT NOT NULL,
    "agreementId" TEXT,
    "fecha" DATE NOT NULL,
    "monto" DECIMAL(18,2),
    "motivo" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'VIGENTE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SettlementLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementPayment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "referencia" TEXT,
    "comprobanteCreador" TEXT,
    "confirmadoAt" TIMESTAMP(3),
    "noRecibidoAt" TIMESTAMP(3),
    "noRecibidoMotivo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SettlementPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Settlement_businessId_estado_idx" ON "Settlement"("businessId", "estado");

-- CreateIndex
CREATE INDEX "Settlement_creadorUserId_anio_idx" ON "Settlement"("creadorUserId", "anio");

-- CreateIndex
CREATE INDEX "Settlement_estado_anio_mes_idx" ON "Settlement"("estado", "anio", "mes");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_businessId_id_key" ON "Settlement"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_businessId_creadorUserId_anio_mes_key" ON "Settlement"("businessId", "creadorUserId", "anio", "mes");

-- CreateIndex
CREATE INDEX "SettlementLine_businessId_settlementId_idx" ON "SettlementLine"("businessId", "settlementId");

-- CreateIndex
CREATE INDEX "SettlementLine_businessId_agreementId_idx" ON "SettlementLine"("businessId", "agreementId");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementLine_businessId_id_key" ON "SettlementLine"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementLine_businessId_origenClave_key" ON "SettlementLine"("businessId", "origenClave");

-- CreateIndex
CREATE INDEX "SettlementPayment_businessId_settlementId_idx" ON "SettlementPayment"("businessId", "settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementPayment_businessId_id_key" ON "SettlementPayment"("businessId", "id");

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_creadorUserId_fkey" FOREIGN KEY ("creadorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_businessId_settlementId_fkey" FOREIGN KEY ("businessId", "settlementId") REFERENCES "Settlement"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_businessId_agreementId_fkey" FOREIGN KEY ("businessId", "agreementId") REFERENCES "CampaignAgreement"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_businessId_settlementId_fkey" FOREIGN KEY ("businessId", "settlementId") REFERENCES "Settlement"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Allowed values.
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_periodo" CHECK ("anio" BETWEEN 2026 AND 2100 AND "mes" BETWEEN 1 AND 12);
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_estado"
  CHECK ("estado" IN ('ABIERTA', 'A_PAGAR', 'PAGADA_INFORMADA', 'PAGADA_CONFIRMADA', 'EN_DISPUTA'));
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_pagado" CHECK ("pagadoMonto" >= 0);
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_estado" CHECK ("estado" IN ('VIGENTE', 'COMPENSADA', 'ANULADA'));
-- Each kind of line adds or takes off, and only a fixed fee may still have no amount.
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_tipo" CHECK (CASE "tipo"
  WHEN 'FIJO' THEN "monto" IS NULL OR "monto" >= 0
  WHEN 'PORCENTAJE' THEN "monto" IS NOT NULL AND "monto" >= 0
  WHEN 'REVERSION' THEN "monto" IS NOT NULL AND "monto" <= 0
  WHEN 'AJUSTE' THEN "monto" IS NOT NULL AND "monto" <> 0
  WHEN 'PREMIO' THEN "monto" IS NOT NULL AND "monto" > 0
  ELSE false END);
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_acuerdo"
  CHECK ("tipo" IN ('AJUSTE', 'PREMIO') OR "agreementId" IS NOT NULL);
-- BR-STL-007: an adjustment says why.
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_motivo" CHECK (
  ("motivo" IS NULL OR char_length("motivo") <= 300)
  AND ("tipo" <> 'AJUSTE' OR ("motivo" IS NOT NULL AND char_length("motivo") >= 10)));
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_monto" CHECK ("monto" > 0);
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_textos" CHECK (
  ("referencia" IS NULL OR char_length("referencia") <= 120)
  AND ("comprobanteCreador" IS NULL OR char_length("comprobanteCreador") <= 40)
  AND ("noRecibidoMotivo" IS NULL OR char_length("noRecibidoMotivo") BETWEEN 3 AND 300));
-- D-STL-04 A: what did not arrive says why.
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_no_recibido"
  CHECK (("noRecibidoAt" IS NULL) = ("noRecibidoMotivo" IS NULL));

-- Tenant isolation, as every business table.
ALTER TABLE "Settlement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Settlement" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "SettlementLine" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "SettlementLine" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "SettlementPayment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "SettlementPayment" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- D-COL-11 A: the creator reads their own accounts too, in any business, by app.user_id. They only
-- read: their «me llegó» is written by the service, inside the business, once it knows it is theirs.
CREATE POLICY creador_lee ON "Settlement" FOR SELECT USING ("creadorUserId" = current_setting('app.user_id', true));
CREATE POLICY creador_lee ON "SettlementLine" FOR SELECT USING (EXISTS (
  SELECT 1 FROM "Settlement" s
  WHERE s."businessId" = "SettlementLine"."businessId" AND s."id" = "SettlementLine"."settlementId" AND s."creadorUserId" = current_setting('app.user_id', true)));
CREATE POLICY creador_lee ON "SettlementPayment" FOR SELECT USING (EXISTS (
  SELECT 1 FROM "Settlement" s
  WHERE s."businessId" = "SettlementPayment"."businessId" AND s."id" = "SettlementPayment"."settlementId" AND s."creadorUserId" = current_setting('app.user_id', true)));
