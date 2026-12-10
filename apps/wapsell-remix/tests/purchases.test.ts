import { describe, expect, it } from 'vitest';
import { itemsSummary, orderLink, productLink } from '../app/utils/purchases';

describe('purchases (I05)', () => {
  it('sends «Repetir» to the product page today, never to an old cart', () => {
    expect(productLink({ productoId: 'p1', tienda: { slug: 'almacen', nombre: 'A' } })).toBe('/tienda/almacen/producto/p1');
    expect(orderLink({ id: 'o1', tienda: { slug: 'almacen', nombre: 'A' } })).toBe('/tienda/almacen/pedido/o1');
  });
  it('summarizes the items of an order', () => {
    expect(itemsSummary({ items: [{ producto: 'Pan', cantidad: '1' }, { producto: 'Leche', cantidad: '2' }], cantidadItems: 5 })).toBe('Pan, Leche y 3 más');
    expect(itemsSummary({ items: [{ producto: 'Pan', cantidad: '1' }], cantidadItems: 1 })).toBe('Pan');
  });
});
