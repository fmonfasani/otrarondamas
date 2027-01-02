import { renderToStaticMarkup } from 'react-dom/server';
import { RouterContextProvider, createRoutesStub, type LoaderFunctionArgs } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StockActivity, { loader as stockActivity } from '../app/routes/_business.panel.inventario_.actividad';
import ExportStock, { loader as exportStock } from '../app/routes/_business.panel.inventario_.exportar';
import { loader as exportFile } from '../app/routes/_business.panel.inventario_.exportar_.archivo';
import ProductActivity, { loader as productActivity } from '../app/routes/_business.panel.mercaderia_.actividad';
import { exportHref, exportProblem, exportQuery, type StockExportPreview } from '../app/utils/stock-export';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';

// SSD-PINV-001 fase 3: Inventario › Exportar (INV-V07) and Inventario › Actividad (INV-V06).
const q = (text: string) => new URLSearchParams(text);

type Loader = (args: LoaderFunctionArgs) => unknown;
async function load(loader: Loader, path: string) {
  const request = new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } });
  try {
    return toResponse(await runRoute(loader, { request, params: {}, context: new RouterContextProvider() }));
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    throw thrown;
  }
}

/** The page as the server sends it, with this loader data. */
function html(Component: () => React.JSX.Element, path: string, loaderData: unknown) {
  const Stub = createRoutesStub([{ id: 'page', path: path.split('?')[0], Component, loader: () => loaderData }]);
  return renderToStaticMarkup(<Stub initialEntries={[path]} hydrationData={{ loaderData: { page: loaderData } }} />);
}

const preview = (data: Partial<StockExportPreview> = {}): StockExportPreview => ({
  total: 1,
  opciones: {},
  sugerencias: [],
  porLote: false,
  tarjetas: { productos: 1, bajoMinimo: 0, lotesPorVencer: 2, valor: 1500 },
  diasAnticipacion: 7,
  columnas: ['codigo_interno', 'nombre', 'costo_promedio', 'valor_stock'],
  filasArchivo: 1,
  maximo: 10000,
  filas: [
    { productoId: 'p1', codigoInterno: 'BEB-1', nombre: 'Coca', categoria: 'Bebidas', unidadBase: 'UNIDAD', stock: 12, reservado: 2, disponible: 10, estado: 'Con stock', costoPromedio: 150, valor: 1500 },
  ],
  ...data,
});

let api: ReturnType<typeof stubApi>;
beforeEach(() => {
  api = stubApi();
});
afterEach(() => vi.unstubAllGlobals());

describe('what goes to the file', () => {
  it('takes the filters of Stock and the lots, never the page or anything else of the address', () => {
    expect(exportQuery(q('q=coca&stock=bajo&vencimiento=pronto&orden=stock&pagina=3&p=x&porLote=true'))).toBe(
      'q=coca&stock=bajo&vencimiento=pronto&orden=stock&porLote=true',
    );
    expect(exportQuery(q('porLote=otra'))).toBe('');
  });
  it('the button of Stock takes along everything that is filtered there', () => {
    expect(exportHref(q('vencimiento=pronto&p=x'))).toBe('/panel/inventario/exportar?vencimiento=pronto');
    expect(exportHref(q(''))).toBe('/panel/inventario/exportar');
  });
  it('over the limit it says so, instead of cutting the file', () => {
    expect(exportProblem({ filasArchivo: 10000, maximo: 10000 })).toBeNull();
    expect(exportProblem({ filasArchivo: 12345, maximo: 10000 })).toContain('12.345 filas y el máximo es 10.000');
  });
});

