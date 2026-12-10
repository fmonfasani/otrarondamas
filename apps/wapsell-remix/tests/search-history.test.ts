import { describe, expect, it } from 'vitest';
import { addRecent, MAX_RECENT, parseRecent } from '~/utils/search-history';
import { idleGroups, suggestionGroups } from '~/components/explorer/ExplorerSearch';

describe('P02-02 búsquedas recientes', () => {
  it('pone la última arriba y no repite (sin importar mayúsculas)', () => {
    expect(addRecent(['yerba', 'Fernet'], 'fernet')).toEqual(['fernet', 'yerba']);
  });
  it('ignora búsquedas de menos de dos letras y limpia espacios', () => {
    expect(addRecent(['yerba'], ' a ')).toEqual(['yerba']);
    expect(addRecent([], '  coca   cola ')).toEqual(['coca cola']);
  });
  it(`guarda como máximo ${MAX_RECENT}`, () => {
    let list: string[] = [];
    for (let i = 0; i < 12; i += 1) list = addRecent(list, `busqueda ${i}`);
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0]).toBe('busqueda 11');
  });
  it('un historial roto o ajeno no rompe la pantalla', () => {
    expect(parseRecent('no es json')).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    expect(parseRecent('["ok", 3, "x", "yerba"]')).toEqual(['ok', 'yerba']);
    expect(parseRecent(null)).toEqual([]);
  });
});

describe('P02-02 sugerencias agrupadas', () => {
  it('con la caja vacía: recientes y populares, sin repetir', () => {
    const groups = idleGroups(['Yerba'], ['yerba', 'fernet']);
    expect(groups.map((g) => g.title)).toEqual(['Búsquedas recientes', 'Lo más buscado']);
    expect(groups[1].options.map((o) => o.label)).toEqual(['fernet']);
    expect(groups[0].options[0].href).toBe('/buscar?q=Yerba');
  });
  it('sin historial ni populares no muestra nada', () => {
    expect(idleGroups([], [])).toEqual([]);
  });
  it('escribiendo: tiendas, marcas y productos, y saca los grupos vacíos', () => {
    const groups = suggestionGroups({
      q: 'fe',
      negocios: [{ nombre: 'La Feria', slug: 'la-feria', rubro: 'Almacén' }],
      marcas: [],
      productos: [{ productoId: 'p1', nombre: 'Fernet', precio: '9000', tienda: { slug: 'la-feria', nombre: 'La Feria' } }],
    } as never);
    expect(groups.map((g) => g.title)).toEqual(['Tiendas', 'Productos']);
    expect(groups[0].options[0].href).toBe('/tienda/la-feria');
    expect(groups[1].options[0].href).toBe('/tienda/la-feria/producto/p1');
  });
});
