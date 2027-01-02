-- D-INV-04 A (Owner 2026-12-21; causes 2027-01-01): type and cause of a stock movement as enums.
-- The type keeps its meaning (Entrada -> ENTRADA, Salida -> SALIDA). The cause is read from the
-- text each module wrote until now; `motivo` keeps that text as the detail. Nothing is deleted.
--
-- BEFORE DEPLOYING: 13-AUDIT/D-INV-04-MOVIMIENTOS-TEXTOS.sql shows what each text becomes. A type
-- other than Entrada or Salida stops this migration (row 2 of that query must be 0).

CREATE TYPE "TipoMovimiento" AS ENUM ('ENTRADA', 'SALIDA');
CREATE TYPE "CausaMovimiento" AS ENUM (
  'VENTA', 'COMPRA', 'DEVOLUCION', 'ANULACION', 'CARGA_INICIAL', 'CONTEO',
  'ROTURA', 'VENCIMIENTO', 'ROBO_PERDIDA', 'CONSUMO_INTERNO', 'ERROR', 'OTRO'
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "MovimientoStock" WHERE "tipoMovimiento" NOT IN ('Entrada', 'Salida')) THEN
    RAISE EXCEPTION 'D-INV-04: hay movimientos con un tipo que no es Entrada ni Salida; ver 13-AUDIT/D-INV-04-MOVIMIENTOS-TEXTOS.sql';
  END IF;
END $$;

ALTER TABLE "MovimientoStock" ADD COLUMN "causa" "CausaMovimiento";

-- The text of a manual adjustment was «AjusteManual: <reason>»; the rest wrote fixed texts.
UPDATE "MovimientoStock" SET "causa" = (
  CASE
    WHEN lower(btrim("motivo")) = 'venta' THEN 'VENTA'
    WHEN lower(btrim("motivo")) = 'compra' THEN 'COMPRA'
    WHEN lower(btrim("motivo")) = 'devolucion' OR lower(btrim("motivo")) LIKE 'devolución%' THEN 'DEVOLUCION'
    WHEN lower(btrim("motivo")) IN ('anulación venta', 'entrega fallida')
      OR lower(btrim("motivo")) LIKE 'reversión por cancelación de pedido%' THEN 'ANULACION'
    WHEN lower(btrim("motivo")) = 'carga inicial' THEN 'CARGA_INICIAL'
    WHEN lower(btrim(regexp_replace("motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'conteo físico%' THEN 'CONTEO'
    WHEN lower(btrim(regexp_replace("motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'rotura%' THEN 'ROTURA'
    WHEN lower(btrim(regexp_replace("motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'vencimiento%' THEN 'VENCIMIENTO'
    WHEN lower(btrim(regexp_replace("motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'robo o pérdida%' THEN 'ROBO_PERDIDA'
    WHEN lower(btrim(regexp_replace("motivo", '^AjusteManual:\s*', '', 'i'))) LIKE 'consumo interno%' THEN 'CONSUMO_INTERNO'
    ELSE 'OTRO'
  END
)::"CausaMovimiento";

ALTER TABLE "MovimientoStock" ALTER COLUMN "causa" SET NOT NULL;

ALTER TABLE "MovimientoStock" ALTER COLUMN "tipoMovimiento" TYPE "TipoMovimiento"
  USING (CASE "tipoMovimiento" WHEN 'Entrada' THEN 'ENTRADA' ELSE 'SALIDA' END)::"TipoMovimiento";
