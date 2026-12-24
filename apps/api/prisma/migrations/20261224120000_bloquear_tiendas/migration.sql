-- OR-B4-065 «Bloquear»: a person blocks a store, which can no longer write to them. Expand-only:
-- a new platform table and a column with a constant default. Nothing that exists changes.

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "retenidoPara" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "TiendaBloqueada" (
    "id" TEXT NOT NULL,
    "comercioId" TEXT NOT NULL,
    "compradorId" TEXT,
    "clienteId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TiendaBloqueada_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TiendaBloqueada_comercioId_idx" ON "TiendaBloqueada"("comercioId");

-- CreateIndex
CREATE UNIQUE INDEX "TiendaBloqueada_compradorId_comercioId_key" ON "TiendaBloqueada"("compradorId", "comercioId");

-- CreateIndex
CREATE UNIQUE INDEX "TiendaBloqueada_clienteId_comercioId_key" ON "TiendaBloqueada"("clienteId", "comercioId");

-- AddForeignKey
ALTER TABLE "TiendaBloqueada" ADD CONSTRAINT "TiendaBloqueada_comercioId_fkey" FOREIGN KEY ("comercioId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TiendaBloqueada" ADD CONSTRAINT "TiendaBloqueada_compradorId_fkey" FOREIGN KEY ("compradorId") REFERENCES "Comprador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TiendaBloqueada" ADD CONSTRAINT "TiendaBloqueada_clienteId_comercioId_fkey" FOREIGN KEY ("clienteId", "comercioId") REFERENCES "Cliente"("id", "businessId") ON DELETE CASCADE ON UPDATE RESTRICT;

-- One person per row. (The filters of the chat need the column to be never null.)
ALTER TABLE "TiendaBloqueada" ADD CONSTRAINT "TiendaBloqueada_quien" CHECK (num_nonnulls("compradorId", "clienteId") = 1);
ALTER TABLE "Message" ALTER COLUMN "retenidoPara" SET NOT NULL;

-- The blocks creators had (D-CRE-07 A) go on, now as buyers: a creator's session is their buyer's.
INSERT INTO "TiendaBloqueada" ("id", "comercioId", "compradorId", "createdAt")
SELECT gen_random_uuid()::text, b."comercioId", c."id", b."createdAt"
FROM "CreatorBlock" b JOIN "Comprador" c ON c."userId" = b."userId";

-- Only Wapsell reads it: no policy, so inside a business there is nothing to see. grants.sql also
-- takes the table away from wapsell_app.
ALTER TABLE "TiendaBloqueada" ENABLE ROW LEVEL SECURITY;
