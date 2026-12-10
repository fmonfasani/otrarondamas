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

import { apiParamsFor, resultTabOf, tabHref } from '~/utils/explorer';

describe('P02-03 solapas de resultados', () => {
  it('una solapa desconocida cae en Todo', () => {
    expect(resultTabOf('hack')).toBe('todo');
    expect(resultTabOf(null)).toBe('todo');
    expect(resultTabOf('ofertas')).toBe('ofertas');
  });
  it('Ofertas pide a la API solo productos en oferta', () => {
    expect(apiParamsFor(new URLSearchParams('q=yerba'), 'ofertas').get('oferta')).toBe('1');
    expect(apiParamsFor(new URLSearchParams('q=yerba'), 'tiendas').has('oferta')).toBe(false);
  });
  it('cambiar de solapa conserva la búsqueda y vuelve a la página 1', () => {
    const p = new URLSearchParams('q=yerba&marca=Playadito&pagina=3&tipo=productos');
    expect(tabHref(p, 'tiendas')).toBe('/buscar?q=yerba&marca=Playadito&tipo=tiendas');
    expect(tabHref(p, 'todo')).toBe('/buscar?q=yerba&marca=Playadito');
    expect(tabHref(new URLSearchParams('q=a&tipo=ofertas'), 'productos')).toBe('/buscar?q=a&tipo=productos');
    expect(tabHref(new URLSearchParams('q=a&oferta=1'), 'ofertas')).toBe('/buscar?q=a&tipo=ofertas');
  });
});

import { activeFilterCount } from '~/utils/explorer';

describe('P02-04 contador de filtros', () => {
  it('cuenta rubro, cada marca, el precio, abierto y oferta', () => {
    expect(activeFilterCount(new URLSearchParams('q=a'))).toBe(0);
    expect(activeFilterCount(new URLSearchParams('rubro=Almacén&marca=A&marca=B&min=10&max=90&abierto=1&oferta=1'))).toBe(6);
  });
  it('en la solapa Ofertas, la oferta no cuenta como filtro elegido', () => {
    expect(activeFilterCount(new URLSearchParams('oferta=1&tipo=ofertas'))).toBe(0);
  });
});
