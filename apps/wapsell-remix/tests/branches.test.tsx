import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('~/services/auth.server', async (original) => ({
  ...(await original<typeof import('~/services/auth.server')>()),
  requireAuth: vi.fn(async () => 'token'),
}));

import { apiRequest } from '~/services/api.server';
import { branchChoice, everyBranch, saveBranchChoice, validBranchChoice, withBranchChoice } from '~/services/branch.server';
import { branchUsage, cannotOpenReason, isHalfFilled, type BranchOption } from '~/utils/branches';
import { BranchSelector } from '~/components/panel/BranchSelector';
import { action as choose } from '~/routes/_business.panel.sucursal';
import { action as manage } from '~/routes/_business.panel.sucursales';

/** SSD-SUC-001 stage E1 — the branch of the panel: how it is kept, sent and managed. */
const fetchMock = vi.fn();
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sentHeader = (call = 0) => new Headers(fetchMock.mock.calls[call][1].headers).get('x-sucursal-id');
const post = (path: string, fields: Array<[string, string]>) => {
  const body = new FormData();
  for (const [name, value] of fields) body.append(name, value);
  return { request: new Request(`http://panel.test${path}`, { method: 'POST', body }), params: {}, context: {} } as never;
};

beforeEach(() => {
  vi.stubEnv('API_BASE_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(async () => answer({}));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the chosen branch', () => {
  it('is read back from its cookie, and anything odd is as if nothing was chosen', async () => {
    const cookie = (await saveBranchChoice('centro-1')).split(';')[0];
    const request = (value: string) => new Request('http://panel.test/', { headers: { Cookie: value } });
    expect(await branchChoice(request(cookie))).toBe('centro-1');
    expect(await branchChoice(request('ws_sucursal=%%%'))).toBeNull();
    for (const odd of ['', 'a b', 'x\r\ny: 1', 'a'.repeat(65), null, 3]) expect(validBranchChoice(odd)).toBeNull();
  });

  it('goes with every call of its own request, and never with the one of another person', async () => {
    await Promise.all([
      withBranchChoice('norte', async () => {
        await new Promise((done) => setTimeout(done, 5));
        await apiRequest('token', '/ventas');
      }),
      withBranchChoice(null, () => apiRequest('token', '/pedidos')),
    ]);
    const sent = Object.fromEntries(
      fetchMock.mock.calls.map(([url], i) => [new URL(String(url)).pathname, sentHeader(i)]),
    );
    expect(sent).toEqual({ '/ventas': 'norte', '/pedidos': null });
  });

  it('can ask about every branch whatever was chosen', async () => {
    await withBranchChoice('norte', () => apiRequest('token', '/sucursales/mi-contexto', { headers: everyBranch() }));
    expect(sentHeader()).toBe('todas');
  });

  it('is saved and goes back to the same screen, never to another site', async () => {
    const saved = (await choose(post('/panel/sucursal', [['sucursal', 'norte'], ['volver', '/panel/ventas']]))) as Response;
    expect(saved.headers.get('Location')).toBe('/panel/ventas');
    expect(saved.headers.get('Set-Cookie')).toContain('ws_sucursal=');
    const away = (await choose(post('/panel/sucursal', [['sucursal', 'norte'], ['volver', 'https://otro.test/']]))) as Response;
    expect(away.headers.get('Location')).toMatch(/^\/(?!\/)/);
  });
});

describe('the selector', () => {
  const branch = (id: string, estado: BranchOption['estado'] = 'ACTIVA'): BranchOption => ({
    id, codigo: id, nombre: `Local ${id}`, principal: id === '1', estado,
  });
  const draw = (branches: BranchOption[]) =>
    renderToStaticMarkup(
      <RouterProvider
        router={createMemoryRouter([{ path: '/', element: <BranchSelector branches={branches} chosen="2" back="/panel" /> }])}
      />,
    );

  it('is not drawn with one branch, nor when the others are closed', () => {
    expect(draw([branch('1')])).toBe('');
    expect(draw([branch('1'), branch('2', 'INACTIVA')])).toBe('');
  });

  it('offers all of them and says which ones are only to look at', () => {
    const html = draw([branch('1'), branch('2'), branch('3', 'SOLO_LECTURA')]);
    expect(html).toContain('Todas las sucursales');
    expect(html).toContain('Local 3 (solo lectura)');
    expect(html).toMatch(/<option value="2" selected="">/);
  });
});

describe('a half-filled form (§27.2)', () => {
  const field = (method: string | null, ...classes: string[]) => ({
    closest: () => ({ getAttribute: () => method, classList: { contains: (name: string) => classes.includes(name) } }),
  }) as unknown as Element;

  it('is one that saves something: not a search, nor the selector', () => {
    expect(isHalfFilled(field('post', 'ws-form'))).toBe(true);
    expect(isHalfFilled(field('get'))).toBe(false);
    expect(isHalfFilled(field(null))).toBe(false);
    expect(isHalfFilled(field('post', 'ws-branch-select'))).toBe(false);
    expect(isHalfFilled({ closest: () => null } as unknown as Element)).toBe(false);
    expect(isHalfFilled(null)).toBe(false);
  });
});

describe('the Sucursales screen', () => {
  it('tells how many the plan includes and why no more can be opened', () => {
    const list = { sucursales: [], plan: { nombre: 'Cadena', usadas: 3, maximo: 3 }, habilitada: true, hayLugar: false };
    expect(branchUsage(list.plan)).toBe('3 de 3 sucursales');
    expect(branchUsage({ ...list.plan, usadas: 1, maximo: null })).toBe('1 sucursal');
    expect(cannotOpenReason(list)).toContain('Tu plan Cadena incluye 3 sucursales');
    expect(cannotOpenReason({ ...list, habilitada: false })).toContain('todavía no está disponible');
    expect(cannotOpenReason({ ...list, hayLugar: true })).toBeNull();
  });

  it('saves where a person works', async () => {
    await manage(post('/panel/sucursales', [
      ['intent', 'persona'], ['membershipId', 'm/1'], ['sucursalIds', 'a'], ['sucursalIds', 'b'],
    ]));
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://api.test/sucursales/personas/m%2F1');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ todas: false, sucursalIds: ['a', 'b'] });
  });

  it('shows the reason of the API, and calls nothing for an action it does not know', async () => {
    fetchMock.mockImplementation(async () => answer({ message: 'Ya hay una sucursal con ese código.' }, 409));
    const repeated = (await manage(post('/panel/sucursales', [['intent', 'crear'], ['codigo', '01']]))) as unknown as {
      data: { ok: boolean; message: string };
    };
    expect(repeated.data).toMatchObject({ ok: false, message: 'Ya hay una sucursal con ese código.' });
    fetchMock.mockClear();
    const unknown = (await manage(post('/panel/sucursales', [['intent', 'constructor']]))) as unknown as { init: { status: number } };
    expect(unknown.init.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
