import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, toResponse } from './helpers/route';

const cart = vi.hoisted(() => ({ count: 0 }));
vi.mock('~/hooks/useCartSummary', () => ({ useCartSummary: () => ({ count: cart.count, byProduct: {} }) }));

import { action as profileAction } from '../app/routes/_customer.cuenta';
import { loader as storeLoader } from '../app/routes/_customer.tienda_.$slug';
import { loader as chatLoader } from '../app/routes/_customer.tienda_.$slug_.chat';
import Account, { action as accountAction, loader as accountLoader } from '../app/routes/_customer.tienda_.$slug_.cuenta';
import { loader as enterStore } from '../app/routes/_customer.tienda_.$slug_.cuenta_.comprador';
import { loader as productLoader } from '../app/routes/_customer.tienda_.$slug_.producto.$id';
import { action as deleteAction } from '../app/routes/cuenta_.eliminar';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { signInCookie } from '../app/services/customer-session.server';

const blank = new Request('http://app.test/');
const cookieOf = (header: string) => header.split(';')[0];
const buyer = async () => cookieOf(await buyerSignInCookie(blank, { accessToken: 'buyer-jwt', comprador: { nombre: 'Ana Pérez', email: 'ana@test' } }));
const storeLogin = { accessToken: 'store-jwt', cliente: { nombre: 'Ana Pérez', email: 'ana@test' } };
const inStore = async (slug: string) => cookieOf(await signInCookie(blank, slug, storeLogin));
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
const call = async (handler: unknown, path: string, cookies: string[] = [], init: RequestInit = {}) => {
  const request = new Request(`http://app.test${path}`, { ...init, headers: { Cookie: cookies.join('; ') } });
  try {
    return toResponse(await (handler as Handler)({ request, params: { slug: 'demo', id: 'p1' }, context: {} }));
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    throw thrown;
  }
};

