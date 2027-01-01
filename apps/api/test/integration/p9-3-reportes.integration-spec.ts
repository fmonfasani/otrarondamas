import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
  deleteMessagingOf,
  deleteOrderSales,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * Reportes (OR-B4-036) against the real API and database: what the Business sold in a period
 * — counter sales not cancelled + store orders paid or delivered — minus returns, with the
 * ticket, channels, payment methods and products over that same set.
 */
describe('P9-3 — reportes', () => {
  const PORT = '3380';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string };
  let other: { id: string };
  /** Businesses a single case creates for itself, cleaned up with the rest. */
  const extraCompanies: string[] = [];
  const people: Record<string, { usuarioId: string; auth: string }> = {};
  let customer: { id: string };
  let product: { id: string; nombre: string };
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  async function person(role: 'OWNER' | 'ADMIN' | 'VENDEDOR', companyId: string, key: string) {
    const email = `p9-3-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role, status: 'ACTIVE' },
    });
    const legacy =
      role === 'OWNER'
        ? [
            'ventas.crear',
            'ventas.ver',
            'metrics.read',
            'orders.authorize_returns',
            'orders.process_returns',
            'payments.process_refunds',
          ]
        : ['ventas.crear', 'ventas.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: legacy })}`,
    };
  }

  async function sale(medio: 'efectivo' | 'transferencia', cantidad: number) {
    const created = await request(BASE)
      .post('/ventas')
      .set('Authorization', people.owner.auth)
      .send({
        canal: 'presencial',
        clienteId: customer.id,
        items: [{ productoId: product.id, cantidad }],
      })
      .expect(201);
    await request(BASE)
      .post(`/ventas/${created.body.id}/pagos`)
      .set('Authorization', people.owner.auth)
      .send({ medio, monto: Number(created.body.total) })
      .expect(201);
    return { id: created.body.id as string, itemId: created.body.VentaItem[0].id as string };
  }

  async function order(estado: 'ENTREGADO' | 'RECIBIDO' | 'CANCELADO', cantidad: number) {
    return prisma.pedido.create({
      data: {
        businessId: company.id,
        clienteId: customer.id,
        canalOrigen: 'messaging',
        estado,
        total: cantidad * 10,
        PedidoItem: { create: [{ productoId: product.id, cantidad, precioUnitario: 10 }] },
      },
    });
  }

  const summary = (auth: string, desde = today, hasta = today) =>
    request(BASE).get(`/reportes/resumen?desde=${desde}&hasta=${hasta}`).set('Authorization', auth);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const newCompany = (tag: string) =>
      prisma.empresa.create({
        data: { nombre: `P9-3 ${tag} ${suffix}`, slug: `p9-3-${tag}-${suffix}`, configuracion: {} },
        select: { id: true },
      });
    company = await newCompany('a');
    other = await newCompany('b');
    await person('OWNER', company.id, 'owner');
    await person('ADMIN', company.id, 'admin');
    await person('VENDEDOR', company.id, 'vendedor');
    await person('OWNER', other.id, 'otherOwner');
    customer = await prisma.cliente.create({
      data: {
        businessId: company.id,
        nombre: 'Cliente reportes',
        email: `p9-3-cliente-${suffix}@example.test`,
      },
      select: { id: true },
    });
    product = await createStoreProduct(prisma, company.id, 'P9-3', 'A', suffix);
    await prisma.lote.updateMany({ where: { productoId: product.id }, data: { cantidad: 100 } });
    const caja = await prisma.caja.create({
      data: { businessId: company.id, fondoFijo: 0, estado: 'ABIERTA' },
    });
    await prisma.aperturaCaja.create({
      data: {
        businessId: caja.businessId,
        cajaId: caja.id,
        usuarioId: people.owner.usuarioId,
        montoInicial: 0,
      },
    });

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));

    const cash = await sale('efectivo', 3); // 30
    await sale('transferencia', 2); // 20
    const cancelled = await sale('efectivo', 1); // not counted
    await prisma.venta.update({ where: { id: cancelled.id }, data: { estado: 'ANULADA' } });
    const yesterday = await sale('efectivo', 1); // previous period
    await prisma.venta.update({
      where: { id: yesterday.id },
      data: { createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    await order('ENTREGADO', 5); // 50, counted
    await order('RECIBIDO', 4); // unpaid, not delivered: not counted
    await order('CANCELADO', 2); // not counted

    // A $10 cash return of the first sale.
    const ret = await request(BASE)
      .post('/devoluciones')
      .set('Authorization', people.owner.auth)
      .send({
        ventaId: cash.id,
        items: [{ ventaItemId: cash.itemId, cantidad: 1, motivoCodigo: 'ROTO' }],
      })
      .expect(201);
    await request(BASE)
      .put(`/devoluciones/${ret.body.id}/authorize`)
      .set('Authorization', people.owner.auth)
      .send({ condition: 'accepted' })
      .expect(200);
    await request(BASE)
      .put(`/devoluciones/${ret.body.id}/receive`)
      .set('Authorization', people.owner.auth)
      .send({ items: [{ itemId: ret.body.items[0].id, destino: 'DESCARTE' }] })
      .expect(200);
    await request(BASE)
      .put(`/devoluciones/${ret.body.id}/process-refund`)
      .set('Authorization', people.owner.auth)
      .send({})
      .expect(200);
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [company.id, other.id, ...extraCompanies];
    const usuarioIds = Object.values(people).map((p) => p.usuarioId);
    // Messaging rows restrict deleting the members and customers they cite (D6).
    await deleteMessagingOf(prisma, companies);
    await prisma.message.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.conversationAssociation.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.conversationParticipant.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.conversation.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.reembolso.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.devolucionClienteItem.deleteMany({
      where: { DevolucionCliente: { businessId: { in: companies } } },
    });
    await prisma.devolucionCliente.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.pago.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.ventaItem.deleteMany({ where: { Venta: { businessId: { in: companies } } } });
    await deleteOrderSales(prisma, companies);
    await prisma.venta.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pedidoItem.deleteMany({ where: { Pedido: { businessId: { in: companies } } } });
    await prisma.pedido.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.aperturaCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    // Stock movements reference the user who made them, and that reference restricts deletes
    // (ADR-DAT-020, PR 4 module 2): movements go first.
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('adds counter sales and paid or delivered store orders, net of returns', async () => {
    const res = await summary(people.owner.auth).expect(200);
    expect(res.body).toMatchObject({
      desde: today,
      hasta: today,
      vendido: 100,
      devoluciones: 10,
      neto: 90,
      operaciones: 3,
      ticketPromedio: 33.33,
      anterior: { neto: 10, operaciones: 1, variacion: 800 },
    });
    expect(res.body.porDia).toEqual([{ dia: today, vendido: 100, devoluciones: 10, neto: 90 }]);
    // D-SAL-14: by hour and how the process went (2 live counter sales and 1 voided), no people.
    const hours = res.body.porHora as { hora: number; operaciones: number }[];
    expect(hours).toHaveLength(24);
    expect(hours.reduce((sum, h) => sum + h.operaciones, 0)).toBe(3);
    expect(res.body.proceso).toEqual({
      ventas: 3,
      anuladas: 1,
      descuentosManuales: 0,
      descuentosAutorizados: 0,
      conSaldo: 0,
      conSaldoViejo: 0,
    });
    expect(res.body.alertas).toEqual([]);
    expect(JSON.stringify(res.body)).not.toMatch(/usuario|vendedor|cajero/i);
  });

  it('a delivered order and the sale it becomes (OR-B4-056) count once, with one payment', async () => {
    const shop = await prisma.empresa.create({
      data: { nombre: `P9-3 c ${suffix}`, slug: `p9-3-c-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    extraCompanies.push(shop.id);
    await person('OWNER', shop.id, 'deliveredOwner');
    const item = await createStoreProduct(prisma, shop.id, 'P9-3', 'C', suffix);
    const buyer = await prisma.cliente.create({
      data: {
        businessId: shop.id,
        nombre: 'Clienta online',
        email: `p9-3-c-${suffix}@example.test`,
      },
      select: { id: true },
    });
    const delivered = await prisma.pedido.create({
      data: {
        businessId: shop.id,
        clienteId: buyer.id,
        canalOrigen: 'web',
        estado: 'ENTREGADO',
        total: 70,
        PedidoItem: { create: [{ productoId: item.id, cantidad: 7, precioUnitario: 10 }] },
      },
    });
    const payment = await prisma.pago.create({
      data: {
        businessId: shop.id,
        pedidoId: delivered.id,
        medio: 'MERCADOPAGO',
        monto: 70,
        estado: 'APROBADO',
      },
    });
    // As OrdersService does on delivery: the sale is born from the order and takes its payment.
    const born = await prisma.venta.create({
      data: {
        businessId: shop.id,
        usuarioId: people.deliveredOwner.usuarioId,
        clienteId: buyer.id,
        pedidoId: delivered.id,
        canal: 'online',
        total: 70,
        numero: 1,
        estado: 'CONFIRMADA',
      },
    });
    await prisma.ventaItem.create({
      data: {
        businessId: shop.id,
        ventaId: born.id,
        productoId: item.id,
        cantidad: 7,
        precioUnitario: 10,
      },
    });
    await prisma.pago.update({ where: { id: payment.id }, data: { ventaId: born.id } });

    const res = await summary(people.deliveredOwner.auth).expect(200);
    expect(res.body).toMatchObject({ vendido: 70, operaciones: 1, neto: 70 });
    expect(res.body.porMedio).toEqual([{ medio: 'MERCADOPAGO', monto: 70 }]);
    expect(res.body.productos).toEqual([
      { productoId: item.id, nombre: item.nombre, cantidad: 7, vendido: 70 },
    ]);
  });

  it('breaks it down by channel, payment method and product over the same set', async () => {
    const res = await summary(people.owner.auth).expect(200);
    expect(res.body.porCanal).toEqual([
      { canal: 'Mostrador', operaciones: 2, vendido: 50 },
      { canal: 'Mensajes', operaciones: 1, vendido: 50 },
    ]);
    expect(res.body.porMedio).toEqual([
      { medio: 'efectivo', monto: 30 },
      { medio: 'transferencia', monto: 20 },
    ]);
    expect(res.body.productos).toEqual([
      { productoId: product.id, nombre: product.nombre, cantidad: 10, vendido: 100 },
    ]);
  });

  const profit = (auth: string, desde = today, hasta = today) =>
    request(BASE)
      .get(`/reportes/rentabilidad?desde=${desde}&hasta=${hasta}`)
      .set('Authorization', auth);

  it('SSD-RNT-001: takes the cost of each exit from what the same sales brought in', async () => {
    const res = await profit(people.owner.auth).expect(200);
    // Each unit costs 1: 5 left with the sales, 5 of the order have no exit yet (estimated).
    // The returned unit was thrown away, so its $ 10 go and its cost does not come back.
    expect(res.body).toMatchObject({
      ventas: 100,
      devoluciones: 10,
      costo: 10,
      costoEstimado: 5,
      ganancia: 80,
      margen: 88.9,
      ventasSinCosto: 0,
      porcentajeSinCosto: 0,
      aPerdida: [],
    });
    expect(res.body.masGanancia).toEqual([
      expect.objectContaining({ productoId: product.id, cantidad: 10, ganancia: 90, margen: 90 }),
    ]);
    // 100 units less the 7 the counter sales took; the whole stock sold, so nothing sits still.
    expect(res.body.stock).toMatchObject({ capital: 93, cobertura: 9 });
    expect(res.body.stock.sinVentas.productos).toBe(0);
    expect(JSON.stringify(res.body)).not.toMatch(/usuario|vendedor|cajero/i);
  });

  it('SSD-RNT-001: is for the Owner alone (D-FIN-16 C), each one with their own Business', async () => {
    await summary(people.admin.auth).expect(200);
    await profit(people.admin.auth).expect(403);
    await profit(people.vendedor.auth).expect(403);
    await request(BASE).get(`/reportes/rentabilidad?desde=${today}&hasta=${today}`).expect(401);
    await profit(people.owner.auth, 'ayer', today).expect(400);
    const theirs = await profit(people.otherOwner.auth).expect(200);
    expect(theirs.body).toMatchObject({ ventas: 0, costo: 0, ganancia: 0, margen: null });
    expect(theirs.body.stock.capital).toBe(0);
  });

  it('is for Owner and Admin, takes valid periods, and keeps each Business to itself', async () => {
    await summary(people.vendedor.auth).expect(403);
    await summary(people.owner.auth, '2026-13-01', today).expect(400);
    await summary(people.owner.auth, today, '2020-01-01').expect(400);
    await summary(people.owner.auth, '2020-01-01', today).expect(400);
    const mine = await summary(people.otherOwner.auth).expect(200);
    expect(mine.body).toMatchObject({
      vendido: 0,
      devoluciones: 0,
      neto: 0,
      operaciones: 0,
      ticketPromedio: 0,
    });
  });
});
