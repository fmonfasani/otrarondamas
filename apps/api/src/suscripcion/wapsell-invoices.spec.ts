import { invoiceDay, invoiceNumber } from './wapsell-invoices.service';

describe('Wapsell invoices (OR-B4-086)', () => {
  it('the same number typed another way is the same invoice', () => {
    expect(invoiceNumber('  c  00001-00000012 ')).toBe('C 00001-00000012');
  });

  it('takes a real day up to today', () => {
    expect(invoiceDay('2027-01-02', '2027-01-02')?.toISOString()).toBe('2027-01-02T00:00:00.000Z');
    expect(invoiceDay('2027-01-03', '2027-01-02')).toBeNull();
    expect(invoiceDay('2026-02-30', '2027-01-02')).toBeNull();
    expect(invoiceDay('2/1/2027', '2027-01-02')).toBeNull();
  });
});
