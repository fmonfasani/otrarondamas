-- SSD-COL-001 (Wapsell Red, N3) — campaigns between a business and creators. Four new, empty tables;
-- nothing else changes. No table of payments or balances: the fee is information only (D-RED-02 A).
-- Rollback = DROP TABLE of the four.

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "objetivo" TEXT,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "creadoPorUsuarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignAgreement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "creadorUserId" TEXT NOT NULL,
    "codeId" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PROPUESTO',
    "version" INTEGER NOT NULL DEFAULT 1,
    "turno" TEXT NOT NULL DEFAULT 'CREADOR',
    "aceptadoAt" TIMESTAMP(3),
    "canceladoPor" TEXT,
    "motivoCodigo" TEXT,
    "motivoTexto" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgreementTerms" (
    "businessId" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "honorarioTipo" TEXT NOT NULL,
    "honorarioMonto" DECIMAL(18,2),
    "honorarioPorcentaje" DECIMAL(5,2),
    "notas" TEXT,
    "autor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgreementTerms_pkey" PRIMARY KEY ("businessId","agreementId","version")
);

-- CreateTable
CREATE TABLE "Deliverable" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "fechaLimite" DATE NOT NULL,
    "extensiones" INTEGER NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "evidenciaUrl" TEXT,
    "comentarioRevision" TEXT,
    "enviadoAt" TIMESTAMP(3),
    "revisadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Deliverable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Campaign_businessId_estado_idx" ON "Campaign"("businessId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_businessId_id_key" ON "Campaign"("businessId", "id");

-- CreateIndex
CREATE INDEX "CampaignAgreement_businessId_campaignId_idx" ON "CampaignAgreement"("businessId", "campaignId");

-- CreateIndex
CREATE INDEX "CampaignAgreement_creadorUserId_estado_idx" ON "CampaignAgreement"("creadorUserId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignAgreement_businessId_id_key" ON "CampaignAgreement"("businessId", "id");

-- CreateIndex
CREATE INDEX "Deliverable_estado_fechaLimite_idx" ON "Deliverable"("estado", "fechaLimite");

-- CreateIndex
CREATE UNIQUE INDEX "Deliverable_businessId_id_key" ON "Deliverable"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Deliverable_businessId_agreementId_orden_key" ON "Deliverable"("businessId", "agreementId", "orden");

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_businessId_creadoPorUsuarioId_fkey" FOREIGN KEY ("businessId", "creadoPorUsuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_businessId_campaignId_fkey" FOREIGN KEY ("businessId", "campaignId") REFERENCES "Campaign"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_creadorUserId_fkey" FOREIGN KEY ("creadorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_businessId_codeId_fkey" FOREIGN KEY ("businessId", "codeId") REFERENCES "AttributionCode"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_businessId_agreementId_fkey" FOREIGN KEY ("businessId", "agreementId") REFERENCES "CampaignAgreement"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_businessId_agreementId_fkey" FOREIGN KEY ("businessId", "agreementId") REFERENCES "CampaignAgreement"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- BR-COL-002: one live agreement per creator in a campaign.
CREATE UNIQUE INDEX "CampaignAgreement_un_acuerdo_vivo" ON "CampaignAgreement"("businessId", "campaignId", "creadorUserId") WHERE "estado" IN ('PROPUESTO', 'ACEPTADO', 'EN_CURSO');

-- Allowed values.
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_textos"
  CHECK (char_length("nombre") BETWEEN 3 AND 80 AND ("objetivo" IS NULL OR char_length("objetivo") <= 500));
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_fechas" CHECK ("desde" <= "hasta");
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_estado"
  CHECK ("estado" IN ('BORRADOR', 'ABIERTA', 'POR_CERRAR', 'CERRADA', 'CANCELADA'));
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_estado"
  CHECK ("estado" IN ('PROPUESTO', 'ACEPTADO', 'EN_CURSO', 'CUMPLIDO', 'INCUMPLIDO', 'RECHAZADO', 'RETIRADO', 'CANCELADO'));
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_turno" CHECK ("turno" IN ('COMERCIO', 'CREADOR'));
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_version" CHECK ("version" >= 1);
-- Nothing starts before both parties agreed.
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_aceptado"
  CHECK ("estado" NOT IN ('ACEPTADO', 'EN_CURSO', 'CUMPLIDO', 'INCUMPLIDO') OR "aceptadoAt" IS NOT NULL);
-- BR-COL-011: a cancelled agreement says who and why.
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_cancelado" CHECK (
  ("estado" = 'CANCELADO') = ("canceladoPor" IS NOT NULL)
  AND ("canceladoPor" IS NULL OR "canceladoPor" IN ('COMERCIO', 'CREADOR', 'PLATAFORMA'))
  AND ("estado" <> 'CANCELADO' OR "motivoCodigo" IS NOT NULL));
ALTER TABLE "CampaignAgreement" ADD CONSTRAINT "CampaignAgreement_motivo"
  CHECK ("motivoTexto" IS NULL OR char_length("motivoTexto") <= 300);
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_version" CHECK ("version" >= 1);
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_fechas" CHECK ("desde" <= "hasta");
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_autor" CHECK ("autor" IN ('COMERCIO', 'CREADOR'));
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_honorario" CHECK (
  "honorarioTipo" IN ('FIJO', 'POR_VENTA', 'MIXTO', 'A_CONVENIR')
  AND ("honorarioMonto" IS NULL OR "honorarioMonto" >= 0)
  AND ("honorarioPorcentaje" IS NULL OR "honorarioPorcentaje" BETWEEN 0 AND 100));
ALTER TABLE "AgreementTerms" ADD CONSTRAINT "AgreementTerms_notas" CHECK ("notas" IS NULL OR char_length("notas") <= 1000);
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_orden" CHECK ("orden" BETWEEN 1 AND 20);
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_tipo" CHECK ("tipo" IN ('POST', 'HISTORIA', 'VIDEO', 'RESENA', 'OTRO'));
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_textos" CHECK (
  char_length("descripcion") BETWEEN 3 AND 300
  AND ("comentarioRevision" IS NULL OR char_length("comentarioRevision") <= 500));
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_extensiones" CHECK ("extensiones" BETWEEN 0 AND 1);
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_estado"
  CHECK ("estado" IN ('PENDIENTE', 'ENVIADO', 'CAMBIOS_PEDIDOS', 'APROBADO', 'VENCIDO'));
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_evidencia"
  CHECK ("evidenciaUrl" IS NULL OR ("evidenciaUrl" LIKE 'https://%' AND char_length("evidenciaUrl") BETWEEN 10 AND 500));
