import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { CustomersService } from '../../src/customers/customers.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { LoyaltyService } from '../../src/loyalty/loyalty.service';
import { forCompanyWithRls } from '../../src/prisma/business-context';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { StoreService } from '../../src/store/store.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { FakeMercadoPago } from './helpers/mercadopago.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-ATR-001, stage B (and its ORD/SAL addendum §6): the creator's code is written in the
 * transaction of the sale or the checkout and goes with the paid checkout to its order. A bad code
 * never stops anything, and a code of another business does not exist here.
 */
describe('SSD-ATR-001 — captura del código del creador', () => {
  const PORT = '3561';
  const BASE = `http://127.0.0.1:${PORT}`;
  const DAY = 86_400_000;
  const mp = new FakeMercadoPago(3562);
  let prisma: PrismaService;
  let app: TenantPrismaService;
  let store: StoreService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  let product: string;
  let creator: string;
  let second: string;
  let customer: string;
  let staff: string;
  let codeId: string;
  const sellers: Record<string, string> = {};

  const capturesOf = (origenId: string) =>
    prisma.attributionCapture.findMany({ where: { origenId } });
  const sell = (over: object = {}) =>
    request(BASE)
      .post('/ventas')
      .set('Authorization', staff)
      .send({
        canal: 'presencial',
        items: [{ productoId: product, cantidad: 1 }],
        pagos: [{ medio: 'transferencia', monto: 10 }],
        ...over,
      });
  const order = (over: object = {}, buyer = customer) =>
    request(BASE)
      .post(`/${shop.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${signCustomerToken(buyer, shop.id)}`)
      .send({ items: [{ productoId: product, cantidad: 1 }], ...over });
  const newCustomer = async (tag: string) =>
    (
      await prisma.cliente.create({
        data: { businessId: shop.id, nombre: tag, email: `atr-${tag}-${suffix}@example.test` },
        select: { id: true },
      })
    ).id;
  const code = (businessId: string, creadorUserId: string, codigo: string, estado = 'ACTIVO') => ({
    businessId,
    creadorUserId,
    codigo,
    estado,
    aceptadoAt: estado === 'PROPUESTO' ? null : new Date(),
    creadoPorUsuarioId: sellers[businessId],
  });

  beforeAll(async () => {
    await mp.start();
    prisma = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([prisma.$connect(), app.$connect()]);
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
        data: { nombre: `ATR ${tag} ${suffix}`, slug: `atr-${tag}-${suffix}`, configuracion: {} },
        select: { id: true, slug: true },
      });
    shop = await company('shop');
    other = await company('other');
    for (const business of [shop, other]) {
      const email = `atr-owner-${business.slug}@example.test`;
      const usuario = await prisma.usuario.create({
        data: { businessId: business.id, nombre: 'owner', email, activo: true, rol: 'OWNER' },
        select: { id: true },
      });
      sellers[business.id] = usuario.id;
      const user = await prisma.user.create({
        data: { email: `user-${email}`, nombre: 'owner', usuarioId: usuario.id },
      });
      await prisma.membership.create({
        data: { userId: user.id, businessId: business.id, role: 'OWNER', status: 'ACTIVE' },
      });
      if (business === shop) {
        staff = `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'owner', businessId: shop.id, permisos: [] })}`;
      }
    }
    const person = async (tag: string) =>
      (
        await prisma.user.create({
          data: { email: `atr-${tag}-${suffix}@example.test`, nombre: tag },
        })
      ).id;
    creator = await person('juana');
    second = await person('pedro');
    product = (await createStoreProduct(prisma, shop.id, 'ATR', 'A', suffix)).id;
    await prisma.lote.updateMany({ where: { productoId: product }, data: { cantidad: 100 } });
    customer = await newCustomer('cliente');
    codeId = (await prisma.attributionCode.create({ data: code(shop.id, creator, 'JUANA10') })).id;
    await prisma.attributionCode.create({ data: code(shop.id, second, 'PEDRO10', 'PROPUESTO') });
    await prisma.attributionCode.create({ data: code(other.id, creator, 'AJENO10') });
    await mp.connect(prisma, shop.id);
    server = spawnApi({ PORT, ...mp.env(BASE) });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await mp.close();
    const companies = [shop.id, other.id];
    const scope = { where: { businessId: { in: companies } } };
    await deleteMessagingOf(prisma, companies);
    await prisma.attributionRecord.deleteMany(scope);
    await prisma.attributionCapture.deleteMany(scope);
    await prisma.attributionCode.deleteMany(scope);
    await prisma.auditLog.deleteMany(scope);
    await prisma.pago.deleteMany(scope);
    await prisma.ventaItem.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.legajo.deleteMany(scope);
    await prisma.user.deleteMany({
      where: {
        OR: [
          { usuarioId: { in: Object.values(sellers) } },
          { id: { in: [creator, second].filter(Boolean) } },
        ],
      },
    });
    await prisma.ventaContadorDiario.deleteMany(scope);
    await prisma.usuario.deleteMany({ where: { id: { in: Object.values(sellers) } } });
    await deleteStoreCompanies(prisma, companies);
    await Promise.all([prisma.$disconnect(), app.$disconnect()]);
  });

  it('a counter sale without a code answers as always', async () => {
    const res = await sell().expect(201);
    expect(res.body).not.toHaveProperty('atribucion');
    expect(await capturesOf(res.body.id)).toEqual([]);
  });

  it('a counter sale keeps the code it came with', async () => {
    const res = await sell({ codigoAtribucion: ' juana10 ' }).expect(201);
    expect(res.body.atribucion).toEqual({ codigo: 'JUANA10', estado: 'CAPTURADA' });
    expect(await capturesOf(res.body.id)).toEqual([
      expect.objectContaining({
        businessId: shop.id,
        origenTipo: 'VENTA',
        codeId,
        via: 'CODIGO_MOSTRADOR',
      }),
    ]);
  });

  it.each([
    ['unknown', 'NADIE99'],
    ['not accepted yet', 'PEDRO10'],
    ['of another business', 'AJENO10'],
    ['badly written', 'juana-10!'],
  ])('a code %s never stops the sale', async (_why, codigoAtribucion) => {
    const res = await sell({ codigoAtribucion }).expect(201);
    expect(res.body.atribucion.estado).toBe('NO_VALIDA');
    expect(await capturesOf(res.body.id)).toEqual([]);
  });

  it('retrying a sale captures once', async () => {
    const body = {
      codigoAtribucion: 'JUANA10',
      idempotencyKey: '5d0c2c0e-6a41-4b43-9f0a-6f6f0b7f1a01',
    };
    const first = await sell(body).expect(201);
    const again = await sell(body).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await capturesOf(first.body.id)).toHaveLength(1);
  });

  it('the code of a paid checkout goes to its order, once, even if paused meanwhile', async () => {
    const seen = new Date(Date.now() - DAY).toISOString();
    const opened = await order({
      codigoAtribucion: 'JUANA10',
      codigoVia: 'LINK',
      linkVistoAt: seen,
    }).expect(201);
    expect(opened.body.atribucion).toEqual({ codigo: 'JUANA10', estado: 'CAPTURADA' });
    const { checkoutId } = opened.body;
    const [before] = await capturesOf(checkoutId);
    expect(before).toMatchObject({ origenTipo: 'CHECKOUT', via: 'LINK' });

    await prisma.attributionCode.update({ where: { id: codeId }, data: { estado: 'PAUSADO' } });
    try {
      await mp.pay(BASE, shop.id, checkoutId, Number(opened.body.total));
      const { pedidoId } = await prisma.checkoutPedido.findUniqueOrThrow({
        where: { id: checkoutId },
      });
      expect(pedidoId).toBeTruthy();
      // The payment told twice creates neither a second order nor a second capture.
      await store.closeCheckout(shop.id, checkoutId);
      expect(await capturesOf(pedidoId as string)).toEqual([
        expect.objectContaining({
          origenTipo: 'PEDIDO',
          codeId,
          via: 'LINK',
          linkVistoAt: new Date(seen),
          capturadoAt: before.capturadoAt,
        }),
      ]);
      const refused = await sell({ codigoAtribucion: 'JUANA10' }).expect(201);
      expect(refused.body.atribucion.estado).toBe('NO_VALIDA');
    } finally {
      await prisma.attributionCode.update({ where: { id: codeId }, data: { estado: 'ACTIVO' } });
    }
  });

  it('a link older than 7 days counts as no code, and a bad one does not stop the checkout', async () => {
    const old = await order({
      codigoAtribucion: 'JUANA10',
      codigoVia: 'LINK',
      linkVistoAt: new Date(Date.now() - 8 * DAY).toISOString(),
    }).expect(201);
    expect(old.body).not.toHaveProperty('atribucion');
    expect(await capturesOf(old.body.checkoutId)).toEqual([]);
    const bad = await order({ codigoAtribucion: 'NADIE99' }).expect(201);
    expect(bad.body.atribucion.estado).toBe('NO_VALIDA');
  });

  it('a customer trying codes stops getting answers, but can still buy', async () => {
    const curious = await newCustomer('curioso');
    for (let i = 0; i < 10; i += 1) await order({ codigoAtribucion: `X${100 + i}` }, curious);
    const res = await order({ codigoAtribucion: 'JUANA10' }, curious).expect(201);
    expect(res.body.atribucion.estado).toBe('NO_VALIDA');
    expect(await capturesOf(res.body.checkoutId)).toEqual([]);
  });

  it('a database error while capturing takes the checkout down with it (D-ADS-02 A)', async () => {
    const before = await prisma.checkoutPedido.count({ where: { businessId: shop.id } });
    // LINK without its date reaches the database only by skipping the service: force a bad `via`.
    await expect(
      store.openCheckout(customer, [{ productoId: product, cantidad: 1 }], shop.id, {
        atribucion: { codigo: 'JUANA10', via: 'OTRA' as 'LINK' },
      }),
    ).rejects.toThrow();
    expect(await prisma.checkoutPedido.count({ where: { businessId: shop.id } })).toBe(before);
  });

  it('a business never sees or writes another’s codes and captures (RLS)', async () => {
    const asOther = forCompanyWithRls(app, other.id);
    expect((await asOther.attributionCode.findMany({})).map((c) => c.codigo)).toEqual(['AJENO10']);
    expect(await asOther.attributionCapture.findMany({})).toEqual([]);
    expect(await app.attributionCode.findMany({ where: { businessId: shop.id } })).toEqual([]);
    await expect(
      asOther.attributionCapture.create({
        data: {
          businessId: other.id,
          origenTipo: 'VENTA',
          origenId: 'x',
          codeId,
          via: 'CODIGO_MOSTRADOR',
        },
      }),
    ).rejects.toThrow();
  });

  it('the database keeps one live code per creator, and captures are never edited', async () => {
    await expect(
      prisma.attributionCode.create({ data: code(shop.id, creator, 'JUANA20', 'PROPUESTO') }),
    ).rejects.toThrow();
    await expect(
      prisma.attributionCode.update({
        where: { businessId_codigo: { businessId: shop.id, codigo: 'PEDRO10' } },
        data: { estado: 'ACTIVO' },
      }),
    ).rejects.toThrow();
    await expect(
      forCompanyWithRls(app, shop.id).attributionCapture.updateMany({
        data: { via: 'CODIGO_CHECKOUT' },
      }),
    ).rejects.toThrow();
  });
});
