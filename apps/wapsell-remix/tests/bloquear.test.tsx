import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, toResponse } from './helpers/route';
import BlockPage, { action, loader } from '../app/routes/_customer.bloquear';
import BlockedStores, { loader as listLoader } from '../app/routes/_customer.cuenta_.bloqueadas';
import { loader as storesLoader } from '../app/routes/_customer.tiendas';
import { loader as productLoader } from '../app/routes/_customer.tienda_.$slug_.producto.$id';
import { loader as storeLoader } from '../app/routes/_customer.tienda_.$slug';
import { CartStoreCard } from '../app/components/cart/CartStoreCard';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { signInCookie } from '../app/services/customer-session.server';
import { blockHref, blockPlace, blockTargetOf } from '../app/utils/bloqueos';
import { buyerHome } from '../app/utils/entrada';
import type { CartGroup } from '../app/utils/cart';

const CHAT = '7d0c1f6a-2f5e-4b7a-8a51-6a3f0f9f1c22';
const PRODUCT = '0b9f3f0e-5a53-4a5e-9c55-0f3c5f6a7b80';

// OR-B4-065 — «Bloquear»: the store and where it was asked from travel in the address.
describe('the address of a block', () => {
  const targets = ['tienda', 'chat', 'cuenta', 'carrito', CHAT].map((desde) => ({ tienda: 'demo', desde }));

  it('says the same thing when it is read back, and knows the way home', () => {
    for (const target of targets) expect(blockTargetOf(new URLSearchParams(blockHref(target).split('?')[1]))).toEqual(target);
    expect(targets.map((target) => blockPlace(target).href)).toEqual([
      '/tienda/demo',
      '/tienda/demo/chat',
      '/cuenta/bloqueadas',
      '/carrito',
      `/cuenta/red/chats/${CHAT}`,
    ]);
  });

  it('is nothing without a store, and never leads elsewhere', () => {
    for (const query of ['', 'tienda=..%2Fadmin']) expect(blockTargetOf(new URLSearchParams(query))).toBeNull();
    expect(blockTargetOf(new URLSearchParams('tienda=demo&desde=https://mal.test'))).toEqual({ tienda: 'demo', desde: 'tienda' });
  });

  it('is a place to come back to after signing in', () => {
    expect(buyerHome('/bloquear?tienda=demo')).toBe('/bloquear?tienda=demo');
  });
});

