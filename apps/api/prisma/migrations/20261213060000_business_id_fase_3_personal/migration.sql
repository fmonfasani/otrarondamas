-- T-12 fase 3, dominio «personal y permisos» (D1 §4.4, fila 3 de la tabla de fases; clase B1).
-- 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 8 tablas del dominio (Invitacion, Legajo, DocumentoLegajo, RolNegocio, RolNegocioPermiso,
-- RoleTemplate, UsuarioPermiso, Autorizacion) pasan a usar "businessId" como columna de negocio.
-- Filas en producción (conteo del Owner del 2026-12-13, solo lectura): RolNegocioPermiso 664,
-- RolNegocio 32, Legajo 3, DocumentoLegajo 2, Invitacion 1, el resto 0. El VALIDATE y los índices
-- nuevos recorren esas pocas filas.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer otra vez: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--      RoleTemplate no: es global, su "empresaId" es opcional y la fase 2 no le puso CHECK.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Crea índices únicos espejo sobre "businessId" antes de mover las FKs, porque las FKs nuevas
--      que apuntan a una tabla del dominio los necesitan como destino.
--   4. Borra las FKs y los índices no únicos sobre "empresaId" y los crea sobre "businessId" con
--      los nombres que genera Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda
--      fila nueva y se validan en la fase 4. Las que apuntan a Usuario y Cliente siguen apuntando a
--      su "empresaId": esos dominios todavía no pasaron a la fase 3.
--   5. Las FKs de caja y auditoría que apuntan a Autorizacion (ArqueoCaja, AuditLog) mantienen su
--      columna de origen y su nombre; solo cambia el destino, de ("empresaId", "id") a
--      ("businessId", "id"). Su origen pasa a "businessId" en la fase 3 de su dominio.
--   6. Deja los índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando): la imagen anterior
--      puede hacer upsert con ON CONFLICT sobre esas columnas. Se borran en la fase 4.
--
-- Imagen anterior (fase 1 del dominio): escribe "empresaId", el trigger completa "businessId" y
-- las FKs nuevas validan ese valor. La política RLS "negocio" sigue sobre "empresaId" hasta la
-- fase 4; el trigger mantiene las dos columnas iguales.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs e
-- índices viejos con las sentencias de las migraciones anteriores, borrar los nuevos y volver
-- "empresaId" a NOT NULL.

-- 1 y 2. Nulidad.
ALTER TABLE "Autorizacion" VALIDATE CONSTRAINT "Autorizacion_businessId_not_null";
ALTER TABLE "Autorizacion" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Autorizacion" DROP CONSTRAINT "Autorizacion_businessId_not_null";
ALTER TABLE "Autorizacion" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "DocumentoLegajo" VALIDATE CONSTRAINT "DocumentoLegajo_businessId_not_null";
ALTER TABLE "DocumentoLegajo" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "DocumentoLegajo" DROP CONSTRAINT "DocumentoLegajo_businessId_not_null";
ALTER TABLE "DocumentoLegajo" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Invitacion" VALIDATE CONSTRAINT "Invitacion_businessId_not_null";
ALTER TABLE "Invitacion" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Invitacion" DROP CONSTRAINT "Invitacion_businessId_not_null";
ALTER TABLE "Invitacion" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Legajo" VALIDATE CONSTRAINT "Legajo_businessId_not_null";
ALTER TABLE "Legajo" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Legajo" DROP CONSTRAINT "Legajo_businessId_not_null";
ALTER TABLE "Legajo" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "RolNegocio" VALIDATE CONSTRAINT "RolNegocio_businessId_not_null";
ALTER TABLE "RolNegocio" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "RolNegocio" DROP CONSTRAINT "RolNegocio_businessId_not_null";
ALTER TABLE "RolNegocio" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "RolNegocioPermiso" VALIDATE CONSTRAINT "RolNegocioPermiso_businessId_not_null";
ALTER TABLE "RolNegocioPermiso" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "RolNegocioPermiso" DROP CONSTRAINT "RolNegocioPermiso_businessId_not_null";
ALTER TABLE "RolNegocioPermiso" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "UsuarioPermiso" VALIDATE CONSTRAINT "UsuarioPermiso_businessId_not_null";
ALTER TABLE "UsuarioPermiso" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "UsuarioPermiso" DROP CONSTRAINT "UsuarioPermiso_businessId_not_null";
ALTER TABLE "UsuarioPermiso" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 6).
CREATE UNIQUE INDEX "Autorizacion_businessId_id_key" ON "Autorizacion"("businessId", "id");
CREATE UNIQUE INDEX "Legajo_clienteId_businessId_key" ON "Legajo"("clienteId", "businessId");
CREATE UNIQUE INDEX "Legajo_businessId_id_key" ON "Legajo"("businessId", "id");
CREATE UNIQUE INDEX "Legajo_businessId_usuarioId_key" ON "Legajo"("businessId", "usuarioId");
CREATE UNIQUE INDEX "RolNegocio_businessId_codigo_key" ON "RolNegocio"("businessId", "codigo");
CREATE UNIQUE INDEX "RolNegocio_businessId_id_key" ON "RolNegocio"("businessId", "id");

