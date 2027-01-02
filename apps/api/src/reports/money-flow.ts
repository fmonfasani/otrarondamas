import { Prisma } from '@prisma/client';

/** OR-B4-083: the kinds of expense written by hand (CHECK Gasto_categoria_catalogo). */
export const EXPENSE_CATEGORIES = [
  'ALQUILER',
  'SERVICIOS',
  'SUELDOS',
  'IMPUESTOS',
  'MERCADERIA',
  'OTROS',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type IncomeConcept = 'VENTAS' | 'DEUDAS' | 'DEVOLUCIONES';
export type ExpenseConcept = 'PROVEEDORES' | 'REPARTIDORES' | 'CAJA' | ExpenseCategory;

/** Money in, on a day (YYYY-MM-DD, Argentina). A refund comes with a negative amount. */
export type Income = { dia: string; concepto: IncomeConcept; monto: Prisma.Decimal };
/** The income of a day kept on paper, by its column («Cigarrillos», «Varios»). */
export type PaperIncome = { dia: string; rubro: string; monto: Prisma.Decimal };
export type Outgoing = {
  id: string;
  dia: string;
  concepto: ExpenseConcept;
  detalle: string | null;
  monto: Prisma.Decimal;
};

const ZERO = new Prisma.Decimal(0);
const add = <K>(totals: Map<K, Prisma.Decimal>, key: K, monto: Prisma.Decimal) =>
  totals.set(key, (totals.get(key) ?? ZERO).plus(monto));
const sum = (amounts: Iterable<Prisma.Decimal>) =>
  [...amounts].reduce((total, monto) => total.plus(monto), ZERO);
const money = (amount: Prisma.Decimal) => amount.toDecimalPlaces(2).toNumber();
const ranked = (totals: Map<string, Prisma.Decimal>) =>
  [...totals]
    .filter(([, monto]) => !monto.isZero())
    .sort(([, a], [, b]) => b.comparedTo(a))
    .map(([concepto, monto]) => ({ concepto, monto: money(monto) }));

/**
 * What came in, what went out and the difference (OR-B4-083), by the day the money moved. A day kept
 * on paper counts only what the paper says: its sales and collections are already in it.
 */
export function moneyFlow(incomes: Income[], paper: PaperIncome[], outgoings: Outgoing[]) {
  const paperDays = new Set(paper.map((row) => row.dia));
  const byDay = new Map<string, { ingresos: Prisma.Decimal; gastos: Prisma.Decimal }>();
  const dayOf = (dia: string) => {
    const day = byDay.get(dia) ?? { ingresos: ZERO, gastos: ZERO };
    byDay.set(dia, day);
    return day;
  };
  const incomeBy = new Map<string, Prisma.Decimal>();
  const expenseBy = new Map<string, Prisma.Decimal>();

  const counted = [
    ...incomes.filter((row) => !paperDays.has(row.dia)),
    ...paper.map((row) => ({ ...row, concepto: `PLANILLA:${row.rubro}` })),
  ];
  for (const row of counted) {
    const day = dayOf(row.dia);
    day.ingresos = day.ingresos.plus(row.monto);
    add(incomeBy, row.concepto, row.monto);
  }
  for (const row of outgoings) {
    const day = dayOf(row.dia);
    day.gastos = day.gastos.plus(row.monto);
    add(expenseBy, row.concepto, row.monto);
  }

  const ingresos = sum(incomeBy.values());
  const gastos = sum(expenseBy.values());
  return {
    ingresos: money(ingresos),
    gastos: money(gastos),
    diferencia: money(ingresos.minus(gastos)),
    diasDePlanilla: paperDays.size,
    /** Only days when money moved, oldest first. */
    porDia: [...byDay]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dia, d]) => ({ dia, ingresos: money(d.ingresos), gastos: money(d.gastos) })),
    ingresosPor: ranked(incomeBy),
    gastosPor: ranked(expenseBy),
    /** Newest first. */
    salidas: [...outgoings]
      .sort((a, b) => b.dia.localeCompare(a.dia) || b.monto.comparedTo(a.monto))
      .map((row) => ({ ...row, monto: money(row.monto) })),
  };
}
