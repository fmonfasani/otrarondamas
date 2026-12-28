/**
 * SSD-PROC-001 §25 / D-PROC-16 (B, Owner 2026-12-19): the event log of the purchase process
 * (PR-PROC-04..09), rebuilt read-only from what Purchases already writes. No new tables. One case
 * per purchase order (Compra.id).
 *
 * Sources: the order (Compra: drafted, cancelled, closed), the audit trail for the moment it was
 * issued (AuditLog COMPRA_EMITIDA), its receptions (RecepcionCompra), the supplier documents applied
 * to it (DocumentoProveedorCompra), its payments (PagoProveedor) and returns (DevolucionProveedor).
 *
 * Limits (documented in the SSD): an order issued before the audit trail existed (2026-12-28) has
 * no issue time; its PurchasesOrderIssued takes the order's date and says so in `detail`
 * (FECHA_ORDEN). Whether a draft came from the suggestion is not stored, so the draft has no origin.
 */

/** Activities of SSD-PROC-001 §25 (event names) in process order. */
export const PURCHASES_ACTIVITIES = {
  DRAFTED: 'PurchasesOrderDrafted',
  ISSUED: 'PurchasesOrderIssued',
  RECEIVED: 'PurchasesGoodsReceived',
  DOCUMENT: 'PurchasesSupplierDocumentRegistered',
  PAID: 'PurchasesSupplierPaid',
  RETURNED: 'PurchasesGoodsReturned',
  CLOSED: 'PurchasesOrderClosed',
  CANCELLED: 'PurchasesOrderCancelled',
} as const;

export interface PurchasesEvent {
  /** The purchase order (Compra.id). */
  caseId: string;
  activity: string;
  at: Date;
  actorId: string | null;
  /** The document type, the payment method, or FECHA_ORDEN for an issue time not recorded; else null. */
  detail: string | null;
  /** The row it comes from: table and id (no amounts, no names, no free text). */
  source: string;
}

export interface PurchaseRow {
  id: string;
  usuarioId: string;
  createdAt: Date;
  fechaOrden: Date;
  numero: number | null;
  canceladaAt: Date | null;
  cerradaAt: Date | null;
}
export interface IssueAuditRow {
  id: string;
  entidadId: string | null;
  usuarioId: string | null;
  fechaHora: Date;
}
export interface ReceptionRow {
  id: string;
  compraId: string;
  usuarioId: string;
  fechaRecepcion: Date;
}
export interface DocumentLinkRow {
  id: string;
  compraId: string;
  createdAt: Date;
  tipo: string;
  usuarioId: string | null;
}
export interface SupplierPaymentRow {
  id: string;
  compraId: string;
  usuarioId: string;
  fecha: Date;
  medio: string | null;
}
export interface SupplierReturnRow {
  id: string;
  compraId: string;
  usuarioId: string;
  fecha: Date;
}

/** Builds the log ordered by case and time; rows of orders not listed are ignored. */
export function buildPurchasesEventLog(
  purchases: PurchaseRow[],
  issued: IssueAuditRow[],
  receptions: ReceptionRow[],
  documents: DocumentLinkRow[],
  payments: SupplierPaymentRow[],
  returns: SupplierReturnRow[],
): PurchasesEvent[] {
  const byCase = new Map<string, PurchasesEvent[]>();
  const issueOf = new Map<string, IssueAuditRow>();
  for (const audit of issued) {
    if (!audit.entidadId) continue;
    const seen = issueOf.get(audit.entidadId);
    if (!seen || audit.fechaHora < seen.fechaHora) issueOf.set(audit.entidadId, audit);
  }
  for (const p of purchases) {
    const events: PurchasesEvent[] = [
      {
        caseId: p.id,
        activity: PURCHASES_ACTIVITIES.DRAFTED,
        at: p.createdAt,
        actorId: p.usuarioId,
        detail: null,
        source: `Compra:${p.id}`,
      },
    ];
    const audit = issueOf.get(p.id);
    if (audit)
      events.push({
        caseId: p.id,
        activity: PURCHASES_ACTIVITIES.ISSUED,
        at: audit.fechaHora,
        actorId: audit.usuarioId,
        detail: null,
        source: `AuditLog:${audit.id}`,
      });
    else if (p.numero !== null)
      // D-PROC-03: an order gets its number when issued; before the audit trail, its date stands in.
      events.push({
        caseId: p.id,
        activity: PURCHASES_ACTIVITIES.ISSUED,
        at: p.fechaOrden,
        actorId: null,
        detail: 'FECHA_ORDEN',
        source: `Compra:${p.id}`,
      });
    if (p.cerradaAt)
      events.push({
        caseId: p.id,
        activity: PURCHASES_ACTIVITIES.CLOSED,
        at: p.cerradaAt,
        actorId: null,
        detail: null,
        source: `Compra:${p.id}`,
      });
    if (p.canceladaAt)
      events.push({
        caseId: p.id,
        activity: PURCHASES_ACTIVITIES.CANCELLED,
        at: p.canceladaAt,
        actorId: null,
        detail: null,
        source: `Compra:${p.id}`,
      });
    byCase.set(p.id, events);
  }
  const add = (compraId: string, event: Omit<PurchasesEvent, 'caseId'>) =>
    byCase.get(compraId)?.push({ caseId: compraId, ...event });
  for (const r of receptions)
    add(r.compraId, {
      activity: PURCHASES_ACTIVITIES.RECEIVED,
      at: r.fechaRecepcion,
      actorId: r.usuarioId,
      detail: null,
      source: `RecepcionCompra:${r.id}`,
    });
  for (const d of documents)
    add(d.compraId, {
      activity: PURCHASES_ACTIVITIES.DOCUMENT,
      at: d.createdAt,
      actorId: d.usuarioId,
      detail: d.tipo,
      source: `DocumentoProveedorCompra:${d.id}`,
    });
  for (const p of payments)
    add(p.compraId, {
      activity: PURCHASES_ACTIVITIES.PAID,
      at: p.fecha,
      actorId: p.usuarioId,
      detail: p.medio,
      source: `PagoProveedor:${p.id}`,
    });
  for (const r of returns)
    add(r.compraId, {
      activity: PURCHASES_ACTIVITIES.RETURNED,
      at: r.fecha,
      actorId: r.usuarioId,
      detail: null,
      source: `DevolucionProveedor:${r.id}`,
    });

  // Same time: keep the process order (an order is drafted before it is issued and received).
  const rank = (a: string) => Object.values(PURCHASES_ACTIVITIES).indexOf(a as never);
  return [...byCase.values()].flatMap((events) =>
    [...events].sort(
      (a, b) => a.at.getTime() - b.at.getTime() || rank(a.activity) - rank(b.activity),
    ),
  );
}

/** Process variants: each distinct sequence of activities and how many orders followed it. */
export function purchasesVariants(log: PurchasesEvent[]): Map<string, number> {
  const sequences = new Map<string, string[]>();
  for (const e of log) sequences.set(e.caseId, [...(sequences.get(e.caseId) ?? []), e.activity]);
  const variants = new Map<string, number>();
  for (const seq of sequences.values()) {
    const key = seq.join(' > ');
    variants.set(key, (variants.get(key) ?? 0) + 1);
  }
  return variants;
}
