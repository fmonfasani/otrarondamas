import {
  type CategoryTree,
  type ProductColumn,
  amount,
  analyzeRow,
  columnOf,
  ivaRateOf,
  summarize,
  unitOf,
  yesNo,
} from './product-import';

const tree: CategoryTree = [
  {
    id: 'f1',
    nombre: 'Bebidas',
    subfamilias: [
      {
        id: 's1',
        nombre: 'Sin alcohol',
        tipos: [{ id: 't1', nombre: 'Gaseosas', subtipos: [{ id: 'u1', nombre: 'Cola' }] }],
      },
    ],
  },
];

const full: Partial<Record<ProductColumn, string>> = {
  accion: 'CREAR',
  codigo_interno: 'BSA-0001',
  nombre: 'Gaseosa cola 2,25 L',
  familia: 'bebidas ',
  subfamilia: 'Sin Alcohol',
  tipo: 'gaseosas',
  subtipo: 'COLA',
  unidad_base: 'un',
  costo: '1.200',
  precio_minorista: '1800,50',
  publicado: 'Sí',
};

function analyze(
  cells: Partial<Record<ProductColumn, string>>,
  existing: string[] = [],
  seen = new Map<string, number>(),
) {
  return analyzeRow(2, (column) => cells[column] ?? '', tree, new Set(existing), seen);
}

describe('bulk load of goods: reading cells', () => {
  it('reads amounts the way they are typed in Argentina', () => {
    expect(amount('1.234,50')).toBe('1234.50');
    expect(amount('$ 1.200')).toBe('1200');
    expect(amount('1234.5')).toBe('1234.5');
    expect(amount('1,5')).toBe('1.5');
    expect(amount('doce')).toBeNull();
  });

  it('reads yes/no, units and headers loosely', () => {
    expect(yesNo('Sí')).toBe(true);
    expect(yesNo('no')).toBe(false);
    expect(yesNo('quizás')).toBeNull();
    expect(unitOf('Kg')).toBe('KILOGRAMO');
    expect(unitOf('docena')).toBeNull();
    expect(columnOf('Código interno')).toBe('codigo_interno');
    expect(columnOf('Precio minorista')).toBe('precio_minorista');
    expect(columnOf('otra cosa')).toBeNull();
  });
});

describe('bulk load of goods: checking a row', () => {
  it('a complete CREAR row is valid and finds its categories by name', () => {
    const row = analyze(full);
    expect(row.errores).toEqual([]);
    expect(row.cambio).toMatchObject({
      codigoInterno: 'BSA-0001',
      familiaId: 'f1',
      subfamiliaId: 's1',
      tipoId: 't1',
      subtipoId: 'u1',
      unidadBase: 'UNIDAD',
      costo: '1200',
      precioMinorista: '1800.50',
      publicado: true,
    });
  });

  it('refuses a category that does not exist, saying which and where', () => {
    const row = analyze({ ...full, subtipo: 'Lima' });
    expect(row.estado).toBe('ERROR');
    expect(row.errores).toEqual([expect.objectContaining({ campo: 'subtipo' })]);
    expect(row.cambio).toBeNull();
  });

  it('CREAR needs its data, and refuses a code the business already has', () => {
    const missing = analyze({ accion: 'CREAR', codigo_interno: 'X-1' });
    expect(missing.errores.map((e) => e.campo)).toEqual(
      expect.arrayContaining(['nombre', 'familia', 'unidad_base', 'costo', 'precio_minorista']),
    );
    expect(analyze(full, ['bsa-0001']).errores[0].campo).toBe('codigo_interno');
  });

  it('ACTUALIZAR needs only an existing code; empty cells change nothing', () => {
    const row = analyze(
      { accion: 'ACTUALIZAR', codigo_interno: 'BSA-0001', precio_minorista: '2000' },
      ['bsa-0001'],
    );
    expect(row.estado).toBe('VALIDO');
    expect(row.cambio).toEqual({ codigoInterno: 'BSA-0001', precioMinorista: '2000' });
    expect(analyze({ accion: 'ACTUALIZAR', codigo_interno: 'NO-EXISTE' }).estado).toBe('ERROR');
  });

  it('ACTUALIZAR with only part of the category chain is ambiguous', () => {
    const row = analyze({ accion: 'ACTUALIZAR', codigo_interno: 'BSA-0001', familia: 'Bebidas' }, [
      'bsa-0001',
    ]);
    expect(row.errores[0].campo).toBe('familia');
  });

  it('refuses a code repeated in the same file, a bad action, bad numbers and an unpublishable product', () => {
    const seen = new Map<string, number>();
    analyze(full, [], seen);
    expect(analyze(full, [], seen).errores[0].motivo).toContain('fila 2');
    expect(analyze({ ...full, accion: 'BORRAR' }).errores[0].campo).toBe('accion');
    expect(analyze({ ...full, costo: '0' }).errores[0].campo).toBe('costo');
    expect(analyze({ ...full, activo: 'No', publicado: 'Sí' }).errores[0].campo).toBe('publicado');
  });

  it('counts what will be created and updated', () => {
    const rows = [analyze(full), analyze({ ...full, accion: 'BORRAR' })];
    expect(summarize(rows)).toEqual({ total: 2, validas: 1, conError: 1, crear: 1, actualizar: 0 });
  });
});

