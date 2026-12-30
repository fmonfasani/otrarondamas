import type { EstadoSuscripcion, PlanWapsell } from '@prisma/client';
import { planInfo } from '../negocio/planes';

/**
 * OR-B4-071 (Owner 2026-12-30) — the rules of the Wapsell plan's subscription, without I/O.
 *
 * The Business pays its plan every month; Mercado Pago debits the card (a «preapproval» in
 * Wapsell's account). When a debit fails Mercado Pago retries and the panel warns; after
 * GRACE_DAYS without paying, the public store and new orders pause. The panel and the data stay.
 */
export const GRACE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What the Owner can subscribe to: a plan with a price (Holding is «a consultar»). */
export function monthlyPrice(plan: PlanWapsell | string): number | null {
  return planInfo(plan).precioMensual;
}

/**
 * Mercado Pago preapproval status → the subscription's state. `authorized` is a card that pays;
 * `paused` and `cancelled` end it on Mercado Pago's side. A pending one stays as it was.
 */
export function stateForPreapproval(status: string, current: EstadoSuscripcion): EstadoSuscripcion {
  switch (status) {
    case 'authorized':
      // A card authorized again after a failure is not a payment: mora ends when one is approved.
      return current === 'EN_MORA' ? 'EN_MORA' : 'ACTIVA';
    case 'paused':
    case 'cancelled':
      return 'CANCELADA';
    default:
      return current;
  }
}

/** Adds calendar months, keeping the time; the 31st falls on the month's last day. */
export function addMonths(from: Date, months: number): Date {
  const result = new Date(from.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, last));
  return result;
}

/**
 * Paid up to: an approved charge adds its months after what was already paid, or after now when
 * that is already past (a late payment does not pay the days it was missing).
 */
export function paidUntilAfter(paidUntil: Date | null, months: number, now: Date): Date {
  const base = paidUntil && paidUntil.getTime() > now.getTime() ? paidUntil : now;
  return addMonths(base, months);
}

/** When a subscription in mora pauses the store. */
export function pauseAt(enMoraDesde: Date): Date {
  return new Date(enMoraDesde.getTime() + GRACE_DAYS * DAY_MS);
}

/**
 * Since when a subscription counts as unpaid: the failure Mercado Pago reported, or the end of
 * what was paid when no charge came at all. Null while it is paid.
 */
export function unpaidSince(
  sub: { estado: EstadoSuscripcion; enMoraDesde: Date | null; pagadoHasta: Date | null },
  now: Date,
): Date | null {
  if (sub.estado === 'EN_MORA') return sub.enMoraDesde ?? now;
  if (sub.estado === 'ACTIVA' && sub.pagadoHasta && sub.pagadoHasta.getTime() < now.getTime()) {
    return sub.pagadoHasta;
  }
  return null;
}

/** Whether the store should be paused now for this subscription. */
export function shouldPause(
  sub: { estado: EstadoSuscripcion; enMoraDesde: Date | null; pagadoHasta: Date | null },
  now: Date,
): boolean {
  const since = unpaidSince(sub, now);
  return since !== null && pauseAt(since).getTime() <= now.getTime();
}

/** A plausible email: Mercado Pago checks it is the account that pays. */
export function validPayerEmail(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  );
}
