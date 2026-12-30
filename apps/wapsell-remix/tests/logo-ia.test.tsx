import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { logosLeft, nameLines, paintCover, paintLogo, type LogoDrawing } from '../app/utils/logo-ia';
import BrandPage, { action, loader } from '../app/routes/_business.panel.marca';

const palette = { id: 'azul', nombre: 'Azul', primario: '#1d4ed8', sobrePrimario: '#ffffff', suave: '#dbeafe' };
const brand = {
  paleta: palette,
  logo: null,
  portada: null,
  documentos: { logoEnComprobantes: true, contactoEnComprobantes: true, pie: '' },
  opciones: { paletas: [], formas: ['CIRCULO'], iniciales: 'KS' },
  puedeEditar: true,
};
const drawing: LogoDrawing = { forma: 'CIRCULO', relleno: 'PLENO', fondo: 'PRIMARIO', idea: 'Un pan', trazos: [{ d: 'M0 0 L9 9 Z', color: 'CLARO' }] };
const status = { disponible: true, plan: 'Negocio', cupo: 3, usados: 1 };

// OR-B4-069 — logos drawn with AI in Tu marca.
describe('logos with AI', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async (logo: () => Response, owner = true) => {
    api.mockImplementation(async (url) => (url.endsWith('/logo-ia') ? logo() : ok({ ...brand, puedeEditar: owner })));
    const request = new Request('http://app.test/panel/marca', { headers: { Cookie: await sessionCookie() } });
    const loaded = await toResponse(await runRoute(loader as Parameters<typeof runRoute>[0], { request, params: {}, context: {} })).json();
    const router = createMemoryRouter([{ id: 'page', path: '/panel/marca', loader: () => loaded, Component: BrandPage }], {
      initialEntries: ['/panel/marca'],
      hydrationData: { loaderData: { page: loaded } },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('<!-- -->', '');
  };

  it('offers them to the Owner with what is left of the plan', async () => {
    const page = await load(() => ok(status));
    expect(page).toContain('Crear logos');
    expect(page).toContain('Crear portadas');
    expect(page).toContain('Te quedan 2 de 3 pedidos este mes en tu plan Negocio.');
  });

  it('is not there for the team, without AI, or when it fails', async () => {
    expect(await load(() => ok(status), false)).not.toContain('Crear con IA');
    expect(await load(() => ok({ ...status, disponible: false }))).not.toContain('Crear con IA');
    expect(await load(() => new Response('{}', { status: 500 }))).not.toContain('Crear con IA');
  });

  it('asks the API and brings back the drawings, or its own words when it cannot', async () => {
    const ask = async (intent = 'logo-ia') => {
      const form = new URLSearchParams({ intent, descripcion: 'Pan casero', estilo: 'CLASICO' });
      const request = new Request('http://app.test/panel/marca', { method: 'POST', body: form, headers: { Cookie: await sessionCookie() } });
      return toResponse(await runRoute(action as Parameters<typeof runRoute>[0], { request, params: {}, context: {} })).json();
    };
    api.mockImplementation(async () => ok({ opciones: [drawing], cupo: 3, usados: 2 }));
    expect(await ask()).toMatchObject({ ok: true, dibujos: { opciones: [drawing], usados: 2 } });
    await ask('portada-ia');
    expect(String(api.mock.lastCall?.[0])).toMatch(/\/negocio\/marca\/portada-ia$/);
    api.mockImplementation(async () => new Response(JSON.stringify({ message: 'Ya usaste los 3', code: 'CUPO_LOGO_AGOTADO' }), { status: 429 }));
    expect(await ask()).toMatchObject({ ok: false, message: 'Ya usaste los 3' });
  });

  it('says what is left in plain words', () => {
    expect(logosLeft({ ...status, usados: 2 })).toContain('Te queda 1 de 3');
    expect(logosLeft({ ...status, usados: 5 })).toContain('Ya usaste los 3 pedidos');
    expect(logosLeft({ ...status, cupo: null })).toBeNull();
  });

  it('splits a long name in two even lines', () => {
    expect(nameLines('Kiosco Sol')).toEqual(['Kiosco Sol']);
    expect(nameLines('Panadería La Espiga de Oro')).toEqual(['Panadería La', 'Espiga de Oro']);
  });

  it('paints with the palette, and writes the name only when asked', () => {
    vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} });
    const fills: unknown[] = [];
    const texts: string[] = [];
    const ctx = new Proxy({ fillStyle: '' } as Record<string, unknown>, {
      get: (own, key: string) => {
        if (key === 'fill') return () => fills.push(own.fillStyle);
        if (key === 'fillText') return (t: string) => texts.push(t);
        if (key === 'measureText') return () => ({ width: 50 });
        return key in own ? own[key] : () => undefined;
      },
    }) as unknown as CanvasRenderingContext2D;
    paintLogo(ctx, 200, drawing, palette, null);
    expect(fills).toEqual(['#1d4ed8', '#ffffff']);
    expect(texts).toEqual([]);
    paintLogo(ctx, 200, drawing, palette, 'Kiosco Sol');
    expect(texts).toEqual(['Kiosco Sol']);

    // OR-B4-070: the cover covers what is behind the name with its own background.
    fills.length = texts.length = 0;
    paintCover(ctx, 1600, { fondo: 'SUAVE', idea: 'Panes', trazos: [{ d: 'M0 0 L9 9 Z', color: 'PRIMARIO' }] }, palette, 'Kiosco Sol');
    expect(fills).toEqual(['#1d4ed8', '#dbeafe']);
    expect(texts).toEqual(['Kiosco Sol']);
  });
});
