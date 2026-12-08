-- GESTION-DESARROLLO-SPEC v0.1, corte 4 — the inventory of business processes (with immutable
-- BPMN 2.0 versions) and of Wapsell's structural components, their technical debt and the
-- process × component and project × process links. Platform-level: no business column, so no
-- RLS; wapsell_app has no access (db-roles/grants.sql). Additive only.

-- CreateTable
CREATE TABLE "DevProceso" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "dominio" TEXT NOT NULL DEFAULT '',
    "objetivo" TEXT NOT NULL DEFAULT '',
    "eventoInicio" TEXT NOT NULL DEFAULT '',
    "actores" TEXT NOT NULL DEFAULT '',
    "modulos" TEXT NOT NULL DEFAULT '',
    "madurez" TEXT NOT NULL DEFAULT 'RELEVADO',
    "responsable" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevProceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevProcesoVersion" (
    "id" TEXT NOT NULL,
    "procesoId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "bpmnXml" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "notas" TEXT NOT NULL DEFAULT '',
    "autorNombre" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevProcesoVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevComponente" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "capa" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "madurez" TEXT NOT NULL DEFAULT 'INICIAL',
    "modulos" TEXT NOT NULL DEFAULT '',
    "responsable" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevComponente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevComponenteDependencia" (
    "origenId" TEXT NOT NULL,
    "destinoId" TEXT NOT NULL,

    CONSTRAINT "DevComponenteDependencia_pkey" PRIMARY KEY ("origenId","destinoId")
);

-- CreateTable
CREATE TABLE "DevDeudaTecnica" (
    "id" TEXT NOT NULL,
    "componenteId" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "impacto" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ABIERTA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevDeudaTecnica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevProcesoComponente" (
    "procesoId" TEXT NOT NULL,
    "componenteId" TEXT NOT NULL,

    CONSTRAINT "DevProcesoComponente_pkey" PRIMARY KEY ("procesoId","componenteId")
);

