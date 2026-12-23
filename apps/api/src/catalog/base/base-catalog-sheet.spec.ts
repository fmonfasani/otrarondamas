import { readXlsx, writeXlsx } from '../import/xlsx';
import {
  baseItemChanged,
  baseItemKey,
  parseBaseSheet,
  parsePresentations,
  type BaseItemRow,
} from './base-catalog-sheet';

const sheetOf = (rows: Array<Array<string | null>>) =>
  readXlsx(writeXlsx([{ name: 'Productos', rows }]))[0];

describe('base catalog sheet (F1e E1)', () => {
  it('reads products with headers in any order, units and presentations', () => {
    const { items, errores } = parseBaseSheet(
      sheetOf([
        ['Categoría', 'Nombre', 'GTIN', 'Marca', 'Unidad', 'Contenido', 'Presentaciones'],
        [
          'Golosinas',
          'Alfajor triple',
          '7790580100018',
          'Arcor',
          '',
          '55 g',
          'Caja x24 (24) 17790580100015',
        ],
        ['Almacén', 'Yerba', '', 'X', 'kg', '1 kg', ''],
      ]),
    );
    expect(errores).toEqual([]);
    expect(items[0]).toMatchObject({
      gtin: '7790580100018',
      nombre: 'Alfajor triple',
      unidadBase: 'UNIDAD',
      presentaciones: [{ nombre: 'Caja x24', factor: 24, gtin: '17790580100015' }],
    });
    expect(items[1]).toMatchObject({ gtin: null, unidadBase: 'KILOGRAMO', orden: 1 });
  });

  it('lists every wrong row: bad check digit, repeated barcode, missing name', () => {
    const { errores } = parseBaseSheet(
      sheetOf([
        ['Nombre', 'Categoría', 'GTIN'],
        ['A', 'C', '7790580100019'],
        ['B', 'C', '7790580100018'],
        ['B2', 'C', '7790580100018'],
        ['', 'C', ''],
      ]),
    );
    expect(errores.map((e) => e.fila)).toEqual([2, 4, 5]);
  });

  it("reads the maker, its code and the maker's own category next to Wapsell's (D-CATB)", () => {
    const { items, errores } = parseBaseSheet(
      sheetOf([
        [
          'Nombre',
          'Categoría',
          'Subcategoría',
          'Fabricante',
          'Código fabricante',
          'Categoría del proveedor',
          'Subcategoria proveedor',
        ],
        ['Bon o Bon', 'Golosinas', 'Bombones', 'Arcor', 'A-1234', 'Chocolates', 'Bocaditos'],
        ['Caramelos', 'Golosinas', '', '', '', '', ''],
      ]),
    );
    expect(errores).toEqual([]);
    expect(items[0]).toMatchObject({
      categoria: 'Golosinas',
      subcategoria: 'Bombones',
      fabricante: 'Arcor',
      codigoFabricante: 'A-1234',
      categoriaProveedor: 'Chocolates',
      subcategoriaProveedor: 'Bocaditos',
    });
    expect(items[1]).toMatchObject({
      fabricante: null,
      codigoFabricante: null,
      categoriaProveedor: null,
      subcategoriaProveedor: null,
    });
  });

  it('asks for the required columns', () => {
    expect(parseBaseSheet(sheetOf([['Nombre'], ['A']])).errores[0].motivo).toMatch(/Categoría/);
  });

  it('presentations need units in brackets and more than one unit', () => {
    expect(parsePresentations('Pack x6 (6); Caja (12)')).toEqual([
      { nombre: 'Pack x6', factor: 6, gtin: null },
      { nombre: 'Caja', factor: 12, gtin: null },
    ]);
    expect(typeof parsePresentations('Pack x6')).toBe('string');
    expect(typeof parsePresentations('Suelto (1)')).toBe('string');
  });
});

describe('base item identity across loads (F1e E4)', () => {
  const row: BaseItemRow = {
    gtin: null,
    nombre: 'Caramelos',
    marca: 'Arcor',
    unidadBase: 'UNIDAD',
    contenido: null,
    categoria: 'G',
    subcategoria: null,
    fabricante: null,
    codigoFabricante: null,
    categoriaProveedor: null,
    subcategoriaProveedor: null,
    presentaciones: [],
    orden: 0,
  };
  it('is the barcode, or the name and brand without case or accents', () => {
    expect(baseItemKey({ gtin: '7790580100018', nombre: 'x', marca: null })).toBe(
      'g:7790580100018',
    );
    expect(baseItemKey({ gtin: null, nombre: 'CARAMÉLOS', marca: 'arcor' })).toBe(baseItemKey(row));
  });
  it('changes only with what a business would copy (not the category or order)', () => {
    expect(baseItemChanged(row, { ...row, categoria: 'Otra', orden: 5 })).toBe(false);
    expect(
      baseItemChanged(row, {
        ...row,
        presentaciones: [{ nombre: 'Caja', factor: 12, gtin: null }],
      }),
    ).toBe(true);
  });
});
