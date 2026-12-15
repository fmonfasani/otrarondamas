import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { FakeMercadoPago, placePaidOrder } from './helpers/mercadopago.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
  deleteOrderSales,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * Fase 4 (OR-B4-054) — the customer follows their own order: its state, when each step happened
 * (kept on the order) and its delivery; their screen hears each change at once. Nobody else's
 * order, and no other customer hears about it.
 */
describe('P24 — seguimiento del pedido', () => {
  const PORT = '3427';
  const BASE = `http://127.0.0.1:${PORT}`;
  const mp = new FakeMercadoPago(3428);
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  let productId: string;
  const customers: Record<string, string> = {};
  let owner: { usuarioId: string; userId: string; auth: string };
  const sockets: Socket[] = [];

  const auth = (key: string, businessId = shop.id) =>
    `Bearer ${signCustomerToken(customers[key], businessId)}`;
  const track = (key: string, orderId: string, slug = shop.slug) =>
    request(BASE).get(`/${slug}/tienda/mis-pedidos/${orderId}`).set('Authorization', auth(key));
  const move = (orderId: string, body: Record<string, unknown>) =>
    request(BASE)
      .patch(`/pedidos/${orderId}/estado`)
      .set('Authorization', owner.auth)
      .send(body)
      .expect(200);
  const connect = (token: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(`${BASE}/messaging`, {
        auth: { token },
        transports: ['websocket'],
        reconnection: false,
        timeout: 5000,
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  const heard = (socket: Socket) => {
    const events: Array<{ orderId: string }> = [];
    socket.on('orders.changed', (payload) => events.push(payload));
    return events;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shop = await prisma.empresa.create({
      data: { nombre: `P24 ${suffix}`, slug: `p24-${suffix}`, configuracion: {} },
      select: { id: true, slug: true },
    });
    other = await prisma.empresa.create({
      data: { nombre: `P24 otro ${suffix}`, slug: `p24-otro-${suffix}`, configuracion: {} },
      select: { id: true, slug: true },
    });
    productId = (await createStoreProduct(prisma, shop.id, 'P24', 'A', suffix)).id;
    for (const key of ['ana', 'beto']) {
      customers[key] = (
        await prisma.cliente.create({
          // NOSONAR: two customers, one after the other
          data: { businessId: shop.id, nombre: key, email: `p24-${key}-${suffix}@example.test` },
          select: { id: true },
        })
      ).id;
    }
    customers.otra = (
      await prisma.cliente.create({
        data: { businessId: other.id, nombre: 'otra', email: `p24-otra-${suffix}@example.test` },
        select: { id: true },
      })
    ).id;
    const email = `p24-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: 'Owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role: 'OWNER', status: 'ACTIVE' },
    });
    await seedUsuarioPermissions(prisma, [usuario.id], ['pedidos.gestionar']);
    owner = {
      usuarioId: usuario.id,
      userId: user.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'Owner', businessId: shop.id, permisos: ['pedidos.gestionar'] })}`,
    };
    await mp.start();
    await mp.connect(prisma, shop.id);
    server = spawnApi({ PORT, ...mp.env(BASE) });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    sockets.forEach((socket) => socket.disconnect());
    if (server && !server.killed) server.kill();
    await mp.close();
    const ids = [shop.id, other.id];
    await prisma.reembolsoPedido.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: ids } } });
    await deleteMessagingOf(prisma, ids);
    await prisma.membership.deleteMany({ where: { businessId: shop.id } });
    await prisma.user.deleteMany({ where: { id: owner.userId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.pago.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.checkoutPedido.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.pedidoItem.deleteMany({ where: { businessId: { in: ids } } });
    await deleteOrderSales(prisma, ids);
    await prisma.pedido.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, ids);
    await prisma.$disconnect();
  });

  it('the customer follows their order step by step, each time kept', async () => {
    const ana = heard(await connect(signCustomerToken(customers.ana, shop.id)));
    const beto = heard(await connect(signCustomerToken(customers.beto, shop.id)));
    const { order } = await placePaidOrder(BASE, mp, prisma, {
      slug: shop.slug,
      companyId: shop.id,
      auth: auth('ana'),
      items: [{ productoId: productId, cantidad: 2 }],
    });

    const received = await track('ana', order.id).expect(200);
    expect(received.body).toMatchObject({
      id: order.id,
      estado: 'RECIBIDO',
      // No delivery chosen: the screen treats it as a pickup.
      tipoEntrega: null,
      aceptadoAt: null,
      items: [{ producto: expect.stringContaining('P24'), cantidad: 2 }],
    });
    expect(received.body.aceptarAntes).toBeTruthy();

    await move(order.id, { estado: 'CONFIRMADO', minutosPreparacion: 10 });
    await move(order.id, { estado: 'LISTO' });
    await move(order.id, { estado: 'ENTREGADO' });
    const delivered = await track('ana', order.id).expect(200);
    expect(delivered.body.estado).toBe('ENTREGADO');
    for (const step of ['aceptadoAt', 'listoAt', 'entregadoAt']) {
      expect(Date.parse(delivered.body[step])).toBeGreaterThan(Date.parse(received.body.creadoAt));
    }
    expect(delivered.body.salioAt).toBeNull();
    expect(Date.parse(delivered.body.listoEstimado)).toBeGreaterThan(Date.now() + 8 * 60_000);

    await new Promise((resolve) => setTimeout(resolve, 800));
    // Each change reached Ana's screen; never Beto's.
    expect(ana.filter((e) => e.orderId === order.id).length).toBeGreaterThanOrEqual(4);
    expect(beto).toHaveLength(0);
  });

  it('nobody else follows it: another customer gets 404, an account of another store 403', async () => {
    const { order } = await placePaidOrder(BASE, mp, prisma, {
      slug: shop.slug,
      companyId: shop.id,
      auth: auth('ana'),
      items: [{ productoId: productId, cantidad: 1 }],
    });
    await track('beto', order.id).expect(404);
    await request(BASE)
      .get(`/${shop.slug}/tienda/mis-pedidos/${order.id}`)
      .set('Authorization', auth('otra', other.id))
      .expect(403);
    await request(BASE).get(`/${shop.slug}/tienda/mis-pedidos/${order.id}`).expect(401);
    await track('ana', 'not-a-uuid').expect(400);
  });

  it('a step done twice keeps its first time (sent again after a failed delivery)', async () => {
    const { order } = await placePaidOrder(BASE, mp, prisma, {
      slug: shop.slug,
      companyId: shop.id,
      auth: auth('beto'),
      items: [{ productoId: productId, cantidad: 1 }],
    });
    await move(order.id, { estado: 'CONFIRMADO', minutosPreparacion: 20 });
    await move(order.id, { estado: 'EN_CAMINO' });
    const first = (await track('beto', order.id).expect(200)).body.salioAt;
    await move(order.id, { estado: 'ENTREGA_FALLIDA' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await move(order.id, { estado: 'EN_CAMINO' });
    expect((await track('beto', order.id).expect(200)).body.salioAt).toBe(first);
  });
});
