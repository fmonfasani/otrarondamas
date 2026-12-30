import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { loader as layoutLoader } from '../app/routes/_platform';
import { loader as businessesLoader } from '../app/routes/_platform.$lang.platform-admin.negocios';
import { loader as businessLoader } from '../app/routes/_platform.$lang.platform-admin.negocios_.$id';
import { loader as adoptionLoader } from '../app/routes/_platform.$lang.platform-admin.uso';
import { loader as activityLoader } from '../app/routes/_platform.$lang.platform-admin.actividad';
import { loader as auditLoader } from '../app/routes/_platform.$lang.platform-admin.auditoria';
import { activityLabel, newBusinessFrom, slugFrom } from '../app/utils/platform';
import {
  action as newBusinessAction,
  loader as newBusinessLoader,
} from '../app/routes/_platform.$lang.platform-admin.negocios_.nuevo';

/** OR-B4-038 — Wapsell platform administration, first stage (read-only). */
describe('platform helpers', () => {
  it('says when a Business was last active', () => {
    const now = new Date('2026-11-16T12:00:00Z');
    expect(activityLabel(null, now)).toBe('Sin actividad');
    expect(activityLabel('2026-11-16T08:00:00Z', now)).toBe('Hoy');
    expect(activityLabel('2026-11-15T08:00:00Z', now)).toBe('Ayer');
    expect(activityLabel('2026-11-06T08:00:00Z', now)).toBe('Hace 10 días');
    expect(activityLabel('2026-09-01T08:00:00Z', now)).toBe('Hace 2 meses');
  });
});

describe('platform routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const args = async (path: string, params: Record<string, string> = {}) => ({
    request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es', ...params },
    context: {},
  });
  const status = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 200;
    } catch (thrown) {
      return (thrown as Response).status;
    }
  };

  it('turns the API’s refusal into «reserved», even for a Business Owner', async () => {
    api.mockResolvedValue(
      new Response(JSON.stringify({ message: 'No tienes permisos' }), { status: 403 }),
    );
    expect(await status(runRoute(layoutLoader, await args('/es/platform-admin')))).toBe(403);
    expect(await status(runRoute(businessesLoader, await args('/es/platform-admin/negocios')))).toBe(403);
  });

  it('tells an administrator without MFA why the platform stays closed (D-PLT-01)', async () => {
    api.mockResolvedValue(
      new Response(
        JSON.stringify({
          message:
            'Para entrar a la plataforma tenés que pasar la verificación en dos pasos (MFA). Cerrá sesión y volvé a entrar con tu código.',
        }),
        { status: 403 },
      ),
    );
    const thrown = await runRoute(layoutLoader, await args('/es/platform-admin')).catch((e) => e as Response);
    expect((thrown as Response).status).toBe(403);
    expect(await (thrown as Response).text()).toContain('verificación en dos pasos');
  });

  it('asks the API for the search and the page', async () => {
    api.mockResolvedValueOnce(ok({ total: 0, page: 2, pageSize: 50, items: [] }));
    await runRoute(
      businessesLoader,
      await args('/es/platform-admin/negocios?q=almac%C3%A9n&page=2')
    );
    expect(api.mock.calls[0][0]).toBe(
      'http://api.test/platform-admin/businesses?page=2&search=almac%C3%A9n',
    );
  });

  it('returns the platform audit page as plain Single Fetch data', async () => {
    const audit = {
      total: 1,
      page: 2,
      pageSize: 50,
      items: [
        {
          id: 'audit-1',
          fecha: '2026-12-06T10:00:00.000Z',
          accion: 'PLATFORM_VIEW',
          negocio: { id: 'business-1', nombre: 'Almacén Centro' },
          quien: { nombre: 'Equipo Wapsell', email: 'equipo@wapsell.test' },
        },
      ],
    };
    api.mockResolvedValueOnce(ok(audit));

    const loaded = await runRoute(auditLoader, await args('/es/platform-admin/auditoria?page=2'));

    expect(loaded).toEqual({ audit });
    expect(loaded).not.toBeInstanceOf(Response);
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/audit?page=2');
  });

  it('returns platform activity months as plain Single Fetch data', async () => {
    const meses = [
      {
        mes: '2026-11',
        vendido: 125000,
        negociosActivos: 8,
        negociosNuevos: 2,
        mensajes: 15,
        ventas: 10,
        pedidos: 5,
      },
    ];
    api.mockResolvedValueOnce(ok({ meses }));

    const loaded = await runRoute(activityLoader, await args('/es/platform-admin/actividad?meses=12'));

    expect(loaded).toEqual({ meses, months: 12 });
    expect(loaded).not.toBeInstanceOf(Response);
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/activity?months=12');
  });

  it('returns the platform usage map as plain Single Fetch data', async () => {
    const report = {
      dias: 30,
      plan: null,
      negocios: 2,
      resumen: { funciones: 1, funcionesMedibles: 1, subfunciones: 1, sinUso: [] },
      modulos: [],
    };
    api.mockResolvedValueOnce(ok(report));

    const loaded = await runRoute(adoptionLoader, await args('/es/platform-admin/uso'));

    expect(loaded).toEqual({ report, dias: 30, plan: null });
    expect(loaded).not.toBeInstanceOf(Response);
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/usage?dias=30');
  });

  it('answers 404 for a Business that does not exist', async () => {
    api.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Negocio no encontrado' }), { status: 404 }),
    );
    expect(
      await status(runRoute(businessLoader, await args('/es/platform-admin/negocios/x', { id: 'x' }))),
    ).toBe(404);
  });
});

