-- ============================================================
-- #164 — PARIDAD Usuario → User + Membership (criterio C2 del cut-over)
-- ============================================================
-- Documento: docs/WAPSELL-DOCUMENTATION/09-TRANSFORMATION/44-CUTOVER-CRITERIOS-IDENTIDAD-164.md
--
-- SOLO LECTURA. Corre dentro de una transaccion READ ONLY que termina
-- en ROLLBACK: la base rechaza cualquier escritura.
--
-- PRIVACIDAD: solo devuelve CANTIDADES. Ningun email, nombre, id,
-- hash ni token sale en el resultado. Se puede pegar la salida tal cual.
--
-- COMO EJECUTAR (en el servidor):
--   docker exec -i <contenedor_db> psql -U <usuario> -d otrarondamas -f - < CUTOVER-164-PARIDAD-IDENTIDAD.sql
--
-- CRITERIO C2 CUMPLIDO cuando las filas marcadas (debe ser 0) dan 0.
-- Las filas marcadas (informativo) describen el estado, no bloquean.
-- ============================================================

BEGIN TRANSACTION READ ONLY;

WITH
u AS (SELECT id, "businessId", rol, activo, lower(email) AS email FROM "Usuario"),
link AS (
  SELECT u.*, us.id AS "userId", lower(us.email) AS "userEmail"
  FROM u LEFT JOIN "User" us ON us."usuarioId" = u.id
),
pair AS (
  SELECT l.*, m.id AS "membershipId", m.role, m.status
  FROM link l
  LEFT JOIN "Membership" m ON m."userId" = l."userId" AND m."businessId" = l."businessId"
)
SELECT * FROM (
  SELECT 1 AS n, 'Usuarios en total (informativo)' AS chequeo,
         (SELECT count(*) FROM u) AS cantidad
  UNION ALL
  SELECT 2, 'Usuarios sin User vinculado (debe ser 0)',
         (SELECT count(*) FROM link WHERE "userId" IS NULL)
  UNION ALL
  SELECT 3, 'Usuarios con User pero sin Membership en su negocio (debe ser 0)',
         (SELECT count(*) FROM pair WHERE "userId" IS NOT NULL AND "membershipId" IS NULL)
  UNION ALL
  SELECT 4, 'Rol distinto entre Usuario y su Membership (debe ser 0)',
         (SELECT count(*) FROM pair WHERE "membershipId" IS NOT NULL AND role::text <> rol::text)
  UNION ALL
  SELECT 5, 'Usuario activo con Membership no ACTIVE (debe ser 0)',
         (SELECT count(*) FROM pair WHERE "membershipId" IS NOT NULL AND activo AND status <> 'ACTIVE')
  UNION ALL
  SELECT 6, 'Usuario inactivo con Membership ACTIVE (debe ser 0)',
         (SELECT count(*) FROM pair WHERE "membershipId" IS NOT NULL AND NOT activo AND status = 'ACTIVE')
  UNION ALL
  SELECT 7, 'Email distinto entre Usuario y su User (debe ser 0)',
         (SELECT count(*) FROM link WHERE "userId" IS NOT NULL AND email <> "userEmail")
  UNION ALL
  SELECT 8, 'Memberships ACTIVE cuyo User no tiene Usuario (informativo)',
         (SELECT count(*) FROM "Membership" m JOIN "User" us ON us.id = m."userId"
           WHERE m.status = 'ACTIVE' AND us."usuarioId" IS NULL)
  UNION ALL
  SELECT 9, 'Memberships cuyo negocio no es el del Usuario vinculado (informativo)',
         (SELECT count(*) FROM "Membership" m
            JOIN "User" us ON us.id = m."userId"
            JOIN "Usuario" uu ON uu.id = us."usuarioId"
           WHERE m."businessId" <> uu."businessId")
  UNION ALL
  SELECT 10, 'Users con mas de una Membership ACTIVE (informativo)',
         (SELECT count(*) FROM (SELECT "userId" FROM "Membership" WHERE status = 'ACTIVE'
                                 GROUP BY "userId" HAVING count(*) > 1) x)
) r ORDER BY n;

ROLLBACK;
