import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ListSearch } from '../app/components/panel/ListSearch';
import { appliedFilters, cleared, hrefOf, isUseful, only, optionsMatching, searchQuery, toggled, withValue, type SearchOptions } from '../app/utils/list-search';
import { PRODUCT_SEARCH as def, currentAddress, stockText } from '../app/utils/product-search';

// SSD-SRC-001: the one search every list uses.
const q = (text: string) => new URLSearchParams(text);
const options: SearchOptions = {
  marca: [
    { valor: 'coca cola', etiqueta: 'Coca-Cola', cantidad: 9 },
    { valor: 'quilmes', etiqueta: 'Quilmes', cantidad: 0 },
    { valor: 'sin-dato', etiqueta: 'Sin marca', cantidad: 3 },
  ],
  proveedor: [{ valor: 'sin-dato', etiqueta: 'Sin proveedor', cantidad: 12 }],
  stock: [
    { valor: 'sin', etiqueta: 'Sin stock', cantidad: 4 },
    { valor: 'bajo', etiqueta: 'Bajo mínimo', cantidad: 0 },
  ],
};

describe('the filters in the address', () => {
  it('adds values to a filter and takes them out, always back to page 1 (BR-SRC-002, 009)', () => {
    const two = toggled(q('marca=quilmes&pagina=3&guardado=1'), 'marca', 'coca cola');
    expect(two.getAll('marca')).toEqual(['quilmes', 'coca cola']);
    expect([two.has('pagina'), two.has('guardado')]).toEqual([false, false]);
    expect(toggled(two, 'marca', 'quilmes').getAll('marca')).toEqual(['coca cola']);
    expect(hrefOf(toggled(q('marca=quilmes'), 'marca', 'quilmes'))).toBe('.');
  });

  it('clears the text and every filter, and keeps the order and the open product', () => {
    expect(cleared(q('q=koka&marca=a&precio=revisar&precio_min=5&estado=todos&orden=nuevos&p=p-1'), def).toString()).toBe('orden=nuevos&p=p-1');
    expect(only(q('q=koka&marca=a'), def, 'foto', 'sin').toString()).toBe('foto=sin');
  });

  it('sends the API only what the screen filters by', () => {
    expect(searchQuery(q('p=p-1&q= koka &intruso=1&marca=a&marca=b&pagina=2&orden=stock'), def)).toBe('q=koka&marca=a&marca=b&orden=stock&pagina=2');
  });

  it('names each applied filter once, ready to be taken out', () => {
    const params = q('marca=coca+cola&marca=sin-dato&precio=revisar&estado=inactivos&precio_min=1500&alta=7d&categoria=borrada');
    const applied = appliedFilters(params, def, options);
    expect(applied.map((a) => `${a.group}: ${a.label}`)).toEqual([
      'Categoría: Ya no existe',
      'Marca: Coca-Cola',
      'Marca: Sin marca',
      ': Precio a revisar',
      'Situación: Inactivos',
      'Cargado: Últimos 7 días',
      expect.stringMatching(/^Precio: desde \$\s?1\.500$/),
    ]);
    expect(applied[1].without.getAll('marca')).toEqual(['sin-dato']);
    // What applies when nothing is chosen is not a filter.
    expect(appliedFilters(q('estado=activos&alta=&precio_min=x'), def, options)).toEqual([]);
  });

  it('hides a filter nobody could use, unless it is on', () => {
    expect(isUseful('marca', options, q(''))).toBe(true);
    // The Vendedor gets no suppliers.
    expect(isUseful('proveedor', options, q(''))).toBe(false);
    expect(isUseful('proveedor', options, q('proveedor=sin-dato'))).toBe(true);
    expect(isUseful('tipo', options, q(''))).toBe(false);
  });

  it('finds an option without accents', () => {
    expect(optionsMatching([{ valor: '1', etiqueta: 'Almacén', cantidad: 1 }, { valor: '2', etiqueta: 'Bebidas', cantidad: 1 }], 'almacen')).toHaveLength(1);
    expect(withValue(q('orden=stock'), 'orden', null).toString()).toBe('');
  });
});

describe('Productos', () => {
  it('sends the old names of the address to the new ones (BR-SRC-015)', () => {
    const moved = (path: string) => currentAddress(new URL(`http://app.test/panel/mercaderia${path}`));
    expect(moved('?cat=f-beb&p=p-1')).toBe('/panel/mercaderia?p=p-1&categoria=f-beb');
    expect(moved('?cat=')).toBe('/panel/mercaderia');
    expect(moved('?tienda=falta-foto')).toBeNull();
  });

  it('says the stock with its unit', () => {
    expect([stockText(40, 'UNIDAD'), stockText(1.5, 'KILOGRAMO'), stockText(0, 'UNIDAD')]).toEqual(['40 u.', '1,5 kg', 'Sin stock']);
  });
});

describe('<ListSearch>', () => {
  const html = (path: string) => {
    const Stub = createRoutesStub([{ path: '/', Component: () => <ListSearch definition={def} options={options} suggestions={[]} total={9} /> }]);
    return renderToStaticMarkup(<Stub initialEntries={[path]} />);
  };

  it('works as a plain form that carries the filters along', () => {
    const page = html('/?marca=coca+cola&q=koka&pagina=2');
    expect(page).toContain('<input type="hidden" name="marca" value="coca cola"/>');
    expect(page).toMatch(/<input type="search"[^>]*name="q"[^>]*value="koka"/);
    expect(page).not.toContain('name="pagina"');
  });

  it('marks what is chosen, with its number, and offers «Limpiar todo»', () => {
    const page = html('/?stock=sin');
    expect(page).toMatch(/<a class="ws-search__chip" aria-current="true"[^>]*>Sin stock <small>4<\/small>/);
    expect(page).toContain('Limpiar todo');
    expect(page).toContain('<b>9</b> productos');
    expect(html('/')).not.toContain('Quitar este filtro');
  });
});
