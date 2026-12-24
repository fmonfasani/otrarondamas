import { Prisma } from '@prisma/client';
import { BuyerPurchasesService } from './buyer-purchases.service';

type Where = Record<string, unknown>;
const D = (n: number) => new Prisma.Decimal(n);
const item = (productoId: string, nombre: string, publicado = true) => ({
  productoId,
  cantidad: D(1),
  Producto: { nombre, activo: true, publicado },
});

function fakePrisma() {
  const seen: Array<{ model: string; where: Where }> = [];
  const orders: Record<string, unknown[]> = {
    'c-a': [
      {
        id: 'p3',
        numero: 3,
        estado: 'ENTREGADO',
        total: D(1000),
        costoEnvio: D(200),
        createdAt: new Date('2026-12-09T10:00:00Z'),
        PedidoItem: [item('leche', 'Leche'), item('pan', 'Pan')],
      },
      {
        id: 'p2',
        numero: 2,
        estado: 'CANCELADO',
        total: D(500),
        costoEnvio: D(0),
        createdAt: new Date('2026-12-08T10:00:00Z'),
        PedidoItem: [item('pan', 'Pan')],
      },
      {
        id: 'p1',
        numero: 1,
        estado: 'ENTREGADO',
        total: D(800),
        costoEnvio: D(0),
        createdAt: new Date('2026-12-01T10:00:00Z'),
        PedidoItem: [item('leche', 'Leche', false)],
      },
    ],
    'c-b': [
      {
        id: 'q1',
        numero: 7,
        estado: 'EN_CAMINO',
        total: D(300),
        costoEnvio: D(0),
        createdAt: new Date('2026-12-10T10:00:00Z'),
        PedidoItem: [item('chicle', 'Chicle')],
      },
    ],
  };
  const prisma = {
    cliente: {
      findMany: (args: { where: Where }) => {
        seen.push({ model: 'cliente', where: args.where });
        return Promise.resolve([
          {
            id: 'c-a',
            businessId: 'b-a',
            esMayorista: true,
            Empresa: { nombre: 'Almacén', slug: 'almacen', configuracion: {}, TiendaBloqueada: [] },
          },
          {
            id: 'c-b',
            businessId: 'b-b',
            esMayorista: false,
            Empresa: { nombre: 'Kiosco', slug: 'kiosco', configuracion: {}, TiendaBloqueada: [] },
          },
        ]);
      },
    },
    pedido: {
      findMany: (args: { where: Where & { clienteId: string } }) => {
        seen.push({ model: 'pedido', where: args.where });
        return Promise.resolve(orders[args.where.clienteId] ?? []);
      },
    },
  };
  return { prisma, seen };
}

type Line = { productoId: string; precio: string; foto: string | null; estado: string };
/** What the store answers today for each product; none = it cannot be read. */
function catalogWith(lines?: Line[]) {
  const asked: Array<{ businessId: string; picks: unknown; options: unknown }> = [];
  const cartLines = (businessId: string, picks: unknown, options: unknown) => {
    asked.push({ businessId, picks, options });
    return lines ? Promise.resolve(lines) : Promise.reject(new Error('sin base de datos'));
  };
  return { catalog: { cartLines }, asked };
}
const purchasesOf = (prisma: unknown, catalog: unknown = catalogWith([]).catalog) =>
  new BuyerPurchasesService(prisma as never, catalog as never).purchases('buyer-1');

describe('BuyerPurchasesService (Inicio I05)', () => {
  it('lists recent purchases from every store, newest first, with shipping in the total', async () => {
    const { prisma } = fakePrisma();
    const out = await purchasesOf(prisma);
    expect(out.recientes.map((r) => r.id)).toEqual(['q1', 'p3', 'p2', 'p1']);
    expect(out.recientes[1]).toMatchObject({
      total: '1200.00',
      tienda: { slug: 'almacen' },
      cantidadItems: 2,
    });
  });

  it('counts frequent products only from orders not cancelled, at the price of the day', async () => {
    const { prisma } = fakePrisma();
    const { catalog, asked } = catalogWith([
      { productoId: 'leche', precio: '900.00', foto: 'foto-1', estado: 'OK' },
    ]);
    const out = await purchasesOf(prisma, catalog);
    expect(out.frecuentes).toHaveLength(1);
    expect(out.frecuentes[0]).toMatchObject({
      productoId: 'leche',
      veces: 2,
      tienda: { slug: 'almacen' },
      disponible: true,
      precio: '900.00',
      foto: 'foto-1',
    });
    // Asked only to the store that has them, with this customer's prices.
    expect(asked).toEqual([
      {
        businessId: 'b-a',
        picks: [{ productoId: 'leche', presentacionId: null, cantidad: 1 }],
        options: { publicOnly: true, wholesale: true },
      },
    ]);
  });

  it('a frequent product out of stock or no longer published cannot be bought today', async () => {
    const { prisma } = fakePrisma();
    const { catalog } = catalogWith([
      { productoId: 'leche', precio: '900.00', foto: null, estado: 'SIN_STOCK' },
    ]);
    expect((await purchasesOf(prisma, catalog)).frecuentes[0].disponible).toBe(false);
    expect((await purchasesOf(prisma, catalogWith([]).catalog)).frecuentes[0]).toMatchObject({
      disponible: false,
      precio: null,
    });
  });

  it('keeps the list, without prices, when the store cannot be read', async () => {
    const { prisma } = fakePrisma();
    const out = await purchasesOf(prisma, catalogWith().catalog);
    expect(out.frecuentes[0]).toMatchObject({
      productoId: 'leche',
      disponible: true,
      precio: null,
      foto: null,
    });
  });

  it('pins every order read to that account own business and customer', async () => {
    const { prisma, seen } = fakePrisma();
    await purchasesOf(prisma);
    expect(seen[0]).toMatchObject({ model: 'cliente', where: { compradorId: 'buyer-1' } });
    const reads = seen.filter((s) => s.model === 'pedido').map((s) => s.where);
    expect(reads).toEqual([
      { businessId: 'b-a', clienteId: 'c-a' },
      { businessId: 'b-b', clienteId: 'c-b' },
    ]);
  });
});
