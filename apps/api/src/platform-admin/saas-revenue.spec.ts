import {
  lastMonths,
  movement,
  payingAt,
  saasRevenue,
  type ApprovedCharge,
  type RevenueInput,
} from './saas-revenue';

const charge = (
  businessId: string,
  monto: number,
  day: string,
  over: Partial<ApprovedCharge> = {},
): ApprovedCharge => ({
  businessId,
  monto,
  meses: 1,
  createdAt: new Date(`${day}T15:00:00Z`),
  canceladaAt: null,
  ...over,
});
const at = (day: string) => new Date(`${day}T15:00:00Z`);
const input = (over: Partial<RevenueInput>): RevenueInput => ({
  cobros: [],
  suscripciones: [],
  gratificaciones: [],
  negocios: 0,
  ...over,
});

describe('SSD-RNT-001 — Wapsell recurring revenue', () => {
  it('counts months in Argentina, across the year', () => {
    expect(lastMonths(3, new Date('2027-02-01T02:00:00Z'))).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
  });

  it('a Business pays from its charge until the days of grace run out', () => {
    const charges = [charge('a', 39000, '2027-01-10')];
    expect(payingAt(charges, at('2027-01-09')).size).toBe(0);
    expect(payingAt(charges, at('2027-02-16')).get('a')).toBe(39000);
    expect(payingAt(charges, at('2027-02-18')).size).toBe(0);
  });

  it('stops at the cancellation, and spreads a charge of several months', () => {
    const cancelled = [charge('a', 39000, '2027-01-10', { canceladaAt: at('2027-01-20') })];
    expect(payingAt(cancelled, at('2027-01-19')).size).toBe(1);
    expect(payingAt(cancelled, at('2027-01-20')).size).toBe(0);
    const year = [charge('b', 468000, '2027-01-10', { meses: 12 })];
    expect(payingAt(year, at('2027-11-10')).get('b')).toBe(39000);
  });

  it('a Business that cancels and subscribes again counts once, with the new one', () => {
    const charges = [
      charge('a', 39000, '2027-01-10', { canceladaAt: at('2027-01-20') }),
      charge('a', 89000, '2027-01-21'),
    ];
    expect([...payingAt(charges, at('2027-01-25'))]).toEqual([['a', 89000]]);
  });

  it('splits the change in new, expansion, contraction and lost', () => {
    const before = new Map([
      ['up', 100],
      ['down', 200],
      ['gone', 100],
    ]);
    const after = new Map([
      ['up', 150],
      ['down', 180],
      ['new', 70],
    ]);
    expect(movement(before, after)).toEqual({
      nuevo: 70,
      expansion: 50,
      contraccion: 20,
      perdido: 100,
      bajas: 1,
      churn: 33.3,
      nrr: 82.5,
    });
  });

  it('has no churn nor NRR when nobody paid before: unknown is not zero', () => {
    expect(movement(new Map(), new Map([['a', 1]]))).toMatchObject({ churn: null, nrr: null });
  });

  it('free days, arrears and gratificaciones stay apart from the MRR', () => {
    const r = saasRevenue(
      input({
        cobros: [charge('a', 39000, '2027-01-10'), charge('b', 89000, '2027-01-05')],
        suscripciones: [
          { businessId: 'a', estado: 'ACTIVA', montoMensual: 39000 },
          { businessId: 'b', estado: 'EN_MORA', montoMensual: 89000 },
          { businessId: 'c', estado: 'ACTIVA', montoMensual: 39000 },
          { businessId: 'd', estado: 'PENDIENTE', montoMensual: 39000 },
        ],
        gratificaciones: [
          { plan: 'NEGOCIO', porcentaje: 100 },
          { plan: 'CADENA', porcentaje: 50 },
          { plan: 'HOLDING', porcentaje: 100 },
        ],
        negocios: 7,
      }),
      ['2026-12', '2027-01'],
      at('2027-01-15'),
    );
    expect(r).toMatchObject({ mrr: 128000, arr: 1536000, pagan: 2, arpa: 64000, negocios: 7 });
    expect(r.enPrueba).toEqual({ negocios: 1, mrr: 39000 });
    expect(r.enRiesgo).toEqual({ negocios: 1, mrr: 89000 });
    expect(r.bonificado).toEqual({ negocios: 3, monto: 83500 });
    expect(r.meses[0]).toMatchObject({ mes: '2026-12', mrr: 0, cobrado: 0 });
    expect(r.meses[1]).toMatchObject({ mrr: 128000, nuevo: 128000, cobrado: 128000, churn: null });
  });

  it('with no charges everything is zero or unknown', () => {
    const r = saasRevenue(input({ negocios: 3 }), ['2027-01'], at('2027-01-15'));
    expect(r).toMatchObject({ mrr: 0, arr: 0, pagan: 0, arpa: null });
  });
});
