import { describe, expect, it } from 'vitest';
import { baseCatalogsFor, baseStoreTypes, type BaseCatalogSummary } from '../app/utils/catalog';

const c = (id: string, tipo: BaseCatalogSummary['tipo'], rubros: string[]): BaseCatalogSummary => ({ id, nombre: id, tipo, rubros, productos: 1 });
const catalogs = [c('Kiosco', 'PLANTILLA_RUBRO', ['kiosco']), c('Arcor', 'MARCA', ['kiosco', 'almacén']), c('Ropa', 'PLANTILLA_RUBRO', ['ropa']), c('Genérica', 'MARCA', [])];

describe('base catalogs by store type (F1e E3)', () => {
  it('lists the store types once, sorted', () => {
    expect(baseStoreTypes(catalogs)).toEqual(['almacén', 'kiosco', 'ropa']);
  });
  it('a store type shows its templates and the brands that suit it (and the ones for everyone)', () => {
    const kiosco = baseCatalogsFor(catalogs, 'kiosco');
    expect(kiosco.plantillas.map((x) => x.id)).toEqual(['Kiosco']);
    expect(kiosco.marcas.map((x) => x.id)).toEqual(['Arcor', 'Genérica']);
    expect(baseCatalogsFor(catalogs, null).plantillas).toHaveLength(2);
  });
});
