import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { ProductAttributes, ProductDescription } from '../app/components/store/Publication';
import PublicationsPage, { action, loader } from '../app/routes/_business.panel.marca_.publicaciones';
import ProductPage from '../app/routes/_customer.tienda_.$slug_.producto.$id';
import { customPalette, luminance, rgbOf, type Palette } from '../app/utils/marca';
import { LIGHTEST_FLOOR, PLAIN_STYLE, PRESETS, backdropColor, pictureProps, presetOf, type ProductStyle } from '../app/utils/publicacion';

const azul: Palette = { id: 'azul', nombre: 'Azul', primario: '#1d4ed8', sobrePrimario: '#ffffff', suave: '#dbeafe' };
const styled = (change: Partial<ProductStyle> = {}): ProductStyle => ({ ...PLAIN_STYLE, foto: 'FUNDIDA', ...change });
const html = (Component: React.ComponentType, path: string, loaded: unknown) => {
  const router = createMemoryRouter([{ id: 'page', path, loader: () => loaded, Component }], {
    initialEntries: [path],
    hydrationData: { loaderData: { page: loaded } },
  });
  return renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('<!-- -->', '');
};

// OR-B4-072 — the style of the publications, always within what looks good.
describe('the picture of a product', () => {
  it('has a light background with any color and any intensity', () => {
    for (const color of ['#000000', '#262626', '#1d4ed8', '#6d28d9', '#c2410c', '#ffd700', '#00ff00', '#ffffff']) {
      expect(backdropColor(color, 0)).toBe('#ffffff');
      for (const intensity of [5, 45, 100, 900]) expect(luminance(rgbOf(backdropColor(color, intensity)))).toBeGreaterThanOrEqual(LIGHTEST_FLOOR - 0.01);
    }
    expect(backdropColor('#1d4ed8', 100)).not.toBe(backdropColor('#1d4ed8', 50));
  });

  it('stays as it was without a style, or when the photo fills its box', () => {
    const before = { className: 'product-visual' };
    expect(pictureProps(undefined, azul)).toEqual(before);
    expect(pictureProps(PLAIN_STYLE, azul)).toEqual(before);
    expect(pictureProps({ ...PLAIN_STYLE, sombra: 'MARCADA', efecto3d: 'GIRADO' }, azul)).toEqual(before);
  });

  it('uses the color of the store or its own, and a 3D effect always has a shadow', () => {
    const store = pictureProps(styled(), azul);
    expect(store.style?.background).toBe(backdropColor('#1d4ed8', 45));
    expect(pictureProps(styled({ color: '#be185d', colores: customPalette('#be185d') }), azul).style?.background).toBe(backdropColor('#be185d', 45));
    expect(store.className).toContain('shadow-ninguna');
    expect(pictureProps(styled({ efecto3d: 'FLOTANTE' }), azul).className).toContain('shadow-suave depth-flotante');
  });

  it('the recommendations are told apart, and a touch-up stops being one', () => {
    for (const p of PRESETS) expect(presetOf({ ...PLAIN_STYLE, ...p.look, color: '#be185d', atributos: 'TABLA' })).toBe(p.id);
    expect(presetOf({ ...PLAIN_STYLE, ...PRESETS[3].look, intensidad: 5 })).toBeNull();
  });
});

