-- D-CUS-03 A (Owner 2026-12-28): who receives the invoice, in the customer's card, for every customer.
-- Additive: the old free-text `cuit` and `condicionIva` stay as they are. The new columns are filled
-- only where the old data reads without doubt: a valid 11-digit CUIT, and a known IVA condition. An
-- approved dossier (legajo) fills what the card does not have.

CREATE TYPE "TipoDocumentoReceptor" AS ENUM ('CUIT', 'CUIL', 'CDI', 'DNI');
CREATE TYPE "CondicionIvaReceptor" AS ENUM (
  'RESPONSABLE_INSCRIPTO', 'EXENTO', 'CONSUMIDOR_FINAL', 'MONOTRIBUTO', 'NO_CATEGORIZADO',
  'PROVEEDOR_EXTERIOR', 'CLIENTE_EXTERIOR', 'IVA_LIBERADO', 'MONOTRIBUTO_SOCIAL', 'NO_ALCANZADO',
  'MONOTRIBUTO_PROMOVIDO'
);

ALTER TABLE "Cliente" ADD COLUMN "tipoDocumento" "TipoDocumentoReceptor",
  ADD COLUMN "numeroDocumento" TEXT,
  ADD COLUMN "condicionIvaReceptor" "CondicionIvaReceptor";

CREATE FUNCTION pg_temp.d_cus_03_cuit(t TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN d ~ '^\d{11}$' AND (
    CASE 11 - (
      5*substr(d,1,1)::int + 4*substr(d,2,1)::int + 3*substr(d,3,1)::int + 2*substr(d,4,1)::int +
      7*substr(d,5,1)::int + 6*substr(d,6,1)::int + 5*substr(d,7,1)::int + 4*substr(d,8,1)::int +
      3*substr(d,9,1)::int + 2*substr(d,10,1)::int) % 11
    WHEN 11 THEN 0 WHEN 10 THEN 9 ELSE 11 - (
      5*substr(d,1,1)::int + 4*substr(d,2,1)::int + 3*substr(d,3,1)::int + 2*substr(d,4,1)::int +
      7*substr(d,5,1)::int + 6*substr(d,6,1)::int + 5*substr(d,7,1)::int + 4*substr(d,8,1)::int +
      3*substr(d,9,1)::int + 2*substr(d,10,1)::int) % 11 END) = substr(d,11,1)::int
  THEN d END
  FROM (SELECT regexp_replace(coalesce(t, ''), '[\s.-]', '', 'g') AS d) x
$$;

CREATE FUNCTION pg_temp.d_cus_03_iva(t TEXT) RETURNS "CondicionIvaReceptor" LANGUAGE sql IMMUTABLE AS $$
  SELECT (CASE
    WHEN v IN ('responsable inscripto', 'responsable_inscripto', 'iva responsable inscripto', 'ri') THEN 'RESPONSABLE_INSCRIPTO'
    WHEN v IN ('monotributo', 'monotributista', 'responsable monotributo') THEN 'MONOTRIBUTO'
    WHEN v IN ('exento', 'iva exento', 'iva sujeto exento', 'sujeto exento') THEN 'EXENTO'
    WHEN v IN ('consumidor final', 'consumidor_final', 'cf') THEN 'CONSUMIDOR_FINAL'
  END)::"CondicionIvaReceptor"
  FROM (SELECT lower(btrim(coalesce(t, ''))) AS v) x
$$;

UPDATE "Cliente" SET "tipoDocumento" = 'CUIT', "numeroDocumento" = pg_temp.d_cus_03_cuit("cuit")
WHERE pg_temp.d_cus_03_cuit("cuit") IS NOT NULL;

UPDATE "Cliente" c SET "tipoDocumento" = 'CUIT', "numeroDocumento" = pg_temp.d_cus_03_cuit(l."cuit")
FROM "Legajo" l
WHERE l."clienteId" = c.id AND l."businessId" = c."businessId" AND c."estadoLegajo" = 'APROBADO'
  AND c."numeroDocumento" IS NULL AND pg_temp.d_cus_03_cuit(l."cuit") IS NOT NULL;

UPDATE "Cliente" SET "condicionIvaReceptor" = pg_temp.d_cus_03_iva("condicionIva")
WHERE pg_temp.d_cus_03_iva("condicionIva") IS NOT NULL;

UPDATE "Cliente" c SET "condicionIvaReceptor" = pg_temp.d_cus_03_iva(l."condicionIva")
FROM "Legajo" l
WHERE l."clienteId" = c.id AND l."businessId" = c."businessId" AND c."estadoLegajo" = 'APROBADO'
  AND c."condicionIvaReceptor" IS NULL AND pg_temp.d_cus_03_iva(l."condicionIva") IS NOT NULL;

UPDATE "Cliente" c SET "razonSocial" = l."razonSocial"
FROM "Legajo" l
WHERE l."clienteId" = c.id AND l."businessId" = c."businessId" AND c."estadoLegajo" = 'APROBADO'
  AND c."razonSocial" IS NULL AND nullif(btrim(l."razonSocial"), '') IS NOT NULL;