-- What was sent has its link and its date.
ALTER TABLE "Deliverable" ADD CONSTRAINT "Deliverable_enviado" CHECK (
  "estado" NOT IN ('ENVIADO', 'CAMBIOS_PEDIDOS', 'APROBADO') OR ("evidenciaUrl" IS NOT NULL AND "enviadoAt" IS NOT NULL));

-- Tenant isolation, as every business table.
ALTER TABLE "Campaign" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Campaign" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "CampaignAgreement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "CampaignAgreement" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "AgreementTerms" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "AgreementTerms" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "Deliverable" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "Deliverable" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- D-COL-11 A: the creator reaches their own agreements too, in any business, by app.user_id. They
-- read and answer; only the business creates an agreement or its deliverables, and nobody but the
-- business reads the campaign.
CREATE POLICY creador_lee ON "CampaignAgreement" FOR SELECT USING ("creadorUserId" = current_setting('app.user_id', true));
CREATE POLICY creador_responde ON "CampaignAgreement" FOR UPDATE USING ("creadorUserId" = current_setting('app.user_id', true)) WITH CHECK ("creadorUserId" = current_setting('app.user_id', true));
CREATE POLICY creador_lee ON "AgreementTerms" FOR SELECT USING (EXISTS (
  SELECT 1 FROM "CampaignAgreement" a
  WHERE a."businessId" = "AgreementTerms"."businessId" AND a."id" = "AgreementTerms"."agreementId" AND a."creadorUserId" = current_setting('app.user_id', true)));
CREATE POLICY creador_propone ON "AgreementTerms" FOR INSERT WITH CHECK ("autor" = 'CREADOR' AND EXISTS (
  SELECT 1 FROM "CampaignAgreement" a
  WHERE a."businessId" = "AgreementTerms"."businessId" AND a."id" = "AgreementTerms"."agreementId" AND a."creadorUserId" = current_setting('app.user_id', true)));
CREATE POLICY creador_lee ON "Deliverable" FOR SELECT USING (EXISTS (
  SELECT 1 FROM "CampaignAgreement" a
  WHERE a."businessId" = "Deliverable"."businessId" AND a."id" = "Deliverable"."agreementId" AND a."creadorUserId" = current_setting('app.user_id', true)));
CREATE POLICY creador_envia ON "Deliverable" FOR UPDATE USING (EXISTS (
  SELECT 1 FROM "CampaignAgreement" a
  WHERE a."businessId" = "Deliverable"."businessId" AND a."id" = "Deliverable"."agreementId" AND a."creadorUserId" = current_setting('app.user_id', true))) WITH CHECK (EXISTS (
  SELECT 1 FROM "CampaignAgreement" a
  WHERE a."businessId" = "Deliverable"."businessId" AND a."id" = "Deliverable"."agreementId" AND a."creadorUserId" = current_setting('app.user_id', true)));
