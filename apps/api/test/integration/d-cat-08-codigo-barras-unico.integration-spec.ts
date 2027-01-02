import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { gtinCheckDigit } from '../../src/catalog/gtin';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * D-CAT-08 A (Owner 2026-12-21) — a barcode names one product or presentation of the business.
 * The database refuses two products with the same code; products against presentations are checked
 * inside the writing transaction with the code locked, so two writers at the same time never both
 * win. Another business may use the same code.
 */
describe('D-CAT-08 — código de barras único', () => {
  const PORT = '3452';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const shops: Record<'a' | 'b', { id: string; auth: string; product: string }> = {} as never;
  type Chain = { familiaId: string; subfamiliaId: string; tipoId: string; subtipoId: string };
  const chains = {} as Record<'a' | 'b', Chain>;
  let next = 0;

  /** A fresh valid EAN-13 for each call. */
  const ean = () => {
    next += 1;
    const digits = `77${String(suffix).slice(-7)}${String(next).padStart(3, '0')}`;
    return `${digits}${gtinCheckDigit(digits)}`;
  };
  const as = (shop: 'a' | 'b') => ({
    post: (path: string, body: object) =>
      request(BASE).post(path).set('Authorization', shops[shop].auth).send(body),
    patch: (path: string, body: object) =>
      request(BASE).patch(path).set('Authorization', shops[shop].auth).send(body),
  });
  const newProduct = (codigoBarras: string, extra: object = {}, key: 'a' | 'b' = 'a') => ({
    nombre: `D-CAT-08 ${codigoBarras}`,
    unidadBase: 'UNIDAD',
    costo: 1,
    precioMinorista: 10,
    codigoBarras,
    ...chains[key],
    ...extra,
  });
  const pack = (productId: string, codigoBarras: string) =>
    as('a').post(`/catalogo/productos/${productId}/presentaciones`, {
      nombre: `Pack ${codigoBarras}`,
      factorConversion: 6,
      codigoBarras,
    });

  async function shop(key: 'a' | 'b') {
    const empresa = await prisma.empresa.create({
      data: {
        nombre: `D-CAT-08 ${key} ${suffix}`,
        slug: `d-cat-08-${key}-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });
    const email = `d-cat-08-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: empresa.id, nombre: 'Owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresa.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const product = (
      await createStoreProduct(prisma, empresa.id, 'D-CAT-08', key.toUpperCase(), suffix)
    ).id;
    shops[key] = {
      id: empresa.id,
      product,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'Owner', businessId: empresa.id, permisos: [] })}`,
    };
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    await shop('a');
    await shop('b');
    for (const key of ['a', 'b'] as const) {
      chains[key] = await prisma.producto.findUniqueOrThrow({
        where: { id: shops[key].product },
        select: { familiaId: true, subfamiliaId: true, tipoId: true, subtipoId: true },
      });
    }
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shops.a.id, shops.b.id];
    const usuarioIds = (
      await prisma.usuario.findMany({
        where: { businessId: { in: companies } },
        select: { id: true },
      })
    ).map((u) => u.id);
    await deleteMessagingOf(prisma, companies);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await prisma.identificadorProducto.deleteMany({ where: { businessId: { in: companies } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('the database refuses two products of one business with the same code', async () => {
    const code = ean();
    await prisma.producto.update({ where: { id: shops.a.product }, data: { codigoBarras: code } });
    const other = await createStoreProduct(prisma, shops.a.id, 'D-CAT-08', 'X', suffix);
    await expect(
      prisma.producto.update({ where: { id: other.id }, data: { codigoBarras: code } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    // Several products without a code are fine.
    await prisma.producto.update({ where: { id: shops.a.product }, data: { codigoBarras: null } });
    await prisma.producto.update({ where: { id: other.id }, data: { codigoBarras: null } });
  });

  it('create and edit answer 409 for a code of another product or of a presentation', async () => {
    const first = ean();
    await as('a').post('/catalogo/productos', newProduct(first)).expect(201);
    const taken = await as('a').post('/catalogo/productos', newProduct(first)).expect(409);
    expect(taken.body.message).toMatch(/ya lo usa el producto/);

    const packCode = ean();
    await pack(shops.a.product, packCode).expect(201);
    const byPack = await as('a').post('/catalogo/productos', newProduct(packCode)).expect(409);
    expect(byPack.body.message).toBe('Ese código de barras ya lo usa una presentación.');
    await as('a')
      .patch(`/catalogo/productos/${shops.a.product}`, { codigoBarras: first })
      .expect(409);
  });

  it('a presentation cannot take a product code', async () => {
    const code = ean();
    await as('a').post('/catalogo/productos', newProduct(code)).expect(201);
    const res = await pack(shops.a.product, code).expect(409);
    expect(res.body.message).toMatch(/ya lo usa el producto/);
  });

  it('another business may use the same code', async () => {
    const code = ean();
    await as('a').post('/catalogo/productos', newProduct(code)).expect(201);
    await as('b')
      .post('/catalogo/productos', newProduct(code, {}, 'b'))
      .expect(201);
  });

  it('two products created at the same time with one code: exactly one wins', async () => {
    const code = ean();
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        as('a').post(
          '/catalogo/productos',
          newProduct(code, { nombre: `D-CAT-08 carrera ${n} ${code}` }),
        ),
      ),
    );
    expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409, 409, 409]);
    expect(
      await prisma.producto.count({ where: { businessId: shops.a.id, codigoBarras: code } }),
    ).toBe(1);
  });

  it('a product and a presentation at the same time with one code: exactly one wins', async () => {
    const code = ean();
    const [product, presentation] = await Promise.all([
      as('a').post('/catalogo/productos', newProduct(code)),
      pack(shops.a.product, code),
    ]);
    expect([product.status, presentation.status].sort((x, y) => x - y)).toEqual([201, 409]);
    const owners =
      (await prisma.producto.count({ where: { businessId: shops.a.id, codigoBarras: code } })) +
      (await prisma.presentacion.count({ where: { businessId: shops.a.id, codigoBarras: code } }));
    expect(owners).toBe(1);
  });
});
