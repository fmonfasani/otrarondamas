import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * OR-B4-072 — how the store shows its products: only the Owner changes it, only within the lists,
 * and the attributes of a product are public only once the Owner chose to show them.
 */
describe('Estilo de las publicaciones', () => {
  const PORT = '3541';
  const BASE = `http://127.0.0.1:${PORT}`;
  const suffix = Date.now();
  const slug = `publicaciones-${suffix}`;
  const attributes = [{ nombre: 'Contenido', valor: '750 cc' }];
  let prisma: PrismaService;
  let server: ChildProcess;
  let businessId: string;
  let productId: string;
  const auth: Record<string, string> = {};

  async function staff(key: string, rol: 'OWNER' | 'VENDEDOR') {
    const email = `publicaciones-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: rol, status: 'ACTIVE' },
    });
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`;
  }

  const change = (who: string, publicacion: object) =>
    request(BASE).patch('/negocio/marca').set('Authorization', auth[who]).send({ publicacion });
  const store = async () => (await request(BASE).get(`/${slug}/tienda`).expect(200)).body;
  const product = async () =>
    (await request(BASE).get(`/${slug}/tienda/productos/${productId}`).expect(200)).body;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    ({ id: businessId } = await prisma.empresa.create({
      data: { nombre: 'Publicaciones', slug, configuracion: { marca: { paleta: 'azul' } } },
    }));
    await staff('owner', 'OWNER');
    await staff('seller', 'VENDEDOR');
    ({ id: productId } = await createStoreProduct(prisma, businessId, 'Pub', 'P', suffix));
    await prisma.producto.update({ where: { id: productId }, data: { atributos: attributes } });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const where = { businessId };
    const usuarios = await prisma.usuario.findMany({ where, select: { id: true } });
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarios.map((u) => u.id) } } });
    await prisma.usuario.deleteMany({ where });
    await deleteStoreCompanies(prisma, [businessId]);
    await prisma.$disconnect();
  });

  it('until the Owner chooses, the store looks as before and shows no attributes', async () => {
    expect((await store()).marca.publicacion).toMatchObject({ foto: 'LLENA', atributos: 'NO' });
    expect((await product()).atributos).toEqual([]);
  });

  it('only the Owner changes it, and only within what Wapsell offers', async () => {
    await change('seller', { foto: 'MARCO' }).expect(403);
    await change('owner', { foto: 'OTRA' }).expect(400);
    await change('owner', { intensidad: 101 }).expect(400);
    await change('owner', { color: 'red;}body{}' }).expect(400);
    expect((await store()).marca.publicacion.foto).toBe('LLENA');
  });

  it('reaches the store, with the attributes, and keeps the rest of the brand', async () => {
    const saved = await change('owner', {
      foto: 'FUNDIDA',
      fondo: 'ESTUDIO',
      color: '#be185d',
      intensidad: 60,
      atributos: 'ETIQUETAS',
    }).expect(200);
    const { marca } = await store();
    expect(marca.publicacion).toEqual(saved.body.publicacion);
    expect(marca.publicacion).toMatchObject({ fondo: 'ESTUDIO', colores: { primario: '#be185d' } });
    expect(marca.paleta.id).toBe('azul');
    expect((await product()).atributos).toEqual(attributes);

    // What is not sent stays; the color goes back to the store's with null.
    await change('owner', { color: null, atributos: 'NO' }).expect(200);
    expect((await store()).marca.publicacion).toMatchObject({ fondo: 'ESTUDIO', color: null });
    expect((await product()).atributos).toEqual([]);
  });
});
