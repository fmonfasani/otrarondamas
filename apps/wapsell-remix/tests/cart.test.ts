import { describe, expect, it } from 'vitest';
import {
  byName,
  deliveryText,
  groupOf,
  groupToday,
  groupTotal,
  lineKept,
  lineNotice,
  lineShown,
  payable,
  payHref,
  readPicks,
  roomFor,
  type CartLineToday,
  type CartStoreToday,
} from '~/utils/cart';
import { linesFromServer, mergeCarts } from '~/utils/store';

const UUID = '0b5c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
const PACK = '1b5c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';

const line = (extra: Partial<CartLineToday> = {}): CartLineToday => ({
  productoId: 'agua',
  presentacionId: null,
  cantidad: 2,
  nombre: 'Agua',
  presentacion: null,
  unidadBase: 'UNIDAD',
  factor: 1,
  foto: 'f1',
  precio: '100.00',
  precioSinDescuento: null,
  stock: 40,
  estado: 'OK',
  ...extra,
});
const store = (extra: Partial<CartStoreToday> = {}): CartStoreToday => ({
  nombre: 'Kiosco 24',
  slug: 'kiosco',
  marca: { logo: { tipo: 'INICIALES' }, paleta: {} } as unknown as CartStoreToday['marca'],
  abiertoAhora: true,
  entrega: { envio: true, retiro: true },
  noCobra: null,
  guardado: true,
  lineas: [line()],
  ...extra,
});

// OR-B4-063 — «Tu carrito», one part for each store.
describe('what a browser asks for', () => {
  it('sends the API only what it can take, and never a price', () => {
    const items = [
      { productoId: UUID, cantidad: 2, precio: '1' },
      { productoId: UUID, presentacionId: PACK, cantidad: 0.33349 },
      { productoId: UUID, presentacionId: null, cantidad: 1 },
      { productoId: 'p1', cantidad: 1 },
      { productoId: UUID, presentacionId: 'pack', cantidad: 1 },
      { productoId: UUID, cantidad: 0 },
      { productoId: UUID, cantidad: '2' },
      { productoId: UUID, cantidad: 100_001 },
      { productoId: UUID, cantidad: 0.0001 },
      null,
      'x',
    ];
    expect(readPicks({ tiendas: [{ slug: 'kiosco', items }] })).toEqual([
      {
        slug: 'kiosco',
        items: [
          { productoId: UUID, cantidad: 2 },
          { productoId: UUID, presentacionId: PACK, cantidad: 0.333 },
          { productoId: UUID, cantidad: 1 },
        ],
      },
    ]);
  });

  it('keeps an emptied store, which is how its cart is emptied, and refuses what is not a cart', () => {
    expect(readPicks({ tiendas: [{ slug: 'kiosco', items: [] }] })).toEqual([{ slug: 'kiosco', items: [] }]);
    for (const nothing of [null, 'x', {}, { tiendas: 'x' }, { tiendas: [null, {}, { slug: 'k' }, { slug: '', items: [] }, { slug: 'x'.repeat(121), items: [] }] }]) {
      expect(readPicks(nothing)).toEqual([]);
    }
  });

  it('has a limit of stores and products', () => {
    const many = Array.from({ length: 60 }, () => ({ productoId: UUID, cantidad: 1 }));
    const picks = readPicks({ tiendas: Array.from({ length: 30 }, (_, i) => ({ slug: `t${i}`, items: many })) });
    expect(picks).toHaveLength(20);
    expect(picks[0].items).toHaveLength(50);
  });
});

