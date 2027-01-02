import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action, branchChoice, loader, planName, planPrice, type PlanStatus } from '../app/routes/_business.panel.plan';

const status: PlanStatus = {
  disponible: true,
  plan: 'NEGOCIO',
  planDesde: '2026-12-01T00:00:00Z',
  pausada: false,
  diasDeGracia: 7,
  cobra: false,
  aviso: null,
  diasDePrueba: 14,
  conPrueba: false,
  planes: [
    { id: 'NEGOCIO', nombre: 'Negocio', precioMensual: 39000 },
    { id: 'CADENA', nombre: 'Cadena', precioMensual: 89000 },
    { id: 'HOLDING', nombre: 'Holding', precioMensual: null },
  ],
  suscripcion: null,
};

describe('Tu plan route (OR-B4-074)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async () =>
    (await toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/plan', { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es' },
      context: {},
    })).json());

  it('shows the plans, and says so when the role cannot see them', async () => {
    api.mockResolvedValueOnce(ok(status));
    expect((await load()).status.plan).toBe('NEGOCIO');
    expect(planName(status, 'CADENA')).toBe('Cadena');
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Solo el Owner' }), { status: 403 }));
    expect(await load()).toMatchObject({ status: null, denied: true });
  });

  it('subscribing sends the plan and email, and goes to Mercado Pago', async () => {
    api.mockResolvedValueOnce(ok({ url: 'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=pre-1' }));
    const response = await postTo(action, 'plan', [['intent', 'subscribe'], ['plan', 'CADENA'], ['email', 'dueno@example.test']]);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toContain('mercadopago.com.ar');
    const [url, init] = api.mock.calls[0];
    expect(url).toMatch(/\/suscripcion$/);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ plan: 'CADENA', email: 'dueno@example.test' });
  });

  it('shows the API’s words when it refuses', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Ya tenés un plan con débito automático.' }), { status: 409 }));
    const response = await postTo(action, 'plan', [['intent', 'subscribe'], ['plan', 'NEGOCIO'], ['email', 'a@b.test']]);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false, message: 'Ya tenés un plan con débito automático.' });
  });

  it('cancelling ends the debit', async () => {
    api.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const response = await postTo(action, 'plan', [['intent', 'cancel']]);
    expect(await response.json()).toMatchObject({ ok: true });
    expect(api.mock.calls[0][1]?.method).toBe('DELETE');
  });

  it('OR-B4-076: changing the plan says from when it applies', async () => {
    api.mockResolvedValueOnce(ok({ planSiguiente: 'CADENA', desde: '2027-02-01T03:00:00.000Z' }));
    const response = await postTo(action, 'plan', [['intent', 'change-plan'], ['plan', 'CADENA']]);
    expect(response.status).toBe(200);
    expect((await response.json()).message).toMatch(/rige desde/);
    const [url, init] = api.mock.calls[0];
    expect(url).toMatch(/\/suscripcion\/plan$/);
    expect(JSON.parse(String(init?.body))).toEqual({ plan: 'CADENA' });
  });

  it('SSD-SUC-001 §36.4: a smaller plan sends the branches that go on', async () => {
    api.mockResolvedValueOnce(ok({ planSiguiente: 'CADENA', desde: '2027-02-01T03:00:00.000Z' }));
    await postTo(action, 'plan', [['intent', 'change-plan'], ['plan', 'CADENA'], ['sucursal', 's2'], ['sucursal', 's4']]);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ plan: 'CADENA', sucursales: ['s2', 's4'] });
  });

  it('SSD-SUC-001 §36.4: asks which ones only when they do not fit', () => {
    const branch = (id: string, principal = false) => ({ id, nombre: id, principal, elegida: false });
    const four = {
      ...status,
      plan: 'FRANQUICIA' as const,
      planes: [
        { id: 'NEGOCIO' as const, nombre: 'Negocio', precioMensual: 39000, locales: 1 },
        { id: 'CADENA' as const, nombre: 'Cadena', precioMensual: 89000, locales: 3 },
        { id: 'FRANQUICIA' as const, nombre: 'Franquicia', precioMensual: 499000, locales: 10 },
      ],
      sucursales: [branch('Casa central', true), branch('s2'), branch('s3'), branch('s4')],
    };
    expect(branchChoice(four, 'CADENA')).toMatchObject({ main: 'Casa central', room: 2 });
    expect(branchChoice(four, 'CADENA')?.others.map((b) => b.id)).toEqual(['s2', 's3', 's4']);
    expect(branchChoice(four, 'NEGOCIO')?.room).toBe(0);
    expect(branchChoice(four, 'FRANQUICIA')).toBeNull();
    expect(branchChoice({ ...four, sucursales: four.sucursales.slice(0, 3) }, 'CADENA')).toBeNull();
    expect(branchChoice(status, 'CADENA')).toBeNull();
  });

  it('OR-B4-076: prices show Wapsell’s share', () => {
    expect(planPrice({ id: 'NEGOCIO', nombre: 'Negocio', precioMensual: 39000, precioConGratificacion: 0 })).toMatch(/^bonificado/);
    expect(planPrice({ id: 'NEGOCIO', nombre: 'Negocio', precioMensual: 39000, precioConGratificacion: 19500 })).toMatch(/de /);
    expect(planPrice({ id: 'NEGOCIO', nombre: 'Negocio', precioMensual: 39000 })).not.toMatch(/de /);
    expect(planPrice({ id: 'HOLDING', nombre: 'Holding', precioMensual: null })).toBe('a consultar con Wapsell');
  });
});
