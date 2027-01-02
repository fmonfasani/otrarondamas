import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { creatorCodeHint } from '../app/components/panel/CreatorCodeField';
import { navGroups } from '../app/components/panel/AppShell';
import { action as panelAction, loader as panelLoader } from '../app/routes/_business.panel.atribucion';
import { loader as salesLoader } from '../app/routes/_business.panel.ventas';
import { action as storeAction, loader as storeLoader } from '../app/routes/_customer.tienda_.$slug';
import { loader as productLoader } from '../app/routes/_customer.tienda_.$slug_.producto.$id';
import { action as creatorAction, loader as creatorLoader } from '../app/routes/_customer.cuenta_.red_.codigos';
import { loader as resultsLoader } from '../app/routes/_customer.cuenta_.red_.resultados';
import { creatorCodeFrom, openCreatorLink, savedCreatorCode } from '../app/services/creator-link.server';
import { signInCookie } from '../app/services/customer-session.server';
import { alertText, apiPage, creatorLink, filterCodes, movesOf, suggestedCode } from '../app/utils/atribucion';

const code = (codigo: string, alias: string | null, estado = 'ACTIVO') => ({ id: codigo, codigo, alias, estado, propuestoAt: '2027-01-01T12:00:00Z', aceptadoAt: null, ventas: 0, montoNeto: '0.00', reversiones: 0 });

describe('SSD-ATR-001 — ayudas de Atribución', () => {
  it('suggests a code out of the alias, always one the API takes', () => {
    expect(suggestedCode('@juana.cocina')).toBe('JUANACOCINA');
    expect(suggestedCode('ñandú_2')).toBe('NANDU2');
    expect(suggestedCode('a.b')).toBe('AB10');
    expect(suggestedCode('x'.repeat(30))).toHaveLength(20);
    expect(suggestedCode('')).toBe('');
  });

  it('searches by code or @alias and filters by state', () => {
    const codes = [code('JUANA10', 'juana.cocina'), code('PEDRO', 'pedro', 'PAUSADO'), code('VIEJO', null, 'BAJA')];
    expect(filterCodes(codes, '@juana', '').map((c) => c.codigo)).toEqual(['JUANA10']);
    expect(filterCodes(codes, 'ped', '').map((c) => c.codigo)).toEqual(['PEDRO']);
    expect(filterCodes(codes, '', 'BAJA').map((c) => c.codigo)).toEqual(['VIEJO']);
  });

  it('offers only the moves each state allows', () => {
    const of = (estado: string) => movesOf(estado).map((m) => m.accion);
    expect([of('PROPUESTO'), of('ACTIVO'), of('PAUSADO'), of('BAJA')]).toEqual([['baja'], ['pausar', 'baja'], ['activar', 'baja'], []]);
  });

  it('builds the link and the page', () => {
    expect(creatorLink('https://app.wapsell.com', 'kiosco', 'JUANA10')).toBe('https://app.wapsell.com/tienda/kiosco?ref=JUANA10');
    expect(apiPage([1, 2, 3], 43, 3, 20)).toMatchObject({ from: 41, to: 43, pages: 3 });
    expect(apiPage([], 0, 1, 20)).toMatchObject({ from: 0, to: 0, pages: 1 });
  });

  it('D-ADS-01: tells the seller whose code it is, never about an older text', () => {
    const juana = { codigo: 'JUANA10', valido: true, alias: 'juana' };
    expect(creatorCodeHint(' juana10 ', juana)).toBe('Código de @juana');
    expect(creatorCodeHint('JUANA1', juana)).toBeNull();
    expect(creatorCodeHint('NADIE', { codigo: 'NADIE', valido: false, alias: null })).toContain('Podés vender igual');
    expect(creatorCodeHint('', juana)).toBeNull();
  });

  it('shows the tab to Owner and Admin only', () => {
    const tab = (role: string) => navGroups('es', role).some((g) => g.tabs.some((t) => t.to.endsWith('/atribucion')));
    expect(['OWNER', 'ADMIN', 'VENDEDOR'].map(tab)).toEqual([true, true, false]);
  });
});

