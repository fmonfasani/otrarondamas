import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, toResponse } from './helpers/route';
import { action, loader } from '../app/routes/_business.panel.mercaderia_.fotos';
import { PHOTO_SEARCH, backQuery, galleryHref, optionCount, styledStateText, tagList } from '../app/utils/photo-gallery';
import { searchQuery } from '../app/utils/list-search';

// SSD-CAT-FOTO-001 FOTO-V01/V02/V05 — the Fotos screen: the search, one photo's tags, and a batch.
type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => Promise<unknown>;

describe('Fotos screen', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/me')) return ok({ id: 'u-1', rol: 'OWNER' });
        return api(url, init);
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const call = async (handler: unknown, url: string, body?: URLSearchParams) =>
    toResponse(
      await (handler as Handler)({
        request: new Request(url, { method: body ? 'POST' : 'GET', body, headers: { Cookie: await sessionCookie() } }),
        params: {},
        context: {},
      }),
    );

  it('asks the API with the filters of Productos plus tags, and passes the saved message', async () => {
    api.mockImplementation(async () => ok({ fotos: [], total: 0, pagina: 1, paginas: 1, porPagina: 48, opciones: {}, sugerencias: [] }));
    const response = await call(loader, 'http://app.test/panel/mercaderia/fotos?q=agua&etiqueta=promo&marca=x&orden=recientes&f=abc&guardado=Listo');
    const body = (await response.json()) as { saved: string; results: { total: number } };
    expect(body).toMatchObject({ saved: 'Listo', results: { total: 0 } });
    const [url] = api.mock.calls[0];
    const asked = new URL(url).searchParams;
    expect(asked.get('q')).toBe('agua');
    expect(asked.get('etiqueta')).toBe('promo');
    expect(asked.get('marca')).toBe('x');
    expect(asked.get('orden')).toBe('recientes');
    expect(asked.has('f')).toBe(false);
    expect(asked.has('guardado')).toBe(false);
  });

  it('still answers the page when the API fails', async () => {
    api.mockImplementation(async () => new Response('{}', { status: 500 }));
    const body = (await (await call(loader, 'http://app.test/panel/mercaderia/fotos')).json()) as { results: unknown };
    expect(body.results).toBeNull();
  });

  it('saves the tags and text of a photo and comes back to it with the same filters', async () => {
    api.mockImplementation(async () => ok({ id: 'f-1' }));
    const response = await call(
      action,
      'http://app.test/panel/mercaderia/fotos',
      formBody([
        ['intent', 'tags'],
        ['productoId', 'p-1'],
        ['fotoId', 'f-1'],
        ['updatedAt', '2026-12-31T00:00:00.000Z'],
        ['etiquetas', ' promo, frente ,, '],
        ['textoAlternativo', 'Botella'],
        ['volver', 'etiqueta=promo&f=old&guardado=x'],
      ]),
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('Location') ?? '', 'http://app.test');
    expect(location.pathname).toBe('/panel/mercaderia/fotos');
    expect(location.searchParams.get('etiqueta')).toBe('promo');
    expect(location.searchParams.get('f')).toBe('f-1');
    expect(location.searchParams.get('guardado')).toBe('Foto guardada.');
    const [url, init] = api.mock.calls[0];
    expect(url).toBe('http://api.test/catalogo/productos/p-1/fotos/f-1');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({
      etiquetas: ['promo', 'frente'],
      textoAlternativo: 'Botella',
      updatedAt: '2026-12-31T00:00:00.000Z',
    });
  });

  it('shows the reason when the photo changed meanwhile, without leaving the screen', async () => {
    api.mockImplementation(async () => new Response(JSON.stringify({ message: 'Esta foto cambió mientras la editabas. Volvé a abrirla.' }), { status: 409 }));
    const response = await call(
      action,
      'http://app.test/panel/mercaderia/fotos',
      formBody([['intent', 'tags'], ['productoId', 'p-1'], ['fotoId', 'f-1'], ['etiquetas', 'x']]),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, message: 'Esta foto cambió mientras la editabas. Volvé a abrirla.' });
  });

  it('refuses too many or too long tags before calling the API', async () => {
    const many = Array.from({ length: 11 }, (_, i) => `t${i}`).join(',');
    const tooMany = await call(action, 'http://app.test/panel/mercaderia/fotos', formBody([['intent', 'tags'], ['productoId', 'p'], ['fotoId', 'f'], ['etiquetas', many]]));
    expect(tooMany.status).toBe(400);
    const tooLong = await call(action, 'http://app.test/panel/mercaderia/fotos', formBody([['intent', 'tags'], ['productoId', 'p'], ['fotoId', 'f'], ['etiquetas', 'x'.repeat(31)]]));
    expect(tooLong.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('tags several photos at once and says how many changed', async () => {
    api.mockImplementation(async () => ok({ cambiadas: 2, sinLugar: 1, encontradas: 3 }));
    const response = await call(
      action,
      'http://app.test/panel/mercaderia/fotos',
      formBody([
        ['intent', 'retag'],
        ['ids', 'a'],
        ['ids', 'b'],
        ['ids', 'c'],
        ['agregar', 'verano'],
        ['quitar', ''],
        ['volver', 'marca=x'],
      ]),
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('Location') ?? '', 'http://app.test');
    expect(location.searchParams.get('marca')).toBe('x');
    expect(location.searchParams.get('guardado')).toBe('Listo: 2 fotos cambiadas; 1 ya tenían 10 etiquetas y quedaron igual.');
    const [url, init] = api.mock.calls[0];
    expect(url).toBe('http://api.test/catalogo/fotos/etiquetas');
    expect(JSON.parse(String(init?.body))).toEqual({ ids: ['a', 'b', 'c'], agregar: ['verano'], quitar: [] });
  });

  it('asks for photos and a tag before a batch', async () => {
    const none = await call(action, 'http://app.test/panel/mercaderia/fotos', formBody([['intent', 'retag'], ['agregar', 'x']]));
    expect(await none.json()).toEqual({ ok: false, message: 'Elegí una o más fotos.' });
    const empty = await call(action, 'http://app.test/panel/mercaderia/fotos', formBody([['intent', 'retag'], ['ids', 'a']]));
    expect(await empty.json()).toEqual({ ok: false, message: 'Escribí qué etiqueta agregar o sacar.' });
    expect(api).not.toHaveBeenCalled();
  });

  it('keeps the editor actions of a product working as before', async () => {
    api.mockImplementation(async () => ok([]));
    const response = await call(action, 'http://app.test/panel/mercaderia/fotos', formBody([['intent', 'first'], ['productoId', 'p-1'], ['fotoId', 'f-2']]));
    expect(response.headers.get('Location')).toBe('/panel/mercaderia?p=p-1&fotos=ok');
  });
});

describe('Fotos screen helpers', () => {
  it('splits tags by commas and drops the empty ones', () => {
    expect(tagList(' a, b ,, c ')).toEqual(['a', 'b', 'c']);
    expect(tagList('')).toEqual([]);
  });

  it('comes back with the filters, without the last message or the open photo', () => {
    expect(backQuery('?q=x&f=1&guardado=ok&etiqueta=a')).toBe('q=x&etiqueta=a');
    expect(galleryHref('q=x', 'Hecho', 'f-9')).toBe('/panel/mercaderia/fotos?q=x&f=f-9&guardado=Hecho');
  });

  it('sends the tag filter and the shared order to the API, not the open photo', () => {
    const query = searchQuery(new URLSearchParams('etiqueta=promo&orden=recientes&f=1&categoria=c'), PHOTO_SEARCH);
    expect(new URLSearchParams(query).getAll('etiqueta')).toEqual(['promo']);
    expect(query).toContain('orden=recientes');
    expect(query).toContain('categoria=c');
    expect(query).not.toContain('f=1');
  });

  it('reads a count out of the search options', () => {
    expect(optionCount({ foto: [{ valor: 'con', etiqueta: 'Con foto', cantidad: 4 }] }, 'foto', 'con')).toBe(4);
    expect(optionCount({}, 'foto', 'sin')).toBe(0);
  });

  it('says whether the styled file is ready (PR-FOTO-05)', () => {
    expect(styledStateText('AL_DIA')).toBe('Lista, con el estilo de hoy.');
    expect(styledStateText('DESACTUALIZADA')).toContain('se rehace al abrirla');
    expect(styledStateText(undefined)).toBe('Se arma la primera vez que la abrís.');
  });
});
