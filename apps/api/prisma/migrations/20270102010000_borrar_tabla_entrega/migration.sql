-- SPEC-FUL-001 D-FUL-01 A (Owner, 2026-12-28): borra la tabla "Entrega", que ningún código lee ni
-- escribe. Las entregas viven en las columnas de "Pedido" (repartidor, estado, código de entrega).
-- NO MERGEAR ANTES DEL 2/1 (D-DEV-02): va con el backup de ese día.
--
-- Si la tabla tiene alguna fila, la migración se detiene sin borrar nada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Entrega") THEN
    RAISE EXCEPTION 'D-FUL-01: la tabla "Entrega" tiene filas; no se borra. Revisarlas antes.';
  END IF;
END $$;

-- DROP TABLE se lleva sus claves foráneas, sus índices y su política RLS "negocio".
DROP TABLE "Entrega";