describe('Exportar stock (INV-V07)', () => {
  it('asks the preview with the same filters and counts the visit', async () => {
    api.mockResolvedValue(ok(preview()));
    await load(exportStock as Loader, '/panel/inventario/exportar?stock=bajo&porLote=true');
    const [url, init] = api.mock.calls[0];
    expect(url).toBe('http://api.test/inventario/stock/exportar/vista-previa?stock=bajo&porLote=true');
    expect(new Headers(init?.headers).get('X-Wapsell-Pantalla')).toBe('/inventario/exportar');
  });

  it('downloads exactly what the preview shows', () => {
    const page = html(ExportStock, '/panel/inventario/exportar?stock=bajo&porLote=true', { preview: preview({ porLote: true }) });
    expect(page).toContain('href="/panel/inventario/exportar/archivo?stock=bajo&amp;porLote=true" download=""');
    expect(page).toContain('Valor del stock');
    expect(page).toMatch(/type="checkbox"[^>]*checked/);
  });

  it('shows no cost to who may not see it, and says why', () => {
    const tarjetas = { productos: 1, bajoMinimo: 0, lotesPorVencer: 2 };
    const filas = preview().filas.map((row) => ({ ...row, costoPromedio: undefined, valor: undefined }));
    const page = html(ExportStock, '/panel/inventario/exportar', { preview: preview({ tarjetas, filas, columnas: ['codigo_interno', 'nombre'] }) });
    expect(page).not.toContain('Valor');
    expect(page).toContain('tu rol no los ve');
  });

  it('does not offer a download with nothing in it, or over the limit', () => {
    const empty = html(ExportStock, '/panel/inventario/exportar', { preview: preview({ total: 0, filas: [], filasArchivo: 0 }) });
    expect(empty).toContain('No hay productos que coincidan.');
    expect(empty).not.toContain('/exportar/archivo');
    const huge = html(ExportStock, '/panel/inventario/exportar', { preview: preview({ filasArchivo: 10001 }) });
    expect(huge).toContain('10.001 filas');
    expect(huge).not.toContain('/exportar/archivo');
  });

  it('passes the file with its name, and a page without access is an alert', async () => {
    api.mockResolvedValue(new Response('PK', { headers: { 'content-disposition': 'attachment; filename="stock-2027-01-02.xlsx"' } }));
    const file = await load(exportFile as Loader, '/panel/inventario/exportar/archivo?q=coca&pagina=2');
    expect(api.mock.calls[0][0]).toBe('http://api.test/inventario/stock/exportar?q=coca');
    expect(file.headers.get('content-disposition')).toContain('stock-2027-01-02.xlsx');
    expect(html(ExportStock, '/panel/inventario/exportar', { preview: null })).toContain('role="alert"');
  });
});

describe('Actividad, one per section (D-PINV-05 B)', () => {
  const list = { filas: [], total: 0, pagina: 1, paginas: 1, porPagina: 50, todo: true, tarjetas: { todo: 0, hoy: 0, semana: 0, mes: 0 }, opciones: { persona: [], accion: [] }, sugerencias: [] };

  it('Inventario asks for the stock, whatever the address says, and counts the visit', async () => {
    api.mockResolvedValue(ok(list));
    await load(stockActivity as Loader, '/panel/inventario/actividad?tema=precios&periodo=7d');
    const [url, init] = api.mock.calls[0];
    expect(url).toBe('http://api.test/auditoria/inventario?periodo=7d');
    expect(new Headers(init?.headers).get('X-Wapsell-Pantalla')).toBe('/inventario/actividad');
  });

  it('each one says what it is about and opens Auditoría with its topic', () => {
    const stock = html(StockActivity, '/panel/inventario/actividad', { list });
    expect(stock).toContain('Todavía no hay movimientos de stock.');
    expect(stock).toContain('href="/panel/auditoria?tema=stock"');
    const products = html(ProductActivity, '/panel/mercaderia/actividad', { list });
    expect(products).toContain('href="/panel/auditoria?tema=precios"');
    expect(html(StockActivity, '/panel/inventario/actividad', { list: { ...list, todo: false } })).toContain('Lo que hiciste vos con el stock.');
  });

  it('the old links to the stock go to its own screen', async () => {
    const moved = await load(productActivity as Loader, '/panel/mercaderia/actividad?tema=stock&periodo=hoy');
    expect([moved.status, moved.headers.get('location')]).toEqual([302, '/panel/inventario/actividad?periodo=hoy']);
    expect(api).not.toHaveBeenCalled();
  });
});
