import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CartLineToday, CartPick } from '../store/store-catalog.service';
import { BuyerCartService } from './buyer-cart.service';

/** Two stores: the buyer is a wholesale customer of «almacen» and has never bought in «kiosco». */
function setup({
  online = true,
  paused = false,
  blocked = [] as string[],
  transferencia = {} as object,
} = {}) {
  const businesses: Record<string, { id: string; nombre: string }> = {
    almacen: { id: 'b-almacen', nombre: 'Almacén' },
    kiosco: { id: 'b-kiosco', nombre: 'Kiosco' },
  };
  const read: Array<{ businessId: string; picks: CartPick[]; options: object }> = [];
  const saved: Array<{ customerId: string; businessId: string; lines: CartLineToday[] }> = [];
  const forCompany = (businessId: string) => ({
    empresa: {
      findUniqueOrThrow: () => {
        const [slug, { nombre }] = Object.entries(businesses).find(
          ([, b]) => b.id === businessId,
        ) as [string, { nombre: string }];
        return Promise.resolve({
          nombre,
          slug,
          configuracion: { envios: { envio: true, retiro: true }, transferencia },
          createdAt: new Date(),
          cuitEstado: null,
          cuitExento: false,
          pedidosPausadosHasta: paused ? new Date(Date.now() + 3_600_000) : null,
        });
      },
    },
  });
  const catalog = {
    cartLines: (businessId: string, picks: CartPick[], options: object) => {
      read.push({ businessId, picks, options });
      return Promise.resolve(
        picks.map((pick) => ({
          ...pick,
          nombre: pick.productoId,
          estado: pick.productoId === 'viejo' ? 'NO_SE_VENDE' : 'OK',
        })),
      );
    },
  };
  const buyers = {
    storeAccounts: () =>
      Promise.resolve([
        {
          clienteId: 'c-1',
          businessId: 'b-almacen',
          slug: 'almacen',
          esMayorista: true,
          carrito: [
            {
              productoId: 'agua',
              presentacionId: 'x6',
              cantidad: new Prisma.Decimal(12),
              factor: new Prisma.Decimal(6),
            },
          ],
        },
        {
          clienteId: 'c-2',
          businessId: 'b-libreria',
          slug: 'libreria',
          esMayorista: false,
          carrito: [],
        },
      ]),
  };
  const context = {
    resolveForAnonymous: (slug: string) => {
      if (slug === 'caida') return Promise.reject(new Error('sin base de datos'));
      const business = businesses[slug];
      return business
        ? Promise.resolve({ businessId: business.id })
        : Promise.reject(new NotFoundException());
    },
  };
  const service = new BuyerCartService(
    { forCompany } as never,
    context as never,
    buyers as never,
    catalog as never,
    {
      setItems: (customerId: string, businessId: string, lines: CartLineToday[]) => {
        saved.push({ customerId, businessId, lines });
        return Promise.resolve();
      },
    } as never,
    { takesOnlinePayments: () => Promise.resolve(online) } as never,
    { hiddenFrom: () => Promise.resolve(new Set(blocked)) } as never,
  );
  return { service, read, saved };
}

const item = (productoId: string, cantidad = 1, presentacionId?: string) => ({
  productoId,
  cantidad,
  presentacionId,
});

