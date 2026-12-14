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
            Empresa: { nombre: 'Almacén', slug: 'almacen', configuracion: {} },
          },
          {
            id: 'c-b',
            businessId: 'b-b',
            Empresa: { nombre: 'Kiosco', slug: 'kiosco', configuracion: {} },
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

describe('BuyerPurchasesService (Inicio I05)', () => {
  it('lists recent purchases from every store, newest first, with shipping in the total', async () => {
    const { prisma } = fakePrisma();
    const out = await new BuyerPurchasesService(prisma as never).purchases('buyer-1');
    expect(out.recientes.map((r) => r.id)).toEqual(['q1', 'p3', 'p2', 'p1']);
    expect(out.recientes[1]).toMatchObject({
      total: '1200.00',
      tienda: { slug: 'almacen' },
      cantidadItems: 2,
    });
  });

  it('counts frequent products only from orders that were not cancelled, and keeps availability', async () => {
    const { prisma } = fakePrisma();
    const out = await new BuyerPurchasesService(prisma as never).purchases('buyer-1');
    expect(out.frecuentes).toHaveLength(1);
    expect(out.frecuentes[0]).toMatchObject({
      productoId: 'leche',
      veces: 2,
      tienda: { slug: 'almacen' },
      disponible: true,
    });
  });

  it('pins every order read to that account own business and customer', async () => {
    const { prisma, seen } = fakePrisma();
    await new BuyerPurchasesService(prisma as never).purchases('buyer-1');
    expect(seen[0]).toMatchObject({ model: 'cliente', where: { compradorId: 'buyer-1' } });
    const reads = seen.filter((s) => s.model === 'pedido').map((s) => s.where);
    expect(reads).toEqual([
      { businessId: 'b-a', clienteId: 'c-a' },
      { businessId: 'b-b', clienteId: 'c-b' },
    ]);
  });
});
