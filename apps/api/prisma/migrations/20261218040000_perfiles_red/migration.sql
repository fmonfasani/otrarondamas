-- SSD-PRF-001 (Wapsell Red, N1) — network profiles, capabilities and alias history.
-- Owner type P (person): row-level security by `app.user_id`, the person's lock, like
-- `app.business_id` is the business's (D-RED-05). Not FORCEd, like every other table: the owner
-- role runs migrations; wapsell_app is limited by the policies, wapsell_system bypasses them.
-- New, empty tables: rollback = DROP TABLE of the three.

-- CreateTable
CREATE TABLE "NetworkProfile" (
    "userId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "aliasCambiadoAt" TIMESTAMP(3),
    "nombreVisible" TEXT NOT NULL,
    "bio" TEXT NOT NULL DEFAULT '',
    "zonaProvincia" TEXT,
    "zonaLocalidad" TEXT,
    "visibilidad" TEXT NOT NULL DEFAULT 'PRIVADO',
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "suspensionMotivo" TEXT,
    "fechaNacimiento" DATE,
    "publicadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NetworkProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "UserCapability" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "motivo" TEXT,
    "activadaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserCapability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AliasHistorial" (
    "alias" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "liberaAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AliasHistorial_pkey" PRIMARY KEY ("alias")
);

-- CreateIndex
CREATE UNIQUE INDEX "NetworkProfile_alias_key" ON "NetworkProfile"("alias");

-- CreateIndex
CREATE UNIQUE INDEX "UserCapability_userId_tipo_key" ON "UserCapability"("userId", "tipo");

-- CreateIndex
CREATE INDEX "AliasHistorial_userId_idx" ON "AliasHistorial"("userId");

-- AddForeignKey
ALTER TABLE "NetworkProfile" ADD CONSTRAINT "NetworkProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserCapability" ADD CONSTRAINT "UserCapability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AliasHistorial" ADD CONSTRAINT "AliasHistorial_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- BR-PRF-002: 3-30 of [a-z0-9._], lowercase, not starting or ending with a dot, no "..".
ALTER TABLE "NetworkProfile" ADD CONSTRAINT "NetworkProfile_alias_formato"
  CHECK ("alias" ~ '^[a-z0-9_]([a-z0-9._]{1,28})[a-z0-9_]$' AND "alias" NOT LIKE '%..%');
ALTER TABLE "NetworkProfile" ADD CONSTRAINT "NetworkProfile_nombre_largo"
  CHECK (char_length("nombreVisible") BETWEEN 1 AND 60);
ALTER TABLE "NetworkProfile" ADD CONSTRAINT "NetworkProfile_bio_largo"
  CHECK (char_length("bio") <= 280);
ALTER TABLE "NetworkProfile" ADD CONSTRAINT "NetworkProfile_visibilidad"
  CHECK ("visibilidad" IN ('PRIVADO', 'PUBLICO'));
ALTER TABLE "NetworkProfile" ADD CONSTRAINT "NetworkProfile_estado"
  CHECK ("estado" IN ('ACTIVO', 'SUSPENDIDO', 'ANONIMIZADO'));
ALTER TABLE "UserCapability" ADD CONSTRAINT "UserCapability_tipo"
  CHECK ("tipo" IN ('CREADOR', 'CANDIDATO'));
ALTER TABLE "UserCapability" ADD CONSTRAINT "UserCapability_estado"
  CHECK ("estado" IN ('ACTIVA', 'PAUSADA', 'SUSPENDIDA'));
ALTER TABLE "AliasHistorial" ADD CONSTRAINT "AliasHistorial_alias_formato"
  CHECK ("alias" = lower("alias"));

-- D-RED-05: each person sees and writes only their own rows; with no person fixed, nothing.
ALTER TABLE "NetworkProfile" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "NetworkProfile" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "UserCapability" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "UserCapability" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
ALTER TABLE "AliasHistorial" ENABLE ROW LEVEL SECURITY;
CREATE POLICY persona ON "AliasHistorial" USING ("userId" = current_setting('app.user_id', true)) WITH CHECK ("userId" = current_setting('app.user_id', true));
