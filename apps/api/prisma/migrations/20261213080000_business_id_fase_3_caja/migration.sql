-- T-12 fase 3, dominio «caja» (D1 §4.4, fila 3 de la tabla de fases; clase B1).
-- 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 5 tablas del dominio (Caja, AperturaCaja, ArqueoCaja, CierreCaja, MovimientoCaja) pasan a
-- usar "businessId" como columna de negocio. No verificado: cuántas filas tienen en producción. El
-- VALIDATE del paso 1 y los índices nuevos del paso 3 las recorren una vez.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer otra vez: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Crea índices únicos espejo sobre "businessId" antes de mover las FKs, porque las FKs nuevas
--      que apuntan a Caja y AperturaCaja los necesitan como destino. "Caja_businessId_key" es el
--      de una caja por negocio.
--   4. Borra las FKs sobre "empresaId" y las crea sobre "businessId" con los nombres que genera
--      Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda fila nueva y se
--      validan en la fase 4. Las que apuntan a Usuario siguen apuntando a su "empresaId": ese
--      dominio todavía no pasó a la fase 3. La de ArqueoCaja a Autorizacion apunta a su
--      "businessId" (personal y permisos ya pasó). Ninguna tabla de otro dominio apunta a estas, y
--      el dominio no tiene índices no únicos sobre "empresaId".
--   5. Deja los índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando): la imagen anterior
--      puede hacer upsert con ON CONFLICT sobre esas columnas. Se borran en la fase 4.
--
-- Imagen anterior (fase 1 del dominio): escribe "empresaId", el trigger completa "businessId" y
-- las FKs nuevas validan ese valor. Su SQL crudo (cash-lock.ts) filtra por "empresaId", que el
-- trigger mantiene igual a "businessId". La política RLS "negocio" sigue sobre "empresaId" hasta
-- la fase 4.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs
-- viejas con las sentencias de las migraciones anteriores, borrar las nuevas y los índices espejo,
-- y volver "empresaId" a NOT NULL.

-- 1 y 2. Nulidad.
ALTER TABLE "AperturaCaja" VALIDATE CONSTRAINT "AperturaCaja_businessId_not_null";
ALTER TABLE "AperturaCaja" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "AperturaCaja" DROP CONSTRAINT "AperturaCaja_businessId_not_null";
ALTER TABLE "AperturaCaja" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ArqueoCaja" VALIDATE CONSTRAINT "ArqueoCaja_businessId_not_null";
ALTER TABLE "ArqueoCaja" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_businessId_not_null";
ALTER TABLE "ArqueoCaja" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Caja" VALIDATE CONSTRAINT "Caja_businessId_not_null";
ALTER TABLE "Caja" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Caja" DROP CONSTRAINT "Caja_businessId_not_null";
ALTER TABLE "Caja" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "CierreCaja" VALIDATE CONSTRAINT "CierreCaja_businessId_not_null";
ALTER TABLE "CierreCaja" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "CierreCaja" DROP CONSTRAINT "CierreCaja_businessId_not_null";
ALTER TABLE "CierreCaja" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "MovimientoCaja" VALIDATE CONSTRAINT "MovimientoCaja_businessId_not_null";
ALTER TABLE "MovimientoCaja" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "MovimientoCaja" DROP CONSTRAINT "MovimientoCaja_businessId_not_null";
ALTER TABLE "MovimientoCaja" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 5).
CREATE UNIQUE INDEX "AperturaCaja_businessId_id_key" ON "AperturaCaja"("businessId", "id");
CREATE UNIQUE INDEX "Caja_businessId_id_key" ON "Caja"("businessId", "id");
CREATE UNIQUE INDEX "Caja_businessId_key" ON "Caja"("businessId");
CREATE UNIQUE INDEX "CierreCaja_businessId_aperturaCajaId_key" ON "CierreCaja"("businessId", "aperturaCajaId");

-- 4. FKs viejas del dominio sobre "empresaId".
ALTER TABLE "AperturaCaja" DROP CONSTRAINT "AperturaCaja_empresaId_cajaId_fkey";
ALTER TABLE "AperturaCaja" DROP CONSTRAINT "AperturaCaja_empresaId_usuarioId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_empresaId_aperturaCajaId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_empresaId_autorizacionId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_empresaId_cajaId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_empresaId_usuarioEntranteId_fkey";
ALTER TABLE "ArqueoCaja" DROP CONSTRAINT "ArqueoCaja_empresaId_usuarioId_fkey";
ALTER TABLE "Caja" DROP CONSTRAINT "Caja_empresaId_fkey";
ALTER TABLE "CierreCaja" DROP CONSTRAINT "CierreCaja_empresaId_aperturaCajaId_fkey";
ALTER TABLE "CierreCaja" DROP CONSTRAINT "CierreCaja_empresaId_usuarioId_fkey";
ALTER TABLE "MovimientoCaja" DROP CONSTRAINT "MovimientoCaja_empresaId_aperturaCajaId_fkey";
ALTER TABLE "MovimientoCaja" DROP CONSTRAINT "MovimientoCaja_empresaId_cajaId_fkey";
ALTER TABLE "MovimientoCaja" DROP CONSTRAINT "MovimientoCaja_empresaId_usuarioId_fkey";

-- 4. FKs del dominio sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "AperturaCaja" ADD CONSTRAINT "AperturaCaja_businessId_cajaId_fkey" FOREIGN KEY ("businessId", "cajaId") REFERENCES "Caja"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "AperturaCaja" ADD CONSTRAINT "AperturaCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_aperturaCajaId_fkey" FOREIGN KEY ("businessId", "aperturaCajaId") REFERENCES "AperturaCaja"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_autorizacionId_fkey" FOREIGN KEY ("businessId", "autorizacionId") REFERENCES "Autorizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_cajaId_fkey" FOREIGN KEY ("businessId", "cajaId") REFERENCES "Caja"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_usuarioEntranteId_fkey" FOREIGN KEY ("businessId", "usuarioEntranteId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ArqueoCaja" ADD CONSTRAINT "ArqueoCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Caja" ADD CONSTRAINT "Caja_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "CierreCaja" ADD CONSTRAINT "CierreCaja_businessId_aperturaCajaId_fkey" FOREIGN KEY ("businessId", "aperturaCajaId") REFERENCES "AperturaCaja"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CierreCaja" ADD CONSTRAINT "CierreCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_businessId_aperturaCajaId_fkey" FOREIGN KEY ("businessId", "aperturaCajaId") REFERENCES "AperturaCaja"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_businessId_cajaId_fkey" FOREIGN KEY ("businessId", "cajaId") REFERENCES "Caja"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
