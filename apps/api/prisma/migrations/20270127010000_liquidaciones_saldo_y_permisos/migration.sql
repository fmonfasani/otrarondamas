-- SSD-STL-001 (Owner, 2027-01-02): a month that closes at zero or against the creator has nothing to
-- pay (SIN_PAGO) and its balance goes on to the next month as a line of its own (SALDO), in sight of
-- both. The same line carries what was paid over or under. Only widens what the two checks allow.
-- Rollback: put the two checks back, once no row uses the new values.
ALTER TABLE "Settlement" DROP CONSTRAINT "Settlement_estado";
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_estado" CHECK ("estado" IN
  ('ABIERTA', 'A_PAGAR', 'SIN_PAGO', 'PAGADA_INFORMADA', 'PAGADA_CONFIRMADA', 'EN_DISPUTA'));
ALTER TABLE "SettlementLine" DROP CONSTRAINT "SettlementLine_tipo";
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_tipo" CHECK (CASE "tipo"
  WHEN 'FIJO' THEN "monto" IS NULL OR "monto" >= 0
  WHEN 'PORCENTAJE' THEN "monto" IS NOT NULL AND "monto" >= 0
  WHEN 'REVERSION' THEN "monto" IS NOT NULL AND "monto" <= 0
  WHEN 'AJUSTE' THEN "monto" IS NOT NULL AND "monto" <> 0
  WHEN 'SALDO' THEN "monto" IS NOT NULL AND "monto" <> 0
  WHEN 'PREMIO' THEN "monto" IS NOT NULL AND "monto" > 0
  ELSE false END);
ALTER TABLE "SettlementLine" DROP CONSTRAINT "SettlementLine_acuerdo";
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_acuerdo"
  CHECK ("tipo" IN ('AJUSTE', 'PREMIO', 'SALDO') OR "agreementId" IS NOT NULL);

-- D-STL-08 A: SETTLEMENTS_VIEW → Owner, Admin, Encargado de local; SETTLEMENTS_MANAGE → Owner, Admin.
-- Only templates still marked as such (same rule as 20270124010000_permisos_campanas). Rollback:
-- delete these permission rows.
INSERT INTO "RolNegocioPermiso" ("businessId", "rolId", "permiso")
SELECT r."businessId", r."id", p."permiso"
FROM "RolNegocio" r
JOIN (VALUES
  ('OWNER', 'SETTLEMENTS_VIEW'), ('OWNER', 'SETTLEMENTS_MANAGE'),
  ('ADMIN', 'SETTLEMENTS_VIEW'), ('ADMIN', 'SETTLEMENTS_MANAGE'),
  ('ENCARGADO_LOCAL', 'SETTLEMENTS_VIEW')
) AS p("codigo", "permiso") ON p."codigo" = r."codigo"
WHERE r."plantilla" = true
ON CONFLICT ("rolId", "permiso") DO NOTHING;