// OR-B4-063 — the browser holds one store's session at a time; the Wapsell account opens the rest.
describe('coming into a store with a Wapsell account', () => {
  let known: boolean;
  let answers: Record<string, () => Response>;
  let asked: string[];

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    cart.count = 0;
    known = true;
    asked = [];
    const listing = { productos: [], total: 0, pagina: 1, paginas: 1, porPagina: 24, facetas: { categorias: [], marcas: [], precio: null } };
    answers = {
      '/demo/tienda': () => reply({ nombre: 'Demo', slug: 'demo' }),
      '/demo/tienda/catalogo': () => reply(listing),
      '/demo/tienda/productos/p1': () => reply({ productoId: 'p1', nombre: 'Yerba', fotos: [] }),
      '/demo/tienda/mis-pedidos': () => reply([]),
      '/demo/tienda/mis-compras': () => reply([]),
      '/cart': () => reply({ id: 'c', CartItem: [{ productoId: 'p1', cantidad: 2, precio: '10', Producto: { nombre: 'Yerba' } }] }),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const { pathname } = new URL(String(input));
        asked.push(`${init?.method ?? 'GET'} ${pathname}${init?.body && pathname.startsWith('/auth') ? ` ${String(init.body)}` : ''}`);
        if (pathname === '/auth/comprador/negocio/demo') {
          const first = !String(init?.body ?? '').includes('existente');
          return first || known ? reply(storeLogin) : reply({ message: 'x' }, 404);
        }
        return answers[pathname]?.() ?? reply({}, 404);
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a customer of the store comes in by themselves, with their cart', async () => {
    // Even with another store open.
    const response = await call(storeLoader, '/tienda/demo', [await buyer(), await inStore('otra')]);
    expect(asked).toContain('POST /auth/comprador/negocio/demo {"existente":true}');
    expect(response.headers.get('Set-Cookie')).toContain('__wapsell_customer=');
    expect(await response.json()).toMatchObject({ customer: { nombre: 'Ana Pérez' }, buyer: false, savedCart: [{ productoId: 'p1', cantidad: 2 }] });

    const product = await call(productLoader, '/tienda/demo/producto/p1', [await buyer()]);
    expect(product.headers.get('Set-Cookie')).toContain('__wapsell_customer=');
    expect(await product.json()).toMatchObject({ customer: { nombre: 'Ana Pérez' } });
  });

  it('a store does not hear of who only looks at it', async () => {
    known = false;
    const response = await call(storeLoader, '/tienda/demo', [await buyer()]);
    expect(response.headers.get('Set-Cookie')).toBeNull();
    expect(await response.json()).toMatchObject({ customer: null, buyer: true, savedCart: [] });
    expect(asked.filter((a) => a.startsWith('POST /auth'))).toEqual(['POST /auth/comprador/negocio/demo {"existente":true}']);
  });

  it('asks nothing more with that store open, or for a visitor', async () => {
    await call(storeLoader, '/tienda/demo', [await buyer(), await inStore('demo')]);
    expect(await (await call(storeLoader, '/tienda/demo')).json()).toMatchObject({ customer: null, buyer: false });
    expect(asked.filter((a) => a.includes('/auth/'))).toEqual([]);
  });

  it('the account page goes on to where they were going, or opens', async () => {
    const back = await call(accountLoader, '/tienda/demo/cuenta?volver=chat', [await buyer()]);
    expect(back.headers.get('Location')).toBe('/tienda/demo/chat');
    expect(back.headers.get('Set-Cookie')).toContain('__wapsell_customer=');
    // Back from paying with another store open: the answer of Mercado Pago stays in the address.
    const paid = await call(accountLoader, '/tienda/demo/cuenta?pago=aprobado', [await buyer(), await inStore('otra')]);
    expect(paid.headers.get('Location')).toBeNull();
    expect(paid.headers.get('Set-Cookie')).toContain('__wapsell_customer=');
    expect(await paid.json()).toMatchObject({ customer: { email: 'ana@test' } });
  });

  it('never goes in circles when the store refuses that session', async () => {
    answers['/demo/tienda/chat'] = () => reply({ message: 'x' }, 401);
    const refused = await call(chatLoader, '/tienda/demo/chat', [await buyer(), await inStore('demo')]);
    expect(refused.headers.get('Location')).toBe('/tienda/demo/cuenta?volver=chat&error=sesion');
    expect(refused.headers.get('Set-Cookie')).toContain('__wapsell_customer=;');
    const asks = await call(accountLoader, '/tienda/demo/cuenta?volver=chat&error=sesion', [await buyer()]);
    expect(asks.headers.get('Location')).toBeNull();
    expect(await asks.json()).toMatchObject({ customer: null, buyerName: 'Ana Pérez' });
    expect(asked.filter((a) => a.includes('/negocio/'))).toEqual([]);
  });

  it('«Continuar» opens the account the first time; without one, signs in and comes back to the same', async () => {
    known = false;
    const first = await call(enterStore, '/tienda/demo/cuenta/comprador?volver=carrito', [await buyer()]);
    expect(first.headers.get('Location')).toBe('/tienda/demo?carrito=1');
    expect(asked).toEqual(['POST /auth/comprador/negocio/demo']);
    const visitor = await call(enterStore, '/tienda/demo/cuenta/comprador?volver=carrito');
    expect(visitor.headers.get('Location')).toBe('/es/auth/login?redirectTo=%2Ftienda%2Fdemo%2Fcuenta%2Fcomprador%3Fvolver%3Dcarrito');
  });

  it('signing out closes both sessions, from the profile, the store or deleting the account', async () => {
    const cookies = [await buyer(), await inStore('demo')];
    const post = (body: Array<[string, string]>) => ({ method: 'POST', body: formBody(body) });
    answers['/auth/comprador/eliminar-cuenta'] = () => reply({ eliminada: true });
    const outs = [
      await call(profileAction, '/cuenta', cookies, post([])),
      await call(accountAction, '/tienda/demo/cuenta', cookies, post([['intent', 'logout']])),
      await call(deleteAction, '/cuenta/eliminar', cookies, post([['confirmacion', 'eliminar']])),
    ];
    expect(outs.map((out) => out.headers.get('Location'))).toEqual(['/inicio', '/tienda/demo', '/cuenta/eliminada']);
    for (const out of outs) {
      expect(out.headers.get('Set-Cookie')).toContain('__wapsell_buyer=;');
      expect(out.headers.get('Set-Cookie')).toContain('__wapsell_customer=;');
    }
  });

  const page = (path: string, loaded: object) => {
    const router = createMemoryRouter([{ id: 'page', path: '/tienda/demo/cuenta', loader: () => loaded, Component: Account }], {
      initialEntries: [path],
      hydrationData: { loaderData: { page: loaded } },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />).replace(/<!-- -->/g, '');
  };
  const loaded = { store: { nombre: 'Demo', slug: 'demo' }, google: true, buyerName: null, customer: null, orders: [], purchases: [], ordersError: null };

  it('keeps where they were going through every way of signing in', () => {
    const order = 'pedido%3A0b5c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
    const known = page(`/tienda/demo/cuenta?volver=${order}`, { ...loaded, buyerName: 'Ana Pérez' });
    expect(known).toContain(`href="/tienda/demo/cuenta/comprador?volver=${order}"`);
    expect(known).toContain(`href="/tienda/demo/cuenta/google?volver=${order}"`);
    const other = page('/tienda/demo/cuenta?volver=https%3A%2F%2Fevil.test&error=sesion', { ...loaded, buyerName: 'Ana Pérez' });
    expect(other).toContain('href="/tienda/demo/cuenta/comprador"');
    expect(other).toContain('Tu sesión en esta tienda terminó.');
  });

  it('after paying one store, reminds of what is left in the cart', () => {
    const signedIn = { ...loaded, customer: { nombre: 'Ana', email: 'ana@test' } };
    expect(page('/tienda/demo/cuenta?pago=aprobado', signedIn)).not.toContain('href="/carrito"');
    cart.count = 2;
    expect(page('/tienda/demo/cuenta?pago=aprobado', signedIn)).toContain('Te quedan productos en tu carrito. <a href="/carrito"');
    expect(page('/tienda/demo/cuenta', signedIn)).not.toContain('Te quedan productos');
  });
});
