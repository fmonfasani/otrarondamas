import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, postTo, toResponse } from './helpers/route';
import { action as creatorsAction, ReportCreator } from '../app/routes/_business.panel.creadores';
import ReportPage, { action, loader } from '../app/routes/_customer.reportar';
import { ReportCopyView } from '../app/components/platform/ReportCopyView';
import { StoreReviews } from '../app/components/tiendas/StoreProfile';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { signInCookie } from '../app/services/customer-session.server';
import { reasonsOf, reportedOf, reportedPlace, reportHref, type Reported } from '../app/utils/reportes';

const PRODUCT = '0b9f3f0e-5a53-4a5e-9c55-0f3c5f6a7b80';
const CHAT = '7d0c1f6a-2f5e-4b7a-8a51-6a3f0f9f1c22';
const OPINION = '3c9a1f52-6a0e-4a37-9d1b-52f0c4f7e611';
const ALL: Reported[] = [
  { tipo: 'TIENDA', tienda: 'demo' },
  { tipo: 'PRODUCTO', tienda: 'demo', productoId: PRODUCT },
  { tipo: 'CHAT', tienda: 'demo' },
  { tipo: 'CHAT', conversacionId: CHAT },
  { tipo: 'CREADOR', creador: 'lucia.reels' },
  { tipo: 'OPINION', tienda: 'demo', opinionId: OPINION },
];

// OR-B4-065 — «Reportar»: what is reported travels in the address of /reportar.
describe('the address of a report', () => {
  const read = (query: string) => reportedOf(new URLSearchParams(query));

  it('says the same thing when it is read back', () => {
    for (const reported of ALL) expect(read(reportHref(reported).split('?')[1])).toEqual(reported);
    expect(ALL.map(reportHref)).toEqual([
      '/reportar?tienda=demo',
      `/reportar?tienda=demo&producto=${PRODUCT}`,
      '/reportar?tienda=demo&chat=1',
      `/reportar?chat=${CHAT}`,
      '/reportar?creador=lucia.reels',
      `/reportar?tienda=demo&opinion=${OPINION}`,
    ]);
  });

  it('is nothing when it names nothing we know', () => {
    for (const query of ['', 'tienda=..%2Fadmin', 'tienda=demo&producto=1', 'tienda=demo&opinion=1', 'chat=1', 'creador=a%2Fb']) expect(read(query)).toBeNull();
  });

  it('goes back to where the person was', () => {
    expect(ALL.map((reported) => reportedPlace(reported).href)).toEqual([
      '/tienda/demo',
      `/tienda/demo/producto/${PRODUCT}`,
      '/tienda/demo/chat',
      `/cuenta/red/chats/${CHAT}`,
      '/@/lucia.reels',
      '/tienda/demo?seccion=opiniones',
    ]);
  });
});

