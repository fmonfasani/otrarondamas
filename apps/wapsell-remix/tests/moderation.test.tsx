import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { ReportCopyView } from '../app/components/platform/ReportCopyView';
import Reports, { action, loader } from '../app/routes/_platform.$lang.platform-admin.reportes';
import { loader as fileLoader } from '../app/routes/_platform.$lang.platform-admin.reportes_.$id.archivos.$archivoId';
import { answerText, reporterText, type Report, type ReportCopy, type ReportedCase, type ReportTab } from '../app/utils/moderation';

const report = (extra: Partial<Report> = {}): Report => ({
  id: 'r-1',
  tipo: 'TIENDA',
  motivo: 'Estafa o engaño',
  detalle: 'Nunca me mandaron nada',
  fecha: '2026-12-23T22:00:00Z',
  quien: { como: 'COMPRADOR', nombre: 'Ana Pérez', email: 'ana@test' },
  contenido: { nombre: 'Kiosco Sol', descripcion: 'Todo barato', logo: 'logo' },
  estado: 'ABIERTO',
  resolucion: null,
  resueltoAt: null,
  resueltoPor: null,
  ...extra,
});
const reported = (extra: Partial<ReportedCase> = {}): ReportedCase => ({
  clave: 'TIENDA:e-1',
  sobre: 'TIENDA',
  nombre: 'Kiosco Sol',
  tienda: null,
  enlace: '/tienda/sol',
  suspendido: false,
  motivo: null,
  reportes: [report(), report({ id: 'r-2', tipo: 'CHAT', quien: null, detalle: '' })],
  ...extra,
});

