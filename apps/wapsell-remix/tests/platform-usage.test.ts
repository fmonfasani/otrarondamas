import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action as businessAction } from '../app/routes/_platform.$lang.platform-admin.negocios_.$id';
import { loader as treeLoader } from '../app/routes/_platform.$lang.platform-admin.uso';
import { loader as detailLoader } from '../app/routes/_platform.$lang.platform-admin.uso_.detalle';
import { loader as matrixLoader } from '../app/routes/_platform.$lang.platform-admin.uso_.negocios';
import { loader as flowsLoader } from '../app/routes/_platform.$lang.platform-admin.uso_.flujos';
import {
  dayText,
  parseUsageNode,
  parseUsagePlan,
  parseUsageWindow,
  reachText,
  shareLevel,
  usageQuery,
} from '../app/utils/platform';

/** PLAN-PLT-USO-002 — the usage map of the platform. */
describe('usage helpers', () => {
  it('reads only the offered windows and plans', () => {
    expect(['7', '30', '90', '45', null].map(parseUsageWindow)).toEqual([7, 30, 90, 30, 30]);
    expect(parseUsagePlan('CADENA')).toBe('CADENA');
    expect(parseUsagePlan('cadena')).toBeNull();
    expect(parseUsagePlan(null)).toBeNull();
  });

  it('reads a node only with a known level and a key', () => {
    expect(parseUsageNode(new URLSearchParams('nivel=funcion&clave=historial'))).toEqual({
      nivel: 'funcion',
      clave: 'historial',
    });
    expect(parseUsageNode(new URLSearchParams('nivel=tabla&clave=x'))).toBeNull();
    expect(parseUsageNode(new URLSearchParams('nivel=modulo'))).toBeNull();
  });

  it('builds queries without empty values', () => {
    expect(usageQuery({ dias: 30, plan: null, clave: '' })).toBe('dias=30');
    expect(usageQuery({ nivel: 'subfuncion', clave: 'ventas.registrar', dias: 7 })).toBe(
      'nivel=subfuncion&clave=ventas.registrar&dias=7',
    );
  });

  it('words reach, days and heat the way people read them', () => {
    const m = { negocios: 3, disponibles: 17, porcentaje: 18, eventos: 0, diasPromedio: 0, personas: 0, ultima: null };
    expect(reachText(m)).toBe('3 de 17 negocios');
    expect(reachText({ ...m, disponibles: 1, negocios: 1 })).toBe('1 de 1 negocio');
    expect(dayText(null)).toBe('—');
    expect(dayText('2026-12-20')).toMatch(/20/);
    expect([shareLevel(0, 4), shareLevel(1, 4), shareLevel(2, 4), shareLevel(3, 4), shareLevel(1, 0)]).toEqual([
      0, 2, 3, 4, 0,
    ]);
  });
});

describe('usage routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const args = async (path: string) => ({
    request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es' },
    context: {},
  });

  it('asks the API for the right window, plan and node', async () => {
    api.mockImplementation(async () => ok({}));
    await runRoute(treeLoader, await args('/es/platform-admin/uso?dias=90&plan=CADENA'));
    await runRoute(treeLoader, await args('/es/platform-admin/uso?dias=3&plan=otro'));
    await runRoute(detailLoader, await args('/es/platform-admin/uso/detalle?nivel=funcion&clave=historial&dias=7'));
    await runRoute(matrixLoader, await args('/es/platform-admin/uso/negocios?dias=30'));
    await runRoute(flowsLoader, await args('/es/platform-admin/uso/flujos?dias=90'));
    expect(api.mock.calls.map((c) => c[0])).toEqual([
      'http://api.test/platform-admin/usage?dias=90&plan=CADENA',
      'http://api.test/platform-admin/usage?dias=30',
      'http://api.test/platform-admin/usage/detalle?nivel=funcion&clave=historial&dias=7',
      'http://api.test/platform-admin/usage/negocios?dias=30',
      'http://api.test/platform-admin/usage/flujos?dias=90',
    ]);
  });

  it('answers 404 for a node that does not exist, without asking the API', async () => {
    api.mockImplementation(async () => ok({}));
    await expect(runRoute(detailLoader, await args('/es/platform-admin/uso/detalle?nivel=x'))).rejects.toMatchObject({
      status: 404,
    });
    expect(api).not.toHaveBeenCalled();
  });

  it('is reserved for the Wapsell team', async () => {
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'No' }), { status: 403 }));
    await expect(runRoute(matrixLoader, await args('/es/platform-admin/uso/negocios'))).rejects.toMatchObject({
      status: 403,
    });
  });

  // PLAN-PLT-USO-002 fase 5: the guide becomes a draft in Correo; this page sends nothing.
  const guide = async (funcion: string) =>
    toResponse(
      await runRoute(businessAction, {
        request: new Request('http://app.test/es/platform-admin/negocios/b-1', {
          method: 'POST',
          body: new URLSearchParams([
            ['intent', 'guia'],
            ['funcion', funcion],
          ]),
          headers: { Cookie: await sessionCookie() },
        }),
        params: { lang: 'es', id: 'b-1' },
        context: {},
      }),
    );

  it('prepares the guide as a draft and opens it in Correo', async () => {
    api.mockImplementation(async () => ok({ mensajeId: 'm-1', para: 'ana@kiosco.test' }));
    const response = await guide('reportes');
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/businesses/b-1/usage/guia');
    expect(api.mock.calls[0][1]?.method).toBe('POST');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ funcion: 'reportes' });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/es/platform-admin/correo/nuevo?borrador=m-1');
  });

  it('says why when the guide cannot be prepared', async () => {
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'Ese negocio ya usa esa función.' }), { status: 409 }));
    const response = await guide('reportes');
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ ok: false, intent: 'guia' });
  });
});
