import { Prisma } from '@prisma/client';
import {
  behaviourOf,
  creditDebts,
  creditOf,
  statementOf,
  type CreditDebt,
  type CreditMark,
} from './credit-rules';
import { dueDay, planState } from './payment-plan';

const TODAY = '2026-12-31';
const money = (n: number) => new Prisma.Decimal(n);
const noon = (dia: string) => new Date(`${dia}T15:00:00.000Z`);
let seq = 0;
const debt = (dia: string, monto: number, paid: Array<[string, number]> = []): CreditDebt => ({
  tipo: 'VENTA',
  id: `d${(seq += 1)}`,
  numero: seq,
  nota: null,
  at: noon(dia),
  dia,
  monto: money(monto),
  cobros: paid.map(([day, amount]) => ({
    at: noon(day),
    dia: day,
    monto: money(amount),
    medio: 'efectivo',
    grupo: day,
  })),
});
const creditFor = (debts: CreditDebt[], marca: CreditMark | null = null, reglas = true) => {
  const behaviour = behaviourOf(debts, TODAY);
  const deuda = behaviour.llevado.minus(behaviour.pagado);
  const credit = creditOf({ marca, debts, behaviour, deuda, reglas });
  return [credit.motivo, credit.disponible?.toNumber() ?? null, credit.aplica];
};

describe('credit rules (OR-B4-082)', () => {
  // Five debts of 1,000 from June, each paid `paid` in July.
  const five = (paid: number) =>
    [1, 2, 3, 4, 5].map((n) => debt(`2026-06-0${n}`, 1000, paid ? [[`2026-07-0${n}`, paid]] : []));

  it('grades by what was paid: 70 % and 35 % are the borders', () => {
    const grade = (paid: number) => behaviourOf(five(paid), TODAY).grado;
    expect([700, 690, 350, 340, 0].map(grade)).toEqual([
      'BUEN_PAGADOR',
      'PAGA_UNA_PARTE',
      'PAGA_UNA_PARTE',
      'PAGA_POCO',
      'PAGA_POCO',
    ]);
  });

  it('gives no verdict with few debts, nor for what was taken this month', () => {
    expect(behaviourOf(five(0).slice(1), TODAY).grado).toBe('POCOS_DATOS');
    const recent = [1, 2, 3, 4, 5].map((n) => debt(`2026-12-2${n}`, 1000));
    expect(behaviourOf(recent, TODAY)).toMatchObject({ grado: 'POCOS_DATOS', porcentaje: null });
    // A good payer who just took a lot is still a good payer.
    expect(behaviourOf([...five(1000), debt('2026-12-30', 90000)], TODAY).porcentaje).toBe(100);
  });

  it('measures how long they take, weighted by amount', () => {
    const rows = [
      debt('2026-06-01', 3000, [['2026-06-11', 3000]]),
      debt('2026-06-01', 1000, [['2026-07-01', 1000]]),
    ];
    expect(behaviourOf(rows, TODAY)).toMatchObject({ dias: 15, pagos: 2 });
  });

  it('a good payer may owe about what they pay each time, rounded up', () => {
    const rows = [...five(1000), debt('2026-12-30', 400)];
    expect(creditFor(rows)).toEqual(['BUEN_PAGADOR', 600, true]);
    expect(creditFor([...rows, debt('2026-12-31', 5000)])).toEqual(['BUEN_PAGADOR', 0, true]);
  });

  it('who pays a part takes again only what they paid since the last time', () => {
    expect(creditFor(five(500))).toEqual(['PAGA_UNA_PARTE', 2500, true]);
    expect(creditFor([...five(500), debt('2026-08-01', 100)])).toEqual(['PAGA_UNA_PARTE', 0, true]);
  });

  it('who pays little pays at once; the rules only stop a sale when they are on', () => {
    expect(creditFor(five(100))).toEqual(['PAGA_POCO', 0, true]);
    expect(creditFor(five(100), null, false)).toEqual(['PAGA_POCO', 0, false]);
    expect(creditFor([], null, true)).toEqual(['POCOS_DATOS', null, false]);
  });

  it('what was decided by hand wins, with the rules on or off', () => {
    const hand = (limite: number | null, suspendido = false) => ({
      suspendido,
      limite: limite === null ? null : money(limite),
    });
    const good = [...five(1000), debt('2026-12-30', 400)];
    expect(creditFor(good, hand(5000), false)).toEqual(['TOPE_MANUAL', 4600, true]);
    expect(creditFor(good, hand(0), false)).toEqual(['TOPE_MANUAL', 0, true]);
    expect(creditFor(good, hand(5000, true), false)).toEqual(['SUSPENDIDO', 0, true]);
    expect(creditFor(good, hand(null))).toEqual(['BUEN_PAGADOR', 600, true]);
  });

  it('what was paid at the counter was never credit; a collection the same day was', () => {
    const at = noon('2026-06-01');
    const pay = (monto: number, idempotencyKey: string | null) => ({
      monto: money(monto),
      createdAt: at,
      medio: 'efectivo',
      idempotencyKey,
    });
    const sale = (cobros: ReturnType<typeof pay>[]) => ({
      id: 'v',
      clienteId: 'c',
      numero: 1,
      fecha: at,
      dia: '2026-06-01',
      medioPagoDescuento: null,
      total: money(1000),
      saldo: money(0),
      cobros,
    });
    const rows = creditDebts({
      ventas: [sale([pay(1000, null)]), sale([pay(400, null), pay(600, 'cc:key-1:0')])],
      anteriores: [],
    });
    expect(rows.map((r) => r.monto.toNumber())).toEqual([600]);
    expect(behaviourOf(rows, TODAY)).toMatchObject({ porcentaje: 100, dias: 0 });
  });

  it('the statement joins the parts of a collection and carries the balance', () => {
    const rows = [
      debt('2026-06-01', 1000, [['2026-06-10', 1000]]),
      debt('2026-06-02', 500, [['2026-06-10', 200]]),
    ];
    expect(statementOf(rows).map((l) => [l.tipo, l.monto, l.saldo])).toEqual([
      ['PAGO', '-1200.00', '300.00'],
      ['VENTA', '500.00', '1500.00'],
      ['VENTA', '1000.00', '1000.00'],
    ]);
  });
});

