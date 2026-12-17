import {
  CARD_METHODS,
  COUNTER_METHODS,
  hasCardCoupon,
  isCardMethod,
  methodLabel,
} from './payment-methods';

describe('payment methods (D-PAY-15, D-PAY-16)', () => {
  it('takes debit and credit card at the counter as two methods', () => {
    expect(CARD_METHODS).toEqual(['tarjeta_debito', 'tarjeta_credito']);
    expect(COUNTER_METHODS).toEqual([
      'efectivo',
      'transferencia',
      'QR',
      'tarjeta_debito',
      'tarjeta_credito',
    ]);
  });

  it('knows which methods are a card', () => {
    expect(isCardMethod('tarjeta_debito')).toBe(true);
    expect(isCardMethod('tarjeta_credito')).toBe(true);
    expect(isCardMethod('efectivo')).toBe(false);
    expect(isCardMethod('MERCADOPAGO')).toBe(false);
    expect(isCardMethod(null)).toBe(false);
  });

  it('asks for a receipt number of at least 3 characters', () => {
    expect(hasCardCoupon('0042')).toBe(true);
    expect(hasCardCoupon('  ab ')).toBe(false);
    expect(hasCardCoupon(undefined)).toBe(false);
  });

  it('names a card in words and leaves the other methods as stored', () => {
    expect(methodLabel('tarjeta_debito')).toBe('tarjeta de débito');
    expect(methodLabel('tarjeta_credito')).toBe('tarjeta de crédito');
    expect(methodLabel('transferencia')).toBe('transferencia');
  });
});