describe('creating a Business from the platform (OR-B4-039)', () => {
  it('suggests the store address from the name and checks the form', () => {
    expect(slugFrom('Otra Ronda Más')).toBe('otra-ronda-mas');
    expect(slugFrom('  Kiosco  "El Sol" N° 2 ')).toBe('kiosco-el-sol-n-2');
    const form = (pairs: Array<[string, string]>) => {
      const f = new FormData();
      for (const [k, v] of pairs) f.append(k, v);
      return f;
    };
    const ok = [
      ['nombre', 'Otra Ronda Más'],
      ['slug', 'otra-ronda-mas'],
      ['ownerNombre', 'Fede'],
      ['ownerEmail', ' Fede@Ejemplo.com '],
    ] as Array<[string, string]>;
    expect(newBusinessFrom(form(ok))).toEqual({
      ok: true,
      data: {
        nombre: 'Otra Ronda Más',
        slug: 'otra-ronda-mas',
        ownerNombre: 'Fede',
        ownerEmail: 'fede@ejemplo.com',
        cobro: 'GRATIS',
      },
    });
    // OR-B4-075: a plan it pays, and nothing else.
    expect(newBusinessFrom(form([...ok, ['cobro', 'CADENA']]))).toMatchObject({
      ok: true,
      data: { cobro: 'CADENA' },
    });
    expect(newBusinessFrom(form([...ok, ['cobro', 'HOLDING']]))).toMatchObject({ ok: false });
    expect(
      newBusinessFrom(form([...ok.slice(0, 1), ['slug', 'Con Espacio'], ...ok.slice(2)])),
    ).toMatchObject({ ok: false });
    expect(newBusinessFrom(form([...ok.slice(0, 3), ['ownerEmail', 'sin-arroba']]))).toMatchObject({
      ok: false,
    });
  });

  it('sends the new Business to the API and shows its answer', async () => {
    const api = stubApi('OWNER');
    api.mockResolvedValueOnce(
      ok({
        id: 'e-1',
        nombre: 'X',
        slug: 'x-y',
        owner: { nombre: 'A', email: 'a@b.c' },
        enlace: 'https://app/x',
        mailEnviado: true,
        venceEl: '2026-11-23',
      }),
    );
    const response = toResponse(await runRoute(newBusinessAction, {
      request: new Request('http://app.test/es/platform-admin/negocios/nuevo', {
        method: 'POST',
        body: formBody([
          ['nombre', 'Xy Negocio'],
          ['slug', 'x-y'],
          ['ownerNombre', 'A A'],
          ['ownerEmail', 'a@b.co'],
        ]),
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es' },
      context: {},
    }));
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/businesses');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({
      nombre: 'Xy Negocio',
      slug: 'x-y',
      ownerNombre: 'A A',
      ownerEmail: 'a@b.co',
      cobro: 'GRATIS',
    });
    await expect(response.json()).resolves.toMatchObject({ ok: true, created: { id: 'e-1' } });
    vi.unstubAllGlobals();
  });

  it('knows when creating Businesses is closed, and shows why (OR-B4-042)', async () => {
    const api = stubApi('OWNER');
    const motivo = 'Crear negocios está en pausa hasta activar la verificación en dos pasos (MFA).';
    api.mockResolvedValueOnce(ok({ permitido: false, motivo }));
    const loaded = toResponse(await runRoute(newBusinessLoader, {
      request: new Request('http://app.test/es/platform-admin/negocios/nuevo', {
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es' },
      context: {},
    }));
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/businesses/creation-status');
    await expect(loaded.json()).resolves.toEqual({ status: { permitido: false, motivo } });

    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: motivo }), { status: 423 }));
    const refused = toResponse(await runRoute(newBusinessAction, {
      request: new Request('http://app.test/es/platform-admin/negocios/nuevo', {
        method: 'POST',
        body: formBody([
          ['nombre', 'Xy Negocio'],
          ['slug', 'x-y'],
          ['ownerNombre', 'A A'],
          ['ownerEmail', 'a@b.co'],
        ]),
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es' },
      context: {},
    }));
    expect(refused.status).toBe(423);
    await expect(refused.json()).resolves.toEqual({ ok: false, message: motivo });
    vi.unstubAllGlobals();
  });
});
