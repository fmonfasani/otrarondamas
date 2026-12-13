-- T-12 fase 3, dominio «catálogo» (D1 §4.4, fila 3 de la tabla de fases; clase B1).
-- 03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md.
--
-- Las 12 tablas del catálogo pasan a usar "businessId" como columna de negocio. A diferencia de
-- avisos, tienen filas en producción (conteo del Owner del 2026-12-13, solo lectura: Producto 13,
-- Familia 5, Subfamilia, Tipo y Subtipo 13 en total, ProductoFoto 7, el resto 0). El VALIDATE y los
-- índices nuevos recorren esas pocas filas.
--
-- Qué hace, en este orden:
--   1. Valida el CHECK "businessId" IS NOT NULL de la fase 2, pasa "businessId" a NOT NULL (sin
--      recorrer otra vez: Postgres usa el CHECK validado) y borra el CHECK, que ya sobra.
--   2. Saca el NOT NULL de "empresaId": el cliente de Prisma nuevo ya no la escribe; el trigger de
--      la fase 2 la completa con "businessId" y rechaza si difieren, así que nunca queda vacía.
--   3. Crea índices únicos espejo sobre "businessId" antes de mover las FKs, porque las FKs nuevas
--      que apuntan a una tabla del catálogo los necesitan como destino.
--   4. Borra las FKs y los índices no únicos sobre "empresaId" y los crea sobre "businessId" con
--      los nombres que genera Prisma. Las FKs nuevas van NOT VALID (regla 4 de §5): valen para toda
--      fila nueva y se validan en la fase 4.
--   5. Las FKs de otros dominios que apuntan al catálogo (pedidos, ventas, compras, stock,
--      devoluciones, proveedores, carrito) mantienen su columna de origen y su nombre; solo cambia
--      el destino, de ("empresaId", ...) a ("businessId", ...) en la tabla del catálogo. Su origen
--      pasa a "businessId" en la fase 3 de su dominio.
--   6. Deja los índices ÚNICOS sobre "empresaId" (Prisma los sigue declarando): la imagen anterior
--      puede hacer upsert con ON CONFLICT sobre esas columnas. Se borran en la fase 4.
--
-- Imagen anterior (fase 1 del catálogo): escribe "empresaId", el trigger completa "businessId" y
-- las FKs nuevas validan ese valor. La política RLS "negocio" sigue sobre "empresaId" hasta la
-- fase 4; el trigger mantiene las dos columnas iguales.
--
-- Vuelta atrás: volver a la imagen anterior alcanza. Para deshacer la base: recrear las FKs e
-- índices viejos con las sentencias de las migraciones anteriores, borrar los nuevos y volver
-- "empresaId" a NOT NULL.

-- 1 y 2. Nulidad.
ALTER TABLE "Familia" VALIDATE CONSTRAINT "Familia_businessId_not_null";
ALTER TABLE "Familia" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Familia" DROP CONSTRAINT "Familia_businessId_not_null";
ALTER TABLE "Familia" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ImportacionCatalogo" VALIDATE CONSTRAINT "ImportacionCatalogo_businessId_not_null";
ALTER TABLE "ImportacionCatalogo" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ImportacionCatalogo" DROP CONSTRAINT "ImportacionCatalogo_businessId_not_null";
ALTER TABLE "ImportacionCatalogo" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Oferta" VALIDATE CONSTRAINT "Oferta_businessId_not_null";
ALTER TABLE "Oferta" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Oferta" DROP CONSTRAINT "Oferta_businessId_not_null";
ALTER TABLE "Oferta" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "OfertaProducto" VALIDATE CONSTRAINT "OfertaProducto_businessId_not_null";
ALTER TABLE "OfertaProducto" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "OfertaProducto" DROP CONSTRAINT "OfertaProducto_businessId_not_null";
ALTER TABLE "OfertaProducto" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Presentacion" VALIDATE CONSTRAINT "Presentacion_businessId_not_null";
ALTER TABLE "Presentacion" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Presentacion" DROP CONSTRAINT "Presentacion_businessId_not_null";
ALTER TABLE "Presentacion" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Producto" VALIDATE CONSTRAINT "Producto_businessId_not_null";
ALTER TABLE "Producto" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Producto" DROP CONSTRAINT "Producto_businessId_not_null";
ALTER TABLE "Producto" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ProductoFoto" VALIDATE CONSTRAINT "ProductoFoto_businessId_not_null";
ALTER TABLE "ProductoFoto" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ProductoFoto" DROP CONSTRAINT "ProductoFoto_businessId_not_null";
ALTER TABLE "ProductoFoto" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "PropuestaCatalogoBase" VALIDATE CONSTRAINT "PropuestaCatalogoBase_businessId_not_null";
ALTER TABLE "PropuestaCatalogoBase" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "PropuestaCatalogoBase" DROP CONSTRAINT "PropuestaCatalogoBase_businessId_not_null";
ALTER TABLE "PropuestaCatalogoBase" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "ReglaFidelizacion" VALIDATE CONSTRAINT "ReglaFidelizacion_businessId_not_null";
ALTER TABLE "ReglaFidelizacion" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "ReglaFidelizacion" DROP CONSTRAINT "ReglaFidelizacion_businessId_not_null";
ALTER TABLE "ReglaFidelizacion" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Subfamilia" VALIDATE CONSTRAINT "Subfamilia_businessId_not_null";
ALTER TABLE "Subfamilia" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Subfamilia" DROP CONSTRAINT "Subfamilia_businessId_not_null";
ALTER TABLE "Subfamilia" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Subtipo" VALIDATE CONSTRAINT "Subtipo_businessId_not_null";
ALTER TABLE "Subtipo" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Subtipo" DROP CONSTRAINT "Subtipo_businessId_not_null";
ALTER TABLE "Subtipo" ALTER COLUMN "empresaId" DROP NOT NULL;

