import { Prisma } from '@prisma/client';
import {
  applyCombos,
  comboPrice,
  comboVigencia,
  comboWindow,
  combosInStock,
  savedPercent,
  separateTotal,
  splitComboPrice,
  type ComboInForce,
} from './combo-price';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
/** Base units or prices by product. */
const byProduct = (values: Record<string, Prisma.Decimal.Value>) =>
  new Map(Object.entries(values).map(([id, v]) => [id, D(v)]));
const SPEED = 'speed';
const VODKA = 'vodka';
const COCA = 'coca';

// 3 Speed at $2.500 + 1 vodka at $5.100: $12.600 by themselves (SSD §14, CU-COMBO-01).
const speedVodka = [
  { productoId: SPEED, cantidad: D(3), precioLista: D('2500') },
  { productoId: VODKA, cantidad: D(1), precioLista: D('5100') },
];

const lineTotal = (lines: ReturnType<typeof splitComboPrice>) =>
  lines.reduce((sum, l) => sum.plus(l.precioUnitario.times(l.cantidad)), D(0));

describe('combo price (SSD-CAT-COMBO-001)', () => {
  it('adds the list prices of its products (BR-COMBO-003)', () => {
    expect(separateTotal(speedVodka).toFixed(2)).toBe('12600.00');
  });

  it('takes the total price, or the percent off the list total (BR-COMBO-004)', () => {
    const byTotal = { tipo: 'PRECIO' as const, precio: D('10900'), descuentoPorcentaje: null };
    const byPercent = { tipo: 'PORCENTAJE' as const, precio: null, descuentoPorcentaje: D(15) };
    expect(comboPrice(byTotal, D('12600')).toFixed(2)).toBe('10900.00');
    expect(comboPrice(byPercent, D('12600')).toFixed(2)).toBe('10710.00');
  });

  it('says how much the customer saves, with one decimal', () => {
    expect(savedPercent(D('10900'), D('12600'))).toBe(13.5);
    expect(savedPercent(D('13000'), D('12600'))).toBe(0);
  });

  it('counts the combos today stock completes (BR-COMBO-008)', () => {
    const parts = speedVodka.map(({ productoId, cantidad }) => ({ productoId, cantidad }));
    expect(combosInStock(parts, new Map(Object.entries({ [SPEED]: 10, [VODKA]: 5 })))).toBe(3);
    expect(combosInStock(parts, new Map(Object.entries({ [SPEED]: 10 })))).toBe(0);
  });

  describe('sharing the price among its units (BR-COMBO-012)', () => {
    it('adds up to the combo price exactly, in proportion to the list price', () => {
      const lines = splitComboPrice(D('10900'), speedVodka);
      expect(lineTotal(lines).toFixed(2)).toBe('10900.00');
      const speed = lines.filter((l) => l.productoId === SPEED);
      const units = speed.reduce((sum, l) => sum.plus(l.cantidad), D(0));
      expect(units.toNumber()).toBe(3);
    });

    it('splits a product in two lines when its share does not divide evenly', () => {
      const lines = splitComboPrice(D('100.00'), [
        { productoId: 'a', cantidad: D(3), precioLista: D(1) },
      ]);
      expect(lines.map((l) => [l.cantidad.toNumber(), l.precioUnitario.toFixed(2)])).toEqual([
        [1, '33.34'],
        [2, '33.33'],
      ]);
      expect(lineTotal(lines).toFixed(2)).toBe('100.00');
    });

    it('is exact for many odd prices', () => {
      for (const price of ['999.99', '1000.01', '7.77', '12345.67']) {
        const lines = splitComboPrice(D(price), [
          { productoId: 'a', cantidad: D(7), precioLista: D('3.33') },
          { productoId: 'b', cantidad: D(2), precioLista: D('19.90') },
          { productoId: 'c', cantidad: D(1), precioLista: D('0.99') },
        ]);
        expect(lineTotal(lines).toFixed(2)).toBe(D(price).toFixed(2));
      }
    });

    it('shares by units when every product is free', () => {
      const lines = splitComboPrice(D('10'), [
        { productoId: 'a', cantidad: D(1), precioLista: D(0) },
        { productoId: 'b', cantidad: D(1), precioLista: D(0) },
      ]);
      expect(lines.map((l) => l.precioUnitario.toFixed(2))).toEqual(['5.00', '5.00']);
    });
  });

  describe('completing combos in an order (BR-COMBO-010/011)', () => {
    const combo: ComboInForce = {
      id: 'c1',
      nombre: 'Speed + vodka',
      precio: D('10900'),
      componentes: speedVodka,
    };
    const loose = byProduct({ [SPEED]: '2500', [VODKA]: '5100', [COCA]: '1800' });

    it('makes as many combos as the units allow and leaves the rest loose', () => {
      const { applied, left } = applyCombos([combo], byProduct({ [SPEED]: 7, [VODKA]: 2 }), loose);
      expect(applied.map((a) => [a.combo.id, a.veces, a.ahorro.toFixed(2)])).toEqual([
        ['c1', 2, '3400.00'],
      ]);
      expect(left.get(SPEED)?.toNumber()).toBe(1);
      expect(left.get(VODKA)?.toNumber()).toBe(0);
    });

    it('does not make a combo the order does not complete', () => {
      const { applied } = applyCombos([combo], byProduct({ [SPEED]: 2, [VODKA]: 1 }), loose);
      expect(applied).toEqual([]);
    });

    it('skips a combo that is not cheaper than its products loose (an offer already won)', () => {
      const cheaper = byProduct({ [SPEED]: '2000', [VODKA]: '4500' });
      const { applied } = applyCombos([combo], byProduct({ [SPEED]: 3, [VODKA]: 1 }), cheaper);
      expect(applied).toEqual([]);
    });

    it('gives the shared product to the combo that saves the most', () => {
      const other: ComboInForce = {
        id: 'c2',
        nombre: 'Vodka + coca',
        precio: D('5900'),
        componentes: [
          { productoId: VODKA, cantidad: D(1), precioLista: D('5100') },
          { productoId: COCA, cantidad: D(1), precioLista: D('1800') },
        ],
      };
      const { applied } = applyCombos(
        [other, combo],
        byProduct({ [SPEED]: 3, [VODKA]: 1, [COCA]: 1 }),
        loose,
      );
      // c1 saves 1.700, c2 saves 1.000: the vodka goes to c1.
      expect(applied.map((a) => a.combo.id)).toEqual(['c1']);
    });
  });

  it('reads its days like an offer and says where it stands (BR-COMBO-007)', () => {
    const { desde, hasta } = comboWindow('2027-01-02', '2027-01-03');
    expect(desde?.toISOString()).toBe('2027-01-02T03:00:00.000Z');
    expect(hasta?.toISOString()).toBe('2027-01-04T03:00:00.000Z');
    expect(comboWindow(null, null)).toEqual({ desde: null, hasta: null });
    const now = new Date('2027-01-01T12:00:00Z');
    expect(comboVigencia({ estado: 'ACTIVO', desde, hasta }, now)).toBe('programado');
    expect(comboVigencia({ estado: 'ACTIVO', desde: null, hasta: null }, now)).toBe('rige');
    expect(comboVigencia({ estado: 'PAUSADO', desde: null, hasta: null }, now)).toBe('pausado');
    const ended = new Date('2027-01-01T00:00:00Z');
    expect(comboVigencia({ estado: 'ACTIVO', desde: null, hasta: ended }, now)).toBe('vencido');
  });
});
