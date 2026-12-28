/**
 * SSD-PROC-001 §37.3 step 8: the data the purchase end-to-end test starts from, on the CI database
 * only (never a shared or production one). A business with its owner, who signs in with a password,
 * and two products of the catalog. Suppliers and purchases are made by the test, through the panel.
 *
 * Run from apps/api after `npm run build`:
 *   node --loader ./esm-loader.mjs test/e2e/seed-compras.mjs
 * Needs SYSTEM_DATABASE_URL (the CI job's own database). Prints the business id.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const { createBusinessWithOwner } = await import('../../dist/src/platform-admin/create-business.js');
const { systemDatasource } = await import('../../dist/src/prisma/database-urls.js');

const EMAIL = process.env.E2E_OWNER_EMAIL ?? 'dueno-e2e@example.test';
const PASSWORD = process.env.E2E_OWNER_PASSWORD;
if (!PASSWORD) throw new Error('E2E_OWNER_PASSWORD is required');
if (!process.env.SYSTEM_DATABASE_URL) throw new Error('SYSTEM_DATABASE_URL is required');

const prisma = new PrismaClient(systemDatasource());
try {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const made = await prisma.$transaction((tx) =>
    createBusinessWithOwner(tx, {
      nombre: 'Compras E2E',
      slug: `compras-e2e-${Date.now()}`,
      ownerNombre: 'Dueño E2E',
      ownerEmail: EMAIL,
      fondoFijo: 0,
      passwordHash,
    }),
  );
  const businessId = made.businessId;
  // The legacy guards (AUTHZ_ENGINE_MODE=shadow) read these; the canonical matrix reads the role.
  for (const nombre of ['compras.gestionar', 'compras.ver', 'productos.gestionar']) {
    const permiso = await prisma.permiso.upsert({ where: { nombre }, update: {}, create: { nombre }, select: { id: true } });
    await prisma.usuarioPermiso.create({ data: { businessId, usuarioId: made.usuarioId, permisoId: permiso.id } });
  }
  const family = await prisma.familia.create({ data: { businessId, nombre: 'Bebidas', prefijo: 'BEB' } });
  const subfamily = await prisma.subfamilia.create({
    data: { businessId, familiaId: family.id, nombre: 'Aperitivos', prefijo: 'APE' },
  });
  const type = await prisma.tipo.create({ data: { businessId, subfamiliaId: subfamily.id, nombre: 'Fernet', prefijo: 'FER' } });
  const subtype = await prisma.subtipo.create({ data: { businessId, tipoId: type.id, nombre: 'Botella', prefijo: 'BOT' } });
  for (const [nombre, codigo] of [
    ['Fernet de prueba 750 ml', 'E2E-FER-750'],
    ['Soda de prueba 2 l', 'E2E-SOD-2000'],
  ]) {
    await prisma.producto.create({
      data: {
        businessId,
        nombre,
        codigoInterno: codigo,
        familiaId: family.id,
        subfamiliaId: subfamily.id,
        tipoId: type.id,
        subtipoId: subtype.id,
        unidadBase: 'UNIDAD',
        costo: 0,
        precioMinorista: 10000,
        activo: true,
        publicado: true,
      },
    });
  }
  console.log(businessId);
} finally {
  await prisma.$disconnect();
}
