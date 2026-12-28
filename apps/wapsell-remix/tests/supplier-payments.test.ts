import { describe, expect, it } from 'vitest';
import { paymentFrom, returnFrom, returnValue, returnableLines } from '~/utils/supplier-payments';

const form = (fields: Array<[string, string]>) => {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  return f;
};

describe('PROC-V12 — pagar al proveedor', () => {
  it('CA-V12-1: $4.000 of $10.000 owed is a valid cash payment', () => {
    const parsed = paymentFrom(form([['monto', '4.000'], ['medio', 'EFECTIVO'], ['idempotencyKey', 'pago-123456']]), 10000);
    expect(parsed).toEqual({ ok: true, body: { monto: 4000, medio: 'EFECTIVO', idempotencyKey: 'pago-123456' } });
  });

  it('refuses more than what is owed, nothing, and an unknown method', () => {
    expect(paymentFrom(form([['monto', '10.000,01'], ['medio', 'EFECTIVO']]), 10000)).toMatchObject({ ok: false });
    expect(paymentFrom(form([['monto', '0'], ['medio', 'EFECTIVO']]), 10000)).toMatchObject({ ok: false });
    expect(paymentFrom(form([['monto', '100'], ['medio', 'PAGARÉ']]), 10000)).toMatchObject({ ok: false, message: 'Elegí cómo pagás.' });
  });

  it('a cheque or a transfer needs its number (BR-PROC-033)', () => {
    expect(paymentFrom(form([['monto', '100'], ['medio', 'CHEQUE']]), 1000)).toEqual({ ok: false, message: 'Escribí el número de cheque.' });
    expect(paymentFrom(form([['monto', '100'], ['medio', 'TRANSFERENCIA'], ['referencia', ' OP-77 ']]), 1000)).toEqual({
      ok: true,
      body: { monto: 100, medio: 'TRANSFERENCIA', referencia: 'OP-77' },
    });
  });
});

describe('PROC-V13 — devolver al proveedor', () => {
  const purchase = {
    CompraItem: [
      { id: 'i1', productoId: 'fernet', cantidadPedida: '12', cantidadRecibida: '10', costoUnitario: '100' },
      { id: 'i2', productoId: 'hielo', cantidadPedida: '5', cantidadRecibida: '0', costoUnitario: '50' },
    ],
  };
  const returns = [{ DevolucionProveedorItem: [{ productoId: 'fernet', cantidad: '3', costoUnitario: '100' }] }];

  it('shows only what arrived, minus what already went back', () => {
    expect(returnableLines(purchase, returns)).toEqual([{ productoId: 'fernet', recibido: 10, devuelto: 3, disponible: 7, costo: 100 }]);
  });

  it('CA-V13-1: 2 units go back at the line cost; the lot is left to the API', () => {
    const lines = returnableLines(purchase, returns);
    const parsed = returnFrom(form([['motivo', 'Llegó roto'], ['productoId', 'fernet'], ['cantidad', '2']]), lines);
    expect(parsed).toEqual({ ok: true, body: { motivo: 'Llegó roto', items: [{ productoId: 'fernet', cantidad: 2, costoUnitario: 100 }] } });
    if (parsed.ok) expect(returnValue(parsed.body.items)).toBe(200);
  });

  it('refuses more than what is left, no reason, and nothing to return', () => {
    const lines = returnableLines(purchase, returns);
    expect(returnFrom(form([['motivo', 'Roto'], ['productoId', 'fernet'], ['cantidad', '8']]), lines)).toEqual({
      ok: false,
      message: 'Podés devolver hasta 7 de ese producto.',
    });
    expect(returnFrom(form([['motivo', ''], ['productoId', 'fernet'], ['cantidad', '1']]), lines)).toMatchObject({ ok: false });
    expect(returnFrom(form([['motivo', 'Roto'], ['productoId', 'fernet'], ['cantidad', '']]), lines)).toMatchObject({ ok: false });
  });
});
