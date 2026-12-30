import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { formBody, ok, postTo, runRoute, stubApi, toResponse } from './helpers/route';
import { action as storeAction } from '../app/routes/_customer.tienda_.$slug';
import { afterSignIn } from '../app/routes/_customer.tienda_.$slug_.cuenta';
import { action as transferAction, loader as transferLoader } from '../app/routes/_customer.tienda_.$slug_.transferencia.$checkoutId';
import { action as panelAction, loader as panelLoader } from '../app/routes/_business.panel.pedidos_.transferencias';
import { action as boardAction, loader as boardLoader } from '../app/routes/_business.panel.pedidos_.vivo';
import { paymentText } from '../app/components/tiendas/StoreProfile';
import { signInCookie } from '../app/services/customer-session.server';
import {
  amountToTransfer,
  cbuText,
  checkoutToTransfer,
  minutesLeft,
  paymentMethodOf,
  paymentMethods,
  receiptProblem,
  transferStep,
  type CheckoutStatus,
} from '../app/utils/transferencia';

const ID = '0b7c2f3e-1d4a-4c5b-9e8f-112233445566';
const CBU = '2850590940090418135201';
const NOW = Date.parse('2026-12-30T12:00:00Z');
const inMinutes = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const account = { alias: 'tienda.prueba', cbu: CBU, titular: 'Tienda SRL' };

const checkout = (overrides: Partial<CheckoutStatus> = {}): CheckoutStatus => ({
  id: ID,
  estado: 'PENDIENTE',
  medioPago: 'transferencia',
  total: '12000',
  costoEnvio: '2500',
  venceAt: inMinutes(20),
  confirmarAntes: null,
  avisadaAt: null,
  referencia: null,
  conComprobante: false,
  pedidoId: null,
  cuenta: account,
  ...overrides,
});

describe('pago por transferencia: reglas de la pantalla (D-PAY-22..26)', () => {
  it('offers the ways the store takes, Mercado Pago first', () => {
    expect(paymentMethods({ pagosOnline: true, transferencia: true })).toEqual(['MERCADOPAGO', 'transferencia']);
    expect(paymentMethods({ transferencia: true })).toEqual(['transferencia']);
    expect(paymentMethods({})).toEqual([]);
    expect(paymentMethodOf('transferencia')).toBe('transferencia');
    expect(paymentMethodOf('otra cosa')).toBe('MERCADOPAGO');
    expect(paymentText({ pagosOnline: true, transferencia: true })).toBe('Online con Mercado Pago o por transferencia');
    expect(paymentText({ transferencia: true })).toBe('Por transferencia bancaria');
    expect(paymentText({})).toBe('Se coordina con la tienda');
  });

  it('shows the account while the customer must pay, then waits, then ends', () => {
    expect(transferStep(checkout(), NOW)).toEqual({ kind: 'pagar', cuenta: account, minutos: 20 });
    expect(transferStep(checkout({ venceAt: inMinutes(-1) }), NOW)).toEqual({ kind: 'vencido' });
    expect(transferStep(checkout({ estado: 'ESPERA_TRANSFERENCIA', cuenta: null, confirmarAntes: inMinutes(29.5) }), NOW)).toEqual({
      kind: 'esperando',
      minutos: 30,
    });
    expect(transferStep(checkout({ estado: 'ESPERA_TRANSFERENCIA', cuenta: null, confirmarAntes: inMinutes(-1) }), NOW)).toEqual({ kind: 'vencido' });
    expect(transferStep(checkout({ estado: 'PAGADO', cuenta: null, pedidoId: 'p-1' }), NOW)).toEqual({ kind: 'pagado', pedidoId: 'p-1' });
    expect(transferStep(checkout({ estado: 'TRANSFERENCIA_RECHAZADA', cuenta: null }), NOW)).toEqual({ kind: 'rechazada' });
    expect(transferStep(checkout({ medioPago: 'MERCADOPAGO' }), NOW)).toEqual({ kind: 'mercadopago' });
  });

  it('adds the delivery to the amount and prints the CBU in its two blocks', () => {
    expect(amountToTransfer(checkout())).toBe(14500);
    expect(cbuText(CBU)).toBe('28505909 40090418135201');
    expect(minutesLeft(null, NOW)).toBe(0);
  });

  it('accepts only a photo up to 5 MB as receipt, and none at all', () => {
    expect(receiptProblem(null)).toBeNull();
    expect(receiptProblem(new File([new Uint8Array(10)], 'c.png', { type: 'image/png' }))).toBeNull();
    expect(receiptProblem(new File(['%PDF'], 'c.pdf', { type: 'application/pdf' }))).toContain('foto');
    expect(receiptProblem(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'c.jpg', { type: 'image/jpeg' }))).toContain('5 MB');
  });

  it('comes back to the transfer page after signing in, and only with a checkout id', () => {
    expect(checkoutToTransfer(`transferencia:${ID}`)).toBe(ID);
    expect(checkoutToTransfer('transferencia:https://evil.test')).toBeNull();
    expect(afterSignIn('demo', `transferencia:${ID}`)).toBe(`/tienda/demo/transferencia/${ID}`);
  });
});

