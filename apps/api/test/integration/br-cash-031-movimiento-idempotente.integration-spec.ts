import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * BR-CASH-031 / DM-CASH-02 (Owner, 2026-12-17), end to end against the real API and database: a
 * manual movement sent again with the same key (double click, the phone retrying after a lost
 * answer) is recorded once and the retry gets the first movement back, even after the count.
 * The same key with other content is refused, and another business may use the same key.
 */
describe('BR-CASH-031 — un reintento no duplica el movimiento manual', () => {
  const PORT = '3434';
  const BASE = `http://127.0.0.1:${PORT}`;
  const KEY = 'reintento-ingreso-0001';
  const PERM = 'caja.gastos';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let first: { companyId: string; usuarioId: string; auth: string };
  let second: { companyId: string; usuarioId: string; auth: string };
  let firstId: string;

  /** A business with its owner and an open register with an opening of 5000. */
  const businessWithOpenRegister = async (tag: string) => {
    const company = await prisma.empresa.create({
      data: {
        nombre: `BR-CASH-031 ${tag} ${suffix}`,
        slug: `br-cash-031-${tag}-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });
    const email = `br-cash-031-${tag}-${suffix}@example.test`;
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
    await seedUsuarioPermissions(prisma, [usuario.id], [PERM]);
    const caja = await prisma.caja.create({
      data: { businessId: company.id, fondoFijo: 0, estado: 'ABIERTA' },
      select: { id: true },
    });
    await prisma.aperturaCaja.create({
      data: { businessId: company.id, cajaId: caja.id, usuarioId: usuario.id, montoInicial: 5000 },
    });
    const claims = { sub: usuario.id, email, nombre: 'owner', businessId: company.id };
    return {
      companyId: company.id,
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ ...claims, permisos: [PERM] })}`,
    };
  };

  const movement = (auth: string, body: Record<string, unknown>) =>
    request(BASE).post('/caja/movimientos').set('Authorization', auth).send(body);

  const countMovements = (companyId: string) =>
    prisma.movimientoCaja.count({ where: { businessId: companyId } });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    first = await businessWithOpenRegister('a');
    second = await businessWithOpenRegister('b');
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [first.companyId, second.companyId];
    const usuarios = [first.usuarioId, second.usuarioId];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.arqueoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.movimientoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.cierreCaja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.aperturaCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarios } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarios } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('IDEM-01: the same key twice records one movement and returns it both times', async () => {
    const body = { tipo: 'Ingreso', monto: 100, idempotencyKey: KEY };
    const created = await movement(first.auth, body).expect(201);
    const retried = await movement(first.auth, body).expect(201);
    firstId = created.body.id;
    expect(retried.body.id).toBe(firstId);
    expect(await countMovements(first.companyId)).toBe(1);
  });

  it('IDEM-02: two requests at once with the same key still record one movement', async () => {
    const body = { tipo: 'Egreso', monto: 40, descripcion: 'Cambio', idempotencyKey: `${KEY}-b` };
    const [a, b] = await Promise.all([
      movement(first.auth, body).expect(201),
      movement(first.auth, body).expect(201),
    ]);
    expect(a.body.id).toBe(b.body.id);
    expect(await countMovements(first.companyId)).toBe(2);
  });

  it('IDEM-03: the same key with another amount is refused and records nothing', async () => {
    const other = { tipo: 'Ingreso', monto: 150, idempotencyKey: KEY };
    const res = await movement(first.auth, other);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/ya se registró con otros datos/);
    expect(await countMovements(first.companyId)).toBe(2);
  });

  it('IDEM-04: without a key each request is its own movement, as before', async () => {
    await movement(first.auth, { tipo: 'Ingreso', monto: 10 }).expect(201);
    await movement(first.auth, { tipo: 'Ingreso', monto: 10 }).expect(201);
    expect(await countMovements(first.companyId)).toBe(4);
  });

  it('IDEM-05: another business may use the same key for its own movement', async () => {
    const body = { tipo: 'Ingreso', monto: 100, idempotencyKey: KEY };
    const res = await movement(second.auth, body).expect(201);
    expect(res.body.id).not.toBe(firstId);
    expect(await countMovements(second.companyId)).toBe(1);
    expect(await countMovements(first.companyId)).toBe(4);
  });

  it('IDEM-06: a retry after the count still returns the movement instead of failing', async () => {
    // 5000 + 100 - 40 + 10 + 10: the owner is the only person who can hold it (D-CASH-22).
    await request(BASE)
      .post('/caja/arqueo')
      .set('Authorization', first.auth)
      .send({ sinRelevo: true, efectivoContado: 5080 })
      .expect(201);
    const body = { tipo: 'Ingreso', monto: 100, idempotencyKey: KEY };
    const retried = await movement(first.auth, body).expect(201);
    expect(retried.body.id).toBe(firstId);
    // A new movement is still refused while the register is being counted.
    const fresh = { tipo: 'Ingreso', monto: 5, idempotencyKey: `${KEY}-c` };
    await movement(first.auth, fresh).expect(400);
    expect(await countMovements(first.companyId)).toBe(4);
  });
});