ALTER TABLE "Tipo" VALIDATE CONSTRAINT "Tipo_businessId_not_null";
ALTER TABLE "Tipo" ALTER COLUMN "businessId" SET NOT NULL;
ALTER TABLE "Tipo" DROP CONSTRAINT "Tipo_businessId_not_null";
ALTER TABLE "Tipo" ALTER COLUMN "empresaId" DROP NOT NULL;

-- 3. Índices únicos espejo sobre "businessId" (los de "empresaId" quedan, ver 6).
CREATE UNIQUE INDEX "Familia_businessId_id_key" ON "Familia"("businessId", "id");
CREATE UNIQUE INDEX "Familia_businessId_nombre_key" ON "Familia"("businessId", "nombre");
CREATE UNIQUE INDEX "Familia_businessId_prefijo_key" ON "Familia"("businessId", "prefijo");
CREATE UNIQUE INDEX "ImportacionCatalogo_businessId_id_key" ON "ImportacionCatalogo"("businessId", "id");
CREATE UNIQUE INDEX "Oferta_businessId_id_key" ON "Oferta"("businessId", "id");
CREATE UNIQUE INDEX "Presentacion_businessId_codigoBarras_key" ON "Presentacion"("businessId", "codigoBarras");
CREATE UNIQUE INDEX "Presentacion_businessId_id_key" ON "Presentacion"("businessId", "id");
CREATE UNIQUE INDEX "Producto_businessId_codigoInterno_key" ON "Producto"("businessId", "codigoInterno");
CREATE UNIQUE INDEX "Producto_businessId_id_key" ON "Producto"("businessId", "id");
CREATE UNIQUE INDEX "PropuestaCatalogoBase_businessId_id_key" ON "PropuestaCatalogoBase"("businessId", "id");
CREATE UNIQUE INDEX "ReglaFidelizacion_businessId_id_key" ON "ReglaFidelizacion"("businessId", "id");
CREATE UNIQUE INDEX "Subfamilia_businessId_id_key" ON "Subfamilia"("businessId", "id");
CREATE UNIQUE INDEX "Subtipo_businessId_id_key" ON "Subtipo"("businessId", "id");
CREATE UNIQUE INDEX "Tipo_businessId_id_key" ON "Tipo"("businessId", "id");

