import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PickedFields, usePicks } from '../app/components/panel/ListPicks';
import { PanelTabs } from '../app/components/panel/AppShell';
import { action as labelsAction } from '../app/routes/_business.panel.inventario_.etiquetas';
import { action as offersAction } from '../app/routes/_business.panel.mercaderia_.ofertas';
import { cardLink, filterQuery, isFiltered, pageOf, renamedAddress, searchQuery } from '../app/utils/list-search';
import { ACTIVITY_SEARCH, CATEGORY_SEARCH, SESSION_SEARCH, STOCK_ACTIVITY_SEARCH } from '../app/utils/list-views';
import { LABEL_SEARCH, OFFER_SEARCH, OLD_LABEL_NAMES, OLD_PRICE_NAMES, OLD_STOCK_NAMES, PRICE_SEARCH, STOCK_SEARCH, tabHref } from '../app/utils/product-views';
import { PHOTO_SEARCH } from '../app/utils/photo-gallery';
import { ok, postTo, stubApi } from './helpers/route';

// SSD-SRC-001 stage 2: the other screens of Gestión de Inventario.
const q = (text: string) => new URLSearchParams(text);

describe('the definitions', () => {
  it.each([
    ['Stock', STOCK_SEARCH],
    ['Etiquetas', LABEL_SEARCH],
    ['Ofertas', OFFER_SEARCH],
    ['Precios', PRICE_SEARCH],
    ['Fotos', PHOTO_SEARCH],
    ['Inventarios', SESSION_SEARCH],
    ['Categorías', CATEGORY_SEARCH],
    ['Actividad', ACTIVITY_SEARCH],
    ['Actividad de stock', STOCK_ACTIVITY_SEARCH],
  ])('%s: every chip and button is one of its filters, none twice', (_, def) => {
    const keys = def.filters.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of [...def.buttons, ...def.quick.map((c) => c.key)]) expect(keys).toContain(key);
    expect(def.orders.length).toBeGreaterThan(0);
  });
});

describe('number cards', () => {
  it('show only what they count, and a second tap goes back to everything', () => {
    expect(cardLink(q('marca=a&orden=stock&pagina=2'), STOCK_SEARCH, 'stock', 'bajo')).toEqual({ active: false, to: '?orden=stock&stock=bajo' });
    expect(cardLink(q('stock=bajo&pagina=2'), STOCK_SEARCH, 'stock', 'bajo')).toEqual({ active: true, to: '.' });
    expect(cardLink(q('stock=bajo&marca=a'), STOCK_SEARCH, 'stock', 'bajo').active).toBe(false);
  });
});

describe('the filters between tabs (BR-SRC-008)', () => {
  const here = (pathname: string, search: string) => ({ pathname, search });
  it('takes the common ones along, never the own ones, the order or the page', () => {
    expect(tabHref('/panel/mercaderia/precios', here('/panel/mercaderia', '?q=coca&marca=a&marca=b&foto=sin&orden=stock&pagina=2&p=x&precio_min=5'))).toBe(
      '/panel/mercaderia/precios?q=coca&marca=a&marca=b&precio_min=5',
    );
    expect(tabHref('/panel/mercaderia', here('/panel/inventario/', '?stock=bajo&vencimiento=pronto'))).toBe('/panel/mercaderia?stock=bajo');
  });
  it('leaves alone the tabs that do not list products', () => {
    expect(tabHref('/panel/mercaderia/categorias', here('/panel/mercaderia', '?marca=a'))).toBe('/panel/mercaderia/categorias');
    expect(tabHref('/panel/inventario', here('/panel/inventario/sesiones', '?categoria=a'))).toBe('/panel/inventario');
    expect(tabHref('/panel/inventario', here('/panel/inventario', '?marca=a'))).toBe('/panel/inventario');
  });
  it('is what the tabs link to', () => {
    const tabs = [
      { to: '/panel/mercaderia', label: 'Productos', icon: () => null },
      { to: '/panel/inventario', label: 'Stock', icon: () => null },
    ] as unknown as Parameters<typeof PanelTabs>[0]['tabs'];
    const Stub = createRoutesStub([{ path: '/panel/mercaderia', Component: () => <PanelTabs tabs={tabs} current={tabs[0]} label="Inventario" /> }]);
    expect(renderToStaticMarkup(<Stub initialEntries={['/panel/mercaderia?marca=quilmes']} />)).toContain('href="/panel/inventario?marca=quilmes"');
  });
});

