import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toResponse } from './helpers/route';

vi.mock('~/hooks/useCartSummary', () => ({ useCartSummary: () => ({ count: 0, byProduct: {} }), useCartOwner: () => undefined }));

import { CartStoreCard } from '../app/components/cart/CartStoreCard';
import { AppShell, type ShellUser } from '../app/components/panel/AppShell';
import { ErrorBoundary } from '../app/routes/_customer';
import Store from '../app/routes/_customer.tienda_.$slug';
import Account from '../app/routes/_customer.tienda_.$slug_.cuenta';
import { loader as productLoader } from '../app/routes/_customer.tienda_.$slug_.producto.$id';
import { storeAuth } from '../app/services/customer-session.server';
import type { CartGroup, CartLineShown } from '../app/utils/cart';
import { publishMessage } from '../app/utils/catalog';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const store = {
  nombre: 'Kiosco Sol',
  slug: 'sol',
  suspendida: true,
  pagosOnline: false,
  contacto: { telefono: '341 555-0101', direccion: 'Mitre 450', horario: 'Lunes a viernes de 9 a 18', descripcion: '' },
};

function html(Component: React.ComponentType, path: string, loaded: unknown) {
  const router = createMemoryRouter([{ id: 'page', path: path.split('?')[0], loader: () => loaded, Component }], {
    initialEntries: [path],
    hydrationData: { loaderData: { page: loaded } },
  });
  return renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('<!-- -->', '');
}

// OR-B4-065 — what is left of a store Wapsell suspended, for its customers and for its team.
describe('a suspended store', () => {
  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
  });
  afterEach(() => vi.unstubAllGlobals());

  it('says so, and keeps what someone with an order needs', () => {
    const page = html(Store, '/tienda/sol', { store, customer: null });
    expect(page).toContain('Esta tienda está suspendida');
    expect(page).toContain('href="/tienda/sol/chat"');
    expect(page).toContain('href="/compras"');
    for (const fact of ['341 555-0101', 'Mitre 450', 'Lunes a viernes de 9 a 18']) expect(page).toContain(fact);
    expect(page).not.toMatch(/El catálogo|Mi pedido|Opiniones|Reportar/);
  });

  it('shows no product: its page leads to the store', async () => {
    const asked = (answer: object) =>
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).endsWith('/sol/tienda') ? reply(answer) : reply({}, 404))));
    type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
    const open = () =>
      (productLoader as unknown as Handler)({ request: new Request('http://app.test/tienda/sol/producto/p1'), params: { slug: 'sol', id: 'p1' }, context: {} });
    asked(store);
    const thrown = await Promise.resolve(open()).then(toResponse, (error: Response) => error);
    expect(thrown.headers.get('Location')).toBe('/tienda/sol');
    asked({ ...store, suspendida: false });
    await expect(open()).rejects.toMatchObject({ status: 404 });
  });

  it('lets in who has an account there, and takes no new customers', async () => {
    const loaded = { store, google: false, buyerName: 'Ana Pérez', customer: null, orders: [], purchases: [], ordersError: null };
    const closed = html(Account, '/tienda/sol/cuenta?error=comprador', loaded);
    expect(closed).toContain('Esta tienda está suspendida.');
    expect(closed).toContain('Ya tengo cuenta');
    expect(closed).not.toMatch(/Soy nuevo|Continuar como|Probá de nuevo/);
    const open = html(Account, '/tienda/sol/cuenta?error=comprador', { ...loaded, store: { ...store, suspendida: false } });
    for (const text of ['Ingresá para comprar.', 'Soy nuevo', 'Continuar como Ana', 'Probá de nuevo']) expect(open).toContain(text);
    // Without that page (Google, an old tab), the API's words.
    const message = 'Esta tienda está suspendida: por ahora no suma clientes nuevos.';
    vi.stubGlobal('fetch', vi.fn(async () => reply({ message }, 409)));
    expect(await storeAuth('sol', 'registro', {})).toEqual({ ok: false, message });
  });

  it('says it in the cart when nothing there can be bought', () => {
    const line = (estado: CartLineShown['estado']) => ({ productoId: estado, nombre: 'Yerba', cantidad: 1, precio: '10', estado }) as CartLineShown;
    const card = (lineas: CartLineShown[]) => {
      const group = { slug: 'sol', nombre: 'Kiosco Sol', cargando: false, lineas, hoy: { marca: {}, abiertoAhora: null, entrega: { envio: false, retiro: true }, noCobra: 'Esta tienda está suspendida.', guardado: true } } as unknown as CartGroup;
      return html(() => <CartStoreCard group={group} payTo="/" leaving={false} onChange={() => undefined} onPay={() => undefined} />, '/', null);
    };
    expect(card([line('NO_SE_VENDE')])).toContain('<p>Esta tienda está suspendida.</p>');
    expect(card([line('NO_SE_VENDE'), line('OK')])).toContain('Hay productos que hoy no se pueden comprar.');
  });

  it('tells its whole team on every screen of the panel, with the reason', () => {
    const user: ShellUser = { nombre: 'Leo', empresaNombre: 'Kiosco Sol', rol: 'VENDEDOR', dossier: 'ok' };
    const panel = (extra: Partial<ShellUser>) => html(() => <AppShell user={{ ...user, ...extra }} lang="es">hola</AppShell>, '/panel', null);
    const notice = panel({ suspension: { motivo: 'Vende réplicas <b>truchas</b>' } });
    expect(notice).toContain('Wapsell suspendió tu tienda.');
    expect(notice).toContain('Motivo: Vende réplicas &lt;b&gt;truchas&lt;/b&gt;');
    expect(notice).toContain('mailto:admin@wapsell.com');
    expect(panel({ suspension: null })).not.toContain('suspendió');
  });
});

describe('a suspended product', () => {
  it('is left out when many are published at once, and the message says so', () => {
    expect(publishMessage(0, true, 1)).toBe('1 producto no se publicó porque Wapsell lo suspendió.');
    expect(publishMessage(3, true, 2)).toBe('Listo: 3 productos en la tienda. 2 productos no se publicaron porque Wapsell los suspendió.');
    expect(publishMessage(3, true, 0)).toBe('Listo: 3 productos en la tienda.');
    expect(publishMessage(3, false)).toBe('Listo: 3 productos fuera de la tienda.');
  });
});

describe('something that is not there, in the customer app', () => {
  const failed = (error: unknown) => {
    const router = createMemoryRouter([{ id: 'page', path: '/', element: null, ErrorBoundary }], {
      hydrationData: { loaderData: {}, errors: { page: error } },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />);
  };

  it('says it kindly, with a way out', () => {
    const missing = failed({ status: 404, statusText: '', data: 'x', internal: false });
    expect(missing).toContain('Esto ya no está');
    expect(missing).toContain('href="/explorar"');
    const broken = failed(new Error('secret detail'));
    expect(broken).toContain('No pudimos abrir esta página');
    expect(broken).not.toContain('secret detail');
  });
});
