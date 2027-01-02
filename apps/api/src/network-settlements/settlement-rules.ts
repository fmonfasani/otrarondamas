import { Prisma } from '@prisma/client';
import { bad, toDate, toDay } from '../collaborations/collaboration-rules';

/** SSD-STL-001 — the rules of an account between a business and a creator that need no database. */

export type Month = { anio: number; mes: number };
type Amount = Prisma.Decimal;

const HOUR_MS = 3_600_000;
const NAMES =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(
    ' ',
  );

/** The day in Argentina. The one of `payments` is not used: this module never imports it (§34). */
export const dayOf = (at: Date) => toDay(new Date(at.getTime() - 3 * HOUR_MS));
/** From 9 to 21 in Argentina: when a message that can wait is sent. */
export const isDaytime = (now: Date) => {
  const hour = new Date(now.getTime() - 3 * HOUR_MS).getUTCHours();
  return hour >= 9 && hour < 21;
};
/** A month closes an hour after it ends, so its last sales are already in. */
export const closingDay = (now: Date) => dayOf(new Date(now.getTime() - HOUR_MS));

export const monthOf = (day: string): Month => ({
  anio: Number(day.slice(0, 4)),
  mes: Number(day.slice(5, 7)),
});
export const firstDay = ({ anio, mes }: Month) => `${anio}-${String(mes).padStart(2, '0')}-01`;
export const nextMonth = ({ anio, mes }: Month): Month =>
  mes === 12 ? { anio: anio + 1, mes: 1 } : { anio, mes: mes + 1 };
export const lastDay = (month: Month) =>
  toDay(new Date(toDate(firstDay(nextMonth(month))).getTime() - 24 * HOUR_MS));
export const monthName = ({ anio, mes }: Month) => `${NAMES[mes - 1]} de ${anio}`;

/** NFR-STL-03: the creator's part of an amount, to the cent. */
export const shareOf = (amount: Amount, percent: Amount): Amount =>
  amount.times(percent).dividedBy(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/**
 * BR-STL-004: what a reversal takes off. It is the difference between the part before and after, not
 * the part of what was returned: that way returning a sale little by little takes off exactly what
 * the sale had added.
 */
export const takenBack = (before: Amount, after: Amount, percent: Amount): Amount =>
  shareOf(after, percent).minus(shareOf(before, percent));

/** BR-STL-009: 13 digits or more in a row is a card, a CBU or a CVU; a CUIT or an invoice is shorter. */
export function assertNoBankData(...texts: (string | undefined)[]) {
  if (texts.some((text) => text && /(?:\d[\s.\-/]*){13,}/.test(text))) {
    throw bad('DATOS_BANCARIOS', 'No escribas números de CBU, CVU ni tarjeta.');
  }
}

/** A day that exists and is not to come. */
export function assertPastDay(day: string, today: string) {
  const date = toDate(day);
  if (Number.isNaN(date.getTime()) || toDay(date) !== day) {
    throw bad('FECHA_INVALIDA', 'Esa fecha no existe.');
  }
  if (day > today) throw bad('FECHA_FUTURA', 'La fecha del pago no puede ser futura.');
}
