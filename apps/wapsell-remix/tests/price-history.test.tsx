import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PriceHistory } from '../app/components/panel/PriceHistory';
import { priceChangeAuthor, priceChangeText, type PriceHistoryLine } from '../app/utils/price-history';

// SSD-CAT-001 D-CAT-04 A: the price history of a product in the Mercadería editor, read from the audit trail.
const line = (over: Partial<PriceHistoryLine> = {}): PriceHistoryLine => ({
  id: 'a1',
  fecha: '2026-12-20T15:00:00.000Z',
  accion: 'PRODUCTO_PRECIO_CAMBIADO',
  nombre: 'Cambió un precio',
  cambios: [{ campo: 'precioMinorista', antes: 150, despues: 180 }],
  motivo: null,
  persona: { id: 'u1', nombre: 'Ana' },
  ...over,
});

describe('price history helpers', () => {
  it('says what changed, from what to what', () => {
    const text = priceChangeText({ campo: 'precioMinorista', antes: 150, despues: 180 });
    expect(text).toMatch(/^Precio minorista: \$\s?150,00 → \$\s?180,00$/);
  });

  it('a creation shows only the starting value', () => {
    expect(priceChangeText({ campo: 'costo', antes: null, despues: 100 })).toMatch(/^Costo: \$\s?100,00$/);
  });

  it('the discount reads as a percentage, and an emptied value says so', () => {
    expect(priceChangeText({ campo: 'descuentoPorcentaje', antes: 10, despues: null })).toBe('Descuento: 10 % → sin valor');
  });

  it('without a visible name, it does not guess who made the change', () => {
    expect(priceChangeAuthor({ persona: null })).toBe('Otra persona o el sistema');
    expect(priceChangeAuthor({ persona: { id: 'u1', nombre: 'Ana' } })).toBe('Ana');
  });
});

describe('PriceHistory', () => {
  it('lists each change with when, who and why', () => {
    const html = renderToStaticMarkup(<PriceHistory lines={[line({ motivo: 'Compra', persona: null, accion: 'PRODUCTO_COSTO_CAMBIADO', cambios: [{ campo: 'costo', antes: 100, despues: 120 }] })]} />);
    expect(html).toContain('Historial de precios');
    expect(html).toContain('Otra persona o el sistema');
    expect(html).toContain('Compra');
    expect(html).toMatch(/Costo: \$\s?100,00 → \$\s?120,00/);
  });

  it('says when there are no changes yet, and when the history could not be read', () => {
    expect(renderToStaticMarkup(<PriceHistory lines={[]} />)).toContain('todavía no tiene cambios de precio');
    expect(renderToStaticMarkup(<PriceHistory lines={null} />)).toContain('No pudimos traer el historial');
  });
});