describe('/reportar', () => {
  const blank = new Request('http://app.test/');
  const cookieOf = (header: string) => header.split(';')[0];
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const storeLogin = { accessToken: 'store-jwt', cliente: { nombre: 'Ana', email: 'ana@test' } };
  let buyer: string;
  let customer: string;
  let known: boolean;
  let asked: Array<[string, string, unknown]>;
  let answers: Record<string, () => Response>;

  beforeEach(async () => {
    process.env.API_BASE_URL = 'http://api.test';
    buyer = cookieOf(await buyerSignInCookie(blank, { accessToken: 'buyer-jwt', comprador: { nombre: 'Ana', email: 'ana@test' } }));
    customer = cookieOf(await signInCookie(blank, 'demo', storeLogin));
    known = true;
    asked = [];
    const received = () => reply({ enviado: true, repetido: false });
    answers = {
      '/demo/tienda': () => reply({ nombre: 'Demo', slug: 'demo' }),
      [`/demo/tienda/productos/${PRODUCT}`]: () => reply({ productoId: PRODUCT, nombre: 'Yerba' }),
      '/red/@/lucia.reels': () => reply({ alias: 'lucia.reels', nombreVisible: 'Lucía' }),
      [`/red/chats/${CHAT}/mensajes`]: () => reply({ negocio: { nombre: 'Kiosco Sol', slug: 'sol' }, mensajes: [] }),
      '/demo/tienda/valoraciones': () =>
        reply({ promedio: 1, cantidad: 1, recientes: [{ id: OPINION, estrellas: 1, comentario: 'Un insulto', nombre: 'Caro P.', createdAt: '2026-12-30T12:00:00Z' }] }),
      '/auth/comprador/reportes': received,
      '/demo/tienda/reportes': received,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const { pathname } = new URL(String(input));
        if (pathname === '/auth/comprador/negocio/demo') return known ? reply(storeLogin) : reply({}, 404);
        const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? '';
        if (init?.method === 'POST') asked.push([pathname, token, JSON.parse(String(init.body))]);
        return answers[pathname]?.() ?? reply({}, 404);
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
  const run = async (handler: unknown, reported: Reported, cookies: string[], pairs?: Array<[string, string]>) => {
    const init = pairs ? { method: 'POST', body: formBody(pairs) } : {};
    const request = new Request(`http://app.test${reportHref(reported)}`, { ...init, headers: { Cookie: cookies.join('; ') } });
    try {
      return toResponse(await (handler as Handler)({ request, params: {}, context: {} }));
    } catch (thrown) {
      if (thrown instanceof Response) return thrown;
      throw thrown;
    }
  };
  const open = (reported: Reported, cookies = [buyer]) => run(loader, reported, cookies);
  const send = (reported: Reported, cookies = [buyer], motivo = 'OTRO', detalle = ' No me gusta ') =>
    run(action, reported, cookies, [['motivo', motivo], ['detalle', detalle]]);
  const [store, product, storeChat, creatorChat, creator, opinion] = ALL;

  it('names what is being reported, and keeps the page private', async () => {
    const names = [];
    for (const reported of ALL) names.push((await (await open(reported)).json()).nombre);
    expect(names).toEqual(['Demo', 'Yerba · Demo', 'Demo', 'Kiosco Sol', 'Lucía · @lucia.reels', '«Un insulto» · Caro P., en Demo']);
    expect((await open(store)).headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('asks a visitor to sign in, and brings them back to the report', async () => {
    const back = encodeURIComponent(`/reportar?tienda=demo&producto=${PRODUCT}`);
    for (const response of [await open(product, []), await send(product, [])]) {
      expect(response.headers.get('Location')).toBe(`/es/auth/login?redirectTo=${back}`);
    }
    expect(asked).toEqual([]);
  });

  it('sends it with the Wapsell account, to the door of the buyers', async () => {
    const response = await send(product, [buyer], 'ESTAFA');
    expect(await response.json()).toEqual({ sent: true, again: false, message: '' });
    await send(creator);
    await send(creatorChat);
    const said = { motivo: 'OTRO', detalle: 'No me gusta' };
    expect(asked).toEqual([
      ['/auth/comprador/reportes', 'buyer-jwt', { ...product, ...said, motivo: 'ESTAFA' }],
      ['/auth/comprador/reportes', 'buyer-jwt', { ...creator, ...said }],
      ['/auth/comprador/reportes', 'buyer-jwt', { ...creatorChat, ...said }],
    ]);
  });

  it('reports a comment, never offers to block the store for it, and misses one that is gone', async () => {
    expect((await (await open(opinion)).json()).tienda).toBeNull();
    await send(opinion, [customer], 'ACOSO');
    expect(asked).toEqual([['/demo/tienda/reportes', 'store-jwt', { ...opinion, motivo: 'ACOSO', detalle: 'No me gusta' }]]);
    answers['/demo/tienda/valoraciones'] = () => reply({ promedio: 1, cantidad: 1, recientes: [] });
    expect((await open(opinion)).status).toBe(404);
  });

  it('works for who has an account in that store alone, but not for another store', async () => {
    await send(store, [customer]);
    expect(asked.map(([path, token]) => [path, token])).toEqual([['/demo/tienda/reportes', 'store-jwt']]);
    const other = await open({ tipo: 'TIENDA', tienda: 'otra' }, [customer]);
    expect(other.headers.get('Location')).toBe('/es/auth/login?redirectTo=%2Freportar%3Ftienda%3Dotra');
  });

  it('reports the chat with a store as its customer', async () => {
    // The browser holds another store's session, or none: theirs opens by itself.
    const page = await open(storeChat);
    expect(page.headers.get('Set-Cookie')).toContain('__wapsell_customer=');
    await send(storeChat, [buyer, customer]);
    expect(asked).toEqual([['/demo/tienda/reportes', 'store-jwt', { ...storeChat, motivo: 'OTRO', detalle: 'No me gusta' }]]);
    known = false;
    expect((await open(storeChat)).headers.get('Location')).toBe('/tienda/demo/cuenta?volver=chat');
  });

  it('says when it was already reported, and why it could not be sent', async () => {
    answers['/auth/comprador/reportes'] = () => reply({ enviado: true, repetido: true });
    expect(await (await send(store)).json()).toMatchObject({ sent: true, again: true });
    answers['/auth/comprador/reportes'] = () => reply({ message: 'Contanos qué pasa.' }, 400);
    const refused = await send(store);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ sent: false, again: false, message: 'Contanos qué pasa.' });
  });

  it('asks to sign in again when the session ended', async () => {
    const ended = () => reply({ message: 'x' }, 401);
    answers['/auth/comprador/reportes'] = ended;
    answers[`/red/chats/${CHAT}/mensajes`] = ended;
    for (const [response, reported] of [[await send(store), store], [await open(creatorChat), creatorChat]] as const) {
      expect(response.headers.get('Location')).toBe(reportHref(reported));
      expect(response.headers.get('Set-Cookie')).toContain('__wapsell_buyer=;');
      expect(response.headers.get('Set-Cookie')).toContain('__wapsell_customer=;');
    }
  });

  it('is not there when what it names is gone, and says so when the API is down', async () => {
    delete answers[`/demo/tienda/productos/${PRODUCT}`];
    delete answers['/red/@/lucia.reels'];
    expect([(await open(product)).status, (await open(creator)).status]).toEqual([404, 404]);
    answers['/demo/tienda'] = () => reply({}, 500);
    expect((await open(store)).status).toBe(503);
  });

  const page = (reported: Reported, actionData?: object) => {
    const loaded = { page: { reported, nombre: 'Demo' } };
    const router = createMemoryRouter([{ id: 'page', path: '/reportar', loader: () => loaded.page, action: () => null, Component: ReportPage }], {
      initialEntries: [reportHref(reported)],
      hydrationData: { loaderData: loaded, actionData: actionData ? { page: actionData } : null },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('<!-- -->', '');
  };

  it('shows the reasons of each thing, and who will not hear of it', () => {
    const html = page(storeChat);
    expect(html).toContain('Reportar este chat');
    for (const { code, label } of reasonsOf('CHAT')) {
      expect(html).toContain(`value="${code}"`);
      expect(html).toContain(label);
    }
    expect(html).toContain('Wapsell va a leer los últimos mensajes de este chat');
    expect(html).toContain('La tienda no se entera de quién hizo el reporte.');
    expect(page(creator)).toContain('Esa persona no se entera de quién hizo el reporte.');
    expect(page(store, { sent: false, again: false, message: 'Contanos qué pasa.' })).toContain('role="alert">Contanos qué pasa.');
  });

  it('thanks them, with the way back', () => {
    const html = page(product, { sent: true, again: false, message: '' });
    expect(html).toContain('Gracias por avisar');
    expect(html).toContain(`href="/tienda/demo/producto/${PRODUCT}"`);
    expect(html).not.toContain('<form');
    expect(page(product, { sent: true, again: true, message: '' })).toContain('Ya nos habías avisado');
  });
});

describe('a comment in «Opiniones» (OR-B4-076)', () => {
  const said = { id: OPINION, estrellas: 1, comentario: 'Un insulto', nombre: 'Caro P.', createdAt: '2026-12-30T12:00:00Z' };

  it('has its own «Reportar»', () => {
    const store = { nombre: 'Demo', slug: 'demo' } as Parameters<typeof StoreReviews>[0]['store'];
    const router = createMemoryRouter([{ path: '/', element: <StoreReviews store={store} ratings={{ promedio: 1, cantidad: 1, recientes: [said] }} /> }]);
    const html = renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('&amp;', '&');
    expect(html).toContain(`href="/reportar?tienda=demo&opinion=${OPINION}"`);
  });

  it('is shown to Wapsell with its stars', () => {
    const html = renderToStaticMarkup(<ReportCopyView copy={{ estrellas: 1, comentario: 'Un insulto' }} files="/x" tipo="OPINION" />);
    expect(html).toContain('★☆☆☆☆');
    expect(html).toContain('Un insulto');
  });
});

describe('a team reports a creator', () => {
  afterEach(() => vi.unstubAllGlobals());
  const pairs: Array<[string, string]> = [['intent', 'reportar'], ['alias', 'lucia.reels'], ['motivo', 'ACOSO'], ['detalle', '']];
  const answered = async (response: Response) => {
    process.env.API_BASE_URL = 'http://api.test';
    const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>().mockResolvedValue(response);
    const me = () => new Response(JSON.stringify({ id: 'u-1', rol: 'VENDEDOR' }), { status: 200 });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith('/auth/me') ? me() : api(String(input), init))));
    return { api, result: await postTo(creatorsAction, 'creadores?c=lucia.reels', pairs) };
  };

  it('from their showcase, whatever the role', async () => {
    const { api, result } = await answered(new Response(JSON.stringify({ enviado: true, repetido: false }), { status: 200 }));
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/creadores/lucia.reels/reportes');
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ motivo: 'ACOSO', detalle: '' }) });
    expect(await result.json()).toEqual({ ok: true, message: 'Gracias por avisar. Lo vamos a revisar.' });
  });

  it('reads why it could not be sent', async () => {
    const { result } = await answered(new Response(JSON.stringify({ message: 'Ese perfil ya no se ve.' }), { status: 404 }));
    expect(result.status).toBe(404);
    expect(await result.json()).toEqual({ ok: false, message: 'Ese perfil ya no se ve.' });
  });

  it('offers it folded, with the reasons of a profile', () => {
    const router = createMemoryRouter([{ path: '/', action: () => null, element: <ReportCreator alias="lucia.reels" busy={false} /> }]);
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('<summary>Reportar a este creador</summary>');
    expect(html).not.toContain('<details open');
    for (const { label } of reasonsOf('CREADOR')) expect(html).toContain(label);
  });
});
