import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * D-CASH-27 / BR-CASH-045 (Owner, 2026-12-17), end to end against the real API and database: the
 * count and the closing show what the shift collected by transfer and QR (approved payments made
 * while it was open), for information only. It never adds to the expected cash or the difference
 * (D-CASH-12), and leaves out cash, other methods, payments not approved, payments from before
 * the opening or after the closing, and other businesses.
 */
describe('D-CASH-27 — cobros por transferencia y QR al arquear y cerrar', () => {
  const PORT = '3433';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let opening: { id: string; fechaApertura: Date };

  const payment = (
    businessId: string,
    medio: string,
    monto: number,
    estado: 'APROBADO' | 'RECHAZADO' = 'APROBADO',
    createdAt?: Date,
  ) =>
    prisma.pago.create({
      data: { businessId, medio, monto, estado, ...(createdAt ? { createdAt } : {}) },
    });

  const expectedSummary = {
    medios: [
      { medio: 'QR', cantidad: 1, monto: '250.00' },
      { medio: 'transferencia', cantidad: 2, monto: '1500.00' },
    ],
    total: '1750.00',
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = await prisma.empresa.create({
      data: { nombre: `D-CASH-27 ${suffix}`, slug: `d-cash-27-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    other = await prisma.empresa.create({
      data: { nombre: `D-CASH-27 B ${suffix}`, slug: `d-cash-27-b-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-cash-27-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: company.id, nombre: 'owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: company.id, role: 'OWNER', status: 'ACTIVE' },
    });
    await seedUsuarioPermissions(prisma, [usuario.id], []);
    owner = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'owner', businessId: company.id, permisos: [] })}`,
    };
    const caja = await prisma.caja.create({
      data: { businessId: company.id, fondoFijo: 0, estado: 'ABIERTA' },
      select: { id: true },
    });
    // A transfer from before the opening belongs to an earlier shift.
    await payment(company.id, 'transferencia', 400, 'APROBADO', new Date(Date.now() - 3_600_000));
    opening = await prisma.aperturaCaja.create({
      data: {
        businessId: company.id,
        cajaId: caja.id,
        usuarioId: usuario.id,
        montoInicial: 5000,
        fechaApertura: new Date(Date.now() - 60_000),
      },
      select: { id: true, fechaApertura: true },
    });
    await payment(company.id, 'transferencia', 1000);
    await payment(company.id, 'transferencia', 500);
    await payment(company.id, 'QR', 250);
    await payment(company.id, 'QR', 99, 'RECHAZADO');
    await payment(company.id, 'efectivo', 300);
    await payment(company.id, 'MERCADOPAGO', 700);
    await payment(other.id, 'transferencia', 3000);

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [company.id, other.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.arqueoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.movimientoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.cierreCaja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.aperturaCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pago.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('NE-01: the open shift shows its approved transfer and QR payments', async () => {
    const res = await request(BASE)
      .get('/caja/estado')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.cobrosNoEfectivo).toEqual(expectedSummary);
  });

  it('NE-02: the count leaves them out of the expected cash and the difference', async () => {
    // The owner is the only person who can hold the register: count without relief (D-CASH-22).
    const res = await request(BASE)
      .post('/caja/arqueo')
      .set('Authorization', owner.auth)
      .send({ sinRelevo: true, efectivoContado: 5000 })
      .expect(201);
    expect(Number(res.body.arqueo.efectivoEsperado)).toBe(5000);
    expect(Number(res.body.arqueo.diferencia)).toBe(0);
    const status = await request(BASE)
      .get('/caja/estado')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(status.body.caja.estado).toBe('EN_ARQUEO');
    expect(status.body.cobrosNoEfectivo).toEqual(expectedSummary);
  });

  it('NE-03: the closed shift keeps its summary; later payments and no opening show nothing', async () => {
    await request(BASE).post('/caja/cierre').set('Authorization', owner.auth).expect(201);
    await payment(company.id, 'QR', 80, 'APROBADO', new Date(Date.now() + 60_000));
    const detail = await request(BASE)
      .get(`/caja/turnos/${opening.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(detail.body.cobrosNoEfectivo).toEqual(expectedSummary);
    const status = await request(BASE)
      .get('/caja/estado')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(status.body.aperturaVigente).toBeNull();
    expect(status.body.cobrosNoEfectivo).toBeNull();
  });
});
