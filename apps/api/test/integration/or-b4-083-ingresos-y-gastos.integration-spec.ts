import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * OR-B4-083 (Owner, 2027-01-01), end to end against the real API and database: one screen with the
 * money that came in and went out, whichever module wrote it, without counting anything twice.
 */
describe('OR-B4-083 — ingresos y gastos', () => {
  const PORT = '3483';
  const BASE = `http://127.0.0.1:${PORT}`;
  const PATH = '/reportes/ingresos-y-gastos';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const companies: string[] = [];
  let owner: { usuarioId: string; businessId: string; auth: string };
  let admin: typeof owner;
  let seller: typeof owner;
  let stranger: typeof owner;

  const person = async (businessId: string, rol: 'OWNER' | 'ADMIN' | 'VENDEDOR', tag: string) => {
    const email = `ig-${tag}-${suffix}@example.test`;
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
    await seedUsuarioPermissions(prisma, [usuario.id], ['ventas.crear', 'ventas.ver']);
    return {
      usuarioId: usuario.id,
      businessId,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: tag, businessId, permisos: ['ventas.crear', 'ventas.ver'] })}`,
    };
  };
  const get = (query: string, who = owner) =>
    request(BASE).get(`${PATH}?${query}`).set('Authorization', who.auth);
  const post = (path: string, body: object, who = owner) =>
    request(BASE).post(`${PATH}${path}`).set('Authorization', who.auth).send(body);
  const november = 'desde=2026-11-01&hasta=2026-11-30';
  const noon = (day: number) => new Date(`2026-11-${String(day).padStart(2, '0')}T15:00:00Z`);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['a', 'b']) {
      const row = await prisma.empresa.create({
        data: { nombre: `IG ${tag} ${suffix}`, slug: `ig-${tag}-${suffix}`, configuracion: {} },
        select: { id: true },
      });
      companies.push(row.id);
    }
    owner = await person(companies[0], 'OWNER', 'owner');
    admin = await person(companies[0], 'ADMIN', 'admin');
    seller = await person(companies[0], 'VENDEDOR', 'seller');
    stranger = await person(companies[1], 'OWNER', 'stranger');

    const by = { businessId: companies[0], usuarioId: owner.usuarioId };
    const supplier = await prisma.proveedor.create({
      data: { businessId: companies[0], nombre: `IG Proveedor ${suffix}` },
    });
    const purchase = await prisma.compra.create({
      data: {
        ...by,
        proveedorId: supplier.id,
        estado: 'RECIBIDA',
        total: 900,
        totalPagado: 400,
        saldo: 500,
      },
    });
    await prisma.pagoProveedor.create({
      data: {
        ...by,
        compraId: purchase.id,
        proveedorId: supplier.id,
        monto: 400,
        medioPago: 'Efectivo',
        fecha: noon(10),
      },
    });
    const sale = (monto: number, day: number, medio = 'transferencia') =>
      prisma.pago.create({
        data: { ...by, monto, medio, estado: 'APROBADO', createdAt: noon(day) },
      });
    await sale(1000, 10);
    // On a day kept on paper, the paper has it all.
    await sale(77, 12);
    await prisma.ingresoAnotado.createMany({
      data: [
        { ...by, fecha: new Date('2026-11-12'), rubro: 'Cigarrillos', monto: 200 },
        { ...by, fecha: new Date('2026-11-12'), rubro: 'Varios', monto: 800 },
      ],
    });
    const customer = await prisma.cliente.create({
      data: { businessId: companies[0], nombre: 'Ana Ejemplo' },
    });
    const debt = await prisma.deudaAnterior.create({
      data: { ...by, clienteId: customer.id, monto: 500, fecha: new Date('2026-10-01') },
    });
    const collected = { ...by, deudaAnteriorId: debt.id, medio: 'efectivo', createdAt: noon(11) };
    await prisma.cobroDeudaAnterior.createMany({
      data: [
        { ...collected, monto: 150, idempotencyKey: `cc:clave-${suffix}:0` },
        { ...collected, monto: 50 },
        // Copied from the notebook: the sheets already have it.
        { ...collected, monto: 99, idempotencyKey: 'cc:cuaderno-1-1:0' },
      ],
    });
    const register = await prisma.caja.create({
      data: { businessId: companies[0], fondoFijo: 0 },
      select: { id: true },
    });
    const movement = (tipo: string, monto: number, extra: object = {}) =>
      prisma.movimientoCaja.create({
        data: {
          ...by,
          cajaId: register.id,
          tipo,
          monto,
          descripcion: tipo,
          createdAt: noon(13),
          ...extra,
        },
      });
    await movement('Gasto', 30);
    await movement('Retiro', 60);
    // A supplier paid in cash is already in its payment; a reversed expense cancels out.
    await movement('PagoProveedor', 400);
    const wrong = await movement('Egreso', 45);
    await movement('Ingreso', 45, { revierteMovimientoId: wrong.id });

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const businessId = { in: companies };
    await prisma.auditLog.deleteMany({ where: { businessId } });
    await prisma.gasto.deleteMany({ where: { businessId } });
    await prisma.ingresoAnotado.deleteMany({ where: { businessId } });
    await prisma.cobroDeudaAnterior.deleteMany({ where: { businessId } });
    await prisma.deudaAnterior.deleteMany({ where: { businessId } });
    await prisma.pagoProveedor.deleteMany({ where: { businessId } });
    await prisma.compra.deleteMany({ where: { businessId } });
    await prisma.proveedor.deleteMany({ where: { businessId } });
    await prisma.pago.deleteMany({ where: { businessId } });
    await prisma.movimientoCaja.deleteMany({
      where: { businessId, revierteMovimientoId: { not: null } },
    });
    await prisma.movimientoCaja.deleteMany({ where: { businessId } });
    await prisma.caja.deleteMany({ where: { businessId } });
    const staff = await prisma.usuario.findMany({ where: { businessId }, select: { id: true } });
    const people = { in: staff.map((row) => row.id) };
    await prisma.membership.deleteMany({ where: { businessId } });
    await prisma.user.deleteMany({ where: { usuarioId: people } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: people } });
    await prisma.usuario.deleteMany({ where: { id: people } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('IG-01: sales, debts, paper sheets, purchases and the register in one answer, nothing twice', async () => {
    const { body } = await get(november).expect(200);
    expect(body).toMatchObject({
      ingresos: 2200,
      gastos: 430,
      diferencia: 1770,
      diasDePlanilla: 1,
      aparte: { puesto: 0, retirado: 60 },
      comprasSinPagar: 500,
    });
    expect(body.ingresosPor).toEqual([
      { concepto: 'VENTAS', monto: 1000 },
      { concepto: 'PLANILLA:Varios', monto: 800 },
      { concepto: 'DEUDAS', monto: 200 },
      { concepto: 'PLANILLA:Cigarrillos', monto: 200 },
    ]);
    expect(body.gastosPor).toEqual([
      { concepto: 'PROVEEDORES', monto: 400 },
      { concepto: 'CAJA', monto: 30 },
    ]);
  });

  it('IG-02: an expense is written once, counts on its day, and stops counting when voided', async () => {
    const expense = {
      categoria: 'ALQUILER',
      monto: 300.5,
      fecha: '2026-11-30',
      idempotencyKey: `gasto-${suffix}`,
    };
    const [first, second] = await Promise.all([post('/gastos', expense), post('/gastos', expense)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).toBe(first.body.id);
    expect((await get(november).expect(200)).body.gastos).toBe(730.5);
    expect((await get('desde=2026-12-01&hasta=2026-12-31').expect(200)).body.gastos).toBe(0);

    await post(`/gastos/${first.body.id}/anular`, { motivo: 'monto equivocado' }).expect(200);
    await post(`/gastos/${first.body.id}/anular`, { motivo: 'otra vez' }).expect(409);
    expect((await get(november).expect(200)).body.gastos).toBe(430);
    const actions = await prisma.auditLog.findMany({
      where: { businessId: companies[0], entidadId: first.body.id },
      select: { accion: true },
    });
    expect(actions.map((a) => a.accion).sort()).toEqual(['GASTO_ANOTADO', 'GASTO_ANULADO']);
  });

  it('IG-03: refuses a future day, a day that does not exist, an unknown kind and no amount', async () => {
    const ok = { categoria: 'OTROS', monto: 10 };
    await post('/gastos', { ...ok, fecha: '2999-01-01' }).expect(400);
    await post('/gastos', { ...ok, fecha: '2026-02-30' }).expect(400);
    await post('/gastos', { ...ok, categoria: 'VACACIONES' }).expect(400);
    await post('/gastos', { ...ok, monto: 0 }).expect(400);
  });

  it('IG-04: the Owner’s alone: not for an admin nor a seller, and another business sees and voids nothing of this one', async () => {
    await get(november, admin).expect(403);
    await post('/gastos', { categoria: 'OTROS', monto: 10 }, admin).expect(403);
    await get(november, seller).expect(403);
    await post('/gastos', { categoria: 'OTROS', monto: 10 }, seller).expect(403);
    const { body } = await get(november, stranger).expect(200);
    expect(body).toMatchObject({ ingresos: 0, gastos: 0, comprasSinPagar: 0 });
    const mine = await post('/gastos', { categoria: 'OTROS', monto: 10 }).expect(201);
    await post(`/gastos/${mine.body.id}/anular`, { motivo: 'no es mío' }, stranger).expect(404);
  });
});
