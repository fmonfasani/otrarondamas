import { CatalogImportService } from './catalog-import.service';
import { PRODUCT_COLUMNS } from './product-import';
import { readXlsx, type SheetCells } from './xlsx';

const textOf = (sheet?: SheetCells) =>
  [...(sheet?.rows.values() ?? [])].flatMap((row) => [...row.values()]).join('|');

const category = { familiaId: 'f1', subfamiliaId: 's1', tipoId: 't1' };

function serviceWith(products: unknown[]) {
  const db = {
    familia: { findMany: jest.fn().mockResolvedValue([{ id: 'f1', nombre: 'Bebidas' }]) },
    subfamilia: {
      findMany: jest.fn().mockResolvedValue([{ id: 's1', nombre: 'Gaseosas', familiaId: 'f1' }]),
    },
    tipo: {
      findMany: jest.fn().mockResolvedValue([{ id: 't1', nombre: 'General', subfamiliaId: 's1' }]),
    },
    subtipo: {
      findMany: jest.fn().mockResolvedValue([{ id: 'u1', nombre: 'General', tipoId: 't1' }]),
    },
    producto: { findMany: jest.fn().mockResolvedValue(products) },
  };
  const factory = { forCompany: jest.fn().mockReturnValue(db) };
  return { service: new CatalogImportService(factory as never), db, factory, category };
}

describe('CatalogImportService.exportProducts', () => {
  it('writes every product in the template layout, marked ACTUALIZAR', async () => {
    const { service, factory } = serviceWith([
      {
        codigoInterno: 'BSA-1',
        codigoBarras: null,
        nombre: 'Cola 2,25 L',
        marca: 'Marca',
        Familia: { nombre: 'Bebidas' },
        Subfamilia: { nombre: 'Gaseosas' },
        Tipo: { nombre: 'General' },
        Subtipo: { nombre: 'General' },
        unidadBase: 'UNIDAD',
        costo: '1200.5',
        precioMinorista: '1800',
        precioMayorista: null,
        stockMinimo: '6',
        controlaVencimiento: false,
        descripcion: null,
        activo: true,
        publicado: false,
        alicuotaIva: 'IVA_10_5',
        alicuotaIvaRevisada: true,
      },
    ]);

    const sheets = readXlsx(await service.exportProducts('empresa-1'));

    expect(factory.forCompany).toHaveBeenCalledWith('empresa-1');
    const products = sheets.find((sheet) => sheet.name === 'PRODUCTOS');
    expect(products).toBeDefined();
    const text = textOf(products);
    expect(products?.rows.get(2)?.get(1)).toBe('ACTUALIZAR');
    expect(products?.rows.get(2)?.get(2)).toBe('BSA-1');
    for (const column of PRODUCT_COLUMNS) expect(text).toContain(column);
    for (const value of [
      'ACTUALIZAR',
      'BSA-1',
      'Cola 2,25 L',
      'Gaseosas',
      'UNIDAD',
      '1200.5',
      'Sí',
      'No',
    ]) {
      expect(text).toContain(value);
    }
    expect(sheets.map((sheet) => sheet.name)).toContain('CATEGORIAS');
  });

  it('writes a reviewed IVA rate, and leaves an unreviewed one empty (D-CAT-01)', async () => {
    const base = {
      codigoBarras: null,
      marca: null,
      Familia: { nombre: 'Bebidas' },
      Subfamilia: { nombre: 'Gaseosas' },
      Tipo: { nombre: 'General' },
      Subtipo: { nombre: 'General' },
      unidadBase: 'UNIDAD',
      costo: '1',
      precioMinorista: '2',
      precioMayorista: null,
      stockMinimo: '0',
      controlaVencimiento: false,
      descripcion: null,
      activo: true,
      publicado: false,
    };
    const { service } = serviceWith([
      {
        ...base,
        codigoInterno: 'A-1',
        nombre: 'Pan',
        alicuotaIva: 'IVA_10_5',
        alicuotaIvaRevisada: true,
      },
      {
        ...base,
        codigoInterno: 'A-2',
        nombre: 'Yerba',
        alicuotaIva: 'IVA_21',
        alicuotaIvaRevisada: false,
      },
    ]);
    const products = readXlsx(await service.exportProducts('empresa-1')).find(
      (sheet) => sheet.name === 'PRODUCTOS',
    );
    const column = PRODUCT_COLUMNS.indexOf('alicuota_iva') + 1;
    expect(products?.rows.get(1)?.get(column)).toBe('alicuota_iva');
    expect(products?.rows.get(2)?.get(column)).toBe('10,5');
    expect(products?.rows.get(3)?.get(column) ?? '').toBe('');
  });

  it('only has the titles when there are no products', async () => {
    const { service } = serviceWith([]);
    const sheets = readXlsx(await service.exportProducts('empresa-1'));
    const text = textOf(sheets.find((sheet) => sheet.name === 'PRODUCTOS'));
    expect(text).toContain('codigo_interno');
    expect(text).not.toContain('ACTUALIZAR');
  });
});
