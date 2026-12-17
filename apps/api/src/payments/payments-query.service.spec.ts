import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { argentinaToday, periodRange, totalsByMethod } from './payments-query.service';

describe('PaymentsQueryService helpers (D-PAY-11)', () => {
  it('takes Argentina calendar days, last day included', () => {
    const { from, to } = periodRange('2026-12-01', '2026-12-02');
    expect(from.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-03T03:00:00.000Z');
    expect(argentinaToday(new Date('2026-12-17T02:00:00Z'))).toBe('2026-12-16');
  });

  it('refuses periods upside down or longer than 366 days', () => {
    expect(() => periodRange('2026-12-02', '2026-12-01')).toThrow(BadRequestException);
    expect(() => periodRange('2024-01-01', '2025-06-01')).toThrow('PERIODO_DEMASIADO_LARGO');
  });

  it('sums approved amounts per method exactly', () => {
    const d = (v: string) => new Prisma.Decimal(v);
    expect(
      totalsByMethod([
        { medio: 'efectivo', monto: d('0.10') },
        { medio: 'QR', monto: d('5') },
        { medio: 'efectivo', monto: d('0.20') },
      ]),
    ).toEqual([
      { medio: 'efectivo', cantidad: 2, monto: '0.30' },
      { medio: 'QR', cantidad: 1, monto: '5.00' },
    ]);
  });
});
