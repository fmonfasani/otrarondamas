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

  it('is zero with no payments', () => {
    expect(nonCashSummary([])).toEqual({ medios: [], total: '0.00' });
  });
});

describe('nonCashWhere (BR-CASH-045)', () => {
  const from = new Date('2026-12-17T12:00:00Z');
  const to = new Date('2026-12-17T20:00:00Z');

  it('takes only approved transfer and QR payments of the business, from the opening on', () => {
    expect(NON_CASH_METHODS).toEqual(['transferencia', 'QR']);
    expect(nonCashWhere('biz', from, null)).toEqual({
      businessId: 'biz',
      estado: 'APROBADO',
      medio: { in: ['transferencia', 'QR'] },
      createdAt: { gte: from },
    });
  });

  it('stops at the closing of a closed shift', () => {
    expect(nonCashWhere('biz', from, to).createdAt).toEqual({ gte: from, lt: to });
  });
});
