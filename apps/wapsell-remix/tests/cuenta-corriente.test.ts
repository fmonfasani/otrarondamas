import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action, loader } from '../app/routes/_business.panel.clientes_.cuenta-corriente';
import { action as salesAction } from '../app/routes/_business.panel.ventas';
import { collectionFrom, formatDay, priorDebtFrom, searchDebtors, sinceText } from '../app/utils/cuenta-corriente';
import { laterPaymentFrom } from '../app/utils/sales';

const formOf = (pairs: Array<[string, string]>) => {
  const form = new FormData();
  for (const [k, v] of pairs) form.append(k, v);
  return form;
};
const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body));

describe('current account helpers (OR-B4-081)', () => {
  it('says since when, without moving the day by a time zone', () => {
    expect(formatDay('2026-12-30')).toBe('30/12/2026');
    expect(sinceText('2026-12-31', '2026-12-31')).toBe('hoy');
    expect(sinceText('2026-12-30', '2026-12-31')).toBe('ayer');
    expect(sinceText('2026-11-30', '2026-12-31')).toBe('hace 31 días');
  });

  it('finds a debtor by name, accents or not, or by phone', () => {
    const rows = [
      { id: '1', nombre: 'José Pérez', telefono: '11 4444', deuda: '1', desde: '2026-12-30', cantidad: 1 },
      { id: '2', nombre: 'Ana', telefono: null, deuda: '1', desde: '2026-12-30', cantidad: 1 },
    ];
    expect(searchDebtors(rows, 'jose').map((r) => r.id)).toEqual(['1']);
    expect(searchDebtors(rows, '4444').map((r) => r.id)).toEqual(['1']);
    expect(searchDebtors(rows, '')).toHaveLength(2);
  });

  it('collects all or part, never more than what is owed', () => {
    expect(collectionFrom(formOf([['monto', '1.500'], ['medio', 'efectivo'], ['recibido', '2.000']]), 3000)).toEqual({ ok: true, medio: 'efectivo', monto: 1500, montoRecibido: 2000 });
    expect(collectionFrom(formOf([['monto', '3.000,01'], ['medio', 'efectivo']]), 3000)).toMatchObject({ ok: false });
    expect(collectionFrom(formOf([['monto', 'mil'], ['medio', 'efectivo']]), 3000)).toMatchObject({ ok: false });
    expect(collectionFrom(formOf([['monto', '100'], ['medio', 'transferencia']]), 3000)).toMatchObject({ ok: false });
  });

  it('writes a prior debt for a known customer or a new one', () => {
    expect(priorDebtFrom(formOf([['clienteId', 'c-1'], ['nombre', 'x'], ['monto', '2.500'], ['fecha', '2026-12-01']]))).toEqual({
      ok: true, clienteId: 'c-1', cliente: null, body: { monto: 2500, fecha: '2026-12-01' },
    });
    expect(priorDebtFrom(formOf([['nombre', ' Ana '], ['telefono', '11 5'], ['monto', '10'], ['nota', 'fiambre']]))).toEqual({
      ok: true, clienteId: null, cliente: { nombre: 'Ana', telefono: '11 5' }, body: { monto: 10, nota: 'fiambre' },
    });
    expect(priorDebtFrom(formOf([['monto', '10']]))).toMatchObject({ ok: false });
    expect(priorDebtFrom(formOf([['nombre', 'Ana'], ['monto', '0']]))).toMatchObject({ ok: false });
    expect(priorDebtFrom(formOf([['nombre', 'Ana'], ['monto', '5'], ['fecha', '2999-01-01']]))).toMatchObject({ ok: false });
  });

  it('«Lo paga después» needs a customer and may take part of the money now', () => {
    expect(laterPaymentFrom(formOf([]), 1000)).toMatchObject({ ok: false });
    expect(laterPaymentFrom(formOf([['clienteId', 'c']]), 1000)).toEqual({ ok: true, payment: null });
    expect(laterPaymentFrom(formOf([['clienteId', 'c'], ['adelanto', '400'], ['medioAdelanto', 'efectivo']]), 1000)).toEqual({
      ok: true, payment: { ok: true, medio: 'efectivo', monto: 400 },
    });
    expect(laterPaymentFrom(formOf([['clienteId', 'c'], ['adelanto', '1.000'], ['medioAdelanto', 'efectivo']]), 1000)).toMatchObject({ ok: false });
    expect(laterPaymentFrom(formOf([['clienteId', 'c'], ['adelanto', 'algo']]), 1000)).toMatchObject({ ok: false });
    expect(laterPaymentFrom(formOf([['clienteId', 'c'], ['adelanto', '400'], ['medioAdelanto', 'QR']]), 1000)).toMatchObject({ ok: false });
  });
});

