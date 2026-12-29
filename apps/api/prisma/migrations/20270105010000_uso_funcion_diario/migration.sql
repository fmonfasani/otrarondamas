-- PLAN-PLT-USO-002 fase 2: indexes for the usage map over the audit trail, and the daily snapshot of
-- how each Business uses each subfunción. EXPAND only: two indexes and one new business table.
-- Rollback = DROP TABLE "UsoFuncionDiario"; DROP INDEX "AuditLog_businessId_fechaHora_idx";
-- DROP INDEX "AuditLog_accion_fechaHora_idx".

-- CreateIndex
CREATE INDEX "AuditLog_businessId_fechaHora_idx" ON "AuditLog"("businessId", "fechaHora");

-- CreateIndex
CREATE INDEX "AuditLog_accion_fechaHora_idx" ON "AuditLog"("accion", "fechaHora");

-- CreateTable
CREATE TABLE "UsoFuncionDiario" (
    "businessId" TEXT NOT NULL,
    "dia" DATE NOT NULL,
    "subfuncion" TEXT NOT NULL,
    "eventos" INTEGER NOT NULL DEFAULT 0,
    "personas" INTEGER NOT NULL DEFAULT 0,
    "configurado" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsoFuncionDiario_pkey" PRIMARY KEY ("businessId","dia","subfuncion")
);

-- CreateIndex
CREATE INDEX "UsoFuncionDiario_dia_subfuncion_idx" ON "UsoFuncionDiario"("dia", "subfuncion");

-- AddForeignKey
ALTER TABLE "UsoFuncionDiario" ADD CONSTRAINT "UsoFuncionDiario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Counts are never negative.
ALTER TABLE "UsoFuncionDiario" ADD CONSTRAINT "UsoFuncionDiario_conteos" CHECK ("eventos" >= 0 AND "personas" >= 0);

-- Tenant isolation, as every business table.
ALTER TABLE "UsoFuncionDiario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "UsoFuncionDiario" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
