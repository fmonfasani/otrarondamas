import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { fitBranchesToPlan, type BranchDb } from '../../src/branches/branch-plan';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-SUC-001 stage E1 — branches: who reaches what, where each fact is kept, and the limit of the
 * plan. Against the real API and database, with the identifiers of a branch used by somebody who
 * does not work in it (IDOR) and with two businesses.
 */
describe('SSD-SUC-001 E1 — sucursales', () => {
  const PORT = '3452';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  let shop: string;
  let other: string;
  let closed: string;
  let product: string;
  let customer: string;
  let owner: string;
  let seller: string;
  let sellerMembership: string;
  let otherOwner: string;
  let closedOwner: string;
  let main: string;
  let centro: string;
  let saleMain: string;
  let saleCentro: string;

  type Body = Record<string, unknown>;
  const call = (
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    auth: string,
    branch?: string,
    body?: Body,
  ) => {
    const req = request(BASE)[method](path).set('Authorization', auth);
    if (branch) void req.set('x-sucursal-id', branch);
    return body ? req.send(body) : req;
  };

  async function business(tag: string, plan: 'NEGOCIO' | 'CADENA') {
    const { id } = await prisma.empresa.create({
      data: {
        nombre: `SUC ${tag} ${suffix}`,
        slug: `suc-${tag}-${suffix}`,
        configuracion: {},
        plan,
      },
      select: { id: true },
    });
    return id;
  }
  async function person(businessId: string, tag: string, role: 'OWNER' | 'VENDEDOR') {
    const email = `suc-${tag}-${suffix}@example.test`;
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
    const token = signStaffToken({
      sub: usuario.id,
      email,
      nombre: tag,
      businessId,
      permisos: [],
    });
    return { auth: `Bearer ${token}`, membership: membership.id };
  }
  const sell = (auth: string, branch?: string) =>
    call('post', '/ventas', auth, branch, {
      canal: 'presencial',
      clienteId: customer,
      items: [{ productoId: product, cantidad: 1 }],
    });
  const branchOfSale = async (id: string) =>
    (await prisma.venta.findUniqueOrThrow({ where: { id }, select: { sucursalId: true } }))
      .sucursalId;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    shop = await business('a', 'CADENA');
    other = await business('b', 'CADENA');
    closed = await business('c', 'CADENA');
    product = (await createStoreProduct(prisma, shop, 'SUC', 'A', suffix)).id;
    // On the account of a customer, so the test needs no open till (that is stage E2).
    customer = (
      await prisma.cliente.create({
        data: { businessId: shop, nombre: 'Cliente', email: `suc-cliente-${suffix}@example.test` },
        select: { id: true },
      })
    ).id;
    await prisma.lote.updateMany({ where: { productoId: product }, data: { cantidad: 50 } });
    owner = (await person(shop, 'owner', 'OWNER')).auth;
    const vendedor = await person(shop, 'seller', 'VENDEDOR');
    seller = vendedor.auth;
    sellerMembership = vendedor.membership;
    otherOwner = (await person(other, 'owner-b', 'OWNER')).auth;
    closedOwner = (await person(closed, 'owner-c', 'OWNER')).auth;
    main = (
      await prisma.sucursal.findFirstOrThrow({ where: { businessId: shop, principal: true } })
    ).id;
    server = spawnApi({ PORT, MULTISUCURSAL_HABILITADA: `${shop},${other}` });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const scope = { where: { businessId: { in: [shop, other, closed] } } };
    const people = await prisma.usuario.findMany({ ...scope, select: { id: true } });
    await prisma.auditLog.deleteMany(scope);
    await prisma.ventaItem.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: { in: people.map((p) => p.id) } } });
    await prisma.sucursal.updateMany({ ...scope, data: { responsableId: null } });
    await prisma.usuario.deleteMany(scope);
    // Deleting the business takes its branches, points of sale and stock locations with it.
    await deleteStoreCompanies(prisma, [shop, other, closed]);
    expect(await prisma.sucursal.count(scope)).toBe(0);
    await prisma.$disconnect();
  });

  it('gives a new business its main branch, its point of sale and its stock location', async () => {
    const branch = await prisma.sucursal.findUniqueOrThrow({
      where: { id: main },
      include: { PuntoDeVenta: true, Ubicacion: true },
    });
    expect(branch).toMatchObject({ codigo: '01', atiendeTienda: true, estado: 'ACTIVA' });
    expect(branch.PuntoDeVenta).toHaveLength(1);
    expect(branch.Ubicacion).toHaveLength(1);
  });

  it('with one branch sells as always, and keeps the sale in the main one', async () => {
    const res = await sell(seller);
    expect(res.status).toBe(201);
    saleMain = res.body.id;
    expect(await branchOfSale(saleMain)).toBe(main);
  });

  it('opens a second branch only where it is enabled, and only the Owner', async () => {
    const dto = { codigo: 'centro', nombre: 'Centro' };
    expect((await call('post', '/sucursales', closedOwner, undefined, dto)).status).toBe(409);
    expect((await call('post', '/sucursales', seller, undefined, dto)).status).toBe(403);
    const res = await call('post', '/sucursales', owner, undefined, dto);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ codigo: 'CENTRO', principal: false, atiendeTienda: false });
    expect(res.body.puntosDeVenta).toHaveLength(1);
    centro = res.body.id;
    const repeated = await call('post', '/sucursales', owner, undefined, {
      ...dto,
      nombre: 'Otra',
    });
    expect(repeated.status).toBe(409);
    expect(repeated.body.message).toMatch(/código/);
    const sameName = await call('post', '/sucursales', owner, undefined, { ...dto, codigo: 'x2' });
    expect(sameName.status).toBe(409);
    expect(sameName.body.message).toMatch(/nombre/);
  });

  it('asks in which branch one works before selling, and keeps the sale there', async () => {
    const without = await sell(owner, 'todas');
    expect(without.status).toBe(400);
    expect(without.body.message).toMatch(/Elegí en qué sucursal/);
    const res = await sell(owner, centro);
    expect(res.status).toBe(201);
    saleCentro = res.body.id;
    expect(await branchOfSale(saleCentro)).toBe(centro);
  });

  it('limits a person to their branches: the other one does not exist for them', async () => {
    const set = await call('put', `/sucursales/personas/${sellerMembership}`, owner, undefined, {
      todas: false,
      sucursalIds: [main],
    });
    expect(set.status).toBe(200);

    expect((await call('get', `/ventas/${saleMain}`, seller)).status).toBe(200);
    expect((await call('get', `/ventas/${saleCentro}`, seller)).status).toBe(404);
    const list = await call('get', '/ventas', seller, 'todas');
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).toContain(saleMain);
    expect(JSON.stringify(list.body)).not.toContain(saleCentro);

    // Naming the other branch in the header does not open it, for reading or for selling.
    expect((await call('get', '/ventas', seller, centro)).status).toBe(404);
    expect((await sell(seller, centro)).status).toBe(404);
    const context = await call('get', '/sucursales/mi-contexto', seller);
    expect(context.body.sucursales.map((b: { id: string }) => b.id)).toEqual([main]);
    // Without choosing, they work in their only one.
    const own = await sell(seller);
    expect(own.status).toBe(201);
    expect(await branchOfSale(own.body.id)).toBe(main);
  });

  it('shows the Owner one branch or all of them', async () => {
    const one = JSON.stringify((await call('get', '/ventas', owner, centro)).body);
    expect(one).toContain(saleCentro);
    expect(one).not.toContain(saleMain);
    const all = JSON.stringify((await call('get', '/ventas', owner, 'todas')).body);
    expect(all).toContain(saleCentro);
    expect(all).toContain(saleMain);
  });

  it('keeps another business out, with every identifier in hand', async () => {
    const tries = [
      call('get', '/ventas', owner, 'no-existe'),
      call('patch', `/sucursales/${centro}`, otherOwner, undefined, { nombre: 'Robada' }),
      call('post', `/sucursales/${centro}/desactivar`, otherOwner),
      call('post', `/sucursales/${centro}/tienda-online`, otherOwner),
      call('post', `/sucursales/${centro}/puntos-de-venta`, otherOwner, undefined, {
        codigo: '9',
        nombre: 'Robado',
      }),
      call('put', `/sucursales/personas/${sellerMembership}`, otherOwner, undefined, {
        todas: true,
        sucursalIds: [],
      }),
    ];
    for (const res of await Promise.all(tries)) expect(res.status).toBe(404);
    expect((await prisma.sucursal.findUniqueOrThrow({ where: { id: centro } })).nombre).toBe(
      'Centro',
    );
  });

  it('puts in charge somebody of the team, never somebody of another business', async () => {
    const userOf = async (tag: string) =>
      (
        await prisma.usuario.findFirstOrThrow({
          where: { email: `suc-${tag}-${suffix}@example.test` },
          select: { id: true },
        })
      ).id;
    const inCharge = (responsableId: string) =>
      call('patch', `/sucursales/${centro}`, owner, undefined, { responsableId });
    const mine = await userOf('seller');
    const done = await inCharge(mine);
    expect(done.status).toBe(200);
    expect(done.body.responsable).toMatchObject({ id: mine });
    expect((await inCharge(await userOf('owner-b'))).status).toBe(400);
  });

  it('never moves a sale to another branch, not even in the database (BR-SUC-007)', async () => {
    await expect(
      prisma.venta.update({ where: { id: saleMain }, data: { sucursalId: centro } }),
    ).rejects.toThrow(/BR-SUC-007/);
  });

  it('sends the orders of the store to the branch that serves it', async () => {
    expect((await call('post', `/sucursales/${centro}/tienda-online`, owner)).status).toBe(200);
    const customer = await prisma.cliente.create({
      data: { businessId: shop, nombre: `Cliente ${suffix}` },
      select: { id: true },
    });
    const order = await prisma.pedido.create({
      data: { businessId: shop, clienteId: customer.id, canalOrigen: 'WEB', total: 10 },
      select: { id: true, sucursalId: true },
    });
    expect(order.sucursalId).toBe(centro);
    // It serves the store and has an order to finish: it does not close.
    expect((await call('post', `/sucursales/${centro}/desactivar`, owner, main)).status).toBe(409);
    expect((await call('post', `/sucursales/${main}/tienda-online`, owner)).status).toBe(200);
    const pending = await call('post', `/sucursales/${centro}/desactivar`, owner, main);
    expect(pending.status).toBe(409);
    expect(pending.body.message).toMatch(/1 pedido sin terminar/);
    await prisma.pedido.delete({ where: { id: order.id } });
  });

  it('two simultaneous openings never exceed the plan (BR-SUC-003)', async () => {
    // Cadena includes 3 and there are 2: only one fits.
    const both = await Promise.all(
      ['N1', 'N2'].map((codigo) =>
        call('post', '/sucursales', owner, undefined, { codigo, nombre: `Nueva ${codigo}` }),
      ),
    );
    expect(both.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await prisma.sucursal.count({ where: { businessId: shop, estado: 'ACTIVA' } })).toBe(3);
  });

  it('a smaller plan leaves the extra ones in read only, without losing anything', async () => {
    const fit = (plan: 'NEGOCIO' | 'CADENA') =>
      prisma.$transaction(async (tx) => {
        await tx.empresa.update({ where: { id: shop }, data: { plan } });
        await fitBranchesToPlan(tx as unknown as BranchDb, shop, plan, null);
      });
    await fit('NEGOCIO');
    const states = await prisma.sucursal.groupBy({
      by: ['estado'],
      where: { businessId: shop },
      _count: true,
    });
    expect(Object.fromEntries(states.map((s) => [s.estado, s._count]))).toEqual({
      ACTIVA: 1,
      SOLO_LECTURA: 2,
    });
    expect((await call('get', `/ventas/${saleCentro}`, owner, centro)).status).toBe(200);
    const sale = await sell(owner, centro);
    expect(sale.status).toBe(409);
    expect(sale.body.message).toMatch(/solo lectura/);
    expect((await call('post', `/sucursales/${centro}/reactivar`, owner)).status).toBe(409);
    await fit('CADENA');
    expect(await prisma.sucursal.count({ where: { businessId: shop, estado: 'ACTIVA' } })).toBe(3);
  });

  it('writes down who opened a branch and who changed where a person works', async () => {
    const rows = await prisma.auditLog.findMany({
      where: { businessId: shop, accion: { in: ['SUCURSAL_CREADA', 'SUCURSAL_PERSONAS'] } },
    });
    expect(rows.map((row) => row.accion).sort()).toEqual([
      'SUCURSAL_CREADA',
      'SUCURSAL_CREADA',
      'SUCURSAL_PERSONAS',
    ]);
    expect(rows.every((row) => row.usuarioId)).toBe(true);
  });

  it('the Owner chooses which branches go on with a smaller plan (§36.4)', async () => {
    // Four branches with Franquicia; Cadena includes three.
    await prisma.empresa.update({ where: { id: shop }, data: { plan: 'FRANQUICIA' } });
    const last = await prisma.sucursal.create({
      data: { businessId: shop, codigo: 'ULT', nombre: 'La última' },
      select: { id: true },
    });
    const foreign = await prisma.sucursal.findFirstOrThrow({
      where: { businessId: other, principal: true },
      select: { id: true },
    });
    const schedule = (sucursales: string[]) =>
      call('post', '/suscripcion/plan', owner, undefined, { plan: 'CADENA', sucursales });
    const marked = () => prisma.sucursal.count({ where: { businessId: shop, sigueAlBajar: true } });

    const rest = await prisma.sucursal.findMany({
      where: { businessId: shop, principal: false },
      select: { id: true },
    });
    expect(rest).toHaveLength(3);
    // The main one always goes on, so three more do not fit; and another business's is not there.
    expect((await schedule(rest.map((branch) => branch.id))).status).toBe(400);
    expect((await schedule([foreign.id])).status).toBe(400);
    expect(await marked()).toBe(0);

    expect((await schedule([last.id])).status).toBe(200);
    const status = await call('get', '/suscripcion', owner);
    expect(status.body.planSiguiente.siguen).toHaveLength(3);
    expect(status.body.planSiguiente.siguen).toContain('La última');
    expect(status.body.sucursales.filter((b: { elegida: boolean }) => b.elegida)).toEqual([
      expect.objectContaining({ id: last.id }),
    ]);

    await prisma.$transaction((tx) =>
      fitBranchesToPlan(tx as unknown as BranchDb, shop, 'CADENA', null),
    );
    const states = await prisma.sucursal.findMany({
      where: { businessId: shop },
      select: { id: true, principal: true, estado: true },
    });
    expect(states.filter((branch) => branch.estado === 'ACTIVA')).toHaveLength(3);
    expect(states.find((branch) => branch.id === last.id)?.estado).toBe('ACTIVA');
    expect(states.find((branch) => branch.principal)?.estado).toBe('ACTIVA');
    // The choice was for this change only.
    expect(await marked()).toBe(0);
  });
});
