import { Prisma } from '@prisma/client';
import { balanceOf, takenOff, toReview, totalsOf } from './attribution-amounts';
import { periodOf } from './attribution-query.service';

const d = (n: number) => new Prisma.Decimal(n);

describe('SSD-ATR-001 — amounts of an attribution', () => {
  it('a return takes its products, never more than what is left', () => {
    expect(takenOff(d(100), { todo: false, devuelto: d(30) }).toFixed(2)).toBe('30.00');
    expect(takenOff(d(20), { todo: false, devuelto: d(30) }).toFixed(2)).toBe('20.00');
    expect(takenOff(d(0), { todo: false, devuelto: d(30) }).toFixed(2)).toBe('0.00');
  });

  it('with nothing of the sale standing, everything left goes, cents included', () => {
    expect(takenOff(d(33.34), { todo: true, devuelto: d(33.33) }).toFixed(2)).toBe('33.34');
  });

  it('adds the net of the sales that stand and counts the reverted apart', () => {
    const row = (monto: number, estado: string, ...taken: number[]) => ({
      codeId: 'c',
      montoAtribuido: d(monto),
      estado,
      AttributionAdjustment: taken.map((m) => ({ monto: d(-m) })),
    });
    const rows = [
      row(100, 'VIGENTE', 30),
      row(0.1, 'VIGENTE'),
      row(0.2, 'VIGENTE'),
      row(50, 'REVERTIDA', 50),
    ];
    expect(balanceOf(rows[0].montoAtribuido, rows[0].AttributionAdjustment).toFixed(2)).toBe(
      '70.00',
    );
    expect(totalsOf(rows)).toEqual({ ventas: 3, montoNeto: '70.30', reversiones: 1 });
    expect(totalsOf([])).toEqual({ ventas: 0, montoNeto: '0.00', reversiones: 0 });
  });

  it('§28.D: asks for a look from 10 sales and 30% taken back, both reached', () => {
    const sales = (stand: number, gone: number) => [
      ...Array.from({ length: stand }, () => ({ estado: 'VIGENTE' })),
      ...Array.from({ length: gone }, () => ({ estado: 'REVERTIDA' })),
    ];
    expect(toReview(sales(7, 3))).toEqual({ ventas: 10, revertidas: 3, porcentaje: 30 });
    expect(toReview(sales(8, 2))).toBeNull();
    expect(toReview(sales(0, 9))).toBeNull();
    // 8 of 27 is 29.6%.
    expect(toReview(sales(19, 8))).toBeNull();
    expect(toReview([])).toBeNull();
  });

  it('asks for the last 30 days by default, in Argentina', () => {
    // 01:00 UTC is still the day before in Argentina.
    const period = periodOf({}, new Date('2027-01-31T01:00:00Z'));
    expect(period).toMatchObject({ desde: '2027-01-01', hasta: '2027-01-30' });
    expect(period.from.toISOString()).toBe('2027-01-01T03:00:00.000Z');
    expect(() => periodOf({ desde: '2025-01-01', hasta: '2027-01-01' })).toThrow(
      'PERIODO_DEMASIADO_LARGO',
    );
    expect(() => periodOf({ desde: '2027-02-02', hasta: '2027-02-01' })).toThrow(
      'PERIODO_INVALIDO',
    );
  });
});
