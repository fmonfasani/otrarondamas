import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action, loader } from '../app/routes/_business.panel.clientes_.cuenta-corriente';
import { action as accountAction, loader as accountLoader } from '../app/routes/_business.panel.clientes_.cuenta-corriente_.$clienteId';
import { action as salesAction, loader as salesLoader } from '../app/routes/_business.panel.ventas';
import { collectionFrom, creditDecisionFrom, creditText, formatDay, overCredit, planFrom, priorDebtFrom, searchDebtors, sinceText, type Credit } from '../app/utils/cuenta-corriente';
import { laterPaymentFrom, saleErrorMessage } from '../app/utils/sales';

const formOf = (pairs: Array<[string, string]>) => {
  const form = new FormData();
  for (const [k, v] of pairs) form.append(k, v);
  return form;
};
const rule = { motivo: 'BUEN_PAGADOR' as const, porcentaje: 90, disponible: '500.00' };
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
      { id: '1', nombre: 'José Pérez', telefono: '11 4444', deuda: '1', desde: '2026-12-30', cantidad: 1, ...rule },
      { id: '2', nombre: 'Ana', telefono: null, deuda: '1', desde: '2026-12-30', cantidad: 1, ...rule },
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
    const debtors = { total: '1500.00', reglas: true, clientes: [{ id: 'c-1', nombre: 'Ana', telefono: null, deuda: '1500.00', desde: '2026-12-29', cantidad: 2, ...rule }] };
    api.mockResolvedValueOnce(ok(debtors));
    await expect((await load()).json()).resolves.toMatchObject({ available: true, total: '1500.00', count: 1, oldest: '2026-12-29', rules: true, blocked: 0, list: { rows: debtors.clientes, total: 1 } });
    api.mockResolvedValueOnce(ok(debtors));
    await expect((await load('?paga=PAGA_POCO')).json()).resolves.toMatchObject({ count: 1, list: { rows: [] } });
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

