-- SSD-PROC-DOC-001 D-DOC-05: what the supplier document charges besides the goods, and when its CAE expires.
ALTER TABLE "DocumentoProveedor" ADD COLUMN "caeVencimiento" TIMESTAMP(3);
ALTER TABLE "DocumentoProveedor" ADD COLUMN "impuestosInternos" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "DocumentoProveedor" ADD COLUMN "percepciones" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_impuestos_no_negativos"
  CHECK ("impuestosInternos" >= 0 AND "percepciones" >= 0);
