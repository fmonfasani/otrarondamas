-- ============================================================
-- D-CAT-08 — CODIGOS DE BARRAS REPETIDOS (medir antes de la migracion)
-- ============================================================
-- Migracion: apps/api/prisma/migrations/20270122010000_codigo_barras_unico
--
-- SOLO LECTURA. Corre dentro de una transaccion READ ONLY que termina
-- en ROLLBACK: la base rechaza cualquier escritura.
--
-- Datos: solo cantidades, y en la parte 2 el slug del negocio, el
-- codigo interno del producto y el codigo de barras (datos de la
-- mercaderia, no de personas).
--
-- COMO EJECUTAR (en el servidor):
--   docker exec -i <contenedor_db> psql -U <usuario> -d otrarondamas -f - < D-CAT-08-CODIGOS-DE-BARRAS-REPETIDOS.sql
--
-- La migracion se puede desplegar cuando la fila 2 da 0.
-- Las filas 3 y 4 no frenan la migracion, pero conviene corregirlas.
-- ============================================================

BEGIN TRANSACTION READ ONLY;

-- Parte 1: cantidades
WITH rep AS (
  SELECT "businessId", "codigoBarras", count(*) AS n
  FROM "Producto"
  WHERE "codigoBarras" IS NOT NULL
  GROUP BY 1, 2
  HAVING count(*) > 1
)
SELECT * FROM (
  SELECT 1 AS n, 'Productos con codigo de barras (informativo)' AS chequeo,
         (SELECT count(*) FROM "Producto" WHERE "codigoBarras" IS NOT NULL) AS cantidad
  UNION ALL
  SELECT 2, 'Codigos repetidos entre productos del mismo negocio (debe ser 0)',
         (SELECT count(*) FROM rep)
  UNION ALL
  SELECT 3, 'Codigos de un producto que tambien tiene una presentacion del mismo negocio',
         (SELECT count(*) FROM "Producto" p
            JOIN "Presentacion" pr ON pr."businessId" = p."businessId"
                                  AND pr."codigoBarras" = p."codigoBarras")
  UNION ALL
  SELECT 4, 'Productos con codigo de barras vacio en lugar de NULL',
         (SELECT count(*) FROM "Producto" WHERE "codigoBarras" = '')
) r ORDER BY n ASC;

-- Parte 2: detalle de los repetidos (solo si la fila 2 no dio 0)
SELECT e.slug AS negocio, p."codigoBarras", p."codigoInterno", p.activo
FROM "Producto" p
JOIN "Empresa" e ON e.id = p."businessId"
WHERE ("businessId", "codigoBarras") IN (
  SELECT "businessId", "codigoBarras" FROM "Producto"
  WHERE "codigoBarras" IS NOT NULL
  GROUP BY 1, 2 HAVING count(*) > 1
)
ORDER BY e.slug ASC, p."codigoBarras" ASC, p."codigoInterno" ASC;

ROLLBACK;
