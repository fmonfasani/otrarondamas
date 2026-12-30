import type { ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteMessagingOf, deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-075 — a Business that registers itself pays its Wapsell plan: it enters a credit or debit
 * card first (its store stays closed until then), the first 14 days are free, and a debit the
 * Owner ends keeps the plan to the last paid day. Mercado Pago is a local fake.
 */
describe('OR-B4-075 — a new Business enters its card first, with 14 free days', () => {
  const PORT = '3543';
  const FAKE_MP_PORT = 3544;
  const BASE = `http://127.0.0.1:${PORT}`;
  const DAY = 24 * 60 * 60 * 1000;
  const webhookSecret = randomUUID();
  const wapsellToken = `APP_USR-${randomUUID()}`;
  const created: Array<Record<string, unknown>> = [];
  const preapprovals = new Map<string, Record<string, unknown>>();
  let fakeMp: Server;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let business: { id: string; slug: string };
  let ownerId: string;
  const email = () => `or-b4-075-${suffix}@example.test`;

  const ownerAuth = () =>
    `Bearer ${signStaffToken({
      sub: ownerId,
      email: email(),
      nombre: 'Owner',
      businessId: business.id,
      permisos: [],
    })}`;
  const notify = (type: string, id: string) => {
    const requestId = randomUUID();
    const ts = String(Date.now());
    const v1 = createHmac('sha256', webhookSecret)
      .update(`id:${id};request-id:${requestId};ts:${ts};`)
      .digest('hex');
    return request(BASE)
      .post(`/suscripcion/webhook?data.id=${id}&type=${type}`)
      .set('x-signature', `ts=${ts},v1=${v1}`)
      .set('x-request-id', requestId)
      .send({ type, data: { id } });
  };
  const me = async () =>
    (await request(BASE).get('/auth/me').set('Authorization', ownerAuth()).expect(200)).body;
  const store = async () => (await request(BASE).get(`/${business.slug}/tienda`).expect(200)).body;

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
          created.push(sent);
          const id = `pre-${created.length}`;
          preapprovals.set(id, {
            id,
            status: 'pending',
            external_reference: sent.external_reference,
          });
          return reply(201, { id, init_point: `https://www.mercadopago.test/subs?id=${id}` });
        }
        const pre = /^\/preapproval\/([\w-]+)$/.exec(req.url ?? '');
        if (pre && req.method === 'PUT') return reply(200, { id: pre[1], status: 'cancelled' });
        if (pre && req.method === 'GET') {
          const found = preapprovals.get(pre[1]);
          return found ? reply(200, found) : reply(404, {});
        }
        reply(404, {});
      });
    });
    await new Promise<void>((resolve) => fakeMp.listen(FAKE_MP_PORT, '127.0.0.1', resolve));

    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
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
    if (business) {
      const companies = [business.id];
      const scope = { where: { businessId: { in: companies } } };
      const usuarios = (await prisma.usuario.findMany({ ...scope, select: { id: true } })).map(
        (u) => u.id,
      );
      await deleteMessagingOf(prisma, companies);
      await prisma.pagoSuscripcion.deleteMany(scope);
      await prisma.suscripcionWapsell.deleteMany(scope);
      await prisma.auditLog.deleteMany(scope);
      await prisma.passwordResetToken.deleteMany({ where: { usuarioId: { in: usuarios } } });
      await prisma.userEmpresa.deleteMany(scope);
      await prisma.caja.deleteMany(scope);
      await prisma.rolNegocioPermiso.deleteMany(scope);
      await prisma.rolNegocio.deleteMany(scope);
      await prisma.membership.deleteMany(scope);
      await prisma.user.deleteMany({ where: { usuarioId: { in: usuarios } } });
      await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
      await deleteStoreCompanies(prisma, companies);
    }
    await prisma.$disconnect();
  });

  it('a Business that registers itself pays its plan, and starts closed until the card', async () => {
    const res = await request(BASE)
      .post('/auth/registro')
      .send({ nombreNegocio: `Almacén OR-B4-075 ${suffix}`, nombre: 'Ana Pérez', email: email() })
      .expect(201);
    const owner = await prisma.usuario.findUniqueOrThrow({ where: { email: email() } });
    ownerId = owner.id;
    business = { id: owner.businessId, slug: res.body.tienda };
    const row = await prisma.empresa.findUniqueOrThrow({ where: { id: business.id } });
    expect(row.cobroPlanDesde).not.toBeNull();
    expect(row.pausadaPorPagoAt).not.toBeNull();

    expect((await me()).planImpago).toEqual({
      motivo: 'SIN_TARJETA',
      pausada: true,
      pausaEl: null,
      bloquea: true,
    });
    expect(await store()).toMatchObject({ pausada: true, suspendida: true });
    const status = await request(BASE)
      .get('/suscripcion')
      .set('Authorization', ownerAuth())
      .expect(200);
    expect(status.body).toMatchObject({ cobra: true, conPrueba: true, diasDePrueba: 14 });
  });

  it('the first debit is dated after the 14 free days, and the store opens with the card', async () => {
    const before = Date.now();
    await request(BASE)
      .post('/suscripcion')
      .set('Authorization', ownerAuth())
      .send({ plan: 'NEGOCIO', email: 'pagos@example.test' })
      .expect(200);
    const recurring = created[0].auto_recurring as { start_date: string };
    const days = (new Date(recurring.start_date).getTime() - before) / DAY;
    expect(days).toBeGreaterThan(13.99);
    expect(days).toBeLessThan(14.01);
    // Entering the card in Mercado Pago is not enough until Mercado Pago authorizes it.
    expect((await me()).planImpago?.motivo).toBe('SIN_TARJETA');

    preapprovals.set('pre-1', { ...preapprovals.get('pre-1'), status: 'authorized' });
    await notify('subscription_preapproval', 'pre-1').expect(200, { handled: true });
    expect((await me()).planImpago).toBeNull();
    expect(await store()).toMatchObject({ pausada: false, suspendida: false });
    const status = await request(BASE)
      .get('/suscripcion')
      .set('Authorization', ownerAuth())
      .expect(200);
    expect(status.body.suscripcion).toMatchObject({ estado: 'ACTIVA', enPrueba: true });
    const paidDays = (new Date(status.body.suscripcion.pagadoHasta).getTime() - before) / DAY;
    expect(paidDays).toBeGreaterThan(13.99);
    expect(status.body.conPrueba).toBe(false);
  });

  it('ending the debit keeps the plan to the last paid day, and no new free days', async () => {
    const sub = await prisma.suscripcionWapsell.findFirstOrThrow({
      where: { businessId: business.id, estado: 'ACTIVA' },
    });
    await request(BASE).delete('/suscripcion').set('Authorization', ownerAuth()).expect(204);
    expect((await me()).planImpago).toEqual({
      motivo: 'BAJA',
      pausada: false,
      pausaEl: sub.pagadoHasta?.toISOString(),
      bloquea: false,
    });
    expect(await store()).toMatchObject({ pausada: false });
    const status = await request(BASE)
      .get('/suscripcion')
      .set('Authorization', ownerAuth())
      .expect(200);
    expect(status.body.conPrueba).toBe(false);

    // Subscribing again: the first debit comes when what was paid ends.
    await request(BASE)
      .post('/suscripcion')
      .set('Authorization', ownerAuth())
      .send({ plan: 'NEGOCIO', email: 'pagos@example.test' })
      .expect(200);
    expect((created[1].auto_recurring as { start_date: string }).start_date).toBe(
      sub.pagadoHasta?.toISOString(),
    );
  });
});
