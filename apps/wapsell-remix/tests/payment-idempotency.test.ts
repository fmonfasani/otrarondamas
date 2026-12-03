import { describe, expect, it } from 'vitest';
import { paymentBody, saleErrorMessage } from '~/utils/sales';

describe('payment idempotency key (double click charges once)', () => {
  const payment = { ok: true as const, medio: 'efectivo' as const, monto: 10, montoRecibido: 20 };

  it('sends the key when the form has one', () => {
    expect(paymentBody(payment, 'key-12345678')).toMatchObject({
      idempotencyKey: 'key-12345678',
      medio: 'efectivo',
      monto: 10,
    });
  });

  it('leaves it out when there is none (the API treats it as optional)', () => {
    expect(paymentBody(payment)).not.toHaveProperty('idempotencyKey');
  });

  it('explains a key already used in another sale', () => {
    expect(saleErrorMessage('IDEMPOTENCY_KEY_REUSED')).toMatch(/otra venta/);
  });
});
