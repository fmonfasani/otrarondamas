import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { navGroups } from '../app/components/panel/AppShell';
import { action as listAction, loader as listLoader } from '../app/routes/_business.panel.campanas';
import { action as detailAction, loader as detailLoader } from '../app/routes/_business.panel.campanas_.$id';
import { loader as mineLoader } from '../app/routes/_customer.cuenta_.red_.colaboraciones';
import { action as oneAction, loader as oneLoader } from '../app/routes/_customer.cuenta_.red_.colaboraciones_.$id';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { agreementState, type Agreement, deliverablesOf, endText, extensionRange, feeText, nextDeadline, shortDays, termsOf } from '../app/utils/colaboraciones';

const terms = { version: 1, desde: '2027-02-01', hasta: '2027-02-28', honorarioTipo: 'FIJO', honorarioMonto: '50000.00', honorarioPorcentaje: null, notas: null, autor: 'COMERCIO', createdAt: '2027-01-02T12:00:00Z' };
const agreement = (over: Partial<Agreement> = {}): Agreement => ({
  id: 'a-1', estado: 'PROPUESTO', version: 1, turno: 'CREADOR', canceladoPor: null, motivoCodigo: null, motivoTexto: null, terminos: terms, versiones: [terms], entregables: [], ...over,
});
const deliverable = (estado: string, fechaLimite: string) => ({ id: fechaLimite, tipo: 'POST', descripcion: 'x', fechaLimite, extensiones: 0, estado, evidenciaUrl: null, comentarioRevision: null, enviadoAt: null, tarde: false });
const bodyOf = (call: [string, RequestInit?]) => JSON.parse(String(call[1]?.body)) as unknown;

describe('SSD-COL-001 — ayudas de Colaboraciones', () => {
  it('says whose turn it is to whoever looks', () => {
    expect(agreementState(agreement(), 'CREADOR').label).toBe('Te toca responder');
    expect(agreementState(agreement(), 'COMERCIO').label).toBe('Espera al creador');
    expect(agreementState(agreement({ estado: 'EN_CURSO' }), 'COMERCIO').label).toBe('En curso');
  });

  it('writes the fee and why it ended', () => {
    expect(feeText(terms)).toMatch(/50\.000/);
    expect(feeText({ honorarioTipo: 'MIXTO', honorarioMonto: '1000.00', honorarioPorcentaje: '7.50' })).toMatch(/1\.000.* \+ 7,5% por venta/);
    expect(feeText({ honorarioTipo: 'A_CONVENIR', honorarioMonto: null, honorarioPorcentaje: null })).toBe('A convenir');
    const cancelled = agreement({ estado: 'CANCELADO', canceladoPor: 'CREADOR', motivoCodigo: 'OTRO', motivoTexto: 'Me mudo.' });
    expect(endText(cancelled, 'COMERCIO')).toBe('Lo canceló el creador: Me mudo.');
    expect(endText(cancelled, 'CREADOR')).toBe('Lo cancelaste vos: Me mudo.');
    expect(endText(agreement(), 'CREADOR')).toBeNull();
  });

  it('reads the terms as Argentines type them and sends only the fee that goes', () => {
    const form = (pairs: Array<[string, string]>) => {
      const f = new FormData();
      for (const [k, v] of pairs) f.append(k, v);
      return f;
    };
    const days: Array<[string, string]> = [['desde', '2027-02-01'], ['hasta', '2027-02-10']];
    expect(termsOf(form([...days, ['honorarioTipo', 'FIJO'], ['honorarioMonto', '$ 15.000,5'], ['honorarioPorcentaje', '10']]))).toEqual({
      desde: '2027-02-01', hasta: '2027-02-10', honorarioTipo: 'FIJO', honorarioMonto: '15000.50', honorarioPorcentaje: undefined, notas: undefined,
    });
    expect(termsOf(form([...days, ['honorarioTipo', 'POR_VENTA'], ['honorarioPorcentaje', 'diez']])).honorarioPorcentaje).toBe('diez');
    expect(deliverablesOf(form([['tipo', 'POST'], ['descripcion', ' uno '], ['fechaLimite', '2027-02-05'], ['tipo', 'VIDEO'], ['descripcion', 'dos'], ['fechaLimite', '2027-02-06']]))).toEqual([
      { tipo: 'POST', descripcion: 'uno', fechaLimite: '2027-02-05' },
      { tipo: 'VIDEO', descripcion: 'dos', fechaLimite: '2027-02-06' },
    ]);
  });

  it('shortens the days for a table', () => {
    expect(shortDays({ desde: '2027-01-08', hasta: '2027-02-11' })).toBe('08/01 al 11/02/2027');
    expect(shortDays({ desde: '2026-12-23', hasta: '2027-02-11' })).toBe('23/12/2026 al 11/02/2027');
  });

  it('knows the next deadline and how far one can be extended', () => {
    const entregables = [deliverable('APROBADO', '2027-02-02'), deliverable('PENDIENTE', '2027-02-20'), deliverable('CAMBIOS_PEDIDOS', '2027-02-09')];
    expect(nextDeadline(agreement({ estado: 'EN_CURSO', entregables }))).toBe('2027-02-09');
    expect(nextDeadline(agreement({ estado: 'CANCELADO', entregables }))).toBeNull();
    expect(extensionRange('2027-01-15')).toEqual({ min: '2027-01-15', max: '2027-02-14' });
  });

  it('shows the tab to who may see campaigns', () => {
    const tab = (viewer: Parameters<typeof navGroups>[1]) => navGroups('es', viewer).some((g) => g.tabs.some((t) => t.to.endsWith('/campanas')));
    expect(['OWNER', 'ADMIN', 'VENDEDOR'].map(tab)).toEqual([true, true, false]);
    expect(tab({ rol: 'VENDEDOR', rolNegocio: { id: 'r', nombre: 'Encargado' }, permisosRol: ['CAMPAIGNS_VIEW'] })).toBe(true);
  });
});

