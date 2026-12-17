import { Prisma } from '@prisma/client';
import { shiftSalesSummary, shiftSalesWhere } from './shift-sales';

const sale = (canal: string, total: string) => ({ canal, total: new Prisma.Decimal(total) });

describe('shiftSalesWhere', () => {
  const from = new Date('2026-12-17T12:00:00Z');

  it('takes the business sales since the opening and leaves out voided ones', () => {
    expect(shiftSalesWhere('b-1', from, null)).toEqual({
      businessId: 'b-1',
      estado: { not: 'ANULADA' },
      createdAt: { gte: from },
    });
  });

  it('stops at the closing when there is one', () => {
    const to = new Date('2026-12-17T20:00:00Z');
    expect(shiftSalesWhere('b-1', from, to).createdAt).toEqual({ gte: from, lt: to });
  });
});

describe('shiftSalesSummary', () => {
  it('is zero without sales', () => {
    expect(shiftSalesSummary([])).toEqual({ cantidad: 0, total: '0.00', canales: [] });
  });

  it('adds up in total and by channel, with exact decimals', () => {
    const summary = shiftSalesSummary([
      sale('presencial', '0.10'),
      sale('online', '1500'),
      sale('presencial', '0.20'),
    ]);
    expect(summary).toEqual({
      cantidad: 3,
      total: '1500.30',
      canales: [
        { canal: 'online', cantidad: 1, total: '1500.00' },
        { canal: 'presencial', cantidad: 2, total: '0.30' },
      ],
    });
  });
});
