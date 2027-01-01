import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * OR-B4-082 (Owner, 2026-12-31), end to end against the real API and database: how each customer
 * pays decides how much more they may take on credit; the business turns that on, what is decided by
 * hand always counts, the Owner may sell anyway (audited), and an old debt is paid in installments.
 */
describe('OR-B4-082 — reglas para fiar', () => {
  const PORT = '3482';
  const BASE = `http://127.0.0.1:${PORT}`;
  const PRICE = 10_000;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let productId: string;
  const companies: string[] = [];
  let owner: { usuarioId: string; businessId: string; auth: string };
  let seller: typeof owner;
  let stranger: typeof owner;

  const person = async (businessId: string, rol: 'OWNER' | 'VENDEDOR', tag: string) => {
    const email = `rf-${tag}-${suffix}@example.test`;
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
  const customer = async (nombre: string) =>
    (await prisma.cliente.create({ data: { businessId: companies[0], nombre } })).id;
  const get = (path: string, who = owner) => request(BASE).get(path).set('Authorization', who.auth);
  const post = (path: string, body: object, who = owner) =>
    request(BASE).post(path).set('Authorization', who.auth).send(body);
  const put = (path: string, body: object, who = owner) =>
    request(BASE).put(path).set('Authorization', who.auth).send(body);
  const pay = (id: string, monto: number) =>
    post(`/cuenta-corriente/${id}/cobros`, { medio: 'transferencia', monto, referencia: 'OP-1' });
  const rules = (reglas: boolean) => put('/cuenta-corriente/configuracion', { reglas }).expect(200);
  const account = async (id: string) => (await get(`/cuenta-corriente/${id}`).expect(200)).body;
  /** One unit sold with nothing paid now. */
  const sell = (clienteId: string, who = seller, extra: object = {}) =>
    post(
      '/ventas',
      {
        canal: 'presencial',
        clienteId,
        items: [{ productoId: productId, cantidad: 1 }],
        pagos: [],
        ...extra,
      },
      who,
    );
  /** Five old debts of 10.000 each, of which `paid` was collected today. */
  const withHistory = async (nombre: string, paid: number) => {
    const id = await customer(nombre);
    for (let day = 10; day < 15; day += 1) {
      await post(`/cuenta-corriente/${id}/deudas`, {
        monto: 10_000,
        fecha: `2026-01-${day}`,
      }).expect(201);
    }
    if (paid) await pay(id, paid).expect(201);
    return id;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['a', 'b']) {
      const row = await prisma.empresa.create({
        data: {
          nombre: `RF ${tag} ${suffix}`,
          slug: `rf-${tag}-${suffix}`,
          configuracion: { otra: 1 },
        },
        select: { id: true },
      });
      companies.push(row.id);
    }
    owner = await person(companies[0], 'OWNER', 'owner');
    seller = await person(companies[0], 'VENDEDOR', 'seller');
    stranger = await person(companies[1], 'OWNER', 'stranger');
    productId = (await createStoreProduct(prisma, companies[0], 'RF', 'A', suffix)).id;
    await prisma.producto.update({ where: { id: productId }, data: { precioMinorista: PRICE } });
    await prisma.lote.updateMany({ where: { productoId: productId }, data: { cantidad: 100 } });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const businessId = { in: companies };
    await prisma.auditLog.deleteMany({ where: { businessId } });
    await prisma.acuerdoPago.deleteMany({ where: { businessId } });
    await prisma.creditoCliente.deleteMany({ where: { businessId } });
    await prisma.cobroDeudaAnterior.deleteMany({ where: { businessId } });
    await prisma.deudaAnterior.deleteMany({ where: { businessId } });
    await prisma.movimientoStock.deleteMany({ where: { businessId } });
    await prisma.pago.deleteMany({ where: { businessId } });
    await prisma.ventaItem.deleteMany({ where: { Venta: { businessId } } });
    await prisma.venta.deleteMany({ where: { businessId } });
    await prisma.ventaContadorDiario.deleteMany({ where: { businessId } });
    const people = { in: [owner, seller, stranger].map((p) => p.usuarioId) };
    await prisma.membership.deleteMany({ where: { businessId } });
    await prisma.user.deleteMany({ where: { usuarioId: people } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: people } });
    await prisma.usuario.deleteMany({ where: { id: people } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('RF-01: off by default: it says how they pay but stops nothing; only Owner or Admin turn it on', async () => {
    const id = await withHistory('Little', 5_000);
    const before = await account(id);
    expect(before).toMatchObject({
      deuda: '45000.00',
      reglas: false,
      comportamiento: { grado: 'PAGA_POCO', porcentaje: 10 },
      credito: { motivo: 'PAGA_POCO', disponible: '0.00', aplica: false },
    });
    await sell(id).expect(201);

    await put('/cuenta-corriente/configuracion', { reglas: true }, seller).expect(403);
    await put('/cuenta-corriente/configuracion', { reglas: 'si' }).expect(400);
    await rules(true);
    expect((await get('/cuenta-corriente/configuracion', seller).expect(200)).body).toEqual({
      reglas: true,
    });
    const business = await prisma.empresa.findUniqueOrThrow({ where: { id: companies[0] } });
    expect(business.configuracion).toMatchObject({ otra: 1, cuentaCorriente: { reglas: true } });
    const refused = await sell(id);
    expect([refused.status, refused.body.message]).toEqual([422, 'FIADO_SUPERA_DISPONIBLE:0.00']);
    // Paid in full, it is not credit.
    const paid = { medio: 'transferencia', monto: PRICE, referencia: 'OP-2' };
    await sell(id, seller, { pagos: [paid] }).expect(201);
  });

  it('RF-02: a good payer may owe what they usually pay; who pays a part first pays to take more', async () => {
    await rules(true);
    const good = await withHistory('Good', 40_000);
    expect((await account(good)).credito).toEqual({
      motivo: 'BUEN_PAGADOR',
      tope: '40000.00',
      disponible: '30000.00',
      aplica: true,
    });
    for (let i = 0; i < 3; i += 1) await sell(good).expect(201);
    await sell(good).expect(422);

    const part = await withHistory('Part', 20_000);
    expect((await account(part)).credito).toMatchObject({
      motivo: 'PAGA_UNA_PARTE',
      disponible: '20000.00',
    });
    await sell(part).expect(201);
    // Taking something uses up what was paid before it.
    await sell(part).expect(422);
    await pay(part, 10_000).expect(201);
    await sell(part).expect(201);

    const fresh = await customer('New');
    expect((await account(fresh)).credito).toMatchObject({
      motivo: 'POCOS_DATOS',
      disponible: null,
    });
    await sell(fresh).expect(201);
  });

  it('RF-03: what is decided by hand counts with the rules off, and the Owner may sell anyway', async () => {
    await rules(false);
    const id = await customer('By hand');
    const path = `/cuenta-corriente/${id}/credito`;
    await put(path, { suspendido: true, limite: null, motivo: 'no paga' }, seller).expect(403);
    await put(path, { suspendido: true, limite: null }).expect(400);
    await put(path, { suspendido: true }).expect(400);
    await put(path, { suspendido: false, limite: -1 }).expect(400);
    const suspended = await put(path, { suspendido: true, limite: null, motivo: 'no paga' }).expect(
      200,
    );
    expect(suspended.body.marca).toEqual({ suspendido: true, limite: null, motivo: 'no paga' });
    const refused = await sell(id);
    expect([refused.status, refused.body.message]).toEqual([422, 'FIADO_SUSPENDIDO']);
    // Asking for it is not enough: only Owner and Admin authorize.
    await sell(id, seller, { autorizarFiado: true }).expect(422);
    await sell(id, owner).expect(422);
    const sold = await sell(id, owner, { autorizarFiado: true }).expect(201);
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { businessId: companies[0], accion: 'FIADO_AUTORIZADO', entidadId: sold.body.id },
    });
    expect(log.usuarioId).toBe(owner.usuarioId);

    await put(path, { suspendido: false, limite: 0 }).expect(200);
    await sell(id).expect(422);
    await put(path, { suspendido: false, limite: null }).expect(200);
    await sell(id).expect(201);
  });

  it('RF-04: two sales at the same time do not both use the same limit', async () => {
    const id = await customer('Race');
    await put(`/cuenta-corriente/${id}/credito`, { suspendido: false, limite: PRICE }).expect(200);
    const results = await Promise.all([sell(id), sell(id)]);
    expect(results.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 422]);
    expect((await account(id)).deuda).toBe('10000.00');
  });

  it('RF-05: an agreement in installments follows the payments and never changes the debt', async () => {
    const id = await customer('Plan');
    await post(`/cuenta-corriente/${id}/deudas`, { monto: 100, fecha: '2026-01-10' }).expect(201);
    const path = `/cuenta-corriente/${id}/acuerdos`;
    const body = { total: 100, cuotas: 3, frecuencia: 'MENSUAL', primerVencimiento: '2099-01-31' };
    await post(path, body, seller).expect(403);
    const wrong = [{ total: 100.01 }, { cuotas: 0 }, { cuotas: 61 }, { frecuencia: 'DIARIA' }];
    for (const change of wrong) await post(path, { ...body, ...change }).expect(400);
    await post(path, { ...body, primerVencimiento: '2026-01-01' }).expect(400);
    await post(path, { ...body, primerVencimiento: '2099-02-30' }).expect(400);

    const agreed = await post(path, body).expect(201);
    expect(agreed.body.deuda).toBe('100.00');
    expect(agreed.body.acuerdo).toMatchObject({
      estado: 'AL_DIA',
      cuotas: [
        { vence: '2099-01-31', monto: '33.33' },
        { vence: '2099-02-28', monto: '33.33' },
        { vence: '2099-03-31', monto: '33.34' },
      ],
    });
    await post(path, body).expect(409);
    await pay(id, 50).expect(201);
    const later = await account(id);
    expect(later.acuerdo.cuotas.map((c: { estado: string }) => c.estado)).toEqual([
      'PAGADA',
      'PENDIENTE',
      'PENDIENTE',
    ]);
    expect(
      later.movimientos.map((m: { tipo: string; saldo: string }) => [m.tipo, m.saldo]),
    ).toEqual([
      ['PAGO', '50.00'],
      ['ANTERIOR', '100.00'],
    ]);
    const voidPath = `${path}/${later.acuerdo.id}/anular`;
    await post(voidPath, { motivo: 'otro arreglo' }, seller).expect(403);
    const voided = await post(voidPath, { motivo: 'otro arreglo' }).expect(200);
    expect([voided.body.acuerdo, voided.body.deuda]).toEqual([null, '50.00']);
    await post(voidPath, { motivo: 'otro arreglo' }).expect(409);
  });

  it('RF-06: nothing of another business is seen or changed', async () => {
    const id = await customer('Mine');
    await get(`/cuenta-corriente/${id}`, stranger).expect(404);
    await put(`/cuenta-corriente/${id}/credito`, { suspendido: false, limite: 1 }, stranger).expect(
      404,
    );
    const plan = { total: 1, cuotas: 1, frecuencia: 'SEMANAL', primerVencimiento: '2099-01-01' };
    await post(`/cuenta-corriente/${id}/acuerdos`, plan, stranger).expect(404);
    expect((await get('/cuenta-corriente/configuracion', stranger)).body).toEqual({
      reglas: false,
    });
    await request(BASE).get(`/cuenta-corriente/${id}`).expect(401);
  });
});
