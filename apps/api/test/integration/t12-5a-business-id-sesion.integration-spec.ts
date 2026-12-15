import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { deleteStoreCompanies, waitPort, deleteMessagingOf } from './helpers/store-catalog.fixture';

/**
 * T-12 fase 5a (D1 §4.4): the staff session names the business as `businessId`.
 * The token and the login and /auth/me responses carry `businessId` and still carry
 * `empresaId` with the same value, because the web reads `empresaId` until it moves over.
 * A token issued before this phase, with `empresaId` only, keeps working until it expires.
 */
describe('T-12 fase 5a — la sesión lleva businessId', () => {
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
        data: { nombre: `T12-5a ${suffix}`, slug: `t12-5a-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    email = `t12-5a-${suffix}@example.test`;
    usuarioId = (
      await prisma.usuario.create({
        data: {
          businessId: shopId,
          nombre: 'Vendedor T12-5a',
          email,
          activo: true,
          rol: 'VENDEDOR',
          passwordHash: await bcrypt.hash(password, 4),
        },
        select: { id: true },
      })
    ).id;
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Vendedor T12-5a', usuarioId },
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

  it('the login names the business as businessId, and still as empresaId', async () => {
    const res = await request(BASE).post('/auth/login').send({ email, password }).expect(200);
    expect(res.body.businessId).toBe(shopId);
    expect(res.body.empresaId).toBe(shopId);
    expect(res.body.usuario.businessId).toBe(shopId);
    expect(res.body.usuario.empresaId).toBe(shopId);
    const token = claims(res.body.accessToken);
    expect(token.businessId).toBe(shopId);
    expect(token.empresaId).toBe(shopId);

    const profile = await me(res.body.accessToken).expect(200);
    expect(profile.body.businessId).toBe(shopId);
    expect(profile.body.empresaId).toBe(shopId);
  });

  it('a token issued before the phase, with empresaId only, still opens a session', async () => {
    const jwt = new JwtService({ secret: process.env.JWT_SECRET });
    const old = await jwt.signAsync(
      {
        sub: usuarioId,
        email,
        nombre: 'Vendedor T12-5a',
        empresaId: shopId,
        permisos: [],
        rol: 'VENDEDOR',
        estadoLegajo: 'APROBADO',
        type: 'usuario',
      },
      { expiresIn: '5m' },
    );
    expect(claims(old)).not.toHaveProperty('businessId');
    const profile = await me(old).expect(200);
    expect(profile.body.businessId).toBe(shopId);
    expect(profile.body.empresaId).toBe(shopId);
    const tenants = await request(BASE)
      .get('/tenants/my-empresas')
      .set('Authorization', `Bearer ${old}`)
      .expect(200);
    expect(tenants.body.current).toBe(shopId);
  });
});
