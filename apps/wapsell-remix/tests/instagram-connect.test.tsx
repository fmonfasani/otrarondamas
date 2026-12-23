import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, toResponse } from './helpers/route';
import type { InstagramAccount } from '../app/components/red/InstagramCard';
import { INSTAGRAM_SAYS, MyInstagram } from '../app/components/red/MyInstagram';
import { loader as connect } from '../app/routes/_customer.cuenta_.red_.instagram';
import { loader as ownPhoto } from '../app/routes/_customer.cuenta_.red_.instagram_.foto';
import { action as showcase } from '../app/routes/_customer.cuenta_.red_.vidriera';
import { loader as publicPhoto } from '../app/routes/[@].$alias_.instagram.foto';
import { loader as deleted } from '../app/routes/instagram.borrado';
import { buyerSignInCookie } from '../app/services/buyer-session.server';

type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
const call = async (handler: unknown, url: string, init: RequestInit = {}, params: Record<string, string> = {}) =>
  toResponse(await (handler as Handler)({ request: new Request(`http://app.test${url}`, init), params, context: {} }));
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** The cookies a response leaves in the browser, ready to send back. */
const jar = (response: Response) =>
  response.headers.getSetCookie().filter((c) => !/Max-Age=0/i.test(c)).map((c) => c.split(';')[0]).join('; ');
const location = (response: Response) => response.headers.get('Location');

const HERE = '/cuenta/red/instagram';
const SHOWCASE = '/cuenta/red/vidriera';

