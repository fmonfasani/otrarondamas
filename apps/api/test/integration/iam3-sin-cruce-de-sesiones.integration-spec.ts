import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-IAM-003 PR 3 (D-IAM3-04, Owner 2026-12-28) — one app, one session. The work session no
 * longer opens nor joins a buyer session: the former «Login por rol» routes
 * (`/auth/comprador/vinculo*`) are gone, even for a person whose two accounts are already joined.
 * Joining is done from the buyer session (`/auth/comprador/unir*`, p49). Real API and PostgreSQL.
 */
describe('SSD-IAM-003 — la sesión de trabajo no abre la de comprador', () => {
  const PORT = '3402';
  const BASE = `http://127.0.0.1:${PORT}`;
  const ROUTES: Array<['get' | 'post', string]> = [
    ['get', '/auth/comprador/vinculo'],
    ['post', '/auth/comprador/vinculo/entrar'],
    ['post', '/auth/comprador/vinculo/clave'],
    ['post', '/auth/comprador/vinculo/crear'],
    ['post', '/auth/comprador/vinculo/mail'],
    ['post', '/auth/comprador/vinculo/confirmar'],
  ];
  let prisma: PrismaService;
  let server: ChildProcess;
  let company: { id: string };
  let usuarioId: string;
  let userId: string;
  let email: string;
  let auth: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const suffix = Date.now();
    email = `iam3-${suffix}@example.test`;
    company = await prisma.empresa.create({
      data: { nombre: `IAM3 ${suffix}`, slug: `iam3-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    usuarioId = (
      await prisma.usuario.create({
        data: { businessId: company.id, nombre: 'Dueña', email, activo: true, rol: 'OWNER' },
        select: { id: true },
      })
    ).id;
    userId = (
      await prisma.user.create({
        data: { email, nombre: 'Dueña', usuarioId },
        select: { id: true },
      })
    ).id;
    await prisma.membership.create({
      data: { userId, businessId: company.id, role: 'OWNER', status: 'ACTIVE' },
    });
    // The same person also buys, with the two accounts already joined.
    await prisma.comprador.create({
      data: { email, nombre: 'Dueña', emailVerificadoAt: new Date(), userId },
    });
    auth = `Bearer ${signStaffToken({ sub: usuarioId, email, nombre: 'Dueña', businessId: company.id, permisos: [] })}`;
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.compradorToken.deleteMany({ where: { Comprador: { email } } });
    await prisma.comprador.deleteMany({ where: { email } });
    await prisma.membership.deleteMany({ where: { businessId: company.id } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.usuario.deleteMany({ where: { id: usuarioId } });
    await deleteStoreCompanies(prisma, [company.id]);
    await prisma.$disconnect();
  });

  it.each(ROUTES)('%s %s no longer exists, even with the work session', async (method, path) => {
    const response = await request(BASE)[method](path).set('Authorization', auth).send({});
    expect(response.status).toBe(404);
    expect(response.body).not.toHaveProperty('accessToken');
  });

  it('the joined buyer account is left as it was', async () => {
    const buyer = await prisma.comprador.findUnique({ where: { email } });
    expect(buyer?.userId).toBe(userId);
  });
});
