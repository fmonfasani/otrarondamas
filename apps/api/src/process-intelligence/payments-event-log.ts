/**
 * SSD-PAY-001 §28 / D-PAY-12 (A, step 1): the event log of Payments, rebuilt read-only from what
 * is already written. No new tables. Three kinds of case, told apart by the activity names:
 *  - the payment (Pago.id): PR-PAY-01 (by hand) and PR-PAY-04 (notified by Mercado Pago), plus
 *    its reassignment from the order to the sale (PR-PAY-06), cancellation and refund;
 *  - the store checkout (CheckoutPedido.id): PR-PAY-03, created and, unpaid, expired;
 *  - the refund (ReembolsoPedido.id or Reembolso.id): PR-PAY-05, requested, done or failed.
 *
 * Limits (documented in the SSD): the time a provider payment was approved, cancelled or
 * refunded is the row's last update, not the exact moment; rejected attempts by hand are not
 * stored (only the daily count of D-SAL-13); who confirmed a refund by hand is in the audit log,
 * not here. No amounts and no free text, as in the other logs.
 */

export const PAYMENTS_ACTIVITIES = {
  CHECKOUT_CREATED: 'PaymentsCheckoutCreated',
  CHECKOUT_EXPIRED: 'PaymentsCheckoutExpired',
  REGISTERED: 'PaymentsPaymentRegistered',
  PROVIDER_NOTIFIED: 'PaymentsProviderPaymentNotified',
  APPROVED: 'PaymentsPaymentApproved',
  FAILED: 'PaymentsPaymentFailed',
  REASSIGNED: 'PaymentsPaymentReassigned',
  CANCELLED: 'PaymentsPaymentCancelled',
  REFUNDED: 'PaymentsPaymentRefunded',
  REFUND_REQUESTED: 'PaymentsRefundRequested',
  REFUND_COMPLETED: 'PaymentsRefundCompleted',
  REFUND_FAILED: 'PaymentsRefundFailed',
} as const;

export interface PaymentsEvent {
  caseId: string;
  activity: string;
  at: Date;
  actorId: string | null;
  /** Method of a payment; PEDIDO or DEVOLUCION for a refund; AUTO, CAJA or MANUAL when done. */
  detail: string | null;
  source: string;
}

export interface PaymentRow {
  id: string;
  usuarioId: string | null;
  ventaId: string | null;
  pedidoId: string | null;
  medio: string;
  estado: string;
  createdAt: Date;
  updatedAt: Date;
  /** When the sale it now belongs to was made (null when it has no sale). */
  ventaCreatedAt: Date | null;
}
export interface CheckoutRow {
  id: string;
  estado: string;
  createdAt: Date;
  venceAt: Date;
}
export interface OrderRefundRow {
  id: string;
  estado: string;
  referenciaMp: string | null;
  createdAt: Date;
  updatedAt: Date;
  realizadoAt: Date | null;
}
export interface ReturnRefundRow {
  id: string;
  estado: string;
  metodoReembolso: string | null;
  createdAt: Date;
  updatedAt: Date;
  procesadoEn: Date | null;
}

const PROVIDER = 'MERCADOPAGO';
const WAS_APPROVED = new Set(['APROBADO', 'CANCELADO', 'REEMBOLSADO_PARCIAL', 'REEMBOLSADO_TOTAL']);

function paymentEvents(p: PaymentRow): PaymentsEvent[] {
  const base = { caseId: p.id, source: `Pago:${p.id}` };
  const provider = p.medio === PROVIDER;
  const events: PaymentsEvent[] = [
    {
      ...base,
      activity: provider ? PAYMENTS_ACTIVITIES.PROVIDER_NOTIFIED : PAYMENTS_ACTIVITIES.REGISTERED,
      at: p.createdAt,
      actorId: provider ? null : p.usuarioId,
      detail: p.medio,
    },
  ];
  // A payment by hand is approved when registered (R8-PAY-002 B1); the provider's is asynchronous.
  if (WAS_APPROVED.has(p.estado))
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.APPROVED,
      at: p.createdAt,
      actorId: null,
      detail: null,
    });
  if (p.estado === 'RECHAZADO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.FAILED,
      at: p.updatedAt,
      actorId: null,
      detail: null,
    });
  if (p.pedidoId && p.ventaId && p.ventaCreatedAt)
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.REASSIGNED,
      at: p.ventaCreatedAt < p.createdAt ? p.createdAt : p.ventaCreatedAt,
      actorId: null,
      detail: null,
    });
  if (p.estado === 'CANCELADO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.CANCELLED,
      at: p.updatedAt,
      actorId: null,
      detail: null,
    });
  if (p.estado === 'REEMBOLSADO_PARCIAL' || p.estado === 'REEMBOLSADO_TOTAL')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.REFUNDED,
      at: p.updatedAt,
      actorId: null,
      detail: p.estado === 'REEMBOLSADO_PARCIAL' ? 'PARCIAL' : 'TOTAL',
    });
  return events;
}

