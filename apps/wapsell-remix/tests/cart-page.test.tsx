import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toResponse } from './helpers/route';

const cart = vi.hoisted(() => ({ summary: { count: 0, byProduct: {} as Record<string, number> } }));
vi.mock('~/hooks/useCartSummary', () => ({ useCartSummary: () => cart.summary, useCartOwner: () => undefined }));

import CartPage, { loader } from '../app/routes/_customer.carrito';
import { action as dataAction, loader as dataLoader } from '../app/routes/_customer.carrito_.datos';
import CustomerLayout, { loader as layoutLoader } from '../app/routes/_customer';
import Purchases from '../app/routes/_customer.compras';
import { ProductCard } from '../app/components/explorer/ExplorerCards';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { signInCookie } from '../app/services/customer-session.server';
import type { CartLineToday, CartStoreToday } from '../app/utils/cart';

const UUID = '0b5c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
const blank = new Request('http://app.test/');
const cookieOf = (header: string) => header.split(';')[0];
const buyer = async (email = 'ana@test') => cookieOf(await buyerSignInCookie(blank, { accessToken: 'buyer-jwt', comprador: { nombre: 'Ana Pérez', email } }));
const storeOnly = async () => cookieOf(await signInCookie(blank, 'kiosco', { accessToken: 'store-jwt', cliente: { nombre: 'Ana', email: 'ana@test' } }));
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const line = (extra: Partial<CartLineToday> = {}): CartLineToday => ({
  productoId: UUID, presentacionId: null, cantidad: 2, nombre: 'Agua', presentacion: null, unidadBase: 'UNIDAD', factor: 1, foto: 'f1',
  precio: '1500.00', precioSinDescuento: null, stock: 40, estado: 'OK', ...extra,
});
const store = (extra: Partial<CartStoreToday> = {}): CartStoreToday => ({
  nombre: 'Kiosco 24', slug: 'kiosco', marca: {} as CartStoreToday['marca'], abiertoAhora: true, entrega: { envio: true, retiro: true }, noCobra: null,
  guardado: true, lineas: [line()], ...extra,
});

type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
const call = async (handler: unknown, path: string, cookie = '', init: RequestInit = {}) =>
  toResponse(await (handler as Handler)({ request: new Request(`http://app.test${path}`, { ...init, headers: { Cookie: cookie } }), params: {}, context: {} }));

function html(Component: React.ComponentType, path: string, loaded: unknown) {
  const router = createMemoryRouter([{ id: 'page', path, loader: () => loaded, Component }], {
    initialEntries: [path],
    hydrationData: { loaderData: { page: loaded } },
  });
  return renderToStaticMarkup(<RouterProvider router={router} />).replace(/<!-- -->/g, '');
}

