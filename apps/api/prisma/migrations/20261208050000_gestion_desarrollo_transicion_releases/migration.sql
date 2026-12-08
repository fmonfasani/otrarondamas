-- GESTION-DESARROLLO-SPEC v0.1, corte 6 — the formal transition that closes an evolution cycle
-- (and the next cycle that starts from it) and software releases, kept apart from cycles (§3.5,
-- §3.7). Platform-level: no business column, so no RLS; wapsell_app has no access
-- (db-roles/grants.sql). Additive only.

-- CreateTable
CREATE TABLE "DevTransicion" (
    "id" TEXT NOT NULL,
    "cicloId" TEXT NOT NULL,
    "alcanzados" TEXT NOT NULL DEFAULT '',
    "parciales" TEXT NOT NULL DEFAULT '',
    "pendientes" TEXT NOT NULL DEFAULT '',
    "aprendizajes" TEXT NOT NULL DEFAULT '',
    "decisiones" TEXT NOT NULL DEFAULT '',
    "oportunidades" TEXT NOT NULL DEFAULT '',
    "propuestas" TEXT NOT NULL DEFAULT '',
    "snapshot" JSONB,
    "siguienteCicloId" TEXT,
    "autorNombre" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevTransicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevRelease" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "nombre" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'PLANIFICADA',
    "cicloId" TEXT,
    "commit" TEXT,
    "pr" TEXT,
    "deploy" TEXT,
    "notas" TEXT NOT NULL DEFAULT '',
    "publicadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevRelease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevReleaseTicket" (
    "releaseId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,

    CONSTRAINT "DevReleaseTicket_pkey" PRIMARY KEY ("releaseId","ticketId")
);

-- CreateTable
CREATE TABLE "DevReleaseEntregable" (
    "releaseId" TEXT NOT NULL,
    "entregableId" TEXT NOT NULL,

    CONSTRAINT "DevReleaseEntregable_pkey" PRIMARY KEY ("releaseId","entregableId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevTransicion_cicloId_key" ON "DevTransicion"("cicloId");

-- CreateIndex
CREATE UNIQUE INDEX "DevTransicion_siguienteCicloId_key" ON "DevTransicion"("siguienteCicloId");

-- CreateIndex
CREATE UNIQUE INDEX "DevRelease_version_key" ON "DevRelease"("version");

-- CreateIndex
CREATE INDEX "DevRelease_cicloId_idx" ON "DevRelease"("cicloId");

-- AddForeignKey
ALTER TABLE "DevTransicion" ADD CONSTRAINT "DevTransicion_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "DevCiclo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevTransicion" ADD CONSTRAINT "DevTransicion_siguienteCicloId_fkey" FOREIGN KEY ("siguienteCicloId") REFERENCES "DevCiclo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevRelease" ADD CONSTRAINT "DevRelease_cicloId_fkey" FOREIGN KEY ("cicloId") REFERENCES "DevCiclo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevReleaseTicket" ADD CONSTRAINT "DevReleaseTicket_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "DevRelease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevReleaseTicket" ADD CONSTRAINT "DevReleaseTicket_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "DevTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevReleaseEntregable" ADD CONSTRAINT "DevReleaseEntregable_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "DevRelease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevReleaseEntregable" ADD CONSTRAINT "DevReleaseEntregable_entregableId_fkey" FOREIGN KEY ("entregableId") REFERENCES "DevEntregable"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "DevRelease" ADD CONSTRAINT "DevRelease_estado_check" CHECK ("estado" IN ('PLANIFICADA', 'PUBLICADA'));
ALTER TABLE "DevRelease" ADD CONSTRAINT "DevRelease_version_check" CHECK ("version" ~ '^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$');
-- A cycle never continues into itself.
ALTER TABLE "DevTransicion" ADD CONSTRAINT "DevTransicion_no_self_check" CHECK ("siguienteCicloId" IS NULL OR "siguienteCicloId" <> "cicloId");
