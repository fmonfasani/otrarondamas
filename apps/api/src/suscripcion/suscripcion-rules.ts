import type { EstadoSuscripcion, PlanWapsell } from '@prisma/client';
import { planInfo } from '../negocio/planes';

/**
 * OR-B4-074 (Owner 2026-12-30) — the rules of the Wapsell plan's subscription, without I/O.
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

/**
 * Whether Wapsell takes plan payments: its Mercado Pago account is configured on the server. Until
 * then nobody is asked for a card, and no store pauses for lacking one.
 */
export function subscriptionsOn(): boolean {
  return (process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN ?? '') !== '';
}

/** OR-B4-076: how long a gratificación lasts unless Wapsell says otherwise; then it is renewed. */
export const GRATIFICATION_MONTHS = 6;
/** OR-B4-076: Wapsell is told this many days before a gratificación ends. */
export const GRATIFICATION_WARNING_DAYS = 14;
/** OR-B4-076: a Business whose gratificación drops has these days to enter its card. */
export const CARD_DAYS_AFTER_GRATIFICATION = 7;

/**
 * OR-B4-076 — what the Business pays a month: the plan's price less Wapsell's share. Null for a
 * plan «a consultar» (Holding), which is never debited here.
 */
export function monthlyAmount(plan: PlanWapsell | string, porcentaje: number): number | null {
  const price = monthlyPrice(plan);
  if (price === null) return null;
  const share = Math.min(Math.max(porcentaje, 0), 100);
  return Math.round((price * (100 - share)) / 100);
}

/** Whether a Business with this plan and share has anything to pay. */
export function owesPlan(plan: PlanWapsell | string, porcentaje: number): boolean {
  const amount = monthlyAmount(plan, porcentaje);
  return amount !== null && amount > 0;
}

/**
 * OR-B4-076 — when a plan the Owner chooses applies: the day of its next debit, or the 1st of next
 * month (00:00 in Argentina) when it pays nothing.
 */
export function planChangeAt(nextDebit: Date | null, now: Date): Date {
  if (nextDebit && nextDebit.getTime() > now.getTime()) return nextDebit;
  const ar = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth() + 1, 1, 3));
}

/** OR-B4-075: the free days a new Business has once its card is in; the first debit comes after. */
export const TRIAL_DAYS = 14;

export function trialEnd(now: Date): Date {
  return new Date(now.getTime() + TRIAL_DAYS * DAY_MS);
}

type SubDates = { estado: EstadoSuscripcion; enMoraDesde: Date | null; pagadoHasta: Date | null };

/**
 * Why the plan stops (or will stop) the store: no card yet (a new Business, OR-B4-075), a debit
 * not paid (OR-B4-074), or a debit the Owner ended (OR-B4-075).
 */
export type PlanNotice = {
  motivo: 'SIN_TARJETA' | 'MORA' | 'BAJA';
  pausada: boolean;
  /** When the store pauses; null once it is paused, or when it pauses as soon as it can. */
  pausaEl: Date | null;
};

/**
 * OR-B4-074/075 — what the plan's payment means for the store now. `paying` is the subscription
 * that pays (ACTIVA or EN_MORA); `ended` the last cancelled one that ever paid. A Business that
 * does not have to pay (no `cobroPlanDesde`) needs no card and no plan, but a subscription it
 * takes and does not pay pauses it like any other (Owner 2026-12-30).
 */
export function planNotice(
  input: {
    cobroPlanDesde: Date | null;
    pausadaPorPagoAt: Date | null;
    /** OR-B4-076: the plan's price less Wapsell's share is more than 0 (owesPlan). */
    owes: boolean;
    paying: SubDates | null;
    ended: SubDates | null;
  },
  now: Date,
): PlanNotice | null {
  const pausada = input.pausadaPorPagoAt !== null;
  // Any subscription not paid pauses the store (Owner 2026-12-30), whoever the Business is.
  if (input.paying) {
    const since = unpaidSince(input.paying, now);
    if (since) return { motivo: 'MORA', pausada, pausaEl: pausada ? null : pauseAt(since) };
    // Paused, with a card again: it opens with the next approved debit.
    return pausada ? { motivo: 'MORA', pausada, pausaEl: null } : null;
  }
  const ended = input.ended;
  if (!input.owes || input.cobroPlanDesde === null) {
    // Nothing to pay (Wapsell gives 100%, OR-B4-076) or never asked for a card: only a
    // subscription left unpaid stops it.
    if (ended?.enMoraDesde) {
      return { motivo: 'MORA', pausada, pausaEl: pausada ? null : pauseAt(ended.enMoraDesde) };
    }
    return pausada ? { motivo: 'MORA', pausada, pausaEl: null } : null;
  }
  // Without plan payments on the server, a missing card stops nothing (see subscriptionsOn).
  if (!ended && !subscriptionsOn()) return null;
  // The card is due from cobroPlanDesde: at once for a new Business, 7 days after its gratificación
  // dropped (OR-B4-076).
  const cardDue = input.cobroPlanDesde.getTime() > now.getTime() ? input.cobroPlanDesde : null;
  if (!ended || (!ended.pagadoHasta && !ended.enMoraDesde)) {
    return { motivo: 'SIN_TARJETA', pausada, pausaEl: pausada ? null : cardDue };
  }
  // Ended: the plan lasts to the last paid day (or the grace of a debit it never paid).
  const ends = [
    ended.pagadoHasta,
    ended.enMoraDesde ? pauseAt(ended.enMoraDesde) : null,
    input.cobroPlanDesde,
  ]
    .filter((d): d is Date => d !== null)
    .map((d) => d.getTime());
  return { motivo: 'BAJA', pausada, pausaEl: pausada ? null : new Date(Math.max(...ends)) };
}

/** Whether the store must pause now for this notice. */
export function pausesNow(notice: PlanNotice | null, now: Date): boolean {
  if (!notice || notice.pausada) return false;
  return notice.pausaEl === null || notice.pausaEl.getTime() <= now.getTime();
}

/** A plausible email: Mercado Pago checks it is the account that pays. */
export function validPayerEmail(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  );
}
