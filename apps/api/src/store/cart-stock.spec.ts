import { fitToStock } from './cart-stock';

const line = (extra: Partial<Parameters<typeof fitToStock>[0][number]> = {}) => ({
  productoId: 'agua',
  presentacionId: null,
  unidadBase: 'UNIDAD' as const,
  cantidad: 1,
  factor: 1,
  stock: 5,
  sold: true,
  ...extra,
});

describe('fitToStock', () => {
  it('leaves alone what fits and brings down to what is left what does not', () => {
    expect(fitToStock([line({ cantidad: 5 }), line({ productoId: 'pan', cantidad: 9 })])).toEqual([
      { cantidad: 5, estado: 'OK' },
      { cantidad: 5, estado: 'OK' },
    ]);
  });

  it('counts together the unit and the pack of the same product, in the order they come', () => {
    const pack = line({ presentacionId: 'x6', factor: 6, cantidad: 3, stock: 14 });
    expect(fitToStock([line({ cantidad: 2, stock: 14 }), pack])).toEqual([
      { cantidad: 2, estado: 'OK' },
      { cantidad: 2, estado: 'OK' },
    ]);
    expect(fitToStock([line({ cantidad: 9, stock: 14 }), pack])).toEqual([
      { cantidad: 9, estado: 'OK' },
      { cantidad: 3, estado: 'SIN_STOCK' },
    ]);
  });

  it('keeps in the cart what is out of stock or no longer sold, saying which', () => {
    expect(
      fitToStock([line({ cantidad: 2, stock: 0 }), line({ cantidad: 4, sold: false })]),
    ).toEqual([
      { cantidad: 2, estado: 'SIN_STOCK' },
      { cantidad: 4, estado: 'NO_SE_VENDE' },
    ]);
  });

  it('sells by parts only what is weighed or measured', () => {
    const cheese = { unidadBase: 'KILOGRAMO' as const, cantidad: 0.75 };
    expect(fitToStock([line({ ...cheese, stock: 2 })])[0].cantidad).toBe(0.75);
    expect(fitToStock([line({ ...cheese, stock: 0.2999 })])[0].cantidad).toBe(0.299);
    // A whole kilo asked for is a whole kilo: with less than that there is none.
    expect(fitToStock([line({ ...cheese, cantidad: 1, stock: 0.5 })])[0].estado).toBe('SIN_STOCK');
    expect(fitToStock([line({ cantidad: 2.7 }), line({ cantidad: 0.4 })])).toEqual([
      { cantidad: 2, estado: 'OK' },
      { cantidad: 1, estado: 'OK' },
    ]);
  });

  it('is not misled by the tails of adding decimals', () => {
    // 0,1 + 0,2 kg in two batches.
    expect(
      fitToStock([line({ unidadBase: 'KILOGRAMO', cantidad: 0.3, stock: 0.1 + 0.2 })])[0],
    ).toEqual({ cantidad: 0.3, estado: 'OK' });
    expect(fitToStock([line({ cantidad: 3, stock: 2.9999999999999996 })])[0].cantidad).toBe(3);
  });
});