-- CreateTable
CREATE TABLE "DevProyectoProceso" (
    "proyectoId" TEXT NOT NULL,
    "procesoId" TEXT NOT NULL,

    CONSTRAINT "DevProyectoProceso_pkey" PRIMARY KEY ("proyectoId","procesoId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevProceso_codigo_key" ON "DevProceso"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "DevProcesoVersion_procesoId_version_key" ON "DevProcesoVersion"("procesoId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "DevComponente_codigo_key" ON "DevComponente"("codigo");

-- CreateIndex
CREATE INDEX "DevDeudaTecnica_componenteId_idx" ON "DevDeudaTecnica"("componenteId");

-- AddForeignKey
ALTER TABLE "DevProcesoVersion" ADD CONSTRAINT "DevProcesoVersion_procesoId_fkey" FOREIGN KEY ("procesoId") REFERENCES "DevProceso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevComponenteDependencia" ADD CONSTRAINT "DevComponenteDependencia_origenId_fkey" FOREIGN KEY ("origenId") REFERENCES "DevComponente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevComponenteDependencia" ADD CONSTRAINT "DevComponenteDependencia_destinoId_fkey" FOREIGN KEY ("destinoId") REFERENCES "DevComponente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevDeudaTecnica" ADD CONSTRAINT "DevDeudaTecnica_componenteId_fkey" FOREIGN KEY ("componenteId") REFERENCES "DevComponente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProcesoComponente" ADD CONSTRAINT "DevProcesoComponente_procesoId_fkey" FOREIGN KEY ("procesoId") REFERENCES "DevProceso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProcesoComponente" ADD CONSTRAINT "DevProcesoComponente_componenteId_fkey" FOREIGN KEY ("componenteId") REFERENCES "DevComponente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProyectoProceso" ADD CONSTRAINT "DevProyectoProceso_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "DevProyecto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevProyectoProceso" ADD CONSTRAINT "DevProyectoProceso_procesoId_fkey" FOREIGN KEY ("procesoId") REFERENCES "DevProceso"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Closed vocabularies (the API validates them too).
ALTER TABLE "DevProceso" ADD CONSTRAINT "DevProceso_madurez_check" CHECK ("madurez" IN ('RELEVADO', 'MODELADO_ASIS', 'VERIFICADO', 'TOBE_DISENADO', 'IMPLEMENTADO', 'AUTOMATIZADO'));
ALTER TABLE "DevProceso" ADD CONSTRAINT "DevProceso_codigo_check" CHECK ("codigo" ~ '^[A-Z0-9-]{2,20}$');
ALTER TABLE "DevProcesoVersion" ADD CONSTRAINT "DevProcesoVersion_tipo_check" CHECK ("tipo" IN ('ASIS', 'TOBE'));
ALTER TABLE "DevComponente" ADD CONSTRAINT "DevComponente_capa_check" CHECK ("capa" IN ('PLATAFORMA', 'DATOS', 'SEGURIDAD', 'ERP', 'BPMN', 'INFRAESTRUCTURA', 'FRONTEND', 'TRANSVERSAL'));
ALTER TABLE "DevComponente" ADD CONSTRAINT "DevComponente_madurez_check" CHECK ("madurez" IN ('INEXISTENTE', 'INICIAL', 'OPERATIVO', 'ESTABLE', 'OPTIMIZADO'));
ALTER TABLE "DevComponente" ADD CONSTRAINT "DevComponente_codigo_check" CHECK ("codigo" ~ '^[A-Z0-9-]{2,20}$');
ALTER TABLE "DevComponenteDependencia" ADD CONSTRAINT "DevComponenteDependencia_no_self_check" CHECK ("origenId" <> "destinoId");
ALTER TABLE "DevDeudaTecnica" ADD CONSTRAINT "DevDeudaTecnica_impacto_check" CHECK ("impacto" IN ('ALTO', 'MEDIO', 'BAJO'));
ALTER TABLE "DevDeudaTecnica" ADD CONSTRAINT "DevDeudaTecnica_estado_check" CHECK ("estado" IN ('ABIERTA', 'EN_CURSO', 'SALDADA'));

-- Starting catalog: the processes discovered in the code (Fase 0 §C.1, verified 2026-12-07/08)
-- and the components of the design workbook. Idempotent; the admin edits them afterwards.
INSERT INTO "DevProceso" ("id", "codigo", "nombre", "dominio", "objetivo", "eventoInicio", "actores", "modulos", "madurez", "updatedAt") VALUES
  (gen_random_uuid()::text, 'PR-01', 'Order to Cash (pedido online)', 'Pedidos', 'Que un pedido pagado se acepte o rechace en plazo, se entregue y quede cobrado', 'Pago de Mercado Pago aprobado', 'Cliente, Tienda, Repartidor, Sistema', 'orders, payments, sales, inventory', 'VERIFICADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-02', 'Return to Refund (devolución)', 'Devoluciones', 'Que una devolución autorizada termine con la mercadería ingresada y el dinero devuelto', 'Solicitud de devolución', 'Cliente, Vendedor, Owner, Gestor de stock', 'devoluciones, sales, inventory, cash-register', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-03', 'Cash Management (turno de caja)', 'Caja', 'Que cada turno cierre con el efectivo esperado o con la diferencia autorizada', 'Apertura de caja', 'Cajero, Owner', 'cash-register, authorizations', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-04', 'Venta presencial (POS)', 'Ventas', '', '', '', 'sales', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-05', 'Procure to Pay (compras)', 'Compras', '', '', '', 'purchases', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-06', 'Alta de negocio', 'Plataforma', '', '', '', 'auth, platform-admin', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-07', 'Alta de colaborador', 'Equipo', '', '', '', 'invitations, dossier, membership', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-08', 'Pedidos a Wapsell', 'Plataforma', 'Atender los pedidos de los Owners', 'El Owner crea un pedido', 'Owner, Admin de plataforma', 'pedidos-wapsell, platform-admin', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-09', 'Checkout con pago previo', 'Pagos', '', '', '', 'store, payments', 'RELEVADO', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'PR-10', 'Verificación de identidad ARCA', 'Fiscal', '', '', '', 'arca', 'RELEVADO', CURRENT_TIMESTAMP)
ON CONFLICT ("codigo") DO NOTHING;

INSERT INTO "DevComponente" ("id", "codigo", "nombre", "capa", "madurez", "modulos", "updatedAt") VALUES
  (gen_random_uuid()::text, 'CMP-01', 'Identidad y acceso (login, MFA)', 'PLATAFORMA', 'ESTABLE', 'auth', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-02', 'Multi-tenancy / RLS', 'DATOS', 'ESTABLE', 'prisma, business-context', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-03', 'Autorización canónica', 'SEGURIDAD', 'OPERATIVO', 'authorization, membership', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-04', 'Auditoría', 'TRANSVERSAL', 'OPERATIVO', 'audit, auditoria', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-05', 'Pagos (Mercado Pago)', 'ERP', 'OPERATIVO', 'payments, refunds', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-06', 'Fiscal / ARCA', 'ERP', 'OPERATIVO', 'arca', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-07', 'Mensajería', 'ERP', 'ESTABLE', 'messaging', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-08', 'CI/CD y deploy', 'INFRAESTRUCTURA', 'OPERATIVO', '.github/workflows, scripts', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-09', 'Backups y recuperación', 'INFRAESTRUCTURA', 'OPERATIVO', 'cron del servidor', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-10', 'Observabilidad', 'INFRAESTRUCTURA', 'INICIAL', 'observability, metrics, health', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-11', 'Motor BPMN', 'BPMN', 'INEXISTENTE', '', CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'CMP-12', 'Design System 2.0', 'FRONTEND', 'ESTABLE', 'packages/design-system, design-system', CURRENT_TIMESTAMP)
ON CONFLICT ("codigo") DO NOTHING;
