import { afterEach, describe, expect, it, vi } from 'vitest';
import { loader as favorites } from '../app/routes/_business.panel.creadores_.favoritos';
import { loader as enterStore } from '../app/routes/_customer.tienda_.$slug_.cuenta_.comprador';
import { requireAuth } from '../app/services/auth.server';
import { placeOf } from '../app/utils/request-place';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';

const at = (path: string, headers?: HeadersInit) => new Request(`http://app.test${path}`, { headers });
const signInAndBackTo = (place: string) => `/es/auth/login?redirectTo=${encodeURIComponent(place)}`;

afterEach(() => vi.unstubAllGlobals());

describe('the address of the page a request is for', () => {
  it('is the same opening the page or going to it from another one', () => {
    expect(placeOf(at('/panel/ventas?dia=hoy'))).toBe('/panel/ventas?dia=hoy');
    expect(placeOf(at('/panel/ventas.data?dia=hoy&_routes=routes%2F_business'))).toBe('/panel/ventas?dia=hoy');
    expect(placeOf(at('/_.data'))).toBe('/');
    expect(placeOf(at('/@/juana_.data'))).toBe('/@/juana_');
  });

  it('is where someone comes back to after signing in again', async () => {
    const panel = (await requireAuth(at('/panel/ventas.data?dia=hoy')).catch((answer: unknown) => answer)) as Response;
    expect(panel.headers.get('Location')).toBe(signInAndBackTo('/panel/ventas?dia=hoy'));

    const request = at('/tienda/demo/cuenta/comprador.data?volver=chat');
    const store = toResponse(await runRoute(enterStore, { request, params: { slug: 'demo' }, context: {} }));
    expect(store.headers.get('Location')).toBe(signInAndBackTo('/tienda/demo/cuenta/comprador?volver=chat'));
  });

  it('opens Creadores › Favoritos with the favorites, also from the other tab', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ total: 0, pagina: 1, porPagina: 20, creadores: [] }));
    const request = at('/panel/creadores/favoritos.data', { Cookie: await sessionCookie() });
    const page = await toResponse(await runRoute(favorites, { request, params: {}, context: {} })).json();
    expect(page.onlyFavorites).toBe(true);
    expect(api.mock.calls.every(([url]) => url.endsWith('/red/creadores?favoritos=1'))).toBe(true);
  });
});
