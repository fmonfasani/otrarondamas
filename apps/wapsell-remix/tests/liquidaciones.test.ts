import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { navGroups } from '../app/components/panel/AppShell';
import { loader as listLoader } from '../app/routes/_business.panel.liquidaciones';
import { action as detailAction, loader as detailLoader } from '../app/routes/_business.panel.liquidaciones_.$id';
import { loader as mineLoader } from '../app/routes/_customer.cuenta_.red_.cobros';
import { action as oneAction, loader as oneLoader } from '../app/routes/_customer.cuenta_.red_.cobros_.$businessId.$id';
import { buyerSignInCookie } from '../app/services/buyer-session.server';
import { type AccountDetail, accountNote, accountState, adjustmentOf, canPay, chatAgreement, creatorState, leftToPay, type Line, lineNote, lineText, monthText, type Payment, paymentText, yearOf, yearOptions } from '../app/utils/liquidaciones';

const line = (over: Partial<Line> = {}): Line => ({ id: 'l-1', tipo: 'FIJO', fecha: '2027-01-10', acuerdoId: 'a-1', campana: 'Otoño', monto: '5000.00', cantidad: null, motivo: null, anulada: false, ...over });
const account = (over: Partial<AccountDetail> = {}): AccountDetail => ({ id: 's-1', anio: 2027, mes: 1, estado: 'A_PAGAR', total: '5000.00', pagado: '0.00', faltaMonto: false, lineas: [line()], pagos: [], ...over });
const payment = (over: Partial<Payment> = {}): Payment => ({ id: 'p-1', fecha: '2027-02-02', monto: '5000.00', referencia: null, comprobanteCreador: null, confirmadoAt: null, noRecibidoAt: null, noRecibidoMotivo: null, ...over });
const bodyOf = (call: [string, RequestInit?]) => JSON.parse(String(call[1]?.body)) as unknown;
const refusal = (message: string, status = 409) => new Response(JSON.stringify({ message }), { status });

describe('SSD-STL-001 — ayudas de Liquidaciones', () => {
  it('writes each line in words', () => {
    expect(lineText(line())).toBe('Honorario');
    expect(lineText(line({ tipo: 'PORCENTAJE', cantidad: 1 }))).toBe('Porcentaje de 1 venta');
    expect(lineText(line({ tipo: 'REVERSION', cantidad: 2 }))).toBe('2 ventas anuladas o devueltas');
    const saldo = line({ tipo: 'SALDO', campana: null, motivo: 'Saldo de abril de 2026' });
    expect([lineText(saldo), lineNote(saldo)]).toEqual(['Saldo de abril de 2026', null]);
    expect(lineNote(line({ tipo: 'AJUSTE', motivo: 'Le di mercadería' }))).toBe('Le di mercadería');
    expect(monthText({ anio: 2027, mes: 1 })).toBe('enero de 2027');
  });

  it('says to each one what happens with the payment', () => {
    expect(paymentText(payment(), 'CREADOR')).toBe('Falta que confirmes');
    expect(paymentText(payment({ noRecibidoAt: 'x', noRecibidoMotivo: 'No figura' }), 'COMERCIO')).toBe('El creador avisó que no le llegó: No figura');
    expect([account(), account({ faltaMonto: true }), account({ estado: 'ABIERTA', faltaMonto: true })].map((a) => accountState(a).label)).toEqual(['A pagar', 'Falta el honorario', 'Mes en curso']);
    expect(creatorState('PAGADA_INFORMADA').label).toBe('¿Te llegó?');
    expect(accountNote(account({ estado: 'SIN_PAGO', total: '-300.00' }), 'COMERCIO')).toMatch(/en contra del creador.*mes siguiente/);
    expect(accountNote(account({ estado: 'PAGADA_CONFIRMADA', pagado: '4000.00' }), 'CREADOR')).toMatch(/de menos/);
    expect(accountNote(account({ estado: 'PAGADA_CONFIRMADA', pagado: '5000.00' }), 'CREADOR')).toBeNull();
  });

  it('lets pay only what the API takes', () => {
    expect(leftToPay(account({ total: '5000.50', pagado: '1000.00' }))).toBe('4.000,50');
    expect([account(), account({ faltaMonto: true }), account({ estado: 'ABIERTA' }), account({ estado: 'EN_DISPUTA' })].map(canPay)).toEqual([true, false, false, true]);
    expect([account({ estado: 'PAGADA_INFORMADA', pagado: '5000.00' }), account({ estado: 'PAGADA_INFORMADA', pagado: '1.00' }), account({ estado: 'PAGADA_CONFIRMADA' })].map(canPay)).toEqual([false, true, false]);
  });

  it('gives an adjustment the sign they chose', () => {
    const form = (sentido: string, monto: string) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ sentido, monto, motivo: ' Mercadería a cuenta ' })) f.append(k, v);
      return adjustmentOf(f);
    };
    expect(form('resta', '$ 1.500,5')).toEqual({ monto: '-1500.50', motivo: 'Mercadería a cuenta' });
    expect(form('resta', '-1500')).toMatchObject({ monto: '-1500.00' });
    expect(form('suma', '1500')).toMatchObject({ monto: '1500.00' });
  });

  it('knows the years and the chat they share', () => {
    expect(yearOptions('2027-01-02').map((y) => y.label)).toEqual(['2027 y pendientes', '2026']);
    expect(['2026', '1999', null].map((y) => yearOf(y, '2027-01-02'))).toEqual(['2026', '', '']);
    expect(chatAgreement(account({ lineas: [line(), line({ acuerdoId: 'a-2' }), line({ acuerdoId: null })] }))).toBe('a-2');
    expect(chatAgreement(account({ lineas: [] }))).toBeNull();
  });

  it('shows the tab to who may see the accounts', () => {
    const tab = (viewer: Parameters<typeof navGroups>[1]) => navGroups('es', viewer).some((g) => g.tabs.some((t) => t.to.endsWith('/liquidaciones')));
    expect(['OWNER', 'ADMIN', 'VENDEDOR'].map(tab)).toEqual([true, true, false]);
    expect(tab({ rol: 'VENDEDOR', rolNegocio: { id: 'r', nombre: 'Encargado' }, permisosRol: ['SETTLEMENTS_VIEW'] })).toBe(true);
  });
});