describe('SSD-ATR-001 — panel', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi();
  });
  afterEach(() => vi.unstubAllGlobals());
  const summary = { ventas: 1, montoNeto: '10.00', creadoresActivos: 1, ventasDelNegocio: 4, porcentajeConCodigo: 25, codigos: [code('JUANA10', 'juana')] };
  const load = async (loader: typeof panelLoader | typeof salesLoader, query: string) =>
    (await toResponse(
      await runRoute(loader as never, { request: new Request(`http://app.test/panel/atribucion${query}`, { headers: { Cookie: await sessionCookie() } }), params: {}, context: {} }),
    ).json()) as Record<string, never>;

  it('loads the last 30 days, and a code with its history', async () => {
    api.mockImplementation(async (url) => (url.includes('/historial') ? ok([]) : url.includes('/negocio') ? ok({ slug: 'kiosco' }) : ok(summary)));
    const page = await load(panelLoader, '?c=JUANA10');
    expect(page).toMatchObject({ vista: 'codigos', periodo: '30d', slug: 'kiosco', selected: { codigo: 'JUANA10' }, failed: false });
    const urls = api.mock.calls.map(([url]) => url);
    expect(urls.some((u) => /\/red\/atribucion\/resumen\?desde=\d{4}-\d\d-\d\d&hasta=/.test(u))).toBe(true);
    expect(urls.some((u) => u.endsWith('/red/atribucion/codigos/JUANA10/historial'))).toBe(true);
  });

  it('warns of the codes worth a look', async () => {
    const alerta = { id: 'JUANA10', codigo: 'JUANA10', ventas: 10, revertidas: 3, porcentaje: 30 };
    api.mockImplementation(async (url) => (url.endsWith('/alertas') ? ok([alerta]) : ok(summary)));
    expect(await load(panelLoader, '')).toMatchObject({ alerts: [alerta] });
    expect(alertText(alerta)).toBe('3 de sus 10 ventas de los últimos 30 días (30%) se anularon o devolvieron.');
    // Without an answer the page still opens.
    api.mockImplementation(async (url) => (url.endsWith('/alertas') ? new Response('{}', { status: 500 }) : ok(summary)));
    expect(await load(panelLoader, '')).toMatchObject({ alerts: [], failed: false });
  });

  it('says so when the API does not answer, instead of showing zeros', async () => {
    api.mockResolvedValue(new Response('{"message":"no"}', { status: 403 }));
    expect(await load(panelLoader, '?vista=ventas')).toMatchObject({ failed: true, salesFailed: true, summary: null });
  });

  it('proposes a code and shows it waiting; an error stays on the form', async () => {
    api.mockResolvedValueOnce(ok({ id: 'c-1' }));
    const done = await postTo(panelAction, 'atribucion', [['intent', 'proponer'], ['creadorAlias', '@juana'], ['codigo', 'JUANA10']]);
    expect(done.headers.get('Location')).toBe('/panel/atribucion?c=c-1&propuesto=1');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ creadorAlias: '@juana', codigo: 'JUANA10' });
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Ese código ya se usó.', code: 'CODIGO_EN_USO' }), { status: 409 }));
    const refused = await postTo(panelAction, 'atribucion', [['intent', 'proponer'], ['creadorAlias', 'juana'], ['codigo', 'X10']]);
    expect(refused.status).toBe(409);
    await expect(refused.json()).resolves.toEqual({ ok: false, message: 'Ese código ya se usó.' });
  });

  it('moves a code, and nothing else', async () => {
    api.mockResolvedValueOnce(ok({}));
    await expect((await postTo(panelAction, 'atribucion', [['intent', 'pausar'], ['id', 'c-1']])).json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0][0]).toMatch(/\/red\/atribucion\/codigos\/c-1\/pausar$/);
    expect((await postTo(panelAction, 'atribucion', [['intent', 'toString'], ['id', 'c-1']])).status).toBe(400);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('the counter asks whose code it is', async () => {
    api.mockResolvedValueOnce(ok({ codigo: 'JUANA10', valido: true, alias: 'juana' }));
    expect(await load(salesLoader, '?codigo=juana10')).toEqual({ kind: 'code', creator: { codigo: 'JUANA10', valido: true, alias: 'juana' } });
  });
});

