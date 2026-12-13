-- T-12 fase 3, dominio «compras e inventario» (D1 §4.4, fila 3 de la tabla de fases; clase B1).
-- 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 11 tablas del dominio (Proveedor, ProductoProveedor, Compra, CompraItem, RecepcionCompra,
-- PagoProveedor, DevolucionProveedor, DevolucionProveedorItem, Lote, MovimientoStock, Ubicacion)
-- pasan a usar "businessId" como columna de negocio. Filas en producción (conteo del Owner del
-- 2026-12-13, solo lectura): MovimientoStock 18, Lote 10, Ubicacion 4, el resto 0. El VALIDATE y
-- los índices nuevos recorren esas pocas filas.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer otra vez: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Crea índices únicos espejo sobre "businessId" antes de mover las FKs, porque las FKs nuevas
--      que apuntan a una tabla del dominio los necesitan como destino.
--   4. Borra las FKs sobre "empresaId" y las crea sobre "businessId" con los nombres que genera
--      Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda fila nueva y se
--      validan en la fase 4. Las que apuntan a Usuario siguen apuntando a su "empresaId": ese
--      dominio todavía no pasó a la fase 3. Ninguna tabla de otro dominio apunta a estas, y el
--      dominio no tiene índices no únicos sobre "empresaId".
--   5. Deja los índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando): la imagen anterior
--      puede hacer upsert con ON CONFLICT sobre esas columnas. Se borran en la fase 4.
--      Lo mismo para el índice parcial "Ubicacion_una_principal_por_negocio", que Prisma no
--      declara: se le agrega un espejo sobre "businessId" en el paso 3.
--
-- Imagen anterior (fase 1 del dominio): escribe "empresaId", el trigger completa "businessId" y
-- las FKs nuevas validan ese valor. La política RLS "negocio" sigue sobre "empresaId" hasta la
-- fase 4; el trigger mantiene las dos columnas iguales.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs
-- viejas con las sentencias de las migraciones anteriores, borrar las nuevas y los índices espejo,
-- y volver "empresaId" a NOT NULL.

