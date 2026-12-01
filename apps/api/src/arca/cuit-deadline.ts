/** OR-B4-058 — how long a new Business has to validate its CUIT, and when it is warned. */
export const CUIT_DAYS = 90;
export const CUIT_WARNING_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export type CuitFields = {
  createdAt: Date;
  cuitEstado: string | null;
  cuitExento: boolean;
};

/** The last day to validate (null when the rule does not apply: validated or exempt). */
export function cuitDeadline(business: CuitFields): Date | null {
  if (business.cuitExento || business.cuitEstado === 'VALIDADO') return null;
  return new Date(business.createdAt.getTime() + CUIT_DAYS * DAY_MS);
}

/** Rule 1: past the 90 days without a validated CUIT, the store takes no online orders. */
export function isCuitLimited(business: CuitFields, now = new Date()): boolean {
  const deadline = cuitDeadline(business);
  return deadline !== null && deadline.getTime() <= now.getTime();
}

/** Days left (rounded up), or null when the rule does not apply. */
export function cuitDaysLeft(business: CuitFields, now = new Date()): number | null {
  const deadline = cuitDeadline(business);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline.getTime() - now.getTime()) / DAY_MS));
}

/** From day 60 the panel warns: «Te quedan X días para validar tu CUIT». */
export function shouldWarnCuit(business: CuitFields, now = new Date()): boolean {
  const left = cuitDaysLeft(business, now);
  return left !== null && left <= CUIT_DAYS - CUIT_WARNING_DAYS;
}
