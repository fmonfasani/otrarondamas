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
 * Mercadería F1b (Owner 2026-12-11) — presentations of a product over HTTP: the price is the unit
 * price × factor unless fixed by hand; the barcode is a valid GTIN, unique in the business (also
 * against products); units take whole factors; every change is audited; another business finds
 * nothing.
 */
describe('P42 — presentaciones (F1b, API)', () => {
  const PORT = '3393';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const shops: Record<string, string> = {};
  const auth: Record<string, string> = {};
  const usuarioIds: string[] = [];
  let product: string;
  let weighed: string;

  async function owner(key: string, companyId: string) {
    const email = `p42-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: key, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    usuarioIds.push(usuario.id);
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role: 'OWNER', status: 'ACTIVE' },
    });
    const permiso = await prisma.permiso.upsert({
      where: { nombre: 'productos.gestionar' },
      update: {},
      create: { nombre: 'productos.gestionar' },
      select: { id: true },
    });
    await prisma.usuarioPermiso.create({
      data: { businessId: companyId, usuarioId: usuario.id, permisoId: permiso.id },
    });
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`;
  }

  const api = (method: 'get' | 'patch' | 'post', path: string, who = 'owner') =>
    request(BASE)[method](path).set('Authorization', auth[who]);
  const path = (id = product) => `/catalogo/productos/${id}/presentaciones`;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['shop', 'other']) {
      shops[tag] = (
        await prisma.empresa.create({
          data: { nombre: `P42 ${tag} ${suffix}`, slug: `p42-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    }
    product = (await createStoreProduct(prisma, shops.shop, 'P42', 'A', suffix)).id;
    await prisma.producto.update({ where: { id: product }, data: { precioMinorista: 1800 } });
    weighed = (await createStoreProduct(prisma, shops.shop, 'P42', 'K', suffix)).id;
    await prisma.producto.update({ where: { id: weighed }, data: { unidadBase: 'KILOGRAMO' } });
    await owner('owner', shops.shop);
    await owner('intruder', shops.other);
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = Object.values(shops);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.presentacion.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('creates a pack whose price follows the unit price, then fixes it by hand', async () => {
    const created = await api('post', path())
      .send({ nombre: 'Pack x6', factorConversion: 6, codigoBarras: '779 0895 00099-7' })
      .expect(201);
    expect(created.body).toMatchObject({
      nombre: 'Pack x6',
      codigoBarras: '7790895000997',
      precio: '10800.00',
      precioCalculado: '10800.00',
      precioManual: null,
    });

    const fixed = await api('patch', `${path()}/${created.body.id}`)
      .send({ precioManual: 9990 })
      .expect(200);
    expect(fixed.body).toMatchObject({ precio: '9990.00', precioCalculado: '10800.00' });

    const back = await api('patch', `${path()}/${created.body.id}`)
      .send({ precioManual: null })
      .expect(200);
    expect(back.body.precio).toBe('10800.00');

    const list = await api('get', path()).expect(200);
    expect(list.body.map((p: { nombre: string }) => p.nombre)).toEqual(['Pack x6']);

    const audit = await prisma.auditLog.findMany({
      where: { businessId: shops.shop, entidadId: created.body.id },
      select: { accion: true },
    });
    expect(audit.map((a) => a.accion)).toEqual(
      expect.arrayContaining(['PRESENTACION_CREADA', 'PRESENTACION_EDITADA']),
    );
  });

  it('rejects a bad GTIN, a taken one, a repeated name and a fractional pack of units', async () => {
    const bad = await api('post', path())
      .send({ nombre: 'Caja', factorConversion: 12, codigoBarras: '7790895000998' })
      .expect(400);
    expect(bad.body.message).toContain('no es válido');
    await api('post', path())
      .send({ nombre: 'Caja', factorConversion: 12, codigoBarras: '7790895000997' })
      .expect(409);
    await api('post', path()).send({ nombre: 'Pack x6', factorConversion: 6 }).expect(409);
    await api('post', path()).send({ nombre: 'Media', factorConversion: 0.5 }).expect(400);
    // A product by weight takes up to 3 decimals.
    await api('post', path(weighed))
      .send({ nombre: 'Bolsa 250 g', factorConversion: 0.25 })
      .expect(201);
    await api('post', path(weighed))
      .send({ nombre: 'Pizca', factorConversion: 0.0005 })
      .expect(400);
  });

  it('checks the product barcode too, and keeps an older one that does not change', async () => {
    await prisma.producto.update({ where: { id: weighed }, data: { codigoBarras: 'INTERNO-1' } });
    // Sending the same older code back (the panel sends the whole form) still saves.
    await api('patch', `/catalogo/productos/${weighed}`)
      .send({ codigoBarras: 'INTERNO-1', nombre: `P42 pesado ${suffix}` })
      .expect(200);
    await api('patch', `/catalogo/productos/${weighed}`)
      .send({ codigoBarras: '12345' })
      .expect(400);
    // Taken by the pack of the other product.
    await api('patch', `/catalogo/productos/${weighed}`)
      .send({ codigoBarras: '7790895000997' })
      .expect(409);
    await api('patch', `/catalogo/productos/${weighed}`)
      .send({ codigoBarras: '4006381333931' })
      .expect(200);
  });

  it('another business finds neither the product nor its presentations', async () => {
    await api('get', path(), 'intruder').expect(404);
    await api('post', path(), 'intruder').send({ nombre: 'Robo', factorConversion: 2 }).expect(404);
    const [mine] = (await api('get', path()).expect(200)).body;
    await api('patch', `${path()}/${mine.id}`, 'intruder').send({ nombre: 'Robo' }).expect(404);
  });
});
