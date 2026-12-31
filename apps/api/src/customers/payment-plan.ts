import { Prisma } from '@prisma/client';

/** OR-B4-082 — paying an old debt in installments. The dates and what is paid are always computed. */
export const PLAN_FREQUENCIES = ['SEMANAL', 'QUINCENAL', 'MENSUAL'] as const;
export type PlanFrequency = (typeof PLAN_FREQUENCIES)[number];

export interface Plan {
  total: Prisma.Decimal;
  cuotas: number;
  frecuencia: PlanFrequency;
  /** YYYY-MM-DD. */
  primerVencimiento: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The due day of installment `index` (0-based); a 31st lands on the last day of a shorter month. */
export function dueDay(
  plan: Pick<Plan, 'frecuencia' | 'primerVencimiento'>,
  index: number,
): string {
  const [year, month, day] = plan.primerVencimiento.split('-').map(Number);
  if (plan.frecuencia !== 'MENSUAL') {
    const step = plan.frecuencia === 'SEMANAL' ? 7 : 15;
    return new Date(Date.UTC(year, month - 1, day + step * index)).toISOString().slice(0, 10);
  }
  const first = new Date(Date.UTC(year, month - 1 + index, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-${pad(Math.min(day, last))}`;
}

/** Each installment with its state, and the plan's, from what was paid since it was agreed. */
export function planState(plan: Plan, paid: Prisma.Decimal, today: string) {
  const each = plan.total.dividedBy(plan.cuotas).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
  let before = new Prisma.Decimal(0);
  const cuotas = Array.from({ length: plan.cuotas }, (_, index) => {
    const isLast = index === plan.cuotas - 1;
    const monto = isLast ? plan.total.minus(each.times(plan.cuotas - 1)) : each;
    const pagado = Prisma.Decimal.min(monto, Prisma.Decimal.max(0, paid.minus(before)));
    before = before.plus(monto);
    const vence = dueDay(plan, index);
    const done = pagado.greaterThanOrEqualTo(monto);
    const estado = done ? 'PAGADA' : vence < today ? 'VENCIDA' : 'PENDIENTE';
    return {
      numero: index + 1,
      vence,
      monto: monto.toFixed(2),
      pagado: pagado.toFixed(2),
      estado: estado as 'PAGADA' | 'VENCIDA' | 'PENDIENTE',
    };
  });
  const estado = cuotas.every((c) => c.estado === 'PAGADA')
    ? 'CUMPLIDO'
    : cuotas.some((c) => c.estado === 'VENCIDA')
      ? 'ATRASADO'
      : 'AL_DIA';
  return { estado: estado as 'CUMPLIDO' | 'ATRASADO' | 'AL_DIA', cuotas };
}
