import { BadRequestException } from '@nestjs/common';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Start of a business day (D-CASH-21): its date at the business's start hour, Argentina time. */
function dayStart(day: string, startHour: number, field: string): number {
  const midnight = new Date(`${day}T00:00:00-03:00`).getTime();
  // Same clock as businessDay(): a date like 2026-02-30 doesn't round-trip, so it's refused.
  const roundTrip = Number.isNaN(midnight)
    ? ''
    : new Date(midnight - 3 * HOUR_MS).toISOString().slice(0, 10);
  if (!DAY.test(day) || roundTrip !== day) {
    throw new BadRequestException(`${field} va como AAAA-MM-DD.`);
  }
  return midnight + startHour * HOUR_MS;
}

/**
 * Filter of GET /caja/turnos by business day: the shifts opened from the start of `desde` to the
 * end of `hasta`, both included and both optional. Null when there is no filter.
 */
export function businessDayRange(
  desde: string | undefined,
  hasta: string | undefined,
  startHour: number,
): { gte?: Date; lt?: Date } | null {
  const from = desde ? dayStart(desde, startHour, 'desde') : null;
  const to = hasta ? dayStart(hasta, startHour, 'hasta') + DAY_MS : null;
  if (from === null && to === null) return null;
  if (from !== null && to !== null && to <= from) {
    throw new BadRequestException('desde no puede ser posterior a hasta.');
  }
  return {
    ...(from === null ? {} : { gte: new Date(from) }),
    ...(to === null ? {} : { lt: new Date(to) }),
  };
}
