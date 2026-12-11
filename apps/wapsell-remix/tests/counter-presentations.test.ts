import { describe, expect, it } from 'vitest';
import { addLine, canAddOne, parseSaleLines, quotedLine, saleItemsJson, type SearchProduct } from '../app/utils/sales';
import { purchaseItemsFrom } from '../app/utils/inventory';

const water: SearchProduct = {
  id: 'p1',
  nombre: 'Agua',
  codigoInterno: 'A1',
  precioMinorista: '10.00',
  precioVenta: '10.00',
  unidadBase: 'UNIDAD',
  stockDisponible: 14,
};
const pack = { id: 'pk', nombre: 'Pack x6', factor: 6, codigoBarras: null, precioVenta: '60.00' };

describe('counter with presentations (F1d)', () => {
  it('a pack is its own line and needs its whole factor in stock', () => {
    let lines = addLine([], water, pack);
    lines = addLine(lines, water, pack);
    // 12 of 14 units taken: a third pack does not fit, one more bottle does.
    lines = addLine(lines, water, pack);
    lines = addLine(lines, water);
    expect(lines.map((l) => [l.presentacion ?? null, l.cantidad])).toEqual([
      ['Pack x6', 2],
      [null, 1],
    ]);
    expect(canAddOne(lines, lines[0])).toBe(false);
    expect(canAddOne(lines, lines[1])).toBe(true);
    expect(JSON.parse(saleItemsJson(lines))).toEqual([
      { productoId: 'p1', nombre: 'Agua', cantidad: 2, presentacionId: 'pk' },
      { productoId: 'p1', nombre: 'Agua', cantidad: 1 },
    ]);
    expect(parseSaleLines(saleItemsJson(lines))).toEqual([
      { productoId: 'p1', cantidad: 2, presentacionId: 'pk' },
      { productoId: 'p1', cantidad: 1 },
    ]);
  });

  it('matches the quote of a pack line by presentation and packs', () => {
    const [line] = addLine([], water, pack);
    const quote = [
      { productoId: 'p1', cantidad: '1', subtotal: '10.00' },
      { productoId: 'p1', cantidad: '6', subtotal: '54.00', presentacionId: 'pk', cantidadPresentacion: '1', origenPrecio: 'OFERTA' },
    ];
    expect(quotedLine(line, quote)).toEqual({ unit: 54, total: 54, reason: 'Oferta' });
  });
});

describe('purchase rows with presentations (F1d)', () => {
  const form = (rows: Array<[string, string, string, string]>) => {
    const f = new FormData();
    for (const [p, pres, q, c] of rows) {
      f.append('productoId', p);
      f.append('presentacionId', pres);
      f.append('cantidad', q);
      f.append('costo', c);
    }
    return f;
  };
  it('sends the presentation and lets the same product come by unit and by box', () => {
    const parsed = purchaseItemsFrom(form([['p1', 'bx', '2', '1200'], ['p1', '', '3', '100']]));
    expect(parsed).toEqual({
      ok: true,
      items: [
        { productoId: 'p1', cantidadPedida: 2, costoUnitario: 1200, presentacionId: 'bx' },
        { productoId: 'p1', cantidadPedida: 3, costoUnitario: 100 },
      ],
    });
    expect(purchaseItemsFrom(form([['p1', 'bx', '2', '1'], ['p1', 'bx', '1', '1']])).ok).toBe(false);
  });
});
