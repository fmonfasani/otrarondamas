import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { loader as ordersLoader } from '../app/routes/_business.panel.compras';
import { loader as suppliersLoader } from '../app/routes/_business.panel.compras_.proveedores';
import { loader as suggestionLoader } from '../app/routes/_business.panel.compras_.sugerencia';

type Loader = typeof ordersLoader;

async function load(loader: Loader, path: string) {
  const request = new Request(`http://app.test/panel/${path}`, { headers: { Cookie: await sessionCookie() } });
  try {
    return toResponse(await runRoute(loader as never, { request, params: { lang: 'es' }, context: {} }));
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    throw thrown;
  }
}

describe('Compras module routes (D-PROC-02)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the links of the old single screen to their own tab, keeping the rest of the query', async () => {
    stubApi();
    const suppliers = await load(ordersLoader, 'compras?tab=proveedores&p=prov-1');
    expect(suppliers.status).toBe(302);
    expect(suppliers.headers.get('Location')).toBe('/panel/compras/proveedores?p=prov-1');
    const suggestion = await load(ordersLoader, 'compras?tab=sugerencia');
    expect(suggestion.headers.get('Location')).toBe('/panel/compras/sugerencia');
  });

  it('opens a supplier record on the Proveedores tab', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok([]));
    const response = await load(suppliersLoader, 'compras/proveedores?p=prov-1');
    await expect(response.json()).resolves.toMatchObject({ tab: 'proveedores', supplierId: 'prov-1' });
    expect(api.mock.calls.map((call) => call[0])).toContain('http://api.test/proveedores/prov-1/productos');
  });

  it('asks for the suggestion only on its tab', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok([]));
    await expect((await load(suggestionLoader, 'compras/sugerencia')).json()).resolves.toMatchObject({ tab: 'sugerencia' });
    expect(api.mock.calls.map((call) => call[0])).toContain('http://api.test/sugerencia-compra');
    api.mockClear();
    await expect((await load(ordersLoader, 'compras?p=prov-1')).json()).resolves.toMatchObject({ tab: 'compras', supplierId: null });
    expect(api.mock.calls.map((call) => call[0])).not.toContain('http://api.test/sugerencia-compra');
  });
});
