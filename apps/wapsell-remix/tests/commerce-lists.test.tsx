import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { loader as purchasesLoader } from '../app/routes/_business.panel.compras';
import { loader as suppliersLoader } from '../app/routes/_business.panel.compras_.proveedores';
import { loader as documentsListLoader } from '../app/routes/_business.panel.compras_.documentos_.lista';
import { loader as historyLoader } from '../app/routes/_business.panel.ventas_.historial';
import {
  PayableSearchList,
  PurchaseSearchList,
  recordHref,
} from '../app/components/panel/PurchaseLists';
import {
  PAYABLE_SEARCH,
  PURCHASE_SEARCH,
  SALE_SEARCH,
  type PayableList,
  type PurchaseList,
} from '../app/utils/commerce-lists';
import { appliedFilters, filterKeys } from '../app/utils/list-search';

async function load(loader: unknown, path: string) {
  const request = new Request(`http://app.test/panel/${path}`, {
    headers: { Cookie: await sessionCookie() },
  });
  return toResponse(await runRoute(loader as never, { request, params: {}, context: {} }));
}
const urls = (api: ReturnType<typeof stubApi>) => api.mock.calls.map((call) => String(call[0]));
const page = { total: 1, pagina: 1, paginas: 1, porPagina: 25, opciones: {}, sugerencias: [] };
const render = (element: React.ReactNode, address: string) =>
  renderToStaticMarkup(
    <RouterProvider
      router={createMemoryRouter([{ path: '*', element }], { initialEntries: [address] })}
    />,
  );

describe('SSD-SRC-001 stage 3 — what each list asks for', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('searches the purchases in the API, without the open one, and no longer brings every order', async () => {
    const api = stubApi();
    api.mockImplementation(async (url) =>
      ok(String(url).includes('/caja') ? { caja: { estado: 'CERRADA' }, aperturaVigente: null } : []),
    );
    await load(purchasesLoader, 'compras?q=fernet&proveedor=s1&proveedor=s2&c=c-1&pagina=2&otra=x');
    expect(urls(api)).toContain(
      'http://api.test/compras/buscar?q=fernet&proveedor=s1&proveedor=s2&pagina=2',
    );
    expect(urls(api)).toContain('http://api.test/compras/c-1');
    expect(urls(api)).not.toContain('http://api.test/compras');
  });

  it('searches suppliers and documents in theirs', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok([]));
    await load(suppliersLoader, 'compras/proveedores?deuda=con&p=s1');
    expect(urls(api)).toContain('http://api.test/proveedores/buscar?deuda=con');
    api.mockClear();
    await load(documentsListLoader, 'compras/documentos/lista?vencimiento=VENCIDO');
    expect(urls(api)).toEqual([
      'http://api.test/proveedores',
      'http://api.test/compras/documentos/buscar?vencimiento=VENCIDO',
    ]);
  });

  it('BR-SRC-015: the old links of the history keep working', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({}));
    const moved = await load(
      historyLoader,
      'ventas/historial?numero=12&clienteId=c1&estadoCobro=PARCIAL&desde=2027-01-01',
    );
    expect(moved.status).toBe(302);
    const to = new URL(String(moved.headers.get('Location')), 'http://app.test');
    expect(Object.fromEntries(to.searchParams)).toEqual({
      q: '12',
      cliente: 'c1',
      cobro: 'PARCIAL',
      desde: '2027-01-01',
    });
    await load(historyLoader, 'ventas/historial?q=12&desde=2027-01-01');
    expect(urls(api)).toEqual(['http://api.test/ventas/buscar?q=12&desde=2027-01-01']);
  });
});

describe('SSD-SRC-001 stage 3 — the lists', () => {
  it('reads the dates as dates and the amounts as money', () => {
    const shown = (query: string) =>
      appliedFilters(new URLSearchParams(query), SALE_SEARCH, {}).map((f) =>
        `${f.group}: ${f.label}`.replace(/\s/g, ' '),
      );
    expect(shown('desde=2027-01-02')).toEqual(['Fechas: desde 02/01/2027']);
    expect(shown('desde=2027-01-02&hasta=2027-01-05')).toEqual(['Fechas: 02/01/2027 a 05/01/2027']);
    expect(shown('hasta=ayer')).toEqual([]);
    expect(shown('importe_max=1500')).toEqual(['Importe: hasta $ 1.500']);
  });

  it('opening a record keeps the filters and the page, and none of them is the record', () => {
    const params = new URLSearchParams('q=coca&pagina=3&nueva=1');
    expect(recordHref(params, 'c', 'c-9')).toBe('?q=coca&pagina=3&c=c-9');
    expect(recordHref(new URLSearchParams('c=c-9'), 'c', null)).toBe('.');
    expect(filterKeys(PURCHASE_SEARCH)).not.toContain('c');
  });

  it('a purchase says its receipt and what is owed; a cancelled one owes nothing', () => {
    const row = {
      id: 'c-1',
      numero: 12,
      numeroFactura: null,
      estado: 'RECIBIDA' as const,
      total: 1000,
      saldo: 400,
      pagado: 600,
      fecha: '2027-01-02T15:00:00Z',
      proveedorId: 's1',
      proveedor: 'Delinter',
      productos: 1,
      documentos: ['Factura A 0008-00010294'],
    };
    const list = {
      ...page,
      filas: [row, { ...row, id: 'c-2', estado: 'CANCELADA' as const }],
      tarjetas: {},
    } as unknown as PurchaseList;
    const html = render(<PurchaseSearchList list={list} selectedId="c-1" />, '/?q=delinter');
    expect(html).toContain('OC 12 · Factura A 0008-00010294 · 1 producto');
    expect(html.match(/Debés/g)).toHaveLength(1);
    expect(html).toContain('href="/?q=delinter&amp;c=c-1"');
  });

  it('what is owed adds up only when something is filtered', () => {
    const list = {
      ...page,
      hoy: '2027-01-02',
      suma: 950,
      filas: [
        {
          compraId: 'c-1',
          numero: 7,
          proveedor: { id: 's1', nombre: 'Delinter' },
          saldo: '950',
          documento: null,
          vencimiento: '2026-12-31',
          diasAtraso: 2,
          grupo: 'VENCIDO',
        },
      ],
      tarjetas: {},
    } as unknown as PayableList;
    expect(render(<PayableSearchList list={list} />, '/')).not.toContain('Estas suman');
    const html = render(<PayableSearchList list={list} />, '/?vencimiento=VENCIDO');
    expect(html).toContain('Estas suman');
    expect(html).toContain('2 días de atraso');
    expect(PAYABLE_SEARCH.noun).toEqual(['compra por pagar', 'compras por pagar']);
  });
});
