import { runRoute, toResponse } from "./helpers/route";
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitSession, getSession } from '../app/services/auth.server';
import { action as orderAction, loader as orderLoader } from '../app/routes/_business.panel.pedidos_.$id';
import { loader as ordersLoader } from '../app/routes/_business.panel.pedidos';
import { formatMoney, orderState } from '../app/utils/format';

// Business panel "Pedidos", wired to GET /pedidos, GET /pedidos/:id,
// PATCH /pedidos/:id/estado (ORDER_CONFIRM) and POST /pedidos/:id/cancel (ORDER_CANCEL).
async function authedRequest(url: string, init: RequestInit = {}) {
  const session = await getSession();
  session.set('jwt', 'jwt-token');
  const cookie = (await commitSession(session)).split(';')[0];
  return new Request(url, { ...init, headers: { ...(init.headers ?? {}), Cookie: cookie } });
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('orders routes', () => {
  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    // First call of every loader/action validates the session (GET /auth/me).
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok({ id: 'u-1' })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists orders filtered by an allowed state only', async () => {
    const recent = new Date().toISOString();
    const orders = [
      { id: 'o-1', estado: 'RECIBIDO', total: '100', createdAt: recent, canalOrigen: 'web' },
      { id: 'o-2', estado: 'ENTREGADO', total: '50', createdAt: recent, canalOrigen: 'messaging' },
    ];
    vi.mocked(fetch).mockResolvedValueOnce(ok(orders)).mockResolvedValueOnce(ok([{ id: 't-1' }, { id: 't-2' }]));
    const response = toResponse(await runRoute(ordersLoader, {
      request: await authedRequest('http://app.test/panel/pedidos?estado=RECIBIDO'),
      params: { lang: 'es' },
      context: {},
    }));
    const body = await response.json();
    expect(body.page.rows.map((o: { id: string }) => o.id)).toEqual(['o-1']);
    expect(body.kpis).toMatchObject({ today: 2, toConfirm: 1, soldToday: 150 });
    expect(body.channels).toEqual(['messaging', 'web']);
    // The whole list comes from the API; the page filters it.
    expect(vi.mocked(fetch).mock.calls[1][0]).toBe('http://api.test/pedidos');
    // D-PAY-24: the transfers waiting for the team, for the notice that leads to them.
    expect(vi.mocked(fetch).mock.calls[2][0]).toBe('http://api.test/cobros/transferencias');
    expect(body.transfers).toBe(2);

    vi.mocked(fetch)
      .mockResolvedValueOnce(ok({ id: 'u-1' }))
      .mockResolvedValueOnce(ok(orders))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    const unknown = toResponse(await runRoute(ordersLoader, {
      request: await authedRequest('http://app.test/panel/pedidos?estado=DROP%20TABLE'),
      params: { lang: 'es' },
      context: {},
    }));
    const all = await unknown.json();
    expect(all.filters.estado).toBe('');
    expect(all.page.total).toBe(2);
    expect(vi.mocked(fetch).mock.calls[4][0]).toBe('http://api.test/pedidos');
    // A role that cannot read the transfers sees no notice.
    expect(all.transfers).toBe(0);
  });

  it('confirms an order with PATCH /estado and the bearer token', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'o-1', estado: 'CONFIRMADO' }));
    const response = toResponse(await runRoute(orderAction, {
      request: await authedRequest('http://app.test/panel/pedidos/o-1', {
        method: 'POST',
        body: new URLSearchParams({ intent: 'confirm' }),
      }),
      params: { lang: 'es', id: 'o-1' },
      context: {},
    }));
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    const [url, init] = vi.mocked(fetch).mock.calls[1] as [string, RequestInit];
    expect(url).toBe('http://api.test/pedidos/o-1/estado');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe(JSON.stringify({ estado: 'CONFIRMADO' }));
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-token');
  });

  it('shows the API reason when the role cannot cancel (ORDER_CANCEL)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Requiere ORDER_CANCEL' }), { status: 403 }),
    );
    const response = toResponse(await runRoute(orderAction, {
      request: await authedRequest('http://app.test/panel/pedidos/o-1', {
        method: 'POST',
        body: new URLSearchParams({ intent: 'cancel', motivo: 'sin stock' }),
      }),
      params: { lang: 'es', id: 'o-1' },
      context: {},
    }));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ ok: false, message: 'Requiere ORDER_CANCEL' });
    expect(JSON.parse(String((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body))).toEqual({ motivo: 'sin stock' });
  });

  it('loads the order with its history, read from the audit trail (D-ORD-06)', async () => {
    const steps = [{ estado: 'RECIBIDO', desde: null, fecha: new Date().toISOString(), nombre: 'Entró el pedido', motivo: null, persona: null }];
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'o-1', estado: 'RECIBIDO' })).mockResolvedValueOnce(ok(steps));
    const body = await toResponse(
      await runRoute(orderLoader, { request: await authedRequest('http://app.test/panel/pedidos/o-1'), params: { lang: 'es', id: 'o-1' }, context: {} }),
    ).json();
    expect(body.history).toEqual(steps);
    expect(vi.mocked(fetch).mock.calls[2][0]).toBe('http://api.test/pedidos/o-1/historial');
  });

  it('turns a missing order into a 404', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 404 }));
    await expect(
      runRoute(orderLoader, {
        request: await authedRequest('http://app.test/panel/pedidos/nope'),
        params: { lang: 'es', id: 'nope' },
        context: {},
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('sends anonymous visitors to the login page and back', async () => {
    await expect(
      runRoute(
        ordersLoader,
        { request: new Request('http://app.test/panel/pedidos'), params: { lang: 'es' }, context: {} }
      ),
    ).rejects.toMatchObject({ status: 302 });
    try {
      await runRoute(
        ordersLoader,
        { request: new Request('http://app.test/panel/pedidos?estado=RECIBIDO'), params: { lang: 'es' }, context: {} }
      );
    } catch (response) {
      expect((response as Response).headers.get('Location')).toBe(
        `/es/auth/login?redirectTo=${encodeURIComponent('/panel/pedidos?estado=RECIBIDO')}`,
      );
    }
  });
});

describe('formatting', () => {
  it('formats API decimal strings as pesos and maps order states', () => {
    expect(formatMoney('6000')).toMatch(/6\.000/);
    expect(orderState('RECIBIDO')).toEqual({ label: 'Por confirmar', tone: 'warning' });
    expect(orderState('DESCONOCIDO')).toEqual({ label: 'DESCONOCIDO', tone: 'muted' });
  });
});
