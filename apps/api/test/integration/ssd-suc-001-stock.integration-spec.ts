import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { InventoryService } from '../../src/inventory/inventory.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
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
 * SSD-SUC-001 stage E3 — the stock of each branch: what one sells, loads, counts or reserves never
 * touches what the other has, and the store sells what its branch has. Against the real API and
 * database.
 */
describe('SSD-SUC-001 E3 — stock por sucursal', () => {
  const PORT = '3463';
  const BASE = `http://127.0.0.1:${PORT}`;
  const suffix = Date.now();
  let prisma: PrismaService;
  let server: ChildProcess;
  let shop: string;
  let product: string;
  let lotMain: string;
  let customer: string;
  let owner: string;
  let seller: string;
  let main: string;
  let centro: string;
  let depositCentro: string;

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
  async function person(tag: string, role: 'OWNER' | 'GESTOR_DE_STOCK') {
    const email = `suc-stock-${tag}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop, nombre: tag, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: tag, usuarioId: usuario.id },
      select: { id: true },
    });
    const membership = await prisma.membership.create({
      data: { userId: user.id, businessId: shop, role, status: 'ACTIVE' },
      select: { id: true },
    });
    const token = signStaffToken({
      sub: usuario.id,
      email,
      nombre: tag,
      businessId: shop,
      permisos: [],
    });
    return { auth: `Bearer ${token}`, membership: membership.id };
  }
  const sell = (branch: string, cantidad: number) =>
    call('post', '/ventas', owner, branch, {
      canal: 'presencial',
      clienteId: customer,
      items: [{ productoId: product, cantidad }],
    });
  /** What is in each branch, read straight from the lots. */
  const inBranch = async (sucursalId: string) => {
    const sum = await prisma.lote.aggregate({
      where: { productoId: product, Ubicacion: { sucursalId } },
      _sum: { cantidad: true },
    });
    return Number(sum._sum.cantidad ?? 0);
  };
  const stockSeen = async (branch: string) => {
    const res = await call('get', '/inventario/stock', owner, branch);
    expect(res.status).toBe(200);
    return res.body.find((row: { productoId: string }) => row.productoId === product);
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    shop = (
      await prisma.empresa.create({
        data: {
          nombre: `SUC stock ${suffix}`,
          slug: `suc-stock-${suffix}`,
          configuracion: {},
          plan: 'CADENA',
        },
        select: { id: true },
      })
    ).id;
    product = (await createStoreProduct(prisma, shop, 'SUCE3', 'A', suffix)).id;
    lotMain = (await prisma.lote.findFirstOrThrow({ where: { productoId: product } })).id;
    await prisma.lote.update({ where: { id: lotMain }, data: { cantidad: 50 } });
    await prisma.producto.update({
      where: { id: product },
      data: { costo: 10, costoPromedio: 10 },
    });
    customer = (
      await prisma.cliente.create({
        data: { businessId: shop, nombre: 'Cliente', email: `suc-st-${suffix}@example.test` },
        select: { id: true },
      })
    ).id;
    owner = (await person('owner', 'OWNER')).auth;
    main = (
      await prisma.sucursal.findFirstOrThrow({ where: { businessId: shop, principal: true } })
    ).id;
    server = spawnApi({ PORT, MULTISUCURSAL_HABILITADA: shop });
    await waitPort(Number(PORT));
    const opened = await call('post', '/sucursales', owner, undefined, {
      codigo: 'centro',
      nombre: 'Centro',
    });
    expect(opened.status).toBe(201);
    centro = opened.body.id;
    depositCentro = (await prisma.ubicacion.findFirstOrThrow({ where: { sucursalId: centro } })).id;
    const stockist = await person('stock', 'GESTOR_DE_STOCK');
    seller = stockist.auth;
    const limited = await call(
      'put',
      `/sucursales/personas/${stockist.membership}`,
      owner,
      undefined,
      { todas: false, sucursalIds: [centro] },
    );
    expect(limited.status).toBe(200);
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const scope = { where: { businessId: shop } };
    const people = await prisma.usuario.findMany({ ...scope, select: { id: true } });
    // The notices of an order add the team to its chat.
    await deleteMessagingOf(prisma, [shop]);
    await prisma.auditLog.deleteMany(scope);
    await prisma.ventaItem.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.lecturaInventario.deleteMany(scope);
    await prisma.conteoInventario.deleteMany(scope);
    await prisma.sesionInventario.deleteMany(scope);
    await prisma.pedidoItem.deleteMany(scope);
    await prisma.pedido.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: { in: people.map((p) => p.id) } } });
    await prisma.usuario.deleteMany(scope);
    await deleteStoreCompanies(prisma, [shop]);
    await prisma.$disconnect();
  });

  it('does not sell in one branch what the other has, and says where it is (BR-SUC-030)', async () => {
    const res = await sell(centro, 1);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/disponible 0/);
    expect(res.body.message).toMatch(/En Principal hay 50/);
    expect(await inBranch(main)).toBe(50);
  });

  it('a branch just opened loads its own stock, though the product was sold in another', async () => {
    expect((await sell(main, 10)).status).toBe(201);
    const load = { items: [{ productoId: product, cantidad: 40, costoUnitario: 20 }] };
    const withoutChoosing = await call('post', '/inventario/carga-inicial', owner, 'todas', load);
    expect(withoutChoosing.status).toBe(400);
    expect(withoutChoosing.body.message).toMatch(/Elegí en qué sucursal/);
    // In the main branch it already had sales: a count corrects it, not an opening load.
    expect((await call('post', '/inventario/carga-inicial', owner, main, load)).status).toBe(409);
    expect((await call('post', '/inventario/carga-inicial', owner, centro, load)).status).toBe(201);
    expect([await inBranch(main), await inBranch(centro)]).toEqual([40, 40]);
    // D-SUC-17: one average cost for the business, weighing what both have: (40×10 + 40×20) / 80.
    const { costoPromedio } = await prisma.producto.findUniqueOrThrow({ where: { id: product } });
    expect(Number(costoPromedio)).toBe(15);
  });

  it('shows the stock of the chosen branch, or the sum of all', async () => {
    expect((await stockSeen(main)).stockTotal).toBe(40);
    expect((await stockSeen(centro)).stockTotal).toBe(40);
    expect((await stockSeen('todas')).stockTotal).toBe(80);
    const search = async (branch: string) =>
      (await call('get', '/inventario/stock/buscar', owner, branch)).body.filas.find(
        (row: { productoId: string }) => row.productoId === product,
      ).stockTotal;
    expect([await search(centro), await search('todas')]).toEqual([40, 80]);
  });

  it('a sale takes only from its branch', async () => {
    expect((await sell(centro, 5)).status).toBe(201);
    expect([await inBranch(main), await inBranch(centro)]).toEqual([40, 35]);
  });

  it('a count compares and changes only the deposit of its branch', async () => {
    const count = (sistema: number, contado: number) =>
      call('post', '/inventario/conteos', owner, centro, {
        items: [{ productoId: product, cantidadSistema: sistema, cantidadContada: contado }],
      });
    // 75 is what the business has; in this branch there are 35.
    expect((await count(75, 30)).status).toBe(409);
    expect((await count(35, 30)).status).toBe(201);
    expect([await inBranch(main), await inBranch(centro)]).toEqual([40, 30]);
  });

  it('whoever works in one branch neither sees nor adjusts the lots of another (BR-SUC-009)', async () => {
    const lots = await call('get', `/inventario/productos/${product}/lotes`, seller);
    expect(lots.status).toBe(200);
    expect(
      lots.body.every((lot: { ubicacionId: string }) => lot.ubicacionId === depositCentro),
    ).toBe(true);
    const moves = await call('get', `/inventario/productos/${product}/movimientos`, seller);
    expect(moves.status).toBe(200);
    expect(JSON.stringify(moves.body)).not.toContain(lotMain);
    const adjust = (auth: string, branch?: string) =>
      call('post', '/inventario/ajustes', auth, branch, {
        loteId: lotMain,
        cantidad: -1,
        causa: 'ROTURA',
      });
    expect((await adjust(seller)).status).toBe(404);
    expect((await adjust(owner, centro)).status).toBe(404);
    expect((await adjust(owner, 'todas')).status).toBe(400);
    expect(await inBranch(main)).toBe(40);
    expect((await adjust(owner, main)).status).toBe(201);
    expect(await inBranch(main)).toBe(39);
  });

  it('an inventory by scanning belongs to the deposit of its branch', async () => {
    const opened = await call('post', '/inventario/sesiones', owner, centro, {});
    expect(opened.status).toBe(201);
    expect(opened.body.ubicacion.id).toBe(depositCentro);
    expect((await call('get', `/inventario/sesiones/${opened.body.id}`, owner, main)).status).toBe(
      404,
    );
    expect((await call('get', `/inventario/sesiones/${opened.body.id}`, seller)).status).toBe(200);
  });

  it('an order reserves and leaves from the branch that serves the store, whoever moves it', async () => {
    const order = await prisma.pedido.create({
      data: {
        businessId: shop,
        clienteId: customer,
        canalOrigen: 'web',
        total: 40,
        estado: 'RECIBIDO',
        tipoEntrega: 'RETIRO',
        PedidoItem: { create: { productoId: product, cantidad: 4, precioUnitario: 10 } },
      },
      select: { id: true, sucursalId: true },
    });
    expect(order.sucursalId).toBe(main);
    const move = (estado: string) =>
      call('patch', `/pedidos/${order.id}/estado`, owner, 'todas', { estado });
    expect((await move('CONFIRMADO')).status).toBe(200);
    expect(await stockSeen(main)).toMatchObject({ reservado: 4, disponible: 35 });
    expect(await stockSeen(centro)).toMatchObject({ reservado: 0, disponible: 30 });
    // What the order holds in the main branch does not stop Centro from selling all it has.
    expect((await sell(centro, 30)).status).toBe(201);
    expect((await move('EN_PREPARACION')).status).toBe(200);
    expect((await move('LISTO')).status).toBe(200);
    expect((await move('CANCELADO')).status).toBe(200);
    expect([await inBranch(main), await inBranch(centro)]).toEqual([39, 0]);
  });

  it('the store offers what the branch that serves it has (D-SUC-10 A)', async () => {
    const inventory = new InventoryService(new CompanyScopedPrismaService(prisma));
    const inStore = async () =>
      (await inventory.storeStockOf(shop)).find((row) => row.productoId === product)?.disponible;
    expect(await inStore()).toBe(39);
    expect((await call('post', `/sucursales/${centro}/tienda-online`, owner)).status).toBe(200);
    expect(await inStore()).toBe(0);
    expect((await call('post', `/sucursales/${main}/tienda-online`, owner)).status).toBe(200);
    expect(await inStore()).toBe(39);
  });

  it('the same lot number may be in two deposits, never twice in one', async () => {
    const lot = (ubicacionId?: string) =>
      prisma.lote.create({
        data: {
          businessId: shop,
          productoId: product,
          numeroLote: `IGUAL-${suffix}`,
          cantidad: 1,
          ...(ubicacionId ? { ubicacionId } : {}),
        },
      });
    await lot();
    await lot(depositCentro);
    await expect(lot(depositCentro)).rejects.toMatchObject({ code: 'P2002' });
  });
});
