import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { CustomersService } from '../../src/customers/customers.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { LoyaltyService } from '../../src/loyalty/loyalty.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StoreService } from '../../src/store/store.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-CAT-COMBO-001 — combos: several products sold together at one price. Only who holds
 * PROMOTIONS_MANAGE arms them; costs only for who may see costs. The store lists them, and its
 * checkout completes them: each product of the combo becomes its own line (COMBO, with the combo)
 * with its share of the price to the cent, and what is left is charged loose. A paused combo no
 * longer applies, and another business's product cannot be part of one.
 */
describe('SSD-CAT-COMBO-001 — combos', () => {
  const PORT = '3549';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let store: StoreService;
  let suffix: number;
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  const ids: Record<string, string> = {};
  const people: Record<string, { usuarioId: string; auth: string }> = {};
  let comboId: string;
  let buyer: string;

  async function person(role: 'OWNER' | 'VENDEDOR', key: string) {
    const email = `combo-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: `Combo ${key}`, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `Combo ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role, status: 'ACTIVE' },
    });
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: shop.id, permisos: [] })}`,
    };
  }

  type Line = {
    productoId: string;
    cantidad: number;
    precioUnitario: string;
    origenPrecio: string | null;
    comboId?: string | null;
  };
  const linesOf = (checkout: { lineas: unknown }) => checkout.lineas as Line[];
  const sum = (lines: Line[]) =>
    lines.reduce((total, l) => total + Math.round(Number(l.precioUnitario) * 100) * l.cantidad, 0);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const scoped = new CompanyScopedPrismaService(prisma);
    store = new StoreService(
      scoped,
      new InventoryService(scoped),
      new LoyaltyService(scoped),
      new CustomersService(scoped),
    );
    suffix = Date.now();
    const company = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `Combo ${tag} ${suffix}`,
          slug: `combo-${tag}-${suffix}`,
          configuracion: {},
        },
        select: { id: true, slug: true },
      });
    shop = await company('shop');
    other = await company('other');
    await person('OWNER', 'owner');
    await person('VENDEDOR', 'seller');
    // Speed 2.500 and Vodka 5.100, 5 units each (the fixture's stock): 12.600 by themselves.
    for (const [key, price, cost] of [
      ['Speed', 2500, 1600],
      ['Vodka', 5100, 3300],
    ] as const) {
      ids[key] = (await createStoreProduct(prisma, shop.id, 'Combo', key.slice(0, 1), suffix)).id;
      await prisma.producto.update({
        where: { id: ids[key] },
        data: { precioMinorista: price, costo: cost },
      });
    }
    ids.Ajeno = (await createStoreProduct(prisma, other.id, 'Combo', 'Z', suffix)).id;
    buyer = (
      await prisma.cliente.create({
        data: {
          businessId: shop.id,
          nombre: 'Comprador',
          email: `combo-buyer-${suffix}@example.test`,
        },
        select: { id: true },
      })
    ).id;
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    const usuarioIds = (
      await prisma.usuario.findMany({
        where: { businessId: { in: companies } },
        select: { id: true },
      })
    ).map((u) => u.id);
    await deleteMessagingOf(prisma, companies);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.checkoutPedido.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.comboComponente.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.combo.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  const body = (over: object = {}) => ({
    nombre: '3 Speed + vodka',
    tipo: 'PRECIO',
    precio: 10900,
    publicado: true,
    componentes: [
      { productoId: ids.Speed, cantidad: 3 },
      { productoId: ids.Vodka, cantidad: 1 },
    ],
    ...over,
  });

  it('only the Owner arms it, and only who may see costs sees them', async () => {
    await request(BASE)
      .post('/combos')
      .set('Authorization', people.seller.auth)
      .send(body())
      .expect(403);
    const made = await request(BASE)
      .post('/combos')
      .set('Authorization', people.owner.auth)
      .send(body())
      .expect(201);
    comboId = made.body.id;
    expect(made.body).toMatchObject({
      precio: '10900.00',
      precioPorSeparado: '12600.00',
      ahorro: '1700.00',
      descuentoPorcentaje: 13.5,
      costo: '8100.00',
      ganancia: '2800.00',
      alcanzan: 1,
      vigencia: 'rige',
    });
    const seen = await request(BASE)
      .get('/combos')
      .set('Authorization', people.seller.auth)
      .expect(200);
    const row = (seen.body as Array<Record<string, unknown>>).find((c) => c.id === comboId);
    expect(row).toBeDefined();
    expect(row).not.toHaveProperty('costo');
    expect(row).not.toHaveProperty('ganancia');
    const audited = await prisma.auditLog.count({
      where: { businessId: shop.id, accion: 'COMBO_CREADO', entidadId: comboId },
    });
    expect(audited).toBe(1);
  });

  it('refuses another business product and a combo of one unit', async () => {
    await request(BASE)
      .post('/combos')
      .set('Authorization', people.owner.auth)
      .send(body({ componentes: [{ productoId: ids.Ajeno, cantidad: 2 }] }))
      .expect(404);
    await request(BASE)
      .post('/combos')
      .set('Authorization', people.owner.auth)
      .send(body({ componentes: [{ productoId: ids.Speed, cantidad: 1 }] }))
      .expect(400);
  });

  it('the store lists it with what it saves', async () => {
    const res = await request(BASE).get(`/${shop.slug}/tienda/combos`).expect(200);
    const combo = (res.body as Array<{ id: string; ahorro: string; alcanzan: number }>).find(
      (c) => c.id === comboId,
    );
    expect(combo).toMatchObject({ ahorro: '1700.00', alcanzan: 1 });
  });

  it('the checkout completes the combo, shares its price and charges the rest loose', async () => {
    const checkout = await store.openCheckout(
      buyer,
      [
        { productoId: ids.Speed, cantidad: 4 },
        { productoId: ids.Vodka, cantidad: 1 },
      ],
      shop.id,
      { channel: 'web' },
    );
    const lines = linesOf(checkout);
    const inCombo = lines.filter((l) => l.comboId === comboId);
    const loose = lines.filter((l) => !l.comboId);
    expect(inCombo.every((l) => l.origenPrecio === 'COMBO')).toBe(true);
    expect(sum(inCombo)).toBe(1_090_000);
    expect(
      inCombo.filter((l) => l.productoId === ids.Speed).reduce((n, l) => n + l.cantidad, 0),
    ).toBe(3);
    expect(loose).toEqual([
      expect.objectContaining({ productoId: ids.Speed, cantidad: 1, precioUnitario: '2500.00' }),
    ]);
    expect(Number(checkout.total)).toBe(13400);
  });

  it('an unpublished combo is neither shown nor charged in the store (BR-COMBO-018)', async () => {
    const off = await request(BASE)
      .post(`/combos/${comboId}/despublicar`)
      .set('Authorization', people.owner.auth)
      .expect(200);
    expect(off.body.publicado).toBe(false);
    const listed = await request(BASE).get(`/${shop.slug}/tienda/combos`).expect(200);
    expect((listed.body as Array<{ id: string }>).map((c) => c.id)).not.toContain(comboId);
    const checkout = await store.openCheckout(
      buyer,
      [
        { productoId: ids.Speed, cantidad: 3 },
        { productoId: ids.Vodka, cantidad: 1 },
      ],
      shop.id,
      { channel: 'web' },
    );
    expect(linesOf(checkout).some((l) => l.comboId)).toBe(false);
    await request(BASE)
      .post(`/combos/${comboId}/publicar`)
      .set('Authorization', people.seller.auth)
      .expect(403);
    await request(BASE)
      .post(`/combos/${comboId}/publicar`)
      .set('Authorization', people.owner.auth)
      .expect(200);
    const again = await request(BASE).get(`/${shop.slug}/tienda/combos`).expect(200);
    expect((again.body as Array<{ id: string }>).map((c) => c.id)).toContain(comboId);
    const audited = await prisma.auditLog.count({
      where: { entidadId: comboId, accion: { in: ['COMBO_PUBLICADO', 'COMBO_DESPUBLICADO'] } },
    });
    expect(audited).toBe(2);
  });

  it('a paused combo no longer applies', async () => {
    await request(BASE)
      .post(`/combos/${comboId}/pausar`)
      .set('Authorization', people.owner.auth)
      .expect(200);
    const checkout = await store.openCheckout(
      buyer,
      [
        { productoId: ids.Speed, cantidad: 3 },
        { productoId: ids.Vodka, cantidad: 1 },
      ],
      shop.id,
      { channel: 'web' },
    );
    expect(linesOf(checkout).some((l) => l.comboId)).toBe(false);
    expect(Number(checkout.total)).toBe(12600);
    const res = await request(BASE).get(`/${shop.slug}/tienda/combos`).expect(200);
    expect((res.body as Array<{ id: string }>).map((c) => c.id)).not.toContain(comboId);
  });
});
