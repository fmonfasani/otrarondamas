-- SSD-INV-QR-001 (Owner 2026-12-21): identificación QR por SKU, etiquetas para ticketera e
-- inventario por escaneo. Extends catalog and inventory: no new product, location or stock tables.
-- Every new table carries its business and references other business tables with it
-- (ADR-DAT-020), and row-level security keeps each business to its own rows (INIT-019).

-- CreateEnum
CREATE TYPE "TipoIdentificador" AS ENUM ('QR_WAPSELL', 'EAN13', 'EAN8', 'UPC', 'GTIN14', 'PROVEEDOR', 'OTRO');

-- CreateEnum
CREATE TYPE "OrigenIdentificador" AS ENUM ('WAPSELL', 'FABRICANTE', 'PROVEEDOR', 'NEGOCIO');

-- CreateEnum
CREATE TYPE "EstadoImpresion" AS ENUM ('CREADO', 'ENVIADO', 'ACEPTADO', 'COMPLETADO', 'FALLIDO');

-- CreateEnum
CREATE TYPE "EstadoSesionInventario" AS ENUM ('ABIERTA', 'CERRADA', 'APROBADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoLecturaInventario" AS ENUM ('ESCANEO', 'MANUAL', 'CORRECCION');

-- CreateEnum
CREATE TYPE "FuenteLectura" AS ENUM ('CAMARA', 'LECTOR', 'TECLADO');

-- CreateTable
CREATE TABLE "IdentificadorProducto" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "tipo" "TipoIdentificador" NOT NULL,
    "valor" TEXT NOT NULL,
    "origen" "OrigenIdentificador" NOT NULL,
    "proveedorId" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "desactivadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdentificadorProducto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrabajoImpresion" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "estado" "EstadoImpresion" NOT NULL DEFAULT 'CREADO',
    "anchoPapel" INTEGER NOT NULL,
    "medio" TEXT NOT NULL DEFAULT 'NAVEGADOR',
    "impresora" TEXT,
    "totalEtiquetas" INTEGER NOT NULL,
    "etiquetasConfirmadas" INTEGER,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "claveIdempotencia" TEXT NOT NULL,
    "creadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrabajoImpresion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrabajoImpresionItem" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "trabajoId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "identificadorId" TEXT NOT NULL,
    "copias" INTEGER NOT NULL,

    CONSTRAINT "TrabajoImpresionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SesionInventario" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "ubicacionId" TEXT NOT NULL,
    "estado" "EstadoSesionInventario" NOT NULL DEFAULT 'ABIERTA',
    "nota" TEXT,
    "creadaPorId" TEXT NOT NULL,
    "cerradaPorId" TEXT,
    "cerradaAt" TIMESTAMP(3),
    "aprobadaPorId" TEXT,
    "aprobadaAt" TIMESTAMP(3),
    "anuladaPorId" TEXT,
    "anuladaAt" TIMESTAMP(3),
    "referenciaAjuste" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SesionInventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConteoInventario" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "sesionId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "cantidadContada" DECIMAL(18,4) NOT NULL,
    "cantidadTeorica" DECIMAL(18,4),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConteoInventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LecturaInventario" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "sesionId" TEXT NOT NULL,
    "conteoId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "presentacionId" TEXT,
    "tipo" "TipoLecturaInventario" NOT NULL,
    "fuente" "FuenteLectura" NOT NULL,
    "codigoLeido" TEXT,
    "tipoIdentificador" "TipoIdentificador",
    "cantidad" DECIMAL(18,4) NOT NULL,
    "cantidadResultante" DECIMAL(18,4) NOT NULL,
    "motivo" TEXT,
    "dispositivoId" TEXT,
    "claveIdempotencia" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LecturaInventario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdentificadorProducto_businessId_productoId_idx" ON "IdentificadorProducto"("businessId", "productoId");

-- CreateIndex
CREATE UNIQUE INDEX "IdentificadorProducto_businessId_id_key" ON "IdentificadorProducto"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "IdentificadorProducto_businessId_tipo_valor_key" ON "IdentificadorProducto"("businessId", "tipo", "valor");

-- CreateIndex
CREATE INDEX "TrabajoImpresion_businessId_createdAt_idx" ON "TrabajoImpresion"("businessId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrabajoImpresion_businessId_id_key" ON "TrabajoImpresion"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TrabajoImpresion_businessId_claveIdempotencia_key" ON "TrabajoImpresion"("businessId", "claveIdempotencia");

-- CreateIndex
CREATE UNIQUE INDEX "TrabajoImpresionItem_trabajoId_productoId_key" ON "TrabajoImpresionItem"("trabajoId", "productoId");

-- CreateIndex
CREATE INDEX "SesionInventario_businessId_estado_idx" ON "SesionInventario"("businessId", "estado");

-- CreateIndex
CREATE INDEX "SesionInventario_businessId_createdAt_idx" ON "SesionInventario"("businessId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SesionInventario_businessId_id_key" ON "SesionInventario"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ConteoInventario_businessId_id_key" ON "ConteoInventario"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ConteoInventario_sesionId_productoId_key" ON "ConteoInventario"("sesionId", "productoId");

-- CreateIndex
CREATE INDEX "LecturaInventario_sesionId_createdAt_idx" ON "LecturaInventario"("sesionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LecturaInventario_businessId_claveIdempotencia_key" ON "LecturaInventario"("businessId", "claveIdempotencia");

-- AddForeignKey
ALTER TABLE "IdentificadorProducto" ADD CONSTRAINT "IdentificadorProducto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdentificadorProducto" ADD CONSTRAINT "IdentificadorProducto_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "IdentificadorProducto" ADD CONSTRAINT "IdentificadorProducto_businessId_proveedorId_fkey" FOREIGN KEY ("businessId", "proveedorId") REFERENCES "Proveedor"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TrabajoImpresion" ADD CONSTRAINT "TrabajoImpresion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrabajoImpresion" ADD CONSTRAINT "TrabajoImpresion_businessId_creadoPorId_fkey" FOREIGN KEY ("businessId", "creadoPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TrabajoImpresionItem" ADD CONSTRAINT "TrabajoImpresionItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrabajoImpresionItem" ADD CONSTRAINT "TrabajoImpresionItem_businessId_trabajoId_fkey" FOREIGN KEY ("businessId", "trabajoId") REFERENCES "TrabajoImpresion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TrabajoImpresionItem" ADD CONSTRAINT "TrabajoImpresionItem_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TrabajoImpresionItem" ADD CONSTRAINT "TrabajoImpresionItem_businessId_identificadorId_fkey" FOREIGN KEY ("businessId", "identificadorId") REFERENCES "IdentificadorProducto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SesionInventario" ADD CONSTRAINT "SesionInventario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SesionInventario" ADD CONSTRAINT "SesionInventario_businessId_ubicacionId_fkey" FOREIGN KEY ("businessId", "ubicacionId") REFERENCES "Ubicacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SesionInventario" ADD CONSTRAINT "SesionInventario_businessId_creadaPorId_fkey" FOREIGN KEY ("businessId", "creadaPorId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ConteoInventario" ADD CONSTRAINT "ConteoInventario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConteoInventario" ADD CONSTRAINT "ConteoInventario_businessId_sesionId_fkey" FOREIGN KEY ("businessId", "sesionId") REFERENCES "SesionInventario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ConteoInventario" ADD CONSTRAINT "ConteoInventario_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_businessId_sesionId_fkey" FOREIGN KEY ("businessId", "sesionId") REFERENCES "SesionInventario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_businessId_conteoId_fkey" FOREIGN KEY ("businessId", "conteoId") REFERENCES "ConteoInventario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_businessId_productoId_fkey" FOREIGN KEY ("businessId", "productoId") REFERENCES "Producto"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_businessId_presentacionId_fkey" FOREIGN KEY ("businessId", "presentacionId") REFERENCES "Presentacion"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_businessId_usuarioId_fkey" FOREIGN KEY ("businessId", "usuarioId") REFERENCES "Usuario"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- §4.3 rule 1: at most one active Wapsell QR per product.
CREATE UNIQUE INDEX "IdentificadorProducto_un_qr_activo" ON "IdentificadorProducto"("businessId", "productoId") WHERE "tipo" = 'QR_WAPSELL' AND "activo";
-- §9.3: a QR token is unique across Wapsell, so a printed label resolves to one product only.
CREATE UNIQUE INDEX "IdentificadorProducto_qr_global" ON "IdentificadorProducto"("valor") WHERE "tipo" = 'QR_WAPSELL';
-- A deactivated identifier says when.
ALTER TABLE "IdentificadorProducto" ADD CONSTRAINT "IdentificadorProducto_desactivado" CHECK ("activo" OR "desactivadoAt" IS NOT NULL);

ALTER TABLE "TrabajoImpresion" ADD CONSTRAINT "TrabajoImpresion_ancho" CHECK ("anchoPapel" IN (58, 80));
ALTER TABLE "TrabajoImpresion" ADD CONSTRAINT "TrabajoImpresion_total" CHECK ("totalEtiquetas" > 0);
ALTER TABLE "TrabajoImpresionItem" ADD CONSTRAINT "TrabajoImpresionItem_copias" CHECK ("copias" > 0);

ALTER TABLE "ConteoInventario" ADD CONSTRAINT "ConteoInventario_no_negativo" CHECK ("cantidadContada" >= 0);
ALTER TABLE "LecturaInventario" ADD CONSTRAINT "LecturaInventario_resultante" CHECK ("cantidadResultante" >= 0);

-- Each business sees only its own rows.
ALTER TABLE "IdentificadorProducto" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "IdentificadorProducto" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "TrabajoImpresion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "TrabajoImpresion" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "TrabajoImpresionItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "TrabajoImpresionItem" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "SesionInventario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "SesionInventario" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "ConteoInventario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "ConteoInventario" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
ALTER TABLE "LecturaInventario" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "LecturaInventario" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