-- 1 y 2. Nulidad.
ALTER TABLE "Compra" VALIDATE CONSTRAINT "Compra_businessId_not_null";
ALTER TABLE "Compra" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Compra" DROP CONSTRAINT "Compra_businessId_not_null";
ALTER TABLE "Compra" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "CompraItem" VALIDATE CONSTRAINT "CompraItem_businessId_not_null";
ALTER TABLE "CompraItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "CompraItem" DROP CONSTRAINT "CompraItem_businessId_not_null";
ALTER TABLE "CompraItem" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "DevolucionProveedor" VALIDATE CONSTRAINT "DevolucionProveedor_businessId_not_null";
ALTER TABLE "DevolucionProveedor" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "DevolucionProveedor" DROP CONSTRAINT "DevolucionProveedor_businessId_not_null";
ALTER TABLE "DevolucionProveedor" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "DevolucionProveedorItem" VALIDATE CONSTRAINT "DevolucionProveedorItem_businessId_not_null";
ALTER TABLE "DevolucionProveedorItem" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "DevolucionProveedorItem" DROP CONSTRAINT "DevolucionProveedorItem_businessId_not_null";
ALTER TABLE "DevolucionProveedorItem" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Lote" VALIDATE CONSTRAINT "Lote_businessId_not_null";
ALTER TABLE "Lote" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Lote" DROP CONSTRAINT "Lote_businessId_not_null";
ALTER TABLE "Lote" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "MovimientoStock" VALIDATE CONSTRAINT "MovimientoStock_businessId_not_null";
ALTER TABLE "MovimientoStock" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_businessId_not_null";
ALTER TABLE "MovimientoStock" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PagoProveedor" VALIDATE CONSTRAINT "PagoProveedor_businessId_not_null";
ALTER TABLE "PagoProveedor" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PagoProveedor" DROP CONSTRAINT "PagoProveedor_businessId_not_null";
ALTER TABLE "PagoProveedor" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ProductoProveedor" VALIDATE CONSTRAINT "ProductoProveedor_businessId_not_null";
ALTER TABLE "ProductoProveedor" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_businessId_not_null";
ALTER TABLE "ProductoProveedor" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Proveedor" VALIDATE CONSTRAINT "Proveedor_businessId_not_null";
ALTER TABLE "Proveedor" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Proveedor" DROP CONSTRAINT "Proveedor_businessId_not_null";
ALTER TABLE "Proveedor" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "RecepcionCompra" VALIDATE CONSTRAINT "RecepcionCompra_businessId_not_null";
ALTER TABLE "RecepcionCompra" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "RecepcionCompra" DROP CONSTRAINT "RecepcionCompra_businessId_not_null";
ALTER TABLE "RecepcionCompra" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Ubicacion" VALIDATE CONSTRAINT "Ubicacion_businessId_not_null";
ALTER TABLE "Ubicacion" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Ubicacion" DROP CONSTRAINT "Ubicacion_businessId_not_null";
ALTER TABLE "Ubicacion" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 5).
CREATE UNIQUE INDEX "Compra_businessId_id_key" ON "Compra"("businessId", "id");
CREATE UNIQUE INDEX "DevolucionProveedor_businessId_id_key" ON "DevolucionProveedor"("businessId", "id");
CREATE UNIQUE INDEX "Lote_businessId_id_key" ON "Lote"("businessId", "id");
CREATE UNIQUE INDEX "Lote_productoId_numeroLote_businessId_key" ON "Lote"("productoId", "numeroLote", "businessId");
CREATE UNIQUE INDEX "Proveedor_businessId_id_key" ON "Proveedor"("businessId", "id");
CREATE UNIQUE INDEX "Proveedor_businessId_nombre_key" ON "Proveedor"("businessId", "nombre");
CREATE UNIQUE INDEX "RecepcionCompra_businessId_id_key" ON "RecepcionCompra"("businessId", "id");
CREATE UNIQUE INDEX "Ubicacion_businessId_id_key" ON "Ubicacion"("businessId", "id");
CREATE UNIQUE INDEX "Ubicacion_businessId_nombre_key" ON "Ubicacion"("businessId", "nombre");
-- Índice único parcial de 20261120010000_ubicacion_principal (Prisma no lo declara): una sola
-- ubicación principal por negocio. Su espejo sobre "businessId"; el viejo se borra en la fase 4.
CREATE UNIQUE INDEX "Ubicacion_una_principal_por_businessId" ON "Ubicacion"("businessId") WHERE "principal";