describe('the attributes and the description', () => {
  const list = [{ nombre: 'Contenido', valor: '750 cc' }];
  it('show the way the store chose, and nothing when it did not', () => {
    const attributes = (layout?: ProductStyle['atributos']) => renderToStaticMarkup(<ProductAttributes attributes={list} layout={layout} />);
    expect(attributes()).toBe('');
    expect(attributes('NO')).toBe('');
    expect(attributes('TABLA')).toContain('<dl class="is-tabla"><div><dt>Contenido</dt><dd>750 cc</dd></div></dl>');
    expect(renderToStaticMarkup(<ProductAttributes attributes={[]} layout="LISTA" />)).toBe('');
    expect(renderToStaticMarkup(<ProductDescription text="Rico" layout={undefined} />)).toContain('is-simple');
    expect(renderToStaticMarkup(<ProductDescription text={null} layout="GRANDE" />)).toBe('');
  });

  it('reach the page of the product', () => {
    const product = { productoId: 'p1', nombre: 'Malbec', precio: '10', descripcion: 'Rico', atributos: list, fotos: [], categoria: { id: 'c', nombre: 'Vinos' }, subcategoria: null, disponible: true };
    const publicacion = styled({ atributos: 'ETIQUETAS', descripcion: 'TARJETA', luz: 'ARRIBA' });
    const page = (marca: object) => html(ProductPage, '/tienda/sol/producto/p1', { store: { nombre: 'Sol', slug: 'sol', marca: { paleta: azul, logo: null, ...marca } }, product, customer: null });
    expect(page({ publicacion })).toMatch(/is-styled photo-fundida light-arriba[^"]* product-page__visual/);
    expect(page({ publicacion })).toMatch(/is-etiquetas[\s\S]*750 cc[\s\S]*is-tarjeta/);
    expect(page({})).toContain('class="product-visual product-page__visual"');
  });
});

describe('the page where the Owner chooses', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());
  const brand = { paleta: azul, logo: null, portada: null, publicacion: PLAIN_STYLE, opciones: { paletas: [azul], formas: [], iniciales: 'KS' }, puedeEditar: true };
  const path = '/panel/marca/publicaciones';
  const request = async (init: RequestInit = {}) => new Request(`http://app.test${path}`, { ...init, headers: { Cookie: await sessionCookie() } });
  const run = async (handler: unknown, req: Request) => toResponse(await runRoute(handler as Parameters<typeof runRoute>[0], { request: req, params: {}, context: {} }));

  it('previews with the photos the store shows, or examples', async () => {
    const photo = { productoId: 'p1', nombre: 'Malbec', precio: '10', foto: 'f1' };
    let productos: object[] = [photo, { ...photo, nombre: 'Sin foto', foto: null }];
    api.mockImplementation(async (url) => {
      if (url.endsWith('/negocio/marca')) return ok(brand);
      if (url.endsWith('/negocio')) return ok({ slug: 'sol' });
      return ok({ productos });
    });
    const page = html(PublicationsPage, path, await (await run(loader, await request())).json());
    expect(page).toContain('src="/tienda/sol/foto/p1/f1"');
    expect(page).toContain('Así se ven tus productos');
    expect(page).not.toContain('Sin foto');
    productos = [];
    expect(html(PublicationsPage, path, await (await run(loader, await request())).json())).toContain('(ejemplo)');
  });

  it('a seller sees it without the button', () => {
    expect(html(PublicationsPage, path, { brand, productos: [] })).toContain('Guardar cambios');
    const page = html(PublicationsPage, path, { brand: { ...brand, puedeEditar: false }, productos: [] });
    expect(page).toContain('Solo el Owner');
    expect(page).not.toContain('Guardar cambios');
  });

  it('saves the whole style, and says what the API refused', async () => {
    api.mockImplementation(async () => ok({}));
    const style = styled({ intensidad: 60, efecto3d: 'GIRADO' });
    const fields = Object.fromEntries(Object.entries({ ...style, recomendado: 'x' }).map(([k, v]) => [k, String(v ?? '')]));
    const save = async () => (await run(action, await request({ method: 'POST', body: new URLSearchParams(fields) }))).json();
    expect(await save()).toMatchObject({ ok: true });
    expect(JSON.parse(String(api.mock.lastCall?.[1]?.body))).toEqual({ publicacion: style });
    api.mockImplementation(async () => new Response(JSON.stringify({ message: 'Elegí un color.' }), { status: 400 }));
    expect(await save()).toEqual({ ok: false, message: 'Elegí un color.' });
  });
});
