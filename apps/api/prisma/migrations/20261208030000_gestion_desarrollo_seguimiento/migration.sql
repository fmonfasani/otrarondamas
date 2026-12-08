-- GESTION-DESARROLLO-SPEC v0.1, corte 3 — decisions (and the elements they affect), risks and
-- blockers, and dependencies. Platform-level like cortes 1-2: no business column, so no RLS;
-- wapsell_app has no access (db-roles/grants.sql). Additive only. «Elements» are referenced by
-- type and id (TICKET, PROYECTO, CICLO, PROGRAMA); the API checks that each one exists.

-- CreateTable
CREATE TABLE "DevDecision" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "contexto" TEXT NOT NULL DEFAULT '',
    "alternativas" TEXT NOT NULL DEFAULT '',
    "decision" TEXT NOT NULL DEFAULT '',
    "justificacion" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'PROPUESTA',
    "responsable" TEXT,
    "fechaDecision" TIMESTAMP(3),
    "reemplazadaPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevDecisionAfecta" (
    "decisionId" TEXT NOT NULL,
    "tipoEntidad" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,

    CONSTRAINT "DevDecisionAfecta_pkey" PRIMARY KEY ("decisionId","tipoEntidad","entidadId")
);

-- CreateTable
CREATE TABLE "DevRiesgo" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "tipo" TEXT NOT NULL,
    "tipoEntidad" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "probabilidad" TEXT NOT NULL,
    "impacto" TEXT NOT NULL,
    "criticidad" INTEGER NOT NULL,
    "mitigacion" TEXT NOT NULL DEFAULT '',
    "responsable" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ABIERTO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cerradoAt" TIMESTAMP(3),

    CONSTRAINT "DevRiesgo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevDependencia" (
    "id" TEXT NOT NULL,
    "tipoOrigen" TEXT NOT NULL,
    "origenId" TEXT NOT NULL,
    "tipoDestino" TEXT NOT NULL,
    "destinoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'ABIERTA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevDependencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevDecision_numero_key" ON "DevDecision"("numero");

-- CreateIndex
CREATE INDEX "DevDecision_estado_idx" ON "DevDecision"("estado");

-- CreateIndex
CREATE INDEX "DevDecisionAfecta_tipoEntidad_entidadId_idx" ON "DevDecisionAfecta"("tipoEntidad", "entidadId");

-- CreateIndex
CREATE UNIQUE INDEX "DevRiesgo_numero_key" ON "DevRiesgo"("numero");

-- CreateIndex
CREATE INDEX "DevRiesgo_tipoEntidad_entidadId_idx" ON "DevRiesgo"("tipoEntidad", "entidadId");

-- CreateIndex
CREATE INDEX "DevRiesgo_estado_criticidad_idx" ON "DevRiesgo"("estado", "criticidad");

-- CreateIndex
CREATE INDEX "DevDependencia_tipoDestino_destinoId_idx" ON "DevDependencia"("tipoDestino", "destinoId");

-- CreateIndex
CREATE UNIQUE INDEX "DevDependencia_tipoOrigen_origenId_tipoDestino_destinoId_ti_key" ON "DevDependencia"("tipoOrigen", "origenId", "tipoDestino", "destinoId", "tipo");

-- AddForeignKey
ALTER TABLE "DevDecisionAfecta" ADD CONSTRAINT "DevDecisionAfecta_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "DevDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Closed vocabularies (the API validates them too).
ALTER TABLE "DevDecision" ADD CONSTRAINT "DevDecision_estado_check" CHECK ("estado" IN ('PROPUESTA', 'APROBADA', 'RECHAZADA', 'REEMPLAZADA'));
ALTER TABLE "DevDecisionAfecta" ADD CONSTRAINT "DevDecisionAfecta_tipo_check" CHECK ("tipoEntidad" IN ('TICKET', 'PROYECTO', 'CICLO', 'PROGRAMA'));
ALTER TABLE "DevRiesgo" ADD CONSTRAINT "DevRiesgo_tipo_check" CHECK ("tipo" IN ('RIESGO', 'BLOQUEO'));
ALTER TABLE "DevRiesgo" ADD CONSTRAINT "DevRiesgo_entidad_check" CHECK ("tipoEntidad" IN ('TICKET', 'PROYECTO', 'CICLO', 'PROGRAMA'));
ALTER TABLE "DevRiesgo" ADD CONSTRAINT "DevRiesgo_nivel_check" CHECK ("probabilidad" IN ('ALTO', 'MEDIO', 'BAJO') AND "impacto" IN ('ALTO', 'MEDIO', 'BAJO'));
ALTER TABLE "DevRiesgo" ADD CONSTRAINT "DevRiesgo_criticidad_check" CHECK ("criticidad" BETWEEN 1 AND 9);
ALTER TABLE "DevRiesgo" ADD CONSTRAINT "DevRiesgo_estado_check" CHECK ("estado" IN ('ABIERTO', 'MITIGANDO', 'MATERIALIZADO', 'CERRADO'));
ALTER TABLE "DevDependencia" ADD CONSTRAINT "DevDependencia_tipos_check" CHECK ("tipoOrigen" IN ('TICKET', 'PROYECTO', 'CICLO', 'PROGRAMA') AND "tipoDestino" IN ('TICKET', 'PROYECTO', 'CICLO', 'PROGRAMA'));
ALTER TABLE "DevDependencia" ADD CONSTRAINT "DevDependencia_tipo_check" CHECK ("tipo" IN ('BLOQUEA', 'REQUIERE', 'RELACIONADO', 'DUPLICA'));
ALTER TABLE "DevDependencia" ADD CONSTRAINT "DevDependencia_estado_check" CHECK ("estado" IN ('ABIERTA', 'RESUELTA'));
-- An element never depends on itself.
ALTER TABLE "DevDependencia" ADD CONSTRAINT "DevDependencia_no_self_check" CHECK (NOT ("tipoOrigen" = "tipoDestino" AND "origenId" = "destinoId"));
