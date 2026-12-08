/**
 * Process Platform, phase 0 addendum 2 (A2.3, A2.5 #2): the event log of the Order to Cash
 * process, rebuilt from what the ERP already writes. No new tables: the start of a case is
 * `Pedido.createdAt` and every state change is an `AuditLog` row of the order that carries the
 * new state (`valoresPosteriores.estado`). Rows of the order without a state (for example
 * ENTREGA_NO_REALIZADA, which only adds the courier's reason) are notes on the previous step,
 * not transitions.
 */

/** One step of an order's life: the shape Process Mining tools read (case, activity, time). */
export interface OrderEvent {
  caseId: string;
  /** The state the order entered (the activity), e.g. CONFIRMADO. RECIBIDO starts every case. */
  activity: string;
  from: string | null;
  at: Date;
  actorId: string | null;
  /** The audit action that recorded it (PEDIDO_ESTADO, PEDIDO_ASIGNADO, CANCELAR_ORDEN…). */
  source: string;
  /** A reason given with this step or right after it (cancellation, failed delivery). */
  motivo?: string;
}

export interface OrderRow {
  id: string;
  createdAt: Date;
}

export interface AuditRow {
  entidadId: string | null;
  accion: string;
  usuarioId: string | null;
  createdAt: Date;
  motivo: string | null;
  valoresAnteriores: unknown;
  valoresPosteriores: unknown;
}

const field = (value: unknown, key: string): string | undefined => {
  if (value && typeof value === 'object' && key in value) {
    const found = (value as Record<string, unknown>)[key];
    return typeof found === 'string' ? found : undefined;
  }
  return undefined;
};

/** Builds the log, ordered by case and time. Audit rows of orders not listed are ignored. */
export function buildOrderEventLog(orders: OrderRow[], audit: AuditRow[]): OrderEvent[] {
  const byCase = new Map<string, OrderEvent[]>();
  for (const order of orders) {
    byCase.set(order.id, [
      {
        caseId: order.id,
        activity: 'RECIBIDO',
        from: null,
        at: order.createdAt,
        actorId: null,
        source: 'Pedido.createdAt',
      },
    ]);
  }

  const rows = [...audit].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  for (const row of rows) {
    const events = row.entidadId ? byCase.get(row.entidadId) : undefined;
    if (!events) continue;
    const to = field(row.valoresPosteriores, 'estado');
    const motivo = row.motivo ?? field(row.valoresPosteriores, 'motivo');
    if (!to) {
      // A note (no state): it explains the step the order is in.
      const last = events[events.length - 1];
      if (motivo && !last.motivo) last.motivo = motivo;
      continue;
    }
    events.push({
      caseId: events[0].caseId,
      activity: to,
      from: field(row.valoresAnteriores, 'estado') ?? events[events.length - 1].activity,
      at: row.createdAt,
      actorId: row.usuarioId,
      source: row.accion,
      ...(motivo ? { motivo } : {}),
    });
  }
  return [...byCase.values()].flat();
}

/** How many times each transition (from → to) was seen: the counts a Markov matrix starts from. */
export function transitionCounts(log: OrderEvent[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const event of log) {
    if (event.from === null) continue;
    const key = `${event.from}->${event.activity}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
