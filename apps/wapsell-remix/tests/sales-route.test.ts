import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, postTo, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action as salesAction } from '../app/routes/_business.panel.ventas';
import { action as saleAction } from '../app/routes/_business.panel.ventas_.$id';
import { RETURN_STATES, changeFor, pendingReceiptsText, parseNumber, parseSaleLines, paymentFrom, referenceLabel, saleErrorMessage, startOfTodayBA, voidableToday } from '../app/utils/sales';

const formOf = (pairs: Array<[string, string]>) => {
  const form = new FormData();
  for (const [k, v] of pairs) form.append(k, v);
  return form;
};

describe('sales helpers', () => {
  it('offers to void only a standing counter sale made today in Argentina', () => {
    const now = new Date('2026-12-15T15:00:00Z'); // 12:00 in Buenos Aires
    expect(voidableToday({ createdAt: '2026-12-15T04:00:00Z' }, now)).toBe(true); // 01:00 same day
    expect(voidableToday({ createdAt: '2026-12-15T02:00:00Z' }, now)).toBe(false); // 23:00 the day before
    expect(voidableToday({ createdAt: '2026-12-15T12:00:00Z', estado: 'ANULADA' }, now)).toBe(false);
    expect(voidableToday({ createdAt: '2026-12-15T12:00:00Z', Pedido: { id: 'p' } }, now)).toBe(false);
  });


  it('reads sale lines, accepting fractional quantities (kg) and refusing bad ones', () => {
    expect(parseSaleLines('[{"productoId":"p","cantidad":1.25,"nombre":"Queso"}]')).toEqual([{ productoId: 'p', cantidad: 1.25 }]);
    expect(parseSaleLines('[]')).toBeNull();
    expect(parseSaleLines('[{"productoId":"p","cantidad":0}]')).toBeNull();
    expect(parseSaleLines('nope')).toBeNull();
  });

  it('builds the payment: cash with what was handed over, or a reference for transfers', () => {
    expect(paymentFrom(formOf([['medio', 'efectivo'], ['recibido', '5.000']]), 4200)).toEqual({ ok: true, medio: 'efectivo', monto: 4200, montoRecibido: 5000 });
    expect(paymentFrom(formOf([['medio', 'efectivo'], ['recibido', '100']]), 4200)).toMatchObject({ ok: false });
    expect(paymentFrom(formOf([['medio', 'efectivo'], ['recibido', '']]), 4200)).toEqual({ ok: true, medio: 'efectivo', monto: 4200 });
    expect(paymentFrom(formOf([['medio', 'transferencia'], ['referencia', 'OP-1']]), 900)).toEqual({ ok: true, medio: 'transferencia', monto: 900, referencia: 'OP-1' });
    expect(paymentFrom(formOf([['medio', 'cheque']]), 900)).toMatchObject({ ok: false });
    // D-PAY-07: transfer and QR need the operation number.
    expect(paymentFrom(formOf([['medio', 'transferencia']]), 900)).toEqual({ ok: false, message: 'Cargá el N.º de operación de la transferencia o el QR.' });
    expect(paymentFrom(formOf([['medio', 'QR'], ['referencia', '  ab ']]), 900)).toMatchObject({ ok: false });
    expect(paymentFrom(formOf([['medio', 'QR'], ['referencia', 'x'.repeat(101)]]), 900)).toMatchObject({ ok: false });
  });

  it('D-PAY-15/16: debit and credit are two methods and need the terminal receipt number', () => {
    expect(paymentFrom(formOf([['medio', 'tarjeta_debito'], ['referencia', '0042']]), 900)).toEqual({ ok: true, medio: 'tarjeta_debito', monto: 900, referencia: '0042' });
    expect(paymentFrom(formOf([['medio', 'tarjeta_credito'], ['referencia', 'C-781']]), 900)).toEqual({ ok: true, medio: 'tarjeta_credito', monto: 900, referencia: 'C-781' });
    expect(paymentFrom(formOf([['medio', 'tarjeta_credito']]), 900)).toEqual({ ok: false, message: 'Cargá el N.º de cupón del posnet.' });
    // No change and no received amount on a card, even if the form carries one.
    expect(paymentFrom(formOf([['medio', 'tarjeta_debito'], ['recibido', '1.000'], ['referencia', '0042']]), 900)).toEqual({ ok: true, medio: 'tarjeta_debito', monto: 900, referencia: '0042' });
    expect(referenceLabel('tarjeta_debito')).toBe('N.º de cupón');
    expect(referenceLabel('transferencia')).toBe('N.º de operación');
    expect(saleErrorMessage('CUPON_REQUERIDO')).toBe('Cargá el N.º de cupón del posnet.');
  });

  it('computes change and parses Argentine amounts', () => {
    expect(changeFor(4200, 5000)).toBe(800);
    expect(changeFor(4200, 4000)).toBeNull();
    expect(parseNumber('1.234,50')).toBe(1234.5);
    expect(parseNumber('1234.5')).toBe(1234.5);
    expect(parseNumber('5.000')).toBe(5000);
    expect(parseNumber('12.500.000')).toBe(12500000);
    expect(parseNumber('2.5')).toBe(2.5);
  });

  it('turns API codes and product ids into words', () => {
    expect(saleErrorMessage('CAJA_CERRADA')).toContain('caja está cerrada');
    expect(
      saleErrorMessage('Stock insuficiente para el producto 6c16bd9a-7a59: disponible 2, requerido 5', [{ productoId: '6c16bd9a-7a59', nombre: 'Agua mineral 2 L' }]),
    ).toBe('No hay stock suficiente de Agua mineral 2 L: quedan 2.');
  });

  it('starts "today" at midnight in Buenos Aires', () => {
    expect(startOfTodayBA(new Date('2026-11-13T02:30:00Z'))).toBe('2026-11-12T03:00:00.000Z');
  });
});

