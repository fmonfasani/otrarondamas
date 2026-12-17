-- SSD-CRE-001 (Wapsell Red, N2) — the creator's showcase. Owner types:
--   P (person, RLS by app.user_id): CreatorProfile, CreatorSocialLink, CreatorService,
--     CreatorPortfolioItem, CreatorRubro, CreatorBlock;
--   N (business, RLS by app.business_id): CreatorBookmark;
--   platform catalog, no RLS, read-only for wapsell_app (grants.sql): Rubro.
-- Counts (6 networks, 3 niches, 12 active services, 24 portfolio items) are checked by the service.
-- New tables, empty except the niche list: rollback = DROP TABLE of the eight.

-- CreateTable
CREATE TABLE "CreatorProfile" (
    "userId" TEXT NOT NULL,
    "titular" TEXT NOT NULL DEFAULT '',
    "presentacion" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "aceptaPropuestas" BOOLEAN NOT NULL DEFAULT true,
    "publicadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreatorProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "CreatorSocialLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "red" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "seguidoresDeclarados" INTEGER,
    "declaradoAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorSocialLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreatorService" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "formato" TEXT NOT NULL,
    "precioDesde" DECIMAL(18,2),
    "moneda" TEXT NOT NULL DEFAULT 'ARS',
    "plazoDias" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreatorService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreatorPortfolioItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "fotoKey" TEXT,
    "url" TEXT,
    "titulo" TEXT NOT NULL DEFAULT '',
    "marcaMencionada" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorPortfolioItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rubro" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Rubro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreatorRubro" (
    "userId" TEXT NOT NULL,
    "rubroId" TEXT NOT NULL,

    CONSTRAINT "CreatorRubro_pkey" PRIMARY KEY ("userId","rubroId")
);

-- CreateTable
CREATE TABLE "CreatorBookmark" (
    "businessId" TEXT NOT NULL,
    "creadorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorBookmark_pkey" PRIMARY KEY ("businessId","creadorUserId")
);

-- CreateTable
CREATE TABLE "CreatorBlock" (
    "userId" TEXT NOT NULL,
    "comercioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorBlock_pkey" PRIMARY KEY ("userId","comercioId")
);

-- CreateIndex
CREATE INDEX "CreatorSocialLink_userId_idx" ON "CreatorSocialLink"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CreatorSocialLink_userId_red_url_key" ON "CreatorSocialLink"("userId", "red", "url");

-- CreateIndex
CREATE INDEX "CreatorService_userId_idx" ON "CreatorService"("userId");

-- CreateIndex
CREATE INDEX "CreatorPortfolioItem_userId_idx" ON "CreatorPortfolioItem"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Rubro_nombre_key" ON "Rubro"("nombre");

-- CreateIndex
CREATE INDEX "CreatorBookmark_creadorUserId_idx" ON "CreatorBookmark"("creadorUserId");

-- CreateIndex
CREATE INDEX "CreatorBlock_comercioId_idx" ON "CreatorBlock"("comercioId");

-- AddForeignKey
ALTER TABLE "CreatorProfile" ADD CONSTRAINT "CreatorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorSocialLink" ADD CONSTRAINT "CreatorSocialLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorService" ADD CONSTRAINT "CreatorService_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorPortfolioItem" ADD CONSTRAINT "CreatorPortfolioItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorRubro" ADD CONSTRAINT "CreatorRubro_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorRubro" ADD CONSTRAINT "CreatorRubro_rubroId_fkey" FOREIGN KEY ("rubroId") REFERENCES "Rubro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorBookmark" ADD CONSTRAINT "CreatorBookmark_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorBookmark" ADD CONSTRAINT "CreatorBookmark_creadorUserId_fkey" FOREIGN KEY ("creadorUserId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorBlock" ADD CONSTRAINT "CreatorBlock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorBlock" ADD CONSTRAINT "CreatorBlock_comercioId_fkey" FOREIGN KEY ("comercioId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Allowed values and sizes.
ALTER TABLE "CreatorProfile" ADD CONSTRAINT "CreatorProfile_estado"
  CHECK ("estado" IN ('BORRADOR', 'PUBLICADO', 'OCULTO', 'SUSPENDIDO'));
ALTER TABLE "CreatorProfile" ADD CONSTRAINT "CreatorProfile_largos"
  CHECK (char_length("titular") <= 80 AND char_length("presentacion") <= 1000);
ALTER TABLE "CreatorSocialLink" ADD CONSTRAINT "CreatorSocialLink_red"
  CHECK ("red" IN ('INSTAGRAM', 'TIKTOK', 'YOUTUBE', 'FACEBOOK', 'X', 'OTRA'));
ALTER TABLE "CreatorSocialLink" ADD CONSTRAINT "CreatorSocialLink_url"
  CHECK ("url" LIKE 'https://%' AND char_length("url") <= 500);
ALTER TABLE "CreatorSocialLink" ADD CONSTRAINT "CreatorSocialLink_seguidores"
  CHECK ("seguidoresDeclarados" IS NULL OR "seguidoresDeclarados" BETWEEN 0 AND 1000000000);
ALTER TABLE "CreatorService" ADD CONSTRAINT "CreatorService_formato"
  CHECK ("formato" IN ('POST', 'REEL', 'HISTORIA', 'VIDEO_LARGO', 'EVENTO', 'RESENA', 'OTRO'));
ALTER TABLE "CreatorService" ADD CONSTRAINT "CreatorService_textos"
  CHECK (char_length("titulo") BETWEEN 3 AND 80 AND char_length("descripcion") <= 500);
ALTER TABLE "CreatorService" ADD CONSTRAINT "CreatorService_precio"
  CHECK ("precioDesde" IS NULL OR "precioDesde" > 0);
ALTER TABLE "CreatorService" ADD CONSTRAINT "CreatorService_moneda" CHECK ("moneda" = 'ARS');
ALTER TABLE "CreatorService" ADD CONSTRAINT "CreatorService_plazo"
  CHECK ("plazoDias" IS NULL OR "plazoDias" BETWEEN 1 AND 90);
ALTER TABLE "CreatorPortfolioItem" ADD CONSTRAINT "CreatorPortfolioItem_tipo" CHECK (
  ("tipo" = 'FOTO' AND "fotoKey" IS NOT NULL AND "url" IS NULL) OR
  ("tipo" = 'LINK' AND "url" LIKE 'https://%' AND "fotoKey" IS NULL));
ALTER TABLE "CreatorPortfolioItem" ADD CONSTRAINT "CreatorPortfolioItem_largos"
  CHECK (char_length("titulo") <= 80 AND ("marcaMencionada" IS NULL OR char_length("marcaMencionada") <= 80)
         AND ("url" IS NULL OR char_length("url") <= 500));

-- Locks. Person tables: only the person (D-RED-05). The bookmark: only its business.
ALTER TABLE "CreatorProfile" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorProfile" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "CreatorSocialLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorSocialLink" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "CreatorService" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorService" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "CreatorPortfolioItem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorPortfolioItem" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "CreatorRubro" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorRubro" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "CreatorBlock" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorBlock" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "CreatorBookmark" ENABLE ROW LEVEL SECURITY;
CREATE POLICY negocio ON "CreatorBookmark" USING ("businessId" = current_setting('app.business_id', true)) WITH CHECK ("businessId" = current_setting('app.business_id', true));

-- D-CRE-02 A: the platform's niche list.
INSERT INTO "Rubro" ("id", "nombre", "orden") VALUES
  ('gastronomia', 'Gastronomía', 1), ('moda', 'Moda', 2), ('belleza', 'Belleza', 3),
  ('hogar', 'Hogar', 4), ('tecnologia', 'Tecnología', 5), ('mascotas', 'Mascotas', 6),
  ('deportes', 'Deportes', 7), ('infantil', 'Infantil', 8), ('salud', 'Salud', 9),
  ('autos', 'Autos', 10), ('viajes', 'Viajes', 11), ('arte', 'Arte', 12),
  ('educacion', 'Educación', 13), ('humor', 'Humor', 14), ('barrio', 'Local / barrio', 15);
