import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { FakeMercadoPago } from './helpers/mercadopago.fixture';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * OR-B4-063 (Owner, 2026-12-23) — «Tu carrito», with what the customer picked in every store: at
 * today's price, the one the checkout charges; saved only where the buyer already is a customer,
 * so picking a product never gives a business their name; and each buyer only reaches their own.
 */
describe('Carrito único', () => {
  const PORT = 3523;
  const BASE = `http://127.0.0.1:${PORT}`;
  const mp = new FakeMercadoPago(3524);
  const savedEnv: Record<string, string | undefined> = {};
  let app: INestApplication;
  let prisma: PrismaService;
  let suffix: number;
  /** Takes payments online; `quiet` does not, and neither knows the other's customers. */
  let shop: { id: string; slug: string };
  let quiet: { id: string; slug: string };
  let water: string;
  let pack: string;
  let bread: string;
  let secret: string;
  let theirs: string;
  const buyers: Record<'ana' | 'beto', { id: string; jwt: string }> = {} as never;
  let anaInShop: string;

  const http = () => request(app.getHttpServer());
  const as = (key: 'ana' | 'beto') => `Bearer ${buyers[key].jwt}`;
  const item = (productoId: string, cantidad = 1, presentacionId?: string) => ({
    productoId,
    cantidad,
    ...(presentacionId ? { presentacionId } : {}),
  });
  const put = (key: 'ana' | 'beto', tiendas: object[]) =>
    http().put('/auth/comprador/carrito').set('Authorization', as(key)).send({ tiendas });
  const read = async (key: 'ana' | 'beto') =>
    (await http().get('/auth/comprador/carrito').set('Authorization', as(key)).expect(200)).body;
  const itemsOf = (clienteId: string) =>
    prisma.cartItem.findMany({
      where: { Cart: { customerId: clienteId } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, productoId: true, presentacionId: true, cantidad: true, factor: true },
    });

  const signUp = async (key: 'ana' | 'beto') => {
    const email = `carrito-${key}-${suffix}@example.com`;
    const password = randomUUID();
    const { id } = await prisma.comprador.create({
      data: {
        email,
        nombre: key,
        passwordHash: await bcrypt.hash(password, 4),
        emailVerificadoAt: new Date(),
      },
    });
    const res = await http().post('/auth/comprador/login').send({ email, password }).expect(200);
    buyers[key] = { id, jwt: res.body.accessToken as string };
  };

  beforeAll(async () => {
    await mp.start();
    for (const [key, value] of Object.entries(mp.env(BASE))) {
      savedEnv[key] = process.env[key];
      process.env[key] = value;
    }
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    // As in main.ts: what a phone sends is checked before anything reads it.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(PORT, '127.0.0.1');
    prisma = moduleFixture.get<PrismaService>(PrismaService);
    suffix = Date.now();
    const business = (label: string) =>
      prisma.empresa.create({
        data: { nombre: `Carrito ${label}`, slug: `carrito-${label}-${suffix}`, configuracion: {} },
        select: { id: true, slug: true },
      });
    shop = await business('uno');
    quiet = await business('dos');
    // Water: 10 the bottle, 9 with the product's discount; 14 left. A pack holds 6.
    water = (await createStoreProduct(prisma, shop.id, 'Car', 'A', suffix)).id;
    await prisma.producto.update({
      where: { id: water },
      data: { nombre: 'Agua', descuentoPorcentaje: 10, precioMayorista: 7 },
    });
    await prisma.lote.updateMany({ where: { productoId: water }, data: { cantidad: 14 } });
    pack = (
      await prisma.presentacion.create({
        data: { businessId: shop.id, productoId: water, nombre: 'Pack x6', factorConversion: 6 },
      })
    ).id;
    bread = (await createStoreProduct(prisma, shop.id, 'Car', 'B', suffix)).id;
    secret = (await createStoreProduct(prisma, shop.id, 'Car', 'C', suffix)).id;
    await prisma.producto.update({ where: { id: secret }, data: { publicado: false } });
    theirs = (await createStoreProduct(prisma, quiet.id, 'Car', 'D', suffix)).id;
    await mp.connect(prisma, shop.id);
    await signUp('ana');
    await signUp('beto');
    anaInShop = (
      await prisma.cliente.create({
        data: {
          businessId: shop.id,
          nombre: 'Ana',
          email: `carrito-ana-${suffix}@example.com`,
          compradorId: buyers.ana.id,
        },
      })
    ).id;
  }, 120000);

  afterAll(async () => {
    await deleteStoreCompanies(prisma, [shop.id, quiet.id]);
    await prisma.comprador.deleteMany({ where: { email: { endsWith: `-${suffix}@example.com` } } });
    await app.close();
    await mp.close();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('prices what a visitor picked in several stores, and saves nothing', async () => {
    const { tiendas } = (
      await http()
        .post('/explorar/carrito')
        .send({
          tiendas: [
            // Twice the bottle, and two packs: 14 bottles left take 2 + 2 packs.
            {
              slug: shop.slug,
              items: [item(water), item(water, 2, pack), item(water), item(secret)],
            },
            { slug: quiet.slug, items: [item(theirs, 9), item(water)] },
            { slug: `no-existe-${suffix}`, items: [item(water)] },
          ],
        })
        .expect(200)
    ).body;
    expect(tiendas).toHaveLength(2);
    expect(tiendas[0]).toMatchObject({
      nombre: 'Carrito uno',
      slug: shop.slug,
      guardado: false,
      noCobra: null,
      entrega: { envio: false, retiro: true },
    });
    expect(tiendas[0].lineas).toEqual([
      {
        productoId: water,
        presentacionId: null,
        nombre: 'Agua',
        presentacion: null,
        unidadBase: 'UNIDAD',
        factor: 1,
        foto: expect.any(String),
        precio: '9.00',
        precioSinDescuento: '10.00',
        cantidad: 2,
        stock: 14,
        estado: 'OK',
      },
      expect.objectContaining({
        presentacionId: pack,
        presentacion: 'Pack x6',
        factor: 6,
        precio: '54.00',
        precioSinDescuento: '60.00',
        cantidad: 2,
        estado: 'OK',
      }),
    ]);
    // Only what each store publishes, never another's products; and no more than what is left.
    expect(tiendas[1].noCobra).toContain('todavía no cobra online');
    expect(tiendas[1].lineas).toHaveLength(1);
    expect(tiendas[1].lineas[0]).toMatchObject({ productoId: theirs, cantidad: 5, stock: 5 });
    expect(await prisma.cart.count({ where: { businessId: { in: [shop.id, quiet.id] } } })).toBe(0);
  });

  it('refuses what is not a cart', async () => {
    const ask = (body: object) => http().post('/explorar/carrito').send(body);
    await ask({}).expect(400);
    await ask({ tiendas: [{ slug: shop.slug, items: [item('no-es-un-id')] }] }).expect(400);
    await ask({ tiendas: [{ slug: shop.slug, items: [item(water, 0)] }] }).expect(400);
    const many = Array.from({ length: 21 }, () => ({ slug: shop.slug, items: [] }));
    await ask({ tiendas: many }).expect(400);
  });

  it('needs a buyer session to read or save one', async () => {
    const store = `Bearer ${signCustomerToken(anaInShop, shop.id)}`;
    for (const authorization of ['', 'Bearer no-es-un-token', store]) {
      await http().get('/auth/comprador/carrito').set('Authorization', authorization).expect(401);
      await http()
        .put('/auth/comprador/carrito')
        .set('Authorization', authorization)
        .send({ tiendas: [] })
        .expect(401);
    }
  });

  it('saves the cart where the buyer is a customer, and tells no other business', async () => {
    const { tiendas } = (
      await put('ana', [
        { slug: shop.slug, items: [item(water, 1, pack), item(bread, 2), item(secret)] },
        { slug: quiet.slug, items: [item(theirs)] },
      ]).expect(200)
    ).body;
    expect(tiendas.map((t: { guardado: boolean }) => t.guardado)).toEqual([true, false]);
    // What the store shared in the chat, published or not, can be in its customer's cart.
    expect(await itemsOf(anaInShop)).toMatchObject([
      { productoId: water, presentacionId: pack, cantidad: { d: [6] }, factor: { d: [6] } },
      { productoId: bread, presentacionId: null },
      { productoId: secret, presentacionId: null },
    ]);
    // The other business does not even know Ana exists.
    expect(await prisma.cliente.count({ where: { businessId: quiet.id } })).toBe(0);
    expect(await prisma.cart.count({ where: { businessId: quiet.id } })).toBe(0);

    const saved = await read('ana');
    expect(saved.tiendas).toHaveLength(1);
    expect(
      saved.tiendas[0].lineas.map((l: { productoId: string; cantidad: number }) => [
        l.productoId,
        l.cantidad,
      ]),
    ).toEqual([
      [water, 1],
      [bread, 2],
      [secret, 1],
    ]);
  });

  it('changes, removes and adds in one go, and what stays keeps its place', async () => {
    const before = await itemsOf(anaInShop);
    await put('ana', [
      { slug: shop.slug, items: [item(water), item(water, 2, pack), item(bread, 2)] },
    ]).expect(200);
    const after = await itemsOf(anaInShop);
    expect(after.map((i) => [i.id, i.productoId, i.cantidad.toNumber()])).toEqual([
      [before[0].id, water, 12],
      [before[1].id, bread, 2],
      [expect.any(String), water, 1],
    ]);
  });

  it('two saves at once leave one whole cart, never a mix', async () => {
    const one = [item(water, 1), item(bread, 1)];
    const two = [item(water, 2), item(water, 1, pack), item(bread, 2)];
    await Promise.all(
      [one, two, one, two].map((items) => put('ana', [{ slug: shop.slug, items }]).expect(200)),
    );
    const left = (await itemsOf(anaInShop)).map((i) => i.cantidad.toNumber()).sort((a, b) => a - b);
    expect([
      [1, 1],
      [2, 2, 6],
    ]).toContainEqual(left);
  });

  it('each buyer only reaches their own cart', async () => {
    expect(await read('beto')).toEqual({ tiendas: [] });
    const before = await itemsOf(anaInShop);
    const { tiendas } = (
      await put('beto', [{ slug: shop.slug, items: [item(bread, 4)] }]).expect(200)
    ).body;
    expect(tiendas[0].guardado).toBe(false);
    expect(await itemsOf(anaInShop)).toEqual(before);
  });

  it('says what is no longer sold, and does not save it again', async () => {
    await put('ana', [{ slug: shop.slug, items: [] }]).expect(200);
    expect(await read('ana')).toEqual({ tiendas: [] });
    await put('ana', [{ slug: shop.slug, items: [item(water), item(bread)] }]).expect(200);
    await prisma.producto.update({ where: { id: bread }, data: { activo: false } });
    const state = (body: { tiendas: Array<{ lineas: Array<Record<string, unknown>> }> }) =>
      body.tiendas[0].lineas.map((l) => [l.productoId, l.estado]);
    const expected = [
      [water, 'OK'],
      [bread, 'NO_SE_VENDE'],
    ];
    expect(state(await read('ana'))).toEqual(expected);
    const saved = await put('ana', [{ slug: shop.slug, items: [item(water), item(bread)] }]);
    expect(state(saved.body)).toEqual(expected);
    expect((await itemsOf(anaInShop)).map((i) => i.productoId)).toEqual([water]);
    await prisma.producto.update({ where: { id: bread }, data: { activo: true } });
  });

  it('shows the price the checkout charges, wholesale included', async () => {
    const items = [item(water, 2), item(water, 1, pack), item(bread)];
    const token = `Bearer ${signCustomerToken(anaInShop, shop.id)}`;
    const check = async (expected: string[]) => {
      const [{ lineas }] = (await put('ana', [{ slug: shop.slug, items }]).expect(200)).body
        .tiendas as Array<{ lineas: Array<{ precio: string; cantidad: number }> }>;
      expect(lineas.map((l) => l.precio)).toEqual(expected);
      const total = lineas.reduce((sum, l) => sum + Number(l.precio) * l.cantidad, 0);
      const order = await http()
        .post(`/${shop.slug}/tienda/mis-pedidos`)
        .set('Authorization', token)
        .send({ items })
        .expect(201);
      expect(Number(order.body.total)).toBeCloseTo(total, 2);
    };
    await check(['9.00', '54.00', '10.00']);
    await prisma.cliente.update({ where: { id: anaInShop }, data: { esMayorista: true } });
    await check(['7.00', '42.00', '10.00']);
    await prisma.cliente.update({ where: { id: anaInShop }, data: { esMayorista: false } });
  });

  it('visiting a store opens the account the buyer has there, and never creates one', async () => {
    const visit = (slug: string, body: object) =>
      http().post(`/auth/comprador/negocio/${slug}`).set('Authorization', as('ana')).send(body);
    const known = await visit(shop.slug, { existente: true }).expect(200);
    expect(known.body.accessToken).toEqual(expect.any(String));
    await visit(quiet.slug, { existente: true }).expect(404);
    expect(await prisma.cliente.count({ where: { businessId: quiet.id } })).toBe(0);
    // Going to pay is what makes them its customer.
    await visit(quiet.slug, {}).expect(200);
    expect(await prisma.cliente.count({ where: { businessId: quiet.id } })).toBe(1);
  });
});
