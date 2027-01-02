-- ADR-DAT-019 — table privileges of the API roles. Idempotent. The deploy runs it as
-- wapsell_owner after every `prisma migrate deploy`, so a new table is covered in the same
-- deploy that creates it. Every table gets plain data access (never TRUNCATE, REFERENCES or
-- TRIGGER, and never DDL); the exceptions follow.

GRANT USAGE ON SCHEMA public TO wapsell_app, wapsell_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wapsell_app, wapsell_system;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wapsell_app, wapsell_system;

-- Migration history: only the owner.
REVOKE ALL ON "_prisma_migrations" FROM wapsell_app, wapsell_system;

-- Identity and security (FASE-2-BASE-SEGURA §4.1): never inside one business.
REVOKE ALL ON "Comprador", "CompradorToken", "CompradorFavorito", "CompradorDireccion", "PasswordResetToken", "MfaFactor" FROM wapsell_app;

-- Audit trail: nobody edits it. Inside a business it is only appended and read; the system
-- role may delete, only for the 5-year retention (OR-B4-041, AuditService.cleanupOldLogs).
REVOKE UPDATE ON "AuditLog" FROM wapsell_app, wapsell_system;
REVOKE DELETE ON "AuditLog" FROM wapsell_app;

-- SSD-INV-QR-001: the reads of an inventory session are its history; inside a business they are
-- only appended and read. A correction is a new read, never an edit.
REVOKE UPDATE, DELETE ON "LecturaInventario" FROM wapsell_app;

-- SSD-ATR-001: which code an operation came with is a fact; inside a business it is only appended
-- and read.
REVOKE UPDATE, DELETE ON "AttributionCapture" FROM wapsell_app;

-- SSD-COL-001: each version of an agreement's terms is the record of who proposed what; the business
-- and the creator only add new ones.
REVOKE UPDATE, DELETE ON "AgreementTerms" FROM wapsell_app;

-- SSD-STL-001: a month's account with a creator is never deleted, nor a line or a payment of it. What
-- was wrong is annulled or made up for with another line.
REVOKE DELETE ON "Settlement", "SettlementLine", "SettlementPayment" FROM wapsell_app;

-- Global catalogs: read-only inside a business; they change through migrations.
REVOKE INSERT, UPDATE, DELETE ON "Permiso", "CapabilityDefinition", "RoleCapability" FROM wapsell_app;

-- Design System Manager (DSM-WAPSELL-001 §12.1, D-16/D-17): platform-level, no business column.
-- Only the platform-admin path (wapsell_system) reads or writes it; never inside a business.
REVOKE ALL ON "DesignTokenVersion" FROM wapsell_app;

-- Gestión de Desarrollo (GESTION-DESARROLLO-SPEC v0.1, D-GD-1): platform-level, no business column.
-- Only the platform-admin path (wapsell_system) reads or writes it; never inside a business.
-- DevEvento is append-only (its trigger refuses UPDATE and DELETE for every role).
REVOKE ALL ON "DevTicket", "DevTicketComentario", "DevTicketActividad", "DevEvento" FROM wapsell_app;
REVOKE ALL ON "DevCiclo", "DevPrograma", "DevProyecto", "DevProyectoCiclo", "DevHito", "DevEntregable" FROM wapsell_app;
REVOKE ALL ON "DevDecision", "DevDecisionAfecta", "DevRiesgo", "DevDependencia" FROM wapsell_app;
REVOKE ALL ON "DevProceso", "DevProcesoVersion", "DevComponente", "DevComponenteDependencia", "DevDeudaTecnica", "DevProcesoComponente", "DevProyectoProceso" FROM wapsell_app;
REVOKE ALL ON "DevTransicion", "DevRelease", "DevReleaseTicket", "DevReleaseEntregable" FROM wapsell_app;
REVOKE UPDATE, DELETE ON "DevEvento" FROM wapsell_system;

-- F1e base catalogs (Owner 2026-12-11): platform-level, no business column. Inside a business
-- they are only read (RLS shows only the published ones); Wapsell writes them as wapsell_system.
REVOKE INSERT, UPDATE, DELETE ON "CatalogoBase", "CatalogoBaseItem" FROM wapsell_app;

-- SSD-CRE-001 niches (D-CRE-02 A): platform catalog. Inside the app it is only read; Wapsell
-- changes it through migrations or the platform console (wapsell_system).
REVOKE INSERT, UPDATE, DELETE ON "Rubro" FROM wapsell_app;

-- OR-B4-065 «Reportar»: who reported what is Wapsell's alone. A business never reads it, not even
-- the reports about itself.
REVOKE ALL ON "Reporte" FROM wapsell_app;

-- OR-B4-065 «Bloquear»: a store never learns who blocked it.
REVOKE ALL ON "TiendaBloqueada" FROM wapsell_app;

-- SSD-MAIL-001 (D-MAIL-01 A): the platform's own mail, for Wapsell's owner only. Platform-level,
-- no business column; only the platform-admin path (wapsell_system) reads or writes it.
REVOKE ALL ON "CorreoPlataformaBuzon", "CorreoPlataformaMensaje", "CorreoPlataformaAdjunto", "CorreoPlataformaDescarte", "CorreoPlataformaPlantilla",
  "CorreoMasivoLista", "CorreoMasivoContacto", "CorreoMasivoBaja", "CorreoMasivoCampana", "CorreoMasivoEnvio",
  "CorreoMasivoPaso", "CorreoPlataformaEtiqueta", "CorreoPlataformaMensajeEtiqueta", "CorreoPlataformaFiltro"
  FROM wapsell_app;

-- PLAN-PLT-USO-002 fase 2: the daily usage snapshot is the platform's (D-PLT-USO-10 A). Only the
-- platform-admin path (wapsell_system) writes and reads it; never inside a business.
REVOKE ALL ON "UsoFuncionDiario" FROM wapsell_app;
REVOKE ALL ON "UsoPantallaDiario" FROM wapsell_app;