-- 4. FKs viejas del dominio sobre "empresaId".
ALTER TABLE "Autorizacion" DROP CONSTRAINT "Autorizacion_empresaId_autorizadorId_fkey";
ALTER TABLE "Autorizacion" DROP CONSTRAINT "Autorizacion_empresaId_fkey";
ALTER TABLE "DocumentoLegajo" DROP CONSTRAINT "DocumentoLegajo_empresaId_legajoId_fkey";
ALTER TABLE "Invitacion" DROP CONSTRAINT "Invitacion_empresaId_fkey";
ALTER TABLE "Invitacion" DROP CONSTRAINT "Invitacion_empresaId_invitadoPorId_fkey";
ALTER TABLE "Legajo" DROP CONSTRAINT "Legajo_clienteId_empresaId_fkey";
ALTER TABLE "Legajo" DROP CONSTRAINT "Legajo_empresaId_usuarioId_fkey";
ALTER TABLE "RolNegocioPermiso" DROP CONSTRAINT "RolNegocioPermiso_empresaId_rolId_fkey";
ALTER TABLE "RolNegocio" DROP CONSTRAINT "RolNegocio_empresaId_fkey";
ALTER TABLE "UsuarioPermiso" DROP CONSTRAINT "UsuarioPermiso_empresaId_usuarioId_fkey";

-- 5. FKs de otros dominios que apuntan al dominio sobre "empresaId".
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_empresaId_autorizacionId_fkey";
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_empresaId_autorizacionId_fkey";

-- 4. Índices no únicos viejos sobre "empresaId".
DROP INDEX "RolNegocioPermiso_empresaId_idx";

-- 4. Índices no únicos sobre "businessId".
CREATE INDEX "RolNegocioPermiso_businessId_idx" ON "RolNegocioPermiso"("businessId");

-- 4. FKs del dominio sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "Autorizacion" ADD CONSTRAINT "Autorizacion_businessId_autorizadorId_fkey" FOREIGN KEY ("businessId", "autorizadorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Autorizacion" ADD CONSTRAINT "Autorizacion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "DocumentoLegajo" ADD CONSTRAINT "DocumentoLegajo_businessId_legajoId_fkey" FOREIGN KEY ("businessId", "legajoId") REFERENCES "Legajo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Invitacion" ADD CONSTRAINT "Invitacion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Invitacion" ADD CONSTRAINT "Invitacion_businessId_invitadoPorId_fkey" FOREIGN KEY ("businessId", "invitadoPorId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Legajo" ADD CONSTRAINT "Legajo_clienteId_businessId_fkey" FOREIGN KEY ("clienteId", "businessId") REFERENCES "Cliente"("id", "empresaId") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Legajo" ADD CONSTRAINT "Legajo_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "RolNegocioPermiso" ADD CONSTRAINT "RolNegocioPermiso_businessId_rolId_fkey" FOREIGN KEY ("businessId", "rolId") REFERENCES "RolNegocio"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "RolNegocio" ADD CONSTRAINT "RolNegocio_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "UsuarioPermiso" ADD CONSTRAINT "UsuarioPermiso_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;

-- 5. FKs de otros dominios, mismo origen, destino ("businessId", ...), NOT VALID.
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_empresaId_autorizacionId_fkey" FOREIGN KEY ("empresaId", "autorizacionId") REFERENCES "Autorizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_empresaId_autorizacionId_fkey" FOREIGN KEY ("empresaId", "autorizacionId") REFERENCES "Autorizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