describe('SSD-STL-001 — panel', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => { api = stubApi(); });
  afterEach(() => vi.unstubAllGlobals());

  const visit = async (route: Parameters<typeof runRoute>[0], path: string, pairs?: Array<[string, string]>) =>
    toResponse(await runRoute(route, { request: new Request(`http://app.test/panel/${path}`, { headers: { Cookie: await sessionCookie() }, ...(pairs ? { method: 'POST', body: formBody(pairs) } : {}) }), params: { id: 's-1' }, context: {} }));
  const post = (pairs: Array<[string, string]>) => visit(detailAction, 'liquidaciones/s-1', pairs);

  it('asks for the filters it knows, and survives without the API', async () => {
    api.mockResolvedValueOnce(ok({ resumen: {}, items: [] }));
    await visit(listLoader, 'liquidaciones?anio=2026&mes=13&estado=A_PAGAR');
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/liquidaciones?anio=2026&estado=A_PAGAR');
    await expect(visit(listLoader, 'liquidaciones')).resolves.toBeDefined(); // no year: this one and what is unsettled
    expect(api.mock.calls[1][0]).toBe('http://api.test/red/liquidaciones?');
    api.mockResolvedValueOnce(refusal('no', 403));
    expect(await (await visit(listLoader, 'liquidaciones')).json()).toMatchObject({ failed: true, summary: null, rows: [] });
  });

  it('an id that is not one is a 404', async () => {
    api.mockResolvedValueOnce(refusal('uuid', 400));
    await expect(visit(detailLoader, 'liquidaciones/x')).rejects.toMatchObject({ status: 404 });
  });

  it('tells a payment, fills in a fee and takes back an adjustment', async () => {
    api.mockImplementation(async () => ok(account()));
    await post([['intent', 'pago'], ['fecha', '2027-02-02'], ['monto', '5.000,00'], ['referencia', ''], ['comprobanteCreador', '0001-00001234']]);
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/liquidaciones/s-1/pagos');
    expect(bodyOf(api.mock.calls[0])).toEqual({ fecha: '2027-02-02', monto: '5000.00', comprobanteCreador: '0001-00001234' });
    await post([['intent', 'monto'], ['id', 'l-1'], ['monto', '800']]);
    expect(api.mock.calls[1][0]).toBe('http://api.test/red/liquidaciones/s-1/lineas/l-1/monto');
    expect(bodyOf(api.mock.calls[1])).toEqual({ monto: '800.00' });
    await post([['intent', 'anular'], ['id', 'l-2']]);
    expect(api.mock.calls[2][0]).toBe('http://api.test/red/liquidaciones/s-1/lineas/l-2/anular');
    expect((await post([['intent', 'otra']])).status).toBe(400);
    expect(api).toHaveBeenCalledTimes(3);
    api.mockResolvedValueOnce(ok({ conversationId: 'c-1' }));
    expect((await post([['intent', 'chat'], ['id', 'a-1']])).headers.get('Location')).toBe('/panel/mensajes?c=c-1');
    expect(api.mock.calls[3][0]).toBe('http://api.test/red/acuerdos/a-1/chat');
  });

  it('goes to the account where the adjustment went, and shows why not', async () => {
    const adjust: Array<[string, string]> = [['intent', 'ajuste'], ['sentido', 'resta'], ['monto', '100'], ['motivo', 'Mercadería a cuenta']];
    api.mockResolvedValueOnce(ok(account()));
    expect(await (await post(adjust)).json()).toMatchObject({ ok: true });
    api.mockResolvedValueOnce(ok(account({ id: 's-2' })));
    expect((await post(adjust)).headers.get('Location')).toBe('/panel/liquidaciones/s-2?ajuste');
    api.mockResolvedValueOnce(refusal('No escribas datos bancarios.', 400));
    expect(await (await post(adjust)).json()).toEqual({ ok: false, message: 'No escribas datos bancarios.' });
  });
});

