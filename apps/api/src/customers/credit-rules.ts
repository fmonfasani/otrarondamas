import { Prisma } from '@prisma/client';
import { dayInArgentina, type allDebts } from './open-debts';

/**
 * OR-B4-082 — how a customer pays and how much more they may take on credit. Pure functions over
 * the same debts and payments the account shows: nothing here is stored, so it cannot go stale.
 */

/** With fewer debts than this there is no verdict. */
export const MIN_DEBTS = 5;
/** An unpaid debt counts against the customer from this many days on. */
export const MATURE_DAYS = 30;
/** Percent paid: from GOOD, a good payer; from PART, pays a part; below, pays little. */
export const GOOD = 70;
export const PART = 35;
/** The suggested limit is rounded up to this. */
const ROUND_TO = 1000;

export type PaymentGrade = 'POCOS_DATOS' | 'BUEN_PAGADOR' | 'PAGA_UNA_PARTE' | 'PAGA_POCO';
export type CreditReason = PaymentGrade | 'SUSPENDIDO' | 'TOPE_MANUAL';

export interface CreditPayment {
  at: Date;
  dia: string;
  monto: Prisma.Decimal;
  medio: string;
  /** The parts of one collection share it. */
  grupo: string;
}
export interface CreditDebt {
  tipo: 'VENTA' | 'ANTERIOR';
  id: string;
  numero: number | null;
  nota: string | null;
  at: Date;
  dia: string;
  /** What was taken on credit: the sale minus what was paid at the counter. */
  monto: Prisma.Decimal;
  cobros: CreditPayment[];
}
export interface Behaviour {
  grado: PaymentGrade;
  llevado: Prisma.Decimal;
  pagado: Prisma.Decimal;
  /** Percent paid of what should be paid by now; null without data. */
  porcentaje: number | null;
  /** How many days they came to pay, and the average of each. */
  pagos: number;
  promedio: Prisma.Decimal;
  /** Average days between taking and paying, weighted by amount; null without payments. */
  dias: number | null;
}
export interface CreditMark {
  suspendido: boolean;
  limite: Prisma.Decimal | null;
}
export interface Credit {
  motivo: CreditReason;
  /** The most they may owe; null when the reason sets none. */
  tope: Prisma.Decimal | null;
  /** How much more they may take now; null = no limit. */
  disponible: Prisma.Decimal | null;
  /** Whether a sale is stopped by it. The automatic rules only when the business turned them on. */
  aplica: boolean;
}

const ZERO = new Prisma.Decimal(0);
const sum = (rows: Array<{ monto: Prisma.Decimal }>) =>
  rows.reduce((total, { monto }) => total.plus(monto), ZERO);
const daysBetween = (from: string, to: string) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));

type Debts = Awaited<ReturnType<typeof allDebts>>;
type RawPayment = Debts['ventas'][number]['cobros'][number];

const paymentOf = (row: RawPayment): CreditPayment => ({
  at: row.createdAt,
  dia: dayInArgentina(row.createdAt),
  monto: new Prisma.Decimal(row.monto.toString()),
  medio: row.medio,
  grupo: row.idempotencyKey?.replace(/^(cc:.+):\d+$/, '$1') ?? row.createdAt.toISOString(),
});

/**
 * What the customer took on credit, oldest first. Money paid the day of the sale outside the
 * account (its keys start with «cc:») was paid at the counter, so it was never credit.
 */
