-- SSD-SUC-001 §36.4: the branches the Owner chose to keep when a smaller plan starts.
-- Additive: with no choice, the main one and the oldest go on, as until now.
ALTER TABLE "Sucursal" ADD COLUMN "sigueAlBajar" BOOLEAN NOT NULL DEFAULT false;