describe('pago por transferencia en la tienda', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;
  const login = { accessToken: 'customer-jwt', cliente: { nombre: 'Ana', email: 'ana@test' } };

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)));
  });
  afterEach(() => vi.unstubAllGlobals());

  const cookie = async () => (await signInCookie(new Request('http://app.test/'), 'demo', login)).split(';')[0];
  const run = async (handler: (args: ActionFunctionArgs | LoaderFunctionArgs) => unknown, request: Request, params: Record<string, string>) =>
    toResponse(await runRoute(handler as never, { request, params, context: {} }));

  it('closes the cart to pay by transfer and goes to the transfer page, not to Mercado Pago', async () => {
    api
      .mockResolvedValueOnce(ok({ checkoutId: ID, total: '12000', costoEnvio: '0' }))
      .mockResolvedValueOnce(ok({ id: 'cart-1', CartItem: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const response = await run(
      storeAction,
      new Request('http://app.test/tienda/demo', {
        method: 'POST',
        body: formBody([['intent', 'order'], ['items', '[{"productoId":"p","cantidad":2}]'], ['medio', 'transferencia']]),
        headers: { Cookie: await cookie() },
      }),
      { slug: 'demo' },
    );
    await expect(response.json()).resolves.toMatchObject({ ok: true, pagar: `/tienda/demo/transferencia/${ID}` });
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ items: [{ productoId: 'p', cantidad: 2 }], medio: 'transferencia' });
  });

  it('asks a visitor to sign in and come back to the transfer page', async () => {
    const response = await run(transferLoader, new Request(`http://app.test/tienda/demo/transferencia/${ID}`), { slug: 'demo', checkoutId: ID });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(`/tienda/demo/cuenta?volver=transferencia:${ID}`);
    expect(api).not.toHaveBeenCalled();
  });

  it('shows the account with a QR of the alias', async () => {
    api.mockImplementation(async (url) =>
      url.endsWith('/mis-checkouts/' + ID) ? ok(checkout()) : ok({ nombre: 'Demo', slug: 'demo' }),
    );
    const response = await run(
      transferLoader,
      new Request(`http://app.test/tienda/demo/transferencia/${ID}`, { headers: { Cookie: await cookie() } }),
      { slug: 'demo', checkoutId: ID },
    );
    const body = await response.json();
    expect(body.checkout.cuenta).toEqual(account);
    expect(body.qr).toMatch(/^data:image\/png;base64,/);
  });

  it('tells the store «Ya transferí» with the operation number and the receipt photo', async () => {
    api.mockResolvedValueOnce(ok({ estado: 'ESPERA_TRANSFERENCIA', confirmarAntes: inMinutes(30) }));
    const form = new FormData();
    form.append('referencia', '  OP-123  ');
    form.append('comprobante', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'comprobante.png', { type: 'image/png' }));
    const response = await run(
      transferAction,
      new Request(`http://app.test/tienda/demo/transferencia/${ID}`, { method: 'POST', body: form, headers: { Cookie: await cookie() } }),
      { slug: 'demo', checkoutId: ID },
    );
    await expect(response.json()).resolves.toEqual({ ok: true, message: '' });
    expect(api.mock.calls[0][0]).toBe(`http://api.test/demo/tienda/mis-checkouts/${ID}/transferencia`);
    const sent = api.mock.calls[0][1]?.body as FormData;
    expect(sent.get('referencia')).toBe('OP-123');
    expect((sent.get('comprobante') as File).name).toBe('comprobante.png');
  });

  it('refuses a receipt that is not a photo without calling the API', async () => {
    const form = new FormData();
    form.append('comprobante', new File(['%PDF-1.4'], 'c.pdf', { type: 'application/pdf' }));
    const response = await run(
      transferAction,
      new Request(`http://app.test/tienda/demo/transferencia/${ID}`, { method: 'POST', body: form, headers: { Cookie: await cookie() } }),
      { slug: 'demo', checkoutId: ID },
    );
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('passes on what the API says when the stock is gone', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Ya no queda stock de «Yerba» para tu pedido. No transfieras: armá el pedido de nuevo.' }), { status: 409 }));
    const response = await run(
      transferAction,
      new Request(`http://app.test/tienda/demo/transferencia/${ID}`, { method: 'POST', body: new FormData(), headers: { Cookie: await cookie() } }),
      { slug: 'demo', checkoutId: ID },
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: expect.stringContaining('No transfieras') });
  });
});

