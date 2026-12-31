import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * OR-B4-081 (Owner, 2026-12-31), end to end against the real API and database: who owes, a debt from
 * before Wapsell, and a collection that goes to the oldest debt first — as a payment of the sale or
 * as «DeudaCobro» — once per key, never over what is owed, and never across businesses.
 */
describe('OR-B4-081 — cuenta corriente', () => {
  const PORT = '3481';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let numero = 0;
  const companies: string[] = [];
  let owner: { usuarioId: string; businessId: string; auth: string };
  let seller: typeof owner;
  let stranger: typeof owner;
  let openingId: string;

  const person = async (businessId: string, rol: 'OWNER' | 'VENDEDOR', tag: string) => {
    const email = `cc-${tag}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: tag, email, activo: true, rol },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: tag, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: rol, status: 'ACTIVE' },
    });
    await seedUsuarioPermissions(prisma, [usuario.id], []);
    return {
      usuarioId: usuario.id,
      businessId,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: tag, businessId, permisos: [] })}`,
    };
  };
  const customer = (nombre: string, businessId = owner.businessId) =>
    prisma.cliente.create({ data: { businessId, nombre }, select: { id: true } });
  const sale = (clienteId: string, total: number, daysAgo = 0) =>
    prisma.venta.create({
      data: {
        businessId: owner.businessId,
        usuarioId: owner.usuarioId,
        clienteId,
        canal: 'presencial',
        total,
        numero: (numero += 1),
        estado: 'CONFIRMADA',
        createdAt: new Date(Date.now() - daysAgo * 86_400_000),
      },
      select: { id: true },
    });
  const post = (path: string, body: object, who = owner) =>
    request(BASE).post(path).set('Authorization', who.auth).send(body);
  const account = async (clienteId: string) =>
    (await request(BASE).get(`/clientes/${clienteId}/deuda`).set('Authorization', owner.auth)).body;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['a', 'b']) {
      const row = await prisma.empresa.create({
        data: { nombre: `CC ${tag} ${suffix}`, slug: `cc-${tag}-${suffix}`, configuracion: {} },
        select: { id: true },
      });
      companies.push(row.id);
    }
    owner = await person(companies[0], 'OWNER', 'owner');
    seller = await person(companies[0], 'VENDEDOR', 'seller');
    stranger = await person(companies[1], 'OWNER', 'stranger');
    const caja = await prisma.caja.create({
      data: { businessId: companies[0], fondoFijo: 0, estado: 'ABIERTA' },
      select: { id: true },
    });
    const opening = await prisma.aperturaCaja.create({
      data: {
        businessId: companies[0],
        cajaId: caja.id,
        usuarioId: owner.usuarioId,
        montoInicial: 0,
      },
      select: { id: true },
    });
    openingId = opening.id;
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const businessId = { in: companies };
    await prisma.auditLog.deleteMany({ where: { businessId } });
    await prisma.movimientoCaja.deleteMany({ where: { businessId } });
    await prisma.aperturaCaja.deleteMany({ where: { businessId } });
    await prisma.caja.deleteMany({ where: { businessId } });
    await prisma.cobroDeudaAnterior.deleteMany({ where: { businessId } });
    await prisma.deudaAnterior.deleteMany({ where: { businessId } });
    await prisma.pago.deleteMany({ where: { businessId } });
    await prisma.venta.deleteMany({ where: { businessId } });
    await prisma.cliente.deleteMany({ where: { businessId } });
    const people = { in: [owner, seller, stranger].map((p) => p.usuarioId) };
    await prisma.membership.deleteMany({ where: { businessId } });
    await prisma.user.deleteMany({ where: { usuarioId: people } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: people } });
    await prisma.usuario.deleteMany({ where: { id: people } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('CC-01: a prior debt is written once per key, by Owner or Admin, and never in the future', async () => {
    const { id } = await customer('Prior');
    const body = {
      monto: 1500.5,
      fecha: '2026-01-10',
      nota: 'fiambre',
      idempotencyKey: `k1-${suffix}`,
    };
    await post(`/cuenta-corriente/${id}/deudas`, body).expect(201);
    const res = await post(`/cuenta-corriente/${id}/deudas`, body).expect(201);
    expect(res.body).toMatchObject({
      deuda: '1500.50',
      anteriores: [{ fecha: '2026-01-10', nota: 'fiambre', saldo: '1500.50' }],
    });
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 1 }, seller).expect(403);
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 1, fecha: '2999-01-01' }).expect(400);
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 1, fecha: '2026-02-31' }).expect(400);
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 0 }).expect(400);
    // It made no sale and moved no cash.
    expect(await prisma.venta.count({ where: { clienteId: id } })).toBe(0);
  });

  it('CC-02: collects the oldest first, in cash, splitting between a prior debt and sales', async () => {
    const { id } = await customer('Mixed');
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 100, fecha: '2026-01-10' }).expect(201);
    const older = await sale(id, 200, 5);
    const newer = await sale(id, 300, 1);
    const key = `k2-${suffix}`;
    const body = { medio: 'efectivo', monto: 350, montoRecibido: 400, idempotencyKey: key };
    // Twice at the same time: the money enters once.
    const [one, two] = await Promise.all([
      post(`/cuenta-corriente/${id}/cobros`, body, seller),
      post(`/cuenta-corriente/${id}/cobros`, body, seller),
    ]);
    for (const res of [one, two]) {
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ cobrado: '350.00', vuelto: '50.00' });
    }
    const left = await account(id);
    expect(left).toMatchObject({
      deuda: '250.00',
      anteriores: [],
      ventas: [{ id: newer.id, saldo: '250.00' }],
    });
    const paid = await prisma.pago.findMany({ where: { ventaId: older.id } });
    expect(paid.map((p) => Number(p.monto))).toEqual([200]);
    const moves = await prisma.movimientoCaja.findMany({ where: { aperturaCajaId: openingId } });
    const byType = (tipo: string) =>
      moves.filter((m) => m.tipo === tipo).reduce((sum, m) => sum + Number(m.monto), 0);
    expect([byType('DeudaCobro'), byType('Venta')]).toEqual([100, 250]);
  });

  it('CC-03: never more than what is owed, nor cash with the register closed, and nothing half done', async () => {
    const { id } = await customer('Limits');
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 100 }).expect(201);
    await sale(id, 50);
    const over = await post(`/cuenta-corriente/${id}/cobros`, { medio: 'efectivo', monto: 150.01 });
    expect([over.status, over.body.message]).toEqual([400, 'PAGO_EXCEDE_SALDO']);
    await post(`/cuenta-corriente/${id}/cobros`, { medio: 'tarjeta_debito', monto: 10 }).expect(
      400,
    );
    await prisma.aperturaCaja.update({
      where: { id: openingId },
      data: { fechaCierre: new Date() },
    });
    const closed = await post(`/cuenta-corriente/${id}/cobros`, { medio: 'efectivo', monto: 150 });
    await prisma.aperturaCaja.update({ where: { id: openingId }, data: { fechaCierre: null } });
    expect([closed.status, closed.body.message]).toEqual([409, 'CAJA_CERRADA']);
    expect((await account(id)).deuda).toBe('150.00');
    const transfer = { medio: 'transferencia', monto: 150, referencia: 'OP-123' };
    const done = await post(`/cuenta-corriente/${id}/cobros`, transfer).expect(201);
    expect(done.body.cuenta.deuda).toBe('0.00');
  });

  it('CC-04: a sale priced for one method is only collected with that method', async () => {
    const { id } = await customer('Discount');
    const row = await sale(id, 80);
    await prisma.venta.update({ where: { id: row.id }, data: { medioPagoDescuento: 'efectivo' } });
    const transfer = { medio: 'transferencia', monto: 80, referencia: 'OP-9' };
    const res = await post(`/cuenta-corriente/${id}/cobros`, transfer);
    expect([res.status, res.body.message]).toEqual([409, 'MEDIO_PAGO_DEL_DESCUENTO']);
    await post(`/cuenta-corriente/${id}/cobros`, { medio: 'efectivo', monto: 80 }).expect(201);
  });

  it('CC-05: a prior debt written by mistake is voided, unless part of it was collected', async () => {
    const { id } = await customer('Void');
    const written = await post(`/cuenta-corriente/${id}/deudas`, { monto: 70 }).expect(201);
    const debtId = written.body.anteriores[0].id;
    const path = `/cuenta-corriente/${id}/deudas/${debtId}/anular`;
    await post(path, { motivo: 'mal cargada' }, seller).expect(403);
    const voided = await post(path, { motivo: 'mal cargada' }).expect(200);
    expect(voided.body.deuda).toBe('0.00');
    const again = await post(`/cuenta-corriente/${id}/deudas`, { monto: 70 }).expect(201);
    await post(`/cuenta-corriente/${id}/cobros`, { medio: 'efectivo', monto: 20 }).expect(201);
    const refused = await post(
      `/cuenta-corriente/${id}/deudas/${again.body.anteriores[0].id}/anular`,
      { motivo: 'mal cargada' },
    );
    expect([refused.status, refused.body.message]).toEqual([409, 'DEUDA_CON_COBROS']);
  });

  it('CC-06: the list has who owes, the longest first, and nobody of another business', async () => {
    const res = await request(BASE).get('/cuenta-corriente').set('Authorization', seller.auth);
    expect(res.status).toBe(200);
    const names = res.body.clientes.map((c: { nombre: string }) => c.nombre);
    expect(names).toEqual(['Prior', 'Mixed', 'Void']);
    const sum = res.body.clientes.reduce(
      (s: number, c: { deuda: string }) => s + Number(c.deuda),
      0,
    );
    expect(Number(res.body.total)).toBe(sum);
    const other = await request(BASE).get('/cuenta-corriente').set('Authorization', stranger.auth);
    expect(other.body).toEqual({ total: '0.00', reglas: false, clientes: [] });
    const mine = res.body.clientes[0].id;
    await post(
      `/cuenta-corriente/${mine}/cobros`,
      { medio: 'efectivo', monto: 1 },
      stranger,
    ).expect(404);
    await post(`/cuenta-corriente/${mine}/deudas`, { monto: 1 }, stranger).expect(404);
    await request(BASE).get('/cuenta-corriente').expect(401);
  });

  it('CC-07: the cards of Clientes answer (GET /clientes/resumen)', async () => {
    const res = await request(BASE).get('/clientes/resumen').set('Authorization', owner.auth);
    expect(res.status).toBe(200);
    expect(res.body.total).toBeGreaterThan(0);
  });
});
