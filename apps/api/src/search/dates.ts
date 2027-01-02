import { oneOf } from './list-search';

/**
 * SSD-SRC-001 — the dates of a list: «desde» and «hasta» are days in Argentina, and the period is
 * a short way to say «desde». Both can be on: the later start applies.
 */
const DAY = 86_400_000;
/** Argentina is UTC-3 all year. */
const AR_OFFSET = 3 * 3_600_000;
const DAYS: Record<string, number> = { hoy: 1, '7d': 7, '30d': 30, '90d': 90, '1a': 365 };

/** The first moment of the period; «hoy» starts at midnight in Argentina. */
export function periodStart(period: string, now = Date.now()): Date | null {
  if (!Object.prototype.hasOwnProperty.call(DAYS, period)) return null;
  const today = Math.floor((now - AR_OFFSET) / DAY) * DAY + AR_OFFSET;
  return new Date(today - (DAYS[period] - 1) * DAY);
}

/** The start of a real calendar day in Argentina; null for anything else (2026-02-30). */
function dayStart(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const utc = Date.parse(`${value}T00:00:00.000Z`);
  if (Number.isNaN(utc) || new Date(utc).toISOString().slice(0, 10) !== value) return null;
  return utc + AR_OFFSET;
}

/** From (included) and until (not included), in milliseconds; null is open. */
export function dateRange(query: Record<string, unknown>, now = Date.now()) {
  const starts = [dayStart(oneOf(query.desde)), periodStart(oneOf(query.periodo), now)?.getTime()];
  const known = starts.filter((t): t is number => typeof t === 'number');
  const last = dayStart(oneOf(query.hasta));
  return {
    from: known.length ? Math.max(...known) : null,
    until: last === null ? null : last + DAY,
  };
}

export const inRange = (time: number, { from, until }: ReturnType<typeof dateRange>) =>
  (from === null || time >= from) && (until === null || time < until);
