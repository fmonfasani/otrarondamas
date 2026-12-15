/**
 * SSD-CASH-001 §28.2, phase 0: the event log of the cash process (PR-03), rebuilt read-only from
 * what the cash module already writes. No new tables. One case per shift (AperturaCaja.id).
 *
 * Sources: the opening (AperturaCaja), every cash movement (MovimientoCaja, including the
 * automatic ones from sales and refunds, which have no audit row of their own), the counts
 * (ArqueoCaja, with their authorization or rejection) and the closing (CierreCaja).
 *
 * Limits (documented in the SSD): rejected attempts are not recorded anywhere, so CASH-A15 does
 * not appear; «difference detected» (CASH-A09) uses the threshold the business has now, not the
 * one it had when the count was made.
 */

/** Activities of SSD-CASH-001 §28.2. */
export const CASH_ACTIVITIES = {
  A01: 'CASH-A01 Abrir caja',
  A02: 'CASH-A02 Ingreso manual',
  A03: 'CASH-A03 Egreso o gasto',
  A04: 'CASH-A04 Retiro',
  A05: 'CASH-A05 Cobro de venta en efectivo',
  A06: 'CASH-A06 Devolución en efectivo',
  A07: 'CASH-A07 Cobro de cuenta corriente',
  A08: 'CASH-A08 Arqueo',
  A09: 'CASH-A09 Diferencia detectada',
  A10: 'CASH-A10 Diferencia autorizada',
  A11: 'CASH-A11 Diferencia rechazada',
  A13: 'CASH-A13 Cerrar caja',
} as const;

const MOVEMENT_ACTIVITY: Record<string, string> = {
  Ingreso: CASH_ACTIVITIES.A02,
  Egreso: CASH_ACTIVITIES.A03,
  Gasto: CASH_ACTIVITIES.A03,
  Retiro: CASH_ACTIVITIES.A04,
  Venta: CASH_ACTIVITIES.A05,
  Devolucion: CASH_ACTIVITIES.A06,
  DeudaCobro: CASH_ACTIVITIES.A07,
};

export interface CashEvent {
  /** The shift (AperturaCaja.id). */
  caseId: string;
  activity: string;
  at: Date;
  actorId: string | null;
  /** The row it comes from: table and id (no amounts of people, no free text). */
  source: string;
}

export interface CashShiftRow {
  id: string;
  usuarioId: string;
  fechaApertura: Date;
  CierreCaja: { id: string; usuarioId: string; fechaCierre: Date } | null;
}
export interface CashMovementRow {
  id: string;
  aperturaCajaId: string | null;
  usuarioId: string;
  tipo: string;
  createdAt: Date;
}
export interface CashCountRow {
  id: string;
  aperturaCajaId: string;
  usuarioId: string;
  diferencia: unknown;
  fechaArqueo: Date;
  rechazadoPorId: string | null;
  rechazadoAt: Date | null;
  Autorizacion: { autorizadorId: string; fechaAutorizacion: Date } | null;
}

/**
 * Builds the log ordered by case and time. Movements and counts of shifts not listed are ignored;
 * a movement type the catalogue does not know keeps its own name so it is visible, not dropped.
 */
export function buildCashEventLog(
  shifts: CashShiftRow[],
  movements: CashMovementRow[],
  counts: CashCountRow[],
  threshold: number,
): CashEvent[] {
  const byCase = new Map<string, CashEvent[]>();
  for (const shift of shifts) {
    const events: CashEvent[] = [
      {
        caseId: shift.id,
        activity: CASH_ACTIVITIES.A01,
        at: shift.fechaApertura,
        actorId: shift.usuarioId,
        source: `AperturaCaja:${shift.id}`,
      },
    ];
    if (shift.CierreCaja)
      events.push({
        caseId: shift.id,
        activity: CASH_ACTIVITIES.A13,
        at: shift.CierreCaja.fechaCierre,
        actorId: shift.CierreCaja.usuarioId,
        source: `CierreCaja:${shift.CierreCaja.id}`,
      });
    byCase.set(shift.id, events);
  }

  for (const m of movements) {
    const events = m.aperturaCajaId ? byCase.get(m.aperturaCajaId) : undefined;
    if (!events) continue;
    events.push({
      caseId: m.aperturaCajaId as string,
      activity: MOVEMENT_ACTIVITY[m.tipo] ?? `Movimiento ${m.tipo}`,
      at: m.createdAt,
      actorId: m.usuarioId,
      source: `MovimientoCaja:${m.id}`,
    });
  }

  for (const c of counts) {
    const events = byCase.get(c.aperturaCajaId);
    if (!events) continue;
    const base = { caseId: c.aperturaCajaId, source: `ArqueoCaja:${c.id}` };
    events.push({
      ...base,
      activity: CASH_ACTIVITIES.A08,
      at: c.fechaArqueo,
      actorId: c.usuarioId,
    });
    if (Math.abs(Number(c.diferencia)) > threshold)
      events.push({ ...base, activity: CASH_ACTIVITIES.A09, at: c.fechaArqueo, actorId: null });
    if (c.Autorizacion)
      events.push({
        ...base,
        activity: CASH_ACTIVITIES.A10,
        at: c.Autorizacion.fechaAutorizacion,
        actorId: c.Autorizacion.autorizadorId,
      });
    if (c.rechazadoAt)
      events.push({
        ...base,
        activity: CASH_ACTIVITIES.A11,
        at: c.rechazadoAt,
        actorId: c.rechazadoPorId,
      });
  }

  // Same time: keep the process order (a difference is detected by its count, a close is last).
  const rank = (a: string) => Object.values(CASH_ACTIVITIES).indexOf(a as never);
  return [...byCase.values()].flatMap((events) =>
    [...events].sort(
      (a, b) => a.at.getTime() - b.at.getTime() || rank(a.activity) - rank(b.activity),
    ),
  );
}

/** Process variants: each distinct sequence of activities and how many shifts followed it. */
export function cashVariants(log: CashEvent[]): Map<string, number> {
  const sequences = new Map<string, string[]>();
  for (const e of log) sequences.set(e.caseId, [...(sequences.get(e.caseId) ?? []), e.activity]);
  const variants = new Map<string, number>();
  for (const seq of sequences.values()) {
    const key = seq.join(' > ');
    variants.set(key, (variants.get(key) ?? 0) + 1);
  }
  return variants;
}