describe('old links (BR-SRC-015)', () => {
  const moved = (path: string, names: Parameters<typeof renamedAddress>[1]) => renamedAddress(new URL(`http://app.test${path}`), names);
  it('go to the new names', () => {
    expect(moved('/panel/inventario?bajo=1&p=x', OLD_STOCK_NAMES)).toBe('/panel/inventario?p=x&stock=bajo');
    expect(moved('/e?filtro=sin-codigo', OLD_LABEL_NAMES)).toBe('/e?codigo=sin');
    expect(moved('/e?filtro=con-qr', OLD_LABEL_NAMES)).toBe('/e?qr=con');
    expect(moved('/e?filtro=otro', OLD_LABEL_NAMES)).toBe('/e');
    expect(moved('/p?cat=f&valor=10', OLD_PRICE_NAMES)).toBe('/p?valor=10&categoria=f');
  });
  it('do not go round in circles', () => {
    expect(moved('/panel/inventario?stock=bajo', OLD_STOCK_NAMES)).toBeNull();
  });
});

describe('what an action is about', () => {
  it('is the filters, without the rule, the order or the page', () => {
    expect(filterQuery(q('marca=a&valor=10&modo=margen&orden=nombre&pagina=3&q=x'), PRICE_SEARCH)).toBe('q=x&marca=a');
    expect(searchQuery(q('estado=CERRADA&otro=1'), SESSION_SEARCH)).toBe('estado=CERRADA');
    expect([isFiltered(q('orden=stock&p=x'), STOCK_SEARCH), isFiltered(q('stock=sin'), STOCK_SEARCH)]).toEqual([false, true]);
  });
  it('says which rows are in sight', () => {
    const page = { filas: ['a', 'b'], total: 52, pagina: 2, paginas: 2, porPagina: 50 };
    expect(pageOf(page)).toMatchObject({ from: 51, to: 52, page: 2, pages: 2 });
    expect(pageOf({ ...page, filas: [], total: 0, pagina: 1, paginas: 1 })).toMatchObject({ from: 0, to: 0 });
  });
  it('sends the marked ones, or the search when it is every result', () => {
    const Marked = ({ everything }: { everything: boolean }) => {
      const picks = usePicks(['a'], 3, 'marca=x', null);
      return <PickedFields picks={{ ...picks, ids: ['a', 'b'], everything }} search="marca=x" name="productoId" />;
    };
    expect(renderToStaticMarkup(<Marked everything={false} />)).toBe('<input type="hidden" name="productoId" value="a"/><input type="hidden" name="productoId" value="b"/>');
    expect(renderToStaticMarkup(<Marked everything />)).toBe('<input type="hidden" name="todos" value="1"/><input type="hidden" name="filtros" value="marca=x"/>');
  });
});

describe('an action over every result (BR-SRC-011)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('prints one label of each product the API finds again', async () => {
    api.mockResolvedValueOnce(ok({ ids: ['a', 'b'], total: 2 })).mockResolvedValueOnce(ok({ id: 'job-1' }));
    const response = await postTo(labelsAction, 'inventario/etiquetas', [
      ['intent', 'imprimir'], ['todos', '1'], ['filtros', 'qr=sin&intruso=1'], ['anchoPapel', '58'], ['clave', 'k'],
    ]);
    expect(api.mock.calls[0][0]).toBe('http://api.test/catalogo/productos/buscar/ids?vista=etiquetas&qr=sin');
    expect(JSON.parse(String(api.mock.calls[1][1]?.body)).items).toEqual([{ productoId: 'a', copias: 1 }, { productoId: 'b', copias: 1 }]);
    expect(response.headers.get('Location')).toBe('/panel/inventario/etiquetas/imprimir/job-1');
  });

  it('creates an offer for them, and stops when they are too many', async () => {
    const offer: Array<[string, string]> = [
      ['intent', 'create'], ['nombre', 'Semana'], ['tipo', 'PORCENTAJE'], ['valor', '20'], ['desde', '2099-01-01'], ['hasta', '2099-01-07'],
      ['alcance', 'productos'], ['todos', '1'], ['filtros', 'marca=a'],
    ];
    api.mockResolvedValueOnce(ok({ ids: ['a', 'b'], total: 2 })).mockResolvedValueOnce(ok({ id: 'o-1' }));
    await postTo(offersAction, 'mercaderia/ofertas', offer);
    expect(api.mock.calls[0][0]).toBe('http://api.test/catalogo/productos/buscar/ids?vista=ofertas&marca=a');
    expect(JSON.parse(String(api.mock.calls[1][1]?.body)).productoIds).toEqual(['a', 'b']);

    api.mockReset();
    api.mockResolvedValueOnce(ok({ ids: [], total: 501 }));
    const refused = await postTo(offersAction, 'mercaderia/ofertas', offer);
    expect(refused.status).toBe(400);
    expect(api).toHaveBeenCalledTimes(1);
  });
});
