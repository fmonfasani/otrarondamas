import { describe, expect, it } from 'vitest';
import { customersQuery, kpisOf, pageOf } from '../app/routes/_business.panel.clientes';

// SSD-CUS-001 D-CUS-09 A: the cards and the level filter come from the API, not from the whole list.
describe('Clientes cards and level filter', () => {
  it('reads the cards from GET /clientes/resumen, zero when it did not answer', () => {
    expect(kpisOf({ total: 4, recientes: 2, frecuentes: 1, vip: 1, mayoristas: 1 })).toEqual({
      total: 4,
      recent: 2,
      frequent: 1,
      vip: 1,
      wholesale: 1,
    });
    expect(kpisOf(null)).toEqual({ total: 0, recent: 0, frequent: 0, vip: 0, wholesale: 0 });
  });

  it('sends the level and the search to the API, wholesale included', () => {
    expect(customersQuery('ana', 'MAYORISTA', 3)).toBe('/clientes?pagina=3&porPagina=10&search=ana&nivel=MAYORISTA');
  });

  it('numbers the rows of a page from the API total', () => {
    expect(pageOf(['a', 'b'], 12, 2)).toEqual({ rows: ['a', 'b'], page: 2, pages: 2, total: 12, from: 11, to: 12 });
  });
});
