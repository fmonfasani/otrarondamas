-- GESTION-DESARROLLO-SPEC v0.1, corte 2 — evolution cycles, strategic programs, projects, their
-- milestones and deliverables, and the ticket → project link. Platform-level like corte 1: no
-- business column, so no RLS; wapsell_app has no access (db-roles/grants.sql). Additive only: the
-- one change to an existing table is a new nullable column on DevTicket.

-- AlterTable
ALTER TABLE "DevTicket" ADD COLUMN     "proyectoId" TEXT;

-- CreateTable
CREATE TABLE "DevCiclo" (
    "id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "diagnostico" TEXT NOT NULL DEFAULT '',
    "objetivos" TEXT NOT NULL DEFAULT '',
    "alcance" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'PROPUESTO',
    "responsable" TEXT,
    "inicio" TIMESTAMP(3),
    "cierrePrevisto" TIMESTAMP(3),
    "cierreReal" TIMESTAMP(3),
    "resultados" TEXT,
    "evaluacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevCiclo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevPrograma" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "responsable" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevPrograma_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevProyecto" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "programaId" TEXT,
    "objetivo" TEXT NOT NULL DEFAULT '',
    "justificacion" TEXT NOT NULL DEFAULT '',
    "alcance" TEXT NOT NULL DEFAULT '',
    "exclusiones" TEXT NOT NULL DEFAULT '',
    "responsable" TEXT,
    "prioridad" TEXT NOT NULL DEFAULT 'P3-MEDIA',
    "estado" TEXT NOT NULL DEFAULT 'IDEA',
    "estadoPrevio" TEXT,
    "inicio" TIMESTAMP(3),
    "fechaObjetivo" TIMESTAMP(3),
    "finReal" TIMESTAMP(3),
    "avance" INTEGER NOT NULL DEFAULT 0,
    "criteriosAceptacion" TEXT NOT NULL DEFAULT '',
    "resultado" TEXT,
    "motivo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevProyecto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevProyectoCiclo" (
    "proyectoId" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "alcanceEnCiclo" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "DevProyectoCiclo_pkey" PRIMARY KEY ("proyectoId","cicloId")
);

-- CreateTable
CREATE TABLE "DevHito" (
    "id" TEXT NOT NULL,
    "proyectoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "criterio" TEXT NOT NULL DEFAULT '',
    "fechaPrevista" TIMESTAMP(3),
    "fechaReal" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevHito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevEntregable" (
    "id" TEXT NOT NULL,
    "proyectoId" TEXT NOT NULL,
    "hitoId" TEXT,
    "nombre" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "evidencia" TEXT,
    "aceptadoPor" TEXT,
    "aceptadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevEntregable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevCiclo_numero_key" ON "DevCiclo"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "DevPrograma_codigo_key" ON "DevPrograma"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "DevProyecto_numero_key" ON "DevProyecto"("numero");

-- CreateIndex
CREATE INDEX "DevProyecto_estado_idx" ON "DevProyecto"("estado");

-- CreateIndex
CREATE INDEX "DevHito_proyectoId_idx" ON "DevHito"("proyectoId");

-- CreateIndex
CREATE INDEX "DevEntregable_proyectoId_idx" ON "DevEntregable"("proyectoId");

-- CreateIndex
CREATE INDEX "DevTicket_proyectoId_idx" ON "DevTicket"("proyectoId");

-- AddForeignKey
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "DevProyecto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProyecto" ADD CONSTRAINT "DevProyecto_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "DevPrograma"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProyectoCiclo" ADD CONSTRAINT "DevProyectoCiclo_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "DevProyecto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProyectoCiclo" ADD CONSTRAINT "DevProyectoCiclo_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "DevCiclo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevHito" ADD CONSTRAINT "DevHito_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "DevProyecto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevEntregable" ADD CONSTRAINT "DevEntregable_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "DevProyecto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevEntregable" ADD CONSTRAINT "DevEntregable_hitoId_fkey" FOREIGN KEY ("hitoId") REFERENCES "DevHito"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Closed vocabularies (the API validates them too).
ALTER TABLE "DevCiclo" ADD CONSTRAINT "DevCiclo_estado_check" CHECK ("estado" IN ('PROPUESTO', 'PLANIFICADO', 'ACTIVO', 'EN_TRANSICION', 'CERRADO', 'ARCHIVADO'));
ALTER TABLE "DevPrograma" ADD CONSTRAINT "DevPrograma_estado_check" CHECK ("estado" IN ('ACTIVO', 'PAUSADO', 'CERRADO'));
ALTER TABLE "DevProyecto" ADD CONSTRAINT "DevProyecto_tipo_check" CHECK ("tipo" IN ('TRANSVERSAL', 'HORIZONTAL'));
ALTER TABLE "DevProyecto" ADD CONSTRAINT "DevProyecto_prioridad_check" CHECK ("prioridad" IN ('P1-CRITICA', 'P2-ALTA', 'P3-MEDIA', 'P4-BAJA'));
ALTER TABLE "DevProyecto" ADD CONSTRAINT "DevProyecto_estado_check" CHECK ("estado" IN ('IDEA', 'PROPUESTO', 'EN_EVALUACION', 'APROBADO', 'PLANIFICADO', 'EN_EJECUCION', 'EN_VALIDACION', 'EN_LIBERACION', 'FINALIZADO', 'CANCELADO', 'SUSPENDIDO'));
ALTER TABLE "DevProyecto" ADD CONSTRAINT "DevProyecto_avance_check" CHECK ("avance" BETWEEN 0 AND 100);
ALTER TABLE "DevEntregable" ADD CONSTRAINT "DevEntregable_estado_check" CHECK ("estado" IN ('PENDIENTE', 'ENTREGADO', 'ACEPTADO', 'RECHAZADO', 'DESCARTADO'));

-- Only one cycle is active at a time (spec §5.1).
CREATE UNIQUE INDEX "DevCiclo_un_activo" ON "DevCiclo"("estado") WHERE "estado" = 'ACTIVO';
