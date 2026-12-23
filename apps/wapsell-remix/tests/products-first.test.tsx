import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toResponse } from './helpers/route';
import Inicio, { loader } from '../app/routes/_customer.explorar';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { zoneCookie } from '../app/utils/zone';

const product = (n: number, extra: object = {}) => ({
  productoId: `p${n}`,
  nombre: `Producto ${n}`,
  marca: null,
  precio: '1500.00',
  precioSinDescuento: null,
  descuentoPorcentaje: null,
  foto: 'f1',
  tienda: { nombre: 'Almacén Lucía', slug: 'lucia' },
  abiertoAhora: null,
  ...extra,
});
const store = { nombre: 'Almacén Lucía', slug: 'lucia', rubro: 'Almacén', ciudad: 'Rosario', provincia: null, descripcion: null, abiertoAhora: true, portada: null, ofertas: 1 };
const answer = (productos: object[], extra: object = {}) => ({
  q: '',
  productos,
  total: productos.length,
  pagina: 1,
  paginas: 1,
  negocios: [],
  facetas: { categorias: [{ nombre: 'Bebidas', cantidad: 12 }, { nombre: 'Almacén', cantidad: 3 }], marcas: [], precio: null, rubros: [] },
  sugerencia: null,
  ...extra,
});
const explorer = (ofertas: object[] = []) => ({
  negocios: [store],
  rubros: ['Almacén'],
  carruseles: { ofertas, masVendidos: [], masPedidos: [store], nuevos: [] },
  tendencias: { terminos: ['yerba'], productos: [] },
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// OR-B4-062 — Inicio opens with the products of every store, without choosing one first.
describe('Inicio, products first', () => {
  let answers: Record<string, () => Response>;
  let asked: string[];

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    asked = [];
    answers = { '/explorar': () => reply(explorer()), '/explorar/buscar': () => reply(answer([product(1)])) };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        asked.push(`${url.pathname}${url.search}`);
        return answers[url.pathname]?.() ?? reply({}, 404);
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const visit = async (path: string, cookies = '') =>
    toResponse(await (loader as unknown as (args: object) => unknown)({ request: new Request(`http://app.test${path}`, { headers: { Cookie: cookies } }), params: {}, context: {} }));
  const page = async (path = '/explorar', cookies = '') => {
    const found: unknown = await (await visit(path, cookies)).json();
    const router = createMemoryRouter([{ id: 'inicio', path: '/explorar', loader: () => found, Component: Inicio }], {
      initialEntries: [path],
      hydrationData: { loaderData: { inicio: found } },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />).replace(/<!-- -->/g, '');
  };

  it('shows them to anyone, with their store and what opens each one', async () => {
    answers['/explorar/buscar'] = () => reply(answer([product(1), product(2, { abiertoAhora: false, tienda: { nombre: 'Kiosco 24', slug: 'kiosco' } })]));
    const html = await page();
    expect(asked).toContain('/explorar/buscar?orden=variado&acumular=1&pagina=1');
    expect(html).toContain('href="/tienda/lucia/producto/p1"');
    expect(html).toContain('href="/tienda/kiosco/producto/p2"');
    expect(html).toContain('Kiosco 24 · Cerrado ahora');
    expect(html).toContain('Ingresar');
    // The stores are there too, among the products.
    expect(html).toContain('href="/tienda/lucia"');
    expect(html.indexOf('/producto/p1')).toBeLessThan(html.indexOf('href="/tienda/lucia"'));
  });

  it('filters by category on the same page and keeps the rest to choose', async () => {
    const html = await page('/explorar?categoria=bebidas');
    expect(asked).toContain('/explorar/buscar?orden=variado&acumular=1&pagina=1&categoria=bebidas');
    expect(html).toMatch(/<a(?=[^>]*aria-current="true")[^>]*href="\/explorar\?categoria=Bebidas"/);
    expect(html).toContain('href="/explorar?categoria=Almac%C3%A9n"');
    expect(html).toContain('href="/buscar?categoria=bebidas"');
    expect(html).not.toContain('href="/tienda/lucia"');
  });

  it('puts the customer’s zone first, and always answers fresh', async () => {
    const zone = zoneCookie({ id: 'rosario', nombre: 'Rosario, Santa Fe', centro: { lat: -32.95, lng: -60.66 }, tiendas: 1 }).split(';')[0];
    const html = await page('/explorar', zone);
    expect(asked).toContain('/explorar/buscar?orden=variado&acumular=1&pagina=1&cerca=-32.95%2C-60.66');
    expect(html).toContain('aria-label="Tu zona: Rosario, Santa Fe. Cambiarla"');
    expect((await visit('/explorar', zone)).headers.get('Cache-Control')).toBe('private, no-cache');
  });

  it('«Ver más» goes on from the same link', async () => {
    const some = Array.from({ length: 24 }, (_, i) => product(i));
    answers['/explorar/buscar'] = () => reply(answer(some, { total: 60, paginas: 3 }));
    const html = await page('/explorar?categoria=Bebidas');
    expect(html).toContain('Viste 24 de 60 productos');
    expect(html).toContain('href="/explorar?categoria=Bebidas&amp;pagina=2"');
    expect(await page('/explorar?pagina=10')).toContain('buscá por nombre o elegí una categoría');
  });

  it('does not repeat above the offers the list already shows', async () => {
    const offer = product(9, { descuentoPorcentaje: 20, precioSinDescuento: '1800.00' });
    answers['/explorar'] = () => reply(explorer([offer]));
    expect(await page()).not.toContain('aria-label="Ofertas de hoy"');
    answers['/explorar/buscar'] = () => reply(answer([product(1), product(2)]));
    expect(await page()).toContain('aria-label="Ofertas de hoy"');
  });

  it('for someone signed in: what they buy again, their favorites and their profile', async () => {
    const session = (await buyerSignInCookie(new Request('http://app.test'), { accessToken: 'jwt', comprador: { nombre: 'Ana Pérez', email: 'ana@test' } })).split(';')[0];
    const again = (n: number, disponible = true) => ({ productoId: `r${n}`, nombre: `Repetido ${n}`, tienda: { nombre: 'Almacén Lucía', slug: 'lucia' }, veces: 3, ultimaAt: '', disponible, precio: '900.00', foto: null });
    answers['/auth/comprador/compras'] = () => reply({ recientes: [], frecuentes: [again(1), again(2, false)] });
    answers['/auth/comprador/favoritos/ids'] = () => reply({ ids: ['p1'] });
    const html = await page('/explorar', session);
    expect(html).toContain('href="/tienda/lucia/producto/r1"');
    expect(html).toContain('aria-label="Agregar Repetido 1 al carrito"');
    expect(html).not.toContain('Repetido 2');
    expect(html).toContain('href="/para-vos"');
    expect(html).toContain('aria-label="Quitar Producto 1 de favoritos"');
    expect(html).toContain('aria-label="Mi perfil, Ana Pérez"');
  });

  it('says what happened when there is nothing to show', async () => {
    answers['/explorar/buscar'] = () => reply(answer([]));
    expect(await page('/explorar?categoria=Vinos')).toContain('Ahora no hay productos en «Vinos».');
    expect(await page('/explorar?oferta=1')).toContain('Hoy no hay ofertas.');
    const empty = await page();
    expect(empty).toContain('Pronto vas a encontrar acá los productos');
    expect(empty).not.toContain('Filtrar');
    answers['/explorar/buscar'] = () => reply({}, 500);
    const html = await page('/explorar?categoria=Vinos');
    expect(html).toContain('No pudimos cargar los productos.');
    expect(html).toContain('href="/explorar?categoria=Vinos"');
  });

  it('sends the old links by rubro to the stores', async () => {
    expect((await visit('/explorar?rubro=Almac%C3%A9n')).headers.get('Location')).toBe('/tiendas?rubro=Almac%C3%A9n');
  });
});