describe('a store of the cart', () => {
  it('shows what the browser has until the store answers, and goes back the same way', () => {
    const bottles = { productoId: 'agua', nombre: 'Agua', precio: '90.00', cantidad: 2, foto: null, tienda: 'Kiosco 24' };
    const packs = { ...bottles, presentacionId: 'p6', presentacion: 'Pack x6', factor: 6 };
    expect(lineShown(packs)).toMatchObject({ presentacion: 'Pack x6', factor: 6, estado: 'OK' });
    expect(lineKept(lineShown(packs), 'Kiosco 24')).toEqual(packs);
    expect(lineKept(lineShown(bottles), 'Kiosco 24')).toEqual(bottles);
  });

  it('takes the price and the stock of today, and says what changed', () => {
    const asked = { slug: 'kiosco', nombre: 'Kiosco', lineas: [line({ cantidad: 9 }), line({ productoId: 'pan' }), line({ productoId: 'masa' })] };
    const today = groupToday(asked, store({ lineas: [line({ cantidad: 3, stock: 3, precio: '110.00' }), line({ productoId: 'masa', estado: 'SIN_STOCK', stock: 0 })] }));
    expect(today).toMatchObject({ nombre: 'Kiosco 24', cargando: false, hoy: { guardado: true } });
    expect(today.lineas.map((l) => [l.productoId, l.cantidad, l.estado, lineNotice(l)])).toEqual([
      ['agua', 3, 'OK', 'Solo quedan 3'],
      ['pan', 2, 'NO_SE_VENDE', 'Ya no está a la venta'],
      ['masa', 2, 'SIN_STOCK', 'Sin stock'],
    ]);
    expect(groupTotal(today)).toBe(330);
    expect(payable(today)).toBe(false);
  });

  it('keeps on the page a store that left Wapsell, to take it out', () => {
    const gone = groupToday({ slug: 'cerro', nombre: 'Cerró', lineas: [line()] }, null);
    expect(gone).toMatchObject({ nombre: 'Cerró', hoy: null, cargando: false, lineas: [{ estado: 'NO_SE_VENDE' }] });
    expect(payable(gone)).toBe(false);
  });

  it('is paid when the store charges online and everything is on sale', () => {
    const group = groupOf(store());
    expect(payable(group)).toBe(true);
    expect(payable({ ...group, cargando: true })).toBe(false);
    expect(payable({ ...group, lineas: [] })).toBe(false);
    expect(payable(groupOf(store({ noCobra: 'Todavía no cobra online.' })))).toBe(false);
  });

  it('knows how many more fit: a bottle and a pack draw on the same stock', () => {
    const [bottles, packs] = [line({ cantidad: 3, stock: 16 }), line({ presentacionId: 'p6', factor: 6, stock: 16 })];
    expect(roomFor(bottles, [bottles, packs])).toBe(1);
    expect(roomFor(packs, [bottles, packs])).toBe(0);
    expect(roomFor(packs, [packs])).toBe(0);
    expect(roomFor(bottles, [bottles, line({ productoId: 'pan', cantidad: 30 })])).toBe(13);
    // 0,1 + 0,2 is not 0,3 for a computer.
    const [some, more] = [line({ cantidad: 0.1, stock: 1.3 }), line({ presentacionId: 'x', cantidad: 0.2, stock: 1.3 })];
    expect(roomFor(some, [some, more])).toBe(1);
  });

  it('says when few are left, in what the line counts', () => {
    expect(lineNotice(line({ stock: 6 }))).toBeNull();
    expect(lineNotice(line({ stock: 5 }))).toBe('Quedan 5');
    expect(lineNotice(line({ stock: 1, cantidad: 1 }))).toBe('Queda 1');
    expect(lineNotice(line({ stock: 13, factor: 6 }))).toBe('Quedan 2');
    expect(lineNotice({ ...line({ cantidad: 1, stock: 1 }), bajo: true })).toBe('Solo queda 1');
  });

  it('says how it is received, and sorts the stores by name', () => {
    expect([[true, true], [true, false], [false, true], [false, false]].map(([envio, retiro]) => deliveryText({ envio, retiro }))).toEqual([
      'Envío o retiro en el local',
      'Con envío',
      'Retiro en el local',
      null,
    ]);
    const names = ['Zeta', 'Ñandú', 'almacén', 'Óptica'].map((nombre) => groupOf(store({ nombre, slug: nombre })));
    expect(byName(names).map((g) => g.nombre)).toEqual(['almacén', 'Ñandú', 'Óptica', 'Zeta']);
  });

  it('goes to pay with the account, or through signing in', () => {
    expect(payHref('kiosco', true)).toBe('/tienda/kiosco/cuenta/comprador?volver=carrito');
    expect(payHref('kiosco', false)).toBe('/es/auth/login?redirectTo=%2Ftienda%2Fkiosco%2Fcuenta%2Fcomprador%3Fvolver%3Dcarrito');
  });
});

describe('joining this browser and the account', () => {
  const saved = linesFromServer({ id: 'c', CartItem: [{ productoId: 'agua', cantidad: 2, precio: '100' }, { productoId: 'pan', cantidad: 1, precio: '50' }] });

  it('adds what came from a «+», and takes a quantity as the customer left it', () => {
    const plus = { productoId: 'agua', nombre: 'Agua', precio: '100', cantidad: 1, sumar: true };
    expect(mergeCarts([plus], saved).map((l) => [l.productoId, l.cantidad, 'sumar' in l])).toEqual([['agua', 3, false], ['pan', 1, false]]);
    expect(mergeCarts([{ ...plus, sumar: undefined }], saved)[0].cantidad).toBe(1);
    expect(mergeCarts([{ ...plus, productoId: 'masa' }], saved).map((l) => l.productoId)).toEqual(['agua', 'pan', 'masa']);
  });
});