describe('bulk load of goods: barcodes are GTINs (F1 D5)', () => {
  const owners = new Map<string, string | null>([
    ['7790580200015', 'otro-01'],
    ['17790580100015', null],
    ['7790580100018', 'bsa-0001'],
  ]);
  const withCode = (code: string, seen = new Map<string, number>()) =>
    analyzeRow(
      2,
      (column) => ({ ...full, codigo_barras: code })[column] ?? '',
      tree,
      new Set(),
      seen,
      owners,
    );
  const barcodeIssue = (row: ReturnType<typeof withCode>) =>
    row.errores.find((e) => e.campo === 'codigo_barras')?.motivo;

  it('keeps digits only and accepts its own code', () => {
    const row = withCode('779 0580-100018');
    expect(barcodeIssue(row)).toBeUndefined();
    expect(row.cambio?.codigoBarras).toBe('7790580100018');
  });

  it('refuses a wrong check digit, letters or a wrong length', () => {
    expect(barcodeIssue(withCode('7790580100019'))).toMatch(/no es válido/);
    expect(barcodeIssue(withCode('ABC123'))).toMatch(/solo números/);
    expect(barcodeIssue(withCode('12345'))).toMatch(/8, 12, 13 o 14/);
  });

  it('refuses one used by another product, by a pack, or repeated in the file', () => {
    expect(barcodeIssue(withCode('7790580200015'))).toMatch(/otro producto/);
    expect(barcodeIssue(withCode('17790580100015'))).toMatch(/presentación/);
    const seen = new Map<string, number>([['gtin:96385074', 7]]);
    expect(barcodeIssue(withCode('96385074', seen))).toMatch(/fila 7/);
  });
});

describe('bulk load of goods: the IVA rate (D-CAT-01)', () => {
  it('reads the rate as people type it, and Excel percentages', () => {
    expect(ivaRateOf('21')).toBe('IVA_21');
    expect(ivaRateOf('21 %')).toBe('IVA_21');
    expect(ivaRateOf('0.21')).toBe('IVA_21');
    expect(ivaRateOf('10,5')).toBe('IVA_10_5');
    expect(ivaRateOf('0.105')).toBe('IVA_10_5');
    expect(ivaRateOf('2,5%')).toBe('IVA_2_5');
    expect(ivaRateOf('IVA_27')).toBe('IVA_27');
    expect(ivaRateOf('0')).toBe('IVA_0');
    expect(ivaRateOf('Exento')).toBe('EXENTO');
    expect(ivaRateOf('no gravado')).toBe('NO_GRAVADO');
    expect(ivaRateOf('19')).toBeNull();
    expect(ivaRateOf('veintiuno')).toBeNull();
  });

  it('a written rate goes into the change; an empty cell leaves it out; a wrong one is an error', () => {
    expect(analyze({ ...full, alicuota_iva: '10,5' }).cambio?.alicuotaIva).toBe('IVA_10_5');
    expect(analyze(full).cambio).not.toHaveProperty('alicuotaIva');
    const wrong = analyze({ ...full, alicuota_iva: '19 %' });
    expect(wrong.estado).toBe('ERROR');
    expect(wrong.errores).toEqual([expect.objectContaining({ campo: 'alicuota_iva' })]);
    expect(columnOf('Alícuota IVA')).toBe('alicuota_iva');
  });
});