// OR-B4-065 — the reports in Wapsell's console.
describe('the reports, for Wapsell', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const get = async (handler: typeof loader | typeof fileLoader, path: string, params: Record<string, string> = {}) =>
    toResponse(
      await runRoute(handler as Parameters<typeof runRoute>[0], {
        request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
        params: { lang: 'es', ...params },
        context: {},
      }),
    );
  const post = (pairs: Array<[string, string]>) => postTo(action, 'reportes', pairs);
  const sent = () => api.mock.calls.map(([url, init]) => `${init?.method} ${url.replace('http://api.test', '')} ${String(init?.body)}`);

  it('opens on what waits for an answer, and keeps it out of any cache', async () => {
    api.mockImplementation(async () => ok({ pendientes: 2, casos: [reported()] }));
    const response = await get(loader, '/es/platform-admin/reportes?estado=otra');
    expect(await response.json()).toMatchObject({ tab: 'abiertos', pendientes: 2, casos: [{ nombre: 'Kiosco Sol' }] });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    await get(loader, '/es/platform-admin/reportes?estado=suspendidos');
    expect(api.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['reportes?estado=abiertos', 'reportes?estado=suspendidos']);
  });

  it('suspends with a reason, dismisses what was on the screen, and lifts', async () => {
    api.mockImplementation(async () => ok({}));
    const short = await post([['intent', 'suspender'], ['id', 'r-1'], ['motivo', ' malo ']]);
    expect(short.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
    await post([['intent', 'suspender'], ['id', 'r-1'], ['motivo', ' Vende réplicas. ']]);
    await post([['intent', 'descartar'], ['ids', 'r-1'], ['ids', 'r-2']]);
    const lifted = await post([['intent', 'restituir'], ['id', 'r-1']]);
    expect(sent()).toEqual([
      'POST /platform-admin/reportes/r-1/suspender {"motivo":"Vende réplicas."}',
      'POST /platform-admin/reportes/descartar {"ids":["r-1","r-2"]}',
      'POST /platform-admin/reportes/r-1/restituir {}',
    ]);
    expect(await lifted.json()).toMatchObject({ ok: true });
  });

  it('shows the API’s reason when someone else answered first', async () => {
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'Ese reporte ya se resolvió.' }), { status: 409 }));
    const response = await post([['intent', 'descartar'], ['ids', 'r-1']]);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, message: 'Ese reporte ya se resolvió.' });
  });

  it('passes the photos on through the API', async () => {
    api.mockResolvedValue(new Response('x', { status: 200, headers: { 'content-type': 'image/png' } }));
    const response = await get(fileLoader, '/', { id: 'r-1', archivoId: 'logo' });
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/reportes/r-1/archivos/logo');
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  const page = (tab: ReportTab, casos: ReportedCase[]) => {
    const loaded = { tab, pendientes: 2, casos };
    const router = createMemoryRouter([{ id: 'page', path: '/:lang/platform-admin/reportes', loader: () => loaded, Component: Reports }], {
      initialEntries: ['/es/platform-admin/reportes'],
      hydrationData: { loaderData: { page: loaded } },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />).replaceAll('<!-- -->', '');
  };

  it('puts together what is about the same store, with both answers', () => {
    const html = page('abiertos', [reported()]);
    expect(html).toContain('Para revisar (2)');
    expect(html).toContain('Lo reportó Ana Pérez (ana@test), con su cuenta de Wapsell.');
    expect(html).toContain('Quien lo reportó ya borró su cuenta.');
    expect(html).toContain(' · desde el chat');
    expect(html).toContain('Suspender la tienda');
    expect(html).toContain('Descartar los 2 reportes');
    expect(html).toContain('src="/es/platform-admin/reportes/r-1/archivos/logo"');
    expect(html).toContain('href="/tienda/sol"');
  });

  it('what is already suspended is only dismissed or lifted, and has no page to open', () => {
    const item = reported({ suspendido: true, motivo: 'Vende réplicas.', reportes: [report()] });
    const open = page('abiertos', [item]);
    expect(open).toContain('Descartar el reporte');
    expect(open).not.toContain('Suspender la tienda');
    const suspended = page('suspendidos', [item]);
    expect(suspended).toContain('Levantar la suspensión');
    expect(suspended).toContain('Motivo que leyó: Vende réplicas.');
    expect(suspended).not.toContain('href="/tienda/sol"');
    const closed = page('cerrados', [reported({ reportes: [report({ estado: 'DESCARTADO', resueltoAt: '2026-12-23T22:30:00Z', resueltoPor: 'Fede' })] })]);
    expect(closed).toContain('Se descartó el');
    expect(closed).not.toContain('<form method="post" class="border-t');
    expect(page('cerrados', [])).toContain('Todavía no se cerró ningún reporte.');
  });
});

describe('what the console says of a report', () => {
  it('names who reported by the account they used', () => {
    const who = { nombre: 'Leo', email: 'leo@test' };
    expect(reporterText({ ...who, como: 'CLIENTE' })).toBe('Lo reportó Leo (leo@test), con su cuenta de esa tienda');
    expect(reporterText({ ...who, como: 'EQUIPO', negocio: 'Kiosco Sol' })).toBe('Lo reportó Leo (leo@test), del equipo de Kiosco Sol');
  });

  it('says how it ended', () => {
    const at = { resueltoAt: '2026-12-23T22:30:00Z', resueltoPor: null };
    expect(answerText(report())).toBeNull();
    expect(answerText(report({ ...at, estado: 'SUSPENDIDO', resolucion: 'Vende réplicas.' }))).toMatch(/^Se suspendió el 23\/12\/26.+ Motivo que leyó: Vende réplicas\.$/);
    expect(answerText(report({ ...at, estado: 'RESTITUIDO' }))).toMatch(/^Se había suspendido y se levantó el/);
  });

  const copy = (value: ReportCopy) => renderToStaticMarkup(<ReportCopyView copy={value} files="/f" />).replaceAll('<!-- -->', '');

  it('shows what the person was looking at, whatever it was', () => {
    const product = copy({ nombre: 'Gorra', marca: null, descripcion: null, precio: '1500.00', fotos: ['f1', 'f2'] });
    expect(product).toMatch(/Gorra · \$\s?1\.500/);
    expect(product).toContain('src="/f/f2"');
    const creator = copy({ alias: 'lu', nombre: 'Lucía', bio: 'Hago reels', titular: null, presentacion: null, redes: [{ red: 'X', url: 'https://x.com/lu' }], servicios: [], trabajos: [] });
    expect(creator).toContain('Lucía · @lu');
    // Written, not a link: opening it is up to whoever reviews.
    expect(creator).toContain('X: https://x.com/lu');
    expect(creator).not.toContain('<a ');
    const chat = copy({
      mensajes: [
        { de: 'TIENDA', texto: 'Un <i>insulto</i>', fecha: '2026-12-23T22:00:00Z', archivos: [] },
        { de: 'PERSONA', texto: null, fecha: '2026-12-23T22:01:00Z', archivos: [{ id: 'a1', nombre: 'foto.png', mimeType: 'image/png' }, { id: 'a2', nombre: 'nota.pdf', mimeType: 'application/pdf' }] },
      ],
    });
    expect(chat).toContain('<b>La tienda</b>');
    expect(chat).toContain('Un &lt;i&gt;insulto&lt;/i&gt;');
    expect(chat).toContain('<img');
    expect(chat).toContain('href="/f/a2"');
    expect(copy({ borrado: true })).toContain('borró su cuenta');
  });
});