// OR-B4-061 — «Conectar mi Instagram», in the creator's showcase.
describe('connect my Instagram', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;
  let session: string;
  const asked = () => api.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url.replace('http://api.test', '')}`);

  beforeEach(async () => {
    process.env.API_BASE_URL = 'http://api.test';
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)));
    session = (
      await buyerSignInCookie(new Request('http://app.test'), {
        accessToken: 'buyer-jwt',
        comprador: { nombre: 'Lucía', email: 'lucia@test' },
      })
    ).split(';')[0];
  });
  afterEach(() => vi.unstubAllGlobals());

  const visit = (query = '', cookies = '') => call(connect, `${HERE}${query}`, { headers: { Cookie: `${session}; ${cookies}` } });
  /** Up to Instagram's screen: this browser's cookie and the value that must come back with it. */
  const start = async () => {
    api.mockImplementationOnce(async (url) => reply({ url: `https://www.instagram.com/oauth/authorize${new URL(url).search}` }));
    const response = await visit();
    const to = new URL(location(response) ?? '');
    api.mockClear();
    return { to: `${to.origin}${to.pathname}`, state: to.searchParams.get('state') ?? '', cookies: jar(response) };
  };
  /** Accepts in Instagram and comes back; the API answers `answer`. */
  const accept = async (answer: Response) => {
    const { state, cookies } = await start();
    api.mockResolvedValueOnce(answer);
    return visit(`?code=from-instagram&state=${state}`, cookies);
  };

  it('goes to Instagram with a value that stays in this browser', async () => {
    expect(location(await call(connect, HERE))).toBe(`/es/auth/login?redirectTo=${encodeURIComponent(SHOWCASE)}`);
    const { to, state, cookies } = await start();
    expect(to).toBe('https://www.instagram.com/oauth/authorize');
    expect(state).toMatch(/^[\w-]{32}$/);
    expect(cookies).toContain('__wapsell_instagram=');
    // Not a creator, or Instagram not set up yet: nobody leaves for Instagram.
    api.mockResolvedValueOnce(reply({ code: 'CAPACIDAD_INACTIVA' }, 403));
    expect(location(await visit())).toBe(`${SHOWCASE}?instagram=fallo`);
  });

  it('coming back connects it, only in the browser that started', async () => {
    const { state, cookies } = await start();
    expect(location(await visit(`?code=attacker&state=${state}`))).toBe(`${SHOWCASE}?instagram=fallo`);
    expect(location(await visit('?code=attacker&state=other', cookies))).toBe(`${SHOWCASE}?instagram=fallo`);
    expect(api).not.toHaveBeenCalled();

    api.mockResolvedValueOnce(reply({}));
    const back = await visit(`?code=from-instagram&state=${state}`, cookies);
    expect(asked()).toEqual(['POST /red/creador/instagram']);
    expect(api.mock.calls[0][1]).toMatchObject({
      body: JSON.stringify({ code: 'from-instagram' }),
      headers: { Authorization: 'Bearer buyer-jwt' },
    });
    expect(location(back)).toBe(`${SHOWCASE}?instagram=listo`);
    expect(jar(back)).not.toContain('__wapsell_instagram');
  });

  it('says what happened, in words of its own', async () => {
    const said = [
      location(await visit('?error=access_denied')),
      location(await accept(reply({ code: 'INSTAGRAM_EN_USO' }, 409))),
      location(await accept(reply({ code: 'ESPERA' }, 429))),
      location(await accept(reply({ code: 'INSTAGRAM_FALLO' }, 502))),
    ].map((to) => new URL(to ?? '', 'http://app.test').searchParams.get('instagram') ?? '');
    expect(said).toEqual(['cancelado', 'en-uso', 'espera', 'fallo']);
    for (const result of said) expect(INSTAGRAM_SAYS[result]).toMatchObject({ ok: false });
  });

  it('is updated and disconnected from the showcase', async () => {
    const press = (intent: string) =>
      call(showcase, SHOWCASE, { method: 'POST', headers: { Cookie: session }, body: formBody([['intent', intent]]) });
    api.mockResolvedValueOnce(reply({}));
    expect(await (await press('instagram-actualizar')).json()).toMatchObject({ ok: true });
    api.mockResolvedValueOnce(reply({ code: 'INSTAGRAM_VENCIDO', message: 'Conectalo de nuevo.' }, 409));
    expect(location(await press('instagram-actualizar'))).toBe(`${SHOWCASE}#t-instagram`);
    api.mockResolvedValueOnce(reply({ conectado: false }));
    expect(await (await press('instagram-desconectar')).json()).toMatchObject({ ok: true });
    expect(asked()).toEqual([
      'POST /red/creador/instagram/actualizar',
      'POST /red/creador/instagram/actualizar',
      'DELETE /red/creador/instagram',
    ]);
  });

  it('offers only what can be done', () => {
    const account: InstagramAccount & { vencido: boolean } = {
      usuario: 'lucia.cocina',
      nombre: 'Lucía Cocina',
      biografia: '',
      web: null,
      seguidores: 15200,
      seguidos: null,
      publicaciones: 87,
      foto: null,
      actualizadoAt: '2026-12-23T12:00:00.000Z',
      vencido: false,
    };
    const render = (props: Partial<Parameters<typeof MyInstagram>[0]>) => {
      const element = <MyInstagram account={null} available editable busy={false} {...props} />;
      return renderToStaticMarkup(<RouterProvider router={createMemoryRouter([{ path: '/', element }])} />);
    };
    expect(render({})).toContain('Conectar mi Instagram');
    expect(render({ available: false })).toBe('');
    expect(render({ editable: false })).toBe('');

    // Connected before the button is public (Meta's review): it can still be managed.
    const connected = render({ account, available: false });
    expect(connected).toContain('15.200');
    expect(connected).not.toContain('seguidos</dt>');
    expect(connected).toContain('Actualizar ahora');
    expect(connected).toContain('todos los días');
    expect(connected).not.toContain(`href="${HERE}"`);

    const ended = render({ account: { ...account, vencido: true } });
    expect(ended).toContain('Conectar de nuevo');
    expect(ended).not.toContain('Actualizar ahora');
    // Suspended by Wapsell: whoever connected it can always take it away.
    const suspended = render({ account, editable: false });
    expect(suspended).toContain('Desconectar');
    expect(suspended).not.toContain('Actualizar ahora');
    expect(suspended).not.toContain('todos los días');
  });

  it('serves the photo: the own one with the session, the public one never to shared caches', async () => {
    expect((await call(ownPhoto, `${HERE}/foto`)).status).toBe(404);
    api.mockResolvedValue(new Response('photo', { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } }));
    const own = await call(ownPhoto, `${HERE}/foto?v=1`, { headers: { Cookie: session } });
    const anyone = await call(publicPhoto, '/@/lucia/instagram/foto?v=1', {}, { alias: 'lucia' });
    for (const photo of [own, anyone]) {
      expect(photo.headers.get('Content-Type')).toBe('image/jpeg');
      expect(photo.headers.get('Cache-Control')).toContain('private');
    }
    expect(asked()).toEqual(['GET /red/creador/instagram/foto', 'GET /red/@/lucia/instagram/foto']);
  });

  it('the page Meta links after deleting shows only a real code', async () => {
    const page = async (codigo: string) => (await call(deleted, `/instagram/borrado?codigo=${codigo}`)).json();
    expect(await page('0a1b2c3d4e5f')).toEqual({ codigo: '0a1b2c3d4e5f' });
    expect(await page('Llamanos al 0800')).toEqual({ codigo: null });
  });
});
