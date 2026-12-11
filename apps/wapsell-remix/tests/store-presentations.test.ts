import { describe, expect, it } from 'vitest';
import { addToCart, draftLines, lineKey, linesFromServer, mergeCarts, parseItems, setQuantity, type StoreProduct } from '../app/utils/store';

const bottle: StoreProduct = { productoId: 'p1', nombre: 'Agua', precio: '10.00', disponible: true, stockTotal: 20 };
const pack = { presentacionId: 'pk', nombre: 'Pack x6', factor: 6, precio: '60.00', disponible: true };

describe('cart with presentations (F1d)', () => {
  it('keeps the unit and the pack as two lines and caps packs by the units left', () => {
    let cart = addToCart([], bottle);
    cart = addToCart(cart, bottle, pack);
    cart = addToCart(cart, bottle, pack);
    cart = addToCart(cart, bottle, pack);
    // 1 + 18 units; a fourth pack (24) would pass the 20 in stock.
    cart = addToCart(cart, bottle, pack);
    expect(cart.map((l) => [lineKey(l), l.cantidad, l.precio])).toEqual([
      ['p1|', 1, '10.00'],
      ['p1|pk', 3, '60.00'],
    ]);
    expect(setQuantity(cart, 'p1|pk', 0).map(lineKey)).toEqual(['p1|']);
  });

  it('warns when all the lines of a product together pass its stock', () => {
    const lines = [
      { productoId: 'p1', nombre: 'Agua', precio: '10.00', cantidad: 9 },
      { productoId: 'p1', nombre: 'Agua', precio: '60.00', cantidad: 2, presentacionId: 'pk', presentacion: 'Pack x6', factor: 6 },
    ];
    expect(draftLines(lines, [bottle]).map((l) => l.aviso)).toEqual(['Sin stock suficiente', 'Sin stock suficiente']);
  });

  it('reads a server pack line in packs and merges by product and presentation', () => {
    const server = linesFromServer({
      id: 'c',
      CartItem: [{ productoId: 'p1', cantidad: '12', presentacionId: 'pk', presentacion: 'Pack x6', cantidadPresentacion: 2, precio: '60.00' }],
    });
    expect(server[0]).toMatchObject({ cantidad: 2, factor: 6, presentacion: 'Pack x6' });
    expect(mergeCarts([{ productoId: 'p1', nombre: 'Agua', precio: '10.00', cantidad: 1 }], server)).toHaveLength(2);
  });

  it('parses the presentation of an item and refuses a malformed one', () => {
    expect(parseItems(JSON.stringify([{ productoId: 'p1', cantidad: 2, presentacionId: 'pk' }]))).toEqual([{ productoId: 'p1', cantidad: 2, presentacionId: 'pk' }]);
    expect(parseItems(JSON.stringify([{ productoId: 'p1', cantidad: 2, presentacionId: 5 }]))).toBeNull();
  });
});
