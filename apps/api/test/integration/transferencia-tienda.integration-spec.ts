import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/** The first bytes of a PNG: enough for the receipt check, which reads them. */
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);

/**
 * D-PAY-22..27 / BR-PAY-035..039 (SPEC-PAY-001 §37.5) — a store order paid by bank transfer. The
 * customer opens a checkout to pay by transfer and sees the store's account; says «Ya transferí»,
 * with an optional operation number and receipt photo; the units are held for 30 minutes; the
 * team says «Me llegó» (the order is born paid and accepted) or «No me llegó» (no order). Each
 * store only sees and answers its own. No real money moves here.
 */
describe('Cobro por transferencia en la tienda', () => {
  const PORT = '3548';
  const BASE = `http://127.0.0.1:${PORT}`;
  const CBU = '2850590940090418135201';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let storage: string;
  let productId: string;
  const shops: Record<string, { id: string; slug: string }> = {};
  const customers: Record<string, { id: string; shop: string }> = {};
  const staff: Record<string, { usuarioId: string; userId: string; auth: string }> = {};
  const password = randomUUID();

  const customerAuth = (key: string) =>
    `Bearer ${signCustomerToken(customers[key].id, shops[customers[key].shop].id)}`;
  const order = (key: string, body: Record<string, unknown> = {}, cantidad = 2) =>
    request(BASE)
      .post(`/${shops[customers[key].shop].slug}/tienda/mis-pedidos`)
      .set('Authorization', customerAuth(key))
      .send({
        items: [{ productoId: productId, cantidad }],
        entrega: { tipo: 'RETIRO' },
        medio: 'transferencia',
        ...body,
      });
  const declare = (key: string, checkoutId: string) =>
    request(BASE)
      .post(`/${shops[customers[key].shop].slug}/tienda/mis-checkouts/${checkoutId}/transferencia`)
      .set('Authorization', customerAuth(key));
  const team = (who: string) => ({
    get: (url: string) => request(BASE).get(url).set('Authorization', staff[who].auth),
    post: (url: string, body: Record<string, unknown> = {}) =>
      request(BASE).post(url).set('Authorization', staff[who].auth).send(body),
  });

  async function person(shop: string, role: 'OWNER' | 'VENDEDOR' | 'GESTOR_DE_STOCK', key: string) {
    const businessId = shops[shop].id;
    const email = `transft-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: {
        businessId,
        nombre: key,
        email,
        activo: true,
        rol: role,
        passwordHash: await bcrypt.hash(password, 4),
        estadoLegajo: 'APROBADO',
      },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    staff[key] = {
      usuarioId: usuario.id,
      userId: user.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`,
    };
  }

  beforeAll(async () => {
    storage = mkdtempSync(path.join(tmpdir(), 'transf-tienda-'));
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const account = {
      activo: true,
      alias: 'tienda.prueba.mp',
      cbu: CBU,
      titular: 'Tienda Prueba SRL',
    };
    for (const [key, transferencia] of [
      ['main', account],
      ['other', account],
      ['off', { ...account, activo: false }],
    ] as const) {
      shops[key] = await prisma.empresa.create({
        data: {
          nombre: `TransfT ${key} ${suffix}`,
          slug: `transft-${key}-${suffix}`,
          configuracion: { transferencia },
        },
        select: { id: true, slug: true },
      });
    }
    productId = (await createStoreProduct(prisma, shops.main.id, 'TransfT', 'A', suffix)).id;
    for (const [key, shop] of [
      ['ana', 'main'],
      ['beto', 'main'],
      ['caro', 'main'],
      ['dani', 'main'],
      ['otra', 'off'],
    ] as const) {
      const cliente = await prisma.cliente.create({
        data: {
          businessId: shops[shop].id,
          nombre: key,
          email: `transft-${key}-${suffix}@example.test`,
        },
        select: { id: true },
      });
      customers[key] = { id: cliente.id, shop };
    }
    await person('main', 'OWNER', 'owner');
    await person('main', 'GESTOR_DE_STOCK', 'gestor');
    await person('other', 'OWNER', 'otherOwner');
    server = spawnApi({ PORT, MESSAGING_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const ids = Object.values(shops).map((s) => s.id);
    const scope = { where: { businessId: { in: ids } } };
    await deleteMessagingOf(prisma, ids);
    // The confirmed order, its payment and the trail name the Owner: they go before the people.
    await prisma.auditLog.deleteMany(scope);
    await prisma.reembolsoPedido.deleteMany(scope);
    await prisma.pago.deleteMany(scope);
    await prisma.checkoutPedido.deleteMany(scope);
    await prisma.pedidoItem.deleteMany({ where: { Pedido: { businessId: { in: ids } } } });
    await prisma.pedido.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.membership.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.user.deleteMany({
      where: { id: { in: Object.values(staff).map((s) => s.userId) } },
    });
    await prisma.usuario.deleteMany({ where: { businessId: { in: ids } } });
    await deleteStoreCompanies(prisma, ids);
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('a store that does not take transfers refuses them, and says so in its info', async () => {
    const refused = await order('otra').expect(409);
    expect(refused.body.message).toContain('no recibe transferencias');
    expect(await prisma.checkoutPedido.count({ where: { businessId: shops.off.id } })).toBe(0);
    const off = await request(BASE).get(`/${shops.off.slug}/tienda`).expect(200);
    expect(off.body.transferencia).toBe(false);
    const on = await request(BASE).get(`/${shops.main.slug}/tienda`).expect(200);
    expect(on.body.transferencia).toBe(true);
    // The account is never in the public info: only in a customer's own checkout.
    expect(JSON.stringify(on.body)).not.toContain(CBU);
  });

  it('the customer sees the account and the amount; nothing goes to Mercado Pago', async () => {
    const res = await order('ana').expect(201);
    expect(res.body).toMatchObject({
      estado: 'PENDIENTE',
      medioPago: 'transferencia',
      cuenta: { activo: true, alias: 'tienda.prueba.mp', cbu: CBU, titular: 'Tienda Prueba SRL' },
    });
    expect(res.body.pagar).toBeUndefined();
    await request(BASE)
      .post(`/${shops.main.slug}/tienda/mis-checkouts/${res.body.checkoutId}/pagar`)
      .set('Authorization', customerAuth('ana'))
      .expect(409);
    // Another customer of the same store does not see it.
    await request(BASE)
      .get(`/${shops.main.slug}/tienda/mis-checkouts/${res.body.checkoutId}`)
      .set('Authorization', customerAuth('beto'))
      .expect(404);
    expect(await prisma.pedido.count({ where: { businessId: shops.main.id } })).toBe(0);
  });

  it('«Ya transferí» holds the units 30 minutes; nobody waits on the same last ones', async () => {
    // 5 units in stock. Ana, Beto and Caro open a checkout of 2 each: nothing is held yet.
    const ana = (await order('ana').expect(201)).body.checkoutId as string;
    const beto = (await order('beto').expect(201)).body.checkoutId as string;
    const caro = (await order('caro').expect(201)).body.checkoutId as string;
    const anaSaid = await declare('ana', ana)
      .field('referencia', 'OP-123456')
      .attach('comprobante', PNG, { filename: 'comprobante.png', contentType: 'image/png' })
      .expect(200);
    expect(anaSaid.body.estado).toBe('ESPERA_TRANSFERENCIA');
    const left = new Date(anaSaid.body.confirmarAntes).getTime() - Date.now();
    expect(left).toBeGreaterThan(29 * 60_000);
    expect(left).toBeLessThanOrEqual(30 * 60_000);
    await declare('beto', beto).expect(200);
    // Saying it twice is refused.
    const twice = await declare('beto', beto).expect(409);
    expect(twice.body.message).toContain('Ya avisaste');
    // Ana and Beto hold 4 now: Caro, who has not transferred yet, is told not to.
    const none = await declare('caro', caro).expect(409);
    expect(none.body.message).toContain('No transfieras');
    // And a new checkout of 2 is not even opened: only 1 is free.
    const full = await order('caro').expect(400);
    expect(full.body.message).toContain('Stock insuficiente');
    // A receipt that is not a photo is refused, and nothing changes.
    const dani = (await order('dani', {}, 1).expect(201)).body.checkoutId as string;
    await declare('dani', dani)
      .attach('comprobante', Buffer.from('%PDF-1.4 hola'), {
        filename: 'x.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);
    expect((await prisma.checkoutPedido.findUnique({ where: { id: dani } }))?.estado).toBe(
      'PENDIENTE',
    );
    const status = await request(BASE)
      .get(`/${shops.main.slug}/tienda/mis-checkouts/${ana}`)
      .set('Authorization', customerAuth('ana'))
      .expect(200);
    expect(status.body).toMatchObject({
      estado: 'ESPERA_TRANSFERENCIA',
      referencia: 'OP-123456',
      conComprobante: true,
      cuenta: null,
    });
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shops.main.id, accion: 'TRANSFERENCIA_AVISADA', entidadId: ana },
    });
    expect(audit?.valoresPosteriores).toEqual({ conReferencia: true, conComprobante: true });
  });

  it('the team sees the waiting transfers; only who accepts orders answers them', async () => {
    const list = await team('gestor').get('/cobros/transferencias').expect(200);
    expect(list.body).toHaveLength(2);
    expect(list.body[0]).toMatchObject({
      cliente: 'ana',
      referencia: 'OP-123456',
      conComprobante: true,
      productos: [{ cantidad: 2 }],
    });
    const receipt = await team('gestor')
      .get(`/cobros/transferencias/${list.body[0].id}/comprobante`)
      .expect(200);
    expect(receipt.headers['content-type']).toContain('image/png');
    expect(receipt.headers['x-content-type-options']).toBe('nosniff');
    // The stock manager sees them but does not accept orders.
    await team('gestor').post(`/cobros/transferencias/${list.body[0].id}/confirmar`).expect(403);
    // A customer is not the team.
    await request(BASE)
      .get('/cobros/transferencias')
      .set('Authorization', customerAuth('ana'))
      .expect((res) => expect([401, 403]).toContain(res.status));
    // Another store sees none of them, and cannot answer them.
    const theirs = await team('otherOwner').get('/cobros/transferencias').expect(200);
    expect(theirs.body).toEqual([]);
    await team('otherOwner')
      .post(`/cobros/transferencias/${list.body[0].id}/confirmar`)
      .expect(409);
    await team('otherOwner').post(`/cobros/transferencias/${list.body[0].id}/rechazar`).expect(409);
    await team('otherOwner')
      .get(`/cobros/transferencias/${list.body[0].id}/comprobante`)
      .expect(404);
    expect(await prisma.pedido.count({ where: { businessId: shops.main.id } })).toBe(0);
  });

  it('«Me llegó» makes the order once: paid by transfer and already accepted', async () => {
    const [ana] = (await team('owner').get('/cobros/transferencias').expect(200)).body;
    const done = await team('owner')
      .post(`/cobros/transferencias/${ana.id}/confirmar`, { minutosPreparacion: 20 })
      .expect(200);
    expect(done.body).toMatchObject({ aceptado: true, numero: 1 });
    await team('owner').post(`/cobros/transferencias/${ana.id}/confirmar`).expect(409);
    const pedido = await prisma.pedido.findUniqueOrThrow({ where: { id: done.body.pedidoId } });
    expect(pedido).toMatchObject({ estado: 'CONFIRMADO', aceptarAntes: null });
    const pagos = await prisma.pago.findMany({ where: { pedidoId: pedido.id } });
    expect(pagos.map((p) => [p.medio, p.estado, Number(p.monto), p.referencia])).toEqual([
      ['transferencia', 'APROBADO', Number(pedido.total), 'OP-123456'],
    ]);
    const checkout = await prisma.checkoutPedido.findUnique({ where: { id: ana.id } });
    expect(checkout).toMatchObject({ estado: 'PAGADO', pedidoId: pedido.id });
    const status = await request(BASE)
      .get(`/${shops.main.slug}/tienda/mis-checkouts/${ana.id}`)
      .set('Authorization', customerAuth('ana'))
      .expect(200);
    expect(status.body).toMatchObject({ estado: 'PAGADO', pedidoId: pedido.id });
  });

  it('«No me llegó» closes it without an order and frees its units', async () => {
    const [beto] = (await team('owner').get('/cobros/transferencias').expect(200)).body;
    expect(beto.cliente).toBe('beto');
    await team('owner').post(`/cobros/transferencias/${beto.id}/rechazar`).expect(200);
    await team('owner').post(`/cobros/transferencias/${beto.id}/confirmar`).expect(409);
    expect((await prisma.checkoutPedido.findUnique({ where: { id: beto.id } }))?.estado).toBe(
      'TRANSFERENCIA_RECHAZADA',
    );
    expect(await prisma.pedido.count({ where: { businessId: shops.main.id } })).toBe(1);
    // Ana's 2 are now an accepted order, Beto's 2 are free: Dani can take 1.
    const dani = await prisma.checkoutPedido.findFirstOrThrow({
      where: { businessId: shops.main.id, clienteId: customers.dani.id },
    });
    await declare('dani', dani.id).expect(200);
  });

  it('after 30 minutes without an answer it lapses and cannot be confirmed', async () => {
    const dani = await prisma.checkoutPedido.findFirstOrThrow({
      where: { businessId: shops.main.id, clienteId: customers.dani.id },
    });
    await prisma.checkoutPedido.update({
      where: { id: dani.id },
      data: { confirmarAntes: new Date(Date.now() - 1000) },
    });
    expect((await team('owner').get('/cobros/transferencias').expect(200)).body).toEqual([]);
    await team('owner').post(`/cobros/transferencias/${dani.id}/confirmar`).expect(409);
    const status = await request(BASE)
      .get(`/${shops.main.slug}/tienda/mis-checkouts/${dani.id}`)
      .set('Authorization', customerAuth('dani'))
      .expect(200);
    expect(status.body.estado).toBe('VENCIDO');
  });

  it('cancelled after it was paid, the store gives the transfer back by hand (BR-PAY-040)', async () => {
    const pedido = await prisma.pedido.findFirstOrThrow({
      where: { businessId: shops.main.id, clienteId: customers.ana.id },
    });
    const pago = await prisma.pago.findFirstOrThrow({ where: { pedidoId: pedido.id } });
    await team('owner')
      .post(`/pedidos/${pedido.id}/cancel`, { motivo: 'Se rompió la heladera' })
      .expect(200);

    // One refund, by hand: Mercado Pago's sweep never takes it.
    const [refund] = await prisma.reembolsoPedido.findMany({ where: { pedidoId: pedido.id } });
    expect(refund).toMatchObject({ estado: 'PENDIENTE_MANUAL', pagoId: pago.id, intentos: 0 });
    expect(Number(refund.monto)).toBe(Number(pago.monto));

    // The customer is told the store gives it back, and how much.
    const notices = () =>
      prisma.message.findMany({
        where: {
          businessId: shops.main.id,
          clientMessageId: { startsWith: `pedido-${pedido.id}-` },
        },
      });
    const cancelled = (await notices()).find(
      (m) => m.clientMessageId === `pedido-${pedido.id}-CANCELADO`,
    );
    expect(cancelled?.content).toContain('Motivo: Se rompió la heladera');
    expect(cancelled?.content).toContain('Te vamos a devolver $');
    expect(cancelled?.content).toContain('por transferencia');
    const mine = await request(BASE)
      .get(`/${shops.main.slug}/tienda/mis-pedidos`)
      .set('Authorization', customerAuth('ana'))
      .expect(200);
    const listed = mine.body.find((o: { id: string }) => o.id === pedido.id) as {
      reembolsos: Array<{ estado: string; monto: string; medio: string }>;
    };
    expect(listed.reembolsos.map((r) => [r.estado, Number(r.monto), r.medio])).toEqual([
      ['PENDIENTE_MANUAL', Number(refund.monto), 'transferencia'],
    ]);

    // The tray lists it to give back by hand; it cannot be sent to Mercado Pago.
    const tray = (await team('owner').get('/cobros/reembolsos').expect(200)).body as Array<
      Record<string, unknown>
    >;
    expect(tray.find((r) => r.id === refund.id)).toMatchObject({
      origen: 'pedido',
      medio: 'transferencia',
      estado: 'PENDIENTE_MANUAL',
      accion: 'manual',
      origenId: pedido.id,
    });
    await team('owner').post(`/cobros/reembolsos/pedido/${refund.id}/reintentar`).expect(409);
    // Who only manages stock cannot say it was given back.
    await team('gestor')
      .post(`/cobros/reembolsos/pedido/${refund.id}/confirmar`, { referencia: 'DEV-1' })
      .expect(403);
    // Another store's Owner does not find it.
    await team('otherOwner')
      .post(`/cobros/reembolsos/pedido/${refund.id}/confirmar`, { referencia: 'DEV-1' })
      .expect(404);

    // The Owner transfers it back and confirms it once, with the operation number.
    await team('owner')
      .post(`/cobros/reembolsos/pedido/${refund.id}/confirmar`, { referencia: 'DEV-778899' })
      .expect(200);
    await team('owner')
      .post(`/cobros/reembolsos/pedido/${refund.id}/confirmar`, { referencia: 'DEV-778899' })
      .expect(409);
    expect(await prisma.reembolsoPedido.findUnique({ where: { id: refund.id } })).toMatchObject({
      estado: 'REALIZADO',
      referenciaMp: 'manual:DEV-778899',
    });
    expect((await prisma.pago.findUniqueOrThrow({ where: { id: pago.id } })).estado).toBe(
      'REEMBOLSADO_TOTAL',
    );
    const trail = await prisma.auditLog.findFirstOrThrow({
      where: { businessId: shops.main.id, accion: 'REEMBOLSO_CONFIRMADO', entidadId: refund.id },
    });
    expect(trail.usuarioId).toBe(staff.owner.usuarioId);
    const back = (await notices()).find(
      (m) => m.clientMessageId === `pedido-${pedido.id}-reembolso-${refund.id}`,
    );
    expect(back?.content).toContain('por transferencia (N.º de operación DEV-778899)');
    const done = (await team('owner').get('/cobros/reembolsos?vista=hechos').expect(200))
      .body as Array<Record<string, unknown>>;
    expect(done.find((r) => r.id === refund.id)).toMatchObject({
      estado: 'REALIZADO',
      accion: null,
    });
  });
});