function checkoutEvents(c: CheckoutRow): PaymentsEvent[] {
  const base = { caseId: c.id, source: `CheckoutPedido:${c.id}`, actorId: null };
  const events: PaymentsEvent[] = [
    { ...base, activity: PAYMENTS_ACTIVITIES.CHECKOUT_CREATED, at: c.createdAt, detail: null },
  ];
  if (c.estado === 'VENCIDO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.CHECKOUT_EXPIRED,
      at: c.venceAt,
      detail: null,
    });
  return events;
}

function orderRefundEvents(r: OrderRefundRow): PaymentsEvent[] {
  const base = { caseId: r.id, source: `ReembolsoPedido:${r.id}`, actorId: null };
  const events: PaymentsEvent[] = [
    { ...base, activity: PAYMENTS_ACTIVITIES.REFUND_REQUESTED, at: r.createdAt, detail: 'PEDIDO' },
  ];
  if (r.estado === 'REALIZADO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.REFUND_COMPLETED,
      at: r.realizadoAt ?? r.updatedAt,
      // D-PAY-13: confirmed by hand from the tray, marked `manual:` on the operation number.
      detail: r.referenciaMp?.startsWith('manual:') ? 'MANUAL' : 'AUTO',
    });
  if (r.estado === 'FALLIDO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.REFUND_FAILED,
      at: r.updatedAt,
      detail: null,
    });
  return events;
}

function returnRefundEvents(r: ReturnRefundRow): PaymentsEvent[] {
  const base = { caseId: r.id, source: `Reembolso:${r.id}`, actorId: null };
  const events: PaymentsEvent[] = [
    {
      ...base,
      activity: PAYMENTS_ACTIVITIES.REFUND_REQUESTED,
      at: r.createdAt,
      detail: 'DEVOLUCION',
    },
  ];
  if (r.estado === 'EXITO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.REFUND_COMPLETED,
      at: r.procesadoEn ?? r.updatedAt,
      // Cash goes out of the register at once; any other method is given back by hand.
      detail: r.metodoReembolso === 'efectivo' ? 'CAJA' : 'MANUAL',
    });
  if (r.estado === 'FALLIDO' || r.estado === 'RECHAZADO')
    events.push({
      ...base,
      activity: PAYMENTS_ACTIVITIES.REFUND_FAILED,
      at: r.updatedAt,
      detail: null,
    });
  return events;
}

/** Builds the log ordered by case and time. */
export function buildPaymentsEventLog(
  payments: PaymentRow[],
  checkouts: CheckoutRow[],
  orderRefunds: OrderRefundRow[],
  returnRefunds: ReturnRefundRow[],
): PaymentsEvent[] {
  const cases = [
    ...checkouts.map(checkoutEvents),
    ...payments.map(paymentEvents),
    ...orderRefunds.map(orderRefundEvents),
    ...returnRefunds.map(returnRefundEvents),
  ];
  // Same time: keep the process order (notified before approved, requested before done).
  const rank = (a: string) => Object.values(PAYMENTS_ACTIVITIES).indexOf(a as never);
  return cases.flatMap((events) =>
    [...events].sort(
      (a, b) => a.at.getTime() - b.at.getTime() || rank(a.activity) - rank(b.activity),
    ),
  );
}

/** Process variants: each distinct sequence of activities and how many cases followed it. */
export function paymentsVariants(log: PaymentsEvent[]): Map<string, number> {
  const sequences = new Map<string, string[]>();
  for (const e of log) sequences.set(e.caseId, [...(sequences.get(e.caseId) ?? []), e.activity]);
  const variants = new Map<string, number>();
  for (const seq of sequences.values()) {
    const key = seq.join(' > ');
    variants.set(key, (variants.get(key) ?? 0) + 1);
  }
  return variants;
}
