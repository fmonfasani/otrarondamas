import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toResponse } from './helpers/route';
import { action, loader } from '../app/routes/_customer.chats_.avisos';
import { buyerSignInCookie } from '../app/services/buyer-session.server';

type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
const call = async (handler: unknown, init: RequestInit = {}) =>
  toResponse(await (handler as Handler)({ request: new Request('http://app.test/chats/avisos', init), params: {}, context: {} }));
const reply = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
const buyerCookie = async () =>
  (await buyerSignInCookie(new Request('http://app.test/'), { accessToken: 'buyer-jwt', comprador: { nombre: 'Ana', email: 'ana@test' } })).split(';')[0];
const browser = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'k', auth: 'a' } };

// Owner 2026-12-28 — one «Activar avisos» for all the buyer's stores, from «Chat».
describe('buyer avisos (/chats/avisos)', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('without a buyer session: off, and nothing reaches the API', async () => {
    const settings = await call(loader);
    expect(settings.status).toBe(401);
    expect(await settings.json()).toEqual({ enabled: false, publicKey: null });
    expect((await call(action, { method: 'POST', body: JSON.stringify(browser) })).status).toBe(401);
    expect(api).not.toHaveBeenCalled();
  });

  it('reads the settings with the buyer token, never caching them', async () => {
    api.mockResolvedValueOnce(reply({ enabled: true, publicKey: 'pk', tiendas: 3 }));
    const settings = await call(loader, { headers: { Cookie: await buyerCookie() } });
    expect(await settings.json()).toEqual({ enabled: true, publicKey: 'pk', tiendas: 3 });
    expect(settings.headers.get('Cache-Control')).toBe('no-store');
    expect(api.mock.calls[0][0]).toBe('http://api.test/auth/comprador/avisos');
    expect(new Headers(api.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer buyer-jwt');
  });

  it('subscribes and unsubscribes this browser; refuses other methods and bad bodies', async () => {
    const cookie = await buyerCookie();
    api.mockResolvedValueOnce(reply({ tiendas: 2 }, 201));
    expect((await call(action, { method: 'POST', headers: { Cookie: cookie }, body: JSON.stringify(browser) })).status).toBe(204);
    expect(api.mock.calls[0][1]?.method).toBe('POST');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual(browser);

    api.mockResolvedValueOnce(reply(null, 204));
    const off = await call(action, { method: 'DELETE', headers: { Cookie: cookie }, body: JSON.stringify({ endpoint: browser.endpoint }) });
    expect(off.status).toBe(204);
    expect(api.mock.calls[1][1]?.method).toBe('DELETE');

    expect((await call(action, { method: 'PUT', headers: { Cookie: cookie }, body: '{}' })).status).toBe(405);
    expect((await call(action, { method: 'POST', headers: { Cookie: cookie }, body: 'no es json' })).status).toBe(400);
    expect((await call(action, { method: 'POST', headers: { Cookie: cookie }, body: 'x'.repeat(8001) })).status).toBe(413);
    expect(api).toHaveBeenCalledTimes(2);
  });
});
