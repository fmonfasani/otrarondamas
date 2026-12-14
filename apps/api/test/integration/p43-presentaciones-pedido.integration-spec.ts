import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { FakeMercadoPago, placePaidOrder } from './helpers/mercadopago.fixture';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * Mercadería F1c (Owner 2026-12-11) — a customer buys presentations: the cart keeps the bottle and
 * the pack x6 as two lines; the order freezes each line's presentation and factor with the
 * quantity in base units, priced on the server (a manual pack price split per unit); stock counts
 * every presentation of the product; another business's
 * presentation is refused.
 */
describe('P43 — presentaciones en carrito, pedido y venta (F1c)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let suffix: number;
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  let product: string;
  let pack: string;
  let box: string;
  let otherPack: string;
  let customerId: string;
  const auth = () => `Bearer ${signCustomerToken(customerId, shop.id)}`;
  const http = () => request(app.getHttpServer());
  const PORT = 3395;
  const BASE = `http://127.0.0.1:${PORT}`;
  const mp = new FakeMercadoPago(3396);
  const savedEnv: Record<string, string | undefined> = {};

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
    await app.listen(PORT, '127.0.0.1');
    prisma = moduleFixture.get<PrismaService>(PrismaService);
    suffix = Date.now();
    const business = (label: string) =>
      prisma.empresa.create({
        data: {
          nombre: `P43 ${label} ${suffix}`,
          slug: `p43-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true, slug: true },
      });
    shop = await business('tienda');
    other = await business('otro');
    // Price 10 per bottle; 20 bottles in stock.
    product = (await createStoreProduct(prisma, shop.id, 'P43', 'A', suffix)).id;
    await prisma.lote.updateMany({ where: { productoId: product }, data: { cantidad: 20 } });
    pack = (
      await prisma.presentacion.create({
        data: { businessId: shop.id, productoId: product, nombre: 'Pack x6', factorConversion: 6 },
      })
    ).id;
    // A box of 12 with a hand-set price of 100 (8,33 per bottle → 99,96).
    box = (
      await prisma.presentacion.create({
        data: {
          businessId: shop.id,
          productoId: product,
          nombre: 'Caja x12',
          factorConversion: 12,
          precioManual: 100,
        },
      })
    ).id;
    const theirs = await createStoreProduct(prisma, other.id, 'P43', 'B', suffix);
    otherPack = (
      await prisma.presentacion.create({
        data: {
          businessId: other.id,
          productoId: theirs.id,
          nombre: 'Pack x6',
          factorConversion: 6,
        },
      })
    ).id;
    await mp.connect(prisma, shop.id);
    customerId = (
      await prisma.cliente.create({
        data: {
          businessId: shop.id,
          nombre: 'P43 Cliente',
          email: `p43-${suffix}@example.test`,
          telefono: '+5491100000000',
        },
        select: { id: true },
      })
    ).id;
  }, 60000);

  afterAll(async () => {
    await deleteStoreCompanies(prisma, [shop.id, other.id]);
    await app.close();
    await mp.close();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('the product page lists the active presentations at the price the cart charges (F1d)', async () => {
    const page = (await http().get(`/${shop.slug}/tienda/productos/${product}`).expect(200)).body;
    expect(page.presentaciones).toEqual([
      { presentacionId: pack, nombre: 'Pack x6', factor: 6, precio: '60.00', disponible: true },
      { presentacionId: box, nombre: 'Caja x12', factor: 12, precio: '99.96', disponible: true },
    ]);
  });

  it('the cart keeps the bottle and the pack as two lines, priced as sold', async () => {
    const cart = (await http().post('/cart').set('Authorization', auth()).expect(201)).body;
    await http()
      .post(`/cart/${cart.id}/items`)
      .set('Authorization', auth())
      .send({ productoId: product, cantidad: 2 })
      .expect(201);
    await http()
      .post(`/cart/${cart.id}/items`)
      .set('Authorization', auth())
      .send({ productoId: product, presentacionId: pack, cantidad: 1 })
      .expect(201);
    // Adding the pack again grows its own line.
    await http()
      .post(`/cart/${cart.id}/items`)
      .set('Authorization', auth())
      .send({ productoId: product, presentacionId: pack, cantidad: 1 })
      .expect(201);
    // 2 + 12 bottles are in the cart; 2 more packs (12) would pass the 20 in stock.
    await http()
      .post(`/cart/${cart.id}/items`)
      .set('Authorization', auth())
      .send({ productoId: product, presentacionId: pack, cantidad: 2 })
      .expect(400);
    // Half a pack is not a thing.
    await http()
      .post(`/cart/${cart.id}/items`)
      .set('Authorization', auth())
      .send({ productoId: product, presentacionId: pack, cantidad: 0.5 })
      .expect(400);

    const read = (await http().get(`/cart/${cart.id}`).set('Authorization', auth()).expect(200))
      .body;
    const lines = read.CartItem.map(
      (i: { presentacion: string | null; cantidadPresentacion: number; precio: string }) => [
        i.presentacion,
        i.cantidadPresentacion,
        i.precio,
      ],
    );
    expect(lines).toEqual([
      [null, 2, '10.00'],
      ['Pack x6', 2, '60.00'],
    ]);
  });

  it('the paid order freezes presentation, factor and base quantity', async () => {
    const { order, checkout } = await placePaidOrder(BASE, mp, prisma, {
      slug: shop.slug,
      companyId: shop.id,
      auth: auth(),
      items: [
        { productoId: product, presentacionId: pack, cantidad: 1 },
        { productoId: product, presentacionId: box, cantidad: 1 },
        { productoId: product, cantidad: 2 },
      ] as never,
    });
    // 60 (pack) + 99,96 (box: 8,33 × 12) + 20 (two bottles).
    expect(checkout.total).toBe('179.96');
    const byPresentation = Object.fromEntries(
      order.PedidoItem.map((i) => [
        i.presentacionId ?? 'base',
        [Number(i.cantidad), Number(i.factor), String(i.precioUnitario)],
      ]),
    );
    expect(byPresentation).toEqual({
      [pack]: [6, 6, '10'],
      [box]: [12, 12, '8.33'],
      base: [2, 1, '10'],
    });

    const tracked = (
      await http()
        .get(`/${shop.slug}/tienda/mis-pedidos/${order.id}`)
        .set('Authorization', auth())
        .expect(200)
    ).body;
    // The customer reads each line as sold: «… · Pack x6», 1.
    const pretty = tracked.items.map((i: { producto: string; cantidad: number }) => [
      i.producto.split(' · ')[1] ?? null,
      i.cantidad,
    ]);
    expect(pretty).toEqual(
      expect.arrayContaining([
        ['Pack x6', 1],
        ['Caja x12', 1],
        [null, 2],
      ]),
    );
  });

  it('refuses another business’s presentation and too much of the product', async () => {
    await http()
      .post(`/${shop.slug}/tienda/mis-pedidos`)
      .set('Authorization', auth())
      .send({ items: [{ productoId: product, presentacionId: otherPack, cantidad: 1 }] })
      .expect(400);
    // The order above is only RECIBIDO (nothing reserved yet), so 20 bottles remain:
    // 2 packs + 1 box = 24 > 20.
    await http()
      .post(`/${shop.slug}/tienda/mis-pedidos`)
      .set('Authorization', auth())
      .send({
        items: [
          { productoId: product, presentacionId: pack, cantidad: 2 },
          { productoId: product, presentacionId: box, cantidad: 1 },
        ],
      })
      .expect(400);
  });
});