describe('BuyerCartService (OR-B4-063)', () => {
  it('prices what a phone holds, joining repeated lines, and saves nothing', async () => {
    const { service, read, saved } = setup();
    const tiendas = await service.price([
      { slug: 'kiosco', items: [item('chicle'), item('agua', 1, 'x6'), item('chicle', 2)] },
      { slug: 'cerrado-para-siempre', items: [item('pan')] },
    ]);
    expect(tiendas).toHaveLength(1);
    expect(tiendas[0]).toMatchObject({
      nombre: 'Kiosco',
      slug: 'kiosco',
      guardado: false,
      noCobra: null,
      // Delivery needs the store's pin on the map, and this one has none.
      entrega: { envio: false, retiro: true },
    });
    expect(read).toEqual([
      {
        businessId: 'b-kiosco',
        picks: [
          { productoId: 'chicle', presentacionId: null, cantidad: 3 },
          { productoId: 'agua', presentacionId: 'x6', cantidad: 1 },
        ],
        options: { publicOnly: true },
      },
    ]);
    expect(saved).toEqual([]);
  });

  it('does not take a failure for a store that is gone', async () => {
    const { service } = setup();
    await expect(service.price([{ slug: 'caida', items: [item('pan')] }])).rejects.toThrow(
      'sin base de datos',
    );
  });

  it('says why a store cannot be paid online right now', async () => {
    const ask = async (options: object) =>
      (await setup(options).service.price([{ slug: 'kiosco', items: [item('pan')] }]))[0].noCobra;
    expect(await ask({ online: false })).toContain('todavía no cobra online');
    expect(await ask({ paused: true })).toContain('no está tomando pedidos ahora');
    // D-PAY-22: a store without Mercado Pago that takes transfers can be paid.
    const account = { activo: true, alias: 'kiosco.pagos', titular: 'Kiosco SRL' };
    expect(await ask({ online: false, transferencia: account })).toBeNull();
    expect(await ask({ online: false, transferencia: { ...account, activo: false } })).toContain(
      'todavía no cobra online',
    );
    expect(await ask({ paused: true, transferencia: account })).toContain(
      'no está tomando pedidos',
    );
  });

  it('reads the open carts of the buyer, in packs; an empty one is not shown', async () => {
    const { service, read } = setup();
    const tiendas = await service.saved('buyer-1');
    expect(tiendas).toHaveLength(1);
    expect(tiendas[0]).toMatchObject({ slug: 'almacen', guardado: true });
    expect(read[0]).toMatchObject({
      picks: [{ productoId: 'agua', presentacionId: 'x6', cantidad: 2 }],
      options: { publicOnly: false, wholesale: true },
    });
  });

  it('saves only where the buyer already is a customer, without what is no longer sold', async () => {
    const { service, read, saved } = setup();
    const tiendas = await service.save('buyer-1', [
      { slug: 'almacen', items: [item('agua', 2), item('viejo')] },
      { slug: 'kiosco', items: [item('chicle')] },
      { slug: 'cerrado-para-siempre', items: [item('pan')] },
    ]);
    expect(tiendas.map((t) => [t.slug, t.guardado])).toEqual([
      ['almacen', true],
      ['kiosco', false],
    ]);
    // The line no longer sold is still in the answer, so the screen can say it.
    expect(tiendas[0].lineas.map((l) => l.productoId)).toEqual(['agua', 'viejo']);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ customerId: 'c-1', businessId: 'b-almacen' });
    expect(saved[0].lines.map((l) => l.productoId)).toEqual(['agua']);
    expect(read.map((r) => r.options)).toEqual([
      { publicOnly: false, wholesale: true },
      { publicOnly: true },
    ]);
  });

  it('keeps the cart of a store the buyer blocked, which cannot be paid (OR-B4-065)', async () => {
    const { service } = setup({ blocked: ['almacen', 'kiosco'] });
    const [saved] = await service.saved('comprador');
    expect(saved).toMatchObject({ slug: 'almacen', bloqueada: true });
    expect(saved.noCobra).toBe('Bloqueaste a esta tienda.');
    expect(saved.lineas).toHaveLength(1);
    const [left] = await service.save('comprador', [{ slug: 'kiosco', items: [item('chicle')] }]);
    expect(left).toMatchObject({ slug: 'kiosco', bloqueada: true, guardado: false });
    // A visitor has nobody blocked.
    const [seen] = await service.price([{ slug: 'kiosco', items: [item('chicle')] }]);
    expect(seen).toMatchObject({ bloqueada: false, noCobra: null });
  });
});
