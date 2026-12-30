import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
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
 * Fase 5 (OR-B4-054) — couriers. The store gives a ready delivery to a courier (REPARTIDOR, a
 * Membership Role again); only that courier takes it out, shares where they are and delivers it
 * with the customer's code (no code, no delivery, not even from the panel; 5 wrong tries lock it).
 * A failed delivery keeps the fee with the courier: cancelled, only the products go back. The
 * store pays each courier what they earned. Everything kept in the database.
 */
describe('P25 — repartidores', () => {
  const PORT = '3429';
  const BASE = `http://127.0.0.1:${PORT}`;
  const mp = new FakeMercadoPago(3430);
  const DOOR = { lat: -32.946812, lng: -60.639347 };
  const north = (km: number) => ({ lat: DOOR.lat + km / 111.2, lng: DOOR.lng });
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string; slug: string };
  let productId: string;
  let concurrencyProductId: string;
  let retryProductId: string;
  let customerId: string;
  const staff: Record<string, { usuarioId: string; userId: string; token: string }> = {};

  const bearer = (key: string) => `Bearer ${staff[key].token}`;
  const customerAuth = () => `Bearer ${signCustomerToken(customerId, shop.id)}`;
  const delivery = async (selectedProductId = productId) =>
    (
      await placePaidOrder(BASE, mp, prisma, {
        slug: shop.slug,
        companyId: shop.id,
        auth: customerAuth(),
        items: [{ productoId: selectedProductId, cantidad: 1 }],
        entrega: {
          tipo: 'ENVIO',
          direccion: 'Av. Pellegrini 1234',
          indicaciones: 'Timbre 4B',
          ...north(2.1),
        },
      })
    ).order;
  const move = (orderId: string, estado: string, key = 'owner') =>
    request(BASE)
      .patch(`/pedidos/${orderId}/estado`)
      .set('Authorization', bearer(key))
      .send({ estado });
  const ready = async (selectedProductId = productId) => {
    const order = await delivery(selectedProductId);
    await request(BASE)
      .patch(`/pedidos/${order.id}/estado`)
      .set('Authorization', bearer('owner'))
      .send({ estado: 'CONFIRMADO', minutosPreparacion: 10 })
      .expect(200);
    await move(order.id, 'LISTO').expect(200);
    return order;
  };
  const assign = (orderId: string, courier: string) =>
    request(BASE)
      .put(`/pedidos/${orderId}/repartidor`)
      .set('Authorization', bearer('owner'))
      .send({ usuarioId: staff[courier].usuarioId });
  const as = (key: string, method: 'get' | 'post', path: string, body?: object) => {
    const call = request(BASE)[method](path).set('Authorization', bearer(key));
    return body ? call.send(body) : call;
  };
  const track = (orderId: string) =>
    request(BASE)
      .get(`/${shop.slug}/tienda/mis-pedidos/${orderId}`)
      .set('Authorization', customerAuth())
      .expect(200);

  const createStaff = async (key: string, role: 'OWNER' | 'REPARTIDOR') => {
    const email = `p25-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: `${key} Pérez`, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role, status: 'ACTIVE' },
    });
    const permisos = role === 'OWNER' ? ['pedidos.gestionar', 'ventas.ver'] : [];
    if (permisos.length) await seedUsuarioPermissions(prisma, [usuario.id], permisos);
    staff[key] = {
      usuarioId: usuario.id,
      userId: user.id,
      token: signStaffToken({ sub: usuario.id, email, nombre: key, businessId: shop.id, permisos }),
    };
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shop = await prisma.empresa.create({
      data: {
        nombre: `P25 ${suffix}`,
        slug: `p25-${suffix}`,
        configuracion: {
          ubicacion: {
            ...DOOR,
            zona: false,
            direccion: 'Córdoba 1000',
            confirmadaAt: new Date().toISOString(),
          },
          envios: { envio: true, retiro: true, radioKm: 5, base: 2500, porKm: 500 },
        },
      },
      select: { id: true, slug: true },
    });
    productId = (await createStoreProduct(prisma, shop.id, 'P25', 'A', suffix)).id;
    // Isolate the concurrent PIN test from stock reservations in the other scenarios.
    concurrencyProductId = (await createStoreProduct(prisma, shop.id, 'P25', 'B', suffix)).id;
    retryProductId = (await createStoreProduct(prisma, shop.id, 'P25', 'C', suffix)).id;
    customerId = (
      await prisma.cliente.create({
        data: {
          businessId: shop.id,
          nombre: 'Ana',
          telefono: '341 555-0101',
          email: `p25-ana-${suffix}@example.test`,
        },
        select: { id: true },
      })
    ).id;
    await createStaff('owner', 'OWNER');
    await createStaff('martin', 'REPARTIDOR');
    await createStaff('lucas', 'REPARTIDOR');
    await createStaff('sofia', 'REPARTIDOR');
    await mp.start();
    await mp.connect(prisma, shop.id);
    server = spawnApi({ PORT, ...mp.env(BASE) });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await mp.close();
    const people = Object.values(staff);
    await prisma.auditLog.deleteMany({ where: { businessId: shop.id } });
    await deleteMessagingOf(prisma, [shop.id]);
    await prisma.membership.deleteMany({ where: { businessId: shop.id } });
    await prisma.user.deleteMany({ where: { id: { in: people.map((p) => p.userId) } } });
    await prisma.usuarioPermiso.deleteMany({
      where: { usuarioId: { in: people.map((p) => p.usuarioId) } },
    });
    await prisma.posicionRepartidor.deleteMany({ where: { businessId: shop.id } });
    await prisma.reembolsoPedido.deleteMany({ where: { businessId: shop.id } });
    await prisma.pago.deleteMany({ where: { businessId: shop.id } });
    await prisma.checkoutPedido.deleteMany({ where: { businessId: shop.id } });
    await prisma.pedidoItem.deleteMany({ where: { businessId: shop.id } });
    await deleteOrderSales(prisma, [shop.id]);
    await prisma.pedido.deleteMany({ where: { businessId: shop.id } });
    await prisma.pagoRepartidor.deleteMany({ where: { businessId: shop.id } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: shop.id } });
    await prisma.usuario.deleteMany({ where: { id: { in: people.map((p) => p.usuarioId) } } });
    await deleteStoreCompanies(prisma, [shop.id]);
    await prisma.$disconnect();
  });

  it('the store gives a ready delivery to a courier; the customer sees who and their code', async () => {
    const couriers = await as('owner', 'get', '/pedidos/repartidores').expect(200);
    expect(couriers.body[0]).toMatchObject({ rol: 'REPARTIDOR', llevando: 0 });
    const order = await ready();
    // The panel cannot send a delivery out by itself: it needs a courier.
    await move(order.id, 'EN_CAMINO').expect(400);
    await move(order.id, 'ENTREGADO').expect(400);
    const assigned = await assign(order.id, 'martin').expect(200);
    expect(assigned.body).toMatchObject({
      estado: 'ASIGNADO',
      repartidorId: staff.martin.usuarioId,
    });
    const saved = await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.codigoEntrega).toMatch(/^\d{4}$/);
    const tracked = await track(order.id);
    expect(tracked.body).toMatchObject({
      repartidor: 'martin',
      codigoEntrega: saved.codigoEntrega,
      recorrido: [],
    });

    // Martín sees where it goes; the customer's phone only once he is on the way (D-FUL-06 A),
    // never the code.
    const mine = await as('martin', 'get', '/entregas/mias').expect(200);
    const job = mine.body.entregas.find((e: { id: string }) => e.id === order.id);
    expect(job).toMatchObject({
      estado: 'ASIGNADO',
      telefono: null,
      direccion: 'Av. Pellegrini 1234',
      intentosRestantes: 5,
    });
    // Quoted: four digits alone may appear inside other values (a timestamp in a name). The
    // delivery fee is left out: it is "4000", and the random code is "4000" once in 10 000 runs.
    const visible = JSON.stringify(mine.body, (key, value) =>
      key === 'costoEnvio' ? undefined : value,
    );
    expect(visible).not.toContain(`"${saved.codigoEntrega}"`);
    expect(job).not.toHaveProperty('codigoEntrega');
    // Lucas, another courier, never reaches it.
    expect((await as('lucas', 'get', '/entregas/mias').expect(200)).body.entregas).toHaveLength(0);
    await as('lucas', 'post', `/entregas/${order.id}/salgo`).expect(404);
    // A pickup has no courier; a customer has no courier screen.
    await request(BASE).get('/entregas/mias').set('Authorization', customerAuth()).expect(403);
  });

  it('rejects assigning a team member whose account is inactive', async () => {
    const order = await ready(concurrencyProductId);
    await prisma.usuario.update({
      where: { id: staff.martin.usuarioId },
      data: { activo: false },
    });

    await assign(order.id, 'martin').expect(400);

    const unchanged = await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } });
    expect(unchanged.estado).toBe('LISTO');
    expect(unchanged.repartidorId).toBeNull();
    expect(unchanged.codigoEntrega).toBeNull();

    // Restore the shared fixture for the following scenarios.
    await prisma.usuario.update({
      where: { id: staff.martin.usuarioId },
      data: { activo: true },
    });
  });

  it('the courier goes out, shares where they are, and delivers only with the right code', async () => {
    const order = await ready();
    await assign(order.id, 'martin').expect(200);
    await as('martin', 'post', `/entregas/${order.id}/entregar`, { codigo: '0000' }).expect(409);
    await as('martin', 'post', `/entregas/${order.id}/salgo`).expect(200, {
      id: order.id,
      estado: 'EN_CAMINO',
    });
    const onTheWay = (await as('martin', 'get', '/entregas/mias').expect(200)).body.entregas.find(
      (e: { id: string }) => e.id === order.id,
    );
    expect(onTheWay).toMatchObject({ estado: 'EN_CAMINO', telefono: '341 555-0101' });
    expect(
      (await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } })).salioAt,
    ).toBeTruthy();

    const first = await as('martin', 'post', `/entregas/${order.id}/posicion`, north(1.5)).expect(
      200,
    );
    expect(first.body).toEqual({ guardada: true });
    const soon = await as('martin', 'post', `/entregas/${order.id}/posicion`, north(1.4)).expect(
      200,
    );
    expect(soon.body).toEqual({ guardada: false });
    await as('martin', 'post', `/entregas/${order.id}/posicion`, { lat: 200, lng: 0 }).expect(400);
    await as('lucas', 'post', `/entregas/${order.id}/posicion`, north(1)).expect(404);
    const path = (await track(order.id)).body.recorrido as Array<{ lat: number; lng: number }>;
    expect(path).toHaveLength(1);
    const seenAt = Date.parse((await track(order.id)).body.ultimaPosicionAt);
    expect(Math.abs(Date.now() - seenAt)).toBeLessThan(60_000);
    expect(path[0].lat).toBeCloseTo(north(1.5).lat, 9);
    expect(path[0].lng).toBeCloseTo(north(1.5).lng, 9);

    const code = (await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } }))
      .codigoEntrega as string;
    const wrong = code === '1111' ? '2222' : '1111';
    const miss = await as('martin', 'post', `/entregas/${order.id}/entregar`, {
      codigo: wrong,
    }).expect(400);
    expect(miss.body.message).toContain('Te quedan 4 intentos');
    await as('martin', 'post', `/entregas/${order.id}/entregar`, { codigo: 'abcd' }).expect(400);
    await as('martin', 'post', `/entregas/${order.id}/entregar`, { codigo: code }).expect(200, {
      id: order.id,
      estado: 'ENTREGADO',
    });
    const done = await track(order.id);
    expect(done.body).toMatchObject({ estado: 'ENTREGADO', codigoEntrega: null });
    expect(done.body.entregadoAt).toBeTruthy();
  });

  it('caps wrong PIN attempts at five under concurrent requests', async () => {
    const order = await ready(concurrencyProductId);
    await assign(order.id, 'sofia').expect(200);
    await as('sofia', 'post', `/entregas/${order.id}/salgo`).expect(200);

    const code = (await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } }))
      .codigoEntrega as string;
    const wrong = code === '1111' ? '2222' : '1111';
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () =>
        as('sofia', 'post', `/entregas/${order.id}/entregar`, { codigo: wrong }),
      ),
    );

    expect(attempts.filter((response) => response.status === 400)).toHaveLength(5);
    expect(attempts.filter((response) => response.status === 423)).toHaveLength(3);
    const saved = await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.intentosCodigo).toBe(5);
    expect(saved.estado).toBe('EN_CAMINO');

    await as('sofia', 'post', `/entregas/${order.id}/entregar`, { codigo: code }).expect(423);
    // Return the goods so this scenario does not leak stock into the following cases.
    await as('sofia', 'post', `/entregas/${order.id}/no-entregado`, {
      motivo: 'Prueba de concurrencia de PIN',
    }).expect(200, { id: order.id, estado: 'ENTREGA_FALLIDA' });
  });

  it('five wrong codes lock the delivery: no code, no delivery', async () => {
    const order = await ready();
    await assign(order.id, 'martin').expect(200);
    await as('martin', 'post', `/entregas/${order.id}/salgo`).expect(200);
    const code = (await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } }))
      .codigoEntrega as string;
    const wrong = code === '1111' ? '2222' : '1111';
    for (let i = 0; i < 5; i += 1) {
      await as('martin', 'post', `/entregas/${order.id}/entregar`, { codigo: wrong }).expect(400); // NOSONAR: one try after another
    }
    await as('martin', 'post', `/entregas/${order.id}/entregar`, { codigo: code }).expect(423);
    await move(order.id, 'ENTREGADO').expect(400);
    // Martín marks it not delivered; the goods come back.
    await as('martin', 'post', `/entregas/${order.id}/no-entregado`, {
      motivo: 'No coincidía el código',
    }).expect(200, {
      id: order.id,
      estado: 'ENTREGA_FALLIDA',
    });
  });

  it('a failed delivery, cancelled, gives back only the products: the fee stays with the courier', async () => {
    const order = await ready();
    await assign(order.id, 'lucas').expect(200);
    await as('lucas', 'post', `/entregas/${order.id}/salgo`).expect(200);
    await as('lucas', 'post', `/entregas/${order.id}/no-entregado`, {
      motivo: 'No había nadie',
    }).expect(200);
    await request(BASE)
      .post(`/pedidos/${order.id}/cancel`)
      .set('Authorization', bearer('owner'))
      .send({ motivo: 'No había nadie para recibirlo' })
      .expect(200);
    const refund = await prisma.reembolsoPedido.findFirstOrThrow({ where: { pedidoId: order.id } });
    expect(Number(refund.monto)).toBe(Number(order.total));
    for (let i = 0; i < 30; i += 1) {
      const now = await prisma.reembolsoPedido.findUniqueOrThrow({ where: { id: refund.id } }); // NOSONAR: polling
      if (now.estado === 'REALIZADO') break;
      await new Promise((resolve) => setTimeout(resolve, 1000)); // NOSONAR: polling
    }
    expect(mp.refunds.at(-1)?.amount).toBe(Number(order.total));
    const pago = await prisma.pago.findUniqueOrThrow({ where: { id: refund.pagoId } });
    expect(pago.estado).toBe('REEMBOLSADO_PARCIAL');
  }, 60000);

  it('the store pays each courier what they earned, once', async () => {
    const owed = await as('owner', 'get', '/pedidos/repartidores/a-pagar').expect(200);
    const martin = owed.body.find(
      (r: { repartidorId: string }) => r.repartidorId === staff.martin.usuarioId,
    );
    const lucas = owed.body.find(
      (r: { repartidorId: string }) => r.repartidorId === staff.lucas.usuarioId,
    );
    // Martín delivered one (the locked one is not cancelled yet); Lucas went out on a failed one.
    expect(martin).toMatchObject({ envios: 1, monto: '4000.00' });
    expect(lucas).toMatchObject({ envios: 1, monto: '4000.00' });
    expect((await as('martin', 'get', '/entregas/mias').expect(200)).body.aCobrar).toEqual({
      envios: 1,
      monto: '4000.00',
    });
    // A courier never sees or pays others.
    await as('martin', 'get', '/pedidos/repartidores/a-pagar').expect(403);
    await as('martin', 'post', `/pedidos/repartidores/${staff.martin.usuarioId}/pagar`).expect(403);

    // D-FUL-04 A: with a shift open, the cash leaves the register.
    const caja = await prisma.caja.create({
      data: { businessId: shop.id, fondoFijo: 10000, estado: 'ABIERTA' },
    });
    const opening = await prisma.aperturaCaja.create({
      data: {
        businessId: shop.id,
        cajaId: caja.id,
        usuarioId: staff.owner.usuarioId,
        montoInicial: 10000,
      },
    });

    const paid = await as(
      'owner',
      'post',
      `/pedidos/repartidores/${staff.martin.usuarioId}/pagar`,
    ).expect(200);
    expect(paid.body).toMatchObject({ envios: 1, monto: '4000.00', deCaja: true });
    await as('owner', 'post', `/pedidos/repartidores/${staff.martin.usuarioId}/pagar`).expect(409);
    expect((await as('martin', 'get', '/entregas/mias').expect(200)).body.aCobrar).toEqual({
      envios: 0,
      monto: '0.00',
    });
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shop.id, accion: 'REPARTIDOR_PAGADO' },
    });
    expect(audit).toBeTruthy();
    // Paid once, so it left the register once.
    const movements = await prisma.movimientoCaja.findMany({ where: { businessId: shop.id } });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      tipo: 'PagoRepartidor',
      aperturaCajaId: opening.id,
      usuarioId: staff.owner.usuarioId,
      referenciaId: paid.body.id,
      descripcion: 'Pago a martin Pérez, 1 envío',
    });
    expect(Number(movements[0].monto)).toBe(4000);
    await prisma.movimientoCaja.deleteMany({ where: { businessId: shop.id } });
    await prisma.aperturaCaja.deleteMany({ where: { businessId: shop.id } });
    await prisma.caja.deleteMany({ where: { businessId: shop.id } });
  });

  // OR-B4-056 (amends OR-B2-013): the Sale is born at delivery, not before.
  it('a delivered order becomes a sale, born paid; a pickup too; a failed or cancelled one never', async () => {
    const order = await ready();
    await assign(order.id, 'lucas').expect(200);
    await as('lucas', 'post', `/entregas/${order.id}/salgo`).expect(200);
    expect(await prisma.venta.count({ where: { pedidoId: order.id } })).toBe(0);
    const code = (await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } }))
      .codigoEntrega as string;
    await as('lucas', 'post', `/entregas/${order.id}/entregar`, { codigo: code }).expect(200);

    const sale = await prisma.venta.findFirstOrThrow({
      where: { pedidoId: order.id },
      include: { VentaItem: true, Pago: true },
    });
    expect(sale).toMatchObject({
      businessId: shop.id,
      canal: 'online',
      clienteId: customerId,
      usuarioId: staff.lucas.usuarioId,
      estado: 'CONFIRMADA',
    });
    expect(Number(sale.total)).toBe(Number(order.total));
    expect(Number(sale.costoEnvio)).toBe(4000);
    expect(sale.VentaItem).toHaveLength(1);
    expect(sale.VentaItem[0]).toMatchObject({ productoId: productId });
    expect(Number(sale.VentaItem[0].cantidad)).toBe(1);
    // The order's Mercado Pago payment (products + fee) now belongs to the sale: it is born paid.
    expect(sale.Pago.map((p) => p.estado)).toEqual(['APROBADO']);
    const detail = await as('owner', 'get', `/ventas/${sale.id}`).expect(200);
    expect(detail.body).toMatchObject({
      estadoCobro: 'COBRADA',
      saldo: '0',
      Pedido: { id: order.id },
    });
    const created = await prisma.auditLog.findFirst({
      where: { ventaId: sale.id, accion: 'CREATE' },
    });
    expect(created).toBeTruthy();
    // The goods left once, when the courier went out; the sale moves no stock.
    const exits = await prisma.movimientoStock.count({
      where: { businessId: shop.id, referenciaId: sale.id },
    });
    expect(exits).toBe(0);

    // A pickup becomes a sale when it is handed over at the store.
    const { order: pickup } = await placePaidOrder(BASE, mp, prisma, {
      slug: shop.slug,
      companyId: shop.id,
      auth: customerAuth(),
      items: [{ productoId: productId, cantidad: 1 }],
    });
    await request(BASE)
      .patch(`/pedidos/${pickup.id}/estado`)
      .set('Authorization', bearer('owner'))
      .send({ estado: 'CONFIRMADO', minutosPreparacion: 10 })
      .expect(200);
    await move(pickup.id, 'LISTO').expect(200);
    expect(await prisma.venta.count({ where: { pedidoId: pickup.id } })).toBe(0);
    await move(pickup.id, 'ENTREGADO').expect(200);
    const pickedUp = await prisma.venta.findFirstOrThrow({ where: { pedidoId: pickup.id } });
    expect(pickedUp).toMatchObject({ usuarioId: staff.owner.usuarioId });
    expect(Number(pickedUp.costoEnvio)).toBe(0);

    // Only delivered orders are sales: the locked, the failed and the cancelled ones are not.
    const sales = await prisma.venta.findMany({
      where: { businessId: shop.id },
      select: { pedidoId: true },
    });
    const delivered = await prisma.pedido.findMany({
      where: { businessId: shop.id, estado: 'ENTREGADO' },
      select: { id: true },
    });
    expect(sales.map((s) => s.pedidoId).sort()).toEqual(delivered.map((d) => d.id).sort());
    expect(delivered.length).toBe(3);
  }, 60000);

  it('reassigns a failed delivery to another courier and completes the retry once', async () => {
    const order = await ready(retryProductId);
    await assign(order.id, 'martin').expect(200);
    const originalCode = (await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } }))
      .codigoEntrega as string;

    await as('martin', 'post', `/entregas/${order.id}/salgo`).expect(200);
    const oldPosition = north(1.8);
    await as('martin', 'post', `/entregas/${order.id}/posicion`, oldPosition).expect(200, {
      guardada: true,
    });
    await as('martin', 'post', `/entregas/${order.id}/no-entregado`, {
      motivo: 'Domicilio sin respuesta',
    }).expect(200, { id: order.id, estado: 'ENTREGA_FALLIDA' });

    await assign(order.id, 'lucas').expect(200);
    await as('martin', 'post', `/entregas/${order.id}/salgo`).expect(404);
    await as('lucas', 'post', `/entregas/${order.id}/salgo`).expect(200);
    const newPosition = north(0.8);
    await as('lucas', 'post', `/entregas/${order.id}/posicion`, newPosition).expect(200, {
      guardada: true,
    });
    const customerTracking = await track(order.id);
    expect(customerTracking.body.recorrido).toHaveLength(1);
    expect(customerTracking.body.recorrido[0].lat).toBeCloseTo(newPosition.lat, 9);
    expect(customerTracking.body.recorrido[0].lng).toBeCloseTo(newPosition.lng, 9);
    // Keep the first attempt for audit/retention, but never mix it into the active courier's map.
    expect(await prisma.posicionRepartidor.count({ where: { pedidoId: order.id } })).toBe(2);

    const current = await prisma.pedido.findUniqueOrThrow({ where: { id: order.id } });
    expect(current.codigoEntrega).toBe(originalCode);
    await as('lucas', 'post', `/entregas/${order.id}/entregar`, {
      codigo: originalCode,
    }).expect(200, { id: order.id, estado: 'ENTREGADO' });

    const stockMovements = await prisma.movimientoStock.findMany({
      where: { businessId: shop.id, referenciaId: order.id },
      select: { tipoMovimiento: true, cantidad: true },
    });
    expect(stockMovements.filter((movement) => movement.tipoMovimiento === 'Salida')).toHaveLength(
      2,
    );
    expect(stockMovements.filter((movement) => movement.tipoMovimiento === 'Entrada')).toHaveLength(
      1,
    );
    const netStockExit = stockMovements.reduce(
      (total, movement) =>
        total + (movement.tipoMovimiento === 'Salida' ? 1 : -1) * Number(movement.cantidad),
      0,
    );
    expect(netStockExit).toBe(1);

    expect(await prisma.venta.count({ where: { pedidoId: order.id } })).toBe(1);
    expect(
      await prisma.pedido.count({
        where: { id: order.id, estado: 'ENTREGADO', repartidorId: staff.lucas.usuarioId },
      }),
    ).toBe(1);
  }, 60000);
});