describe('installments (OR-B4-082)', () => {
  it('a 31st lands on the last day of a shorter month', () => {
    const plan = { frecuencia: 'MENSUAL' as const, primerVencimiento: '2026-12-31' };
    expect([0, 1, 2, 3].map((n) => dueDay(plan, n))).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ]);
    expect(dueDay({ frecuencia: 'SEMANAL', primerVencimiento: '2026-12-31' }, 1)).toBe(
      '2027-01-07',
    );
    expect(dueDay({ frecuencia: 'QUINCENAL', primerVencimiento: '2026-12-31' }, 2)).toBe(
      '2027-01-30',
    );
  });

  it('adds up to the total and says which are paid, late or to come', () => {
    const plan = {
      total: money(1000),
      cuotas: 3,
      frecuencia: 'MENSUAL' as const,
      primerVencimiento: '2026-11-15',
    };
    const late = planState(plan, money(400), TODAY);
    expect(late.cuotas.map((c) => [c.monto, c.pagado, c.estado])).toEqual([
      ['333.33', '333.33', 'PAGADA'],
      ['333.33', '66.67', 'VENCIDA'],
      ['333.34', '0.00', 'PENDIENTE'],
    ]);
    expect(late.estado).toBe('ATRASADO');
    expect(planState(plan, money(700), TODAY).estado).toBe('AL_DIA');
    expect(planState(plan, money(1000), TODAY).estado).toBe('CUMPLIDO');
  });
});
