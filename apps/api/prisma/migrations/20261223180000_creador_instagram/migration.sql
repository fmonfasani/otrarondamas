-- OR-B4-061 / SSD-CRE-001 D-CRE-05 B: the professional Instagram a creator connects, with what
-- Instagram says of it and the sealed token that reads it again. Owner type P (RLS by app.user_id).
-- Additive only: a new empty table and a nullable column. Rollback = DROP both.

-- AlterTable
ALTER TABLE "CreatorSocialLink" ADD COLUMN "verificadoAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CreatorInstagram" (
    "userId" TEXT NOT NULL,
    "instagramId" TEXT NOT NULL,
    "appUserId" TEXT,
    "usuario" TEXT NOT NULL,
    "nombre" TEXT NOT NULL DEFAULT '',
    "biografia" TEXT NOT NULL DEFAULT '',
    "web" TEXT,
    "tipo" TEXT NOT NULL DEFAULT '',
    "seguidores" INTEGER,
    "seguidos" INTEGER,
    "publicaciones" INTEGER,
    "fotoKey" TEXT,
    "tokenCifrado" TEXT NOT NULL,
    "tokenVenceAt" TIMESTAMP(3) NOT NULL,
    "conectadoAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreatorInstagram_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CreatorInstagram_instagramId_key" ON "CreatorInstagram"("instagramId");

-- CreateIndex
CREATE UNIQUE INDEX "CreatorInstagram_appUserId_key" ON "CreatorInstagram"("appUserId");

-- AddForeignKey
ALTER TABLE "CreatorInstagram" ADD CONSTRAINT "CreatorInstagram_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CreatorProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Allowed values and sizes. The user name builds a link, so it is checked here too.
ALTER TABLE "CreatorInstagram" ADD CONSTRAINT "CreatorInstagram_usuario"
  CHECK ("usuario" ~ '^[A-Za-z0-9._]{1,30}$');
ALTER TABLE "CreatorInstagram" ADD CONSTRAINT "CreatorInstagram_largos"
  CHECK (char_length("nombre") <= 100 AND char_length("biografia") <= 500
         AND ("web" IS NULL OR ("web" LIKE 'https://%' AND char_length("web") <= 500)));
ALTER TABLE "CreatorInstagram" ADD CONSTRAINT "CreatorInstagram_numeros"
  CHECK (COALESCE("seguidores", 0) >= 0 AND COALESCE("seguidos", 0) >= 0 AND COALESCE("publicaciones", 0) >= 0);

-- Lock: only the person (D-RED-05).
ALTER TABLE "CreatorInstagram" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "CreatorInstagram" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
