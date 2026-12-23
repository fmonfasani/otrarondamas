-- D-CATB-01..03 (Owner 2026-12-23, 03-DECISIONS/56): the base catalog says who makes each product
-- and how the maker categorises it; each business remembers where a Wapsell category goes among
-- its own categories. Expand-only: new nullable columns and a new business-owned table.

-- AlterTable
ALTER TABLE "CatalogoBaseItem" ADD COLUMN     "categoriaProveedor" TEXT,
ADD COLUMN     "codigoFabricante" TEXT,
ADD COLUMN     "fabricante" TEXT,
ADD COLUMN     "subcategoriaProveedor" TEXT;

-- CreateTable
CREATE TABLE "EquivalenciaCategoria" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "subcategoria" TEXT NOT NULL DEFAULT '',
    "familiaId" TEXT NOT NULL,
    "subfamiliaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EquivalenciaCategoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EquivalenciaCategoria_businessId_categoria_subcategoria_key" ON "EquivalenciaCategoria"("businessId", "categoria", "subcategoria");

-- AddForeignKey
ALTER TABLE "EquivalenciaCategoria" ADD CONSTRAINT "EquivalenciaCategoria_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquivalenciaCategoria" ADD CONSTRAINT "EquivalenciaCategoria_businessId_familiaId_fkey" FOREIGN KEY ("businessId", "familiaId") REFERENCES "Familia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "EquivalenciaCategoria" ADD CONSTRAINT "EquivalenciaCategoria_businessId_subfamiliaId_fkey" FOREIGN KEY ("businessId", "subfamiliaId") REFERENCES "Subfamilia"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- The key is kept trimmed and in lower case (the service writes it that way).
ALTER TABLE "EquivalenciaCategoria" ADD CONSTRAINT "EquivalenciaCategoria_clave" CHECK (
  "categoria" <> '' AND "categoria" = lower(btrim("categoria")) AND "subcategoria" = lower(btrim("subcategoria"))
);

-- Each business sees only its own rows.
ALTER TABLE "EquivalenciaCategoria" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "EquivalenciaCategoria" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));