describe('D-SAL-08: sales waiting for their receipt', () => {
  it('says how many sales have no receipt yet, and nothing when there are none', () => {
    expect(pendingReceiptsText(1)).toBe('1 venta sin factura: se van a poder emitir juntas cuando esté la facturación electrónica.');
    expect(pendingReceiptsText(1200)).toMatch(/^1\.200 ventas sin factura/);
    expect(pendingReceiptsText(0)).toBeNull();
    expect(pendingReceiptsText(null)).toBeNull();
  });
});

describe('D-SAL-09: return status labels', () => {
  it('labels partial and full returns and shows nothing without returns', () => {
    expect(RETURN_STATES.PARCIALMENTE_DEVUELTA.label).toBe('Devuelta en parte');
    expect(RETURN_STATES.DEVUELTA.label).toBe('Devuelta');
    expect(RETURN_STATES.SIN_DEVOLUCION).toBeUndefined();
  });
});

describe('sales routes', () => {
  let api: ReturnType<typeof stubApi>;
  const items = JSON.stringify([{ productoId: 'p-1', nombre: 'Agua mineral 2 L', cantidad: 2 }]);
  beforeEach(() => {
    api = stubApi('VENDEDOR');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('does not create a cash sale while the register is closed', async () => {
    api.mockResolvedValueOnce(ok({ caja: { estado: 'CERRADA' }, aperturaVigente: null }));
    const response = await postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['medio', 'efectivo']]);
    expect(response.status).toBe(409);
    expect(api.mock.calls.map(([url]) => url)).toEqual(['http://api.test/caja/estado']);
  });

  it('sells by transfer: quotes, then creates the sale with its key and its payment in one call (D-SAL-04)', async () => {
    api
      .mockResolvedValueOnce(ok({ total: '2200.00' }))
      .mockResolvedValueOnce(ok({ id: 'venta-1', total: '2200.00', saldo: '0' }));
    const response = await postTo(salesAction, 'ventas', [
      ['intent', 'sell'], ['items', items], ['medio', 'transferencia'], ['referencia', 'OP-9'], ['idempotencyKey', 'key-1'],
    ]);
    expect(response.headers.get('Location')).toBe('/panel/ventas/venta-1?nueva=1');
    expect(api.mock.calls).toHaveLength(2);
    expect(api.mock.calls[1][0]).toBe('http://api.test/ventas');
    expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toEqual({
      canal: 'presencial',
      items: [{ productoId: 'p-1', cantidad: 2 }],
      // OR-B4-051 rule 1: the API prices the sale knowing the method it is paid with.
      medioPago: 'transferencia',
      idempotencyKey: 'key-1', // a resubmit gets the same sale back: charged once
      pagos: [{ medio: 'transferencia', monto: 2200, referencia: 'OP-9' }],
    });
  });

  it('stays on the cart with the reason when the charge is refused: no sale is left half done', async () => {
    api
      .mockResolvedValueOnce(ok({ total: '2200.00' }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'PAGO_EXCEDE_SALDO' }), { status: 400 }));
    const response = await postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['medio', 'QR'], ['referencia', 'QR-77']]);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'El pago supera lo que falta cobrar.' });
  });

  it('names the product when there is not enough stock', async () => {
    api
      .mockResolvedValueOnce(ok({ total: '2200.00' }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Stock insuficiente para el producto p-1: disponible 1, requerido 2' }), { status: 400 }));
    const response = await postTo(salesAction, 'ventas', [['intent', 'sell'], ['items', items], ['medio', 'transferencia'], ['referencia', 'OP-3']]);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'No hay stock suficiente de Agua mineral 2 L: quedan 1.' });
  });

  it('voids a sale with its reason and says what to give back (D-SAL-02)', async () => {
    api.mockResolvedValueOnce(ok({
      estado: 'ANULADA',
      efectivoDevuelto: '700',
      reintegrosManuales: [{ medio: 'transferencia', monto: '300' }],
    }));
    const response = toResponse(await runRoute(saleAction, {
      request: new Request('http://app.test/panel/ventas/venta-1', {
        method: 'POST',
        body: formBody([['intent', 'annul'], ['motivo', ' Cargué mal la cantidad ']]),
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es', id: 'venta-1' },
      context: {},
    }));
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.message).toContain('en efectivo');
    expect(body.message).toContain('Transferencia');
    expect(api.mock.calls[0][0]).toBe('http://api.test/ventas/venta-1/anular');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ motivo: 'Cargué mal la cantidad' });
  });

  it('does not void without a reason, and explains when the day has passed', async () => {
    const empty = toResponse(await runRoute(saleAction, {
      request: new Request('http://app.test/panel/ventas/venta-1', {
        method: 'POST',
        body: formBody([['intent', 'annul'], ['motivo', ' ']]),
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es', id: 'venta-1' },
      context: {},
    }));
    expect(empty.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
    expect(saleErrorMessage('ANULACION_FUERA_DE_PLAZO')).toMatch(/devolución/);
  });

  it('asks to open the register when voiding a cash sale with the register closed (D-CASH-26)', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'CAJA_CERRADA' }), { status: 409 }));
    const response = toResponse(await runRoute(saleAction, {
      request: new Request('http://app.test/panel/ventas/venta-1', {
        method: 'POST',
        body: formBody([['intent', 'annul'], ['motivo', 'Cargué mal la cantidad']]),
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es', id: 'venta-1' },
      context: {},
    }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      message: 'La caja está cerrada. Abrí la caja para devolver el efectivo.',
    });
  });

  it('charges what is left of a sale from its page', async () => {
    api.mockResolvedValueOnce(ok({ id: 'venta-1', saldo: '700.00' })).mockResolvedValueOnce(ok({ saldo: '0' }));
    const response = toResponse(await runRoute(saleAction, {
      request: new Request('http://app.test/panel/ventas/venta-1', {
        method: 'POST',
        body: formBody([['medio', 'efectivo'], ['recibido', '1000']]),
        headers: { Cookie: await sessionCookie() },
      }),
      params: { lang: 'es', id: 'venta-1' },
      context: {},
    }));
    await expect(response.json()).resolves.toEqual({ ok: true, message: 'Pago registrado.' });
    expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toEqual({ medio: 'efectivo', monto: 700, montoRecibido: 1000 });
  });
});

describe('Argentine numbers in every form (was: "5.000" read as 5)', () => {
  it('reads thousands, decimals and junk the same way everywhere', async () => {
    const { parseArsNumber } = await import('../app/utils/format');
    const { parseAmount } = await import('../app/utils/catalog');
    expect(parseArsNumber('5.000')).toBe(5000);
    expect(parseArsNumber('$ 1.234,50')).toBe(1234.5);
    expect(parseArsNumber('2.5')).toBe(2.5);
    expect(parseArsNumber('1234.56')).toBe(1234.56);
    expect(parseArsNumber('')).toBeNull();
    expect(parseArsNumber('abc')).toBeNaN();
    expect(parseAmount('1.500')).toBe(1500);
  });
});
