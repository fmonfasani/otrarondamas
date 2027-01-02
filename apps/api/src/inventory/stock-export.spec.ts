import type { ProductRow } from '../catalog/product-search.service';
import { exportCards, exportColumns, exportRows, levelText } from './stock-export';
import { chosenFilters } from './stock-export.service';

const DAY = 86_400_000;
const NOW = Date.parse('2027-01-02T15:00:00Z');
const row = (id: string, data: Partial<ProductRow> = {}) =>
  ({
    id,
    codigoInterno: `COD-${id}`,
    nombre: `Producto ${id}`,
    familiaId: 'f',
    subfamiliaId: 'general',
    unidadBase: 'UNIDAD',
    stock: 10,
    reservado: 2,
    disponible: 8,
    stockMinimo: 0,
    vencimientos: [],
    ...data,
  }) as ProductRow;
const names = { categoria: new Map([['f', 'Bebidas']]), subcategoria: new Map([['general', '']]) };
const titles = (porLote: boolean, costs: boolean) =>
  exportColumns(porLote, costs).map((c) => c.titulo);

describe('the columns of the stock file (SSD-PINV-001 §24.2)', () => {
  it('leaves the cost out for who may not see it: no column, not even empty (BR-PINV-008)', () => {
    expect(titles(false, false).join()).not.toMatch(/costo|valor/);
    expect(titles(true, false).join()).not.toMatch(/costo|valor/);
    const [without] = exportRows([row('1')], names, {});
    expect(Object.keys(without).join()).not.toMatch(/costo|valor/i);
  });

  it('adds the lot and, with permission, the cost', () => {
    expect(titles(false, true).slice(-2)).toEqual(['costo_promedio', 'valor_stock']);
    expect(titles(true, true).slice(-6)).toEqual([
      'numero_lote',
      'vencimiento',
      'ubicacion',
      'cantidad_lote',
      'costo_promedio',
      'valor_lote',
    ]);
  });
});

describe('the rows', () => {
  it('a product a row, without the noise of the decimals', () => {
    const product = row('1', { stock: 0.1 + 0.2, reservado: 0, disponible: 0.1 + 0.2 });
    expect(exportRows([product], names, { costs: new Map([['1', 100.5]]) })).toMatchObject([
      { categoria: 'Bebidas', subcategoria: '', stock: 0.3, costoPromedio: 100.5, valor: 30.15 },
    ]);
  });

  it('a lot a row, valued by the lot; a product without lots keeps its row', () => {
    const lots = new Map([
      [
        '1',
        [
          {
            numeroLote: 'A',
            vencimiento: new Date('2027-02-01T00:00:00Z'),
            ubicacion: 'Salón',
            cantidad: 4,
          },
          { numeroLote: 'B', vencimiento: null, ubicacion: 'Depósito', cantidad: 6 },
        ],
      ],
    ]);
    const costs = new Map([
      ['1', 10],
      ['2', 5],
    ]);
    const empty = row('2', { stock: 0, reservado: 0, disponible: 0 });
    expect(exportRows([row('1'), empty], names, { lots, costs })).toMatchObject([
      { numeroLote: 'A', vencimiento: '2027-02-01', cantidadLote: 4, valor: 40 },
      { numeroLote: 'B', vencimiento: null, cantidadLote: 6, valor: 60 },
      { productoId: '2', numeroLote: null, cantidadLote: null, valor: 0 },
    ]);
  });

  it('says the state with the words of the Stock screen', () => {
    expect(levelText({ stock: 5, disponible: 0, stockMinimo: 0 })).toBe('Todo reservado');
    expect(levelText({ stock: 0, disponible: 0, stockMinimo: 3 })).toBe('Sin stock');
    expect(levelText({ stock: 3, disponible: 3, stockMinimo: 3 })).toBe('Bajo mínimo');
    expect(levelText({ stock: 4, disponible: 4, stockMinimo: 3 })).toBe('Con stock');
  });
});

describe('the number cards (§27.2.1)', () => {
  const today = Date.parse('2027-01-02T00:00:00Z');
  const products = [
    row('1', { vencimientos: [today, today + 5 * DAY, today + 30 * DAY, today - DAY] }),
    row('2', { disponible: 1, stockMinimo: 5 }),
  ];

  it('count the lots about to expire, not the expired ones, and value what is available', () => {
    const costs = new Map([
      ['1', 10],
      ['2', 3],
    ]);
    expect(exportCards(products, 7, costs, NOW)).toEqual({
      productos: 2,
      bajoMinimo: 1,
      lotesPorVencer: 2,
      valor: 83,
    });
  });

  it('has no value without permission', () => {
    expect(exportCards(products, 7, undefined, NOW)).not.toHaveProperty('valor');
  });
});

describe('what is recorded of a download (BR-PINV-009)', () => {
  it('keeps only the filters that were on', () => {
    expect(
      chosenFilters({ q: ' coca ', stock: 'bajo', precio_min: '5', pagina: '3', otra: 'x' }),
    ).toEqual({ q: 'coca', stock: ['bajo'], precioMin: 5 });
    expect(chosenFilters({})).toEqual({});
  });
});
