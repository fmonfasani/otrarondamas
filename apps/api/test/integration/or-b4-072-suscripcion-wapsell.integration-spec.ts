import type { ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-072 — the Business pays its Wapsell plan with a monthly Mercado Pago debit into Wapsell's
 * account. The plan starts when the card is authorized, a rejected debit puts it in mora, a store
 * paused for not paying opens again with the next approved debit, and every notice is signed and
 * read back from Mercado Pago. Mercado Pago is a local fake: no real account or money.
 */
describe('OR-B4-072 — paying the Wapsell plan with Mercado Pago', () => {
  const PORT = '3541';
  const FAKE_MP_PORT = 3542;
  const BASE = `http://127.0.0.1:${PORT}`;
  const webhookSecret = randomUUID();
  const wapsellToken = `APP_USR-${randomUUID()}`;
  const created: Array<{ auth?: string; body: Record<string, unknown> }> = [];
  const cancelled: string[] = [];
  const preapprovals = new Map<string, Record<string, unknown>>();
  const debits = new Map<string, Record<string, unknown>>();
  let fakeMp: Server;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string; slug: string };
  let legacyOwner: { id: string };
  let owner: { id: string };

  const ownerAuth = () =>
    `Bearer ${signStaffToken({
      sub: legacyOwner.id,
      email: `or-b4-072-owner-${suffix}@example.test`,
      nombre: 'Owner',
      businessId: company.id,
      permisos: [],
    })}`;
  const notify = (type: string, id: string, secret = webhookSecret) => {
    const requestId = randomUUID();
    const ts = String(Date.now());
    const v1 = createHmac('sha256', secret)
      .update(`id:${id};request-id:${requestId};ts:${ts};`)
      .digest('hex');
    return request(BASE)
      .post(`/suscripcion/webhook?data.id=${id}&type=${type}`)
      .set('x-signature', `ts=${ts},v1=${v1}`)
      .set('x-request-id', requestId)
      .send({ type, data: { id } });
  };
  const subscription = () =>
    prisma.suscripcionWapsell.findFirstOrThrow({
      where: { businessId: company.id, estado: { not: 'CANCELADA' } },
    });
  const business = () =>
    prisma.empresa.findUniqueOrThrow({
      where: { id: company.id },
      select: { plan: true, pausadaPorPagoAt: true },
    });

  beforeAll(async () => {
    fakeMp = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        const reply = (status: number, payload: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(payload));
        };
        if (req.headers.authorization !== `Bearer ${wapsellToken}`) return reply(401, {});
        if (req.method === 'POST' && req.url === '/preapproval') {
          const sent = JSON.parse(body) as Record<string, unknown>;
          created.push({ auth: req.headers.authorization, body: sent });
          const id = `pre-${created.length}`;
          preapprovals.set(id, {
            id,
            status: 'pending',
            external_reference: sent.external_reference,
          });
          return reply(201, { id, init_point: `https://www.mercadopago.test/subs?id=${id}` });
        }
        const pre = /^\/preapproval\/([\w-]+)$/.exec(req.url ?? '');
        if (pre && req.method === 'PUT') {
          cancelled.push(pre[1]);
          return reply(200, { id: pre[1], status: 'cancelled' });
        }
        if (pre && req.method === 'GET') {
          const found = preapprovals.get(pre[1]);
          return found ? reply(200, found) : reply(404, {});
        }
        const debit = /^\/authorized_payments\/([\w-]+)$/.exec(req.url ?? '');
        if (debit && req.method === 'GET') {
          const found = debits.get(debit[1]);
          return found ? reply(200, found) : reply(404, {});
        }
        reply(404, {});
      });
    });
    await new Promise<void>((resolve) => fakeMp.listen(FAKE_MP_PORT, '127.0.0.1', resolve));

    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = await prisma.empresa.create({
      data: {
        nombre: `OR-B4-072 ${suffix}`,
        slug: `or-b4-072-${suffix}`,
        configuracion: {},
        plan: 'NEGOCIO',
      },
      select: { id: true, slug: true },
    });
    legacyOwner = await prisma.usuario.create({
      data: {
        businessId: company.id,
        nombre: 'OR-B4-072 Owner',
        email: `or-b4-072-owner-${suffix}@example.test`,
        activo: true,
        rol: 'OWNER',
      },
      select: { id: true },
    });
    owner = await prisma.user.create({
      data: {
        email: `or-b4-072-owner-user-${suffix}@example.test`,
        nombre: 'Owner',
        usuarioId: legacyOwner.id,
      },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: owner.id, businessId: company.id, role: 'OWNER', status: 'ACTIVE' },
    });

    server = spawnApi({
      PORT,
      MERCADOPAGO_API_URL: `http://127.0.0.1:${FAKE_MP_PORT}`,
      MERCADOPAGO_WAPSELL_ACCESS_TOKEN: wapsellToken,
      MERCADOPAGO_WAPSELL_WEBHOOK_SECRET: webhookSecret,
      WEB_APP_URL: 'https://app.wapsell.test',
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise<void>((resolve) => fakeMp.close(() => resolve()));
    const scope = { where: { businessId: company.id } };
    await prisma.pagoSuscripcion.deleteMany(scope);
    await prisma.suscripcionWapsell.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { id: owner.id } });
    await prisma.usuario.deleteMany({ where: { id: legacyOwner.id } });
    await deleteStoreCompanies(prisma, [company.id]);
    await prisma.$disconnect();
  });

  it('only the Owner sees and pays the plan', async () => {
    await request(BASE).get('/suscripcion').expect(401);
    await prisma.membership.updateMany({
      where: { businessId: company.id },
      data: { role: 'ADMIN' },
    });
    try {
      await request(BASE).get('/suscripcion').set('Authorization', ownerAuth()).expect(403);
      await request(BASE)
        .post('/suscripcion')
        .set('Authorization', ownerAuth())
        .send({ plan: 'CADENA', email: 'pagos@example.test' })
        .expect(403);
    } finally {
      await prisma.membership.updateMany({
        where: { businessId: company.id },
        data: { role: 'OWNER' },
      });
    }
    const res = await request(BASE)
      .get('/suscripcion')
      .set('Authorization', ownerAuth())
      .expect(200);
    expect(res.body).toMatchObject({ disponible: true, plan: 'NEGOCIO', suscripcion: null });
    expect(created).toHaveLength(0);
  });

  it('creates the monthly debit in Wapsell’s account and sends the Owner to enter the card', async () => {
    const res = await request(BASE)
      .post('/suscripcion')
      .set('Authorization', ownerAuth())
      .send({ plan: 'CADENA', email: ' Pagos@Example.test ' })
      .expect(200);
    expect(res.body.url).toBe('https://www.mercadopago.test/subs?id=pre-1');
    const sub = await subscription();
    expect(sub).toMatchObject({ estado: 'PENDIENTE', plan: 'CADENA', mpPreapprovalId: 'pre-1' });
    expect(created[0].body).toMatchObject({
      external_reference: `wapsell-plan:${company.id}:${sub.id}`,
      payer_email: 'pagos@example.test',
      back_url: expect.stringContaining('/panel/plan'),
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: Number(sub.montoMensual),
        currency_id: 'ARS',
      },
    });
    // Nothing changes until Mercado Pago says the card was authorized.
    expect((await business()).plan).toBe('NEGOCIO');
  });

  it('subscribing again replaces the pending one, and cancels it in Mercado Pago', async () => {
    await request(BASE)
      .post('/suscripcion')
      .set('Authorization', ownerAuth())
      .send({ plan: 'CADENA', email: 'pagos@example.test' })
      .expect(200);
    expect(cancelled).toEqual(['pre-1']);
    const all = await prisma.suscripcionWapsell.findMany({
      where: { businessId: company.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(all.map((s) => s.estado)).toEqual(['CANCELADA', 'PENDIENTE']);
    expect((await subscription()).mpPreapprovalId).toBe('pre-2');
  });

  it('refuses unsigned or wrongly signed notices', async () => {
    preapprovals.set('pre-2', { ...preapprovals.get('pre-2'), status: 'authorized' });
    await request(BASE)
      .post('/suscripcion/webhook?data.id=pre-2&type=subscription_preapproval')
      .send({ type: 'subscription_preapproval', data: { id: 'pre-2' } })
      .expect(401);
    await notify('subscription_preapproval', 'pre-2', randomUUID()).expect(401);
    expect((await subscription()).estado).toBe('PENDIENTE');
  });

  it('starts the plan when Mercado Pago authorizes the card', async () => {
    await notify('subscription_preapproval', 'pre-2').expect(200, { handled: true });
    expect((await subscription()).estado).toBe('ACTIVA');
    expect((await business()).plan).toBe('CADENA');
    // The old, cancelled preapproval changes nothing, even if Mercado Pago authorizes it later.
    preapprovals.set('pre-1', { ...preapprovals.get('pre-1'), status: 'authorized' });
    await notify('subscription_preapproval', 'pre-1').expect(200);
    const all = await prisma.suscripcionWapsell.findMany({
      where: { businessId: company.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(all.map((s) => [s.mpPreapprovalId, s.estado])).toEqual([
      ['pre-1', 'CANCELADA'],
      ['pre-2', 'ACTIVA'],
    ]);
  });

  it('a rejected debit puts the plan in mora; once the store is paused, an approved one opens it', async () => {
    debits.set('9001', {
      id: 9001,
      preapproval_id: 'pre-2',
      transaction_amount: 1,
      payment: { id: 1, status: 'rejected' },
    });
    await notify('subscription_authorized_payment', '9001').expect(200, { handled: true });
    const inArrears = await subscription();
    expect(inArrears.estado).toBe('EN_MORA');
    expect(inArrears.enMoraDesde).not.toBeNull();

    // Seven days later the hourly sweep pauses the store (its rule is covered by the unit suites).
    await prisma.empresa.update({
      where: { id: company.id },
      data: { pausadaPorPagoAt: new Date() },
    });
    const paused = await request(BASE).get(`/${company.slug}/tienda`).expect(200);
    expect(paused.body).toMatchObject({ pausada: true, suspendida: true });

    debits.set('9001', { ...debits.get('9001'), payment: { id: 1, status: 'approved' } });
    await notify('subscription_authorized_payment', '9001').expect(200, { handled: true });
    const paid = await subscription();
    expect(paid.estado).toBe('ACTIVA');
    expect(paid.enMoraDesde).toBeNull();
    expect(paid.pagadoHasta).not.toBeNull();
    expect((await business()).pausadaPorPagoAt).toBeNull();
    const open = await request(BASE).get(`/${company.slug}/tienda`).expect(200);
    expect(open.body).toMatchObject({ pausada: false, suspendida: false });
  });

  it('counts each debit once, however many times Mercado Pago repeats the notice', async () => {
    const before = await subscription();
    await notify('subscription_authorized_payment', '9001').expect(200, { handled: true });
    await notify('subscription_authorized_payment', '9001').expect(200, { handled: true });
    const after = await subscription();
    expect(after.pagadoHasta?.toISOString()).toBe(before.pagadoHasta?.toISOString());
    const payments = await prisma.pagoSuscripcion.findMany({ where: { businessId: company.id } });
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ aprobado: true, referenciaProveedor: '9001' });
  });

  it('the Owner ends the debit in Mercado Pago; the plan stays', async () => {
    await request(BASE).delete('/suscripcion').set('Authorization', ownerAuth()).expect(204);
    expect(cancelled).toEqual(['pre-1', 'pre-2']);
    const left = await prisma.suscripcionWapsell.findMany({
      where: { businessId: company.id, estado: { not: 'CANCELADA' } },
    });
    expect(left).toHaveLength(0);
    expect((await business()).plan).toBe('CADENA');
    const actions = await prisma.auditLog.findMany({
      where: { businessId: company.id, accion: { startsWith: 'SUSCRIPCION_' } },
      select: { accion: true },
    });
    expect(new Set(actions.map((a) => a.accion))).toEqual(
      new Set([
        'SUSCRIPCION_INICIADA',
        'SUSCRIPCION_ACTIVA',
        'SUSCRIPCION_EN_MORA',
        'SUSCRIPCION_CANCELADA',
      ]),
    );
  });
});