// OR-B4-063 — one cart with everything the customer picked, each store with its own way to pay.
describe('«Tu carrito»', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;
  const asked = () => api.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url.replace('http://api.test', '')}`);

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    cart.summary = { count: 0, byProduct: {} };
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens to anyone; a visitor’s is in their browser', async () => {
    const response = await call(loader, '/carrito');
    expect(await response.json()).toEqual({ signedIn: false, saved: [], elsewhere: null });
    expect(api).not.toHaveBeenCalled();
    const page = html(CartPage, '/carrito', { signedIn: false, saved: [], elsewhere: null });
    // The server cannot see that browser: it does not say the cart is empty.
    expect(page).toContain('Abriendo tu carrito…');
    expect(page).not.toContain('está vacío');
  });

  it('brings what the account has in every store', async () => {
    api.mockResolvedValue(reply({ tiendas: [store()] }));
    const response = await call(loader, '/carrito', await buyer());
    expect(asked()).toEqual(['GET /auth/comprador/carrito']);
    expect(api.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer buyer-jwt' });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({ signedIn: true, saved: [{ slug: 'kiosco' }] });
  });

  it('goes on as a visitor when the session ended, and says so when the server did not answer', async () => {
    api.mockResolvedValueOnce(reply({ message: 'x' }, 401));
    const ended = await call(loader, '/carrito', await buyer());
    expect(ended.headers.get('Set-Cookie')).toContain('__wapsell_buyer=;');
    expect(await ended.json()).toEqual({ signedIn: false, saved: [], elsewhere: null });

    api.mockResolvedValueOnce(reply({ message: 'x' }, 500));
    const down = await call(loader, '/carrito', await buyer());
    expect(down.headers.get('Set-Cookie')).toBeNull();
    const loaded = await down.json();
    expect(loaded).toEqual({ signedIn: true, saved: null, elsewhere: null });
    const page = html(CartPage, '/carrito', loaded);
    expect(page).toContain('No pudimos abrir tu carrito');
    expect(page).toContain('Probar de nuevo');
  });

  it('tells someone with an account of one store only what they left there', async () => {
    api.mockImplementation(async (url) =>
      url.endsWith('/kiosco/tienda') ? reply({ nombre: 'Kiosco 24', slug: 'kiosco' }) : reply({ id: 'c', CartItem: [{ productoId: 'a', cantidad: 2 }] }),
    );
    const loaded = await (await call(loader, '/carrito', await storeOnly())).json();
    expect(loaded).toEqual({ signedIn: false, saved: [], elsewhere: { slug: 'kiosco', nombre: 'Kiosco 24', productos: 1 } });
    const page = html(CartPage, '/carrito', loaded);
    expect(page).toContain('En tu cuenta de Kiosco 24 tenés 1 producto guardado.');
    expect(page).toContain('href="/tienda/kiosco?carrito=1"');
  });

  it('groups by store, each one with its total and its own way to pay', () => {
    const bakery = store({ nombre: 'Panadería Sol', slug: 'sol', abiertoAhora: false, entrega: { envio: false, retiro: true }, lineas: [line({ nombre: 'Queso', cantidad: 0.5, unidadBase: 'KILOGRAMO', precio: '9000.00' })] });
    const page = html(CartPage, '/carrito', { signedIn: true, saved: [store(), bakery], elsewhere: null });
    expect(page).toContain('Tenés productos de 2 negocios. Cada uno cobra y entrega lo suyo.');
    expect(page).toContain('Abierto · Envío o retiro en el local');
    expect(page).toContain('Cerrado ahora · Retiro en el local');
    expect(page).toContain('href="/tienda/kiosco/cuenta/comprador?volver=carrito"');
    expect(page).toContain('aria-label="Ir a pagar en Panadería Sol"');
    expect(page).toMatch(/0,5\s*kg/);
    expect(page).toContain('el kg');
    // 2 × 1.500, half a kilo of 9.000 and both together.
    expect(page.match(/3\.000/g)).toHaveLength(2);
    expect(page.match(/4\.500/g)).toHaveLength(2);
    expect(page).toMatch(/En total <strong>[^<]*7\.500/);
    expect(page).toContain('Al ir a pagar, el negocio recibe tu nombre y tu email.');
  });

  it('a visitor signs in first and comes back to pay that store', () => {
    const page = html(CartPage, '/carrito', { signedIn: false, saved: [store()], elsewhere: null });
    expect(page).toContain('href="/es/auth/login?redirectTo=%2Ftienda%2Fkiosco%2Fcuenta%2Fcomprador%3Fvolver%3Dcarrito"');
    expect(page).toContain('Para pagar ingresás o creás tu cuenta');
    // With one store there is nothing to add up.
    expect(page).not.toContain('En total');
  });

  it('never offers to pay what cannot be bought today', () => {
    const soldOut = html(CartPage, '/carrito', { signedIn: true, saved: [store({ lineas: [line(), line({ productoId: 'x', nombre: 'Pan', estado: 'SIN_STOCK', stock: 0 })] })], elsewhere: null });
    expect(soldOut).toContain('Sin stock');
    expect(soldOut).toContain('Quitar lo que no hay');
    expect(soldOut).not.toContain('Ir a pagar en');

    // Its page and its photo no longer open.
    const gone = html(CartPage, '/carrito', { signedIn: true, saved: [store({ lineas: [line({ nombre: 'Pan', estado: 'NO_SE_VENDE' })] })], elsewhere: null });
    expect(gone).toContain('<b>Pan</b>');
    expect(gone).toContain('Ya no está a la venta');
    expect(gone).not.toContain('/producto/');
    expect(gone).not.toContain('<img');

    const noOnline = html(CartPage, '/carrito', { signedIn: true, saved: [store({ noCobra: 'Todavía no cobra online.' })], elsewhere: null });
    expect(noOnline).toContain('Todavía no cobra online.');
    expect(noOnline).toContain('href="/tienda/kiosco/chat"');
    expect(noOnline).not.toContain('Ir a pagar en');
  });
});

describe('/carrito/datos, the cart without a page', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;
  const sent = () => api.mock.calls.map(([url, init]) => [init?.method ?? 'GET', url.replace('http://api.test', ''), init?.body ? JSON.parse(String(init.body)) : null]);
  const tiendas = [{ slug: 'kiosco', items: [{ productoId: UUID, cantidad: 2 }] }];
  const post = (cookie: string, body: unknown = { tiendas }) => call(dataAction, '/carrito/datos', cookie, { method: 'POST', body: JSON.stringify(body) });

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('says today’s prices to a visitor and saves nothing', async () => {
    api.mockResolvedValue(reply({ tiendas: [store({ guardado: false })] }));
    const response = await post('');
    expect(sent()).toEqual([['POST', '/explorar/carrito', { tiendas }]]);
    expect(await response.json()).toMatchObject({ tiendas: [{ guardado: false }] });
  });

  it('saves the buyer’s, and does not lose it when the session ended', async () => {
    api.mockResolvedValueOnce(reply({ tiendas: [store()] }));
    expect((await post(await buyer())).status).toBe(200);
    expect(sent()).toEqual([['PUT', '/auth/comprador/carrito', { tiendas }]]);

    api.mockReset();
    api.mockResolvedValueOnce(reply({ message: 'x' }, 401)).mockResolvedValueOnce(reply({ tiendas: [store({ guardado: false })] }));
    expect(await (await post(await buyer())).json()).toMatchObject({ tiendas: [{ guardado: false }] });
    expect(sent().map(([method, path]) => `${method} ${path}`)).toEqual(['PUT /auth/comprador/carrito', 'POST /explorar/carrito']);
  });

  it('refuses what is not a cart, and says when it could not be saved', async () => {
    expect((await post('', { tiendas: [] })).status).toBe(400);
    expect((await call(dataAction, '/carrito/datos', '', { method: 'POST', body: 'no json' })).status).toBe(400);
    expect(api).not.toHaveBeenCalled();
    api.mockResolvedValue(reply({ message: 'x' }, 500));
    expect((await post(await buyer())).status).toBe(500);
  });

  it('counts for a browser that never saw the account: every store, or the only one', async () => {
    expect(await (await call(dataLoader, '/carrito/datos')).json()).toEqual({ tiendas: [] });
    api.mockResolvedValueOnce(reply({ tiendas: [store()] }));
    expect(await (await call(dataLoader, '/carrito/datos', await buyer())).json()).toMatchObject({ tiendas: [{ slug: 'kiosco' }] });
    api.mockResolvedValueOnce(reply({ message: 'x' }, 500));
    expect((await call(dataLoader, '/carrito/datos', await buyer())).status).toBe(500);
    api.mockResolvedValueOnce(reply({ id: 'c', CartItem: [{ productoId: 'a', cantidad: '3', presentacionId: null }] }));
    expect(await (await call(dataLoader, '/carrito/datos', await storeOnly())).json()).toMatchObject({ tiendas: [{ slug: 'kiosco', lineas: [{ productoId: 'a', cantidad: 3 }] }] });
  });

  it('knows whose cart it is without saying who', async () => {
    const owner = async (cookie = '') => ((await (await call(layoutLoader, '/explorar', cookie)).json()) as { quien: string | null }).quien;
    expect(await owner()).toBeNull();
    const ana = await owner(await buyer());
    expect(ana).toMatch(/^[\w-]{16}$/);
    expect(await owner(await buyer('ANA@test'))).toBe(ana);
    expect(await owner(await storeOnly())).toBe(ana);
    expect(await owner(await buyer('beto@test'))).not.toBe(ana);
  });
});

describe('the cart on every screen', () => {
  const product = { productoId: 'p1', nombre: 'Yerba', marca: null, precio: '1500.00', precioSinDescuento: null, descuentoPorcentaje: null, foto: 'f1', tienda: { nombre: 'Kiosco 24', slug: 'kiosco' } };

  it('has a «+» on each product, beside its link', () => {
    cart.summary = { count: 0, byProduct: {} };
    const card = html(() => <ProductCard product={product as unknown as Parameters<typeof ProductCard>[0]['product']} />, '/explorar', null);
    expect(card).toContain('aria-label="Agregar Yerba al carrito"');
    expect(card.indexOf('</a>')).toBeLessThan(card.indexOf('aria-label="Agregar Yerba'));
    cart.summary = { count: 120, byProduct: { p1: 120 } };
    const again = html(() => <ProductCard product={product as unknown as Parameters<typeof ProductCard>[0]['product']} />, '/explorar', null);
    expect(again).toContain('aria-label="Agregar Yerba al carrito, ya tenés 120"');
    expect(again).toContain('99+');
  });

  it('says on the bar how many there are', () => {
    cart.summary = { count: 0, byProduct: {} };
    expect(html(CustomerLayout, '/explorar', { quien: null })).not.toContain('wc-nav__count');
    cart.summary = { count: 1, byProduct: { p1: 1 } };
    expect(html(CustomerLayout, '/explorar', { quien: null }).replace(/<[^>]+>/g, '')).toContain('1 producto en elCarrito');
    cart.summary = { count: 130, byProduct: { p1: 130 } };
    expect(html(CustomerLayout, '/explorar', { quien: null }).replace(/<[^>]+>/g, '')).toContain('99+ productos en elCarrito');
  });

  it('adds what is bought often, at today’s price, only if it can be bought today', () => {
    const often = (nombre: string, disponible: boolean, precio: string | null) => ({ productoId: nombre, nombre, tienda: { nombre: 'Kiosco 24', slug: 'kiosco' }, veces: 4, ultimaAt: '', disponible, precio, foto: null });
    const compras = { recientes: [], frecuentes: [often('Yerba', true, '1500.00'), often('Pan', false, '900.00'), often('Leche', true, null)] };
    const page = html(Purchases, '/compras', { compras, failed: false });
    expect(page).toContain('aria-label="Agregar Yerba al carrito"');
    expect(page).toContain('1.500');
    expect(page).toContain('no disponible hoy');
    expect(page).not.toContain('Agregar Pan');
    expect(page).not.toContain('href="/tienda/kiosco/producto/Pan"');
    // Without today's price it is still seen in its store.
    expect(page).not.toContain('Agregar Leche');
    expect(page).toContain('href="/tienda/kiosco/producto/Leche"');
  });
});