describe('SSD-COL-001 — panel', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => { api = stubApi(); });
  afterEach(() => vi.unstubAllGlobals());

  const get = async (loader: Parameters<typeof runRoute>[0], path: string, params: Record<string, string> = {}) =>
    toResponse(await runRoute(loader, { request: new Request(`http://app.test/panel/${path}`, { headers: { Cookie: await sessionCookie() } }), params, context: {} }));
  const post = async (pairs: Array<[string, string]>) =>
    toResponse(await runRoute(detailAction, { request: new Request('http://app.test/panel/campanas/c-1', { method: 'POST', body: formBody(pairs), headers: { Cookie: await sessionCookie() } }), params: { id: 'c-1' }, context: {} }));

  it('asks for the filters it knows, and survives without the API', async () => {
    api.mockResolvedValueOnce(ok({ total: 0, pagina: 2, porPagina: 20, resumen: {}, campanas: [] }));
    await get(listLoader, 'campanas?q=otoño&estado=INVENTADO&pagina=2');
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/campanas?page=2&q=oto%C3%B1o');
    api.mockResolvedValueOnce(new Response('{}', { status: 403 }));
    expect(await (await get(listLoader, 'campanas')).json()).toMatchObject({ failed: true, summary: null });
  });

  it('saves a campaign and opens it; if it does not open it stays as a draft', async () => {
    const pairs: Array<[string, string]> = [['nombre', 'Otoño'], ['objetivo', ''], ['desde', '2027-02-01'], ['hasta', '2027-02-28'], ['intent', 'abrir']];
    api.mockResolvedValueOnce(ok({ id: 'c-1' })).mockResolvedValueOnce(ok({ id: 'c-1' }));
    expect((await postTo(listAction, 'campanas', pairs)).headers.get('Location')).toBe('/panel/campanas/c-1?listo=abierta');
    expect(bodyOf(api.mock.calls[0])).toEqual({ nombre: 'Otoño', desde: '2027-02-01', hasta: '2027-02-28' });
    api.mockResolvedValueOnce(ok({ id: 'c-1' })).mockResolvedValueOnce(new Response('{}', { status: 409 }));
    expect((await postTo(listAction, 'campanas', pairs)).headers.get('Location')).toBe('/panel/campanas/c-1?listo=creada');
  });

  it('an id that is not one is a 404', async () => {
    api.mockResolvedValueOnce(new Response('{"message":"uuid"}', { status: 400 }));
    await expect(get(detailLoader, 'campanas/x', { id: 'x' })).rejects.toMatchObject({ status: 404 });
  });

  it('proposes, answers on the version it saw, and reviews', async () => {
    api.mockResolvedValueOnce(ok({ id: 'a-9' }));
    const sent = await post([['intent', 'proponer'], ['creadorAlias', '@juana'], ['desde', '2027-02-01'], ['hasta', '2027-02-10'], ['honorarioTipo', 'A_CONVENIR'], ['tipo', 'POST'], ['descripcion', 'Un posteo'], ['fechaLimite', '2027-02-05']]);
    expect(sent.headers.get('Location')).toBe('/panel/campanas/c-1?a=a-9&listo=propuesta');
    api.mockResolvedValueOnce(ok({ estado: 'ACEPTADO' }));
    await post([['intent', 'aceptar'], ['id', 'a-9'], ['version', '2']]);
    expect(api.mock.calls[1][0]).toBe('http://api.test/red/acuerdos/a-9/aceptar');
    expect(bodyOf(api.mock.calls[1])).toEqual({ expectedVersion: 2 });
    api.mockResolvedValueOnce(ok({ estado: 'CUMPLIDO' }));
    expect(await (await post([['intent', 'aprobar'], ['id', 'd-1']])).json()).toEqual({ ok: true, message: 'Aprobaste todo: el acuerdo quedó cumplido.' });
    api.mockResolvedValueOnce(new Response('{"message":"La propuesta cambió. Revisala de nuevo."}', { status: 409 }));
    expect(await (await post([['intent', 'aceptar'], ['id', 'a-9'], ['version', '1']])).json()).toEqual({ ok: false, message: 'La propuesta cambió. Revisala de nuevo.' });
    expect((await post([['intent', 'constructor']])).status).toBe(400);
    expect(api).toHaveBeenCalledTimes(4);
  });
});