describe('blocking a store', () => {
  const blank = new Request('http://app.test/');
  const cookieOf = (header: string) => header.split(';')[0];
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const status = { tienda: { nombre: 'Demo', slug: 'demo' }, bloqueada: false, pedidosEnCurso: 0 };
  let buyer: string;
  let customer: string;
  let blocked: boolean;
  let blockStatus: number;
  let calls: string[];

  beforeEach(async () => {
    process.env.API_BASE_URL = 'http://api.test';
    buyer = cookieOf(await buyerSignInCookie(blank, { accessToken: 'buyer-jwt', comprador: { nombre: 'Ana', email: 'ana@test' } }));
    customer = cookieOf(await signInCookie(blank, 'demo', { accessToken: 'store-jwt', cliente: { nombre: 'Ana', email: 'ana@test' } }));
    blocked = false;
    blockStatus = 200;
    calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const { pathname } = new URL(String(input));
        const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? 'nadie';
        const method = init?.method ?? 'GET';
        if (pathname === '/auth/comprador/bloqueos') return reply({ tiendas: [] });
        if (/\/bloqueos?(\/|$)/.test(pathname)) {
          calls.push(`${method} ${pathname} ${token}`);
          if (blockStatus !== 200) return reply({ message: 'No se pudo.' }, blockStatus);
          if (method !== 'GET') blocked = method === 'PUT';
          return reply({ ...status, bloqueada: blocked });
        }
        if (pathname === '/explorar') calls.push(`${method} ${pathname} ${token}`);
        if (pathname === '/demo/tienda') return reply({ nombre: 'Demo', slug: 'demo' });
        if (pathname === `/demo/tienda/productos/${PRODUCT}`) return reply({ productoId: PRODUCT, nombre: 'Yerba', fotos: [] });
        return reply({}, 404);
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
  const run = async (handler: unknown, path: string, cookies: string[], pairs?: Array<[string, string]>, params: Record<string, string> = {}) => {
    const init = pairs ? { method: 'POST', body: formBody(pairs) } : {};
    const request = new Request(`http://app.test${path}`, { ...init, headers: { Cookie: cookies.join('; ') } });
    try {
      return toResponse(await (handler as Handler)({ request, params, context: {} }));
    } catch (thrown) {
      if (thrown instanceof Response) return thrown;
      throw thrown;
    }
  };
  const undo: Array<[string, string]> = [['intent', 'desbloquear']];

  it('blocks with the Wapsell account and says so on the same page', async () => {
    const sent = await run(action, '/bloquear?tienda=demo', [buyer], []);
    expect(sent.headers.get('Location')).toBe('/bloquear?tienda=demo');
    expect(calls).toEqual(['PUT /auth/comprador/bloqueos/demo buyer-jwt']);
    const page = await run(loader, '/bloquear?tienda=demo', [buyer]);
    expect(await page.json()).toMatchObject({ bloqueada: true, wapsell: true });
    expect(page.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('undoes it and goes back to where the person was', async () => {
    for (const [desde, place] of [['chat', '/tienda/demo/chat'], ['cuenta', '/cuenta/bloqueadas'], ['carrito', '/carrito'], [CHAT, `/cuenta/red/chats/${CHAT}`]]) {
      const sent = await run(action, blockHref({ tienda: 'demo', desde }), [buyer], undo);
      expect(sent.headers.get('Location')).toBe(place);
    }
    expect(new Set(calls)).toEqual(new Set(['DELETE /auth/comprador/bloqueos/demo buyer-jwt']));
  });

  it('works for who has an account in that store alone', async () => {
    expect(await (await run(loader, '/bloquear?tienda=demo', [customer])).json()).toMatchObject({ wapsell: false });
    await run(action, '/bloquear?tienda=demo&desde=chat', [customer], []);
    expect(calls).toEqual(['GET /demo/tienda/bloqueo store-jwt', 'PUT /demo/tienda/bloqueo store-jwt']);
    // The account and the cart belong to the Wapsell account.
    const other = await run(action, '/bloquear?tienda=demo&desde=carrito', [customer], undo);
    expect(other.headers.get('Location')).toContain('/es/auth/login?redirectTo=');
  });

  it('asks a visitor to sign in, and brings them back', async () => {
    const page = await run(loader, '/bloquear?tienda=demo', []);
    expect(page.headers.get('Location')).toBe(`/es/auth/login?redirectTo=${encodeURIComponent('/bloquear?tienda=demo')}`);
    expect(calls).toEqual([]);
  });

  it('says what went wrong, and a session that ended signs in again', async () => {
    blockStatus = 503;
    const failed = await run(action, '/bloquear?tienda=demo', [buyer], []);
    expect([failed.status, await failed.json()]).toEqual([503, { message: 'No se pudo.' }]);
    blockStatus = 401;
    const ended = await run(action, '/bloquear?tienda=demo', [buyer], []);
    expect(ended.headers.get('Location')).toBe('/bloquear?tienda=demo');
    expect(ended.headers.get('Set-Cookie')).toContain('__wapsell_buyer=;');
  });

  it('closes the store and its products to who blocked it, and to nobody else', async () => {
    const params = { slug: 'demo', id: PRODUCT };
    const productPath = `/tienda/demo/producto/${PRODUCT}`;
    expect((await run(productLoader, productPath, [buyer], undefined, params)).status).toBe(200);
    blocked = true;
    expect((await run(productLoader, productPath, [buyer], undefined, params)).headers.get('Location')).toBe('/tienda/demo');
    expect(await (await run(storeLoader, '/tienda/demo', [buyer], undefined, params)).json()).toMatchObject({ blocked: true });
    calls = [];
    expect(await (await run(storeLoader, '/tienda/demo', [], undefined, params)).json()).toMatchObject({ blocked: false });
    expect(calls).toEqual([]);
    // Without an answer about it, the store opens as always.
    blockStatus = 500;
    expect(await (await run(storeLoader, '/tienda/demo', [buyer], undefined, params)).json()).toMatchObject({ blocked: false });
  });

  it('asks for the stores as who is looking, and does not keep the answer', async () => {
    const page = await run(storesLoader, '/tiendas', [buyer]);
    await run(storesLoader, '/tiendas', []);
    expect(calls).toEqual(['GET /explorar buyer-jwt', 'GET /explorar nadie']);
    expect(page.headers.get('Cache-Control')).toBe('private, no-cache');
  });

  it('lists the blocked ones only to their person', async () => {
    expect((await run(listLoader, '/cuenta/bloqueadas', [])).headers.get('Location')).toBe('/es/auth/login?redirectTo=%2Fcuenta%2Fbloqueadas');
    expect(await (await run(listLoader, '/cuenta/bloqueadas', [buyer])).json()).toEqual({ tiendas: [] });
  });
});

describe('what the person reads', () => {
  const draw = (Component: () => React.ReactNode, loaderData: unknown) => {
    const router = createMemoryRouter([{ id: 'page', path: '/', Component }], { initialEntries: ['/'], hydrationData: { loaderData: { page: loaderData } } });
    return renderToStaticMarkup(<RouterProvider router={router} />);
  };
  const seen = { tienda: { nombre: 'Demo', slug: 'demo' }, bloqueada: false, pedidosEnCurso: 0, target: { tienda: 'demo', desde: 'tienda' }, wapsell: true };

  it('says what happens before, and warns about an order on its way', () => {
    const plain = draw(BlockPage, seen);
    expect(plain).toContain('¿Bloquear a Demo?');
    expect(plain).toContain('La tienda no se entera.');
    expect(plain).not.toContain('en curso');
    expect(draw(BlockPage, { ...seen, pedidosEnCurso: 1 })).toContain('Tenés un pedido en curso.');
    expect(draw(BlockPage, { ...seen, pedidosEnCurso: 2 })).toContain('Tenés 2 pedidos en curso.');
  });

  it('offers to undo it afterwards', () => {
    const html = draw(BlockPage, { ...seen, bloqueada: true, pedidosEnCurso: 1 });
    expect(html).toContain('Bloqueaste a Demo');
    expect(html).toContain('esos avisos te siguen llegando');
    expect(html).toContain('value="desbloquear"');
    expect(html).toContain('href="/cuenta/bloqueadas"');
    expect(draw(BlockPage, { ...seen, bloqueada: true, wapsell: false })).not.toContain('/cuenta/bloqueadas');
  });

  it('lists each blocked store with its own way back', () => {
    const marca = { paleta: 'azul', logo: null };
    const html = draw(BlockedStores, { tiendas: [{ nombre: 'Demo', slug: 'demo', marca, desde: '2026-12-24T00:00:00.000Z' }] });
    expect(html).toContain('aria-label="Desbloquear a Demo"');
    expect(html).toContain('/bloquear?tienda=demo&amp;desde=cuenta');
    expect(draw(BlockedStores, { tiendas: [] })).toContain('No bloqueaste a ninguna tienda');
    expect(draw(BlockedStores, { tiendas: null })).toContain('No pudimos cargar la lista');
  });

  it('does not let a cart of a blocked store be paid', () => {
    const group = {
      slug: 'demo',
      nombre: 'Demo',
      cargando: false,
      hoy: { marca: { paleta: 'azul', logo: null }, abiertoAhora: null, entrega: { envio: false, retiro: true }, noCobra: 'Bloqueaste a esta tienda.', bloqueada: true, guardado: true },
      lineas: [],
    } as unknown as CartGroup;
    const html = draw(() => <CartStoreCard group={group} payTo="/pagar" leaving={false} onChange={() => {}} onPay={() => {}} />, null);
    expect(html).toContain('Desbloqueala para comprarle');
    expect(html).not.toContain('Ir a pagar');
    expect(html).not.toContain('Escribirle');
  });
});