describe('current account route', () => {
  let api: ReturnType<typeof stubApi>;
  const post = (pairs: Array<[string, string]>) => postTo(action, 'clientes/cuenta-corriente', pairs);
  const load = async (query = '') =>
    toResponse(await runRoute(loader, {
      request: new Request(`http://app.test/panel/clientes/cuenta-corriente${query}`, { headers: { Cookie: await sessionCookie() } }),
      params: {},
      context: {},
    }));
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists who owes, and the notice when the role has no access', async () => {
    const debtors = { total: '1500.00', clientes: [{ id: 'c-1', nombre: 'Ana', telefono: null, deuda: '1500.00', desde: '2026-12-29', cantidad: 2 }] };
    api.mockResolvedValueOnce(ok(debtors));
    await expect((await load()).json()).resolves.toMatchObject({ available: true, total: '1500.00', count: 1, oldest: '2026-12-29', rows: debtors.clientes });
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    await expect((await load()).json()).resolves.toMatchObject({ available: false });
  });

  it('collects and says the change and what is still owed', async () => {
    api.mockResolvedValueOnce(ok({ deuda: '3000.00', ventas: [], anteriores: [] }));
    api.mockResolvedValueOnce(ok({ cobrado: '1000.00', vuelto: '200.00', cuenta: { deuda: '2000.00', ventas: [], anteriores: [] } }));
    const response = await post([['intent', 'collect'], ['clienteId', 'c-1'], ['monto', '1.000'], ['medio', 'efectivo'], ['recibido', '1.200'], ['idempotencyKey', 'key-12345']]);
    expect(String(api.mock.calls[1][0])).toContain('/cuenta-corriente/c-1/cobros');
    expect(bodyOf(api.mock.calls[1])).toEqual({ idempotencyKey: 'key-12345', medio: 'efectivo', monto: 1000, montoRecibido: 1200 });
    const { ok: done, message } = await response.json();
    expect(done).toBe(true);
    expect(message).toMatch(/200.*vuelto.*Todavía debe.*2\.000/);
  });

  it('writes the debt of someone new: first the customer, then the debt', async () => {
    api.mockResolvedValueOnce(ok({ id: 'c-9' })).mockResolvedValueOnce(ok({ deuda: '500.00' }));
    const response = await post([['intent', 'add'], ['nombre', 'Ana'], ['monto', '500'], ['idempotencyKey', 'key-12345']]);
    expect(response.headers.get('Location')).toBe('/panel/clientes/cuenta-corriente?c=c-9&anotada=1');
    expect(bodyOf(api.mock.calls[0])).toEqual({ nombre: 'Ana' });
    expect(String(api.mock.calls[1][0])).toContain('/cuenta-corriente/c-9/deudas');
    expect(bodyOf(api.mock.calls[1])).toEqual({ monto: 500, idempotencyKey: 'key-12345' });
  });

  it('explains the API codes in plain words', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'DEUDA_CON_COBROS' }), { status: 409 }));
    const response = await post([['intent', 'void'], ['clienteId', 'c-1'], ['deudaId', 'd-1'], ['motivo', 'mal cargada']]);
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: expect.stringContaining('no se puede anular') });
  });
});

describe('selling with «Lo paga después»', () => {
  const items = '[{"productoId":"p-1","cantidad":2,"nombre":"Yerba"}]';
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('VENDEDOR');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates the sale with no payment, without asking for the cash register', async () => {
    api.mockResolvedValueOnce(ok({ total: '1000' })).mockResolvedValueOnce(ok({ id: 'v-1', total: '1000' }));
    const response = await postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['medio', 'despues'], ['clienteId', 'c-1']]);
    expect(response.headers.get('Location')).toBe('/panel/ventas/v-1?nueva=1');
    expect(bodyOf(api.mock.calls[0])).not.toHaveProperty('medioPago');
    expect(bodyOf(api.mock.calls[1])).toMatchObject({ clienteId: 'c-1', pagos: [] });
  });

  it('refuses it without a customer', async () => {
    api.mockResolvedValueOnce(ok({ total: '1000' }));
    const response = await postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['medio', 'despues']]);
    expect(response.status).toBe(400);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('takes part of the money now, in cash, with the register open', async () => {
    api.mockResolvedValueOnce(ok({ aperturaVigente: {} })).mockResolvedValueOnce(ok({ total: '1000' })).mockResolvedValueOnce(ok({ id: 'v-1', total: '1000' }));
    await postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['medio', 'despues'], ['clienteId', 'c-1'], ['adelanto', '300'], ['medioAdelanto', 'efectivo']]);
    expect(bodyOf(api.mock.calls[2])).toMatchObject({ pagos: [{ medio: 'efectivo', monto: 300 }] });
  });
});