-- 4. FKs viejas del catálogo sobre "empresaId".
ALTER TABLE "Familia" DROP CONSTRAINT "Familia_empresaId_fkey";
ALTER TABLE "ImportacionCatalogo" DROP CONSTRAINT "ImportacionCatalogo_empresaId_fkey";
ALTER TABLE "OfertaProducto" DROP CONSTRAINT "OfertaProducto_empresaId_fkey";
ALTER TABLE "OfertaProducto" DROP CONSTRAINT "OfertaProducto_empresaId_ofertaId_fkey";
ALTER TABLE "OfertaProducto" DROP CONSTRAINT "OfertaProducto_empresaId_productoId_fkey";
ALTER TABLE "Oferta" DROP CONSTRAINT "Oferta_empresaId_familiaId_fkey";
ALTER TABLE "Oferta" DROP CONSTRAINT "Oferta_empresaId_fkey";
ALTER TABLE "Presentacion" DROP CONSTRAINT "Presentacion_empresaId_fkey";
ALTER TABLE "Presentacion" DROP CONSTRAINT "Presentacion_empresaId_productoId_fkey";
ALTER TABLE "ProductoFoto" DROP CONSTRAINT "ProductoFoto_empresaId_fkey";
ALTER TABLE "ProductoFoto" DROP CONSTRAINT "ProductoFoto_empresaId_productoId_fkey";
ALTER TABLE "Producto" DROP CONSTRAINT "Producto_empresaId_familiaId_fkey";
ALTER TABLE "Producto" DROP CONSTRAINT "Producto_empresaId_fkey";
ALTER TABLE "Producto" DROP CONSTRAINT "Producto_empresaId_subfamiliaId_fkey";
ALTER TABLE "Producto" DROP CONSTRAINT "Producto_empresaId_subtipoId_fkey";
ALTER TABLE "Producto" DROP CONSTRAINT "Producto_empresaId_tipoId_fkey";
ALTER TABLE "PropuestaCatalogoBase" DROP CONSTRAINT "PropuestaCatalogoBase_empresaId_fkey";
ALTER TABLE "PropuestaCatalogoBase" DROP CONSTRAINT "PropuestaCatalogoBase_empresaId_productoId_fkey";
ALTER TABLE "ReglaFidelizacion" DROP CONSTRAINT "ReglaFidelizacion_empresaId_familiaId_fkey";
ALTER TABLE "ReglaFidelizacion" DROP CONSTRAINT "ReglaFidelizacion_empresaId_fkey";
ALTER TABLE "ReglaFidelizacion" DROP CONSTRAINT "ReglaFidelizacion_empresaId_subfamiliaId_fkey";
ALTER TABLE "ReglaFidelizacion" DROP CONSTRAINT "ReglaFidelizacion_empresaId_subtipoId_fkey";
ALTER TABLE "ReglaFidelizacion" DROP CONSTRAINT "ReglaFidelizacion_empresaId_tipoId_fkey";
ALTER TABLE "Subfamilia" DROP CONSTRAINT "Subfamilia_empresaId_familiaId_fkey";
ALTER TABLE "Subfamilia" DROP CONSTRAINT "Subfamilia_empresaId_fkey";
ALTER TABLE "Subtipo" DROP CONSTRAINT "Subtipo_empresaId_fkey";
ALTER TABLE "Subtipo" DROP CONSTRAINT "Subtipo_empresaId_tipoId_fkey";
ALTER TABLE "Tipo" DROP CONSTRAINT "Tipo_empresaId_fkey";
ALTER TABLE "Tipo" DROP CONSTRAINT "Tipo_empresaId_subfamiliaId_fkey";

-- 5. FKs de otros dominios que apuntan al catálogo sobre "empresaId".
ALTER TABLE "CartItem" DROP CONSTRAINT "CartItem_businessId_presentacionId_fkey";
ALTER TABLE "CartItem" DROP CONSTRAINT "CartItem_businessId_productoId_fkey";
ALTER TABLE "CompraItem" DROP CONSTRAINT "CompraItem_empresaId_presentacionId_fkey";
ALTER TABLE "CompraItem" DROP CONSTRAINT "CompraItem_empresaId_productoId_fkey";
ALTER TABLE "DevolucionClienteItem" DROP CONSTRAINT "DevolucionClienteItem_empresaId_productoId_fkey";
ALTER TABLE "DevolucionProveedorItem" DROP CONSTRAINT "DevolucionProveedorItem_empresaId_productoId_fkey";
ALTER TABLE "Lote" DROP CONSTRAINT "Lote_empresaId_productoId_fkey";
ALTER TABLE "MovimientoStock" DROP CONSTRAINT "MovimientoStock_empresaId_productoId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_ofertaId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_presentacionId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_productoId_fkey";
ALTER TABLE "PedidoItem" DROP CONSTRAINT "PedidoItem_empresaId_reglaFidelizacionId_fkey";
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_empresaId_presentacionId_fkey";
ALTER TABLE "ProductoProveedor" DROP CONSTRAINT "ProductoProveedor_empresaId_productoId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_ofertaId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_presentacionId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_productoId_fkey";
ALTER TABLE "VentaItem" DROP CONSTRAINT "VentaItem_empresaId_reglaFidelizacionId_fkey";

-- 4. Índices no únicos viejos sobre "empresaId".
DROP INDEX "ImportacionCatalogo_empresaId_createdAt_idx";
DROP INDEX "Oferta_empresaId_hasta_idx";
DROP INDEX "ProductoFoto_empresaId_productoId_orden_idx";
DROP INDEX "Producto_empresaId_catalogoBaseItemId_idx";
DROP INDEX "PropuestaCatalogoBase_empresaId_productoId_idx";

-- 4. Índices no únicos sobre "businessId".
CREATE INDEX "ImportacionCatalogo_businessId_createdAt_idx" ON "ImportacionCatalogo"("businessId", "createdAt");
CREATE INDEX "Oferta_businessId_hasta_idx" ON "Oferta"("businessId", "hasta");
CREATE INDEX "ProductoFoto_businessId_productoId_orden_idx" ON "ProductoFoto"("businessId", "productoId", "orden");
CREATE INDEX "Producto_businessId_catalogoBaseItemId_idx" ON "Producto"("businessId", "catalogoBaseItemId");
CREATE INDEX "PropuestaCatalogoBase_businessId_productoId_idx" ON "PropuestaCatalogoBase"("businessId", "productoId");