export function creditDebts({ ventas, anteriores }: Debts): CreditDebt[] {
  const sales = ventas.map((sale): CreditDebt => {
    const atCounter = (row: RawPayment) =>
      !row.idempotencyKey?.startsWith('cc:') && dayInArgentina(row.createdAt) <= sale.dia;
    const counter = sum(sale.cobros.filter(atCounter).map(paymentOf));
    return {
      tipo: 'VENTA',
      id: sale.id,
      numero: sale.numero,
      nota: null,
      at: sale.fecha,
      dia: sale.dia,
      monto: sale.total.minus(counter),
      cobros: sale.cobros.filter((row) => !atCounter(row)).map(paymentOf),
    };
  });
  const prior = anteriores.map((debt): CreditDebt => ({
    tipo: 'ANTERIOR',
    id: debt.id,
    numero: null,
    nota: debt.nota,
    at: new Date(`${debt.dia}T00:00:00.000Z`),
    dia: debt.dia,
    monto: debt.monto,
    cobros: debt.cobros.map(paymentOf),
  }));
  return [...prior, ...sales]
    .filter(({ monto }) => monto.greaterThan(0))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

const gradeOf = (debts: number, percent: number | null): PaymentGrade => {
  if (debts < MIN_DEBTS || percent === null) return 'POCOS_DATOS';
  if (percent >= GOOD) return 'BUEN_PAGADOR';
  return percent >= PART ? 'PAGA_UNA_PARTE' : 'PAGA_POCO';
};

export function behaviourOf(debts: CreditDebt[], today: string): Behaviour {
  const payments = debts.flatMap((debt) =>
    debt.cobros.map((p) => ({ ...p, tardo: daysBetween(debt.dia, p.dia) })),
  );
  const pagado = sum(payments);
  // What was taken this month and is still unpaid says nothing yet.
  const counted = debts.filter(
    (debt) => debt.cobros.length > 0 || daysBetween(debt.dia, today) >= MATURE_DAYS,
  );
  const due = counted.reduce(
    (total, debt) =>
      total.plus(daysBetween(debt.dia, today) >= MATURE_DAYS ? debt.monto : sum(debt.cobros)),
    ZERO,
  );
  const porcentaje = due.greaterThan(0)
    ? Math.min(100, pagado.times(100).dividedBy(due).toDecimalPlaces(0).toNumber())
    : null;
  const pagos = new Set(payments.map(({ dia }) => dia)).size;
  const weighted = payments.reduce((total, p) => total.plus(p.monto.times(p.tardo)), ZERO);
  return {
    grado: gradeOf(counted.length, porcentaje),
    llevado: sum(debts),
    pagado,
    porcentaje,
    pagos,
    promedio: pagos ? pagado.dividedBy(pagos).toDecimalPlaces(2) : ZERO,
    dias: pagado.greaterThan(0) ? weighted.dividedBy(pagado).toDecimalPlaces(0).toNumber() : null,
  };
}

/** What they paid after the last time they took something on credit. */
export function paidSinceLastDebt(debts: CreditDebt[]): Prisma.Decimal {
  const last = debts.at(-1);
  if (!last) return ZERO;
  return sum(debts.flatMap(({ cobros }) => cobros).filter(({ at }) => at > last.at));
}

const left = (limit: Prisma.Decimal, owed: Prisma.Decimal) =>
  Prisma.Decimal.max(ZERO, limit.minus(owed));

/**
 * The Owner's rules: what was decided by hand wins (suspended, then the limit written for them);
 * else a good payer may owe about what they pay each time, whoever pays a part first pays to take
 * more, and whoever pays little pays at once. Without data there is no limit.
 */
export function creditOf(input: {
  marca: CreditMark | null;
  debts: CreditDebt[];
  behaviour: Behaviour;
  deuda: Prisma.Decimal;
  reglas: boolean;
}): Credit {
  const { marca, debts, behaviour, deuda, reglas } = input;
  if (marca?.suspendido)
    return { motivo: 'SUSPENDIDO', tope: ZERO, disponible: ZERO, aplica: true };
  if (marca?.limite) {
    const disponible = left(marca.limite, deuda);
    return { motivo: 'TOPE_MANUAL', tope: marca.limite, disponible, aplica: true };
  }
  const motivo = behaviour.grado;
  if (motivo === 'BUEN_PAGADOR') {
    const tope = behaviour.promedio.dividedBy(ROUND_TO).ceil().times(ROUND_TO);
    return { motivo, tope, disponible: left(tope, deuda), aplica: reglas };
  }
  if (motivo === 'PAGA_UNA_PARTE') {
    return { motivo, tope: null, disponible: paidSinceLastDebt(debts), aplica: reglas };
  }
  if (motivo === 'PAGA_POCO') return { motivo, tope: ZERO, disponible: ZERO, aplica: reglas };
  return { motivo, tope: null, disponible: null, aplica: false };
}

/** The account line by line, newest first, with the balance after each one. */
export function statementOf(debts: CreditDebt[]) {
  const collections = new Map<string, CreditPayment>();
  for (const payment of debts.flatMap(({ cobros }) => cobros)) {
    const same = collections.get(payment.grupo);
    collections.set(
      payment.grupo,
      same ? { ...same, monto: same.monto.plus(payment.monto) } : payment,
    );
  }
  const lines = [
    ...debts.map((d) => ({
      tipo: d.tipo as 'VENTA' | 'ANTERIOR' | 'PAGO',
      id: d.id,
      at: d.at,
      dia: d.dia,
      numero: d.numero,
      detalle: d.nota,
      monto: d.monto,
    })),
    ...[...collections.values()].map((p) => ({
      tipo: 'PAGO' as const,
      id: p.grupo,
      at: p.at,
      dia: p.dia,
      numero: null,
      detalle: p.medio,
      monto: p.monto.negated(),
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  let saldo = ZERO;
  return lines
    .map(({ at: _at, monto, ...line }) => {
      saldo = saldo.plus(monto);
      return { ...line, monto: monto.toFixed(2), saldo: saldo.toFixed(2) };
    })
    .reverse();
}
