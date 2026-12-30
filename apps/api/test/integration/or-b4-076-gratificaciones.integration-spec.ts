import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-076 — Wapsell gives a Business a share of its plan («gratificación»), renewable every 6
 * months. The card is debited the plan less that share; with all of it there is no debit. When one
 * ends unrenewed nothing pauses. The Owner moves up or down a plan, from its next debit.
 * Mercado Pago is a local fake.
 */
describe('OR-B4-076 — gratificaciones and plan changes', () => {
  const PORT = '3545';
  const FAKE_MP_PORT = 3546;
  const BASE = `http://127.0.0.1:${PORT}`;
  const DAY = 24 * 60 * 60 * 1000;
  const wapsellToken = `APP_USR-${randomUUID()}`;
  const created: Array<Record<string, unknown>> = [];
  const updates: Array<{ id: string; body: Record<string, unknown> }> = [];
  const preapprovals = new Map<string, Record<string, unknown>>();
  let fakeMp: Server;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let hq: { id: string };
  let shop: { id: string; slug: string };
  const auth: Record<'platform' | 'owner', string> = { platform: '', owner: '' };

  async function person(businessId: string, key: 'platform' | 'owner') {
    const email = `or-b4-076-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: 'OWNER', status: 'ACTIVE' },
    });
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`;
    return email;
  }

  const grant = (body: Record<string, unknown>, who = auth.platform) =>
    request(BASE)
      .post(`/platform-admin/businesses/${shop.id}/gratificacion`)
      .set('Authorization', who)
      .send(body);
  const me = async () =>
    (await request(BASE).get('/auth/me').set('Authorization', auth.owner).expect(200)).body;
  const plan = async () =>
    (await request(BASE).get('/suscripcion').set('Authorization', auth.owner).expect(200)).body;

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
        if (pre && req.method === 'PUT') {
          updates.push({ id: pre[1], body: JSON.parse(body) as Record<string, unknown> });
          return reply(200, { id: pre[1] });
        }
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
    const company = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `OR-B4-076 ${tag} ${suffix}`,
          slug: `or-b4-076-${tag}-${suffix}`,
          configuracion: {},
        },
        select: { id: true, slug: true },
      });
    hq = await company('hq');
    shop = await company('almacen');
    const platformEmail = await person(hq.id, 'platform');
    await person(shop.id, 'owner');
    server = spawnApi({
      PORT,
      PLATFORM_ADMIN_EMAILS: platformEmail,
      MERCADOPAGO_API_URL: `http://127.0.0.1:${FAKE_MP_PORT}`,
      MERCADOPAGO_WAPSELL_ACCESS_TOKEN: wapsellToken,
      MERCADOPAGO_WAPSELL_WEBHOOK_SECRET: randomUUID(),
      WEB_APP_URL: 'https://app.wapsell.test',
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise<void>((resolve) => fakeMp.close(() => resolve()));
    if (shop) {
      const companies = [hq.id, shop.id];
      const scope = { where: { businessId: { in: companies } } };
      const usuarios = (await prisma.usuario.findMany({ ...scope, select: { id: true } })).map(
        (u) => u.id,
      );
      await prisma.pagoSuscripcion.deleteMany(scope);
      await prisma.suscripcionWapsell.deleteMany(scope);
      await prisma.auditLog.deleteMany(scope);
      await prisma.membership.deleteMany(scope);
      await prisma.user.deleteMany({ where: { usuarioId: { in: usuarios } } });
      await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
      await deleteStoreCompanies(prisma, companies);
    }
    await prisma.$disconnect();
  });

  it('only Wapsell gives a gratificación; all of it means nothing to pay', async () => {
    await grant({ porcentaje: 100 }, auth.owner).expect(403);
    const res = await grant({ porcentaje: 100, motivo: 'Cliente de antes' }).expect(200);
    expect(res.body).toMatchObject({ porcentaje: 100, motivo: 'Cliente de antes' });
    expect((await me()).planImpago).toBeNull();
    expect(await plan()).toMatchObject({ gratificacion: { porcentaje: 100 }, montoAPagar: 0 });
    await request(BASE)
      .post('/suscripcion')
      .set('Authorization', auth.owner)
      .send({ plan: 'NEGOCIO', email: 'pagos@example.test' })
      .expect(409);
  });

  it('lowering it gives 7 days for the card, without closing the panel', async () => {
    const before = Date.now();
    await grant({ porcentaje: 50 }).expect(200);
    const notice = (await me()).planImpago;
    expect(notice).toMatchObject({ motivo: 'SIN_TARJETA', pausada: false, bloquea: false });
    const days = (new Date(notice.pausaEl).getTime() - before) / DAY;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
    const status = await plan();
    expect(status).toMatchObject({ gratificacion: { porcentaje: 50 }, montoAPagar: 19_500 });
    expect(
      status.planes.find((p: { id: string }) => p.id === 'CADENA').precioConGratificacion,
    ).toBe(44_500);
    await request(BASE)
      .post('/suscripcion')
      .set('Authorization', auth.owner)
      .send({ plan: 'NEGOCIO', email: 'pagos@example.test' })
      .expect(200);
    expect(created[0].auto_recurring).toMatchObject({ transaction_amount: 19_500 });
  });

  it('the Owner moves up a plan from its next debit, and the debit follows the price', async () => {
    const sub = await prisma.suscripcionWapsell.findFirstOrThrow({
      where: { businessId: shop.id },
    });
    const next = new Date(Date.now() + 10 * DAY);
    await prisma.suscripcionWapsell.update({
      where: { id: sub.id },
      data: { estado: 'ACTIVA', pagadoHasta: next },
    });
    const res = await request(BASE)
      .post('/suscripcion/plan')
      .set('Authorization', auth.owner)
      .send({ plan: 'CADENA' })
      .expect(200);
    expect(res.body).toEqual({ planSiguiente: 'CADENA', desde: next.toISOString() });
    expect(updates.at(-1)).toMatchObject({
      id: 'pre-1',
      body: { auto_recurring: { transaction_amount: 44_500 } },
    });
    expect(await plan()).toMatchObject({
      plan: 'NEGOCIO',
      planSiguiente: { plan: 'CADENA', desde: next.toISOString() },
    });
    await request(BASE)
      .post('/suscripcion/plan')
      .set('Authorization', auth.owner)
      .send({ plan: 'HOLDING' })
      .expect(400);
  });

  it('all of it again ends the debit; an ended one stays listed and pauses nothing', async () => {
    await grant({ porcentaje: 100 }).expect(200);
    expect(updates.at(-1)).toMatchObject({ id: 'pre-1', body: { status: 'cancelled' } });
    expect(
      await prisma.suscripcionWapsell.findFirstOrThrow({ where: { businessId: shop.id } }),
    ).toMatchObject({ estado: 'CANCELADA' });
    await prisma.gratificacionPlan.updateMany({
      where: { businessId: shop.id, finalizadaAt: null },
      data: { hasta: new Date(Date.now() - DAY) },
    });
    const list = await request(BASE)
      .get('/platform-admin/gratificaciones')
      .set('Authorization', auth.platform)
      .expect(200);
    expect(list.body.items).toContainEqual(
      expect.objectContaining({
        negocio: expect.objectContaining({ id: shop.id }),
        porcentaje: 100,
        estado: 'VENCIDA',
        montoAPagar: 0,
      }),
    );
    expect((await me()).planImpago).toBeNull();
    const detail = await request(BASE)
      .get(`/platform-admin/businesses/${shop.id}`)
      .set('Authorization', auth.platform)
      .expect(200);
    expect(detail.body.gratificacion).toMatchObject({ porcentaje: 100, estado: 'VENCIDA' });
    await request(BASE)
      .get('/platform-admin/gratificaciones')
      .set('Authorization', auth.owner)
      .expect(403);
  });
});
