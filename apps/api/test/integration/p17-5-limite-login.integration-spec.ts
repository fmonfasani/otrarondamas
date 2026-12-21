import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * D-IAM-01 A — the staff sign-in allows 8 attempts per account every 5 minutes, as the store
 * account. The 9th answers 429 with Retry-After, even with the right password; another account
 * is not affected. The count is per e-mail, never per IP (the panel signs in from one server).
 */
describe('P17-5 — límite de intentos del login del personal', () => {
  const PORT = '3518';
  const BASE = `http://127.0.0.1:${PORT}`;
  const password = `${randomUUID()}-Aa1`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let shopId: string;
  let usuarioId: string;
  let email: string;

  const login = (address: string, secret: string) =>
    request(BASE).post('/auth/login').send({ email: address, password: secret });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const suffix = Date.now();
    shopId = (
      await prisma.empresa.create({
        data: { nombre: `P17-5 ${suffix}`, slug: `p17-5-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    email = `p17-5-${suffix}@example.test`;
    usuarioId = (
      await prisma.usuario.create({
        data: {
          businessId: shopId,
          nombre: 'Vendedor P17-5',
          email,
          activo: true,
          rol: 'VENDEDOR',
          passwordHash: await bcrypt.hash(password, 4),
        },
        select: { id: true },
      })
    ).id;
    // RATE_LIMIT_FACTOR=1 even if the runner sets another one: this test is about the limit.
    server = spawnApi({ PORT, RATE_LIMIT_FACTOR: '1' });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.auditLog.deleteMany({ where: { businessId: shopId } });
    await prisma.usuario.deleteMany({ where: { id: usuarioId } });
    await deleteStoreCompanies(prisma, [shopId]);
    await prisma.$disconnect();
  });

  it('lets 8 attempts through, then asks to wait, even with the right password', async () => {
    for (let i = 0; i < 8; i += 1) {
      await login(email, 'no-es-la-clave').expect(401);
    }
    const blocked = await login(email.toUpperCase(), password).expect(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body.message).toMatch(/Esperá \d+ segundos?/);
  });

  it('does not touch another account', async () => {
    await login(`otra-${email}`, 'no-es-la-clave').expect(401);
  });
});