-- 4. FKs viejas del dominio sobre "empresaId".
ALTER TABLE "CompraItem" DROP CONSTRAINT "CompraItem_empresaId_compraId_fkey";
ALTER TABLE "CompraItem" DROP CONSTRAINT "CompraItem_empresaId_presentacionId_fkey";
ALTER TABLE "CompraItem" DROP CONSTRAINT "CompraItem_empresaId_productoId_fkey";
ALTER TABLE "Compra" DROP CONSTRAINT "Compra_empresaId_fkey";
ALTER TABLE "Compra" DROP CONSTRAINT "Compra_empresaId_proveedorId_fkey";
ALTER TABLE "Compra" DROP CONSTRAINT "Compra_empresaId_usuarioId_fkey";
ALTER TABLE "DevolucionProveedorItem" DROP CONSTRAINT "DevolucionProveedorItem_empresaId_devolucionId_fkey";
ALTER TABLE "DevolucionProveedorItem" DROP CONSTRAINT "DevolucionProveedorItem_empresaId_loteId_fkey";
ALTER TABLE "DevolucionProveedorItem" DROP CONSTRAINT "DevolucionProveedorItem_empresaId_productoId_fkey";
ALTER TABLE "DevolucionProveedor" DROP CONSTRAINT "DevolucionProveedor_empresaId_compraId_fkey";
ALTER TABLE "DevolucionProveedor" DROP CONSTRAINT "DevolucionProveedor_empresaId_fkey";
ALTER TABLE "DevolucionProveedor" DROP CONSTRAINT "DevolucionProveedor_empresaId_proveedorId_fkey";
ALTER TABLE "DevolucionProveedor" DROP CONSTRAINT "DevolucionProveedor_empresaId_usuarioId_fkey";
ALTER TABLE "Lote" DROP CONSTRAINT "Lote_empresaId_fkey";
ALTER TABLE "Lote" DROP CONSTRAINT "Lote_empresaId_productoId_fkey";
ALTER TABLE "Lote" DROP CONSTRAINT "Lote_empresaId_ubicacionId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_empresaId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_empresaId_loteId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_empresaId_productoId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_empresaId_recepcionCompraId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_empresaId_usuarioId_fkey";
ALTER TABLE "PagoProveedor" DROP CONSTRAINT "PagoProveedor_empresaId_compraId_fkey";
ALTER TABLE "PagoProveedor" DROP CONSTRAINT "PagoProveedor_empresaId_fkey";
ALTER TABLE "PagoProveedor" DROP CONSTRAINT "PagoProveedor_empresaId_proveedorId_fkey";
ALTER TABLE "PagoProveedor" DROP CONSTRAINT "PagoProveedor_empresaId_usuarioId_fkey";
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_empresaId_fkey";
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_empresaId_presentacionId_fkey";
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_empresaId_productoId_fkey";
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_empresaId_proveedorId_fkey";
ALTER TABLE "Proveedor" DROP CONSTRAINT "Proveedor_empresaId_fkey";
ALTER TABLE "RecepcionCompra" DROP CONSTRAINT "RecepcionCompra_empresaId_compraId_fkey";
ALTER TABLE "RecepcionCompra" DROP CONSTRAINT "RecepcionCompra_empresaId_fkey";
ALTER TABLE "RecepcionCompra" DROP CONSTRAINT "RecepcionCompra_empresaId_usuarioId_fkey";
ALTER TABLE "Ubicacion" DROP CONSTRAINT "Ubicacion_empresaId_fkey";

-- 4. FKs del dominio sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_businessId_compraId_fkey" FOREIGN KEY ("businessId", "compraId") REFERENCES "Compra"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedorItem" ADD CONSTRAINT "DevolucionProveedorItem_businessId_devolucionId_fkey" FOREIGN KEY ("businessId", "devolucionId") REFERENCES "DevolucionProveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedorItem" ADD CONSTRAINT "DevolucionProveedorItem_businessId_loteId_fkey" FOREIGN KEY ("businessId", "loteId") REFERENCES "Lote"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedorItem" ADD CONSTRAINT "DevolucionProveedorItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedor" ADD CONSTRAINT "DevolucionProveedor_businessId_compraId_fkey" FOREIGN KEY ("businessId", "compraId") REFERENCES "Compra"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedor" ADD CONSTRAINT "DevolucionProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "DevolucionProveedor" ADD CONSTRAINT "DevolucionProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedor" ADD CONSTRAINT "DevolucionProveedor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_businessId_ubicacionId_fkey" FOREIGN KEY ("businessId", "ubicacionId") REFERENCES "Ubicacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_loteId_fkey" FOREIGN KEY ("businessId", "loteId") REFERENCES "Lote"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_recepcionCompraId_fkey" FOREIGN KEY ("businessId", "recepcionCompraId") REFERENCES "RecepcionCompra"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_businessId_compraId_fkey" FOREIGN KEY ("businessId", "compraId") REFERENCES "Compra"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Proveedor" ADD CONSTRAINT "Proveedor_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "RecepcionCompra" ADD CONSTRAINT "RecepcionCompra_businessId_compraId_fkey" FOREIGN KEY ("businessId", "compraId") REFERENCES "Compra"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "RecepcionCompra" ADD CONSTRAINT "RecepcionCompra_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "RecepcionCompra" ADD CONSTRAINT "RecepcionCompra_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("empresaId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Ubicacion" ADD CONSTRAINT "Ubicacion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