describe('SSD-COL-001 — App Cliente', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => { api = stubApi(); });
  afterEach(() => vi.unstubAllGlobals());

  const visit = async (loader: Parameters<typeof runRoute>[0], path: string, signedIn = true, body?: URLSearchParams) => {
    const headers: Record<string, string> = signedIn ? { Cookie: (await buyerSignInCookie(new Request('http://app.test/'), { accessToken: 'buyer-jwt', comprador: { nombre: 'Juana', email: 'j@x.test' } })).split(';')[0] } : {};
    return toResponse(await runRoute(loader, { request: new Request(`http://app.test${path}`, { headers, ...(body ? { method: 'POST', body } : {}) }), params: { id: 'a-1' }, context: {} }));
  };

  it('asks to sign in, and comes back to where they were going', async () => {
    expect((await visit(oneLoader, '/cuenta/red/colaboraciones/a-1', false)).headers.get('Location')).toBe('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fcolaboraciones%2Fa-1');
  });

  it('opens on what waits for an answer; without any, on the rest', async () => {
    api.mockResolvedValueOnce(ok([agreement({ id: 'x', estado: 'EN_CURSO' }), agreement()]));
    expect(await (await visit(mineLoader, '/cuenta/red/colaboraciones')).json()).toMatchObject({ ver: 'propuestas', waiting: 1, rows: [{ id: 'a-1' }] });
    api.mockResolvedValueOnce(ok([agreement({ turno: 'COMERCIO' })]));
    expect(await (await visit(mineLoader, '/cuenta/red/colaboraciones')).json()).toMatchObject({ ver: 'todas', waiting: 0, rows: [{ id: 'a-1' }] });
  });

  it('accepts the version it saw and sends a link', async () => {
    api.mockResolvedValueOnce(ok({}));
    await visit(oneAction, '/cuenta/red/colaboraciones/a-1', true, formBody([['intent', 'aceptar'], ['version', '3']]));
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/creador/colaboraciones/a-1/aceptar');
    expect(bodyOf(api.mock.calls[0])).toEqual({ expectedVersion: 3 });
    api.mockResolvedValueOnce(new Response('{"message":"Pegá el link de tu publicación (https)."}', { status: 400 }));
    const bad = await visit(oneAction, '/cuenta/red/colaboraciones/a-1', true, formBody([['intent', 'enviar'], ['entregable', 'd-1'], ['evidenciaUrl', 'x']]));
    expect(api.mock.calls[1][0]).toBe('http://api.test/red/creador/entregables/d-1/enviar');
    expect(await bad.json()).toEqual({ ok: false, message: 'Pegá el link de tu publicación (https).' });
  });
});
