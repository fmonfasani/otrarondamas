import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toResponse } from './helpers/route';
import { WorkList } from '../app/components/red/Works';
import { loader as ownPhoto } from '../app/routes/_customer.cuenta_.red_.trabajo.$foto';
import { action as showcase } from '../app/routes/_customer.cuenta_.red_.vidriera';
import { loader as publicPhoto } from '../app/routes/[@].$alias_.trabajo.$foto';
import { buyerSignInCookie } from '../app/services/buyer-session.server';

type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
const call = async (handler: unknown, url: string, init: RequestInit = {}, params: Record<string, string> = {}) =>
  toResponse(await (handler as Handler)({ request: new Request(`http://app.test${url}`, init), params, context: {} }));

// SSD-CRE-001 D-CRE-08 — photos in the creator's portfolio.
describe('photos of a creator’s works', () => {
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

  const upload = (file: File | null) => {
    const body = new FormData();
    body.set('intent', 'trabajo-foto');
    body.set('titulo', 'Plato del día');
    if (file) body.set('archivo', file);
    return call(showcase, '/cuenta/red/vidriera', { method: 'POST', headers: { Cookie: session }, body });
  };

  it('sends the photo with its title, and says why when it is refused', async () => {
    expect((await upload(null)).status).toBe(400);
    expect(api).not.toHaveBeenCalled();

    const file = new File(['photo'], 'plato.jpg', { type: 'image/jpeg' });
    api.mockResolvedValueOnce(new Response('{}', { status: 201 }));
    expect(await (await upload(file)).json()).toMatchObject({ ok: true });
    expect(asked()).toEqual(['POST /red/creador/portfolio/foto']);
    const init = api.mock.calls[0][1];
    // The multipart boundary is set by fetch: no content type of our own.
    expect(init?.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer buyer-jwt' });
    const sent = init?.body as FormData;
    expect([sent.get('titulo'), (sent.get('archivo') as File).name]).toEqual(['Plato del día', 'plato.jpg']);

    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Podés mostrar hasta 24 trabajos.' }), { status: 409 }));
    expect(await (await upload(file)).json()).toEqual({ ok: false, message: 'Podés mostrar hasta 24 trabajos.' });
  });

  it('shows photos and links', () => {
    const works = [
      { url: null, foto: '0123', titulo: '', marcaMencionada: 'Café X' },
      { url: 'https://blog.test/nota', foto: null, titulo: 'Nota', marcaMencionada: null },
    ];
    const html = renderToStaticMarkup(<WorkList works={works} photos="/@/lucia/trabajo" className="x" />);
    expect(html).toContain('<img src="/@/lucia/trabajo/0123" alt="Foto de un trabajo"');
    expect(html).toContain('<figcaption>Con Café X</figcaption>');
    expect(html).toContain('href="https://blog.test/nota" target="_blank" rel="noopener noreferrer nofollow">Nota</a>');
  });

  it('serves the own photo with the session and the public one to anyone', async () => {
    expect((await call(ownPhoto, '/cuenta/red/trabajo/0123', {}, { foto: '0123' })).status).toBe(404);
    api.mockResolvedValue(new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } }));
    await call(ownPhoto, '/cuenta/red/trabajo/0123', { headers: { Cookie: session } }, { foto: '0123' });
    await call(publicPhoto, '/@/lucia/trabajo/a%2Fb', {}, { alias: 'lucia', foto: 'a/b' });
    expect(asked()).toEqual(['GET /red/creador/portfolio/foto/0123', 'GET /red/@/lucia/portfolio/foto/a%2Fb']);
  });
});
