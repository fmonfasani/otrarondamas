-- «Continuar con Facebook» (OR-B4-061): the Facebook account joined to a universal buyer.
-- Additive only. "Comprador" is an identity table, already out of wapsell_app's reach.
ALTER TABLE "Comprador" ADD COLUMN "facebookId" TEXT;
CREATE UNIQUE INDEX "Comprador_facebookId_key" ON "Comprador"("facebookId");