-- 4. FKs del catálogo sobre "businessId", NOT VALID (se validan en la fase 4).
ALTER TABLE "Familia" ADD CONSTRAINT "Familia_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "ImportacionCatalogo" ADD CONSTRAINT "ImportacionCatalogo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "OfertaProducto" ADD CONSTRAINT "OfertaProducto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "OfertaProducto" ADD CONSTRAINT "OfertaProducto_businessId_ofertaId_fkey" FOREIGN KEY ("businessId", "ofertaId") REFERENCES "Oferta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "OfertaProducto" ADD CONSTRAINT "OfertaProducto_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Oferta" ADD CONSTRAINT "Oferta_businessId_familiaId_fkey" FOREIGN KEY ("businessId", "familiaId") REFERENCES "Familia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Oferta" ADD CONSTRAINT "Oferta_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Presentacion" ADD CONSTRAINT "Presentacion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Presentacion" ADD CONSTRAINT "Presentacion_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ProductoFoto" ADD CONSTRAINT "ProductoFoto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "ProductoFoto" ADD CONSTRAINT "ProductoFoto_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_businessId_familiaId_fkey" FOREIGN KEY ("businessId", "familiaId") REFERENCES "Familia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_businessId_subfamiliaId_fkey" FOREIGN KEY ("businessId", "subfamiliaId") REFERENCES "Subfamilia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_businessId_subtipoId_fkey" FOREIGN KEY ("businessId", "subtipoId") REFERENCES "Subtipo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_businessId_tipoId_fkey" FOREIGN KEY ("businessId", "tipoId") REFERENCES "Tipo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PropuestaCatalogoBase" ADD CONSTRAINT "PropuestaCatalogoBase_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PropuestaCatalogoBase" ADD CONSTRAINT "PropuestaCatalogoBase_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ReglaFidelizacion" ADD CONSTRAINT "ReglaFidelizacion_businessId_familiaId_fkey" FOREIGN KEY ("businessId", "familiaId") REFERENCES "Familia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ReglaFidelizacion" ADD CONSTRAINT "ReglaFidelizacion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "ReglaFidelizacion" ADD CONSTRAINT "ReglaFidelizacion_businessId_subfamiliaId_fkey" FOREIGN KEY ("businessId", "subfamiliaId") REFERENCES "Subfamilia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ReglaFidelizacion" ADD CONSTRAINT "ReglaFidelizacion_businessId_subtipoId_fkey" FOREIGN KEY ("businessId", "subtipoId") REFERENCES "Subtipo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ReglaFidelizacion" ADD CONSTRAINT "ReglaFidelizacion_businessId_tipoId_fkey" FOREIGN KEY ("businessId", "tipoId") REFERENCES "Tipo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Subfamilia" ADD CONSTRAINT "Subfamilia_businessId_familiaId_fkey" FOREIGN KEY ("businessId", "familiaId") REFERENCES "Familia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Subfamilia" ADD CONSTRAINT "Subfamilia_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Subtipo" ADD CONSTRAINT "Subtipo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Subtipo" ADD CONSTRAINT "Subtipo_businessId_tipoId_fkey" FOREIGN KEY ("businessId", "tipoId") REFERENCES "Tipo"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Tipo" ADD CONSTRAINT "Tipo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Tipo" ADD CONSTRAINT "Tipo_businessId_subfamiliaId_fkey" FOREIGN KEY ("businessId", "subfamiliaId") REFERENCES "Subfamilia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;

-- 5. FKs de otros dominios, mismo origen, destino ("businessId", ...), NOT VALID.
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "CompraItem" ADD CONSTRAINT "CompraItem_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionClienteItem" ADD CONSTRAINT "DevolucionClienteItem_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "DevolucionProveedorItem" ADD CONSTRAINT "DevolucionProveedorItem_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_empresaId_ofertaId_fkey" FOREIGN KEY ("empresaId", "ofertaId") REFERENCES "Oferta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "PedidoItem" ADD CONSTRAINT "PedidoItem_empresaId_reglaFidelizacionId_fkey" FOREIGN KEY ("empresaId", "reglaFidelizacionId") REFERENCES "ReglaFidelizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_empresaId_ofertaId_fkey" FOREIGN KEY ("empresaId", "ofertaId") REFERENCES "Oferta"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_empresaId_presentacionId_fkey" FOREIGN KEY ("empresaId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_empresaId_productoId_fkey" FOREIGN KEY ("empresaId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_empresaId_reglaFidelizacionId_fkey" FOREIGN KEY ("empresaId", "reglaFidelizacionId") REFERENCES "ReglaFidelizacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