describe('Pedidos › Transferencias (panel)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists the transfers waiting, and tells a role that cannot see orders', async () => {
    const { sessionCookie } = await import('./helpers/route');
    const load = async () =>
      toResponse(await runRoute(panelLoader as never, {
        request: new Request('http://app.test/panel/pedidos/transferencias', { headers: { Cookie: await sessionCookie() } }),
        params: { lang: 'es' },
        context: {},
      }));
    api.mockResolvedValueOnce(ok([{ id: ID, cliente: 'Ana', monto: 14500 }]));
    await expect((await load()).json()).resolves.toMatchObject({ transfers: [{ cliente: 'Ana' }], denied: false });
    expect(api.mock.calls[0][0]).toBe('http://api.test/cobros/transferencias');
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    await expect((await load()).json()).resolves.toMatchObject({ transfers: [], denied: true });
  });

  it('«Me llegó» confirms it and says the order came in paid and accepted', async () => {
    api.mockResolvedValueOnce(ok({ pedidoId: 'p-1', numero: 7, aceptado: true }));
    const response = await postTo(panelAction, 'pedidos/transferencias', [['intent', 'confirmar'], ['id', ID]]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, message: 'Listo: El pedido N° 7 entró pagado y aceptado.', pedidoId: 'p-1' });
    expect(api.mock.calls[0]).toEqual([`http://api.test/cobros/transferencias/${ID}/confirmar`, expect.objectContaining({ method: 'POST' })]);
  });

  it('«No me llegó» closes it, and a late answer gets the API message', async () => {
    api.mockResolvedValueOnce(ok({ id: ID, estado: 'TRANSFERENCIA_RECHAZADA' }));
    const rejected = await postTo(panelAction, 'pedidos/transferencias', [['intent', 'rechazar'], ['id', ID]]);
    await expect(rejected.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0][0]).toBe(`http://api.test/cobros/transferencias/${ID}/rechazar`);
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Esta transferencia ya no está esperando.' }), { status: 409 }));
    const late = await postTo(panelAction, 'pedidos/transferencias', [['intent', 'confirmar'], ['id', ID]]);
    expect(late.status).toBe(409);
  });

  it('never sends an id that is not a checkout to the API', async () => {
    const response = await postTo(panelAction, 'pedidos/transferencias', [['intent', 'confirmar'], ['id', '../negocio']]);
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });
});

describe('Pedidos en vivo — transferencias para confirmar (D-PAY-24)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('brings the transfers waiting next to the orders, and none to a role that cannot see them', async () => {
    const { sessionCookie } = await import('./helpers/route');
    const load = async () =>
      toResponse(await runRoute(boardLoader as never, {
        request: new Request('http://app.test/panel/pedidos/vivo', { headers: { Cookie: await sessionCookie() } }),
        params: { lang: 'es' },
        context: {},
      }));
    let transfers: Response = ok([{ id: ID, cliente: 'Ana', monto: 14500 }]);
    api.mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith('/cobros/transferencias')
          ? transfers
          : url.endsWith('/pedidos/tablero')
            ? ok({ pausadoHasta: null, pedidos: [] })
            : ok([]),
      ),
    );
    await expect((await load()).json()).resolves.toMatchObject({ transfers: [{ id: ID, cliente: 'Ana' }] });
    transfers = new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 });
    await expect((await load()).json()).resolves.toMatchObject({ transfers: [], error: null });
  });

  it('answers a transfer from the board, as from Transferencias', async () => {
    api.mockResolvedValueOnce(ok({ pedidoId: 'p-1', numero: 7, aceptado: true }));
    const response = await postTo(boardAction, 'pedidos/vivo', [['intent', 'confirmar'], ['id', ID]]);
    await expect(response.json()).resolves.toEqual({ ok: true, message: 'Listo: El pedido N° 7 entró pagado y aceptado.' });
    expect(api.mock.calls[0][0]).toBe(`http://api.test/cobros/transferencias/${ID}/confirmar`);
    api.mockResolvedValueOnce(ok({ id: ID, estado: 'TRANSFERENCIA_RECHAZADA' }));
    await postTo(boardAction, 'pedidos/vivo', [['intent', 'rechazar'], ['id', ID]]);
    expect(api.mock.calls[1][0]).toBe(`http://api.test/cobros/transferencias/${ID}/rechazar`);
    const bad = await postTo(boardAction, 'pedidos/vivo', [['intent', 'rechazar'], ['id', 'x/../y']]);
    expect(bad.status).toBe(400);
    expect(api).toHaveBeenCalledTimes(2);
  });
});
