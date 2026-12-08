-- GESTION-DESARROLLO-SPEC v0.1, corte 1 (decisiones D-GD-1/D-GD-2, Owner 2026-12-08) — tickets of
-- Wapsell's own evolution. Platform-level, like DesignTokenVersion: no business scope, so no RLS
-- policy; wapsell_app has no access (db-roles/grants.sql). Additive only: no existing table changes.
-- A CLIENTE ticket points to the PedidoWapsell its Owner made; the Owner keeps seeing only that.

-- CreateTable
CREATE TABLE "DevTicket" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "origen" TEXT NOT NULL,
    "naturaleza" TEXT NOT NULL,
    "alcance" TEXT NOT NULL,
    "prioridad" TEXT NOT NULL DEFAULT 'P3-MEDIA',
    "severidad" TEXT NOT NULL DEFAULT 'S3-MENOR',
    "estado" TEXT NOT NULL DEFAULT 'NUEVO',
    "responsable" TEXT,
    "solicitante" TEXT,
    "fechaObjetivo" TIMESTAMP(3),
    "criteriosAceptacion" TEXT NOT NULL DEFAULT '',
    "proximaAccion" TEXT,
    "resolucion" TEXT,
    "bloqueo" TEXT,
    "empresaId" TEXT,
    "pedidoWapsellId" TEXT,
    "creadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resueltoAt" TIMESTAMP(3),
    "cerradoAt" TIMESTAMP(3),

    CONSTRAINT "DevTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevTicketComentario" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "autorId" TEXT,
    "autorNombre" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "visibilidad" TEXT NOT NULL DEFAULT 'INTERNA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevTicketComentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevTicketActividad" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "responsable" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "vence" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevTicketActividad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevEvento" (
    "id" TEXT NOT NULL,
    "entidad" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "antes" JSONB,
    "despues" JSONB,
    "motivo" TEXT,
    "autorId" TEXT,
    "autorNombre" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevEvento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevTicket_numero_key" ON "DevTicket"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "DevTicket_pedidoWapsellId_key" ON "DevTicket"("pedidoWapsellId");

-- CreateIndex
CREATE INDEX "DevTicket_estado_updatedAt_idx" ON "DevTicket"("estado", "updatedAt");

-- CreateIndex
CREATE INDEX "DevTicket_origen_estado_idx" ON "DevTicket"("origen", "estado");

-- CreateIndex
CREATE INDEX "DevTicketComentario_ticketId_createdAt_idx" ON "DevTicketComentario"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "DevTicketActividad_ticketId_idx" ON "DevTicketActividad"("ticketId");

-- CreateIndex
CREATE INDEX "DevEvento_entidad_entidadId_createdAt_idx" ON "DevEvento"("entidad", "entidadId", "createdAt");

-- AddForeignKey
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_pedidoWapsellId_fkey" FOREIGN KEY ("pedidoWapsellId") REFERENCES "PedidoWapsell"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevTicketComentario" ADD CONSTRAINT "DevTicketComentario_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "DevTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevTicketActividad" ADD CONSTRAINT "DevTicketActividad_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "DevTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Closed vocabularies (the API validates them too).
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_origen_check" CHECK ("origen" IN ('INTERNO', 'CLIENTE'));
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_naturaleza_check" CHECK ("naturaleza" IN ('CORRECTIVO', 'EVOLUTIVO'));
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_alcance_check" CHECK ("alcance" IN ('TRANSVERSAL', 'HORIZONTAL'));
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_prioridad_check" CHECK ("prioridad" IN ('P1-CRITICA', 'P2-ALTA', 'P3-MEDIA', 'P4-BAJA'));
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_severidad_check" CHECK ("severidad" IN ('S1-BLOQUEANTE', 'S2-MAYOR', 'S3-MENOR', 'S4-COSMETICA'));
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_estado_check" CHECK ("estado" IN ('NUEVO', 'PENDIENTE_ANALISIS', 'PRIORIZADO', 'PLANIFICADO', 'EN_PROGRESO', 'BLOQUEADO', 'EN_REVISION', 'EN_PRUEBAS', 'RESUELTO', 'CERRADO', 'RECHAZADO'));
-- An INTERNO ticket never points to a Business nor to an Owner's request.
ALTER TABLE "DevTicket" ADD CONSTRAINT "DevTicket_interno_check" CHECK ("origen" = 'CLIENTE' OR ("empresaId" IS NULL AND "pedidoWapsellId" IS NULL));
ALTER TABLE "DevTicketComentario" ADD CONSTRAINT "DevTicketComentario_visibilidad_check" CHECK ("visibilidad" IN ('INTERNA', 'CLIENTE'));
ALTER TABLE "DevTicketActividad" ADD CONSTRAINT "DevTicketActividad_estado_check" CHECK ("estado" IN ('PENDIENTE', 'EN_CURSO', 'BLOQUEADA', 'HECHA', 'DESCARTADA'));

-- Defense in depth (P18-10: every table with a business column has RLS): no Business ever sees a
-- ticket, not even its own (it reads its PedidoWapsell). Only wapsell_system, which bypasses RLS,
-- uses this table, from the platform admin. Not FORCEd, like every other table.
ALTER TABLE "DevTicket" ENABLE ROW LEVEL SECURITY;
CREATE POLICY solo_plataforma ON "DevTicket" USING (false) WITH CHECK (false);

-- The history is append-only: no role edits or deletes an event (spec §11).
CREATE FUNCTION "dev_evento_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'DevEvento es de solo agregar';
END;
$$;
CREATE TRIGGER "DevEvento_append_only" BEFORE UPDATE OR DELETE ON "DevEvento"
  FOR EACH ROW EXECUTE FUNCTION "dev_evento_append_only"();

-- Every existing Owner request becomes its CLIENTE ticket (idempotent; same states mapped §5.4).
INSERT INTO "DevTicket" ("id", "titulo", "descripcion", "origen", "naturaleza", "alcance", "estado",
  "solicitante", "empresaId", "pedidoWapsellId", "resolucion", "createdAt", "updatedAt", "resueltoAt")
SELECT gen_random_uuid()::text, p."asunto", p."detalle", 'CLIENTE', 'EVOLUTIVO', 'HORIZONTAL',
  CASE p."estado" WHEN 'EN_CURSO' THEN 'EN_PROGRESO' WHEN 'RESUELTO' THEN 'RESUELTO'
                  WHEN 'RECHAZADO' THEN 'RECHAZADO' ELSE 'NUEVO' END,
  'Owner', p."empresaId", p."id", p."respuesta", p."createdAt", CURRENT_TIMESTAMP,
  CASE WHEN p."estado" = 'RESUELTO' THEN p."cerradoAt" END
FROM "PedidoWapsell" p
ON CONFLICT ("pedidoWapsellId") DO NOTHING;
