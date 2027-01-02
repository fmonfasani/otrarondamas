import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-SUC-001 stage E3, P-SUC-07 — goods from one branch to another: each step once, by the right
 * person, without creating or losing a unit or a peso. Against the real API and database.
 */
describe('SSD-SUC-001 E3 — transferencias entre sucursales', () => {
  const PORT = '3464';
  const BASE = `http://127.0.0.1:${PORT}`;
  const suffix = Date.now();
  const expiry = new Date('2031-05-01T00:00:00.000Z');
  let prisma: PrismaService;
  let server: ChildProcess;
  let shop: string;
  let other: string;
  let product: string;
  let lotMain: string;
  let customer: string;
  let main: string;
  let centro: string;
  let norte: string;
  let owner: string;
  let adminMain: string;
  let adminAll: string;
  let stockMain: string;
  let stockCentro: string;
  let stockNorte: string;
  let outsider: string;

  type Body = Record<string, unknown>;
  const call = (method: 'get' | 'post' | 'put', path: string, auth: string, body?: Body) => {
    const req = request(BASE)[method](path).set('Authorization', auth);
    return body ? req.send(body) : req;
  };
  const T = '/inventario/transferencias';

  async function person(
    businessId: string,
    tag: string,
    role: 'OWNER' | 'ADMIN' | 'GESTOR_DE_STOCK',
    branches?: string[],
  ) {
    const email = `suc-tr-${tag}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: tag, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: tag, usuarioId: usuario.id },
      select: { id: true },
    });
    const membership = await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
      select: { id: true },
    });
    if (branches) {
      const limited = await call('put', `/sucursales/personas/${membership.id}`, owner, {
        todas: false,
        sucursalIds: branches,
      });
      expect(limited.status).toBe(200);
    }
    const token = signStaffToken({
      sub: usuario.id,
      email,
      nombre: tag,
      businessId,
      permisos: [],
    });
    return `Bearer ${token}`;
  }

  async function business(tag: string) {
    const { id } = await prisma.empresa.create({
      data: {
        nombre: `SUC ${tag} ${suffix}`,
        slug: `suc-${tag}-${suffix}`,
        configuracion: {},
        plan: 'CADENA',
      },
      select: { id: true },
    });
    return id;
  }

  const inBranch = async (sucursalId: string) => {
    const sum = await prisma.lote.aggregate({
      where: { productoId: product, Ubicacion: { sucursalId } },
      _sum: { cantidad: true },
    });
    return Number(sum._sum.cantidad ?? 0);
  };
  const ask = (auth: string, cantidad: number, body: Body = {}) =>
    call('post', T, auth, {
      origenSucursalId: main,
      destinoSucursalId: centro,
      items: [{ productoId: product, cantidad }],
      idempotencyKey: randomUUID(),
      ...body,
    });
  /** One step over the version that is in the database now. */
  const step = async (auth: string, id: string, name: string, body: Body = {}) => {
    const { version } = await prisma.transferenciaStock.findUniqueOrThrow({ where: { id } });
    return call('post', `${T}/${id}/${name}`, auth, {
      version,
      idempotencyKey: randomUUID(),
      ...body,
    });
  };
  const lineOf = (body: { items: Array<{ lotes: Array<{ id: string }> }> }) =>
    body.items[0].lotes[0].id;
  /** Asked, approved and sent. */
  const onTheWay = async (cantidad: number) => {
    const asked = await ask(stockCentro, cantidad);
    expect(asked.status).toBe(201);
    const id: string = asked.body.id;
    expect((await step(adminMain, id, 'aprobar')).status).toBe(200);
    const sent = await step(stockMain, id, 'despachar');
    expect(sent.status).toBe(200);
    return { id, line: lineOf(sent.body) };
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    shop = await business('transf');
    other = await business('transf-ajena');
    product = (await createStoreProduct(prisma, shop, 'SUCTR', 'A', suffix)).id;
    lotMain = (await prisma.lote.findFirstOrThrow({ where: { productoId: product } })).id;
    await prisma.lote.update({
      where: { id: lotMain },
      data: { cantidad: 200, numeroLote: `L1-${suffix}`, vencimiento: expiry },
    });
    await prisma.producto.update({
      where: { id: product },
      data: { costo: 10, costoPromedio: 10 },
    });
    customer = (
      await prisma.cliente.create({
        data: { businessId: shop, nombre: 'Cliente', email: `suc-tr-${suffix}@example.test` },
        select: { id: true },
      })
    ).id;
    main = (
      await prisma.sucursal.findFirstOrThrow({ where: { businessId: shop, principal: true } })
    ).id;
    server = spawnApi({ PORT, MULTISUCURSAL_HABILITADA: `${shop},${other}` });
    await waitPort(Number(PORT));
    owner = await person(shop, 'owner', 'OWNER');
    const open = async (auth: string, codigo: string) => {
      const opened = await call('post', '/sucursales', auth, { codigo, nombre: codigo });
      expect(opened.status).toBe(201);
      return opened.body.id as string;
    };
    centro = await open(owner, 'CENTRO');
    norte = await open(owner, 'NORTE');
    adminMain = await person(shop, 'admin-main', 'ADMIN', [main]);
    adminAll = await person(shop, 'admin-all', 'ADMIN');
    stockMain = await person(shop, 'stock-main', 'GESTOR_DE_STOCK', [main]);
    stockCentro = await person(shop, 'stock-centro', 'GESTOR_DE_STOCK', [centro]);
    stockNorte = await person(shop, 'stock-norte', 'GESTOR_DE_STOCK', [norte]);
    outsider = await person(other, 'ajeno', 'OWNER');
    await open(outsider, 'SUR');
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const businesses = [shop, other].filter(Boolean);
    const scope = { where: { businessId: { in: businesses } } };
    const people = await prisma.usuario.findMany({ ...scope, select: { id: true } });
    await deleteMessagingOf(prisma, businesses);
    await prisma.auditLog.deleteMany(scope);
    await prisma.transferenciaStockEvento.deleteMany(scope);
    await prisma.transferenciaStockLote.deleteMany(scope);
    await prisma.transferenciaStockItem.deleteMany(scope);
    await prisma.transferenciaStock.deleteMany(scope);
    await prisma.ventaItem.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: { in: people.map((p) => p.id) } } });
    await prisma.usuario.deleteMany(scope);
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
  });

  it('100 sent, 95 received, 5 missing: nothing appears or disappears (UC-SUC-03)', async () => {
    const asked = await ask(stockCentro, 100, { nota: 'Para el finde' });
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ estado: 'SOLICITADA', numero: 1, version: 1 });
    const id: string = asked.body.id;
    // Asking promises nothing yet.
    expect(await inBranch(main)).toBe(200);

    const approved = await step(adminMain, id, 'aprobar');
    expect(approved.status).toBe(200);
    expect(approved.body.estado).toBe('APROBADA');
    const seen = await call('get', '/inventario/stock', stockMain);
    expect(
      seen.body.find((row: { productoId: string }) => row.productoId === product),
    ).toMatchObject({ stockTotal: 200, reservado: 100, disponible: 100 });

    expect((await step(stockMain, id, 'preparar')).status).toBe(200);
    const sent = await step(stockMain, id, 'despachar');
    expect(sent.status).toBe(200);
    expect(sent.body.estado).toBe('EN_TRANSITO');
    expect(sent.body.items[0].lotes[0]).toMatchObject({
      numeroLote: `L1-${suffix}`,
      cantidad: 100,
      costoUnitario: 10,
    });
    // BR-SUC-035: on the way, in no deposit.
    expect([await inBranch(main), await inBranch(centro)]).toEqual([100, 0]);

    const line = lineOf(sent.body);
    const tooMuch = await step(stockCentro, id, 'recibir', {
      lotes: [{ loteId: line, recibido: 105 }],
    });
    expect(tooMuch.status).toBe(400);
    const withoutReason = await step(stockCentro, id, 'recibir', {
      lotes: [{ loteId: line, recibido: 95, faltante: 5 }],
    });
    expect(withoutReason.status).toBe(400);
    expect(await inBranch(centro)).toBe(0);
    const received = await step(stockCentro, id, 'recibir', {
      lotes: [{ loteId: line, recibido: 95, faltante: 5 }],
      motivo: 'Vino una caja menos',
    });
    expect(received.status).toBe(200);
    expect(received.body.estado).toBe('CON_DIFERENCIA');
    expect([await inBranch(main), await inBranch(centro)]).toEqual([100, 95]);
    const arrived = await prisma.lote.findFirstOrThrow({
      where: { productoId: product, Ubicacion: { sucursalId: centro } },
    });
    expect(arrived).toMatchObject({ numeroLote: `L1-${suffix}`, vencimiento: expiry });

    const solved = await step(adminAll, id, 'resolver', {
      lotes: [{ loteId: line, perdido: 2, aparecido: 1, devuelto: 2 }],
      motivo: 'Una estaba atrás y dos no habían salido',
    });
    expect(solved.status).toBe(200);
    expect(solved.body.estado).toBe('CERRADA');
    expect(solved.body.historial.map((e: { hacia: string }) => e.hacia)).toEqual([
      'SOLICITADA',
      'APROBADA',
      'PREPARANDO',
      'EN_TRANSITO',
      'CON_DIFERENCIA',
      'CERRADA',
    ]);
    // 200 = 102 + 96 + 2 lost.
    expect([await inBranch(main), await inBranch(centro)]).toEqual([102, 96]);

    // BR-SUC-036: it all moved at cost 10, and the average did not change.
    const moves = await prisma.movimientoStock.findMany({ where: { referenciaId: id } });
    expect(moves.every((m) => m.causa === 'TRANSFERENCIA')).toBe(true);
    expect(moves.every((m) => Number(m.costoUnitario) === 10)).toBe(true);
    const net = moves.reduce(
      (sum, m) => sum + Number(m.cantidad) * (m.tipoMovimiento === 'SALIDA' ? 1 : -1),
      0,
    );
    expect(net).toBe(2);
    const { costoPromedio } = await prisma.producto.findUniqueOrThrow({ where: { id: product } });
    expect(Number(costoPromedio)).toBe(10);
    // §31: each step is in the trail, with the branch where it was taken.
    const trail = await prisma.auditLog.findMany({
      where: { entidadId: id },
      select: { accion: true, sucursalId: true },
    });
    expect(trail).toContainEqual({ accion: 'TRANSFERENCIA_STOCK_DESPACHADA', sucursalId: main });
    expect(trail).toContainEqual({ accion: 'TRANSFERENCIA_STOCK_RECIBIDA', sucursalId: centro });
  });

  it('each step is for its person and its branch (D-SUC-09 A, BR-SUC-039, 043)', async () => {
    const asked = await ask(adminMain, 5);
    expect(asked.status).toBe(201);
    const id: string = asked.body.id;
    // Whoever asked does not approve; the stock manager has no permission; the destination is not the origin.
    expect((await step(adminMain, id, 'aprobar')).status).toBe(403);
    expect((await step(stockMain, id, 'aprobar')).status).toBe(403);
    expect((await step(adminAll, id, 'aprobar')).status).toBe(200);
    expect((await step(stockCentro, id, 'despachar')).status).toBe(403);
    expect((await step(adminAll, id, 'despachar')).status).toBe(200);
    const { body } = await call('get', `${T}/${id}`, adminAll);
    expect(body.pasos).toEqual([]);
    const lotes = [{ loteId: lineOf(body), recibido: 5 }];
    expect((await step(adminAll, id, 'recibir', { lotes })).status).toBe(403);
    expect((await step(stockMain, id, 'recibir', { lotes })).status).toBe(403);
    const end = await step(stockCentro, id, 'recibir', { lotes });
    expect(end.body).toMatchObject({ estado: 'RECIBIDA', pasos: [] });
    // The Owner may be alone: they do all of it.
    const alone = (await ask(owner, 1)).body.id;
    expect((await step(owner, alone, 'aprobar')).status).toBe(200);
    const sent = await step(owner, alone, 'despachar');
    expect(sent.status).toBe(200);
    const received = await step(owner, alone, 'recibir', {
      lotes: [{ loteId: lineOf(sent.body), recibido: 1 }],
    });
    expect(received.body.estado).toBe('RECIBIDA');
  });

  it('a transfer of other branches, or of another business, does not exist (BR-SUC-009)', async () => {
    const id: string = (await ask(stockCentro, 1)).body.id;
    for (const auth of [stockNorte, outsider]) {
      expect((await call('get', `${T}/${id}`, auth)).status).toBe(404);
      expect((await step(auth, id, 'cancelar')).status).toBe(404);
      const list = await call('get', T, auth);
      expect(list.status).toBe(200);
      expect(list.body.filas).toEqual([]);
    }
    // Nor can one move goods between branches where one does not work, or to another business.
    expect((await ask(stockNorte, 1)).status).toBe(404);
    expect((await ask(outsider, 1)).status).toBe(404);
    expect((await ask(stockCentro, 1, { origenSucursalId: centro })).status).toBe(400);
    expect((await step(stockCentro, id, 'cancelar')).body.estado).toBe('CANCELADA');
  });

  it('what is approved is not sold; cancelling frees it', async () => {
    const before = await inBranch(main);
    const id: string = (await ask(stockCentro, before - 1)).body.id;
    expect((await step(adminMain, id, 'aprobar')).status).toBe(200);
    const sell = () =>
      request(BASE)
        .post('/ventas')
        .set('Authorization', owner)
        .set('x-sucursal-id', main)
        .send({
          canal: 'presencial',
          clienteId: customer,
          items: [{ productoId: product, cantidad: 2 }],
        });
    expect((await sell()).status).toBe(400);
    // Nor promised twice.
    const second: string = (await ask(stockCentro, 2)).body.id;
    const refused = await step(adminMain, second, 'aprobar');
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/hay 1 sin reservar/);
    expect((await step(stockCentro, id, 'cancelar', { motivo: 'No hacía falta' })).status).toBe(
      200,
    );
    expect((await sell()).status).toBe(201);
    expect(await inBranch(main)).toBe(before - 2);
    expect(
      (await step(adminMain, second, 'rechazar', { motivo: 'Lo necesito acá' })).body,
    ).toMatchObject({ estado: 'RECHAZADA', motivo: 'Lo necesito acá' });
  });

  it('a retry does not repeat the step, and an old screen cannot take it (§30)', async () => {
    const before = { main: await inBranch(main), centro: await inBranch(centro) };
    const key = randomUUID();
    const first = await ask(stockCentro, 3, { idempotencyKey: key });
    const again = await ask(stockCentro, 3, { idempotencyKey: key });
    expect(again.body.id).toBe(first.body.id);
    const id: string = first.body.id;
    expect((await step(adminMain, id, 'aprobar')).status).toBe(200);
    const send = { version: 2, idempotencyKey: randomUUID() };
    const sends = await Promise.all([
      call('post', `${T}/${id}/despachar`, stockMain, send),
      call('post', `${T}/${id}/despachar`, stockMain, send),
      call('post', `${T}/${id}/despachar`, stockMain, { ...send, idempotencyKey: randomUUID() }),
    ]);
    // Two of them are the same order; the third one read an older version, or came first.
    expect(sends.filter((res) => res.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(sends.every((res) => res.status === 200 || res.status === 409)).toBe(true);
    expect(await inBranch(main)).toBe(before.main - 3);
    const line = (
      await prisma.transferenciaStockLote.findFirstOrThrow({
        where: { Item: { transferenciaId: id } },
      })
    ).id;
    const receive = {
      version: 3,
      idempotencyKey: randomUUID(),
      lotes: [{ loteId: line, recibido: 3 }],
    };
    expect((await call('post', `${T}/${id}/recibir`, stockCentro, receive)).status).toBe(200);
    expect((await call('post', `${T}/${id}/recibir`, stockCentro, receive)).status).toBe(200);
    const old = { ...receive, idempotencyKey: randomUUID() };
    expect((await call('post', `${T}/${id}/recibir`, stockCentro, old)).status).toBe(409);
    expect(await inBranch(centro)).toBe(before.centro + 3);
  });

  it('two people approve the last units at once: only one gets them', async () => {
    const free = await inBranch(main);
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) ids.push((await ask(stockCentro, free)).body.id);
    const answers = await Promise.all(ids.map((id) => step(adminMain, id, 'aprobar')));
    expect(answers.map((res) => res.status).sort()).toEqual([200, 400]);
    for (const id of ids) expect((await step(owner, id, 'cancelar')).status).toBe(200);
  });

  it('what is on the way weighs in the average cost, and stops closing the branch', async () => {
    const { id, line } = await onTheWay(10);
    const stock = (await inBranch(main)) + (await inBranch(centro)) + (await inBranch(norte));
    const load = await request(BASE)
      .post('/inventario/carga-inicial')
      .set('Authorization', owner)
      .set('x-sucursal-id', norte)
      .send({ items: [{ productoId: product, cantidad: 10, costoUnitario: 40 }] });
    expect(load.status).toBe(201);
    const { costoPromedio } = await prisma.producto.findUniqueOrThrow({ where: { id: product } });
    const expected = ((stock + 10) * 10 + 10 * 40) / (stock + 10 + 10);
    expect(Number(costoPromedio)).toBeCloseTo(expected, 3);

    const closing = await call('post', `/sucursales/${centro}/desactivar`, owner);
    expect(closing.status).toBe(409);
    expect(closing.body.message).toMatch(/1 transferencia de mercadería sin terminar/);

    // It arrives in two parts, at the cost it left with.
    const half = await step(stockCentro, id, 'recibir', { lotes: [{ loteId: line, recibido: 4 }] });
    expect(half.body.estado).toBe('RECIBIDA_PARCIAL');
    const rest = await step(stockCentro, id, 'recibir', { lotes: [{ loteId: line, recibido: 6 }] });
    expect(rest.body.estado).toBe('RECIBIDA');
    const moves = await prisma.movimientoStock.findMany({ where: { referenciaId: id } });
    expect(moves.map((m) => Number(m.costoUnitario))).toEqual([10, 10, 10]);
  });

  it('lists what waits at each end', async () => {
    const { id, line } = await onTheWay(1);
    const list = async (auth: string, vista: string) =>
      (await call('get', `${T}?vista=${vista}`, auth)).body;
    expect((await list(stockCentro, 'recibir')).filas.map((r: { id: string }) => r.id)).toEqual([
      id,
    ]);
    expect((await list(stockMain, 'recibir')).filas).toEqual([]);
    expect((await list(stockMain, 'enviar')).cantidades).toMatchObject({ enviar: 0, recibir: 0 });
    const names = await call('get', `${T}/sucursales`, stockCentro);
    expect(names.body.sucursales).toHaveLength(3);
    expect(names.body.sucursales.filter((b: { propia: boolean }) => b.propia)).toHaveLength(1);
    await step(stockCentro, id, 'recibir', { lotes: [{ loteId: line, recibido: 1 }] });
  });

  it('the database refuses what the service would never write', async () => {
    const deposit = (await prisma.ubicacion.findFirstOrThrow({ where: { sucursalId: centro } })).id;
    const usuario = await prisma.usuario.findFirstOrThrow({ where: { businessId: shop } });
    await expect(
      prisma.transferenciaStock.create({
        data: {
          businessId: shop,
          numero: 9999,
          origenId: deposit,
          destinoId: deposit,
          solicitadaPorId: usuario.id,
        },
      }),
    ).rejects.toThrow(/depositos_distintos/);
    const line = await prisma.transferenciaStockLote.findFirstOrThrow({
      where: { businessId: shop },
    });
    await expect(
      prisma.transferenciaStockLote.update({
        where: { id: line.id },
        data: { cantidadRecibida: line.cantidad.plus(1) },
      }),
    ).rejects.toThrow(/enviado/);
  });
});