describe('SSD-STL-001 — App Cliente', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => { api = stubApi(); });
  afterEach(() => vi.unstubAllGlobals());

  const visit = async (route: Parameters<typeof runRoute>[0], path: string, signedIn = true, pairs?: Array<[string, string]>) => {
    const headers: Record<string, string> = signedIn ? { Cookie: (await buyerSignInCookie(new Request('http://app.test/'), { accessToken: 'buyer-jwt', comprador: { nombre: 'Juana', email: 'j@x.test' } })).split(';')[0] } : {};
    return toResponse(await runRoute(route, { request: new Request(`http://app.test${path}`, { headers, ...(pairs ? { method: 'POST', body: formBody(pairs) } : {}) }), params: { businessId: 'b-1', id: 's-1' }, context: {} }));
  };
  const one = '/cuenta/red/cobros/b-1/s-1';

  it('asks to sign in, and comes back to where they were going', async () => {
    expect((await visit(oneLoader, one, false)).headers.get('Location')).toBe('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fcobros%2Fb-1%2Fs-1');
    expect((await visit(oneAction, one, false, [['intent', 'confirmar']])).headers.get('Location')).toMatch(/auth\/login/);
    expect(api).not.toHaveBeenCalled();
  });

  it('lists the year asked', async () => {
    api.mockResolvedValueOnce(ok({ items: [account()] }));
    expect(await (await visit(mineLoader, '/cuenta/red/cobros?anio=2026')).json()).toMatchObject({ anio: '2026', failed: false, rows: [{ id: 's-1' }] });
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/creador/cobros?anio=2026');
  });

  it('confirms, says it did not arrive and opens the chat', async () => {
    api.mockResolvedValueOnce(ok({}));
    expect(await (await visit(oneAction, one, true, [['intent', 'confirmar']])).json()).toMatchObject({ ok: true });
    expect(api.mock.calls[0][0]).toBe('http://api.test/red/creador/cobros/b-1/s-1/confirmar');
    api.mockResolvedValueOnce(refusal('Todavía no hay un pago.'));
    expect(await (await visit(oneAction, one, true, [['intent', 'no-recibido'], ['motivo', 'No figura']])).json()).toEqual({ ok: false, message: 'Todavía no hay un pago.' });
    expect(bodyOf(api.mock.calls[1])).toEqual({ motivo: 'No figura' });
    api.mockResolvedValueOnce(ok({ conversationId: 'c-1' }));
    expect((await visit(oneAction, one, true, [['intent', 'chat'], ['acuerdo', 'a-1']])).headers.get('Location')).toBe('/cuenta/red/chats/c-1');
    expect(api.mock.calls[2][0]).toBe('http://api.test/red/creador/colaboraciones/a-1/chat');
  });
});
