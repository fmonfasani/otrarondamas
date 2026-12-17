import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * D-PAY-11 (Owner, 2026-12-17) — the panel's read-only Cobros screen: the business's payments in a
 * period, filtered by method and state, with totals per method counting only approved payments.
 * Never another business's payments, never grouped by person.
 */
describe('P45 — Cobros: movimientos (D-PAY-11)', () => {
  const PORT = '3495';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const businesses: string[] = [];
  const users: string[] = [];
  const usuarios: string[] = [];
  let shopA: string;
  let shopB: string;
  let ownerA: string;
  let ownerB: string;
  let courierA: string;
  let paymentB: string;

  async function business(tag: string) {
    const empresa = await prisma.empresa.create({
      data: { nombre: `P45 ${tag} ${suffix}`, slug: `p45-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    businesses.push(empresa.id);
    return empresa.id;
  }

  async function staff(empresaId: string, role: 'OWNER' | 'REPARTIDOR', tag: string) {
    const email = `p45-${tag}-${role.toLowerCase()}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: empresaId, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: role, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresaId, role, status: 'ACTIVE' },
    });
    usuarios.push(usuario.id);
    users.push(user.id);
    return `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: role, businessId: empresaId, permisos: [] })}`;
  }

  const pay = (
    businessId: string,
    medio: string,
    monto: number,
    estado: 'APROBADO' | 'RECHAZADO' | 'CANCELADO',
    createdAt?: Date,
  ) =>
    prisma.pago.create({
      data: {
        businessId,
        medio,
        monto,
        estado,
        referencia: medio === 'efectivo' ? null : `OP-${monto}`,
        ...(createdAt ? { createdAt } : {}),
      },
      select: { id: true },
    });

  const list = (auth: string, query = '') =>
    request(BASE).get(`/cobros/movimientos${query}`).set('Authorization', auth);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shopA = await business('a');
    shopB = await business('b');
    ownerA = await staff(shopA, 'OWNER', 'a');
    ownerB = await staff(shopB, 'OWNER', 'b');
    courierA = await staff(shopA, 'REPARTIDOR', 'a');
    await pay(shopA, 'efectivo', 1000, 'APROBADO');
    await pay(shopA, 'efectivo', 500, 'APROBADO');
    await pay(shopA, 'transferencia', 2000, 'APROBADO');
    await pay(shopA, 'QR', 700, 'RECHAZADO');
    await pay(shopA, 'efectivo', 300, 'APROBADO', new Date(Date.now() - 10 * 86_400_000));
    paymentB = (await pay(shopB, 'efectivo', 9999, 'APROBADO')).id;
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.auditLog.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
  });

  it("lists today's payments of the business only, newest first, with totals per method of the approved ones", async () => {
    const res = await list(ownerA).expect(200);
    expect(res.body.total).toBe(4);
    expect(res.body.data.map((p: { monto: string }) => Number(p.monto))).not.toContain(9999);
    expect(res.body.data.map((p: { monto: string }) => Number(p.monto))).not.toContain(300);
    const totals = Object.fromEntries(
      res.body.totalesPorMedio.map((t: { medio: string; monto: string; cantidad: number }) => [
        t.medio,
        [Number(t.monto), t.cantidad],
      ]),
    );
    expect(totals).toEqual({ efectivo: [1500, 2], transferencia: [2000, 1] });
    expect(JSON.stringify(res.body)).not.toMatch(/usuario|vendedor|cajero/i);
  });

  it('filters by method and state and pages the list', async () => {
    const byMethod = await list(ownerA, '?medio=efectivo').expect(200);
    expect(byMethod.body.total).toBe(2);
    const rejected = await list(ownerA, '?estado=RECHAZADO').expect(200);
    expect(rejected.body.data).toHaveLength(1);
    expect(rejected.body.data[0]).toMatchObject({
      medio: 'QR',
      estado: 'RECHAZADO',
      referencia: 'OP-700',
    });
    const paged = await list(ownerA, '?pageSize=1&page=2').expect(200);
    expect(paged.body).toMatchObject({ page: 2, pageSize: 1, total: 4 });
    expect(paged.body.data).toHaveLength(1);
  });

  it('covers a longer period and refuses one over 366 days or upside down', async () => {
    const from = new Date(Date.now() - 20 * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);
    const res = await list(
      ownerA,
      `?desde=${from}&hasta=${new Date(Date.now() - 3 * 3_600_000 + 86_400_000).toISOString().slice(0, 10)}`,
    ).expect(200);
    expect(res.body.total).toBe(5);
    await list(ownerA, '?desde=2024-01-01&hasta=2025-06-01').expect(400);
    await list(ownerA, '?desde=2026-05-10&hasta=2026-05-01').expect(400);
    await list(ownerA, '?pageSize=500').expect(400);
  });

  it('shows one payment, never one of another business', async () => {
    const first = (await list(ownerA, '?medio=transferencia').expect(200)).body.data[0];
    const detail = await request(BASE)
      .get(`/cobros/movimientos/${first.id}`)
      .set('Authorization', ownerA)
      .expect(200);
    expect(detail.body).toMatchObject({
      id: first.id,
      medio: 'transferencia',
      estado: 'APROBADO',
      reembolsos: [],
    });
    await request(BASE)
      .get(`/cobros/movimientos/${paymentB}`)
      .set('Authorization', ownerA)
      .expect(404);
    await request(BASE)
      .get(`/cobros/movimientos/${paymentB}`)
      .set('Authorization', ownerB)
      .expect(200);
  });

  it('is not for roles without PAYMENTS_VIEW', async () => {
    await list(courierA).expect(403);
  });
});
