-- SSD-MAIL-001 v0.7 (EXPAND): templates of the platform's mail, one owner each (D-MAIL-07 A).
CREATE TABLE "CorreoPlataformaPlantilla" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "asunto" TEXT NOT NULL DEFAULT '',
    "html" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorreoPlataformaPlantilla_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CorreoPlataformaPlantilla_usuarioId_nombre_key" ON "CorreoPlataformaPlantilla"("usuarioId", "nombre");

ALTER TABLE "CorreoPlataformaPlantilla" ADD CONSTRAINT "CorreoPlataformaPlantilla_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
