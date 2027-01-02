import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-SRC-001 stage 3. The lists of Compras, the sales history (searched by the database) and the
 * counter: same rules as every list, each Business only its own, each list with its permission.
 */
describe('SSD-SRC-001 — buscar en Compras y Ventas', () => {
  const PORT = '3547';
  const BASE = `http://127.0.0.1:${PORT}`;
  const DAY = 86_400_000;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: string;
  let other: string;
  let coca: string;
  let fernet: string;
  let maria: string;
  const people: Record<string, { id: string; auth: string }> = {};

  async function person(businessId: string, role: 'OWNER' | 'VENDEDOR', nombre: string) {
    const email = `src-3-${nombre}-${suffix}@example.test`;
    const { id } = await prisma.usuario.create({
      data: { businessId, nombre, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre, usuarioId: id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    const token = signStaffToken({ sub: id, email, nombre, businessId, permisos: [] });
    people[nombre] = { id, auth: `Bearer ${token}` };
  }

  async function products(businessId: string) {
    const familia = await prisma.familia.create({
      data: { businessId, nombre: 'Bebidas', prefijo: 'BEB' },
    });
    const general = { businessId, nombre: 'General', prefijo: 'GEN' };
    const subfamilia = await prisma.subfamilia.create({
      data: { ...general, familiaId: familia.id },
    });
    const tipo = await prisma.tipo.create({ data: { ...general, subfamiliaId: subfamilia.id } });
    const subtipo = await prisma.subtipo.create({ data: { ...general, tipoId: tipo.id } });
    const create = async (nombre: string, codigoBarras: string) =>
      (
        await prisma.producto.create({
          data: {
            businessId,
            nombre,
            codigoBarras,
            codigoInterno: `SRC3-${nombre.slice(0, 4)}-${suffix}`,
            marca: 'Marca Única',
            unidadBase: 'UNIDAD',
            costo: 100,
            precioMinorista: 150,
            familiaId: familia.id,
            subfamiliaId: subfamilia.id,
            tipoId: tipo.id,
            subtipoId: subtipo.id,
          },
        })
      ).id;
    return [await create('Coca-Cola 2,25 l', '7790895000997'), await create('Fernet 750', '77908')];
  }

  async function sale(
    who: string,
    total: number,
    lines: string[],
    paid: Array<[string, number]>,
    extra: { clienteId?: string; estado?: 'ANULADA'; createdAt?: Date } = {},
  ) {
    const businessId = who === 'stranger' ? other : company;
    const { id } = await prisma.venta.create({
      data: { businessId, usuarioId: people[who].id, canal: 'presencial', total, ...extra },
    });
    await prisma.ventaItem.createMany({
      data: lines.map((productoId) => ({
        businessId,
        ventaId: id,
        productoId,
        cantidad: 1,
        precioUnitario: total,
      })),
    });
    await prisma.pago.createMany({
      data: paid.map(([medio, monto]) => ({
        businessId,
        ventaId: id,
        medio,
        monto,
        estado: 'APROBADO' as const,
      })),
    });
    return id;
  }

  const get = (who: string, path: string) =>
    request(BASE).get(path).set('Authorization', people[who].auth);
  const found = async (path: string, who = 'owner') => (await get(who, path).expect(200)).body;
  const counts = (options: Array<{ etiqueta: string; cantidad: number }>) =>
    Object.fromEntries(options.filter((o) => o.cantidad).map((o) => [o.etiqueta, o.cantidad]));

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const business = async (key: string) =>
      (
        await prisma.empresa.create({
          data: {
            nombre: `SRC3 ${key} ${suffix}`,
            slug: `src3-${key}-${suffix}`,
            configuracion: {},
          },
        })
      ).id;
    company = await business('a');
    other = await business('b');
    await person(company, 'OWNER', 'owner');
    await person(company, 'VENDEDOR', 'seller');
    await person(other, 'OWNER', 'stranger');
    [coca, fernet] = await products(company);
    const [foreign] = await products(other);

    maria = (await prisma.cliente.create({ data: { businessId: company, nombre: 'María Gómez' } }))
      .id;
    await sale('owner', 1000, [coca], [['efectivo', 1000]], { clienteId: maria });
    await sale(
      'seller',
      2000,
      [fernet, coca],
      [
        ['efectivo', 500],
        ['transferencia', 700],
      ],
    );
    await sale('seller', 3000, [fernet], [], { clienteId: maria });
    await sale('owner', 4000, [coca], [], { estado: 'ANULADA' });
    await sale('owner', 5000, [coca], [['QR', 5000]], {
      createdAt: new Date(Date.now() - 40 * DAY),
    });
    await sale('stranger', 9000, [foreign], [['efectivo', 9000]]);

    const buyer = { businessId: company, usuarioId: people.owner.id };
    const supplier = await prisma.proveedor.create({
      data: { businessId: company, nombre: 'Distribuidora Sur', cuit: '30712345678' },
    });
    const purchase = await prisma.compra.create({
      data: {
        ...buyer,
        proveedorId: supplier.id,
        estado: 'RECIBIDA',
        total: 800,
        saldo: 800,
        numero: 1,
      },
    });
    await prisma.compraItem.create({
      data: {
        businessId: company,
        compraId: purchase.id,
        productoId: fernet,
        cantidadPedida: 8,
        cantidadRecibida: 8,
        costoUnitario: 100,
      },
    });
    const invoice = await prisma.documentoProveedor.create({
      data: {
        ...buyer,
        proveedorId: supplier.id,
        tipo: 'FACTURA',
        letra: 'A',
        puntoVenta: 8,
        numero: 10294,
        fecha: new Date(Date.now() - 20 * DAY),
        vencimiento: new Date(Date.now() - 5 * DAY),
        importe: 800,
      },
    });
    await prisma.documentoProveedorCompra.create({
      data: {
        businessId: company,
        documentoId: invoice.id,
        compraId: purchase.id,
        importeAplicado: 800,
        cubre: 800,
        ajuste: 0,
      },
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const where = { businessId: { in: [company, other].filter(Boolean) } };
    await prisma.pago.deleteMany({ where });
    await prisma.ventaItem.deleteMany({ where });
    await prisma.venta.deleteMany({ where });
    await prisma.cliente.deleteMany({ where });
    await prisma.documentoProveedorCompra.deleteMany({ where });
    await prisma.documentoProveedor.deleteMany({ where });
    await prisma.compraItem.deleteMany({ where });
    await prisma.compra.deleteMany({ where });
    await prisma.proveedor.deleteMany({ where });
    await prisma.producto.deleteMany({ where });
    await prisma.subtipo.deleteMany({ where });
    await prisma.tipo.deleteMany({ where });
    await prisma.subfamilia.deleteMany({ where });
    await prisma.familia.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    const usuarioId = { in: Object.values(people).map((p) => p.id) };
    await prisma.user.deleteMany({ where: { usuarioId } });
    await prisma.usuario.deleteMany({ where });
    await prisma.empresa.deleteMany({ where: { id: where.businessId } });
    await prisma.$disconnect();
  });

  it('history: the cards, the options of its own Business and the newest first', async () => {
    const all = await found('/ventas/buscar');
    expect(all).toMatchObject({
      total: 5,
      pagina: 1,
      paginas: 1,
      tarjetas: { todas: 5, hoy: 4, sinCobrar: 1, parcial: 1 },
    });
    expect(all.filas).toHaveLength(5);
    expect(Number(all.filas[4].total)).toBe(5000);
    expect(counts(all.opciones.cobro)).toEqual({
      'Sin cobrar': 1,
      'Cobro parcial': 1,
      Cobrada: 2,
    });
    expect(counts(all.opciones.medio)).toEqual({
      Efectivo: 2,
      Transferencia: 1,
      'QR / billetera': 1,
      'Sin pagos': 2,
    });
    expect(counts(all.opciones.cliente)).toEqual({ 'María Gómez': 2, 'Consumidor final': 3 });
    expect(counts(all.opciones.vendedor)).toEqual({ owner: 3, seller: 2 });
    expect(counts(all.opciones.producto)).toEqual({ 'Coca-Cola 2,25 l': 4, 'Fernet 750': 2 });
    expect(all.opciones.cliente.at(-1).etiqueta).toBe('Consumidor final');
  });

  it('history: every word is looked for in the sale, with slips', async () => {
    const totals = async (query: string) =>
      (await found(`/ventas/buscar?${query}`)).filas.map((v: { total: string }) => Number(v.total));
    expect(await totals('q=maria fernet')).toEqual([3000]);
    expect(await totals('q=koka seller')).toEqual([2000]);
    expect(await totals('q=%2300000002')).toEqual([2000]);
    expect(await totals('q=zzzz')).toEqual([]);
    expect(await totals(`producto=${fernet}&orden=total-desc`)).toEqual([3000, 2000]);
    expect(await totals('periodo=30d&orden=total-asc')).toEqual([1000, 2000, 3000, 4000]);
    expect(await totals('importe_min=2500&importe_max=4500&orden=viejos')).toEqual([3000, 4000]);
    expect(await totals('estado=ANULADA')).toEqual([4000]);
  });

  it('history: an option counts what choosing it would leave; a page too far is the last one', async () => {
    const one = await found('/ventas/buscar?cobro=COBRADA&medio=efectivo&pagina=99');
    expect(one).toMatchObject({ total: 1, pagina: 1 });
    expect(one.filas).toHaveLength(1);
    expect(counts(one.opciones.medio)).toEqual({ Efectivo: 1, 'QR / billetera': 1 });
    expect(counts(one.opciones.cobro)).toEqual({ Cobrada: 1, 'Cobro parcial': 1 });
  });

  it('history: what is typed is only ever a value', async () => {
    const text = encodeURIComponent('\'; DROP TABLE "Venta"; --');
    expect((await found(`/ventas/buscar?q=${text}&orden=${text}&vendedor=${text}`)).total).toBe(0);
    expect((await found(`/ventas/buscar?cliente=${people.stranger.id}`)).total).toBe(0);
    expect((await found('/ventas/buscar', 'stranger')).total).toBe(1);
  });

  it('the lists of Compras answer with the same shape, each Business only its own', async () => {
    const purchases = await found('/compras/buscar?q=fernet&pago=impaga');
    expect(purchases.filas).toMatchObject([
      { proveedor: 'Distribuidora Sur', saldo: 800, documentos: ['Factura A 0008-00010294'] },
    ]);
    const suppliers = await found('/proveedores/buscar?q=30-71234567-8');
    expect(suppliers.filas).toMatchObject([{ nombre: 'Distribuidora Sur', debe: 800, compras: 1 }]);
    const documents = await found('/compras/documentos/buscar?vencimiento=VENCIDO&q=10294');
    expect(documents.filas).toMatchObject([{ etiqueta: 'Factura A 0008-00010294', debe: true }]);
    const owed = await found('/compras/a-pagar/buscar?q=sur');
    expect(owed).toMatchObject({ total: 1, suma: 800, tarjetas: { vencido: 800 } });
    for (const path of ['compras', 'proveedores', 'compras/documentos', 'compras/a-pagar']) {
      expect((await found(`/${path}/buscar`, 'stranger')).total).toBe(0);
      // Who sells does not see what is bought.
      await get('seller', `/${path}/buscar`).expect(403);
      await request(BASE).get(`/${path}/buscar`).expect(401);
    }
  });

  it('counter: the same rules, a whole code alone, and a change is seen at once', async () => {
    const names = async (search: string) =>
      (await found(`/ventas/productos?search=${encodeURIComponent(search)}`, 'seller')).map(
        (p: { nombre: string }) => p.nombre,
      );
    expect(await names('koka')).toEqual(['Coca-Cola 2,25 l']);
    expect(await names('bebidas')).toEqual(['Coca-Cola 2,25 l', 'Fernet 750']);
    expect(await names('marca unica fernet')).toEqual(['Fernet 750']);
    expect(await names('7790895000997')).toEqual(['Coca-Cola 2,25 l']);
    await prisma.producto.update({ where: { id: fernet }, data: { nombre: 'Aperitivo 750' } });
    expect(await names('aperitivo')).toEqual(['Aperitivo 750']);
    await prisma.producto.update({ where: { id: fernet }, data: { activo: false } });
    expect(await names('aperitivo')).toEqual([]);
  });

  // Last: from here on the Business has two branches.
  it('history: a person limited to a branch sees and counts only its sales', async () => {
    const main = await prisma.sucursal.findFirstOrThrow({
      where: { businessId: company, principal: true },
    });
    const centro = await prisma.sucursal.create({
      data: { businessId: company, codigo: 'CENTRO', nombre: 'Centro' },
    });
    const before = await found('/ventas/buscar');
    await prisma.venta.create({
      data: {
        businessId: company,
        usuarioId: people.owner.id,
        canal: 'presencial',
        total: 7000,
        sucursalId: centro.id,
        VentaItem: {
          create: { productoId: fernet, cantidad: 1, precioUnitario: 7000 },
        },
      },
    });
    const member = await prisma.membership.findFirstOrThrow({
      where: { businessId: company, role: 'VENDEDOR' },
    });
    await prisma.membership.update({
      where: { id: member.id },
      data: { todasLasSucursales: false },
    });
    await prisma.membershipSucursal.create({
      data: { businessId: company, membershipId: member.id, sucursalId: main.id },
    });

    const seller = await found('/ventas/buscar', 'seller');
    expect(seller.total).toBe(before.total);
    expect(seller.tarjetas).toEqual(before.tarjetas);
    expect(counts(seller.opciones.producto)).toEqual(counts(before.opciones.producto));
    expect((await found('/ventas/buscar?importe_min=7000', 'seller')).total).toBe(0);
    expect((await found('/ventas/buscar')).total).toBe(before.total + 1);
  });
});
