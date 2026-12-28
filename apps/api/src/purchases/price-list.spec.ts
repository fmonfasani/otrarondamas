import {
  columnProblem,
  costChange,
  detectColumns,
  parseCsv,
  parsePrice,
  readRows,
  summaryOf,
  tableFrom,
  type ListRow,
} from './price-list';

describe('D-PROC-11 — leer la lista de precios del proveedor', () => {
  it('reads a CSV saved by an Argentine spreadsheet (; and quotes)', () => {
    const rows = parseCsv(
      '\uFEFFCódigo;Descripción;Precio\r\nA-1;"Fernet; 750 ml";"1.234,56"\r\n\r\nB-2;Coca 2,25;900\r\n',
    );
    expect(rows).toEqual([
      ['Código', 'Descripción', 'Precio'],
      ['A-1', 'Fernet; 750 ml', '1.234,56'],
      ['B-2', 'Coca 2,25', '900'],
    ]);
  });

  it('reads a CSV separated by commas', () => {
    expect(parseCsv('cod,costo\nX,"1,5"\n')).toEqual([
      ['cod', 'costo'],
      ['X', '1,5'],
    ]);
  });

  it('finds the columns by their header, the barcode before the supplier code', () => {
    expect(
      detectColumns(['Cód. Art.', 'Detalle', 'Código de barras', 'Bulto', 'Precio Neto']),
    ).toEqual({
      codigo: 0,
      descripcion: 1,
      gtin: 2,
      caja: 3,
      costo: 4,
    });
    expect(detectColumns(['Artículo', 'Importe'])).toMatchObject({
      codigo: 0,
      costo: 1,
      gtin: null,
    });
  });

  it('needs the code and the cost, each in its own column', () => {
    expect(
      columnProblem({ codigo: null, descripcion: null, gtin: null, caja: null, costo: 1 }, 2),
    ).toMatch(/código/);
    expect(
      columnProblem({ codigo: 0, descripcion: null, gtin: null, caja: null, costo: null }, 2),
    ).toMatch(/costo/);
    expect(
      columnProblem({ codigo: 0, descripcion: 0, gtin: null, caja: null, costo: 1 }, 2),
    ).toMatch(/misma columna/);
    expect(
      columnProblem({ codigo: 0, descripcion: null, gtin: null, caja: null, costo: 5 }, 2),
    ).toMatch(/no está/);
    expect(
      columnProblem({ codigo: 0, descripcion: null, gtin: null, caja: null, costo: 1 }, 2),
    ).toBeNull();
  });

  it('reads prices the way suppliers write them', () => {
    expect(parsePrice('$ 1.234,56')).toBe(1234.56);
    expect(parsePrice('1234.56')).toBe(1234.56);
    expect(parsePrice('1.234')).toBe(1234);
    expect(parsePrice('1,234.50')).toBe(1234.5);
    expect(parsePrice('900')).toBe(900);
    expect(parsePrice('-5')).toBeNull();
    expect(parsePrice('consultar')).toBeNull();
    expect(parsePrice('')).toBeNull();
  });

  it('keeps the readable rows and says why the others were left out', () => {
    const table = tableFrom([
      ['Código', 'Precio'],
      ['A-1', '100'],
      ['', '50'],
      ['B-2', 'consultar'],
      ['a-1', '120'],
      ['', ''],
    ]);
    const read = readRows(table, {
      codigo: 0,
      descripcion: null,
      gtin: null,
      caja: null,
      costo: 1,
    });
    expect(read.rows).toEqual([
      { fila: 2, codigo: 'A-1', costo: 100, descripcion: null, gtin: null, caja: null },
    ]);
    expect(read.skipped).toEqual([
      { fila: 3, motivo: 'Sin código' },
      { fila: 4, motivo: 'El costo no es un número' },
      { fila: 5, motivo: 'El código ya está en otra fila' },
    ]);
  });

  it('says the change of a cost in percent, and counts what applying will do', () => {
    expect(costChange(100, 125)).toBe(25);
    expect(costChange(100, 90)).toBe(-10);
    expect(costChange(null, 90)).toBeNull();
    const row = (accion: ListRow['accion']) => ({ accion }) as ListRow;
    expect(
      summaryOf([
        row('ACTUALIZAR'),
        row('VINCULAR'),
        row('VINCULAR'),
        row('SIN_EMPAREJAR'),
        row('IGNORAR'),
      ]),
    ).toEqual({
      actualizados: 1,
      vinculados: 2,
      sinEmparejar: 1,
      ignorados: 1,
    });
  });
});
