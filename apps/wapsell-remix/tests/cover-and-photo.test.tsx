import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { AppShell, type ShellUser } from '../app/components/panel/AppShell';
import { HomeTop } from '../app/components/explorer/HomeParts';
import Dashboard, { loader as homeLoader } from '../app/routes/_business.panel._index';
import BrandPage, { action } from '../app/routes/_business.panel.marca';

const html = (Component: React.ComponentType, path = '/panel', loaded: unknown = null) => {
  const router = createMemoryRouter([{ id: 'page', path, loader: () => loaded, Component }], {
    initialEntries: [path],
    hydrationData: { loaderData: { page: loaded } },
  });
  return renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('<!-- -->', '');
};
const brand = (extra: object = {}) => ({
  paleta: { id: 'azul', nombre: 'Azul', primario: '#1d4ed8', sobrePrimario: '#ffffff', suave: '#dbeafe' },
  logo: null,
  portada: null,
  documentos: { logoEnComprobantes: true, contactoEnComprobantes: true, pie: '' },
  opciones: { paletas: [], formas: ['CIRCULO'], iniciales: 'KS' },
  puedeEditar: true,
  ...extra,
});

// Owner, 2026-12-29 — the photo from Google in the top bar.
describe('the photo in the top bar', () => {
  const user: ShellUser = { nombre: 'Ana Pérez', empresaNombre: 'Kiosco Sol', rol: 'OWNER' };

  it('shows it in the panel, or the initials without one', () => {
    expect(html(() => <AppShell user={{ ...user, foto: 'abc123' }} lang="es">hola</AppShell>)).toContain('src="/panel/perfil/foto?v=abc123"');
    const without = html(() => <AppShell user={{ ...user, foto: null }} lang="es">hola</AppShell>);
    expect(without).toContain('>AP</summary>');
    expect(without).not.toContain('/panel/perfil/foto');
  });

  it('shows it to the buyer too', () => {
    expect(html(() => <HomeTop nombre="Ana Pérez" foto="abc123" zona={null} />)).toContain('src="/cuenta/foto?v=abc123"');
    expect(html(() => <HomeTop nombre="Ana Pérez" foto={null} zona={null} />)).toContain('>AP</a>');
  });
});

// Owner, 2026-12-29 — the cover on top of the business's Inicio, managed in Tu marca.
describe('the cover', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('VENDEDOR');
  });
  afterEach(() => vi.unstubAllGlobals());

  const home = async (answer: () => Response) => {
    api.mockImplementation(async (url) => (url.endsWith('/negocio/marca') ? answer() : new Response('{}', { status: 500 })));
    const request = new Request('http://app.test/panel', { headers: { Cookie: await sessionCookie() } });
    const loaded = await toResponse(await runRoute(homeLoader as Parameters<typeof runRoute>[0], { request, params: {}, context: {} })).json();
    return html(Dashboard, '/panel', loaded);
  };
  const send = async (form: FormData) => {
    const request = new Request('http://app.test/panel/marca', { method: 'POST', body: form, headers: { Cookie: await sessionCookie() } });
    return toResponse(await runRoute(action as Parameters<typeof runRoute>[0], { request, params: {}, context: {} }));
  };

  it('opens Inicio for the whole team', async () => {
    expect(await home(() => ok(brand({ portada: { version: 'v1' }, puedeEditar: false })))).toContain('src="/panel/marca/portada?v=v1"');
  });

  it('is offered only to who can add it, and a failure hides it', async () => {
    expect(await home(() => ok(brand()))).toContain('Agregá la portada de tu negocio');
    expect(await home(() => ok(brand({ puedeEditar: false })))).not.toContain('ws-cover');
    expect(await home(() => new Response('{}', { status: 500 }))).not.toContain('ws-cover');
  });

  it('is uploaded and removed from Tu marca', async () => {
    api.mockImplementation(async () => ok(brand()));
    const form = new FormData();
    form.set('intent', 'cover');
    form.set('archivo', new File([new Uint8Array([0xff, 0xd8, 0xff])], 'local.jpg', { type: 'image/jpeg' }));
    expect(await (await send(form)).json()).toMatchObject({ ok: true, intent: 'cover' });
    const remove = new FormData();
    remove.set('intent', 'remove-cover');
    expect(await (await send(remove)).json()).toMatchObject({ ok: true, intent: 'remove-cover' });
    expect(api.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['POST', 'http://api.test/negocio/marca/portada'],
      ['DELETE', 'http://api.test/negocio/marca/portada'],
    ]);
    const empty = new FormData();
    empty.set('intent', 'cover');
    empty.set('archivo', new File([], ''));
    expect((await send(empty)).status).toBe(400);
  });

  it('shows the current one in Tu marca, with the way to take it off', () => {
    const page = html(BrandPage, '/panel/marca', brand({ portada: { version: 'v1' } }));
    expect(page).toContain('Cambiar la portada');
    expect(page).toContain('Sacar la portada');
    expect(html(BrandPage, '/panel/marca', brand())).not.toContain('Sacar la portada');
  });
});

// SSD-ATR-001 §28.D — a creator's code with many sales taken back, on Inicio.
describe('the creator code to review', () => {
  afterEach(() => vi.unstubAllGlobals());
  const inicio = async (rol: string) => {
    const api = stubApi(rol);
    api.mockImplementation(async (url) =>
      url.endsWith('/red/atribucion/alertas') ? ok([{ id: 'c-1', codigo: 'JUANA10', ventas: 10, revertidas: 3, porcentaje: 30 }]) : new Response('{}', { status: 500 }),
    );
    const request = new Request('http://app.test/panel', { headers: { Cookie: await sessionCookie() } });
    const loaded = await toResponse(await runRoute(homeLoader as Parameters<typeof runRoute>[0], { request, params: {}, context: {} })).json();
    return { page: html(Dashboard, '/panel', loaded), asked: api.mock.calls.some(([url]) => url.endsWith('/red/atribucion/alertas')) };
  };

  it('is shown to Owner and Admin with the way to it, and not asked for a seller', async () => {
    for (const rol of ['OWNER', 'ADMIN']) {
      const { page } = await inicio(rol);
      expect(page).toContain('Revisá el código JUANA10.');
      expect(page).toContain('href="/panel/atribucion?c=c-1"');
    }
    const seller = await inicio('VENDEDOR');
    expect(seller.asked).toBe(false);
    expect(seller.page).not.toContain('Revisá el código');
  });
});
