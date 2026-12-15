import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { deleteStoreCompanies, waitPort, deleteMessagingOf } from './helpers/store-catalog.fixture';

/**
 * T-12 fase 5c (D1 §4.4): the staff session names the business only as `businessId`.
 * The token and the login, /auth/me and business-switch responses no longer carry `empresaId`
 * (fase 5a carried both; the web moved to `businessId` in fase 5b). The switch route is
 * POST /auth/switch-business/:businessId; the old /auth/switch-empresa/:empresaId is gone.
 */
describe('T-12 fase 5c — la sesión lleva solo businessId', () => {
  const PORT = '3411';
  const BASE = `http://127.0.0.1:${PORT}`;
  const password = `${randomUUID()}-Aa1`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let shopId: string;
  let usuarioId: string;
  let email: string;

  const claims = (token: string) =>
    JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
  const me = (token: string) =>
    request(BASE).get('/auth/me').set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const suffix = Date.now();
    shopId = (
      await prisma.empresa.create({
        data: { nombre: `T12-5c ${suffix}`, slug: `t12-5c-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    email = `t12-5c-${suffix}@example.test`;
    usuarioId = (
      await prisma.usuario.create({
        data: {
          businessId: shopId,
          nombre: 'Vendedor T12-5c',
          email,
          activo: true,
          rol: 'VENDEDOR',
          passwordHash: await bcrypt.hash(password, 4),
        },
        select: { id: true },
      })
    ).id;
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Vendedor T12-5c', usuarioId },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shopId, role: 'VENDEDOR', status: 'ACTIVE' },
    });
    await prisma.userEmpresa.create({ data: { usuarioId, businessId: shopId, role: 'user' } });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await deleteMessagingOf(prisma, [shopId]);
    await prisma.auditLog.deleteMany({ where: { businessId: shopId } });
    await prisma.membership.deleteMany({ where: { businessId: shopId } });
    await prisma.user.deleteMany({ where: { usuarioId } });
    await prisma.userEmpresa.deleteMany({ where: { businessId: shopId } });
    await prisma.usuario.deleteMany({ where: { id: usuarioId } });
    await deleteStoreCompanies(prisma, [shopId]);
    await prisma.$disconnect();
  });

  it('the login, the token and /auth/me name the business only as businessId', async () => {
    const res = await request(BASE).post('/auth/login').send({ email, password }).expect(200);
    expect(res.body.businessId).toBe(shopId);
    expect(res.body).not.toHaveProperty('empresaId');
    expect(res.body.usuario.businessId).toBe(shopId);
    expect(res.body.usuario).not.toHaveProperty('empresaId');
    const token = claims(res.body.accessToken);
    expect(token.businessId).toBe(shopId);
    expect(token).not.toHaveProperty('empresaId');

    const profile = await me(res.body.accessToken).expect(200);
    expect(profile.body.businessId).toBe(shopId);
    expect(profile.body).not.toHaveProperty('empresaId');
  });

  it('switches the business at /auth/switch-business, and the old route is gone', async () => {
    const login = await request(BASE).post('/auth/login').send({ email, password }).expect(200);
    const auth = `Bearer ${login.body.accessToken}`;
    const res = await request(BASE)
      .post(`/auth/switch-business/${shopId}`)
      .set('Authorization', auth)
      .expect(200);
    expect(res.body.businessId).toBe(shopId);
    expect(res.body).not.toHaveProperty('empresaId');
    expect(claims(res.body.accessToken).businessId).toBe(shopId);
    await request(BASE)
      .post(`/auth/switch-empresa/${shopId}`)
      .set('Authorization', auth)
      .expect(404);
  });
});