describe('rules for selling on credit (OR-B4-082)', () => {
  const credit = (change: Partial<Credit>): Credit => ({ motivo: 'BUEN_PAGADOR', tope: '5000.00', disponible: '2000.00', aplica: true, ...change });

  it('says when a sale breaks the rule, and only then', () => {
    expect(overCredit(credit({}), 2000)).toBeNull();
    expect(overCredit(credit({}), 2000.01)).toMatch(/2\.000/);
    expect(overCredit(credit({ aplica: false }), 9999)).toBeNull();
    expect(overCredit(credit({ disponible: null }), 9999)).toBeNull();
    expect(overCredit(credit({ motivo: 'PAGA_POCO', disponible: '0.00' }), 1)).toMatch(/pague una parte/);
    expect(overCredit(credit({ motivo: 'SUSPENDIDO', disponible: '0.00' }), 1)).toMatch(/suspendida/);
    expect(creditText(credit({ motivo: 'PAGA_UNA_PARTE', tope: null, disponible: '0.00' }))).toMatch(/primero tiene que pagar/);
    expect(saleErrorMessage('FIADO_SUPERA_DISPONIBLE:2000.00')).toMatch(/2\.000/);
    expect(saleErrorMessage('FIADO_SUPERA_DISPONIBLE:0.00')).toMatch(/no puede llevar más/);
    expect(saleErrorMessage('FIADO_SUSPENDIDO')).toMatch(/suspendida/);
  });

  it('reads what was decided by hand', () => {
    expect(creditDecisionFrom(formOf([['decision', 'reglas']]))).toEqual({ ok: true, body: { suspendido: false, limite: null } });
    expect(creditDecisionFrom(formOf([['decision', 'suspender'], ['motivo', 'no paga']]))).toEqual({ ok: true, body: { suspendido: true, limite: null, motivo: 'no paga' } });
    expect(creditDecisionFrom(formOf([['decision', 'suspender']]))).toMatchObject({ ok: false });
    expect(creditDecisionFrom(formOf([['decision', 'tope'], ['limite', '15.000']]))).toEqual({ ok: true, body: { suspendido: false, limite: 15000 } });
    // Zero is a limit: never on credit. An empty box is not.
    expect(creditDecisionFrom(formOf([['decision', 'tope'], ['limite', '0']]))).toMatchObject({ ok: true, body: { limite: 0 } });
    expect(creditDecisionFrom(formOf([['decision', 'tope'], ['limite', '']]))).toMatchObject({ ok: false });
  });

  it('reads an agreement in installments, never over what is owed', () => {
    const form = (change: Record<string, string> = {}) =>
      formOf(Object.entries({ total: '9.000', cuotas: '3', frecuencia: 'SEMANAL', primerVencimiento: '2027-01-05', ...change }));
    expect(planFrom(form(), 9000, '2026-12-31')).toEqual({ ok: true, body: { total: 9000, cuotas: 3, frecuencia: 'SEMANAL', primerVencimiento: '2027-01-05' } });
    const wrongs: Array<Record<string, string>> = [{ total: '9.001' }, { cuotas: '0' }, { cuotas: '61' }, { cuotas: '1.5' }, { frecuencia: 'DIARIA' }, { primerVencimiento: '2026-12-30' }];
    for (const wrong of wrongs) {
      expect(planFrom(form(wrong), 9000, '2026-12-31')).toMatchObject({ ok: false });
    }
  });

  describe('routes', () => {
    let api: ReturnType<typeof stubApi>;
    beforeEach(() => {
      api = stubApi('OWNER');
    });
    afterEach(() => vi.unstubAllGlobals());
    const params = { clienteId: 'c-1' };
    const send = async (pairs: Array<[string, string]>) =>
      toResponse(await runRoute(accountAction, {
        request: new Request('http://app.test/panel/clientes/cuenta-corriente/c-1', { method: 'POST', body: new URLSearchParams(pairs), headers: { Cookie: await sessionCookie() } }),
        params,
        context: {},
      }));
    const read = async (loaderOf: typeof accountLoader | typeof salesLoader, path: string) =>
      toResponse(await runRoute(loaderOf, { request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }), params, context: {} }));

    it('turns the rules on', async () => {
      api.mockResolvedValueOnce(ok({ reglas: true }));
      const response = await postTo(action, 'clientes/cuenta-corriente', [['intent', 'rules'], ['reglas', 'si']]);
      expect(String(api.mock.calls[0][0])).toContain('/cuenta-corriente/configuracion');
      expect(api.mock.calls[0][1]?.method).toBe('PUT');
      expect(bodyOf(api.mock.calls[0])).toEqual({ reglas: true });
      await expect(response.json()).resolves.toMatchObject({ ok: true });
    });

    it('shows one account, by pages, or says there is none', async () => {
      const movimientos = Array.from({ length: 16 }, (_, i) => ({ tipo: 'VENTA', id: `v-${i}`, dia: '2026-12-01', numero: i, detalle: null, monto: '1.00', saldo: '1.00' }));
      api.mockResolvedValueOnce(ok({ cliente: { id: 'c-1', nombre: 'Ana', telefono: null }, deuda: '16.00', movimientos }));
      const page = await (await read(accountLoader, '/panel/clientes/cuenta-corriente/c-1?pagina=2')).json();
      expect(page).toMatchObject({ account: { deuda: '16.00' }, page: { total: 16, pages: 2, rows: [{ id: 'v-15' }] } });
      api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Cliente no encontrado' }), { status: 404 }));
      await expect((await read(accountLoader, '/panel/clientes/cuenta-corriente/c-1')).json()).resolves.toMatchObject({ account: null });
    });

    it('suspends, agrees installments and voids them', async () => {
      api.mockImplementation(async () => ok({ deuda: '9000.00' }));
      await send([['intent', 'credit'], ['decision', 'suspender'], ['motivo', 'no paga']]);
      expect(String(api.mock.calls[0][0])).toContain('/cuenta-corriente/c-1/credito');
      await send([['intent', 'plan'], ['total', '9.000'], ['cuotas', '3'], ['frecuencia', 'MENSUAL'], ['primerVencimiento', '2999-01-05']]);
      expect(String(api.mock.calls[2][0])).toMatch(/\/cuenta-corriente\/c-1\/acuerdos$/);
      await send([['intent', 'void-plan'], ['acuerdoId', 'a-1'], ['motivo', 'otro arreglo']]);
      expect(String(api.mock.calls[3][0])).toContain('/acuerdos/a-1/anular');
      expect((await send([['intent', 'void-plan'], ['acuerdoId', 'a-1'], ['motivo', '']])).status).toBe(400);
    });

    it('the sale screen asks for the rule of the chosen customer, and sends the authorization', async () => {
      const credito = { motivo: 'PAGA_POCO', tope: '0.00', disponible: '0.00', aplica: true };
      api.mockResolvedValueOnce(ok({ deuda: '100.00', credito, movimientos: [] }));
      await expect((await read(salesLoader, '/panel/ventas?cuenta=c-1')).json()).resolves.toEqual({ kind: 'account', id: 'c-1', account: { deuda: '100.00', credito } });
      const items = '[{"productoId":"p-1","cantidad":1,"nombre":"Yerba"}]';
      const sell = (extra: Array<[string, string]>) => postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['clienteId', 'c-1'], ...extra]);
      api.mockResolvedValueOnce(ok({ total: '1000' })).mockResolvedValueOnce(ok({ id: 'v-1', total: '1000' }));
      await sell([['medio', 'despues'], ['autorizarFiado', '1']]);
      expect(bodyOf(api.mock.calls[2])).toMatchObject({ autorizarFiado: true, pagos: [] });
      api.mockResolvedValueOnce(ok({ total: '1000' })).mockResolvedValueOnce(new Response(JSON.stringify({ message: 'FIADO_SUSPENDIDO' }), { status: 422 }));
      const refused = await sell([['medio', 'despues']]);
      expect(bodyOf(api.mock.calls[4])).not.toHaveProperty('autorizarFiado');
      expect(refused.status).toBe(422);
      await expect(refused.json()).resolves.toMatchObject({ ok: false, message: expect.stringContaining('suspendida') });
    });
  });
});
