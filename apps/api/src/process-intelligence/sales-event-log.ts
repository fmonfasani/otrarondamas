/**
 * SSD-SAL-001 §28 / D-SAL-11 (A, step 1): the event log of the sale process (PR-SAL-01), rebuilt
 * read-only from what Sales already writes. No new tables. One case per sale (Venta.id).
 *
 * Sources: the sale (Venta: recognized, voided), its payments (Pago APROBADO, and CANCELADO ones,
 * which were approved before a void cancelled them) and the processed returns (DevolucionCliente).
 * «Collected» is the moment the approved payments first cover total + delivery fee.
 *
 * Limits (documented in the SSD): rejected payment attempts and quotes are not stored, so
 * SalesPaymentRejected and SalesSaleQuoted do not appear (D-SAL-13); a payment that was cancelled
 * counts toward «collected» at the time it was made, as it did then.
 */

/** Activities of SSD-SAL-001 §25 (event names) in process order. */
export const SALES_ACTIVITIES = {
  RECOGNIZED: 'SalesSaleRecognized',
  PAYMENT: 'SalesPaymentRegistered',
  COLLECTED: 'SalesSaleCollected',
  RETURNED: 'SalesSaleReturned',
  VOIDED: 'SalesSaleVoided',
} as const;

export interface SalesEvent {
  /** The sale (Venta.id). */
  caseId: string;
  activity: string;
  at: Date;
  actorId: string | null;
  /** POS or ORDER for the recognition; the payment method for a payment; else null. */
  detail: string | null;
  /** The row it comes from: table and id (no amounts of people, no free text). */
  source: string;
}

export interface SaleRow {
  id: string;
  usuarioId: string;
  createdAt: Date;
  pedidoId: string | null;
  total: unknown;
  costoEnvio: unknown;
  anuladaAt: Date | null;
  anuladaPorId: string | null;
}
export interface SalePaymentRow {
  id: string;
  ventaId: string | null;
  usuarioId: string | null;
  medio: string;
  monto: unknown;
  estado: string;
  createdAt: Date;
}
export interface SaleReturnRow {
  id: string;
  ventaId: string;
  estado: string;
  fechaProcesada: Date | null;
  creadoPorId: string;
}

/** Payments that were approved at some point: APROBADO, or CANCELADO by a later void. */
const COUNTED = new Set(['APROBADO', 'CANCELADO']);

/** Builds the log ordered by case and time; rows of sales not listed are ignored. */
export function buildSalesEventLog(
  sales: SaleRow[],
  payments: SalePaymentRow[],
  returns: SaleReturnRow[],
): SalesEvent[] {
  const byCase = new Map<string, SalesEvent[]>();
  const owed = new Map<string, number>();
  for (const sale of sales) {
    const events: SalesEvent[] = [
      {
        caseId: sale.id,
        activity: SALES_ACTIVITIES.RECOGNIZED,
        at: sale.createdAt,
        actorId: sale.usuarioId,
        detail: sale.pedidoId ? 'ORDER' : 'POS',
        source: `Venta:${sale.id}`,
      },
    ];
    if (sale.anuladaAt)
      events.push({
        caseId: sale.id,
        activity: SALES_ACTIVITIES.VOIDED,
        at: sale.anuladaAt,
        actorId: sale.anuladaPorId,
        detail: null,
        source: `Venta:${sale.id}`,
      });
    byCase.set(sale.id, events);
    owed.set(sale.id, Number(sale.total) + Number(sale.costoEnvio));
  }

  const paid = [...payments]
    .filter((p) => p.ventaId && byCase.has(p.ventaId) && COUNTED.has(p.estado))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const sums = new Map<string, number>();
  for (const p of paid) {
    const caseId = p.ventaId as string;
    const events = byCase.get(caseId) as SalesEvent[];
    events.push({
      caseId,
      activity: SALES_ACTIVITIES.PAYMENT,
      at: p.createdAt,
      actorId: p.usuarioId,
      detail: p.medio,
      source: `Pago:${p.id}`,
    });
    const before = sums.get(caseId) ?? 0;
    const after = before + Number(p.monto);
    sums.set(caseId, after);
    const due = owed.get(caseId) as number;
    if (before < due - 0.001 && after >= due - 0.001)
      events.push({
        caseId,
        activity: SALES_ACTIVITIES.COLLECTED,
        at: p.createdAt,
        actorId: null,
        detail: null,
        source: `Pago:${p.id}`,
      });
  }

  for (const r of returns) {
    const events = byCase.get(r.ventaId);
    if (!events || r.estado !== 'PROCESADA' || !r.fechaProcesada) continue;
    events.push({
      caseId: r.ventaId,
      activity: SALES_ACTIVITIES.RETURNED,
      at: r.fechaProcesada,
      actorId: r.creadoPorId,
      detail: null,
      source: `DevolucionCliente:${r.id}`,
    });
  }

  // Same time: keep the process order (a sale is recognized before it is paid and collected).
  const rank = (a: string) => Object.values(SALES_ACTIVITIES).indexOf(a as never);
  return [...byCase.values()].flatMap((events) =>
    [...events].sort(
      (a, b) => a.at.getTime() - b.at.getTime() || rank(a.activity) - rank(b.activity),
    ),
  );
}

/** Process variants: each distinct sequence of activities and how many sales followed it. */
export function salesVariants(log: SalesEvent[]): Map<string, number> {
  const sequences = new Map<string, string[]>();
  for (const e of log) sequences.set(e.caseId, [...(sequences.get(e.caseId) ?? []), e.activity]);
  const variants = new Map<string, number>();
  for (const seq of sequences.values()) {
    const key = seq.join(' > ');
    variants.set(key, (variants.get(key) ?? 0) + 1);
  }
  return variants;
}
