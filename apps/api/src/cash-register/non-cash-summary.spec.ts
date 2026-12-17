import { Prisma } from '@prisma/client';
import { NON_CASH_METHODS, nonCashSummary, nonCashWhere } from './non-cash-summary';

const d = (value: string) => new Prisma.Decimal(value);

describe('nonCashSummary (BR-CASH-045)', () => {
  it('adds the approved non-cash payments of the shift, one line per method', () => {
    expect(
      nonCashSummary([
        { medio: 'transferencia', monto: d('1000.10') },
        { medio: 'QR', monto: d('250') },
        { medio: 'transferencia', monto: d('0.20') },
      ]),
    ).toEqual({
      medios: [
        { medio: 'QR', cantidad: 1, monto: '250.00' },
        { medio: 'transferencia', cantidad: 2, monto: '1000.30' },
      ],
      total: '1250.30',
    });
  });

  it('D-CASH-28: shows debit and credit card on their own lines', () => {
    expect(
      nonCashSummary([
        { medio: 'tarjeta_debito', monto: d('400') },
        { medio: 'tarjeta_credito', monto: d('600') },
        { medio: 'tarjeta_debito', monto: d('100') },
      ]),
    ).toEqual({
      medios: [
        { medio: 'tarjeta_credito', cantidad: 1, monto: '600.00' },
        { medio: 'tarjeta_debito', cantidad: 2, monto: '500.00' },
      ],
      total: '1100.00',
    });
  });

  it('is zero with no payments', () => {
    expect(nonCashSummary([])).toEqual({ medios: [], total: '0.00' });
  });
});

describe('nonCashWhere (BR-CASH-045)', () => {
  const from = new Date('2026-12-17T12:00:00Z');
  const to = new Date('2026-12-17T20:00:00Z');

  it('takes only approved transfer, QR and card payments of the business, from the opening on', () => {
    // D-CASH-28: debit and credit card are not cash either.
    expect(NON_CASH_METHODS).toEqual(['transferencia', 'QR', 'tarjeta_debito', 'tarjeta_credito']);
    expect(nonCashWhere('biz', from, null)).toEqual({
      businessId: 'biz',
      estado: 'APROBADO',
      medio: { in: ['transferencia', 'QR', 'tarjeta_debito', 'tarjeta_credito'] },
      createdAt: { gte: from },
    });
  });

  it('stops at the closing of a closed shift', () => {
    expect(nonCashWhere('biz', from, to).createdAt).toEqual({ gte: from, lt: to });
  });
});
