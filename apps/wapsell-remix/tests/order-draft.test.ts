import { describe, expect, it } from 'vitest';
import { draftLines, draftSavings, type CartLine, type StoreProduct } from '~/utils/store';

const product = (over: Partial<StoreProduct>): StoreProduct => ({
  productoId: 'p1',
  nombre: 'Fernet 750',
  precio: '9000',
  disponible: true,
  stockTotal: 20,
  ...over,
});
const line = (over: Partial<CartLine> = {}): CartLine => ({ productoId: 'p1', nombre: 'Fernet 750', precio: '9000', cantidad: 2, ...over });

describe('P04-V03 order draft', () => {
  it('adds photo, line amount and no notice when there is plenty', () => {
    const [d] = draftLines([line()], [product({ foto: 'f1' })]);
    expect(d).toMatchObject({ foto: 'f1', importe: 18000, aviso: null, antes: null, stock: 20 });
  });

  it('warns when few are left and when it asks for more than there is', () => {
    expect(draftLines([line({ cantidad: 1 })], [product({ stockTotal: 3 })])[0].aviso).toBe('Quedan 3');
    expect(draftLines([line({ cantidad: 1 })], [product({ stockTotal: 1 })])[0].aviso).toBe('Queda 1');
    expect(draftLines([line({ cantidad: 4 })], [product({ stockTotal: 3 })])[0].aviso).toBe('Sin stock suficiente');
    expect(draftLines([line()], [product({ disponible: false })])[0].aviso).toBe('Sin stock suficiente');
  });

  it('keeps a product that is not on screen with its saved name and price', () => {
    const [d] = draftLines([line({ productoId: 'x' })], [product({})]);
    expect(d).toMatchObject({ foto: null, stock: null, aviso: null, importe: 18000 });
  });

  it('adds up what the discounts save', () => {
    const lines = draftLines([line(), line({ productoId: 'p2', precio: '100', cantidad: 1 })], [
      product({ precioSinDescuento: '10000' }),
      product({ productoId: 'p2', precio: '100', precioSinDescuento: '100' }),
    ]);
    expect(lines[0].antes).toBe(10000);
    expect(lines[1].antes).toBeNull();
    expect(draftSavings(lines)).toBe(2000);
  });
});