describe('SSD-ATR-001 ATR-V07 — el link en la tienda', () => {
  const at = (path: string, cookie = '') => new Request(`http://app.test${path}`, { headers: cookie ? { Cookie: cookie } : {} });
  const open = async (path: string, slug = 'demo') => {
    const answer = await openCreatorLink(at(path), slug, new Date('2027-01-01T12:00:00Z'));
    return { location: answer?.headers.get('Location'), cookie: answer?.headers.get('Set-Cookie') ?? '' };
  };

  it('keeps the code for 7 days and takes it out of the address', async () => {
    const { location, cookie } = await open('/tienda/demo?q=yerba&ref=juana10');
    expect(location).toBe('/tienda/demo?q=yerba');
    expect(cookie).toMatch(/^wapsell_ref_demo=/);
    expect(cookie).toContain('Max-Age=604800');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('HttpOnly');
    await expect(savedCreatorCode(at('/tienda/demo', cookie.split(';')[0]), 'demo')).resolves.toEqual({ codigo: 'JUANA10', vistoAt: '2027-01-01T12:00:00.000Z' });
  });

  it('works when the app asks for the page data, and ignores what is not a code', async () => {
    expect((await open('/tienda/demo.data?ref=JUANA10&_routes=x')).location).toBe('/tienda/demo');
    const bad = await open('/tienda/demo?ref=%3Cscript%3E');
    expect(bad).toEqual({ location: '/tienda/demo', cookie: '' });
    expect(await openCreatorLink(at('/tienda/demo'), 'demo')).toBeNull();
  });

  it('never leaves the store, and each store has its own', async () => {
    expect((await open('//evil.test/tienda/demo?ref=JUANA10')).location).not.toMatch(/^\/\//);
    const cookie = (await open('/tienda/demo?ref=JUANA10')).cookie.split(';')[0];
    await expect(savedCreatorCode(at('/tienda/otra', cookie), 'otra')).resolves.toBeNull();
    await expect(savedCreatorCode(at('/tienda/demo', 'wapsell_ref_demo=basura'), 'demo')).resolves.toBeNull();
  });

  it('BR-ATR-003: the link counts as it came; a typed code wins; none is none', async () => {
    const request = at('/tienda/demo', (await open('/tienda/demo?ref=JUANA10')).cookie.split(';')[0]);
    await expect(creatorCodeFrom(request, 'demo', 'JUANA10')).resolves.toEqual({ codigoAtribucion: 'JUANA10', codigoVia: 'LINK', linkVistoAt: '2027-01-01T12:00:00.000Z' });
    await expect(creatorCodeFrom(request, 'demo', ' pedro ')).resolves.toEqual({ codigoAtribucion: 'PEDRO', codigoVia: 'CODIGO_CHECKOUT' });
    await expect(creatorCodeFrom(request, 'demo', '  ')).resolves.toBeNull();
  });

  it('the store and its products both take the link, without reading anything first', async () => {
    const api = stubApi();
    for (const [loader, path] of [[storeLoader, '/tienda/demo'], [productLoader, '/tienda/demo/producto/p1']] as const) {
      const answer = toResponse(await runRoute(loader as never, { request: at(`${path}?ref=JUANA10`), params: { slug: 'demo', id: 'p1' }, context: {} }));
      expect(answer.headers.get('Location')).toBe(path);
    }
    expect(api).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('the order carries the code', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ id: 'x', CartItem: [] }));
    const session = (await signInCookie(new Request('http://app.test/'), 'demo', { accessToken: 'j', cliente: { nombre: 'Ana', email: 'a@test' } })).split(';')[0];
    await runRoute(storeAction as never, {
      request: new Request('http://app.test/tienda/demo', {
        method: 'POST',
        headers: { Cookie: session },
        body: formBody([['intent', 'order'], ['items', '[{"productoId":"p","cantidad":1}]'], ['codigoAtribucion', 'juana10']]),
      }),
      params: { slug: 'demo' },
      context: {},
    });
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toMatchObject({ codigoAtribucion: 'JUANA10', codigoVia: 'CODIGO_CHECKOUT' });
    vi.unstubAllGlobals();
  });
});

describe('SSD-ATR-001 ATR-V04/V05 — App del creador', () => {
  it('asks to sign in, without calling the API', async () => {
    const api = stubApi();
    for (const handler of [creatorLoader, creatorAction, resultsLoader]) {
      const answer = toResponse(await runRoute(handler as never, { request: new Request('http://app.test/cuenta/red/codigos'), params: {}, context: {} }));
      expect(answer.headers.get('Location')).toMatch(/^\/es\/auth\/login\?redirectTo=%2Fcuenta%2Fred%2F(codigos|resultados)$/);
    }
    expect(api).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
