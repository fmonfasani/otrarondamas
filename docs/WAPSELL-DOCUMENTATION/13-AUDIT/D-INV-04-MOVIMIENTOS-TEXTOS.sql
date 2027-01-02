-- ============================================================
-- D-INV-04 — TEXTOS DE LOS MOVIMIENTOS DE STOCK (medir antes de la migracion)
-- ============================================================
-- Migracion: apps/api/prisma/migrations/20270124010000_movimientos_enumerados
--
-- SOLO LECTURA. Corre dentro de una transaccion READ ONLY que termina
-- en ROLLBACK: la base rechaza cualquier escritura.
--
-- Datos: solo cantidades y los textos de tipo y motivo de los
-- movimientos (sin negocio, sin producto, sin usuario).
--
-- COMO EJECUTAR (en el servidor):
--   docker exec -i <contenedor_db> psql -U <usuario> -d otrarondamas -f - < D-INV-04-MOVIMIENTOS-TEXTOS.sql
--
-- La migracion se puede desplegar cuando la fila 2 da 0: si hay otro
-- tipo, la migracion se frena sola y bloquea los despliegues.
-- La fila 3 no frena nada: cuenta los movimientos que quedan como
-- «Otro»; la parte 2 muestra cuales son, por si conviene otra causa.
-- ============================================================

BEGIN TRANSACTION READ ONLY;

-- Las dos partes usan la misma regla que la migracion: el texto decide la causa.

-- Parte 1: cantidades
WITH d AS (
  SELECT
    m."tipoMovimiento" AS tipo,
    m."motivo" AS motivo,
    CASE
      WHEN lower(btrim(m."motivo")) = 'venta' THEN 'VENTA'
      WHEN lower(btrim(m."motivo")) = 'compra' THEN 'COMPRA'
      WHEN lower(btrim(m."motivo")) = 'devolucion' OR lower(btrim(m."motivo")) LIKE 'devolución%' THEN 'DEVOLUCION'
      WHEN lower(btrim(m."motivo")) IN ('anulación venta', 'entrega fallida')
        OR lower(btrim(m."motivo")) LIKE 'reversión por cancelación de pedido%' THEN 'ANULACION'
      WHEN lower(btrim(m."motivo")) = 'carga inicial' THEN 'CARGA_INICIAL'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'conteo físico%' THEN 'CONTEO'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'rotura%' THEN 'ROTURA'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'vencimiento%' THEN 'VENCIMIENTO'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'robo o pérdida%' THEN 'ROBO_PERDIDA'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'consumo interno%' THEN 'CONSUMO_INTERNO'
      ELSE 'OTRO'
    END AS causa
  FROM "MovimientoStock" m
)
SELECT * FROM (
  SELECT 1 AS n, 'Movimientos de stock (informativo)' AS chequeo,
         (SELECT count(*) FROM d) AS cantidad
  UNION ALL
  SELECT 2, 'Movimientos con un tipo que no es Entrada ni Salida (debe ser 0)',
         (SELECT count(*) FROM d WHERE tipo NOT IN ('Entrada', 'Salida'))
  UNION ALL
  SELECT 3, 'Movimientos que quedan con la causa Otro (informativo)',
         (SELECT count(*) FROM d WHERE causa = 'OTRO')
) t
ORDER BY n ASC;

-- Parte 2: cada tipo y texto, con la causa que le toca (los 200 mas usados)
WITH d AS (
  SELECT
    m."tipoMovimiento" AS tipo,
    m."motivo" AS motivo,
    CASE
      WHEN lower(btrim(m."motivo")) = 'venta' THEN 'VENTA'
      WHEN lower(btrim(m."motivo")) = 'compra' THEN 'COMPRA'
      WHEN lower(btrim(m."motivo")) = 'devolucion' OR lower(btrim(m."motivo")) LIKE 'devolución%' THEN 'DEVOLUCION'
      WHEN lower(btrim(m."motivo")) IN ('anulación venta', 'entrega fallida')
        OR lower(btrim(m."motivo")) LIKE 'reversión por cancelación de pedido%' THEN 'ANULACION'
      WHEN lower(btrim(m."motivo")) = 'carga inicial' THEN 'CARGA_INICIAL'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'conteo físico%' THEN 'CONTEO'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'rotura%' THEN 'ROTURA'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'vencimiento%' THEN 'VENCIMIENTO'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'robo o pérdida%' THEN 'ROBO_PERDIDA'
      WHEN lower(btrim(regexp_replace(m."motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'consumo interno%' THEN 'CONSUMO_INTERNO'
      ELSE 'OTRO'
    END AS causa
  FROM "MovimientoStock" m
)
SELECT tipo, motivo, causa, count(*) AS movimientos
FROM d
GROUP BY tipo, motivo, causa
ORDER BY movimientos DESC, tipo ASC, motivo ASC
LIMIT 200;

ROLLBACK;
