import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { activeSuppliers } from '../app/utils/inventory';
import { action as ordersAction, loader as ordersLoader } from '../app/routes/_business.panel.compras';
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

describe('supplier standing (D-PROC-15)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers only active suppliers for a new order; an older API without the flag counts as active', () => {
    expect(activeSuppliers([{ id: 'a', activo: true }, { id: 'b', activo: false }, { id: 'c' }]).map((s) => s.id)).toEqual(['a', 'c']);
  });

  it('deactivates with its reason and reactivates', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ id: 'prov-1' }));
    const off = await postTo(ordersAction, 'compras/proveedores?p=prov-1', [['intent', 'deactivateSupplier'], ['proveedorId', 'prov-1'], ['motivo', ' Dejó de vendernos ']]);
    await expect(off.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0]).toEqual(['http://api.test/proveedores/prov-1/baja', expect.objectContaining({ method: 'POST', body: JSON.stringify({ motivo: 'Dejó de vendernos' }) })]);
    await postTo(ordersAction, 'compras/proveedores?p=prov-1', [['intent', 'reactivateSupplier'], ['proveedorId', 'prov-1']]);
    expect(api.mock.calls[1][0]).toBe('http://api.test/proveedores/prov-1/reactivar');
  });

  it('asks for the reason before calling the API', async () => {
    const api = stubApi();
    const response = await postTo(ordersAction, 'compras/proveedores', [['intent', 'deactivateSupplier'], ['proveedorId', 'prov-1'], ['motivo', 'no']]);
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });
});
